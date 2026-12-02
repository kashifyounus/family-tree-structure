import {
  PEDIGREE_CARD_BIG_W,
  PEDIGREE_CARD_SMALL_W,
  PEDIGREE_MIN_L_JOG,
} from "../pedigreeLayoutTokens";

const ROW_Y_EPS = 3;

function cardWidthForRow(rowY: number, marriageRowY: number): number {
  return Math.abs(rowY - marriageRowY) < ROW_Y_EPS
    ? PEDIGREE_CARD_BIG_W
    : PEDIGREE_CARD_SMALL_W;
}

export type DeoverlapUnion = {
  partner1Id: string;
  partner2Id: string;
  childships: readonly { childId: string }[];
};

/**
 * Space cards on each horizontal row (same y) so none overlap.
 *
 * - Marriage row and ancestor rows: sweep left to right, pushing a card right
 *   when it overlaps the one before it (unchanged behaviour).
 * - Descendant rows: processed top-down. Each card first moves with its
 *   parents (so a family stays under the couple it came from), then the row is
 *   spread with the smallest total movement that keeps every card's order and
 *   leaves at least one card-plus-gap between neighbours.
 *
 * `unions` lets descendants follow their parents' shift; without it each
 * descendant row is spread on its own.
 */
export function deoverlapPedigreeRowPositions(
  positions: Map<string, { x: number; y: number }>,
  included: ReadonlySet<string>,
  marriageRowY: number,
  unions: readonly DeoverlapUnion[] = [],
): void {
  const byRow = new Map<number, string[]>();
  for (const [id, pos] of positions) {
    if (!included.has(id)) continue;
    const rowKey = Math.round(pos.y / ROW_Y_EPS) * ROW_Y_EPS;
    const list = byRow.get(rowKey) ?? [];
    list.push(id);
    byRow.set(rowKey, list);
  }

  /** How far each card moved, so its children can move with it. */
  const shift = new Map<string, number>();

  for (const [rowY, ids] of byRow) {
    if (rowY > marriageRowY + ROW_Y_EPS) continue;
    const cardW = cardWidthForRow(rowY, marriageRowY);
    const minStep = cardW + PEDIGREE_MIN_L_JOG;
    const sorted = [...ids].sort((a, b) => {
      const ax = positions.get(a)?.x ?? 0;
      const bx = positions.get(b)?.x ?? 0;
      return ax - bx;
    });
    for (let i = 1; i < sorted.length; i++) {
      const prevId = sorted[i - 1];
      const currId = sorted[i];
      const prev = positions.get(prevId);
      const curr = positions.get(currId);
      if (!prev || !curr) continue;
      const minX = prev.x + minStep;
      if (curr.x < minX) {
        positions.set(currId, { x: minX, y: curr.y });
        shift.set(currId, minX - curr.x);
      }
    }
  }

  const parentsByChild = new Map<string, string[]>();
  const partnersById = new Map<string, string[]>();
  for (const u of unions) {
    for (const c of u.childships) {
      const list = parentsByChild.get(c.childId) ?? [];
      list.push(u.partner1Id, u.partner2Id);
      parentsByChild.set(c.childId, list);
    }
    const p1 = partnersById.get(u.partner1Id) ?? [];
    p1.push(u.partner2Id);
    partnersById.set(u.partner1Id, p1);
    const p2 = partnersById.get(u.partner2Id) ?? [];
    p2.push(u.partner1Id);
    partnersById.set(u.partner2Id, p2);
  }

  const parentShift = (id: string): number | null => {
    const moved = (parentsByChild.get(id) ?? [])
      .filter((pid) => included.has(pid) && positions.has(pid))
      .map((pid) => shift.get(pid) ?? 0);
    if (moved.length === 0) return null;
    return moved.reduce((a, b) => a + b, 0) / moved.length;
  };

  const inheritedShift = (id: string): number => {
    const own = parentShift(id);
    if (own !== null) return own;
    /** A married-in spouse has no parents on the tree: follow the partner. */
    for (const partnerId of partnersById.get(id) ?? []) {
      const viaPartner = parentShift(partnerId);
      if (viaPartner !== null) return viaPartner;
    }
    return 0;
  };

  const descendantRows = [...byRow.keys()]
    .filter((rowY) => rowY > marriageRowY + ROW_Y_EPS)
    .sort((a, b) => a - b);

  for (const rowY of descendantRows) {
    const ids = byRow.get(rowY) ?? [];
    const minStep = cardWidthForRow(rowY, marriageRowY) + PEDIGREE_MIN_L_JOG;
    const items = ids
      .map((id) => {
        const pos = positions.get(id)!;
        return { id, origX: pos.x, y: pos.y, desired: pos.x + inheritedShift(id) };
      })
      .sort(
        (a, b) =>
          a.desired - b.desired || a.origX - b.origX || a.id.localeCompare(b.id),
      );
    const finalX = spreadRowKeepingOrder(
      items.map((it) => it.desired),
      minStep,
    );
    items.forEach((it, i) => {
      positions.set(it.id, { x: finalX[i], y: it.y });
      shift.set(it.id, finalX[i] - it.origX);
    });
  }
}

/**
 * Given sorted desired x values, return positions in the same order with
 * neighbours at least `minStep` apart and the least squared movement
 * (clusters of touching cards sit centred on their members' desired spots).
 */
export function spreadRowKeepingOrder(
  desired: readonly number[],
  minStep: number,
): number[] {
  type Cluster = { first: number; count: number; x: number };
  const clusters: Cluster[] = [];
  desired.forEach((d, i) => {
    let cur: Cluster = { first: i, count: 1, x: d };
    while (clusters.length > 0) {
      const prev = clusters[clusters.length - 1];
      if (prev.x + prev.count * minStep <= cur.x) break;
      clusters.pop();
      const count = prev.count + cur.count;
      cur = {
        first: prev.first,
        count,
        x: meanOffsetStart(desired, prev.first, count, minStep),
      };
    }
    clusters.push(cur);
  });
  const out: number[] = new Array(desired.length);
  for (const c of clusters) {
    for (let k = 0; k < c.count; k++) out[c.first + k] = c.x + k * minStep;
  }
  return out;
}

function meanOffsetStart(
  desired: readonly number[],
  first: number,
  count: number,
  minStep: number,
): number {
  let total = 0;
  for (let k = 0; k < count; k++) total += desired[first + k] - k * minStep;
  return total / count;
}
