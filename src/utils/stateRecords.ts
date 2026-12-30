// แปลง state งานเอกสาร (SuperAdminState) ↔ แถวในตาราง AppState (SCRUM-199)
// 1 แถวต่อ 1 รายการ และบันทึกเฉพาะรายการ/ช่องที่เปลี่ยน → คนละคนบันทึกพร้อมกันไม่ทับกัน
// ไฟล์นี้ไม่แตะฐานข้อมูล (ทดสอบได้ตรง ๆ: tests/stateRecords.test.ts) — อ่าน/เขียนจริงอยู่ที่ superAdminStore.ts
import type { SuperAdminState } from "./superAdminStore";

/**
 * รูปแบบของแต่ละหมวด
 * - one: อ็อบเจกต์เดียวทั้งหมวด · map: อ็อบเจกต์ key → รายการ · list: อาร์เรย์ของรายการที่มี id · names: อาร์เรย์ข้อความ
 */
export type SectionKind = "one" | "map" | "list" | "names";

export const STATE_SECTIONS: Record<keyof SuperAdminState, SectionKind> = {
  academicConfig: "one",
  trainingEvents: "list",
  companyMasterData: "list",
  dismissedCompanyNames: "names",
  docWorkflowMap: "map",
  archivedApplications: "list",
  studentRoundsMap: "map",
  letterBatches: "map",
  companyInfoEditUnlocks: "map",
  companyInfoById: "map",
  companyChoiceByStudent: "map",
  issueReports: "list",
  profileEditUnlocks: "map",
  profileEditHistory: "map",
  companyMergeLogs: "list",
};

export type Section = keyof SuperAdminState;
export const SECTION_NAMES = Object.keys(STATE_SECTIONS) as Section[];
/** key ของหมวดแบบ one */
export const ONE_KEY = "config";

/** รายการ 1 แถวตามที่อ่านจากฐานข้อมูล (เก็บเป็นข้อความ JSON ไว้เทียบว่าเปลี่ยนไหม) */
export interface RecordSnapshot {
  json: string;
  sort: number;
}
export type SectionSnapshot = ReadonlyMap<string, RecordSnapshot>;

export interface RecordChange {
  section: string;
  key: string;
  op: "insert" | "update" | "delete";
  /** ค่าเต็มของรายการ (ใช้เมื่อเพิ่มใหม่ หรือค่าเดิมไม่ใช่อ็อบเจกต์) */
  data: unknown;
  /** update ที่เป็นอ็อบเจกต์: เฉพาะช่องที่เปลี่ยน · null = เขียนทับทั้งรายการ */
  patch: Record<string, unknown> | null;
  /** ช่องที่ถูกลบออกจากอ็อบเจกต์ */
  removed: string[];
  sort: number;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** แถวของหมวด → ค่าที่โค้ดใช้ (สร้างใหม่ทุกครั้ง แก้ได้โดยไม่กระทบของเดิม) */
export function readSection(kind: SectionKind, snapshot: SectionSnapshot): unknown {
  if (kind === "one") return JSON.parse(snapshot.get(ONE_KEY)?.json ?? "{}");
  const rows = [...snapshot].sort((a, b) => a[1].sort - b[1].sort || (a[0] < b[0] ? -1 : 1));
  if (kind === "map") return Object.fromEntries(rows.map(([key, r]) => [key, JSON.parse(r.json)]));
  return rows.map(([, r]) => JSON.parse(r.json));
}

/** ค่าที่โค้ดใช้ → รายการ [key, ค่า] ตามลำดับ */
function entriesOf(section: string, kind: SectionKind, value: unknown): Array<[string, unknown]> {
  if (value === undefined || value === null) return [];
  if (kind === "one") return [[ONE_KEY, value]];
  if (kind === "map") return Object.entries(value as object).filter(([, v]) => v !== undefined);
  const list = value as unknown[];
  const entries = list.map((v): [string, unknown] => [kind === "names" ? String(v) : String((v as { id?: unknown })?.id ?? ""), v]);
  const seen = new Set<string>();
  for (const [key] of entries) {
    if (!key) throw new Error(`${section}: มีรายการที่ไม่มี id`);
    if (seen.has(key)) throw new Error(`${section}: id ซ้ำ (${key})`);
    seen.add(key);
  }
  return entries;
}

/** ลำดับของแต่ละรายการ: รายการเดิมใช้เลขเดิม รายการใหม่แทรกระหว่างเพื่อนบ้าน · ถ้าสลับที่กันแล้วให้เลขใหม่ทั้งหมวด */
function assignSort(keys: string[], snapshot: SectionSnapshot): number[] {
  const known = keys.map((k) => snapshot.get(k)?.sort);
  const old = known.filter((s): s is number => s !== undefined);
  if (old.some((s, i) => i > 0 && s <= old[i - 1])) return keys.map((_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < keys.length; i++) {
    if (known[i] !== undefined) { out.push(known[i]!); continue; }
    let end = i;
    while (end < keys.length && known[end] === undefined) end++;
    const count = end - i;
    const before = i > 0 ? out[i - 1] : undefined;
    const after = end < keys.length ? known[end] : undefined;
    for (let j = 0; j < count; j++) {
      if (before === undefined && after === undefined) out.push(j);
      else if (before === undefined) out.push(after! - count + j);
      else if (after === undefined) out.push(before + 1 + j);
      else out.push(before + ((after - before) * (j + 1)) / (count + 1));
    }
    i = end - 1;
  }
  return out;
}

/** เทียบค่าปัจจุบันกับตอนที่โหลด → รายการที่ต้องเขียน + snapshot หลังบันทึก */
export function diffSection(section: string, kind: SectionKind, snapshot: SectionSnapshot, value: unknown): { changes: RecordChange[]; next: SectionSnapshot } {
  const entries = entriesOf(section, kind, value);
  // map ที่ key เป็นตัวเลข JavaScript เรียงให้เองเสมอ ลำดับจึงไม่มีความหมาย → ใช้เลขเดิม/ต่อท้าย
  const numericMap = kind === "map" && entries.every(([k]) => /^\d+$/.test(k));
  const sorts = numericMap ? entries.map(([k]) => snapshot.get(k)?.sort ?? 0) : assignSort(entries.map(([k]) => k), snapshot);
  const changes: RecordChange[] = [];
  const next = new Map<string, RecordSnapshot>();
  entries.forEach(([key, data], i) => {
    const json = JSON.stringify(data);
    const sort = sorts[i];
    const before = snapshot.get(key);
    next.set(key, { json, sort });
    if (!before) { changes.push({ section, key, op: "insert", data, patch: null, removed: [], sort }); return; }
    if (before.json === json && before.sort === sort) return;
    const old = JSON.parse(before.json), now = JSON.parse(json);
    let patch: Record<string, unknown> | null = null;
    let removed: string[] = [];
    if (isPlainObject(old) && isPlainObject(now)) {
      patch = Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(old[k])));
      removed = Object.keys(old).filter((k) => !(k in now));
      if (Object.keys(patch).length === 0 && removed.length === 0 && before.sort === sort) return; // ต่างแค่ลำดับช่อง
    }
    changes.push({ section, key, op: "update", data: now, patch, removed, sort });
  });
  for (const [key, r] of snapshot) if (!next.has(key)) changes.push({ section, key, op: "delete", data: null, patch: null, removed: [], sort: r.sort });
  return { changes, next };
}
