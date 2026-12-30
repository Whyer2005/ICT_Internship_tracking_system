// =====================================================================
// คิวตรวจงาน (CR-043 ชั่วโมงอบรมของอาจารย์ประจำวิชา · CR-044 งานค้างของอาจารย์ที่ปรึกษา)
// - หน้าคิว = รายชื่อนิสิต กดเปิด–ปิดได้ เปิดแล้วตรวจได้ทันที
// - แท็บ "ตรวจล่าสุด" เก็บรายการที่ตรวจไปแล้วไว้ REVIEW_RECENT_DAYS วัน เผื่อตรวจผิดแล้วต้องแก้
// ไฟล์นี้เป็นตรรกะล้วน (ไม่แตะ DB) — route อยู่ที่ src/api/adminRoutes.ts (/training-review)
// และ src/api/advisorRoutes.ts (/review-queues)
// =====================================================================

import { cvState, type CvLike } from "./cvReview";
import type { StudentDocWorkflowRecord } from "./superAdminStore";
import { isTrainingComplete, sumTrainingHours, type TrainingHoursSummary } from "./trainingHours";

/** เก็บรายการที่ตรวจแล้วไว้ในแท็บ "ตรวจล่าสุด" กี่วัน (ยืนยัน 4 ธ.ค. 2569) */
export const REVIEW_RECENT_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** เวลา at อยู่ในช่วง days วันล่าสุดหรือไม่ (ไม่มีเวลา / เวลาในอนาคตผิดปกติ = ไม่นับ) */
export function isWithinRecentDays(
  at: Date | string | null | undefined,
  now: Date,
  days: number = REVIEW_RECENT_DAYS
): boolean {
  if (!at) return false;
  const t = new Date(at).getTime();
  if (!Number.isFinite(t)) return false;
  const diff = now.getTime() - t;
  return diff >= 0 && diff <= days * DAY_MS;
}

// ---------------------------------------------------------------------
// ชั่วโมงอบรม (อาจารย์ประจำวิชา)
// ---------------------------------------------------------------------

export type TrainingQueueTab = "pending" | "rejected" | "recent";
export const TRAINING_QUEUE_TABS: TrainingQueueTab[] = ["pending", "rejected", "recent"];

export interface TrainingRecordLike {
  id: number;
  status: string | null;
  source?: string | null;
  title?: string | null;
  skillType: string;
  hours: number;
  createdAt?: Date | string | null;
  reviewedAt?: Date | string | null;
}

/**
 * ชั่วโมงที่คณะ/อาจารย์/เจ้าหน้าที่เพิ่มให้ (ผ่านทันที ไม่ต้องตรวจ) — ตรงกับ isFacultyTraining ใน
 * src/client/api/admin_student_detail.ts
 */
export function isFacultyTrainingRecord(t: { source?: string | null; title?: string | null }): boolean {
  return (
    t.source === "STAFF_IMPORT" ||
    t.source === "ADMIN_IMPORT" ||
    t.source === "BASE_IMPORT" ||
    /\[Check-in/i.test(String(t.title || ""))
  );
}

/** ยังไม่ได้ตรวจ = สถานะไม่ใช่ผ่าน/ไม่ผ่าน (รวมค่าว่าง) */
export function isPendingTraining(t: { status: string | null }): boolean {
  return t.status !== "APPROVED" && t.status !== "REJECTED";
}

/** รายการนี้อยู่ในแท็บไหนบ้าง (ไม่ผ่านที่เพิ่งตรวจอยู่ได้ทั้ง "ไม่ผ่าน" และ "ตรวจล่าสุด") */
export function trainingRecordTabs(t: TrainingRecordLike, now: Date): TrainingQueueTab[] {
  if (isFacultyTrainingRecord(t)) return [];
  if (isPendingTraining(t)) return ["pending"];
  const tabs: TrainingQueueTab[] = [];
  if (t.status === "REJECTED") tabs.push("rejected");
  if (isWithinRecentDays(t.reviewedAt, now)) tabs.push("recent");
  return tabs;
}

export interface TrainingQueueStudentInput<R extends TrainingRecordLike = TrainingRecordLike> {
  id: number;
  studentCode: string;
  nameTh: string;
  major?: string | null;
  trainingRecords: R[];
}

export type TabCounts = Record<TrainingQueueTab, number>;

export interface TrainingQueueStudent<R extends TrainingRecordLike = TrainingRecordLike> {
  id: number;
  studentCode: string;
  nameTh: string;
  major: string | null;
  /** ชั่วโมงที่ผ่านแล้วทุกหมวด (รวมของคณะ) */
  hours: TrainingHoursSummary;
  hoursComplete: boolean;
  /** เฉพาะรายการที่อยู่ในแท็บใดแท็บหนึ่ง พร้อมระบุแท็บ */
  records: Array<R & { tabs: TrainingQueueTab[] }>;
  counts: TabCounts;
}

function emptyCounts(): TabCounts {
  return { pending: 0, rejected: 0, recent: 0 };
}

function timeOf(v: Date | string | null | undefined): number {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
}

/**
 * สร้างคิวตรวจชั่วโมงอบรม
 * - นิสิตที่ไม่มีรายการในแท็บใดเลยไม่ถูกส่งกลับ
 * - เรียง: คนที่รอตรวจนานที่สุดก่อน (ยื่นก่อนตรวจก่อน) → คนที่ไม่มีรายการรอตรวจ เรียงตามที่ตรวจล่าสุด
 * - counts รวม = จำนวนนิสิต และจำนวนรายการ ต่อแท็บ
 */
export function buildTrainingQueue<R extends TrainingRecordLike>(
  students: TrainingQueueStudentInput<R>[],
  now: Date
): { students: TrainingQueueStudent<R>[]; studentCounts: TabCounts; recordCounts: TabCounts } {
  const studentCounts = emptyCounts();
  const recordCounts = emptyCounts();
  const rows: Array<TrainingQueueStudent<R> & { _oldestPending: number; _latestReview: number }> = [];

  for (const s of students) {
    const records = (s.trainingRecords || [])
      .map((r) => ({ ...r, tabs: trainingRecordTabs(r, now) }))
      .filter((r) => r.tabs.length > 0);
    if (!records.length) continue;

    const counts = emptyCounts();
    for (const r of records) for (const tab of r.tabs) counts[tab]++;
    for (const tab of TRAINING_QUEUE_TABS) {
      recordCounts[tab] += counts[tab];
      if (counts[tab] > 0) studentCounts[tab]++;
    }

    const hours = sumTrainingHours(s.trainingRecords);
    const pendingTimes = records.filter((r) => r.tabs.includes("pending")).map((r) => timeOf(r.createdAt));
    rows.push({
      id: s.id,
      studentCode: s.studentCode,
      nameTh: s.nameTh,
      major: s.major ?? null,
      hours,
      hoursComplete: isTrainingComplete(hours),
      records: records.sort((a, b) => timeOf(a.createdAt) - timeOf(b.createdAt)),
      counts,
      _oldestPending: pendingTimes.length ? Math.min(...pendingTimes) : Infinity,
      _latestReview: Math.max(0, ...records.map((r) => timeOf(r.reviewedAt))),
    });
  }

  rows.sort((a, b) => {
    if (a._oldestPending !== b._oldestPending) return a._oldestPending - b._oldestPending;
    if (a._latestReview !== b._latestReview) return b._latestReview - a._latestReview;
    return String(a.studentCode).localeCompare(String(b.studentCode));
  });

  return {
    students: rows.map(({ _oldestPending, _latestReview, ...row }) => row),
    studentCounts,
    recordCounts,
  };
}

/** จำนวนนิสิตที่มีรายการชั่วโมงรอตรวจ (ตัวเลขบนเมนู — ตรงกับแท็บ "รอตรวจ" ของคิว) */
export function countStudentsWithPendingTraining(
  students: Array<{ trainingRecords?: TrainingRecordLike[] | null }>
): number {
  return students.filter((s) =>
    (s.trainingRecords || []).some((t) => !isFacultyTrainingRecord(t) && isPendingTraining(t))
  ).length;
}

// ---------------------------------------------------------------------
// งานค้างของอาจารย์ที่ปรึกษา (CR-044): CV รอคอมเมนต์ · แบบตอบรับรอตรวจ · Checklist รอตรวจ
// ---------------------------------------------------------------------

export type AdvisorQueueTab = "pending" | "recent";

/** CV: รอคอมเมนต์ = อัปโหลดแล้วยังไม่มีคอมเมนต์หลังไฟล์ล่าสุด · ตรวจล่าสุด = มีคอมเมนต์ในช่วงล่าสุด */
export function cvQueueTab(cv: CvLike | null | undefined, now: Date): AdvisorQueueTab | null {
  const state = cvState(cv);
  if (state === "WAITING") return "pending";
  if (state === "COMMENTED" && isWithinRecentDays(cv?.lastCommentAt, now)) return "recent";
  return null;
}

export interface AcceptanceWorkflowLike {
  companyResponseStatus?: string | null;
  companyResponseFileUrl?: string | null;
  advisorAcceptanceStatus?: string | null;
  advisorAcceptanceReviewedAt?: string | null;
}

/** ส่งกลับให้แก้แล้ว และนิสิตยังไม่อัปโหลดไฟล์ใหม่ (BR-41.1) */
export function isReturnedForFix(wf: AcceptanceWorkflowLike | null | undefined): boolean {
  return Boolean(
    wf && wf.advisorAcceptanceStatus === "RETURNED" && wf.companyResponseStatus === "WAITING_RESPONSE" && !wf.companyResponseFileUrl
  );
}

/** แบบตอบรับ: รอตรวจ = นิสิตอัปโหลดแล้วรออาจารย์ · ตรวจล่าสุด = อาจารย์อนุมัติ / ส่งกลับให้แก้ในช่วงล่าสุด */
export function acceptanceQueueTab(wf: AcceptanceWorkflowLike | null | undefined, now: Date): AdvisorQueueTab | null {
  if (!wf) return null;
  if (isReturnedForFix(wf)) return isWithinRecentDays(wf.advisorAcceptanceReviewedAt, now) ? "recent" : null;
  if (!wf.companyResponseFileUrl) return null;
  if (wf.companyResponseStatus === "WAITING_ADVISOR_APPROVAL") return "pending";
  if (wf.advisorAcceptanceStatus === "APPROVED" && isWithinRecentDays(wf.advisorAcceptanceReviewedAt, now)) return "recent";
  return null;
}

/**
 * อาจารย์ตรวจ/เปลี่ยนผลแบบตอบรับได้ไหม (null = ได้)
 * - รอตรวจ: ได้ทั้งอนุมัติและไม่อนุมัติ
 * - อนุมัติไปแล้ว แต่เจ้าหน้าที่ยังไม่ยืนยัน: เปลี่ยนเป็นไม่อนุมัติได้ (ตรวจผิด)
 * - เจ้าหน้าที่ยืนยันแล้ว / สถานะอื่น: ไม่ได้
 */
export function acceptanceReviewBlockReason(
  currentStatus: string | null | undefined,
  nextStatus: string | null | undefined
): string | null {
  if (currentStatus === "WAITING_ADVISOR_APPROVAL") return null;
  if (currentStatus === "ADVISOR_APPROVED") {
    return nextStatus === "APPROVED" ? "อนุมัติแบบตอบรับนี้ไปแล้ว" : null;
  }
  if (currentStatus === "ACCEPTED") return "เจ้าหน้าที่ยืนยันแบบตอบรับแล้ว เปลี่ยนผลไม่ได้";
  return "แบบตอบรับนี้ไม่ได้อยู่ในสถานะรอตรวจ";
}

export const ACCEPTANCE_RETURN_NOTE_MAX = 1000;

/**
 * ส่งแบบตอบรับกลับให้นิสิตแก้ (BR-41.1 แบบที่ 1 · CR-031) — บริษัทรับแล้ว แต่ไฟล์หรือข้อมูลผิด
 * - ต้องใส่เหตุผล · ทำได้ในสถานะเดียวกับไม่อนุมัติ (รอตรวจ / อนุมัติแล้วแต่เจ้าหน้าที่ยังไม่ยืนยัน)
 * - สถานะกลับเป็น "รอนิสิตอัปโหลด" · ไฟล์เดิมเก็บไว้ใน acceptanceReturns · บริษัท Checklist และหนังสือคงเดิม
 * คืน workflow ใหม่ (ไม่แก้ของเดิม) · ทำไม่ได้ → throw Error พร้อมข้อความภาษาไทย
 */
export function returnAcceptanceForFix(
  wf: StudentDocWorkflowRecord,
  opts: { note: string; by: string; now?: string }
): StudentDocWorkflowRecord {
  const note = String(opts.note || "").trim();
  if (!note) throw new Error("กรุณาระบุสิ่งที่ต้องแก้ เพื่อให้นิสิตรู้ว่าต้องแก้อะไร");
  if (note.length > ACCEPTANCE_RETURN_NOTE_MAX) throw new Error(`เหตุผลยาวเกิน ${ACCEPTANCE_RETURN_NOTE_MAX} ตัวอักษร`);
  if (!wf.companyResponseFileUrl) throw new Error("ไม่พบไฟล์แบบตอบรับของนิสิต");
  const block = acceptanceReviewBlockReason(wf.companyResponseStatus, "RETURNED");
  if (block) throw new Error(block);

  const now = opts.now || new Date().toISOString();
  return {
    ...wf,
    companyResponseStatus: "WAITING_RESPONSE",
    companyResponseFileName: "",
    companyResponseFileUrl: "",
    companyResponseUploadedAt: "",
    companyResponseSubmittedByStudent: false,
    companyResponseOcr: undefined,
    advisorAcceptanceStatus: "RETURNED",
    advisorAcceptanceNote: note,
    advisorAcceptanceReviewedAt: now,
    advisorAcceptanceReviewedBy: opts.by,
    acceptanceReturns: [
      ...(wf.acceptanceReturns || []),
      {
        fileName: wf.companyResponseFileName || "",
        fileUrl: wf.companyResponseFileUrl,
        uploadedAt: wf.companyResponseUploadedAt || "",
        ...(wf.companyResponseOcr ? { ocr: wf.companyResponseOcr } : {}),
        note,
        returnedAt: now,
        returnedBy: opts.by,
        requestLetterBatchId: wf.requestLetterBatchId || "",
      },
    ],
  };
}

/** Checklist ต่อบริษัท: รอตรวจ = PENDING · ตรวจล่าสุด = ผ่าน/ไม่ผ่านในช่วงล่าสุด */
export function checklistQueueTab(
  company: { checklistStatus: string | null; reviewedAt?: Date | string | null },
  now: Date
): AdvisorQueueTab | null {
  if (company.checklistStatus === "PENDING") return "pending";
  if ((company.checklistStatus === "APPROVED" || company.checklistStatus === "REJECTED") && isWithinRecentDays(company.reviewedAt, now)) {
    return "recent";
  }
  return null;
}
