// =====================================================================
// เกณฑ์ชั่วโมงอบรมก่อนออกฝึก (ปรับ 3 ธ.ค. 2569)
// - Soft Skill 12 ชม. · Soft Skill ของคณะ 6 ชม. · Hard Skill 12 ชม. · รวม 30 ชม.
// - Soft Skill ของคณะ เก็บใน DB เป็น skillType "FACULTY_HARD" (ชื่อเดิม ไม่ย้ายข้อมูล) · นับอยู่ในกลุ่ม Soft (14 ธ.ค. 2569)
// - แต่ละหมวดนับแยก ต้องครบเกณฑ์ของตัวเอง (ส่วนที่เกินไม่นับข้ามหมวด)
// - Soft ของคณะ (FACULTY_HARD) = ชั่วโมงที่อาจารย์/เจ้าหน้าที่เพิ่มหรือนำเข้าให้ · นิสิตยื่นเองได้เฉพาะ Soft / Hard
// - จุดเดียวของเกณฑ์: หน้าเว็บรับค่าจาก trainingRulesDataScript() (ฝังในหน้า) ผ่าน window.TrainingRules
//   (src/client/components/training_rules.ts) — แก้เกณฑ์ที่ไฟล์นี้ไฟล์เดียว
// =====================================================================

export type TrainingSkillType = "SOFT" | "HARD" | "FACULTY_HARD";

export const TRAINING_SKILL_TYPES: TrainingSkillType[] = ["SOFT", "HARD", "FACULTY_HARD"];

export const TRAINING_REQUIRED_HOURS: Record<TrainingSkillType, number> = {
  SOFT: 12,
  HARD: 12,
  FACULTY_HARD: 6,
};

export const TRAINING_TOTAL_REQUIRED_HOURS =
  TRAINING_REQUIRED_HOURS.SOFT + TRAINING_REQUIRED_HOURS.HARD + TRAINING_REQUIRED_HOURS.FACULTY_HARD;

export const TRAINING_SKILL_LABEL: Record<TrainingSkillType, string> = {
  SOFT: "Soft skill",
  HARD: "Hard skill",
  FACULTY_HARD: "Soft skill ของคณะ",
};

export function isTrainingSkillType(v: unknown): v is TrainingSkillType {
  return TRAINING_SKILL_TYPES.includes(v as TrainingSkillType);
}

export interface TrainingHoursSummary {
  soft: number;
  hard: number;
  facultyHard: number;
}

/** รวมชั่วโมงตามหมวด (onlyApproved = นับเฉพาะรายการที่ผ่านแล้ว) */
export function sumTrainingHours(
  records: Array<{ skillType: string; hours: number; status?: string | null }> | null | undefined,
  onlyApproved = true
): TrainingHoursSummary {
  const sum: TrainingHoursSummary = { soft: 0, hard: 0, facultyHard: 0 };
  for (const t of records || []) {
    if (onlyApproved && t.status !== "APPROVED") continue;
    const h = Number(t.hours) || 0;
    if (t.skillType === "SOFT") sum.soft += h;
    else if (t.skillType === "HARD") sum.hard += h;
    else if (t.skillType === "FACULTY_HARD") sum.facultyHard += h;
  }
  return sum;
}

/** Soft ยังไม่ครบ = Soft ทั่วไป หรือ Soft ของคณะ ข้อใดข้อหนึ่งยังไม่ถึงเกณฑ์ */
export function isSoftLacking(s: TrainingHoursSummary): boolean {
  return s.soft < TRAINING_REQUIRED_HOURS.SOFT || s.facultyHard < TRAINING_REQUIRED_HOURS.FACULTY_HARD;
}

export function isHardLacking(s: TrainingHoursSummary): boolean {
  return s.hard < TRAINING_REQUIRED_HOURS.HARD;
}

export function isTrainingComplete(s: TrainingHoursSummary): boolean {
  return !isSoftLacking(s) && !isHardLacking(s);
}

/** ข้อความสั้น เช่น "Soft 12/12 · Soft คณะ 6/6 · Hard 8/12" */
export function trainingHoursText(s: TrainingHoursSummary): string {
  const R = TRAINING_REQUIRED_HOURS;
  return `Soft ${s.soft}/${R.SOFT} · Soft คณะ ${s.facultyHard}/${R.FACULTY_HARD} · Hard ${s.hard}/${R.HARD}`;
}

/**
 * ส่วนที่ยังขาด (นับจากชั่วโมงที่ผ่านแล้ว) — ใช้บอกเหตุที่ยังออกหนังสือส่งตัว / สมัครสหกิจไม่ได้ (SCRUM-168 · OI-19)
 * ครบแล้ว = "" · ตัวอย่าง: "ขาด Soft คณะ 3 ชม., Hard 4 ชม."
 */
export function trainingShortfallText(s: TrainingHoursSummary): string {
  const R = TRAINING_REQUIRED_HOURS;
  const parts: string[] = [];
  if (s.soft < R.SOFT) parts.push(`Soft ${R.SOFT - s.soft} ชม.`);
  if (s.facultyHard < R.FACULTY_HARD) parts.push(`Soft คณะ ${R.FACULTY_HARD - s.facultyHard} ชม.`);
  if (s.hard < R.HARD) parts.push(`Hard ${R.HARD - s.hard} ชม.`);
  return parts.length ? `ขาด ${parts.join(", ")}` : "";
}

/** ชั่วโมงที่ผ่านแล้วจากแถวข้อมูลที่เก็บเป็นตัวเลขแยกช่อง (แถวรายชื่อนิสิต / แถว Export) */
export function hoursSummaryOf(soft: unknown, hard: unknown, facultyHard: unknown): TrainingHoursSummary {
  return { soft: Number(soft) || 0, hard: Number(hard) || 0, facultyHard: Number(facultyHard) || 0 };
}

/** ข้อความเกณฑ์สำหรับหัวการ์ด เช่น "Soft Skill ≥ 12 ชม. · Soft Skill ของคณะ ≥ 6 ชม. · Hard Skill ≥ 12 ชม. (รวม 30 ชม.)" */
export const TRAINING_CRITERIA_TEXT =
  `Soft Skill ≥ ${TRAINING_REQUIRED_HOURS.SOFT} ชม. · Soft Skill ของคณะ ≥ ${TRAINING_REQUIRED_HOURS.FACULTY_HARD} ชม. · ` +
  `Hard Skill ≥ ${TRAINING_REQUIRED_HOURS.HARD} ชม. (รวม ${TRAINING_TOTAL_REQUIRED_HOURS} ชม.)`;

/** ฝังเกณฑ์ลงหน้าเว็บ — อ่านโดย window.TrainingRules (src/client/components/training_rules.ts) */
export function trainingRulesDataScript(): string {
  const data = { required: TRAINING_REQUIRED_HOURS, labels: TRAINING_SKILL_LABEL };
  return `<script type="application/json" id="training-rules-data">${JSON.stringify(data)}</script>`;
}
