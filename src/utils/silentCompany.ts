// =====================================================================
// บริษัทเงียบเกิน 2 สัปดาห์ → นิสิตหาที่ใหม่เองได้ หรือเลือกรอต่อ (SCRUM-138 · CR-080 · BR-30.1 ข้อ 2)
// - นับจากวันที่ออกหนังสือขอความอนุเคราะห์ให้นิสิตคนนั้น · ถูกเพิ่มชื่อลงฉบับเดิมทีหลัง = นับจากวันที่เพิ่มชื่อ
// - ใช้เฉพาะคนที่ยัง "รอนัดสัมภาษณ์": ได้วันนัด / มีผลสัมภาษณ์ / มีแบบตอบรับแล้ว = ไม่เข้าเงื่อนไข
// - เลือก "รอต่อ" แล้วเปลี่ยนใจหาที่ใหม่ได้ทุกเมื่อ
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
// =====================================================================
import {
  INTERVIEW_WAIT_ALERT_DAYS,
  interviewContextFor,
  interviewViewOf,
  interviewWaitDays,
  type InterviewWorkflowLike,
  type SubmissionLike,
} from "./interviewStatus";
import { parseYmd, ymd } from "./internshipWindowRules";
import { thaiShortDate } from "./trainingDeadline";

export const SILENT_COMPANY_DAYS = INTERVIEW_WAIT_ALERT_DAYS;
export const NO_RESPONSE_NOTE = "บริษัทไม่ตอบภายใน 2 สัปดาห์ นิสิตเลือกหาที่ใหม่";

export interface SilentWorkflowLike extends InterviewWorkflowLike {
  requestLetterDate?: string;
  requestLetterAddedAt?: string;
  silentWaitAt?: string;
}

/** วันที่เริ่มนับของนิสิตคนนี้ (YYYY-MM-DD) */
export function letterWaitStart(wf: Pick<SilentWorkflowLike, "requestLetterDate" | "requestLetterAddedAt"> | null | undefined): string {
  return wf?.requestLetterAddedAt || wf?.requestLetterDate || "";
}

export interface SilentCompany {
  companyName: string;
  since: string;
  /** วันแรกที่เลือกหาที่ใหม่ได้ */
  dueDate: string;
  days: number;
  due: boolean;
  /** เวลาที่นิสิตเลือกรอต่อ · "" = ยังไม่ได้เลือก */
  waitedAt: string;
}

/** null = ไม่ได้รอบริษัทตอบอยู่ (ยังไม่ออกหนังสือ / บริษัทตอบแล้ว / ได้วันสัมภาษณ์แล้ว) */
export function silentCompanyOf(
  company: { name: string; checklistStatus: unknown; submission?: SubmissionLike | null } | null | undefined,
  wf: SilentWorkflowLike | null | undefined,
  today: string
): SilentCompany | null {
  if (!company || String(company.checklistStatus) !== "APPROVED") return null;
  const ctx = interviewContextFor(company.name, wf);
  if (!ctx.letterIssued) return null;
  const since = letterWaitStart(wf);
  const days = interviewWaitDays(interviewViewOf(company.submission, ctx), since, today);
  if (days === null) return null;
  return {
    companyName: company.name,
    since,
    dueDate: ymd(new Date(parseYmd(since)!.getTime() + SILENT_COMPANY_DAYS * 864e5)),
    days,
    due: days >= SILENT_COMPANY_DAYS,
    waitedAt: wf?.silentWaitAt || "",
  };
}

/** เหตุผลที่เลือกหาที่ใหม่ / รอต่อไม่ได้ · "" = เลือกได้ */
export function silentBlockReason(s: SilentCompany | null): string {
  if (!s) return "เลือกได้เฉพาะเมื่อได้หนังสือแล้วและบริษัทยังไม่ตอบหรือนัดสัมภาษณ์";
  return s.due ? "" : `ยังไม่ครบ 2 สัปดาห์ เลือกหาที่ใหม่ได้ตั้งแต่ ${thaiShortDate(s.dueDate)}`;
}
