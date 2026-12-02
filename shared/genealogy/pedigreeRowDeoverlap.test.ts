import { deoverlapPedigreeRowPositions } from "./pedigreeRowDeoverlap";

describe("pedigreeRowDeoverlap", () => {
  it("separates overlapping cards on the same row", () => {
    const included = new Set(["a", "b"]);
    const positions = new Map([
      ["a", { x: 0, y: 0 }],
      ["b", { x: 20, y: 0 }],
    ]);
    deoverlapPedigreeRowPositions(positions, included, 0);
    expect(positions.get("b")!.x).toBeGreaterThanOrEqual(112 + 22);
  });
});

describe("pedigreeRowDeoverlap — descendant rows", () => {
  const step = 88 + 22;

  it("spreads a crowded child row with no overlaps, centred on where the cards wanted to be", () => {
    const ids = ["c1", "c2", "c3", "c4", "c5"];
    const included = new Set(ids);
    const positions = new Map(ids.map((id) => [id, { x: 100, y: 162 }]));
    deoverlapPedigreeRowPositions(positions, included, 0);
    const xs = ids.map((id) => positions.get(id)!.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) {
      expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(step - 1e-9);
    }
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean).toBeCloseTo(100);
  });

  it("moves grandchildren with their parents so families stay together", () => {
    const included = new Set(["a", "b", "ga", "gb"]);
    const positions = new Map([
      ["a", { x: 0, y: 162 }],
      ["b", { x: 0, y: 162 }],
      ["ga", { x: 0, y: 324 }],
      ["gb", { x: 0, y: 324 }],
    ]);
    const unions = [
      { partner1Id: "a", partner2Id: "x", childships: [{ childId: "ga" }] },
      { partner1Id: "b", partner2Id: "y", childships: [{ childId: "gb" }] },
    ];
    deoverlapPedigreeRowPositions(positions, included, 0, unions);
    const ax = positions.get("a")!.x;
    const bx = positions.get("b")!.x;
    const gax = positions.get("ga")!.x;
    const gbx = positions.get("gb")!.x;
    expect(Math.abs(bx - ax)).toBeGreaterThanOrEqual(step - 1e-9);
    /** each grandchild sits on its own parent's side */
    expect(Math.sign(gbx - gax)).toBe(Math.sign(bx - ax));
    expect(Math.abs(gbx - gax)).toBeGreaterThanOrEqual(step - 1e-9);
  });

  it("leaves a row that already fits untouched", () => {
    const included = new Set(["p", "q"]);
    const positions = new Map([
      ["p", { x: 0, y: 162 }],
      ["q", { x: 300, y: 162 }],
    ]);
    deoverlapPedigreeRowPositions(positions, included, 0);
    expect(positions.get("p")!.x).toBe(0);
    expect(positions.get("q")!.x).toBe(300);
  });
});
