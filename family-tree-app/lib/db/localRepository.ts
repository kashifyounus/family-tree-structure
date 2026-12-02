import { copy } from "@/content/businessCopy";
import { AppError } from "@/lib/errors/AppError";
import { getDatabase } from "@/lib/db/database";
import { getParentNamesForPerson } from "@/lib/db/parentDisplay";
import { uniqueFamilyCode } from "@/lib/db/familyCode";
import type {
  CreateMemberInput,
  Gender,
  LocalUnionView,
  MemberRecord,
} from "@/lib/data/types";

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
  biradari: string | null;
  bio: string | null;
};

function mapRow(row: PersonRow): MemberRecord {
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
    birthPlace: row.birth_place,
    homeTown: row.home_town,
    currentCity: row.current_city,
    occupation: row.occupation,
    biradari: row.biradari ?? null,
    bio: row.bio,
  };
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `local-${Date.now()}-${Math.random()}`;
}

const NO_PARENTS = { fatherName: null, motherName: null } as const;

/** Father/mother display names for every child, from its first parent union (same rule as getParentNamesForPerson). */
function loadAllParentNames(): Map<
  string,
  { fatherName: string | null; motherName: string | null }
> {
  const db = getDatabase();
  const rows = db.getAllSync<{
    child_id: string;
    union_id: string;
    first_name: string;
    last_name: string;
    gender: string;
  }>(
    `SELECT c.child_id, c.union_id, p.first_name, p.last_name, p.gender
     FROM children c
     JOIN unions u ON u.id = c.union_id
     JOIN persons p ON p.id = u.partner_1_id OR p.id = u.partner_2_id
     ORDER BY c.rowid`,
  );
  const firstUnion = new Map<string, string>();
  const out = new Map<string, { fatherName: string | null; motherName: string | null }>();
  for (const r of rows) {
    const chosen = firstUnion.get(r.child_id);
    if (chosen && chosen !== r.union_id) continue;
    if (!chosen) firstUnion.set(r.child_id, r.union_id);
    const entry = out.get(r.child_id) ?? { fatherName: null, motherName: null };
    const name = `${r.first_name} ${r.last_name}`.trim();
    if (r.gender === "MALE" && !entry.fatherName) entry.fatherName = name;
    else if (r.gender === "FEMALE" && !entry.motherName) entry.motherName = name;
    else if (!entry.fatherName) entry.fatherName = name;
    else if (!entry.motherName) entry.motherName = name;
    out.set(r.child_id, entry);
  }
  return out;
}

export function listLocalMembers(query = ""): MemberRecord[] {
  const db = getDatabase();
  const trimmed = query.trim();
  const rows = trimmed
    ? db.getAllSync<PersonRow>(
        `SELECT * FROM persons WHERE
          family_code LIKE ? OR first_name LIKE ? OR last_name LIKE ?
          OR urdu_first_name LIKE ? OR urdu_last_name LIKE ?
          OR biradari LIKE ?
        ORDER BY updated_at DESC`,
        [
          `%${trimmed}%`,
          `%${trimmed}%`,
          `%${trimmed}%`,
          `%${trimmed}%`,
          `%${trimmed}%`,
          `%${trimmed}%`,
        ],
      )
    : db.getAllSync<PersonRow>(
        "SELECT * FROM persons ORDER BY updated_at DESC",
      );
  /** Every member, no cap: parent names come from one query, not two per row. */
  const parentNames =
    rows.length > 20 ? loadAllParentNames() : null;
  return rows.map((row) => {
    const member = mapRow(row);
    const parents =
      parentNames?.get(row.id) ??
      (parentNames ? NO_PARENTS : getParentNamesForPerson(row.id));
    return {
      ...member,
      fatherName: parents.fatherName,
      motherName: parents.motherName,
    };
  });
}

export function createLocalMember(input: CreateMemberInput): MemberRecord {
  const db = getDatabase();
  const id = newId();
  const familyCode = uniqueFamilyCode();
  const now = new Date().toISOString();

  db.runSync(
    `INSERT INTO persons (
      id, family_code, first_name, last_name, gender,
      urdu_first_name, urdu_last_name, current_city, birth_date, death_date,
      birth_place, home_town, occupation, bio, nickname,
      privacy_level, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MEMBERS_ONLY', ?, ?)`,
    [
      id,
      familyCode,
      input.firstName,
      input.lastName,
      input.gender,
      input.urduFirstName ?? null,
      input.urduLastName ?? null,
      input.currentCity ?? null,
      input.birthDate ?? null,
      input.deathDate ?? null,
      input.birthPlace ?? null,
      input.homeTown ?? null,
      input.occupation ?? null,
      input.bio ?? null,
      input.nickname ?? null,
      now,
      now,
    ],
  );

  const row = db.getFirstSync<PersonRow>("SELECT * FROM persons WHERE id = ?", [
    id,
  ]);
  if (!row) throw new Error("Failed to create member");
  return mapRow(row);
}

export function deleteLocalMember(personId: string): void {
  const db = getDatabase();

  const unionChildCount = db.getFirstSync<{ count: number }>(
    `SELECT COUNT(*) as count FROM children c
     INNER JOIN unions u ON u.id = c.union_id
     WHERE u.partner_1_id = ? OR u.partner_2_id = ?`,
    [personId, personId],
  );

  if (unionChildCount && unionChildCount.count > 0) {
    throw new AppError("VALIDATION", copy.errors.deleteLinkedChildren);
  }

  const asChild = db.getFirstSync<{ count: number }>(
    "SELECT COUNT(*) as count FROM children WHERE child_id = ?",
    [personId],
  );
  if (asChild && asChild.count > 0) {
    throw new AppError("VALIDATION", copy.errors.deleteLinkedAsChild);
  }

  db.runSync("DELETE FROM persons WHERE id = ?", [personId]);
}

export function getLocalMemberByFamilyCode(
  familyCode: string,
): MemberRecord | null {
  const db = getDatabase();
  const row = db.getFirstSync<PersonRow>(
    "SELECT * FROM persons WHERE family_code = ?",
    [familyCode],
  );
  return row ? mapRow(row) : null;
}

export function getLocalUnionsForPerson(personId: string): LocalUnionView[] {
  const db = getDatabase();
  const unions = db.getAllSync<{
    id: string;
    partner_1_id: string;
    partner_2_id: string;
    marriage_date: string | null;
    divorce_date: string | null;
    is_active: number;
  }>(
    `SELECT id, partner_1_id, partner_2_id, marriage_date, divorce_date, is_active FROM unions
     WHERE partner_1_id = ? OR partner_2_id = ?`,
    [personId, personId],
  );

  return unions.map((u) => {
    const p1 = db.getFirstSync<PersonRow>(
      "SELECT * FROM persons WHERE id = ?",
      [u.partner_1_id],
    );
    const p2 = db.getFirstSync<PersonRow>(
      "SELECT * FROM persons WHERE id = ?",
      [u.partner_2_id],
    );
    const children = db.getAllSync<PersonRow>(
      `SELECT p.* FROM persons p
       INNER JOIN children c ON c.child_id = p.id
       WHERE c.union_id = ?`,
      [u.id],
    );
    return {
      id: u.id,
      partner1Id: u.partner_1_id,
      partner2Id: u.partner_2_id,
      partner1Name: p1 ? `${p1.first_name} ${p1.last_name}` : "—",
      partner2Name: p2 ? `${p2.first_name} ${p2.last_name}` : "—",
      marriageDate: u.marriage_date,
      divorceDate: u.divorce_date,
      isActive: u.is_active !== 0,
      children: children.map((c) => ({
        id: c.id,
        name: `${c.first_name} ${c.last_name}`,
        familyCode: c.family_code,
        birthDate: c.birth_date,
        deathDate: c.death_date,
      })),
    };
  });
}

export function countLocalMembers(): number {
  const db = getDatabase();
  const row = db.getFirstSync<{ count: number }>(
    "SELECT COUNT(*) as count FROM persons",
  );
  return row?.count ?? 0;
}
