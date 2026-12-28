// =====================================================================
// วันปิดรับชั่วโมงอบรมที่นิสิตยื่นเอง (SCRUM-167 · ประชุม 15 ธ.ค. 2569 [P21])
// - พี่จอมตั้งในรอบออกฝึก (InternshipWindow.trainingDeadline) แยกรุ่น × สาขา × รอบ · ว่าง = ไม่ล็อก
// - เลยวันปิด = นิสิตยื่น / แก้ / ลบรายการชั่วโมงเองไม่ได้ (ล็อกจริง เหมือนวันสุดท้ายส่งแบบตอบรับ — acceptanceDeadline.ts)
//   เจ้าหน้าที่นำเข้า / Check-in / อาจารย์เพิ่มชั่วโมงให้ และอาจารย์ตรวจรายการที่ค้าง ยังทำได้ตามปกติ
// - วันไหนใช้กับนิสิตคนไหน:
//   ผูกรอบออกฝึกแล้ว = วันปิดของรอบนั้น
//   ยังไม่ผูก = รอบของรุ่น/สาขาที่ยังไม่จบ → ใช้วันที่ "ช้าที่สุด" (มีรอบไหนไม่ตั้งวันปิด = ไม่ล็อก) — กันนิสิตโดนล็อกเร็วเกิน
// - ยื่นได้ถึงสิ้นวันปิด (วันปิดยังยื่นได้)
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
// =====================================================================
import { todayYmdBangkok, ymd } from "./internshipWindowRules";

export interface TrainingDeadlineWindow {
  id: number;
  trainingDeadline?: Date | null;
  isCompleted?: boolean | null;
  status?: string;
}

export interface TrainingDeadlineInfo {
  deadline: string | null; // YYYY-MM-DD · null = ไม่ล็อก
  locked: boolean;
  daysLeft: number | null; // วันที่เหลือ (0 = วันนี้วันสุดท้าย · ติดลบ = เลยแล้ว)
}

const NO_DEADLINE: TrainingDeadlineInfo = { deadline: null, locked: false, daysLeft: null };

function daysBetween(fromYmd: string, toYmd: string): number {
  const a = Date.parse(`${fromYmd}T00:00:00Z`);
  const b = Date.parse(`${toYmd}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

/** วันปิดรับชั่วโมงอบรมที่ใช้กับนิสิตคนหนึ่ง + ล็อกแล้วหรือยัง */
export function resolveTrainingDeadline(input: {
  boundWindow?: TrainingDeadlineWindow | null;
  candidateWindows?: TrainingDeadlineWindow[];
  today?: string;
}): TrainingDeadlineInfo {
  const today = input.today || todayYmdBangkok();
  let deadline = "";
  if (input.boundWindow) {
    deadline = ymd(input.boundWindow.trainingDeadline);
  } else {
    const active = (input.candidateWindows || []).filter((w) => !w.isCompleted && w.status !== "COMPLETED");
    if (!active.length) return NO_DEADLINE;
    const dates = active.map((w) => ymd(w.trainingDeadline));
    if (dates.some((d) => !d)) return NO_DEADLINE; // มีรอบที่ยังไม่ตั้งวันปิด = ยังยื่นได้
    deadline = dates.sort().pop() || "";
  }
  if (!deadline) return NO_DEADLINE;
  const daysLeft = daysBetween(today, deadline);
  return { deadline, locked: daysLeft < 0, daysLeft };
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** "2027-03-15" → "15 มี.ค. 2570" */
export function thaiShortDate(ymdText: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymdText || "");
  if (!m) return ymdText || "";
  return `${parseInt(m[3], 10)} ${TH_MONTHS[parseInt(m[2], 10) - 1]} ${parseInt(m[1], 10) + 543}`;
}

export function trainingDeadlineLockedMessage(deadline: string): string {
  return `ปิดรับการยื่นชั่วโมงอบรมแล้ว (วันสุดท้าย ${thaiShortDate(deadline)}) — ถ้าต้องการเพิ่มชั่วโมง ติดต่ออาจารย์ประจำวิชา`;
}
