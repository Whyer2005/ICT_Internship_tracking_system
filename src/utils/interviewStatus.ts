// =====================================================================
// สถานะสัมภาษณ์ 4 แบบ (SCRUM-195 · CR-085 · FR-SUB-03 · BR-37)
//   รอนัดสัมภาษณ์ (ยังไม่ได้วัน) → รอสัมภาษณ์ (ได้วันแล้ว) → ผ่าน / ไม่ผ่าน
// - คำนวณให้เอง: ออกหนังสือขอความอนุเคราะห์แล้ว = รอนัด · นิสิตใส่วันนัด = รอสัมภาษณ์
// - พ้นวันนัดแล้วยังไม่แจ้งผล → "เลยวันสัมภาษณ์แล้ว รอแจ้งผล" (แทนสถานะเดิม "สัมภาษณ์แล้ว รอผล")
// - ได้แบบตอบรับแล้ว → ไม่นับเป็นรอนัดอีก แม้บริษัทไม่สัมภาษณ์
// - เป็นข้อมูลให้ติดตาม ไม่ใช่ขั้นบังคับ ไม่มีกำหนดส่ง (BR-37)
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล) — หน้าเว็บใช้ผลที่ server แนบไปใน company.interview
// =====================================================================
import { companyKey } from "./companyReview";

export type InterviewKey = "NONE" | "WAIT_SCHEDULE" | "SCHEDULED" | "PASSED" | "FAILED" | "RESPONDED";
/** สถานะที่นิสิตเลือกเองได้ */
export type InterviewChoice = Exclude<InterviewKey, "NONE" | "RESPONDED">;

export const INTERVIEW_STATUS: Record<InterviewKey, { label: string; tone: "gray" | "amber" | "blue" | "green" | "red" }> = {
  NONE: { label: "ยังไม่ได้ยื่น", tone: "gray" },
  WAIT_SCHEDULE: { label: "รอนัดสัมภาษณ์", tone: "amber" },
  SCHEDULED: { label: "รอสัมภาษณ์", tone: "blue" },
  PASSED: { label: "ผ่านสัมภาษณ์", tone: "green" },
  FAILED: { label: "ไม่ผ่านสัมภาษณ์", tone: "red" },
  RESPONDED: { label: "บริษัทตอบกลับแล้ว", tone: "gray" },
};

export const INTERVIEW_OVERDUE_NOTE = "เลยวันสัมภาษณ์แล้ว รอแจ้งผล";

/** รอนัดสัมภาษณ์นานกี่วันนับจากวันที่ในหนังสือ → เจ้าหน้าที่ควรติดตาม (ประชุม 24 ธ.ค. 2569) */
export const INTERVIEW_WAIT_ALERT_DAYS = 14;

/** เวลาเริ่มต้นเมื่อไม่ระบุเวลานัด */
const DEFAULT_TIME = "12:00";

export interface SubmissionLike {
  status?: string | null;
  interviewAt?: Date | string | null;
}

export interface InterviewView {
  key: InterviewKey;
  label: string;
  tone: string;
  /** วันเวลานัด (ISO) */
  at: string | null;
  /** พ้นวันนัดแล้ว ยังไม่แจ้งผล */
  overdue: boolean;
  note: string;
}

export interface InterviewContext {
  /** ออกหนังสือขอความอนุเคราะห์ของบริษัทนี้แล้ว */
  letterIssued?: boolean;
  /** มีแบบตอบรับ/ผลจากบริษัทแล้ว */
  responded?: boolean;
  /** เจ้าหน้าที่ยืนยันว่าบริษัทรับแล้ว = ถือว่าผ่าน */
  accepted?: boolean;
  now?: Date;
}

function view(key: InterviewKey, at: string | null = null, overdue = false): InterviewView {
  return { key, ...INTERVIEW_STATUS[key], at, overdue, note: overdue ? INTERVIEW_OVERDUE_NOTE : "" };
}

export function interviewViewOf(sub: SubmissionLike | null | undefined, ctx: InterviewContext = {}): InterviewView {
  const status = String(sub?.status || "NOT_SUBMITTED");
  const date = sub?.interviewAt ? new Date(sub.interviewAt) : null;
  const at = date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
  if (ctx.accepted || status === "INTERVIEW_PASSED") return view("PASSED", at);
  if (status === "INTERVIEW_FAILED_REAPPLIED") return view("FAILED", at);
  if (at) {
    if (ctx.responded) return view("RESPONDED", at);
    return view("SCHEDULED", at, new Date(at).getTime() < (ctx.now || new Date()).getTime());
  }
  if (ctx.responded) return view("RESPONDED");
  if (status === "INTERVIEWED_PENDING") return view("SCHEDULED", null, true); // ข้อมูลเดิม "สัมภาษณ์แล้ว รอผล"
  if (status === "SUBMITTED_WAITING" || ctx.letterIssued) return view("WAIT_SCHEDULE");
  return view("NONE");
}

export interface InterviewWorkflowLike {
  companyName?: string | null;
  requestLetterIssued?: boolean;
  companyResponseStatus?: string | null;
  companyResponseFileUrl?: string | null;
  advisorAcceptanceStatus?: string | null;
}

/** บริบทจากคิวหนังสือของนิสิต — ใช้เฉพาะบริษัทที่ออกหนังสือให้ */
export function interviewContextFor(companyName: string | null | undefined, wf: InterviewWorkflowLike | null | undefined): InterviewContext {
  if (!wf || !companyKey(companyName) || companyKey(wf.companyName) !== companyKey(companyName)) return {};
  const status = String(wf.companyResponseStatus || "");
  return {
    letterIssued: Boolean(wf.requestLetterIssued),
    accepted: status === "ACCEPTED",
    // ส่งกลับให้แก้ไฟล์ = บริษัทตอบแล้ว รอไฟล์ใหม่
    responded:
      ["WAITING_ADVISOR_APPROVAL", "ADVISOR_APPROVED"].includes(status) ||
      Boolean(wf.companyResponseFileUrl) ||
      wf.advisorAcceptanceStatus === "RETURNED",
  };
}

/** แนบ interview ให้บริษัทที่ Checklist ผ่านแล้ว (บริษัทอื่น = null) */
export function withInterview<T extends { name: string; checklistStatus: unknown; submission?: SubmissionLike | null }>(
  companies: T[] | null | undefined,
  wf: InterviewWorkflowLike | null | undefined,
  now: Date = new Date()
): Array<T & { interview: InterviewView | null }> {
  return (companies || []).map((c) => ({
    ...c,
    interview: String(c.checklistStatus) === "APPROVED" ? interviewViewOf(c.submission, { ...interviewContextFor(c.name, wf), now }) : null,
  }));
}

/** สถานะที่ "ไปไกลสุด" ของนิสิต (หลายบริษัท) — ใช้ในรายชื่อ / Export */
export function bestInterviewView(
  companies: Array<{ name: string; checklistStatus: unknown; submission?: SubmissionLike | null }> | null | undefined,
  wf: InterviewWorkflowLike | null | undefined,
  now: Date = new Date()
): InterviewView {
  const order: InterviewKey[] = ["PASSED", "RESPONDED", "SCHEDULED", "WAIT_SCHEDULE", "FAILED", "NONE"];
  const views = withInterview(companies, wf, now).map((c) => c.interview).filter((v): v is InterviewView => Boolean(v));
  return views.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))[0] || view("NONE");
}

const thaiDateTime = (iso: string): string =>
  new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** ข้อความเต็มสำหรับ Export เช่น "รอสัมภาษณ์ 5 ม.ค. 2570 10:00" */
export function interviewText(v: InterviewView): string {
  const when = v.at && v.key === "SCHEDULED" ? ` ${thaiDateTime(v.at)}` : "";
  return `${v.label}${when}${v.note ? ` (${v.note})` : ""}`;
}

/** รอนัดสัมภาษณ์มากี่วันแล้ว นับจากวันที่ในหนังสือ (null = ไม่ได้รอนัด / ไม่ทราบวัน) */
export function interviewWaitDays(v: InterviewView, letterYmd: string | null | undefined, todayYmd: string): number | null {
  if (v.key !== "WAIT_SCHEDULE" || !/^\d{4}-\d{2}-\d{2}$/.test(String(letterYmd || ""))) return null;
  const days = Math.round((Date.parse(`${todayYmd}T00:00:00Z`) - Date.parse(`${letterYmd}T00:00:00Z`)) / 86400000);
  return Number.isFinite(days) ? Math.max(0, days) : null;
}

const CHOICE_TO_DB = {
  WAIT_SCHEDULE: "SUBMITTED_WAITING",
  SCHEDULED: "SUBMITTED_WAITING",
  PASSED: "INTERVIEW_PASSED",
  FAILED: "INTERVIEW_FAILED_REAPPLIED",
} as const satisfies Record<InterviewChoice, string>;

/** วันสุดท้ายที่ตั้งล่วงหน้าได้: เดือนถัดไป วันเดียวกัน (31 ม.ค. → สิ้นเดือน ก.พ.) */
export function maxInterviewYmd(todayYmd: string): string {
  const [y, m, d] = todayYmd.split("-").map(Number);
  const daysInNextMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, daysInNextMonth))).toISOString().slice(0, 10);
}

/**
 * นิสิตเปลี่ยนสถานะ → ค่าที่บันทึก (interviewAt ไม่อยู่ในผลลัพธ์ = คงวันเดิม)
 * ใส่แค่วันที่ = "รอสัมภาษณ์" · เลือก "รอนัดสัมภาษณ์" = ล้างวันนัด
 */
export function parseInterviewChange(
  body: { interview?: unknown; date?: unknown; time?: unknown },
  todayYmd: string
): { data: { status: (typeof CHOICE_TO_DB)[InterviewChoice]; interviewAt?: Date | null } } | { error: string } {
  const date = String(body?.date ?? "").trim();
  const choice = String(body?.interview ?? "").trim() || (date ? "SCHEDULED" : "");
  if (!Object.hasOwn(CHOICE_TO_DB, choice)) return { error: "สถานะสัมภาษณ์ไม่ถูกต้อง" };
  const status = CHOICE_TO_DB[choice as InterviewChoice];
  if (choice === "WAIT_SCHEDULE") return { data: { status, interviewAt: null } };
  if (choice !== "SCHEDULED") return { data: { status } };

  if (!date) return { error: "กรุณาเลือกวันสัมภาษณ์" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "รูปแบบวันที่ไม่ถูกต้อง" };
  const time = String(body?.time ?? "").trim() || DEFAULT_TIME;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: "รูปแบบเวลาไม่ถูกต้อง" };
  const at = new Date(`${date}T${time}:00+07:00`);
  // 31 ก.พ. → JavaScript เลื่อนเป็นเดือนถัดไป ต้องตรวจย้อนกลับ
  if (Number.isNaN(at.getTime()) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return { error: "รูปแบบวันที่ไม่ถูกต้อง" };
  if (date < todayYmd || date > maxInterviewYmd(todayYmd)) return { error: "เลือกวันที่ได้ตั้งแต่วันนี้ ถึงไม่เกิน 1 เดือนล่วงหน้า" };
  return { data: { status, interviewAt: at } };
}
