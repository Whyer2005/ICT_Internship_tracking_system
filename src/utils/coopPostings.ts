// =====================================================================
// สหกิจศึกษา: ประกาศรับนิสิต (CoopPosting + CoopPosition)
// ประกาศ = บริษัท + ตำแหน่งที่เปิดรับ เท่านั้น
// - รอบเทอม / ช่วงฝึก / วันปิดยื่น ใช้ตามรอบออกฝึกของสาขานิสิต (แท็บ "รอบฝึกงาน & ปลดล็อก") เหมือนฝึกงานปกติ
//   -> เจ้าหน้าที่ไม่ต้องตั้งในประกาศ (ตัดสินตอนนิสิตสมัคร)
// - เปิดรับทุกสาขา · GPAX ขั้นต่ำคงที่ 2.00 (แค่เตือน) · ปิดรับรายบริษัทได้ด้วยปุ่ม "ปิดรับ"
// - "รับสมัครถึงวันที่" ของบริษัท (ไม่บังคับ · SCRUM-177 ยืนยันโดยผู้ใช้ 21 ธ.ค. 2569): เลยวันแล้วปิดรับเอง
//   สมัครได้ถึงสิ้นวันนั้น (เวลาไทย) · ว่าง = เปิดจนเจ้าหน้าที่กดปิด · บริษัทเปิดรอบใหม่ = แก้วันในประกาศเดิม
// - นำเข้า Excel: 1 แถว = 1 ตำแหน่ง, แถวที่ชื่อบริษัท + จังหวัดเดียวกันรวมเป็น 1 ประกาศ (คนละจังหวัด = คนละประกาศ)
// ไฟล์นี้ไม่แตะฐานข้อมูล (ทดสอบได้ใน tests/coopPostings.test.ts)
// =====================================================================
import * as xlsx from "xlsx";
import { normalizeCompanyName } from "./companyImportParser";
import { normalizeProvince } from "./thaiProvinces";
import { normProvince } from "./companyBranch";

/** GPAX ขั้นต่ำของสหกิจศึกษา (ใช้ทุกประกาศ) — ต่ำกว่านี้ระบบแค่เตือน ไม่ห้ามสมัคร */
export const COOP_MIN_GPAX = 2.0;

export type CoopPostingStatus = "OPEN" | "CLOSED";

export const COOP_STATUS_LABEL: Record<CoopPostingStatus, string> = {
  OPEN: "เปิดรับสมัคร",
  CLOSED: "ปิดรับแล้ว",
};

/** ป้าย "ใกล้ปิดรับ" เมื่อเหลือไม่เกินกี่วัน (ยืนยันโดยผู้ใช้ 21 ธ.ค. 2569) */
export const COOP_CLOSING_SOON_DAYS = 3;

/** วันที่วันนี้ตามเวลาไทย (YYYY-MM-DD) */
export function bangkokYmd(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function ymdOf(d: Date | string | null | undefined): string {
  if (!d) return "";
  if (typeof d === "string") return /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : "";
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

export interface CoopDeadlineInfo {
  /** YYYY-MM-DD · "" = ไม่มีกำหนด */
  applyUntil: string;
  /** เลยวันปิดรับแล้ว */
  expired: boolean;
  /** เหลืออีกกี่วัน (0 = วันนี้วันสุดท้าย · ติดลบ = เลยแล้ว · null = ไม่มีกำหนด) */
  daysLeft: number | null;
  /** เหลือ 0 – COOP_CLOSING_SOON_DAYS วัน */
  closingSoon: boolean;
}

/** วันปิดรับของประกาศ: สมัครได้ถึงสิ้นวันปิดรับ (เวลาไทย) · ไม่มีวัน = เปิดจนเจ้าหน้าที่กดปิด */
export function coopDeadlineInfo(applyUntil: Date | string | null | undefined, today: string = bangkokYmd()): CoopDeadlineInfo {
  const ymd = ymdOf(applyUntil);
  if (!ymd) return { applyUntil: "", expired: false, daysLeft: null, closingSoon: false };
  const daysLeft = Math.round((Date.parse(ymd) - Date.parse(today)) / 86400000);
  return { applyUntil: ymd, expired: daysLeft < 0, daysLeft, closingSoon: daysLeft >= 0 && daysLeft <= COOP_CLOSING_SOON_DAYS };
}

/** OPEN = เปิดรับ | CLOSED = เจ้าหน้าที่กดปิดรับ หรือเลยวันปิดรับแล้ว */
export function coopPostingStatus(
  p: { isClosed: boolean; applyUntil?: Date | string | null },
  today: string = bangkokYmd()
): CoopPostingStatus {
  return p.isClosed || coopDeadlineInfo(p.applyUntil, today).expired ? "CLOSED" : "OPEN";
}

/** ป้ายสถานะ: แยก "หมดเขต" ออกจาก "เจ้าหน้าที่กดปิด" */
export function coopPostingStatusLabel(
  p: { isClosed: boolean; applyUntil?: Date | string | null },
  today: string = bangkokYmd()
): string {
  if (p.isClosed) return COOP_STATUS_LABEL.CLOSED;
  return coopDeadlineInfo(p.applyUntil, today).expired ? "ปิดรับแล้ว (หมดเขต)" : COOP_STATUS_LABEL.OPEN;
}

/**
 * วันปิดรับที่กรอกมา -> YYYY-MM-DD (ค.ศ.) | null = ไม่มีกำหนด | "INVALID"
 * รับ: 2027-01-31 · 31/01/2570 · 31/1/2027 · 31-01-70 (ปี 2 หลัก = พ.ศ.) · เลขวันที่ของ Excel
 */
export function parseApplyUntil(raw: unknown): string | null | "INVALID" {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? "INVALID" : checkYmd(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
  if (typeof raw === "number") {
    const d = xlsx.SSF.parse_date_code(raw);
    return d ? checkYmd(toCE(d.y), d.m, d.d) : "INVALID";
  }
  const s = String(raw).trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return checkYmd(toCE(+m[1]), +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return checkYmd(toCE(m[3].length === 2 ? 2500 + +m[3] : +m[3]), +m[2], +m[1]);
  return "INVALID";
}

function toCE(year: number): number {
  return year > 2400 ? year - 543 : year;
}

function checkYmd(y: number, m: number, d: number): string | "INVALID" {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return "INVALID";
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return "INVALID"; // เช่น 31/02
  return date.toISOString().slice(0, 10);
}

export const APPLY_UNTIL_INVALID_MESSAGE = "วันรับสมัครถึงไม่ถูกต้อง (เช่น 31/01/2570 หรือ 2027-01-31)";

// ---------------------------------------------------------------------
// ใบสมัครสหกิจ (CoopApplication)
// ---------------------------------------------------------------------
export type CoopApplicationStatus = "SUBMITTED" | "SENT_TO_COMPANY" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "COMPLETED";

export const COOP_APPLICATION_STATUS_LABEL: Record<CoopApplicationStatus, string> = {
  SUBMITTED: "ส่งใบสมัครแล้ว (รอพิจารณา)",
  SENT_TO_COMPANY: "คณะส่งเอกสารให้บริษัทแล้ว",
  ACCEPTED: "ผ่านการคัดเลือก",
  REJECTED: "ไม่ผ่านการคัดเลือก",
  CANCELLED: "ยกเลิกใบสมัคร",
  COMPLETED: "จบรอบแล้ว",
};

/**
 * สถานะที่จบแล้ว (เก็บเข้าประวัติ เปลี่ยนต่อไม่ได้) — นิสิตสมัครที่อื่นหรือไปยื่นฝึกงานได้
 * COMPLETED = ระบบตั้งให้ตอนนิสิตเริ่มฝึกรอบที่ 2 (ใบของรอบก่อน) — เจ้าหน้าที่ตั้งเองไม่ได้
 */
export const COOP_FINAL_STATUSES: CoopApplicationStatus[] = ["REJECTED", "CANCELLED", "COMPLETED"];

/** สถานะที่เจ้าหน้าที่ต้องใส่เหตุผล */
export const COOP_STATUSES_NEED_NOTE: CoopApplicationStatus[] = ["REJECTED", "CANCELLED"];

/**
 * สถานะที่เจ้าหน้าที่เปลี่ยนไปได้ (ย้อนกลับได้ 1 ขั้นเผื่อกดผิด)
 * ไม่ผ่าน / ยกเลิก = เก็บเข้าประวัติแล้ว เปลี่ยนต่อไม่ได้ (นิสิตอาจไปสมัครที่อื่น/ฝึกงานแล้ว)
 * เจ้าหน้าที่ยกเลิกให้ได้ทุกสถานะที่ยังไม่จบ (รวมหลังผ่านการคัดเลือก เช่น นิสิตขอถอนตัว)
 */
export const COOP_STATUS_TRANSITIONS: Record<CoopApplicationStatus, CoopApplicationStatus[]> = {
  SUBMITTED: ["SENT_TO_COMPANY", "ACCEPTED", "REJECTED", "CANCELLED"],
  SENT_TO_COMPANY: ["SUBMITTED", "ACCEPTED", "REJECTED", "CANCELLED"],
  ACCEPTED: ["SENT_TO_COMPANY", "REJECTED", "CANCELLED"],
  REJECTED: [],
  CANCELLED: [],
  COMPLETED: [],
};

/**
 * เจ้าหน้าที่เปลี่ยนสถานะได้ไหม
 * ผ่านแล้วและเริ่มขั้นเอกสารแล้ว -> ย้อนสถานะไม่ได้ (ต้องย้อนขั้นเอกสารกลับเป็น "ยังไม่เริ่ม" ก่อน) แต่ยกเลิกได้
 */
export function canChangeCoopStatus(from: CoopApplicationStatus, to: CoopApplicationStatus, docStep: CoopDocStep = "NONE"): boolean {
  if (!(COOP_STATUS_TRANSITIONS[from]?.includes(to) ?? false)) return false;
  if (from === "ACCEPTED" && docStep !== "NONE" && to !== "CANCELLED") return false;
  return true;
}

/**
 * นิสิตยกเลิกเองได้เฉพาะตอนที่เจ้าหน้าที่ยังไม่ส่งเอกสารให้บริษัท และยังไม่พ้นวันปิดยื่นของรอบ (late = พ้นแล้ว)
 */
export function canStudentCancelCoop(status: string, late = false): boolean {
  return status === "SUBMITTED" && !late;
}

// ---------------------------------------------------------------------
// ยกเลิกใบสมัครหลังปิดรอบ (SCRUM-176 · BR-77 · ผู้ใช้ยืนยัน 21 และ 25 ธ.ค. 2569)
// - เส้นแบ่ง = วันปิดยื่น (closeDate) ของรอบออกฝึกที่ผูกกับใบสมัคร · "เปิดต่อพิเศษ" ถือว่ายังไม่ปิด
// - ก่อนปิด: ยกเลิกแล้วเลือกที่ใหม่ในเทอมเดิมได้
// - หลังปิด: นิสิตยกเลิกเองไม่ได้ เจ้าหน้าที่ยกเลิกให้ → ระบบตั้ง "ยังไม่ไปฝึกงาน" (ไปรอบหน้า) และแจ้งอาจารย์ที่ปรึกษา
// ---------------------------------------------------------------------
export interface CoopCancelWindow {
  closeDate?: Date | string | null;
  internEndDate?: Date | string | null;
  extendedOpen?: boolean | null;
  isCompleted?: boolean | null;
}

/** ยกเลิกตอนนี้ = พ้นวันปิดยื่นของรอบแล้วหรือไม่ (ไม่ผูกรอบ / ไม่ตั้งวันปิด = ยังไม่พ้น · ยกเลิกได้ถึงสิ้นวันปิด) */
export function isCoopCancelLate(w: CoopCancelWindow | null | undefined, today: string = bangkokYmd()): boolean {
  if (!w) return false;
  const end = ymdOf(w.internEndDate);
  if (w.isCompleted || (end && today > end)) return true;
  const close = ymdOf(w.closeDate);
  return Boolean(close && today > close && !w.extendedOpen);
}

/** เหตุผลที่บันทึกใน "ยังไม่ไปฝึกงาน" เมื่อยกเลิกสหกิจหลังปิดรอบ */
export function coopLateCancelReason(companyName: string, note: string): string {
  return `ยกเลิกสหกิจหลังปิดรอบ (${companyName}) — ${note}`.slice(0, 300);
}

/** ใบสมัครที่ยังไม่จบ (ไม่ผ่าน / ยกเลิก / จบรอบแล้ว = เข้าประวัติ) — นิสิตมีได้ทีละ 1 ใบ */
export function isActiveCoopApplication(status: string): boolean {
  return !COOP_FINAL_STATUSES.includes(status as CoopApplicationStatus);
}

/** สหกิจรอบนี้จบครบแล้ว (ผ่านการคัดเลือก + ออกหนังสือส่งตัว) — เริ่มฝึกรอบที่ 2 ได้ */
export function isCoopRoundFinished(a: { status: string; docStep?: string | null } | null | undefined): boolean {
  return Boolean(a && a.status === "ACCEPTED" && a.docStep === "DISPATCH_LETTER");
}

// ---------------------------------------------------------------------
// เส้นทางของนิสิต (เลือกได้ทางเดียว) — ป้าย + ตัวกรอง "ประเภท" ในรายชื่อนิสิตของอาจารย์ / อาจารย์ประจำวิชา / เจ้าหน้าที่
// ---------------------------------------------------------------------
export type StudentProgramPath = "INTERNSHIP" | "COOP" | "NONE";

export const STUDENT_PROGRAM_PATHS: StudentProgramPath[] = ["INTERNSHIP", "COOP", "NONE"];

export function isStudentProgramPath(v: unknown): v is StudentProgramPath {
  return STUDENT_PROGRAM_PATHS.includes(v as StudentProgramPath);
}

/**
 * สหกิจ = มีใบสมัครสหกิจที่ยังไม่จบ · ฝึกงาน = ยื่นสถานประกอบการ (Checklist) แล้ว รอตรวจ/ผ่าน
 * (เงื่อนไขเดียวกับที่ใช้ล็อกเส้นทางตอนสมัครสหกิจ) · นอกนั้น = ยังไม่เลือกเส้นทาง
 */
export function studentProgramPath(s: {
  coopApplications?: Array<{ status: string }> | null;
  companies?: Array<{ checklistStatus?: string | null }> | null;
}): StudentProgramPath {
  if ((s.coopApplications || []).some((a) => isActiveCoopApplication(a.status))) return "COOP";
  if ((s.companies || []).some((c) => c.checklistStatus === "PENDING" || c.checklistStatus === "APPROVED")) return "INTERNSHIP";
  return "NONE";
}

// ---------------------------------------------------------------------
// สถานะสหกิจแบบสั้น — คอลัมน์ "สถานะ" + กลุ่มตัวกรอง "สหกิจศึกษา" ในรายชื่อนิสิต (อาจารย์ / อาจารย์ประจำวิชา / เจ้าหน้าที่)
// ป้าย "สหกิจ" อยู่ข้างชื่อแล้ว ข้อความจึงไม่ต้องขึ้นต้นด้วยคำว่าสหกิจ
// ---------------------------------------------------------------------
export type CoopProgressKey = "coop_reviewing" | "coop_waiting_company" | "coop_accepted_docs" | "coop_ready";

export const COOP_PROGRESS_KEYS: CoopProgressKey[] = ["coop_reviewing", "coop_waiting_company", "coop_accepted_docs", "coop_ready"];

export function isCoopProgressKey(v: unknown): v is CoopProgressKey {
  return COOP_PROGRESS_KEYS.includes(v as CoopProgressKey);
}

export interface CoopProgress {
  key: CoopProgressKey;
  label: string;
  /** wait = รอคณะ/บริษัท · progress = ผ่านแล้ว รอเอกสาร · done = ออกหนังสือส่งตัวแล้ว (พร้อมฝึก) */
  tone: "wait" | "progress" | "done";
}

/** ผ่านการคัดเลือกแล้ว — รอเอกสารขั้นถัดไปตามขั้นปัจจุบัน */
const COOP_ACCEPTED_WAIT_LABEL: Record<Exclude<CoopDocStep, "DISPATCH_LETTER">, string> = {
  NONE: "ผ่านแล้ว · รอหนังสือ",
  REQUEST_LETTER: "ผ่านแล้ว · รอแบบตอบรับ",
  ACCEPTANCE_FORM: "ผ่านแล้ว · รอหนังสือส่งตัว",
};

/** สถานะของใบสมัครสหกิจที่ยังไม่จบ (ไม่มีใบที่ยังไม่จบ = null) */
export function coopProgress(apps: Array<{ status: string; docStep?: string | null }> | null | undefined): CoopProgress | null {
  const a = (apps || []).find((x) => isActiveCoopApplication(x.status));
  if (!a) return null;
  if (a.status === "SUBMITTED") return { key: "coop_reviewing", label: "รอพิจารณาใบสมัคร", tone: "wait" };
  if (a.status === "SENT_TO_COMPANY") return { key: "coop_waiting_company", label: "รอผลบริษัท", tone: "wait" };
  const step = (COOP_DOC_STEPS.includes(a.docStep as CoopDocStep) ? a.docStep : "NONE") as CoopDocStep;
  if (step === "DISPATCH_LETTER") return { key: "coop_ready", label: "ผ่านการคัดเลือกแล้ว", tone: "done" };
  return { key: "coop_accepted_docs", label: COOP_ACCEPTED_WAIT_LABEL[step], tone: "progress" };
}

// ---------------------------------------------------------------------
// ขั้นเอกสารหลังผ่านการคัดเลือก (เจ้าหน้าที่ออกเอกสารเอง — ระบบแสดงขั้นให้นิสิตดู)
// เลิกแนบไฟล์ตั้งแต่ 21 ธ.ค. 2569 (SCRUM-174) — ไฟล์ที่แนบไว้ก่อนหน้ายังเปิดดูได้
// ---------------------------------------------------------------------
export type CoopDocStep = "NONE" | "REQUEST_LETTER" | "ACCEPTANCE_FORM" | "DISPATCH_LETTER";

export const COOP_DOC_STEPS: CoopDocStep[] = ["NONE", "REQUEST_LETTER", "ACCEPTANCE_FORM", "DISPATCH_LETTER"];

export const COOP_DOC_STEP_LABEL: Record<CoopDocStep, string> = {
  NONE: "ยังไม่เริ่มออกเอกสาร",
  REQUEST_LETTER: "ออกหนังสือขอความอนุเคราะห์แล้ว",
  ACCEPTANCE_FORM: "ได้รับแบบตอบรับจากบริษัทแล้ว",
  DISPATCH_LETTER: "ออกหนังสือส่งตัวแล้ว",
};

/** ชื่อคอลัมน์ไฟล์/วันที่ของแต่ละขั้น (NONE ไม่มีไฟล์) */
export const COOP_DOC_STEP_FIELDS: Record<Exclude<CoopDocStep, "NONE">, { at: string; url: string; name: string; fileLabel: string }> = {
  REQUEST_LETTER: { at: "requestLetterAt", url: "requestLetterUrl", name: "requestLetterName", fileLabel: "หนังสือขอความอนุเคราะห์" },
  ACCEPTANCE_FORM: { at: "acceptanceFormAt", url: "acceptanceFormUrl", name: "acceptanceFormName", fileLabel: "แบบตอบรับจากบริษัท" },
  DISPATCH_LETTER: { at: "dispatchLetterAt", url: "dispatchLetterUrl", name: "dispatchLetterName", fileLabel: "หนังสือส่งตัว" },
};

export function isCoopDocStep(v: unknown): v is CoopDocStep {
  return typeof v === "string" && (COOP_DOC_STEPS as string[]).includes(v);
}

/**
 * ข้อมูลที่ต้องบันทึกเมื่อเจ้าหน้าที่ตั้งขั้นเอกสาร (ไม่มีไฟล์แนบแล้ว · SCRUM-174)
 * - ขั้นที่ถึงแล้วแต่ยังไม่มีวันที่ -> ใส่วันที่ตอนนี้ (กดข้ามขั้นได้)
 * - ย้อนขั้น -> ล้างเฉพาะวันที่ของขั้นที่เลยมา · ไฟล์เดิมคงไว้ (แนบใหม่ไม่ได้แล้ว ลบไปจะหายถาวร)
 *   นิสิตเห็นไฟล์เฉพาะขั้นที่ถึงแล้ว (coopDocStepsView done) — เลื่อนขั้นกลับมาไฟล์ก็กลับมา
 */
export function coopDocStepUpdate(current: Record<string, unknown>, target: CoopDocStep, now: Date): Record<string, unknown> {
  const data: Record<string, unknown> = { docStep: target };
  const targetIdx = COOP_DOC_STEPS.indexOf(target);
  (Object.keys(COOP_DOC_STEP_FIELDS) as Array<Exclude<CoopDocStep, "NONE">>).forEach((step) => {
    const f = COOP_DOC_STEP_FIELDS[step];
    if (COOP_DOC_STEPS.indexOf(step) <= targetIdx) {
      if (!current[f.at]) data[f.at] = now;
    } else {
      data[f.at] = null;
    }
  });
  return data;
}

/** รายการขั้นเอกสารสำหรับแสดงผล (นิสิต / อาจารย์ / เจ้าหน้าที่) */
export function coopDocStepsView(a: Record<string, any>) {
  const idx = COOP_DOC_STEPS.indexOf((a.docStep || "NONE") as CoopDocStep);
  return (Object.keys(COOP_DOC_STEP_FIELDS) as Array<Exclude<CoopDocStep, "NONE">>).map((step) => {
    const f = COOP_DOC_STEP_FIELDS[step];
    return {
      step,
      label: COOP_DOC_STEP_LABEL[step],
      fileLabel: f.fileLabel,
      done: COOP_DOC_STEPS.indexOf(step) <= idx,
      at: a[f.at] || null,
      url: a[f.url] || "",
      name: a[f.name] || "",
    };
  });
}

/**
 * ข้อมูล "ประวัติรอบที่ 1" ของนิสิตสหกิจ (ตอนเริ่มรอบที่ 2) — ใช้ช่องเดียวกับประวัติฝึกงานเพื่อให้การ์ดเดิมแสดงได้
 * ไม่ใส่ข้อมูลติดต่อ HR (นิสิตไม่เห็นข้อมูล HR ของประกาศสหกิจ)
 */
export function coopRoundHistoryFields(a: Record<string, any> & {
  id: number;
  status: string;
  companyName: string;
  positionTitle: string;
  posting?: { address?: string | null; province?: string | null } | null;
}) {
  const steps = coopDocStepsView(a);
  const done = (step: CoopDocStep) => Boolean(steps.find((s) => s.step === step)?.done);
  const last = [...steps].reverse().find((s) => s.done);
  const statusLabel = COOP_APPLICATION_STATUS_LABEL[a.status as CoopApplicationStatus] || a.status;
  return {
    programType: "COOP" as const,
    companyName: a.companyName,
    position: a.positionTitle,
    companyAddress: a.posting?.address || "-",
    province: a.posting?.province || "-",
    contactPersonName: "-",
    phone: "-",
    email: "-",
    checklistStatus: "COOP",
    requestLetterIssued: done("REQUEST_LETTER"),
    companyResponseStatus: done("ACCEPTANCE_FORM") ? "ACCEPTED" : undefined,
    companyResponseFileUrl: a.acceptanceFormUrl || undefined,
    companyResponseFileName: a.acceptanceFormName || undefined,
    dispatchLetterIssued: done("DISPATCH_LETTER"),
    coopStatusLabel: last ? `${statusLabel} · ${last.label}` : statusLabel,
    coopApplicationId: a.id,
    coopStatusBefore: a.status,
  };
}

export const COOP_FILE_MAX_BYTES = 10 * 1024 * 1024;

/** ไฟล์แนบ: PDF / JPG / PNG ไม่เกิน 10 MB */
export function coopFileError(file: { originalname: string; mimetype: string; size: number } | undefined, label: string): string | null {
  if (!file) return null;
  const ext = (file.originalname.match(/\.[^.]+$/)?.[0] || "").toLowerCase();
  const okExt = [".pdf", ".jpg", ".jpeg", ".png"].includes(ext);
  const okMime = ["application/pdf", "image/jpeg", "image/png"].includes(file.mimetype);
  if (!okExt || !okMime) return `${label}: รองรับเฉพาะไฟล์ PDF, JPG หรือ PNG`;
  if (file.size > COOP_FILE_MAX_BYTES) return `${label}: ไฟล์ใหญ่เกิน 10 MB`;
  return null;
}

/** ลิงก์ Portfolio: ว่างได้ / ต้องขึ้นต้น http(s):// (ไม่มีจะเติม https:// ให้) */
export function normalizePortfolioLink(raw: unknown): { value: string | null; error?: string } {
  const s = String(raw ?? "").trim();
  if (!s) return { value: null };
  const url = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  const bad = { value: null, error: "ลิงก์ Portfolio ไม่ถูกต้อง (เช่น https://github.com/ชื่อผู้ใช้)" };
  if (/\s/.test(url) || url.length > 500) return bad;
  try {
    // ต้องมีโดเมนจริง (มีจุด) — กันข้อความธรรมดาที่ถูกเติม https:// ให้
    const host = new URL(url).hostname;
    if (!host.includes(".") || host.startsWith(".") || host.endsWith(".")) return bad;
  } catch {
    return bad;
  }
  return { value: url };
}

export interface CoopPositionInput {
  id?: number;
  title: string;
  seats: number | null;
  description: string | null;
}

export interface CoopPostingInput {
  companyName: string;
  companyNameEn: string | null;
  masterCompanyId: string | null;
  description: string | null;
  qualifications: string | null;
  benefits: string | null;
  address: string | null;
  province: string | null;
  website: string | null;
  hrContactName: string | null;
  hrPhone: string | null;
  hrEmail: string | null;
  /** รับสมัครถึงวันที่ YYYY-MM-DD (null = ไม่มีกำหนด) */
  applyUntil: string | null;
  positions: CoopPositionInput[];
}

// ---------------------------------------------------------------------
// แปลงค่าทีละช่อง (ใช้ร่วมกันระหว่างฟอร์มและ Excel)
// ---------------------------------------------------------------------
function text(v: unknown, max = 4000): string | null {
  const s = String(v ?? "").replace(/\r\n/g, "\n").trim();
  return s ? s.slice(0, max) : null;
}

/** จำนวนที่รับ: "3", 3, "3 คน" -> 3 | ว่าง -> null */
export function parseSeats(raw: unknown): number | null | "INVALID" {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const m = String(raw).match(/\d+/);
  if (!m) return "INVALID";
  const n = parseInt(m[0], 10);
  return n >= 1 && n <= 999 ? n : "INVALID";
}

function normalizeWebsite(v: unknown): string | null {
  const s = text(v, 500);
  if (!s) return null;
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

export function normalizePositionTitle(title: string): string {
  return String(title || "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** จังหวัด: ว่างได้ แต่ถ้ากรอกต้องเป็นชื่อในรายการ 77 จังหวัด หรือ "ต่างประเทศ" */
function provinceOf(raw: unknown): { value: string | null; error?: string } {
  const p = normalizeProvince(raw);
  if (p === null) return { value: null, error: `ไม่รู้จักจังหวัด "${String(raw ?? "").trim()}" (เลือกจากรายการ หรือ "ต่างประเทศ")` };
  return { value: p || null };
}

/**
 * ตรวจข้อมูลประกาศจากฟอร์มของเจ้าหน้าที่ (JSON body)
 * positions = [{ id?, title, seats, description }]
 */
export function validateCoopPostingInput(body: any): { data?: CoopPostingInput; error?: string } {
  const companyName = text(body?.companyName, 200);
  if (!companyName) return { error: "กรุณากรอกชื่อบริษัท" };

  const province = provinceOf(body?.province);
  if (province.error) return { error: province.error };

  const rawPositions: any[] = Array.isArray(body?.positions) ? body.positions : [];
  const positions: CoopPositionInput[] = [];
  const seen = new Set<string>();
  for (const [i, p] of rawPositions.entries()) {
    const title = text(p?.title, 150);
    const description = text(p?.description);
    if (!title && !description && (p?.seats === undefined || String(p?.seats).trim() === "")) continue; // แถวว่าง
    if (!title) return { error: `ตำแหน่งที่ ${i + 1}: กรุณากรอกชื่อตำแหน่ง` };
    const key = normalizePositionTitle(title);
    if (seen.has(key)) return { error: `ตำแหน่ง "${title}" ซ้ำกัน` };
    seen.add(key);
    const seats = parseSeats(p?.seats);
    if (seats === "INVALID") return { error: `ตำแหน่ง "${title}": จำนวนที่รับต้องเป็นตัวเลข 1 – 999` };
    const id = p?.id ? Number(p.id) : undefined;
    positions.push({ ...(id ? { id } : {}), title, seats, description });
  }
  if (positions.length === 0) return { error: "ต้องมีตำแหน่งที่เปิดรับอย่างน้อย 1 ตำแหน่ง" };

  const hrEmail = text(body?.hrEmail, 200);
  if (hrEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(hrEmail)) return { error: "อีเมล HR ไม่ถูกต้อง" };

  const applyUntil = parseApplyUntil(body?.applyUntil);
  if (applyUntil === "INVALID") return { error: APPLY_UNTIL_INVALID_MESSAGE };

  return {
    data: {
      companyName,
      companyNameEn: text(body?.companyNameEn, 200),
      masterCompanyId: text(body?.masterCompanyId, 100),
      description: text(body?.description),
      qualifications: text(body?.qualifications),
      benefits: text(body?.benefits),
      address: text(body?.address, 1000),
      province: province.value,
      website: normalizeWebsite(body?.website),
      hrContactName: text(body?.hrContactName, 200),
      hrPhone: text(body?.hrPhone, 100),
      hrEmail,
      applyUntil,
      positions,
    },
  };
}

// ---------------------------------------------------------------------
// นำเข้าจาก Excel / CSV
// ---------------------------------------------------------------------
type CoopImportField =
  | "companyName" | "companyNameEn" | "positionTitle" | "seats" | "positionDescription"
  | "benefits" | "qualifications" | "description" | "address" | "province"
  | "website" | "hrContactName" | "hrPhone" | "hrEmail" | "applyUntil";

/** หัวคอลัมน์ของไฟล์ตัวอย่าง (ลำดับตามที่แสดงใน Excel) */
export const COOP_IMPORT_COLUMNS: { field: CoopImportField; header: string; width: number }[] = [
  { field: "companyName", header: "ชื่อบริษัท *", width: 34 },
  { field: "companyNameEn", header: "ชื่อบริษัท (อังกฤษ)", width: 28 },
  { field: "positionTitle", header: "ตำแหน่ง *", width: 26 },
  { field: "seats", header: "จำนวนที่รับ (คน)", width: 12 },
  { field: "applyUntil", header: "รับสมัครถึง (วว/ดด/ปปปป)", width: 16 },
  { field: "positionDescription", header: "ลักษณะงาน", width: 40 },
  { field: "benefits", header: "สวัสดิการ / เบี้ยเลี้ยง", width: 34 },
  { field: "qualifications", header: "คุณสมบัติเพิ่มเติม", width: 30 },
  { field: "description", header: "รายละเอียดบริษัท", width: 40 },
  { field: "address", header: "ที่อยู่", width: 50 },
  { field: "province", header: "จังหวัด (หรือ ต่างประเทศ)", width: 16 },
  { field: "website", header: "เว็บไซต์", width: 26 },
  { field: "hrContactName", header: "ผู้ติดต่อ HR (นิสิตเห็นใน Checklist)", width: 22 },
  { field: "hrPhone", header: "เบอร์โทร HR", width: 14 },
  { field: "hrEmail", header: "อีเมล HR", width: 26 },
];

/** จับคู่หัวคอลัมน์ -> ฟิลด์ (เช็กคำเฉพาะก่อน เช่น "ตำแหน่งผู้ติดต่อ" ต้องไม่ถูกนับเป็นตำแหน่งงาน) */
export function detectCoopField(header: string): CoopImportField | null {
  const h = String(header || "").replace(/\s+/g, "").toLowerCase();
  if (!h) return null;
  // วันปิดรับของบริษัท (SCRUM-177) — เช็กก่อนคอลัมน์ที่เลิกใช้
  if (/รับสมัครถึง|ปิดรับ|หมดเขต|สิ้นสุดรับสมัคร|applyuntil|deadline/.test(h)) return "applyUntil";
  // คอลัมน์ที่เลิกใช้ (รอบ/วันที่ตามรอบออกฝึก · เปิดรับทุกสาขา · GPAX คงที่ 2.00) -> ไม่นำเข้า
  if (/รอบ|เทอม|ภาคเรียน|term|semester|วันปิด|วันเริ่ม|เริ่มฝึก|สิ้นสุด|gpax|gpa|เกรด|สาขา|major/.test(h)) return null;
  if (/อีเมล|อีเมล์|email|e-mail/.test(h)) return "hrEmail";
  if (/โทร|เบอร์|phone|^tel/.test(h)) return "hrPhone";
  if (/ผู้ติดต่อ|ผู้ประสานงาน|contact|^hr/.test(h)) return "hrContactName";
  if (/จำนวน|seats|รับกี่/.test(h)) return "seats";
  if (/ลักษณะงาน|รายละเอียดงาน|jobdesc/.test(h)) return "positionDescription";
  if (/ตำแหน่ง|position|jobtitle/.test(h)) return "positionTitle";
  if (/คุณสมบัติ|qualification/.test(h)) return "qualifications";
  if (/สวัสดิการ|เบี้ยเลี้ยง|benefit/.test(h)) return "benefits";
  if (/เว็บ|website|url/.test(h)) return "website";
  if (/จังหวัด|province/.test(h)) return "province";
  if (/ที่อยู่|ที่ตั้ง|address/.test(h)) return "address";
  if (/รายละเอียด|เกี่ยวกับ|description|about/.test(h)) return "description";
  if (/อังกฤษ|english|nameen|\(en\)/.test(h)) return "companyNameEn";
  if (/ชื่อ|บริษัท|สถานประกอบการ|หน่วยงาน|องค์กร|company|name/.test(h)) return "companyName";
  return null;
}

export interface CoopImportRow {
  rowNumber: number;
  cells: Partial<Record<CoopImportField, unknown>>;
}

export function readWorkbook(buffer: Buffer): xlsx.WorkBook {
  const isZip = buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  const isOle = buffer.length >= 4 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
  if (isZip || isOle) return xlsx.read(buffer, { type: "buffer" });
  // CSV: ถอดรหัสเป็น UTF-8 เอง (xlsx อ่าน CSV ที่ไม่มี BOM เป็น latin1 ภาษาไทยจะเพี้ยน)
  // raw = ไม่แปลงข้อความเป็นตัวเลข/วันที่เอง (กัน "01/02/2570" ถูกอ่านแบบเดือน/วัน และเบอร์โทรเสียเลข 0 นำหน้า)
  return xlsx.read(buffer.toString("utf8").replace(/^﻿/, ""), { type: "string", raw: true });
}

/** อ่านแผ่นงานแรก -> แถวดิบ (ข้ามแถวว่างทั้งแถว) */
export function parseCoopPostingSheet(buffer: Buffer): CoopImportRow[] {
  const workbook = readWorkbook(buffer);
  if (!workbook.SheetNames?.length) throw new Error("ไม่พบแผ่นงาน (Sheet) ในไฟล์ที่อัปโหลด");
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = xlsx.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: true });
  if (rawRows.length === 0) throw new Error("ไม่พบข้อมูลในไฟล์ หรือไฟล์ว่างเปล่า");

  const fieldToHeader = new Map<CoopImportField, string>();
  for (const header of Object.keys(rawRows[0])) {
    const field = detectCoopField(header);
    if (field && !fieldToHeader.has(field)) fieldToHeader.set(field, header);
  }
  const missing = (["companyName", "positionTitle"] as CoopImportField[]).filter((f) => !fieldToHeader.has(f));
  if (missing.length) {
    const names: Record<string, string> = { companyName: "ชื่อบริษัท", positionTitle: "ตำแหน่ง" };
    throw new Error(`ไม่พบคอลัมน์: ${missing.map((f) => names[f]).join(", ")} (ดาวน์โหลดไฟล์ตัวอย่างเพื่อดูหัวคอลัมน์)`);
  }

  const rows: CoopImportRow[] = [];
  rawRows.forEach((raw, i) => {
    const cells: CoopImportRow["cells"] = {};
    let hasValue = false;
    for (const [field, header] of fieldToHeader) {
      const v = raw[header];
      cells[field] = v;
      if (String(v ?? "").trim() !== "") hasValue = true;
    }
    // เบอร์ที่ Excel เก็บเป็นตัวเลขจะเสียเลข 0 นำหน้า -> เติมคืน (เบอร์ไทย 8–9 หลัก)
    if (typeof cells.hrPhone === "number" && /^[1-9]\d{7,8}$/.test(String(cells.hrPhone))) cells.hrPhone = `0${cells.hrPhone}`;
    if (hasValue) rows.push({ rowNumber: i + 2, cells }); // แถว 1 = หัวตาราง
  });
  return rows;
}

export interface CoopImportGroup {
  key: string;
  action: "CREATE" | "UPDATE";
  existingId?: number;
  rowNumbers: number[];
  data: CoopPostingInput;
  positions: (CoopPositionInput & { action: "CREATE" | "UPDATE"; existingPositionId?: number })[];
}

export interface CoopImportPlan {
  groups: CoopImportGroup[];
  errors: { rowNumber: number; message: string }[];
}

/** ชื่อบริษัทสำหรับเทียบประกาศ (ตัดช่องว่าง/ตัวพิมพ์) */
export function coopPostingKey(companyName: string): string {
  return normalizeCompanyName(companyName);
}

/**
 * ประกาศที่ซ้ำกับบริษัท + จังหวัดนี้ — 1 บริษัทต่อ 1 จังหวัด = 1 ประกาศ (ชื่อเดียวกันคนละจังหวัด = คนละประกาศ)
 * ฝั่งใดฝั่งหนึ่งไม่ระบุจังหวัด = แยกสาขาไม่ได้ ถือว่าซ้ำ
 */
export function findDuplicateCoopPosting<T extends { id: number; companyName: string; province?: string | null }>(
  postings: T[],
  companyName: string,
  province: string | null | undefined,
  exceptId?: number
): T | null {
  const key = coopPostingKey(companyName);
  const prov = normProvince(province);
  return postings.find((p) => {
    if (p.id === exceptId || coopPostingKey(p.companyName) !== key) return false;
    const other = normProvince(p.province);
    return !prov || !other || prov === other;
  }) || null;
}

/** ผู้ติดต่อของประกาศ สำหรับเติมใน Checklist สหกิจของนิสิต · ใส่หลายเบอร์ (คั่นด้วย , / ; หรือ) = เบอร์หลัก + เบอร์สำรอง */
export function coopPostingContact(p: { hrContactName?: string | null; hrPhone?: string | null; hrEmail?: string | null }) {
  const clean = (v: unknown) => { const t = String(v ?? "").trim(); return t === "-" ? "" : t; };
  const phones = clean(p.hrPhone).split(/\s*(?:[,/;]|หรือ)\s*/).map(clean).filter(Boolean);
  return {
    contactName: clean(p.hrContactName),
    phone1: phones[0] || "",
    phone2: phones.slice(1).join(", "),
    email: clean(p.hrEmail),
  };
}

/**
 * ข้อมูลบริษัทของ Checklist สหกิจที่ล็อกตามประกาศ (นิสิตแก้ไม่ได้) — คืนเฉพาะช่องที่ประกาศมีข้อมูล
 * ช่องที่ประกาศเว้นว่าง นิสิตกรอกเองได้
 */
export function coopLockedInfo(p: { address?: string | null; province?: string | null; hrContactName?: string | null; hrPhone?: string | null; hrEmail?: string | null }) {
  const c = coopPostingContact(p);
  const all = {
    companyAddress: (p.address || "").trim(),
    province: (p.province || "").trim(),
    contactPersonName: c.contactName,
    companyPhone1: c.phone1,
    companyPhone2: c.phone2,
    companyEmail: c.email,
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v && v !== "-")) as Partial<typeof all>;
}

/** ตำแหน่งในประกาศที่ตรงกับที่นิสิตเลือก (คืนชื่อตามประกาศ) · ไม่มีในประกาศ = null */
export function matchCoopPosition(positions: { title: string }[], title: unknown): string | null {
  const t = normalizePositionTitle(String(title ?? ""));
  if (!t) return null;
  return positions.find((p) => normalizePositionTitle(p.title) === t)?.title ?? null;
}

/**
 * จัดกลุ่มแถว -> ประกาศ (ตามชื่อบริษัท + จังหวัด) และเทียบกับประกาศที่มีอยู่
 * - แถวที่ไม่ระบุจังหวัด = ต่อจากแถวก่อนหน้าของบริษัทเดียวกัน หรือประกาศเดิมถ้ามีจังหวัดเดียว
 * - ข้อมูลระดับประกาศ (ที่อยู่ สวัสดิการ ฯลฯ) ใช้ค่าแรกที่ไม่ว่างในกลุ่ม
 * - ประกาศเดิม: ตำแหน่งชื่อเดียวกันจะอัปเดต ตำแหน่งใหม่จะเพิ่ม (ตำแหน่งเดิมที่ไม่อยู่ในไฟล์ไม่ถูกลบ)
 * - แถวที่ข้อมูลผิดจะถูกข้ามและแจ้งใน errors
 */
export function buildCoopImportPlan(
  rows: CoopImportRow[],
  existing: { id: number; companyName: string; province?: string | null; positions: { id: number; title: string }[] }[]
): CoopImportPlan {
  const errors: CoopImportPlan["errors"] = [];
  const groups: CoopImportGroup[] = [];
  const existingById = new Map(existing.map((p) => [p.id, p]));
  const provinceOfGroup = (g: CoopImportGroup) =>
    normProvince(g.data.province) || normProvince(g.existingId ? existingById.get(g.existingId)?.province : "");

  for (const row of rows) {
    const c = row.cells;
    const fail = (message: string) => errors.push({ rowNumber: row.rowNumber, message });
    const companyName = text(c.companyName, 200);
    if (!companyName) { fail("ไม่มีชื่อบริษัท"); continue; }
    const title = text(c.positionTitle, 150);
    if (!title) { fail("ไม่มีชื่อตำแหน่ง"); continue; }
    const seats = parseSeats(c.seats);
    if (seats === "INVALID") { fail("จำนวนที่รับต้องเป็นตัวเลข 1 – 999"); continue; }
    const province = provinceOf(c.province);
    if (province.error) { fail(province.error); continue; }
    const hrEmail = text(c.hrEmail, 200);
    const applyUntil = parseApplyUntil(c.applyUntil);
    if (applyUntil === "INVALID") { fail(APPLY_UNTIL_INVALID_MESSAGE); continue; }

    const key = coopPostingKey(companyName);
    const prov = normProvince(province.value);
    const sameName = groups.filter((g) => g.key === key);
    // ไม่ระบุจังหวัด = กลุ่มล่าสุดของบริษัทนี้ในไฟล์ · ระบุ = กลุ่มจังหวัดเดียวกัน หรือกลุ่มที่ยังไม่มีจังหวัด
    let group = prov
      ? sameName.find((g) => provinceOfGroup(g) === prov) || sameName.find((g) => !provinceOfGroup(g))
      : sameName[sameName.length - 1];
    if (!group) {
      const branches = existing.filter((p) => coopPostingKey(p.companyName) === key);
      if (!prov && branches.length > 1) { fail(`"${companyName}" มีประกาศหลายจังหวัด กรุณาระบุจังหวัด`); continue; }
      const found = prov
        ? branches.find((p) => normProvince(p.province) === prov) || branches.find((p) => !normProvince(p.province))
        : branches[0];
      group = {
        key,
        action: found ? "UPDATE" : "CREATE",
        ...(found ? { existingId: found.id } : {}),
        rowNumbers: [],
        data: {
          companyName, companyNameEn: null, masterCompanyId: null,
          description: null, qualifications: null, benefits: null,
          address: null, province: null, website: null,
          hrContactName: null, hrPhone: null, hrEmail: null, applyUntil: null, positions: [],
        },
        positions: [],
      };
      groups.push(group);
    }
    const d = group.data;
    // ค่าแรกที่ไม่ว่างของกลุ่ม
    d.companyNameEn ??= text(c.companyNameEn, 200);
    d.description ??= text(c.description);
    d.qualifications ??= text(c.qualifications);
    d.benefits ??= text(c.benefits);
    d.address ??= text(c.address, 1000);
    d.province ??= province.value;
    d.website ??= normalizeWebsite(c.website);
    d.hrContactName ??= text(c.hrContactName, 200);
    d.hrPhone ??= text(c.hrPhone, 100);
    d.hrEmail ??= hrEmail;
    d.applyUntil ??= applyUntil;

    const titleKey = normalizePositionTitle(title);
    if (group.positions.some((p) => normalizePositionTitle(p.title) === titleKey)) {
      fail(`ตำแหน่ง "${title}" ซ้ำกับแถวก่อนหน้าของบริษัทเดียวกัน (ใช้แถวแรก)`);
      continue;
    }
    const existingPosting = group.existingId ? existingById.get(group.existingId) : undefined;
    const existingPosition = existingPosting?.positions.find((p) => normalizePositionTitle(p.title) === titleKey);
    group.positions.push({
      title,
      seats,
      description: text(c.positionDescription),
      action: existingPosition ? "UPDATE" : "CREATE",
      ...(existingPosition ? { existingPositionId: existingPosition.id } : {}),
    });
    group.rowNumbers.push(row.rowNumber);
  }

  for (const g of groups) g.data.positions = g.positions.map(({ title, seats, description }) => ({ title, seats, description }));
  return { groups, errors };
}

/** ไฟล์ตัวอย่าง .xlsx สำหรับนำเข้าประกาศสหกิจ */
export function buildCoopImportTemplate(): Buffer {
  const header = COOP_IMPORT_COLUMNS.map((c) => c.header);
  const row = (values: Partial<Record<CoopImportField, string | number>>) => COOP_IMPORT_COLUMNS.map((c) => values[c.field] ?? "");
  const company1 = {
    companyName: "บริษัท ตัวอย่างซอฟต์แวร์ จำกัด", companyNameEn: "Example Software Co., Ltd.",
    benefits: "เบี้ยเลี้ยง 300 บาท/วัน, มีที่พักให้", description: "บริษัทพัฒนาซอฟต์แวร์องค์กร ก่อตั้ง 2550",
    address: "99 ถนนพหลโยธิน แขวงจตุจักร เขตจตุจักร กรุงเทพมหานคร 10900", province: "กรุงเทพมหานคร",
    website: "https://example-software.co.th",
    hrContactName: "คุณสมชาย ใจดี", hrPhone: "02-123-4567", hrEmail: "hr@example-software.co.th",
  };
  const rows = [
    header,
    row({ ...company1, applyUntil: "31/01/2570", positionTitle: "Full-Stack Developer", seats: 3, positionDescription: "พัฒนาเว็บแอปพลิเคชันด้วย React / Node.js", qualifications: "มีพื้นฐาน JavaScript" }),
    row({ companyName: company1.companyName, positionTitle: "QA / Software Tester", seats: 2, positionDescription: "เขียน Test case และทดสอบระบบ" }),
    row({
      companyName: "บริษัท แผนที่ตัวอย่าง จำกัด", positionTitle: "GIS Specialist / GIS Developer", seats: 1,
      positionDescription: "จัดทำแผนที่และวิเคราะห์ข้อมูลเชิงพื้นที่", province: "เชียงใหม่",
      address: "123 ถนนห้วยแก้ว ตำบลสุเทพ อำเภอเมืองเชียงใหม่ จังหวัดเชียงใหม่ 50200",
      hrContactName: "ฝ่ายทรัพยากรบุคคล", hrPhone: "053-222-333",
    }),
  ];
  const sheet = xlsx.utils.aoa_to_sheet(rows);
  sheet["!cols"] = COOP_IMPORT_COLUMNS.map((c) => ({ wch: c.width }));
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, sheet, "ประกาศสหกิจ");
  return xlsx.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
