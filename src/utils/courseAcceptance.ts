// =====================================================================
// อาจารย์ประจำวิชาบันทึกผลแบบตอบรับแทนนิสิต (SCRUM-194 · CR-084 · BR-41.3)
// - ใช้เมื่อบริษัทส่งคำตอบให้อาจารย์โดยตรง (แบบฟอร์ม / อีเมล / LINE) — นิสิตไม่ต้องอัปโหลดเอง
// - เลือกรับ/ไม่รับ + ต้องแนบหลักฐาน → ส่งต่อให้เจ้าหน้าที่ยืนยันเลย อาจารย์ที่ปรึกษาไม่ต้องตรวจซ้ำ
// - บันทึกทับไฟล์ที่นิสิตอัปโหลดไว้ได้ จนกว่าเจ้าหน้าที่จะยืนยัน (ไฟล์เดิมเก็บไว้ในประวัติ)
// - "ไม่รับ" ยังไม่ปลดล็อกให้นิสิตหาที่ใหม่ จนกว่าเจ้าหน้าที่จะยืนยัน
// ไฟล์นี้เป็นตรรกะล้วน (ไม่แตะ DB) — route อยู่ที่ src/api/courseAcceptanceRoutes.ts
// =====================================================================
import { companyKey } from "./companyReview";
import { letterWaitStart } from "./silentCompany";
import { normProvince } from "./companyBranch";
import type { StudentDocWorkflowRecord } from "./superAdminStore";

export const COURSE_ACCEPTANCE_RESULT_LABEL = { ACCEPTED: "รับเข้าฝึกงาน", REJECTED: "ไม่รับ" } as const;
export type CourseAcceptanceResult = keyof typeof COURSE_ACCEPTANCE_RESULT_LABEL;

/** หลักฐานที่บริษัทส่งมา */
export const COURSE_ACCEPTANCE_CHANNEL_LABEL = { FORM: "แบบตอบรับ", EMAIL: "อีเมล", LINE: "LINE" } as const;
export type CourseAcceptanceChannel = keyof typeof COURSE_ACCEPTANCE_CHANNEL_LABEL;

export const COURSE_ACCEPTANCE_NOTE_MAX = 500;
export const COURSE_ACCEPTANCE_MAX_STUDENTS = 50;

export interface CourseAcceptanceInput {
  result: CourseAcceptanceResult;
  channel: CourseAcceptanceChannel;
  note: string;
  studentIds: number[];
}

export interface CourseAcceptanceRecord {
  result: CourseAcceptanceResult;
  channel: CourseAcceptanceChannel;
  note: string;
  by: string;
  byStaffId: number | null;
  at: string;
  fileName: string;
  fileUrl: string;
  /** ไฟล์ก่อนหน้าที่ถูกแทนที่ (นิสิตอัปโหลด หรือบันทึกครั้งก่อน) */
  replaced?: { fileName: string; fileUrl: string; uploadedAt: string; status: string };
}

/** ตรวจข้อมูลจากฟอร์ม (multipart → ทุกช่องเป็นข้อความ · studentIds คั่นด้วยจุลภาค) */
export function validateCourseAcceptance(body: any): { data: CourseAcceptanceInput } | { error: string } {
  const result = String(body?.result || "");
  if (!Object.hasOwn(COURSE_ACCEPTANCE_RESULT_LABEL, result)) return { error: "กรุณาเลือกผลจากบริษัท: รับ หรือ ไม่รับ" };
  const channel = String(body?.channel || "");
  if (!Object.hasOwn(COURSE_ACCEPTANCE_CHANNEL_LABEL, channel)) return { error: "กรุณาเลือกว่าหลักฐานเป็นแบบตอบรับ อีเมล หรือ LINE" };
  const note = String(body?.note || "").trim();
  if (note.length > COURSE_ACCEPTANCE_NOTE_MAX) return { error: `หมายเหตุยาวเกิน ${COURSE_ACCEPTANCE_NOTE_MAX} ตัวอักษร` };
  const parts = String(body?.studentIds ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  const ids = parts.map(Number);
  if (ids.length === 0 || ids.some((n) => !Number.isInteger(n) || n <= 0)) return { error: "กรุณาเลือกนิสิตอย่างน้อย 1 คน" };
  const studentIds = [...new Set(ids)];
  if (studentIds.length > COURSE_ACCEPTANCE_MAX_STUDENTS) return { error: `บันทึกพร้อมกันได้ไม่เกิน ${COURSE_ACCEPTANCE_MAX_STUDENTS} คน` };
  return { data: { result: result as CourseAcceptanceResult, channel: channel as CourseAcceptanceChannel, note, studentIds } };
}

/** บันทึกผลไม่ได้เพราะอะไร ("" = บันทึกได้) */
export function courseAcceptanceBlockReason(wf: StudentDocWorkflowRecord | null | undefined): string {
  if (!wf?.requestLetterIssued) return "ยังไม่ได้ออกหนังสือขอความอนุเคราะห์";
  if (wf.dispatchLetterIssued) return "ออกหนังสือส่งตัวแล้ว";
  if (wf.companyResponseStatus === "ACCEPTED") return "เจ้าหน้าที่ยืนยันผลแบบตอบรับแล้ว";
  return "";
}

/** อาจารย์ประจำวิชาบันทึกผลไว้ และเจ้าหน้าที่ยังไม่ยืนยัน → นิสิต/ที่ปรึกษาไม่ต้องทำอะไร */
export function pendingCourseAcceptance(wf: StudentDocWorkflowRecord | null | undefined): CourseAcceptanceRecord | null {
  return wf?.courseAcceptance && wf.companyResponseStatus === "ADVISOR_APPROVED" ? wf.courseAcceptance : null;
}

/** บริษัทเดียวกัน (ชื่อ + จังหวัด) — บันทึกพร้อมกันได้ด้วยหลักฐานเดียว */
export function isSameCompanyForAcceptance(
  a: { companyName?: string | null; province?: string | null },
  b: { companyName?: string | null; province?: string | null }
): boolean {
  if (!companyKey(a.companyName) || companyKey(a.companyName) !== companyKey(b.companyName)) return false;
  const pa = normProvince(a.province);
  const pb = normProvince(b.province);
  return !pa || !pb || pa === pb;
}

/** ผลบันทึก → workflow ใหม่ (ไม่แก้ของเดิม) · ผู้เรียกต้องตรวจ courseAcceptanceBlockReason ก่อน */
export function applyCourseAcceptance(
  wf: StudentDocWorkflowRecord,
  rec: Omit<CourseAcceptanceRecord, "replaced">,
  ocr?: StudentDocWorkflowRecord["companyResponseOcr"]
): StudentDocWorkflowRecord {
  const entry: CourseAcceptanceRecord = {
    ...rec,
    ...(wf.companyResponseFileUrl
      ? {
          replaced: {
            fileName: wf.companyResponseFileName || "",
            fileUrl: wf.companyResponseFileUrl,
            uploadedAt: wf.companyResponseUploadedAt || "",
            status: wf.companyResponseStatus,
          },
        }
      : {}),
  };
  return {
    ...wf,
    // สถานะ "รอเจ้าหน้าที่ยืนยัน" ตัวเดียวกับตอนที่ปรึกษาอนุมัติ — แยกว่าใครบันทึกด้วย courseAcceptance
    companyResponseStatus: "ADVISOR_APPROVED",
    companyResponseFileName: rec.fileName,
    companyResponseFileUrl: rec.fileUrl,
    companyResponseUploadedAt: rec.at,
    companyResponseSubmittedByStudent: false,
    companyResponseOcr: ocr,
    advisorAcceptanceStatus: "NONE",
    advisorAcceptanceNote: "",
    advisorAcceptanceReviewedAt: "",
    advisorAcceptanceReviewedBy: "",
    courseAcceptance: entry,
    courseAcceptanceLog: [...(wf.courseAcceptanceLog || []), entry],
  };
}

/** ข้อความสั้นบอกที่มาของผล เช่น 'อ.ประจำวิชาบันทึก: ไม่รับ (LINE)' */
export function courseAcceptanceText(rec: Pick<CourseAcceptanceRecord, "result" | "channel">): string {
  return `อาจารย์ประจำวิชาบันทึก: ${COURSE_ACCEPTANCE_RESULT_LABEL[rec.result]} (${COURSE_ACCEPTANCE_CHANNEL_LABEL[rec.channel]})`;
}

// ---------------------------------------------------------------------
// เมนู "ผลตอบรับจากบริษัท" ของอาจารย์ประจำวิชา: จัดกลุ่มตามบริษัท (ชื่อ + จังหวัด)
// ---------------------------------------------------------------------
export interface CourseAcceptanceQueueInput {
  id: number;
  studentCode: string;
  nameTh: string;
  province?: string | null;
  wf: StudentDocWorkflowRecord | null | undefined;
}

export interface CourseAcceptanceQueueStudent {
  id: number;
  studentCode: string;
  nameTh: string;
  /** นิสิตอัปโหลดเองแล้ว รอที่ปรึกษาตรวจ — อาจารย์ประจำวิชาไม่จำเป็นต้องบันทึกซ้ำ */
  uploaded: boolean;
  /** ผลที่บันทึกไว้ (แท็บ "บันทึกแล้ว") */
  recorded: { result: CourseAcceptanceResult; text: string; by: string; at: string; fileUrl: string; note: string } | null;
}

export interface CourseAcceptanceGroup {
  key: string;
  companyName: string;
  province: string;
  /** รอมากี่วัน นับจากวันที่ในหนังสือของคนที่รอนานที่สุด (null = ไม่ทราบวันที่) */
  waitDays: number | null;
  students: CourseAcceptanceQueueStudent[];
}

function daysSinceYmd(ymd: string | null | undefined, todayYmd: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ""))) return null;
  const days = Math.round((Date.parse(`${todayYmd}T00:00:00Z`) - Date.parse(`${ymd}T00:00:00Z`)) / 86400000);
  return Number.isFinite(days) ? Math.max(0, days) : null;
}

/**
 * - waiting: ออกหนังสือแล้วยังไม่ได้ผล (รวมที่นิสิตอัปโหลดแล้วรอที่ปรึกษาตรวจ) — รอนานสุดก่อน
 * - recorded: อาจารย์ประจำวิชาบันทึกแล้ว รอเจ้าหน้าที่ยืนยัน (ยังแก้ได้) — บันทึกล่าสุดก่อน
 * ไม่รวมที่ปรึกษาอนุมัติแล้ว / เจ้าหน้าที่ยืนยันแล้ว
 */
export function buildCourseAcceptanceQueue(
  rows: CourseAcceptanceQueueInput[],
  todayYmd: string
): { waiting: CourseAcceptanceGroup[]; recorded: CourseAcceptanceGroup[] } {
  const waiting = new Map<string, CourseAcceptanceGroup>();
  const recorded = new Map<string, CourseAcceptanceGroup>();
  for (const r of rows) {
    if (courseAcceptanceBlockReason(r.wf)) continue;
    const wf = r.wf!;
    const rec = pendingCourseAcceptance(wf);
    if (!rec && wf.companyResponseStatus === "ADVISOR_APPROVED") continue;
    const map = rec ? recorded : waiting;
    const key = `${companyKey(wf.companyName)}|${normProvince(r.province)}`;
    let g = map.get(key);
    if (!g) {
      g = { key, companyName: wf.companyName || "สถานประกอบการ", province: normProvince(r.province) ? String(r.province).trim() : "", waitDays: null, students: [] };
      map.set(key, g);
    }
    const days = daysSinceYmd(letterWaitStart(wf), todayYmd);
    if (days !== null) g.waitDays = Math.max(g.waitDays ?? 0, days);
    g.students.push({
      id: r.id,
      studentCode: r.studentCode,
      nameTh: r.nameTh,
      uploaded: !rec && wf.companyResponseStatus === "WAITING_ADVISOR_APPROVAL",
      recorded: rec ? { result: rec.result, text: courseAcceptanceText(rec), by: rec.by, at: rec.at, fileUrl: rec.fileUrl, note: rec.note } : null,
    });
  }
  const byCode = (a: CourseAcceptanceQueueStudent, b: CourseAcceptanceQueueStudent) => a.studentCode.localeCompare(b.studentCode);
  const byName = (a: CourseAcceptanceGroup, b: CourseAcceptanceGroup) => a.companyName.localeCompare(b.companyName, "th") || a.province.localeCompare(b.province, "th");
  const lastAt = (g: CourseAcceptanceGroup) => g.students.map((s) => s.recorded?.at || "").sort().pop() || "";
  for (const g of [...waiting.values(), ...recorded.values()]) g.students.sort(byCode);
  return {
    waiting: [...waiting.values()].sort((a, b) => (b.waitDays ?? -1) - (a.waitDays ?? -1) || byName(a, b)),
    recorded: [...recorded.values()].sort((a, b) => lastAt(b).localeCompare(lastAt(a)) || byName(a, b)),
  };
}
