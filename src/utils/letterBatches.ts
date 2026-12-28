// "ฉบับหนังสือ" ราชการ (หนังสือขอความอนุเคราะห์ / หนังสือส่งตัว) — ฟังก์ชันคำนวณล้วน ไม่แตะฐานข้อมูล
// กติกา (ยืนยันกับผู้ใช้ 2026-11-16 · แก้ 2026-12-17 SCRUM-171):
//  - 1 ฉบับ = 1 เลขที่ ต่อ 1 บริษัท (+จังหวัด/สาขา) ต่อ 1 รอบออกฝึก แนบรายชื่อนิสิตในหน้า 2
//  - รายชื่ออัปเดตได้: นิสิตที่มาทีหลัง (บริษัท+จังหวัด+รอบเดียวกัน) เพิ่มเข้าฉบับเดิมได้ — เลขที่/วันที่เดิม
//    หน้า 2 มีบรรทัด "ปรับปรุงรายชื่อ ณ วันที่ ..." · ใครโหลดใหม่ก็ได้รายชื่อล่าสุด (แทนกฎ snapshot เดิมของ 16 พ.ย.)
//  - ชื่อที่อยู่ในฉบับแล้วไม่ถูกเอาออก แม้บริษัทปฏิเสธ/ถอนตัว (รอเคาะ)
//  - หนังสือขอความอนุเคราะห์: ออกให้เฉพาะนิสิตที่ยังไม่มีหนังสือ (คนที่ออกไปแล้วอยู่ในฉบับเดิม)
//  - หนังสือส่งตัว: ออกให้เฉพาะนิสิตที่บริษัทตอบรับแล้ว และยังไม่ได้ส่งตัว
//  - แบบตอบรับเป็นรายคน (นิสิตแต่ละคนอัปโหลดเอง)
import type {
  CourseInstructorContact,
  LetterBatch,
  LetterBatchStudent,
  LetterType,
  StudentDocWorkflowRecord,
} from "./superAdminStore";
import { findMajor } from "./majors";
import { normProvince } from "./companyBranch";

/**
 * ข้อมูลส่วนหัว/ท้ายหนังสือที่ต้องเก็บ ณ วันที่ออก (แก้ข้อมูลภายหลังไม่กระทบฉบับที่ออกไปแล้ว)
 * - ผู้รับ ("เรียน ... ตำแหน่ง ...") = บุคคลที่ให้หนังสือความอนุเคราะห์ ที่นิสิตกรอกใน Checklist (คนแรกที่มีข้อมูล)
 * - ผู้ประสานงาน = อาจารย์รายวิชาของแต่ละสาขาที่มีนิสิตในฉบับ (ตั้งค่าในการ์ดตั้งค่าภาคการศึกษา)
 */
export function letterHeaderSnapshot(
  config: {
    deanSignatory?: string;
    deanPosition?: string;
    courseInstructors?: Record<string, CourseInstructorContact>;
  },
  students: Array<{
    major?: string | null;
    placement?: { contactPersonName?: string | null; contactPersonPosition?: string | null } | null;
  }>
): Pick<LetterBatch, "recipientName" | "recipientPosition" | "instructors" | "signatoryName" | "signatoryPosition"> {
  const withContact = students.find((s) => (s.placement?.contactPersonName || "").trim());
  // courseInstructors ใช้รหัสสาขาเป็น key (เช่น "SE") เพราะชื่อสาขาในข้อมูลนิสิตเขียนได้หลายแบบ
  const majorCodes = Array.from(
    new Set(students.map((s) => findMajor(s.major)?.code || "").filter(Boolean))
  );
  const instructors = majorCodes
    .map((code) => {
      const c = config.courseInstructors?.[code];
      const major = findMajor(code)?.name || code;
      return { major, name: (c?.name || "").trim(), phone: (c?.phone || "").trim() };
    })
    .filter((c) => c.name || c.phone);
  return {
    recipientName: (withContact?.placement?.contactPersonName || "").trim(),
    recipientPosition: (withContact?.placement?.contactPersonPosition || "").trim(),
    instructors,
    signatoryName: (config.deanSignatory || "").trim(),
    signatoryPosition: (config.deanPosition || "").trim(),
  };
}

type BatchState = {
  docWorkflowMap: Record<string, StudentDocWorkflowRecord>;
  letterBatches?: Record<string, LetterBatch>;
};

export function newBatchId(type: LetterType, now: number = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${type === "REQUEST" ? "REQ" : "DSP"}-${now}-${rand}`;
}

const normCompanyName = (v: unknown) => String(v ?? "").replace(/\s+/g, "").toLowerCase();

/** Placement ย่อ (ชื่อบริษัท + จังหวัด) สำหรับหาจังหวัดของนิสิต */
export type PlacementProvinceLite = { companyNameTh?: string | null; province?: string | null } | null | undefined;

/** จังหวัดจาก Placement ของนิสิต — ใช้ได้เฉพาะเมื่อ Placement เป็นบริษัทเดียวกัน (ย้ายไปบริษัทอื่นแล้ว = ไม่รู้ = "") */
export function placementProvinceFor(placement: PlacementProvinceLite, companyName: string): string {
  return placement && normCompanyName(placement.companyNameTh) === normCompanyName(companyName) ? String(placement.province || "") : "";
}

/** provinceOf สำหรับฉบับเก่าที่ไม่ได้เก็บจังหวัด: ใช้ Placement ปัจจุบันของนิสิตในฉบับ (ถ้ายังเป็นบริษัทเดียวกับฉบับ) */
export function legacyProvinceFromPlacements(placements: Map<number, PlacementProvinceLite>) {
  return (s: LetterBatchStudent, batch: LetterBatch) => placementProvinceFor(placements.get(s.studentId), batch.companyName);
}

/** จังหวัด (ปรับรูปแบบแล้ว) ของบริษัทในฉบับ — ฉบับเก่าที่ไม่ได้เก็บจังหวัดไว้ ใช้ provinceOf ของผู้เรียกแทน */
export function batchProvinces(
  batch: LetterBatch,
  provinceOf?: (s: LetterBatchStudent, batch: LetterBatch) => string | null | undefined
): string[] {
  const out = new Set<string>();
  for (const s of batch.students || []) {
    const p = normProvince(s.province ?? provinceOf?.(s, batch));
    if (p) out.add(p);
  }
  return Array.from(out);
}

export interface AppendableBatchOptions {
  /** จังหวัดของบริษัทที่นิสิตจะเพิ่ม (ว่าง/รอระบุ = ไม่เทียบ) */
  province?: string | null;
  /** จังหวัดของนิสิตในฉบับเก่าที่ไม่ได้เก็บจังหวัดไว้ */
  provinceOf?: (s: LetterBatchStudent, batch: LetterBatch) => string | null | undefined;
  /** รอบส่งที่กำลังออก (SCRUM-140) — ฉบับของรอบอื่นเพิ่มชื่อไม่ได้ · ว่าง = เทอมนี้ยังไม่ตั้งรอบ ไม่เทียบ */
  sendRound?: number | null;
  /** รอบส่งของฉบับ (ฉบับเก่าเทียบจากวันที่ในหนังสือ) */
  roundOf?: (batch: LetterBatch) => number | null;
}

/**
 * ฉบับเดิมที่ "เพิ่มชื่อได้" (SCRUM-171 · ยืนยันโดยผู้ใช้ 17 + 21 ธ.ค. 2569) — ใช้ทั้งหนังสือขอความอนุเคราะห์และหนังสือส่งตัว
 * = ชนิดเดียวกัน + บริษัทเดียวกัน + ยังไม่ถูกยกเลิก + รอบออกฝึกเดียวกัน (วันเริ่มฝึกตรงกัน · ข้อมูลเก่าไม่มีวันที่ = ถือว่าตรง)
 *   + จังหวัดเดียวกัน (คนละสาขา = คนละฉบับ · ฝั่งใดไม่มีจังหวัด = ถือว่าตรง)
 *   + รอบส่งเดียวกัน เฉพาะหนังสือขอความอนุเคราะห์ (SCRUM-140 · คนละรอบ = ฉบับใหม่ เลขใหม่ ไม่มีชื่อคนเดิม)
 * เพิ่มได้แม้ทุกคนในฉบับเดิมถูกบริษัทปฏิเสธไปแล้ว · มีหลายฉบับ = ฉบับล่าสุด
 */
export function findAppendableBatch(
  batches: Record<string, LetterBatch> | undefined,
  type: LetterType,
  companyName: string,
  internStartDate?: string | null,
  opts: AppendableBatchOptions = {}
): LetterBatch | null {
  const company = normCompanyName(companyName);
  if (!company) return null;
  const province = normProvince(opts.province);
  const list = Object.values(batches || {}).filter((b) => {
    if (b.type !== type || b.cancelledAt || normCompanyName(b.companyName) !== company) return false;
    const starts = (b.students || []).map((s) => s.internStartDate).filter(Boolean);
    if (internStartDate && starts.length > 0 && !starts.includes(internStartDate)) return false;
    if (opts.sendRound && type === "REQUEST") {
      const round = opts.roundOf ? opts.roundOf(b) : b.sendRound ?? null;
      if (round && round !== opts.sendRound) return false;
    }
    if (!province) return true;
    const provinces = batchProvinces(b, opts.provinceOf);
    return provinces.length === 0 || provinces.includes(province);
  });
  list.sort((a, b) => String(b.issuedAt || "").localeCompare(String(a.issuedAt || "")));
  return list[0] || null;
}

/** เพิ่มนิสิตเข้าฉบับเดิม (ข้ามคนที่มีชื่ออยู่แล้ว) + อาจารย์ผู้ประสานงานของสาขาที่เพิ่งมี · คืนจำนวนที่เพิ่มจริง */
export function appendStudentsToBatch(
  batch: LetterBatch,
  students: LetterBatchStudent[],
  instructors: LetterBatch["instructors"],
  by: string,
  now: string = new Date().toISOString()
): number {
  const have = new Set((batch.students || []).map((s) => s.studentId));
  const add = students.filter((s) => !have.has(s.studentId));
  batch.students = [...(batch.students || []), ...add];
  const majors = new Set((batch.instructors || []).map((i) => i.major));
  for (const i of instructors || []) {
    if (majors.has(i.major)) continue;
    batch.instructors = [...(batch.instructors || []), i];
    majors.add(i.major);
  }
  if (add.length) {
    batch.revisedAt = now;
    batch.revisedBy = by;
  }
  return add.length;
}

/** ข้อมูลนิสิตที่ใช้พิมพ์ในหนังสือ (จาก Student + InternshipPlacement) */
export function toBatchStudent(s: {
  id: number;
  studentCode: string;
  nameTh: string;
  major?: string | null;
  phone?: string | null;
  year?: number | null;
  placement?: { position?: string | null; companyAddress?: string | null; province?: string | null } | null;
  internshipWindow?: { internStartDate?: Date | null; internEndDate?: Date | null } | null;
}): LetterBatchStudent {
  const out: LetterBatchStudent = {
    studentId: s.id,
    studentCode: s.studentCode,
    nameTh: s.nameTh,
    major: s.major || "-",
    position: s.placement?.position || "นิสิตฝึกงาน",
    phone: s.phone || "-",
    companyAddress: s.placement?.companyAddress || "",
  };
  if (typeof s.year === "number" && s.year > 0) out.year = s.year;
  // จังหวัดของบริษัท ณ วันที่ออก — ใช้แยกสาขาตอนเพิ่มชื่อเข้าฉบับเดิม (SCRUM-171)
  const province = normProvince(s.placement?.province) ? String(s.placement?.province).trim() : "";
  if (province) out.province = province;
  // ช่วงฝึกตามรอบออกฝึกของนิสิต (เก็บลงฉบับหนังสือ ณ วันที่ออก — แก้วันของรอบภายหลังไม่กระทบฉบับที่ออกไปแล้ว)
  const start = s.internshipWindow?.internStartDate;
  const end = s.internshipWindow?.internEndDate;
  if (start) out.internStartDate = start.toISOString().slice(0, 10);
  if (end) out.internEndDate = end.toISOString().slice(0, 10);
  return out;
}

/**
 * นิสิตที่ "ออกหนังสือฉบับใหม่ให้ไม่ได้" พร้อมเหตุผล
 * - REQUEST: มีหนังสือขอความอนุเคราะห์อยู่แล้ว
 * - DISPATCH: บริษัทยังไม่ตอบรับ หรือออกหนังสือส่งตัวไปแล้ว
 */
export function findIneligibleForLetter(
  state: BatchState,
  studentIds: number[],
  type: LetterType
): Array<{ studentId: number; reason: string }> {
  const out: Array<{ studentId: number; reason: string }> = [];
  for (const id of studentIds) {
    const wf = state.docWorkflowMap[String(id)];
    if (type === "REQUEST") {
      if (wf?.requestLetterIssued) {
        out.push({ studentId: id, reason: `มีหนังสือขอความอนุเคราะห์แล้ว (${wf.requestLetterDocNo || "-"})` });
      }
    } else if (wf?.dispatchLetterIssued) {
      out.push({ studentId: id, reason: `ออกหนังสือส่งตัวแล้ว (${wf.dispatchLetterDocNo || "-"})` });
    } else if (wf?.companyResponseStatus !== "ACCEPTED") {
      out.push({ studentId: id, reason: "บริษัทยังไม่ตอบรับ (ต้องยืนยันผลแบบตอบรับว่า \"รับ\" ก่อน)" });
    }
  }
  return out;
}

export function saveLetterBatch(state: BatchState, batch: LetterBatch): LetterBatch {
  if (!state.letterBatches) state.letterBatches = {};
  state.letterBatches[batch.batchId] = batch;
  return batch;
}

export function getLetterBatch(state: BatchState, batchId?: string | null): LetterBatch | null {
  if (!batchId) return null;
  return state.letterBatches?.[batchId] || null;
}

// ===== ยกเลิกหนังสือขอความอนุเคราะห์ที่ออกผิด (BR-45.1 · CR-027) =====
// ยกเลิกทั้งฉบับ (1 ฉบับ = 1 เลขที่) · ฉบับเดิมเก็บเป็นประวัติ · นิสิตในฉบับกลับไป "รอออกหนังสือ" แล้วเจ้าหน้าที่ออกฉบับใหม่

export function isBatchCancelled(batch: LetterBatch | null | undefined): boolean {
  return Boolean(batch?.cancelledAt);
}

/** นิสิตที่ยังใช้หนังสือฉบับนี้อยู่ (คนที่บริษัทปฏิเสธแล้ว หรือย้ายไปฉบับอื่น ไม่นับ) */
export function activeStudentIdsOfBatch(state: BatchState, batch: LetterBatch): number[] {
  return batch.students
    .map((s) => s.studentId)
    .filter((id) => {
      const wf = state.docWorkflowMap[String(id)];
      return Boolean(wf?.requestLetterIssued && wf.requestLetterBatchId === batch.batchId);
    });
}

/**
 * หนังสือขอความอนุเคราะห์ที่ "ไม่ได้ใช้แล้ว" (ยังไม่ยกเลิก แต่ไม่มีนิสิตในฉบับใช้อยู่)
 * → เลขที่ฉบับใหม่ที่นิสิตในฉบับใช้แทนอยู่ตอนนี้ ([] = ไม่มีฉบับใหม่แทน เช่น บริษัทปฏิเสธ)
 * null = ฉบับยังมีนิสิตใช้อยู่ / ถูกยกเลิกแล้ว / ไม่ใช่หนังสือขอความอนุเคราะห์
 */
export function supersededByDocNos(state: BatchState, batch: LetterBatch): string[] | null {
  if (batch.type !== "REQUEST" || isBatchCancelled(batch)) return null;
  if (activeStudentIdsOfBatch(state, batch).length > 0) return null;
  const docNos = new Set<string>();
  for (const s of batch.students) {
    const wf = state.docWorkflowMap[String(s.studentId)];
    if (wf?.requestLetterIssued && wf.requestLetterBatchId && wf.requestLetterBatchId !== batch.batchId && wf.requestLetterDocNo) {
      docNos.add(wf.requestLetterDocNo);
    }
  }
  return Array.from(docNos);
}

/** แบบตอบรับเริ่มเดินแล้ว = บริษัทได้หนังสือฉบับนี้ไปใช้แล้ว (นิสิตอัปโหลด / อาจารย์ตรวจ / เจ้าหน้าที่ยืนยัน / ส่งตัว) */
function acceptanceStarted(wf: StudentDocWorkflowRecord | undefined): boolean {
  if (!wf) return false;
  // เคยถูกส่งกลับให้แก้ (BR-41.1) = บริษัทตอบกลับด้วยหนังสือฉบับนี้แล้ว แม้ตอนนี้ยังไม่มีไฟล์ใหม่
  const returnedOnThisLetter = (wf.acceptanceReturns || []).some(
    (r) => !r.requestLetterBatchId || r.requestLetterBatchId === wf.requestLetterBatchId
  );
  return Boolean(
    returnedOnThisLetter ||
    wf.companyResponseFileUrl ||
      wf.companyResponseSubmittedByStudent ||
      wf.dispatchLetterIssued ||
      (wf.companyResponseStatus !== "WAITING_RESPONSE" && wf.companyResponseStatus !== "NOT_SENT")
  );
}

/** เหตุผลที่ยกเลิกฉบับนี้ไม่ได้ (null = ยกเลิกได้) */
export function cancelLetterBlockReason(state: BatchState, batchId: string): string | null {
  const batch = getLetterBatch(state, batchId);
  if (!batch) return "ไม่พบหนังสือฉบับนี้";
  if (batch.type !== "REQUEST") return "ยกเลิกได้เฉพาะหนังสือขอความอนุเคราะห์";
  if (isBatchCancelled(batch)) return "หนังสือฉบับนี้ถูกยกเลิกไปแล้ว";
  const active = activeStudentIdsOfBatch(state, batch);
  if (active.length === 0) {
    return "ไม่มีนิสิตในฉบับนี้ที่ยังรอผลจากบริษัท (บริษัทปฏิเสธ หรือได้ฉบับอื่นไปแล้ว) จึงไม่ต้องยกเลิก";
  }
  const started = active.filter((id) => acceptanceStarted(state.docWorkflowMap[String(id)]));
  if (started.length > 0) {
    const names = started
      .map((id) => batch.students.find((s) => s.studentId === id)?.nameTh || String(id))
      .join(", ");
    return `ยกเลิกไม่ได้ เพราะมีนิสิตอัปโหลดแบบตอบรับของฉบับนี้แล้ว: ${names}`;
  }
  return null;
}

/**
 * ยกเลิกฉบับ: บันทึกผู้ยกเลิก/เหตุผลไว้ในฉบับ แล้วตั้งนิสิตที่ยังใช้ฉบับนี้กลับเป็น "รอออกหนังสือ"
 * (Checklist ยังอนุมัติอยู่ · ชื่อบริษัทและวันสัมภาษณ์เดิมคงไว้ให้ออกฉบับใหม่ได้ทันที)
 */
export function cancelLetterBatch(
  state: BatchState,
  batchId: string,
  opts: { by: string; reason: string; now?: string }
): { batch: LetterBatch; studentIds: number[] } {
  const block = cancelLetterBlockReason(state, batchId);
  if (block) throw new Error(block);
  const reason = (opts.reason || "").trim();
  if (!reason) throw new Error("กรุณาระบุเหตุผลที่ยกเลิก");

  const batch = getLetterBatch(state, batchId)!;
  const studentIds = activeStudentIdsOfBatch(state, batch);
  for (const id of studentIds) {
    const key = String(id);
    const wf = state.docWorkflowMap[key];
    state.docWorkflowMap[key] = {
      ...wf,
      requestLetterIssued: false,
      requestLetterDocNo: "",
      requestLetterDate: "",
      requestLetterBatchId: "",
      requestLetterSignatureSnapshot: "",
      companyResponseStatus: "NOT_SENT",
      companyResponseFileName: "",
      companyResponseFileUrl: "",
      companyResponseUploadedAt: "",
      companyResponseNote: "",
      companyResponseSubmittedByStudent: false,
      companyResponseOcr: undefined,
      advisorAcceptanceStatus: "NONE",
      advisorAcceptanceNote: "",
      advisorAcceptanceReviewedAt: "",
      advisorAcceptanceReviewedBy: "",
      courseAcceptance: undefined,
      dispatchLetterIssued: false,
      isLocked: false,
      unlockedByAdmin: false,
    };
  }
  batch.cancelledAt = opts.now || new Date().toISOString();
  batch.cancelledBy = opts.by;
  batch.cancelReason = reason;
  batch.cancelledStudentIds = studentIds;
  return { batch, studentIds };
}

/** ฉบับที่ถูกยกเลิกล่าสุดของนิสิตคนนี้ (นิสิตถูกตั้งกลับเป็นรอออกหนังสือจากฉบับนั้น) */
export function latestCancelledRequestBatch(state: BatchState, studentId: number): LetterBatch | null {
  return (
    Object.values(state.letterBatches || {})
      .filter((b) => b.type === "REQUEST" && b.cancelledAt && (b.cancelledStudentIds || []).includes(studentId))
      .sort((a, b) => (b.cancelledAt || "").localeCompare(a.cancelledAt || ""))[0] || null
  );
}

/**
 * อาจารย์ที่ปรึกษาเปลี่ยนผล Checklist ไม่ได้ เมื่อออกหนังสือขอความอนุเคราะห์แล้ว
 * (ไม่งั้นนิสิตจะเปลี่ยนบริษัทเองได้ — BR-45.1) · เจ้าหน้าที่ต้องยกเลิกหนังสือ หรือบันทึกว่าบริษัทปฏิเสธก่อน
 */
export function checklistChangeBlockReason(
  wf: StudentDocWorkflowRecord | null | undefined,
  nextStatus: string
): string | null {
  if (!wf?.requestLetterIssued || nextStatus === "APPROVED") return null;
  return `ออกหนังสือขอความอนุเคราะห์แล้ว (เลขที่ ${wf.requestLetterDocNo || "-"}) จึงเปลี่ยนผล Checklist ไม่ได้ — ถ้าต้องแก้ ติดต่อเจ้าหน้าที่ให้ยกเลิกหนังสือก่อน`;
}

/** ทุกฉบับที่มีชื่อนิสิตคนนี้ (ใหม่ → เก่า) — ใช้ให้นิสิตดาวน์โหลดย้อนหลัง */
export function batchesForStudent(state: BatchState, studentId: number): LetterBatch[] {
  return Object.values(state.letterBatches || {})
    .filter((b) => b.students.some((s) => s.studentId === studentId))
    .sort((a, b) => (b.issuedAt || "").localeCompare(a.issuedAt || ""));
}

/**
 * สร้างฉบับหนังสือย้อนหลังให้ข้อมูลที่ออกก่อนมีระบบฉบับ (ครั้งเดียว แล้วรายชื่อจะคงที่)
 * จัดกลุ่มตาม batchId เดิม หรือ (เลขที่ + ชื่อบริษัท) ถ้าไม่มี batchId
 */
export function backfillLegacyBatches(
  state: BatchState,
  studentInfo: Map<number, LetterBatchStudent>,
  nowIso: string = new Date().toISOString()
): boolean {
  let modified = false;
  const types: Array<{
    type: LetterType;
    issued: (wf: StudentDocWorkflowRecord) => boolean;
    getId: (wf: StudentDocWorkflowRecord) => string | undefined;
    setId: (wf: StudentDocWorkflowRecord, id: string) => void;
    docNo: (wf: StudentDocWorkflowRecord) => string;
    date: (wf: StudentDocWorkflowRecord) => string;
    sig: (wf: StudentDocWorkflowRecord) => string;
    prefix: string;
  }> = [
    {
      type: "REQUEST",
      issued: (wf) => Boolean(wf.requestLetterIssued),
      getId: (wf) => wf.requestLetterBatchId,
      setId: (wf, id) => { wf.requestLetterBatchId = id; },
      docNo: (wf) => wf.requestLetterDocNo || "",
      date: (wf) => wf.requestLetterDate || "",
      sig: (wf) => wf.requestLetterSignatureSnapshot || "",
      prefix: "LEGACY-REQ",
    },
    {
      type: "DISPATCH",
      issued: (wf) => Boolean(wf.dispatchLetterIssued),
      getId: (wf) => wf.dispatchLetterBatchId,
      setId: (wf, id) => { wf.dispatchLetterBatchId = id; },
      docNo: (wf) => wf.dispatchLetterDocNo || "",
      date: (wf) => wf.dispatchLetterDate || "",
      sig: (wf) => wf.dispatchLetterSignatureSnapshot || "",
      prefix: "LEGACY-DSP",
    },
  ];

  for (const t of types) {
    const groups = new Map<string, StudentDocWorkflowRecord[]>();
    for (const wf of Object.values(state.docWorkflowMap)) {
      if (!wf || !t.issued(wf)) continue;
      const existing = t.getId(wf);
      if (existing && state.letterBatches?.[existing]) continue;
      const key = existing || `${t.prefix}-${t.docNo(wf)}|${(wf.companyName || "").trim()}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(wf);
    }
    for (const [key, wfs] of groups) {
      const first = wfs[0];
      const students = wfs
        .map((wf) => studentInfo.get(Number(wf.studentId)))
        .filter((s): s is LetterBatchStudent => Boolean(s));
      if (students.length === 0) continue;
      saveLetterBatch(state, {
        batchId: key,
        type: t.type,
        companyName: first.companyName || "สถานประกอบการ",
        docNo: t.docNo(first),
        letterDate: t.date(first),
        interviewDate: first.interviewDate || "",
        signatureSnapshot: t.sig(first),
        students,
        issuedAt: t.date(first) ? `${t.date(first)}T00:00:00.000Z` : nowIso,
        legacy: true,
      });
      wfs.forEach((wf) => t.setId(wf, key));
      modified = true;
    }
  }
  return modified;
}
