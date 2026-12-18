// Deadline แยกรายขั้นตอนของรอบออกฝึก (BR-26 · FR-WIN-06 · CR-034 มติ 2 ธ.ค. 2569)
// ยื่น Checklist (= closeDate ของรอบ) → ขอหนังสือขอความอนุเคราะห์ (ยื่นความประสงค์) → ส่งแบบตอบรับ
// ไม่มี Deadline สัมภาษณ์ (14 ธ.ค. 2569): วันสัมภาษณ์ขึ้นกับบริษัท ควบคุมไม่ได้ — คอลัมน์ interviewDeadline เดิมไม่ใช้แล้ว
// แสดงผล + แจ้งเตือนอย่างเดียว ไม่ล็อกการทำงานของนิสิต (เลยกำหนดแล้วเจ้าหน้าที่ติดตามเอง)
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
import { todayYmdBangkok, ymd } from "./internshipWindowRules";
import { isActiveCoopApplication } from "./coopPostings";

export type StepDeadlineKey = "checklist" | "request_letter" | "interview" | "acceptance";

/** ขั้นที่ตั้ง Deadline ได้ ("interview" ยังอยู่ใน completedSteps เพื่อไล่ลำดับความคืบหน้า แต่ไม่มี Deadline) */
export const STEP_DEADLINE_KEYS: StepDeadlineKey[] = ["checklist", "request_letter", "acceptance"];

export const STEP_DEADLINE_LABEL: Record<StepDeadlineKey, string> = {
  checklist: "ยื่น Checklist",
  request_letter: "ขอหนังสือขอความอนุเคราะห์",
  interview: "สัมภาษณ์",
  acceptance: "ส่งแบบตอบรับ",
};

export interface StepDeadlineWindowLike {
  closeDate?: Date | null;
  requestLetterDeadline?: Date | null;
  interviewDeadline?: Date | null;
  acceptanceDeadline?: Date | null;
}

/** ความคืบหน้าของนิสิตที่ใช้ตัดสินว่าขั้นไหนเสร็จแล้ว */
export interface StepProgressInput {
  /** บริษัทใน Checklist (ฝึกงาน) */
  companies?: Array<{ checklistStatus: string; submission?: { status: string } | null }> | null;
  /** ข้อมูลเอกสารราชการ (docWorkflowMap ใน superAdminStore) */
  docWorkflow?: {
    requestLetterIssued?: boolean;
    companyResponseStatus?: string;
    companyResponseFileUrl?: string;
    companyResponseSubmittedByStudent?: boolean;
    dispatchLetterIssued?: boolean;
  } | null;
  /** สถานที่ฝึกงานได้รับอนุมัติแล้ว */
  placementApproved?: boolean;
  /** ใบสมัครสหกิจ — มีใบที่ยังไม่จบ = ใช้ขั้นของสหกิจ */
  coopApplications?: Array<{ status: string; docStep?: string | null; createdAt?: Date | string | null }> | null;
}

export interface StepDeadline {
  key: StepDeadlineKey;
  label: string;
  /** YYYY-MM-DD */
  date: string;
  done: boolean;
  /** จำนวนวันที่เหลือ (ติดลบ = เลยกำหนดแล้ว) */
  daysLeft: number;
  /** ยังไม่เสร็จ และเลยกำหนดแล้ว */
  overdue: boolean;
}

const ACCEPTANCE_UPLOADED_STATUSES = ["WAITING_ADVISOR_APPROVAL", "ADVISOR_APPROVED", "ACCEPTED"];
const INTERVIEW_DONE_STATUSES = ["INTERVIEWED_PENDING", "INTERVIEW_PASSED"];
/** Checklist ที่ยังนับว่ายื่นอยู่ (ถูกตีกลับ = ต้องยื่นใหม่) */
const CHECKLIST_ACTIVE_STATUSES = ["PENDING", "APPROVED"];

/** วันที่ Deadline ของแต่ละขั้นจากรอบออกฝึก (YYYY-MM-DD · ว่าง = ไม่กำหนด) */
export function windowStepDeadlineDates(w: StepDeadlineWindowLike | null | undefined): Record<StepDeadlineKey, string> {
  return {
    checklist: ymd(w?.closeDate),
    request_letter: ymd(w?.requestLetterDeadline),
    interview: ymd(w?.interviewDeadline),
    acceptance: ymd(w?.acceptanceDeadline),
  };
}

/** ขั้นที่นิสิตทำเสร็จแล้ว — ขั้นหลังเสร็จ ถือว่าขั้นก่อนหน้าเสร็จด้วย */
export function completedSteps(p: StepProgressInput): Record<StepDeadlineKey, boolean> {
  const time = (a: { createdAt?: Date | string | null }) => (a.createdAt ? new Date(a.createdAt).getTime() || 0 : 0);
  const coop = [...(p.coopApplications || [])]
    .filter((a) => isActiveCoopApplication(a.status))
    .sort((a, b) => time(b) - time(a))[0];

  let reached = 0; // จำนวนขั้นที่เสร็จ (ไล่ตามลำดับ)
  if (coop) {
    // สหกิจ: ส่งใบสมัคร = ยื่นแล้ว · ผ่านคัดเลือก = สัมภาษณ์แล้ว · docStep บอกขั้นเอกสาร
    const step = String(coop.docStep || "NONE");
    reached = 1;
    if (step === "REQUEST_LETTER") reached = 2;
    if (coop.status === "ACCEPTED") reached = Math.max(reached, 3);
    if (step === "ACCEPTANCE_FORM" || step === "DISPATCH_LETTER") reached = 4;
  } else {
    const wf = p.docWorkflow || null;
    const companies = (p.companies || []).filter((c) => CHECKLIST_ACTIVE_STATUSES.includes(String(c.checklistStatus)));
    const acceptanceUploaded = Boolean(
      wf &&
        (wf.companyResponseFileUrl ||
          wf.companyResponseSubmittedByStudent ||
          ACCEPTANCE_UPLOADED_STATUSES.includes(String(wf.companyResponseStatus || "")))
    );
    if (p.placementApproved || wf?.dispatchLetterIssued || acceptanceUploaded) reached = 4;
    else if (companies.some((c) => INTERVIEW_DONE_STATUSES.includes(String(c.submission?.status || "")))) reached = 3;
    else if (wf?.requestLetterIssued) reached = 2;
    else if (companies.length > 0) reached = 1;
  }
  return {
    checklist: reached >= 1,
    request_letter: reached >= 2,
    interview: reached >= 3,
    acceptance: reached >= 4,
  };
}

function daysBetween(fromYmd: string, toYmd: string): number {
  return Math.round((Date.parse(`${toYmd}T00:00:00Z`) - Date.parse(`${fromYmd}T00:00:00Z`)) / 86400000);
}

/** Deadline รายขั้นตอนของนิสิต 1 คน — เฉพาะขั้นที่เจ้าหน้าที่กำหนดวันไว้ */
export function computeStepDeadlines(
  w: StepDeadlineWindowLike | null | undefined,
  progress: StepProgressInput,
  today: string = todayYmdBangkok()
): StepDeadline[] {
  if (!w) return [];
  const dates = windowStepDeadlineDates(w);
  const done = completedSteps(progress);
  const out: StepDeadline[] = [];
  for (const key of STEP_DEADLINE_KEYS) {
    const date = dates[key];
    if (!date) continue;
    const daysLeft = daysBetween(today, date);
    out.push({ key, label: STEP_DEADLINE_LABEL[key], date, done: done[key], daysLeft, overdue: !done[key] && daysLeft < 0 });
  }
  return out;
}
