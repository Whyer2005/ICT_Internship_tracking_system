// =====================================================================
// เจ้าหน้าที่กรอกแทนนิสิตที่เลยกำหนด รายคน (SCRUM-189 · CR-077 · BR-22.1 · ประชุม 24 ธ.ค. 2569)
// - ไม่เปิดรอบพิเศษทั้งสาขา: เลยกำหนดแล้วนิสิตมาติดต่อเจ้าหน้าที่ด้วยตนเอง เจ้าหน้าที่กรอกให้ (ย้อนหลังได้)
// - ใช้ได้กับ Checklist และแบบตอบรับ · ผ่านกติกาเดียวกับนิสิตทุกข้อ ยกเว้นวันปิดยื่นของรอบ
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
// =====================================================================
import { parseYmd, todayYmdBangkok, WINDOW_STATUS_LABEL, ymd, type WindowStatus } from "./internshipWindowRules";

export type StaffFillAction = "CHECKLIST" | "ACCEPTANCE";

export const STAFF_FILL_ACTION_LABEL: Record<StaffFillAction, string> = {
  CHECKLIST: "Checklist สถานประกอบการ",
  ACCEPTANCE: "แบบตอบรับ",
};

export const STAFF_FILL_REASON_MAX = 300;

/** ข้อความกลางเมื่อเลยกำหนด (ที่ประชุมขอให้บอกนิสิตตรง ๆ ว่าไปหาใคร) */
export const CONTACT_STAFF_TEXT = "ติดต่อพี่จอมที่ห้องสำนักงานด้วยตนเอง";

export interface StaffFillMeta {
  reason: string;
  effectiveDate: string; // YYYY-MM-DD
}

export function validateStaffFill(body: any, today: string = todayYmdBangkok()): { data: StaffFillMeta } | { error: string } {
  const reason = String(body?.reason ?? "").replace(/\s+/g, " ").trim();
  if (!reason) return { error: "กรุณาระบุเหตุผลที่กรอกแทนนิสิต" };
  if (reason.length > STAFF_FILL_REASON_MAX) return { error: `เหตุผลยาวได้ไม่เกิน ${STAFF_FILL_REASON_MAX} ตัวอักษร` };
  const text = String(body?.effectiveDate ?? "").trim() || today;
  const effectiveDate = ymd(parseYmd(text)) === text ? text : "";
  if (!effectiveDate) return { error: "วันที่นิสิตมายื่นไม่ถูกต้อง" };
  if (effectiveDate > today) return { error: "วันที่นิสิตมายื่นต้องไม่เกินวันนี้" };
  if (body?.confirmedInPerson !== true && body?.confirmedInPerson !== "true") {
    return { error: "กรุณายืนยันว่านิสิตมาติดต่อด้วยตนเอง" };
  }
  return { data: { reason, effectiveDate } };
}

interface WindowLike {
  term: string;
  status: WindowStatus;
  openDate?: Date | null;
  closeDate?: Date | null;
}

const thaiDate = (d: Date) => d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** ยื่น Checklist ไม่ได้เพราะรอบ — ข้อความให้นิสิต · มีรอบเปิดอยู่ = "" (windows = รอบของนิสิตที่ยังไม่ได้ใช้) */
export function checklistClosedMessage(windows: WindowLike[], today: string = todayYmdBangkok()): string {
  if (windows.some((w) => w.status === "OPEN" || w.status === "EXTENDED")) return "";
  const next = windows.find((w) => w.status === "NOT_YET_OPEN");
  if (next) return `รอบออกฝึก ${next.term} ของสาขาคุณยังไม่ถึงวันเปิดยื่น${next.openDate ? ` (เปิด ${thaiDate(next.openDate)})` : ""}`;
  // รอบที่เพิ่งปิดล่าสุด (ปิดวันเดียวกัน = รอบที่ออกฝึกก่อน)
  const late = windows
    .filter((w) => w.status !== "COMPLETED" && w.closeDate && today > ymd(w.closeDate))
    .sort((a, b) => ymd(b.closeDate).localeCompare(ymd(a.closeDate)))[0];
  if (late) return `เลยกำหนดยื่น Checklist ของรอบ ${late.term} แล้ว (ปิดเมื่อ ${thaiDate(late.closeDate!)}) — ${CONTACT_STAFF_TEXT}`;
  return "สาขาของคุณยังไม่เปิดรอบยื่นขอฝึกงาน (รอปลดล็อกจากเจ้าหน้าที่คณะ)";
}

/** รอบที่เจ้าหน้าที่เลือกให้นิสิตได้: ทุกรอบที่ยังไม่จบ (รวมที่เลยวันปิดและที่ยังล็อก) */
export function staffFillWindows<T extends { status: WindowStatus }>(windows: T[]): T[] {
  return windows.filter((w) => w.status !== "COMPLETED");
}

export function windowStatusLabel(status: WindowStatus): string {
  return WINDOW_STATUS_LABEL[status];
}
