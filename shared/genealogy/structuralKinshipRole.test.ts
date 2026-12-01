import {
  structuralKinshipLabelForLocale,
  type StructuralKinshipUnion,
} from "./structuralKinshipRole";

const people = new Map([
  ["f", { id: "f", gender: "MALE" as const }],
  ["w", { id: "w", gender: "FEMALE" as const }],
  ["c1", { id: "c1", gender: "FEMALE" as const }],
  ["c2", { id: "c2", gender: "MALE" as const }],
  ["sil", { id: "sil", gender: "MALE" as const }],
  ["p", { id: "p", gender: "MALE" as const }],
  ["mom", { id: "mom", gender: "FEMALE" as const }],
]);

const unions: StructuralKinshipUnion[] = [
  {
    partner1Id: "f",
    partner2Id: "w",
    childships: [
      { childId: "c1", relationshipType: "BIOLOGICAL" },
      { childId: "c2", relationshipType: "BIOLOGICAL" },
    ],
  },
  {
    partner1Id: "p",
    partner2Id: "mom",
    childships: [{ childId: "f", relationshipType: "BIOLOGICAL" }],
  },
  {
    partner1Id: "c1",
    partner2Id: "sil",
    childships: [],
  },
];

describe("structuralKinshipRole", () => {
  it("labels focal children consistently", () => {
    expect(
      structuralKinshipLabelForLocale("f", "c1", people, unions, "en"),
    ).toBe("Daughter");
    expect(
      structuralKinshipLabelForLocale("f", "c2", people, unions, "en"),
    ).toBe("Son");
  });

  it("labels child-in-law", () => {
    expect(
      structuralKinshipLabelForLocale("f", "sil", people, unions, "en"),
    ).toBe("Son-in-law");
  });

  it("labels spouse and parent", () => {
    expect(
      structuralKinshipLabelForLocale("f", "w", people, unions, "en"),
    ).toBe("Wife");
    expect(
      structuralKinshipLabelForLocale("f", "p", people, unions, "en"),
    ).toBe("Father");
  });
});

describe("structuralKinshipRole — siblings' families and in-laws", () => {
  const ppl = new Map([
    ["me", { id: "me", gender: "MALE" as const }],
    ["wife", { id: "wife", gender: "FEMALE" as const }],
    ["dad", { id: "dad", gender: "MALE" as const }],
    ["mum", { id: "mum", gender: "FEMALE" as const }],
    ["bro", { id: "bro", gender: "MALE" as const }],
    ["broWife", { id: "broWife", gender: "FEMALE" as const }],
    ["broSon", { id: "broSon", gender: "MALE" as const }],
    ["sis", { id: "sis", gender: "FEMALE" as const }],
    ["sisHusband", { id: "sisHusband", gender: "MALE" as const }],
    ["sisDaughter", { id: "sisDaughter", gender: "FEMALE" as const }],
    ["wifeDad", { id: "wifeDad", gender: "MALE" as const }],
    ["wifeMum", { id: "wifeMum", gender: "FEMALE" as const }],
    ["wifeBro", { id: "wifeBro", gender: "MALE" as const }],
    ["wifeSis", { id: "wifeSis", gender: "FEMALE" as const }],
  ]);
  const u: StructuralKinshipUnion[] = [
    { partner1Id: "me", partner2Id: "wife", childships: [] },
    {
      partner1Id: "dad",
      partner2Id: "mum",
      childships: [{ childId: "me" }, { childId: "bro" }, { childId: "sis" }],
    },
    { partner1Id: "bro", partner2Id: "broWife", childships: [{ childId: "broSon" }] },
    {
      partner1Id: "sisHusband",
      partner2Id: "sis",
      childships: [{ childId: "sisDaughter" }],
    },
    {
      partner1Id: "wifeDad",
      partner2Id: "wifeMum",
      childships: [{ childId: "wife" }, { childId: "wifeBro" }, { childId: "wifeSis" }],
    },
  ];
  const label = (id: string, locale: "en" | "ur") =>
    structuralKinshipLabelForLocale("me", id, ppl, u, locale);

  it("labels a sibling's children as nephew and niece, not uncle or aunt", () => {
    expect(label("broSon", "en")).toBe("Nephew");
    expect(label("sisDaughter", "en")).toBe("Niece");
    expect(label("broSon", "ur")).toBe("بھتیجا");
    expect(label("sisDaughter", "ur")).toBe("بھانجی");
  });

  it("labels a sibling's spouse as a sibling-in-law", () => {
    expect(label("broWife", "en")).toBe("Sister-in-law");
    expect(label("sisHusband", "en")).toBe("Brother-in-law");
    expect(label("broWife", "ur")).toBe("بھابھی");
    expect(label("sisHusband", "ur")).toBe("بہنوئی");
  });

  it("labels the spouse's parents and siblings with Urdu terms", () => {
    expect(label("wifeDad", "en")).toBe("Father-in-law");
    expect(label("wifeMum", "ur")).toBe("ساس");
    expect(label("wifeBro", "en")).toBe("Brother-in-law");
    expect(label("wifeBro", "ur")).toBe("سالا");
    expect(label("wifeSis", "ur")).toBe("سالی");
  });

  it("still labels siblings and spouse", () => {
    expect(label("bro", "en")).toBe("Brother");
    expect(label("wife", "ur")).toBe("بیوی");
  });
});
