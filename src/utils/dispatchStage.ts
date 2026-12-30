// สถานะขั้นเอกสารหลัง Checklist (มติที่ประชุมอาจารย์ 8 สาขา 2 ธ.ค. 2569 · R-19 / CR-034)
// ออกหนังสือขอความอนุเคราะห์แล้ว → อัปโหลดแบบตอบรับแล้ว → ออกหนังสือส่งตัวแล้ว → ส่งตัวแล้ว
// "ส่งตัวแล้ว" ระบบเปลี่ยนเองเมื่อถึงวันเริ่มฝึกของรอบออกฝึก · ใช้ทั้งฝึกงานและสหกิจ
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล) — ใช้ในรายชื่อนิสิตของอาจารย์ที่ปรึกษา / อาจารย์ประจำวิชา / เจ้าหน้าที่
import { findMajor } from "./majors";
import { cohortCodeOf, todayYmdBangkok, ymd } from "./internshipWindowRules";
import { isActiveCoopApplication } from "./coopPostings";

export type DispatchStageKey = "request_letter_issued" | "acceptance_uploaded" | "dispatch_letter_issued" | "dispatched";

export const DISPATCH_STAGE_KEYS: DispatchStageKey[] = [
  "request_letter_issued",
  "acceptance_uploaded",
  "dispatch_letter_issued",
  "dispatched",
];

export const DISPATCH_STAGE_LABEL: Record<DispatchStageKey, string> = {
  request_letter_issued: "ออกหนังสือขอความอนุเคราะห์แล้ว",
  acceptance_uploaded: "อัปโหลดแบบตอบรับแล้ว",
  dispatch_letter_issued: "ออกหนังสือส่งตัวแล้ว",
  dispatched: "ส่งตัวแล้ว",
};

export interface DispatchStage {
  key: DispatchStageKey;
  label: string;
  /** ลำดับขั้น 1–4 */
  step: number;
  total: number;
  /** วันเริ่มฝึก (YYYY-MM-DD) ที่ใช้ตัดสิน "ส่งตัวแล้ว" — ว่าง = ไม่ทราบวันเริ่มฝึก */
  internStartDate: string;
}

export function isDispatchStageKey(v: unknown): v is DispatchStageKey {
  return DISPATCH_STAGE_KEYS.includes(v as DispatchStageKey);
}

function stageOf(key: DispatchStageKey, internStartDate: string): DispatchStage {
  return {
    key,
    label: DISPATCH_STAGE_LABEL[key],
    step: DISPATCH_STAGE_KEYS.indexOf(key) + 1,
    total: DISPATCH_STAGE_KEYS.length,
    internStartDate,
  };
}

/** ออกหนังสือส่งตัวแล้ว: ถึงวันเริ่มฝึก = ส่งตัวแล้ว · ไม่ทราบวันเริ่มฝึก = คงขั้น "ออกหนังสือส่งตัวแล้ว" */
function dispatchedOrIssued(internStartDate: string, today: string): DispatchStage {
  if (internStartDate && today >= internStartDate) return stageOf("dispatched", internStartDate);
  return stageOf("dispatch_letter_issued", internStartDate);
}

/** ข้อมูลเอกสารราชการของนิสิตฝึกงาน (StudentDocWorkflowRecord ใน superAdminStore) — ใช้เฉพาะช่องที่ต้องการ */
export interface DocWorkflowLike {
  requestLetterIssued?: boolean;
  companyResponseStatus?: string;
  companyResponseFileUrl?: string;
  companyResponseSubmittedByStudent?: boolean;
  dispatchLetterIssued?: boolean;
}

const ACCEPTANCE_UPLOADED_STATUSES = ["WAITING_ADVISOR_APPROVAL", "ADVISOR_APPROVED", "ACCEPTED"];

/**
 * ฝึกงาน: ขั้นเอกสารจาก docWorkflow
 * - ไม่มี docWorkflow แต่สถานที่ฝึกได้รับอนุมัติ = ถือว่าออกหนังสือส่งตัวแล้ว (เงื่อนไขเดียวกับการล็อก CV ระหว่างฝึก)
 * - บริษัทปฏิเสธ = ไม่อยู่ในขั้นเอกสาร (นิสิตกลับไปยื่น Checklist ใหม่) → null
 */
export function internshipDispatchStage(
  wf: DocWorkflowLike | null | undefined,
  placementApproved: boolean,
  internStartDate: string,
  today: string = todayYmdBangkok()
): DispatchStage | null {
  if (!wf) return placementApproved ? dispatchedOrIssued(internStartDate, today) : null;
  if (wf.dispatchLetterIssued) return dispatchedOrIssued(internStartDate, today);
  if (wf.companyResponseStatus === "REJECTED") return null;
  const uploaded =
    Boolean(wf.companyResponseFileUrl) ||
    Boolean(wf.companyResponseSubmittedByStudent) ||
    ACCEPTANCE_UPLOADED_STATUSES.includes(String(wf.companyResponseStatus || ""));
  // อัปโหลดแบบตอบรับแล้ว (แม้ไม่ได้ออกหนังสือขอความอนุเคราะห์ผ่านระบบ เช่น บริษัทส่งแบบตอบรับมาเอง) = ขั้น 2
  if (uploaded) return stageOf("acceptance_uploaded", internStartDate);
  if (wf.requestLetterIssued) return stageOf("request_letter_issued", internStartDate);
  // docWorkflow ที่ยังไม่มีเอกสารใดเลย (ข้อมูลเก่า/บันทึกไม่ครบ) แต่สถานที่ฝึกอนุมัติแล้ว = เหมือนกรณีไม่มี docWorkflow
  return placementApproved ? dispatchedOrIssued(internStartDate, today) : null;
}

export interface CoopApplicationLike {
  status: string;
  docStep?: string | null;
  /** รอบออกฝึกที่ผูกตอนสมัคร (CoopApplication.windowId) */
  windowId?: number | null;
  /** ใช้เลือกใบที่ใหม่ที่สุด เมื่อมีใบที่ยังไม่จบหลายใบ (เหมือน coopSummaryForProfile) */
  createdAt?: Date | string | null;
}

/** ใบสมัครสหกิจที่ยังไม่จบ — ใบใหม่สุดก่อน (ตรงกับใบที่หน้าโปรไฟล์ / Lightbox แสดง) */
export function pickActiveCoopApplication<T extends CoopApplicationLike>(apps: T[] | null | undefined): T | null {
  const time = (a: CoopApplicationLike) => (a.createdAt ? new Date(a.createdAt).getTime() || 0 : 0);
  return [...(apps || [])].filter((x) => isActiveCoopApplication(x.status)).sort((x, y) => time(y) - time(x))[0] || null;
}

/** สหกิจ: ขั้นเอกสารหลังผ่านการคัดเลือก (docStep ของใบสมัครที่ยังไม่จบ) — ยังไม่เริ่มออกเอกสาร = null */
export function coopDispatchStage(
  apps: CoopApplicationLike[] | null | undefined,
  internStartDate: string,
  today: string = todayYmdBangkok()
): DispatchStage | null {
  const a = pickActiveCoopApplication(apps);
  if (!a) return null;
  if (a.docStep === "DISPATCH_LETTER") return dispatchedOrIssued(internStartDate, today);
  if (a.docStep === "ACCEPTANCE_FORM") return stageOf("acceptance_uploaded", internStartDate);
  if (a.docStep === "REQUEST_LETTER") return stageOf("request_letter_issued", internStartDate);
  return null;
}

export interface WindowStartLike {
  id: number;
  majorCode: string;
  term: string;
  internStartDate: Date | null;
  cohort: { code: string };
}

/**
 * วันเริ่มฝึกของนิสิต: รอบที่ผูกไว้ (preferredWindowIds ตามลำดับ) → ถ้าไม่มี หารอบของสาขา+รุ่นตัวเองจากเทอมปัจจุบัน
 * (หรือมีรอบเดียว) เหมือน getInternshipLock · หาไม่ได้ = ""
 */
export function resolveInternStartDate(
  student: { studentCode: string; major: string | null },
  preferredWindowIds: Array<number | null | undefined>,
  windows: WindowStartLike[],
  currentTerm?: string | null
): string {
  // รอบที่ผูกไว้แต่ยังไม่กำหนดวันเริ่มฝึก → ลองรอบถัดไปในลำดับ (ไม่เดารอบจากสาขา+รุ่น เพราะนิสิตผูกรอบไว้แล้ว)
  let foundPreferred = false;
  for (const id of preferredWindowIds) {
    if (!id) continue;
    const w = windows.find((x) => x.id === id);
    if (!w) continue;
    foundPreferred = true;
    const start = ymd(w.internStartDate);
    if (start) return start;
  }
  if (foundPreferred) return "";
  const major = findMajor(student.major);
  const code = cohortCodeOf(student.studentCode);
  if (!major || !code) return "";
  const own = windows.filter((w) => w.majorCode === major.code && w.cohort.code === code);
  // ภาคฤดูร้อน: Student.semester = "SUMMER" → รอบออกฝึกใช้เทอม "3/ปี"
  const termText = String(currentTerm || "").replace(/SUMMER\s*\/\s*(\d{4})/i, "3/$1");
  const termOnly = termText.match(/[123]\/\d{4}/)?.[0];
  const w = own.find((x) => x.term === termOnly) || (own.length === 1 ? own[0] : null);
  return w ? ymd(w.internStartDate) : "";
}

/** สถานะขั้นเอกสารของนิสิต 1 คน — สหกิจ (มีใบสมัครที่ยังไม่จบ) ใช้ขั้นของสหกิจ นอกนั้นใช้ขั้นของฝึกงาน */
export function studentDispatchStage(
  input: {
    student: { studentCode: string; major: string | null; internshipWindowId?: number | null };
    coopApplications?: CoopApplicationLike[] | null;
    docWorkflow?: DocWorkflowLike | null;
    placementApproved: boolean;
    currentTerm?: string | null;
    /** บริษัทใน Checklist ของนิสิต (ฝึกงาน) — ใช้ดูว่ามี Checklist รอตรวจอยู่หรือไม่ */
    companies?: Array<{ checklistStatus: string }> | null;
  },
  windows: WindowStartLike[],
  today: string = todayYmdBangkok()
): DispatchStage | null {
  const activeCoop = pickActiveCoopApplication(input.coopApplications);
  if (activeCoop) {
    const start = resolveInternStartDate(
      input.student,
      [activeCoop.windowId, input.student.internshipWindowId],
      windows,
      input.currentTerm
    );
    return coopDispatchStage([activeCoop], start, today);
  }
  const start = resolveInternStartDate(input.student, [input.student.internshipWindowId], windows, input.currentTerm);
  const stage = internshipDispatchStage(input.docWorkflow, input.placementApproved, start, today);
  // มี Checklist บริษัทใหม่รอตรวจ (เช่น สัมภาษณ์บริษัทเดิมไม่ผ่าน แล้วยื่นบริษัทใหม่) ระหว่างที่ยังไม่ออกหนังสือส่งตัว
  // → ไม่แสดงขั้นเอกสารของบริษัทเดิม ให้คอลัมน์สถานะแสดง "Checklist รอตรวจ" แทน
  const hasPendingChecklist = (input.companies || []).some((c) => c.checklistStatus === "PENDING");
  if (stage && hasPendingChecklist && (stage.key === "request_letter_issued" || stage.key === "acceptance_uploaded")) {
    return null;
  }
  return stage;
}
