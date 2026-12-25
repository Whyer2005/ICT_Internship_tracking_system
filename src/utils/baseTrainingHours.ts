// =====================================================================
// ชั่วโมงพื้นฐาน (นำเข้าจาก "รายงานสรุปชั่วโมงกิจกรรม" ของมหาวิทยาลัย — ยืนยันโดยผู้ใช้ 1 ธ.ค. 2569)
// - ชั่วโมงกิจกรรมของมหาวิทยาลัย = Soft Skill · ชั่วโมงกิจกรรมของคณะ = Soft Skill ของคณะ (FACULTY_HARD · 3 ธ.ค. 2569)
// - เก็บเป็น TrainingRecord (อนุมัติแล้ว) source = BASE_IMPORT — นิสิตละไม่เกิน 1 รายการต่อประเภท นำเข้าซ้ำ = อัปเดตตัวเลข
// - ชั่วโมงเสริม (นิสิตยื่นเอง / Check-in / เจ้าหน้าที่หรืออาจารย์เพิ่ม) เป็นคนละรายการ นับรวมกันตอนเช็คเกณฑ์ (src/utils/trainingHours.ts)
// =====================================================================

export const BASE_HOURS_SOURCE = "BASE_IMPORT";

export type BaseSkillType = "SOFT" | "HARD";

/** คอลัมน์ในไฟล์ (SOFT / HARD) → skillType ที่บันทึกจริง: กิจกรรมคณะ = Soft skill ของคณะ */
export const BASE_RECORD_SKILL_TYPE: Record<BaseSkillType, "SOFT" | "FACULTY_HARD"> = {
  SOFT: "SOFT",
  HARD: "FACULTY_HARD",
};

export const BASE_HOURS_TITLE: Record<BaseSkillType, string> = {
  SOFT: "ชั่วโมงพื้นฐาน — กิจกรรมมหาวิทยาลัย",
  HARD: "ชั่วโมงพื้นฐาน — กิจกรรมคณะ",
};

/** ข้อความแจ้งการเปลี่ยนแปลงตอนนำเข้า — คอลัมน์ HARD ของไฟล์ = กิจกรรมคณะ = Soft คณะ (ไม่ใช่ Hard · SCRUM-147) */
export const BASE_HOURS_CHANGE_LABEL: Record<BaseSkillType, string> = {
  SOFT: "ชั่วโมงพื้นฐาน Soft ม. (กิจกรรมมหาวิทยาลัย)",
  HARD: "ชั่วโมงพื้นฐาน Soft คณะ (กิจกรรมคณะ)",
};

interface ExistingRecord {
  id: number;
  skillType: string;
  source?: string | null;
  title?: string | null;
  hours: number;
}

export type BaseHoursAction =
  | { kind: "create"; skillType: BaseSkillType; hours: number }
  | { kind: "update"; skillType: BaseSkillType; id: number; from: number; hours: number };

/** ชั่วโมงพื้นฐานปัจจุบันของนิสิต (รวมรายการ BASE_IMPORT ของประเภทนั้น) */
export function currentBaseHours(records: ExistingRecord[], skillType: BaseSkillType): number {
  return records
    .filter((t) => t.skillType === BASE_RECORD_SKILL_TYPE[skillType] && t.source === BASE_HOURS_SOURCE)
    .reduce((sum, t) => sum + t.hours, 0);
}

/**
 * สิ่งที่ต้องทำกับชั่วโมงพื้นฐานของนิสิต 1 คน
 * - ไฟล์ไม่มีค่าของประเภทนั้น (null) → ไม่แตะ
 * - มีรายการเดิม และตัวเลขต่าง → อัปเดต (รวมถึงเป็น 0)
 * - ยังไม่มีรายการ และชั่วโมง > 0 → สร้างใหม่
 */
export function planBaseHours(
  records: ExistingRecord[],
  incoming: Partial<Record<BaseSkillType, number | null | undefined>>
): BaseHoursAction[] {
  const actions: BaseHoursAction[] = [];
  (["SOFT", "HARD"] as BaseSkillType[]).forEach((skillType) => {
    const hours = incoming[skillType];
    if (typeof hours !== "number" || !Number.isInteger(hours) || hours < 0) return;
    const existing = records.find((t) => t.skillType === BASE_RECORD_SKILL_TYPE[skillType] && t.source === BASE_HOURS_SOURCE);
    if (existing) {
      if (existing.hours !== hours) actions.push({ kind: "update", skillType, id: existing.id, from: existing.hours, hours });
    } else if (hours > 0) {
      actions.push({ kind: "create", skillType, hours });
    }
  });
  return actions;
}

/** รายการชั่วโมงที่คณะ/อาจารย์เป็นผู้บันทึก (นิสิตลบ/แก้เองไม่ได้) */
export function isFacultyTrainingSource(source: string | null | undefined): boolean {
  return source === "STAFF_IMPORT" || source === "ADMIN_IMPORT" || source === BASE_HOURS_SOURCE;
}

// =====================================================================
// ชั่วโมงในไฟล์นำเข้ารายชื่อนิสิต — ใช้แสดงคอลัมน์ "เดิม → ใหม่" ในหน้าพรีวิว และโหมด "อัปเดตเฉพาะชั่วโมง" (CR-052 · SCRUM-146)
// =====================================================================

/** รายการชั่วโมงที่มาจากคอลัมน์ Soft/Hard (ระบบ Co-op) ของไฟล์นำเข้า — แยกจาก Check-in / เจ้าหน้าที่เพิ่มเอง ที่ใช้ source STAFF_IMPORT เหมือนกัน */
export function isCoopHoursImportRecord(t: { source?: string | null; title?: string | null }): boolean {
  return t.source === "STAFF_IMPORT" && String(t.title || "").includes("นำเข้าจากระบบ Co-op");
}

export type ImportHourKey = "baseSoft" | "baseFaculty" | "coopSoft" | "coopHard";

export const IMPORT_HOUR_KEYS: ImportHourKey[] = ["baseSoft", "baseFaculty", "coopSoft", "coopHard"];

/** หัวคอลัมน์สั้นในตารางพรีวิว */
export const IMPORT_HOUR_LABEL: Record<ImportHourKey, string> = {
  baseSoft: "Soft ม.",
  baseFaculty: "Soft คณะ",
  coopSoft: "Soft (Co-op)",
  coopHard: "Hard (Co-op)",
};

/** ข้อความในกล่อง Update Detection / ผลการนำเข้า */
export const IMPORT_HOUR_CHANGE_LABEL: Record<ImportHourKey, string> = {
  baseSoft: BASE_HOURS_CHANGE_LABEL.SOFT,
  baseFaculty: BASE_HOURS_CHANGE_LABEL.HARD,
  coopSoft: "ชั่วโมง Soft Skill (Co-op)",
  coopHard: "ชั่วโมง Hard Skill (Co-op)",
};

export interface ImportHourRow {
  baseSoftHours?: number | null;
  baseHardHours?: number | null;
  softSkillHours?: number | null;
  hardSkillHours?: number | null;
}

export interface ImportHourDiff {
  from: number;
  to: number;
  changed: boolean;
}

function importHourValue(row: ImportHourRow, key: ImportHourKey): number | null {
  const raw =
    key === "baseSoft" ? row.baseSoftHours : key === "baseFaculty" ? row.baseHardHours : key === "coopSoft" ? row.softSkillHours : row.hardSkillHours;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return null;
  // ชั่วโมงพื้นฐานรับเฉพาะจำนวนเต็ม (เหมือน planBaseHours)
  if ((key === "baseSoft" || key === "baseFaculty") && !Number.isInteger(raw)) return null;
  return raw;
}

/** คอลัมน์ชั่วโมงที่ไฟล์มี (มีค่าอย่างน้อย 1 แถว) */
export function importHourColumns(rows: ImportHourRow[]): Record<ImportHourKey, boolean> {
  const cols = { baseSoft: false, baseFaculty: false, coopSoft: false, coopHard: false };
  for (const row of rows) {
    for (const key of IMPORT_HOUR_KEYS) {
      if (!cols[key] && importHourValue(row, key) !== null) cols[key] = true;
    }
  }
  return cols;
}

/**
 * ชั่วโมงเดิมในระบบ → ค่าในไฟล์ ของนิสิต 1 คน (เฉพาะคอลัมน์ที่แถวนี้มีค่า)
 * นิสิตที่ยังไม่มีในระบบ ส่ง records = [] (เดิม = 0)
 * changed ตรงกับสิ่งที่ import-confirm จะบันทึกจริง (planBaseHours / Co-op สร้างเมื่อ > 0 หรืออัปเดตเมื่อต่าง)
 */
export function importHourDiff(records: ExistingRecord[], row: ImportHourRow): Partial<Record<ImportHourKey, ImportHourDiff>> {
  const out: Partial<Record<ImportHourKey, ImportHourDiff>> = {};
  for (const key of IMPORT_HOUR_KEYS) {
    const to = importHourValue(row, key);
    if (to === null) continue;
    let from: number;
    if (key === "baseSoft" || key === "baseFaculty") {
      from = currentBaseHours(records, key === "baseSoft" ? "SOFT" : "HARD");
    } else {
      const skillType = key === "coopSoft" ? "SOFT" : "FACULTY_HARD";
      from = records.filter((t) => t.skillType === skillType && isCoopHoursImportRecord(t)).reduce((sum, t) => sum + t.hours, 0);
    }
    out[key] = { from, to, changed: from !== to };
  }
  return out;
}

/** มีคอลัมน์ชั่วโมงอย่างน้อย 1 คอลัมน์ที่เปลี่ยน */
export function hasImportHourChange(diff: Partial<Record<ImportHourKey, ImportHourDiff>>): boolean {
  return IMPORT_HOUR_KEYS.some((key) => diff[key]?.changed);
}

/** ข้อความ "ชั่วโมงพื้นฐาน Soft ม. (กิจกรรมมหาวิทยาลัย): 6 -> 12 ชม." ของคอลัมน์ที่เปลี่ยน */
export function importHourChangeTexts(diff: Partial<Record<ImportHourKey, ImportHourDiff>>): string[] {
  return IMPORT_HOUR_KEYS.filter((key) => diff[key]?.changed).map(
    (key) => `${IMPORT_HOUR_CHANGE_LABEL[key]}: ${diff[key]!.from} -> ${diff[key]!.to} ชม.`
  );
}

export type StudentImportMode = "full" | "hoursOnly";

/** โหมดที่ระบบเลือกให้: ไฟล์มีคอลัมน์ชั่วโมง = อัปเดตเฉพาะชั่วโมง (ไม่เพิ่มนิสิตใหม่) · เจ้าหน้าที่เปลี่ยนเองได้ */
export function suggestStudentImportMode(columns: Record<ImportHourKey, boolean>): StudentImportMode {
  return IMPORT_HOUR_KEYS.some((key) => columns[key]) ? "hoursOnly" : "full";
}
