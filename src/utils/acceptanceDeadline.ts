// =====================================================================
// วันสุดท้ายส่งแบบตอบรับ (SCRUM-191 · CR-079 · BR-26) — ล็อกจริง
// - เลยวันแล้วนิสิตอัปโหลด / เปลี่ยนไฟล์เองไม่ได้ → ติดต่อพี่จอมที่ห้องสำนักงาน (เจ้าหน้าที่กรอกแทนได้ · อาจารย์ประจำวิชาบันทึกผลได้)
// - ส่งทันแล้วแต่อาจารย์ส่งกลับให้แก้ = ยังแก้ได้ แม้เลยวัน
// - ใช้วันของรอบออกฝึกที่ผูกไว้ · ไม่ผูกรอบ / ไม่ตั้งวัน = ไม่ล็อก · วันสุดท้ายยังส่งได้
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
// =====================================================================
import { todayYmdBangkok, ymd } from "./internshipWindowRules";
import { CONTACT_STAFF_TEXT } from "./staffFill";
import { thaiShortDate } from "./trainingDeadline";

export interface AcceptanceLock {
  deadline: string; // YYYY-MM-DD · "" = ไม่กำหนด
  locked: boolean;
  message: string;
}

export function acceptanceLockOf(
  window: { acceptanceDeadline?: Date | null } | null | undefined,
  wf: { advisorAcceptanceStatus?: string } | null | undefined,
  today: string = todayYmdBangkok()
): AcceptanceLock {
  const deadline = ymd(window?.acceptanceDeadline);
  const locked = Boolean(deadline) && today > deadline && wf?.advisorAcceptanceStatus !== "RETURNED";
  return { deadline, locked, message: locked ? `ปิดรับแบบตอบรับแล้ว (วันสุดท้าย ${thaiShortDate(deadline)}) — ${CONTACT_STAFF_TEXT}` : "" };
}
