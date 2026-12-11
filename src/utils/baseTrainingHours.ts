// =====================================================================
// ชั่วโมงพื้นฐาน (นำเข้าจาก "รายงานสรุปชั่วโมงกิจกรรม" ของมหาวิทยาลัย — ยืนยันโดยผู้ใช้ 1 ธ.ค. 2569)
// - ชั่วโมงกิจกรรมของมหาวิทยาลัย = Soft Skill · ชั่วโมงกิจกรรมของคณะ = Hard Skill ของคณะ (FACULTY_HARD · 3 ธ.ค. 2569)
// - เก็บเป็น TrainingRecord (อนุมัติแล้ว) source = BASE_IMPORT — นิสิตละไม่เกิน 1 รายการต่อประเภท นำเข้าซ้ำ = อัปเดตตัวเลข
// - ชั่วโมงเสริม (นิสิตยื่นเอง / Check-in / เจ้าหน้าที่หรืออาจารย์เพิ่ม) เป็นคนละรายการ นับรวมกันตอนเช็คเกณฑ์ (src/utils/trainingHours.ts)
// =====================================================================

export const BASE_HOURS_SOURCE = "BASE_IMPORT";

export type BaseSkillType = "SOFT" | "HARD";

/** คอลัมน์ในไฟล์ (SOFT / HARD) → skillType ที่บันทึกจริง: กิจกรรมคณะ = Hard skill ของคณะ */
export const BASE_RECORD_SKILL_TYPE: Record<BaseSkillType, "SOFT" | "FACULTY_HARD"> = {
  SOFT: "SOFT",
  HARD: "FACULTY_HARD",
};

export const BASE_HOURS_TITLE: Record<BaseSkillType, string> = {
  SOFT: "ชั่วโมงพื้นฐาน — กิจกรรมมหาวิทยาลัย",
  HARD: "ชั่วโมงพื้นฐาน — กิจกรรมคณะ",
};

export const BASE_HOURS_CHANGE_LABEL: Record<BaseSkillType, string> = {
  SOFT: "ชั่วโมงพื้นฐาน Soft (กิจกรรมมหาวิทยาลัย)",
  HARD: "ชั่วโมงพื้นฐาน Hard (กิจกรรมคณะ)",
};

interface ExistingRecord {
  id: number;
  skillType: string;
  source?: string | null;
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
