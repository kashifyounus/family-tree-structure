import { getDatabase } from "@/lib/db/database";
import type { Gender, MemberRecord } from "@/lib/data/types";
import type {
  ChildUnionContext,
  KinshipPerson,
  KinshipUnionRecord,
} from "@/lib/kinship/types";

type PersonRow = {
  id: string;
  family_code: string;
  first_name: string;
  last_name: string;
  nickname: string | null;
  urdu_first_name: string | null;
  urdu_last_name: string | null;
  gender: string;
  birth_date: string | null;
  death_date: string | null;
  current_city: string | null;
  birth_place: string | null;
  home_town: string | null;
  occupation: string | null;
  biradari?: string | null;
  bio: string | null;
};

export function rowToKinshipPerson(row: PersonRow): KinshipPerson {
  return {
    id: row.id,
    familyCode: row.family_code,
    firstName: row.first_name,
    lastName: row.last_name,
    nickname: row.nickname,
    urduFirstName: row.urdu_first_name,
    urduLastName: row.urdu_last_name,
    gender: row.gender as Gender,
    birthDate: row.birth_date,
    deathDate: row.death_date,
    currentCity: row.current_city,
    birthPlace: row.birth_place,
    homeTown: row.home_town,
    occupation: row.occupation,
    bio: row.bio,
  };
}

export function rowToMember(row: PersonRow): MemberRecord {
  return {
    id: row.id,
    familyCode: row.family_code,
    firstName: row.first_name,
    lastName: row.last_name,
    nickname: row.nickname,
    urduFirstName: row.urdu_first_name,
    urduLastName: row.urdu_last_name,
    gender: row.gender as Gender,
    birthDate: row.birth_date,
    deathDate: row.death_date,
    currentCity: row.current_city,
    birthPlace: row.birth_place,
    homeTown: row.home_town,
    occupation: row.occupation,
    biradari: row.biradari ?? null,
    bio: row.bio,
  };
}

export type KinshipDataset = {
  peopleById: Map<string, KinshipPerson>;
  allUnions: KinshipUnionRecord[];
  unionsAsChildFor: (personId: string) => ChildUnionContext[];
};

type DatasetCacheEntry = {
  db: object;
  changes: number;
  dataset: KinshipDataset;
};

let datasetCache: DatasetCacheEntry | null = null;

/** Cheap change signature: rows changed on this connection since it opened. */
function readChangeCounter(db: ReturnType<typeof getDatabase>): number | null {
  try {
    const row = db.getFirstSync<{ c: number }>("SELECT total_changes() AS c");
    return typeof row?.c === "number" ? row.c : null;
  } catch {
    return null;
  }
}

/** Drop the cached dataset (tests, archive restore, lane switch). */
export function clearKinshipDatasetCache(): void {
  datasetCache = null;
}

/**
 * Whole family as plain objects for kinship + tree layout.
 * Cached per database connection until any row changes, so a tree view with
 * hundreds of cards reads SQLite once instead of once per card.
 */
export function loadKinshipDataset(): KinshipDataset {
  const db = getDatabase();
  const changes = readChangeCounter(db);
  if (
    datasetCache &&
    changes !== null &&
    datasetCache.db === db &&
    datasetCache.changes === changes
  ) {
    return datasetCache.dataset;
  }
  const dataset = readKinshipDataset(db);
  datasetCache = changes === null ? null : { db, changes, dataset };
  return dataset;
}

function readKinshipDataset(db: ReturnType<typeof getDatabase>): KinshipDataset {
  const personRows = db.getAllSync<PersonRow>("SELECT * FROM persons");
  const peopleById = new Map(
    personRows.map((r) => [r.id, rowToKinshipPerson(r)]),
  );

  const unionRows = db.getAllSync<{
    id: string;
    partner_1_id: string;
    partner_2_id: string;
  }>("SELECT id, partner_1_id, partner_2_id FROM unions");

  const childRows = db.getAllSync<{
    union_id: string;
    child_id: string;
    relationship_type: string;
  }>("SELECT union_id, child_id, relationship_type FROM children");

  const childRowsByUnion = new Map<string, typeof childRows>();
  for (const c of childRows) {
    const list = childRowsByUnion.get(c.union_id);
    if (list) list.push(c);
    else childRowsByUnion.set(c.union_id, [c]);
  }

  const allUnions: KinshipUnionRecord[] = unionRows
    .map((u) => {
      const p1 = peopleById.get(u.partner_1_id);
      const p2 = peopleById.get(u.partner_2_id);
      if (!p1 || !p2) return null;
      const childships = (childRowsByUnion.get(u.id) ?? [])
        .map((c) => {
          const child = peopleById.get(c.child_id);
          if (!child) return null;
          return {
            childId: c.child_id,
            child,
            relationshipType: c.relationship_type,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      return {
        id: u.id,
        partner1Id: u.partner_1_id,
        partner2Id: u.partner_2_id,
        partner1: p1,
        partner2: p2,
        childships,
      };
    })
    .filter((x): x is KinshipUnionRecord => x !== null);

  const unionsByChild = new Map<string, KinshipUnionRecord[]>();
  for (const u of allUnions) {
    for (const c of u.childships) {
      const list = unionsByChild.get(c.childId);
      if (list) list.push(u);
      else unionsByChild.set(c.childId, [u]);
    }
  }

  const unionsAsChildFor = (personId: string): ChildUnionContext[] =>
    (unionsByChild.get(personId) ?? [])
      .map((u) => {
        const childship = u.childships.find((c) => c.childId === personId);
        return {
        unionId: u.id,
        relationshipType: childship?.relationshipType ?? "BIOLOGICAL",
        union: {
          id: u.id,
          partner1Id: u.partner1Id,
          partner2Id: u.partner2Id,
          partner1: u.partner1,
          partner2: u.partner2,
          children: u.childships.map((c) => ({
            childId: c.childId,
            child: c.child,
          })),
        },
      };
      });

  return { peopleById, allUnions, unionsAsChildFor };
}
