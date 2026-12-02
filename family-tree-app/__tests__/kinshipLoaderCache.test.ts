const state = { changes: 0, personReads: 0 };

const persons = [
  { id: "a", family_code: "A", first_name: "Ali", last_name: "K", gender: "MALE" },
  { id: "b", family_code: "B", first_name: "Bano", last_name: "K", gender: "FEMALE" },
  { id: "c", family_code: "C", first_name: "Cyra", last_name: "K", gender: "FEMALE" },
];

const fakeDb = {
  getFirstSync: (sql: string) =>
    sql.includes("total_changes") ? { c: state.changes } : null,
  getAllSync: (sql: string) => {
    if (sql.includes("FROM persons")) {
      state.personReads += 1;
      return persons;
    }
    if (sql.includes("FROM unions")) {
      return [{ id: "u", partner_1_id: "a", partner_2_id: "b" }];
    }
    if (sql.includes("FROM children")) {
      return [{ union_id: "u", child_id: "c", relationship_type: "BIOLOGICAL" }];
    }
    return [];
  },
};

jest.mock("@/lib/db/database", () => ({ getDatabase: () => fakeDb }));

import {
  clearKinshipDatasetCache,
  loadKinshipDataset,
} from "@/lib/db/kinshipLoader";

describe("loadKinshipDataset cache", () => {
  beforeEach(() => {
    state.changes = 0;
    state.personReads = 0;
    clearKinshipDatasetCache();
  });

  it("reads the database once while nothing changes", () => {
    const first = loadKinshipDataset();
    for (let i = 0; i < 50; i++) loadKinshipDataset();
    expect(state.personReads).toBe(1);
    expect(loadKinshipDataset()).toBe(first);
    expect(first.allUnions[0].childships.map((c) => c.childId)).toEqual(["c"]);
    expect(first.unionsAsChildFor("c").map((u) => u.unionId)).toEqual(["u"]);
  });

  it("reloads after any row changes or the cache is cleared", () => {
    const first = loadKinshipDataset();
    state.changes += 1;
    const second = loadKinshipDataset();
    expect(second).not.toBe(first);
    expect(state.personReads).toBe(2);
    clearKinshipDatasetCache();
    loadKinshipDataset();
    expect(state.personReads).toBe(3);
  });
});
