import prisma from "../db";
import type { AcceptanceOcrResult } from "./acceptanceOcr";
import type { CourseAcceptanceRecord } from "./courseAcceptance";
import type { IssueReport } from "./issueReports";
import type { CompanyChoice, CompanyInfo } from "./multiCompany";
import { diffSection, ONE_KEY, readSection, SECTION_NAMES, STATE_SECTIONS } from "./stateRecords";
import type { RecordChange, RecordSnapshot, Section, SectionSnapshot } from "./stateRecords";

export interface EventSessionItem {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  hours: number;
}

export interface EventCheckInItem {
  studentCode: string;
  nameTh: string;
  major: string;
  checkedInAt: string;
  trainingRecordId?: number;
  sessionId?: string;
  sessionTitle?: string;
  creditedHours?: number;
}

export interface InternalTrainingEvent {
  id: string;
  title: string;
  skillType: "SOFT" | "HARD" | "FACULTY_HARD";
  eventDate: string;
  startTime: string;
  endTime: string;
  rawHours: number;
  creditedHours: number; // ผลรวมชั่วโมงที่ได้รับ
  targetMajor: string;
  targetYear?: string;
  location: string;
  academicYear: string;
  createdBy: string;
  createdAt: string;
  sessions?: EventSessionItem[];
  checkIns: EventCheckInItem[];
}

export interface MasterCompanyRecord {
  id: string;
  nameTh: string;
  nameEn: string;
  province: string;
  address: string;
  hrContactName: string;
  hrPhone: string;
  hrEmail: string;
  recommendedPositions: string;
  status: "VERIFIED" | "PARTNER" | "PENDING_REVIEW" | "BLACKLIST";
  submittedByStudentCode?: string;
  submittedByStudentName?: string;
  createdAt: string;
  verifiedAt?: string;
  /** ผู้ยืนยันชื่อบริษัท (CR-042: อาจารย์ที่ปรึกษายืนยันบริษัทที่นิสิตในที่ปรึกษาเพิ่มใหม่ได้) */
  verifiedByRole?: "ADVISOR" | "STAFF";
  verifiedByName?: string;
}

/**
 * ประวัติการยุบรวมชื่อบริษัท (CR-042) — เก็บไว้เพื่อกด "ย้อนกลับ" ได้ถ้ายุบผิด
 * ย้อนกลับได้จนกว่าจะออกหนังสือขอความอนุเคราะห์ (ตรรกะอยู่ที่ src/utils/companyReview.ts)
 */
export interface CompanyMergeLog {
  id: string;
  mergedAt: string;
  byRole: "ADVISOR" | "STAFF";
  byStaffId: number | null;
  byName: string;
  /** ชื่อเดิมที่นิสิตพิมพ์ */
  fromName: string;
  targetId: string;
  /** ชื่อบริษัทปลายทางในฐานข้อมูลกลาง ณ ตอนยุบรวม */
  targetName: string;
  /** แถวที่ถูกเปลี่ยนชื่อ — ย้อนกลับเฉพาะแถวเหล่านี้ */
  companyIds: number[];
  placementIds: number[];
  studentIds: number[];
  /** รายการ "รอตรวจ" ที่ถูกลบออกจากฐานข้อมูลกลางตอนยุบรวม (null = ไม่ได้ลบ เพราะยังมีนิสิตคนอื่นใช้ชื่อเดิม) */
  removedPending: MasterCompanyRecord | null;
  undoneAt?: string;
  undoneByName?: string;
}

export interface StudentDocWorkflowRecord {
  studentId: number;
  studentCode: string;
  companyName: string;
  /** แจ้งเจ้าหน้าที่แล้วว่า "ชั่วโมงครบ ออกหนังสือส่งตัวได้" (SCRUM-168 · แจ้งครั้งเดียว) */
  hoursReadyNotifiedAt?: string;
  /** เลิกใช้แล้ว (SCRUM-195) — วันสัมภาษณ์จริงอยู่ที่ CompanySubmission.interviewAt · ค่าเดิมในไฟล์เป็นค่าสมมติ */
  interviewDate?: string;
  requestLetterIssued: boolean;
  requestLetterDocNo?: string;
  requestLetterDate?: string;
  requestLetterBatchId?: string;
  /** วันที่นิสิตคนนี้ได้ชื่อลงหนังสือ (YYYY-MM-DD) — เพิ่มชื่อลงฉบับเดิมทีหลังจะต่างจากวันที่ในหนังสือ · ใช้นับ 2 สัปดาห์ (SCRUM-138) */
  requestLetterAddedAt?: string;
  /** บริษัทเงียบเกิน 2 สัปดาห์ แล้วนิสิตเลือก "รอต่อ" (ISO) */
  silentWaitAt?: string;
  requestLetterSignatureSnapshot?: string;
  companyResponseStatus: "NOT_SENT" | "WAITING_RESPONSE" | "WAITING_ADVISOR_APPROVAL" | "ADVISOR_APPROVED" | "ACCEPTED" | "REJECTED";
  companyResponseFileName?: string;
  companyResponseFileUrl?: string;
  companyResponseUploadedAt?: string;
  companyResponseNote?: string;
  /** นิสิตอัปโหลดไฟล์ใบตอบรับเองแล้ว (รออาจารย์ที่ปรึกษาตรวจ หรือพี่จอมยืนยัน) */
  companyResponseSubmittedByStudent?: boolean;
  /** ผลตรวจ OCR (PaddleOCR) ของไฟล์ใบตอบรับล่าสุด — เป็นข้อเสนอแนะ */
  companyResponseOcr?: AcceptanceOcrResult;
  /** การตรวจและอนุมัติแบบตอบรับโดยอาจารย์ที่ปรึกษา (Advisor Review) ก่อนส่งให้ Super Admin
   *  RETURNED = ส่งกลับให้นิสิตแก้ (BR-41.1) — บริษัทและ Checklist คงเดิม รอนิสิตอัปโหลดใหม่ */
  advisorAcceptanceStatus?: "NONE" | "PENDING" | "APPROVED" | "REJECTED" | "RETURNED";
  /** แบบตอบรับที่ถูกส่งกลับให้แก้ (ไฟล์เดิม + เหตุผล) — อาจารย์/เจ้าหน้าที่ดูย้อนหลังได้ */
  acceptanceReturns?: AcceptanceReturnRecord[];
  advisorAcceptanceNote?: string;
  advisorAcceptanceReviewedAt?: string;
  advisorAcceptanceReviewedBy?: string;
  /** อาจารย์ประจำวิชาบันทึกผลแทนนิสิต (SCRUM-194 · src/utils/courseAcceptance.ts) — ครั้งล่าสุดของหนังสือฉบับนี้ */
  courseAcceptance?: CourseAcceptanceRecord;
  /** ทุกครั้งที่บันทึกของหนังสือฉบับนี้ (ใคร เมื่อไร ไฟล์ไหน) */
  courseAcceptanceLog?: CourseAcceptanceRecord[];
  /** ผู้ยืนยันผลใบตอบรับ และผลยืนยันตรง/ไม่ตรงกับ OCR */
  companyResponseConfirmedAt?: string;
  companyResponseConfirmedBy?: string;
  dispatchLetterIssued: boolean;
  dispatchLetterDocNo?: string;
  dispatchLetterDate?: string;
  dispatchLetterSignatureSnapshot?: string;
  /** ฉบับหนังสือส่งตัว (อ้างถึง letterBatches) */
  dispatchLetterBatchId?: string;
  isLocked: boolean;
  unlockedByAdmin?: boolean;
}

export type LetterType = "REQUEST" | "DISPATCH";

/** รายชื่อนิสิตที่บันทึกไว้ ณ วันที่ออกหนังสือ (ไม่เปลี่ยนตามข้อมูลภายหลัง) */
/** แบบตอบรับ 1 ไฟล์ที่อาจารย์ที่ปรึกษาส่งกลับให้นิสิตแก้ (BR-41.1 · CR-031) */
export interface AcceptanceReturnRecord {
  fileName: string;
  fileUrl: string;
  uploadedAt: string;
  ocr?: AcceptanceOcrResult;
  note: string;
  returnedAt: string;
  returnedBy: string;
  /** หนังสือขอความอนุเคราะห์ฉบับที่ใช้อยู่ตอนส่งกลับ (ใช้กันยกเลิกหนังสือฉบับนั้น) */
  requestLetterBatchId?: string;
}

export interface LetterBatchStudent {
  studentId: number;
  studentCode: string;
  nameTh: string;
  major: string;
  position: string;
  phone: string;
  /** ชั้นปี ณ วันที่ออกหนังสือ (ฉบับเก่าไม่มีค่า) */
  year?: number;
  companyAddress?: string;
  /** จังหวัดของบริษัท ณ วันที่ออก (ใช้แยกสาขาตอนเพิ่มชื่อเข้าฉบับเดิม · ฉบับเก่าไม่มีค่า) */
  province?: string;
  /** ช่วงฝึกตามรอบออกฝึก ณ วันที่ออกหนังสือ (YYYY-MM-DD) — ฉบับเก่าที่ออกก่อนมีช่องนี้จะไม่มีค่า */
  internStartDate?: string;
  internEndDate?: string;
}

/**
 * "ฉบับหนังสือ" 1 ฉบับ = 1 เลขที่ ต่อ 1 บริษัท
 * - REQUEST: หนังสือขอความอนุเคราะห์ แนบรายชื่อนิสิตที่ออกพร้อมกัน
 * - DISPATCH: หนังสือส่งตัว แนบรายชื่อนิสิตที่บริษัทตอบรับ
 * รายชื่อเป็น snapshot: แม้นิสิตบางคนถูกปฏิเสธภายหลัง หนังสือที่ออกไปแล้วยังคงรายชื่อเดิม
 */
export interface LetterBatch {
  batchId: string;
  type: LetterType;
  companyName: string;
  docNo: string;
  letterDate: string;
  interviewDate?: string;
  signatureSnapshot: string;
  /** ผู้รับหนังสือ ("เรียน ... ตำแหน่ง ...") ณ วันที่ออก — ฉบับเก่าไม่มีค่า (พรีวิวใช้ข้อมูลปัจจุบันแทน) */
  recipientName?: string;
  recipientPosition?: string;
  /** อาจารย์รายวิชาผู้ประสานงาน ณ วันที่ออก (1 คนต่อสาขาในฉบับ) */
  instructors?: Array<{ major: string; name: string; phone: string }>;
  /** ผู้ลงนาม ณ วันที่ออก */
  signatoryName?: string;
  signatoryPosition?: string;
  students: LetterBatchStudent[];
  /** รอบส่งหนังสือขอความอนุเคราะห์ (1 | 2) ณ วันที่ออก (SCRUM-140) — ฉบับก่อนมีระบบรอบไม่มีค่า */
  sendRound?: number;
  issuedAt: string;
  issuedBy?: string;
  /** สร้างย้อนหลังจากข้อมูลเดิมที่ออกก่อนมีระบบฉบับหนังสือ */
  legacy?: boolean;
  /** เจ้าหน้าที่ยกเลิกฉบับนี้ (ออกผิด) — เก็บไว้เป็นประวัติ นิสิตในฉบับกลับไปรอออกหนังสือใหม่ (BR-45.1) */
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
  /** เพิ่มรายชื่อเข้าฉบับเดิมภายหลังครั้งล่าสุด (SCRUM-171) — เลขที่เดิม หน้า 2 มีชื่อเพิ่ม + "ปรับปรุงรายชื่อ ณ วันที่ ..." */
  revisedAt?: string;
  revisedBy?: string;
  /** นิสิตที่ถูกตั้งกลับเป็น "รอออกหนังสือ" ตอนยกเลิก (คนที่บริษัทปฏิเสธไปก่อนแล้วไม่อยู่ในรายการนี้) */
  cancelledStudentIds?: number[];
}

export interface ArchivedCompanyAttempt {
  id: string;
  studentId: number;
  studentCode: string;
  studentName: string;
  major: string;
  companyName: string;
  position: string;
  companyAddress?: string;
  province?: string;
  contactPersonName?: string;
  phone?: string;
  email?: string;
  /** CANCELLED = นิสิตเลือกยื่นจริงบริษัทอื่น จึงปิดคำขอนี้ (src/utils/multiCompany.ts) · NO_RESPONSE = บริษัทไม่ตอบเกิน 2 สัปดาห์ (SCRUM-138) */
  reason: "ADVISOR_REJECTED" | "COMPANY_REJECTED" | "CANCELLED" | "NO_RESPONSE";
  /** ชื่ออาจารย์ที่ปรึกษาที่ไม่อนุมัติ (SCRUM-149) — รายการเก่าไม่มีค่า */
  reviewedBy?: string;
  note: string;
  fileName?: string;
  fileUrl?: string;
  ocr?: AcceptanceOcrResult;
  answers?: Array<{ itemId: number; description: string; checked: boolean; detail?: string }>;
  /** หนังสือขอความอนุเคราะห์ฉบับที่ออกให้บริษัทนี้ (นิสิตยังดาวน์โหลดย้อนหลังได้) */
  requestLetterBatchId?: string;
  requestLetterDocNo?: string;
  archivedAt: string;
}

// อาจารย์ที่ปรึกษาอนุญาตให้นิสิตแก้ไขข้อมูลบริษัท/ผู้ติดต่อ หลัง Checklist อนุมัติแล้ว (ใช้ได้ 1 ครั้ง)
export interface CompanyInfoEditUnlock {
  companyId: number;
  studentId: number;
  unlockedBy: string;
  unlockedAt: string;
  /** ที่ปรึกษาแจ้งว่าจังหวัดนี้ผิด ให้นิสิตแก้ (SCRUM-193) — ไม่มี = เปิดให้แก้ทั่วไป */
  wrongProvince?: string;
}

export interface InternshipRoundHistory {
  round: number; // เช่น 1
  term: string; // เช่น "2/2568"
  internshipWindowId?: number | null; // รอบออกฝึก (InternshipWindow) ของรอบนี้
  academicYear?: string;
  semester?: string;
  companyName: string;
  position?: string;
  companyAddress?: string;
  province?: string;
  contactPersonName?: string;
  phone?: string;
  email?: string;
  checklistStatus?: string;
  checklistAnswers?: Array<{ itemId: number; description: string; checked: boolean; detail?: string }>;
  requestLetterDocNo?: string;
  requestLetterDate?: string;
  requestLetterIssued?: boolean;
  companyResponseStatus?: string;
  companyResponseFileUrl?: string;
  companyResponseFileName?: string;
  dispatchLetterDocNo?: string;
  dispatchLetterDate?: string;
  dispatchLetterIssued?: boolean;
  completedAt: string;
  note?: string;
  /** เส้นทางของรอบนี้ — ไม่มีค่า = ฝึกงาน (ประวัติก่อน 2 ธ.ค. 2569) */
  programType?: "INTERNSHIP" | "COOP";
  /** สหกิจ: สถานะ/ขั้นเอกสารตอนจบรอบ เช่น "ผ่านการคัดเลือก · ออกหนังสือส่งตัวแล้ว" */
  coopStatusLabel?: string;
  /** สหกิจ: ใบสมัครที่ระบบตั้งเป็น "จบรอบแล้ว" ตอนเริ่มรอบที่ 2 + สถานะเดิม (ให้ปุ่ม Dev "รีเซ็ตรอบ 1" คืนค่าได้) */
  coopApplicationId?: number;
  coopStatusBefore?: string;
}

export interface StudentRoundState {
  studentId: number;
  currentRound: number; // 1 หรือ 2
  currentTerm: string; // "2/2568", "3/2569 (Summer)", "1/2570"
  isSameCompanyAsRound1?: boolean;
  isRound1Completed: boolean;
  round1CompletedAt?: string;
  historyRounds: InternshipRoundHistory[];
}

export interface SuperAdminState {
  academicConfig: {
    currentAcademicYear: string;
    currentSemester: string;
    defaultDocPrefix: string;
    deanSignatory: string;
    deanPosition: string;
    signatureDataUrl: string;
    /** เบอร์โทรท้ายหนังสือ (บรรทัด "งานวิชาการ ... โทร ...") */
    officePhone?: string;
    /** เลขที่หนังสือถัดไปของปีปัจจุบัน (SCRUM-139 · src/utils/letterNumber.ts) */
    letterNumber?: { next: number; year: string };
    /** อาจารย์รายวิชาฝึกงานของแต่ละสาขา (key = รหัสสาขาใน src/utils/majors.ts เช่น "SE") — ใส่ในหนังสือเป็นผู้ประสานงาน */
    courseInstructors?: Record<string, CourseInstructorContact>;
    updatedAt: string;
  };
  trainingEvents: InternalTrainingEvent[];
  companyMasterData: MasterCompanyRecord[];
  dismissedCompanyNames?: string[];
  docWorkflowMap: Record<string, StudentDocWorkflowRecord>;
  archivedApplications: ArchivedCompanyAttempt[];
  studentRoundsMap?: Record<string, StudentRoundState>;
  /** ฉบับหนังสือราชการที่ออกแล้ว (key = batchId) */
  letterBatches?: Record<string, LetterBatch>;
  companyInfoEditUnlocks?: Record<string, CompanyInfoEditUnlock>; // key = companyId
  /** ข้อมูลบริษัท/ผู้ติดต่อของแต่ละบริษัทที่ยื่น Checklist (key = companyId) — src/utils/multiCompany.ts */
  companyInfoById?: Record<string, CompanyInfo>;
  /** บริษัทที่นิสิตเลือกยื่นจริง (key = studentId) */
  companyChoiceByStudent?: Record<string, CompanyChoice>;
  /** เรื่องที่นิสิตแจ้งปัญหาการใช้งานระบบ (ใหม่สุดอยู่หน้า) — ดู src/utils/issueReports.ts */
  issueReports?: IssueReport[];
  /**
   * นิสิตที่ admin เปิดให้แก้ข้อมูลส่วนตัวที่ล็อกตาม REG (ชื่อ-สกุล / GPAX) ได้ 1 ครั้ง (key = studentId)
   * นิสิตกดบันทึกยืนยันแล้ว → ลบออก (ล็อกกลับ) จนกว่า admin จะเปิดให้ใหม่
   */
  profileEditUnlocks?: Record<string, ProfileEditUnlock>;
  /** ประวัติการแก้ข้อมูลที่ล็อกตาม REG ต่อนิสิต (เก่า → ใหม่) — "แก้ไขแล้ว x ครั้ง" (SCRUM-166 · เริ่มเก็บ 18 ธ.ค. 2569) */
  profileEditHistory?: Record<string, ProfileEditLogEntry[]>;
  /** ประวัติการยุบรวมชื่อบริษัท (ใหม่สุดอยู่หน้า) — CR-042 */
  companyMergeLogs?: CompanyMergeLog[];
}

export interface CourseInstructorContact {
  name: string;
  phone: string;
  /** อีเมลรับแบบตอบรับ — พิมพ์ในแบบตอบรับเปล่าของนิสิตสาขานั้น ("หรือ ส่งเอกสารมาที่ Email : ...") — src/utils/acceptanceForm.ts */
  email?: string;
}

export interface ProfileEditLogEntry {
  editedAt: string;
  unlockedAt?: string;
  unlockedBy?: string;
  changes: string[]; // เช่น "ชื่อ-สกุล (ไทย): นาย ก → นาย ข"
}

export interface ProfileEditUnlock {
  unlockedAt: string;
  unlockedBy: string; // อีเมล/ชื่อผู้เปิด
}

// ===== เก็บในฐานข้อมูล ตาราง AppState (SCRUM-199 · เดิมเป็นไฟล์ data/super_admin_state.json) =====
// - loadSuperAdminState(): ได้สำเนาใหม่ทุกครั้ง แก้แล้วต้อง await saveSuperAdminState(state) จึงจะบันทึก
// - บันทึกเฉพาะรายการและช่องที่เปลี่ยนจากตอนโหลด (src/utils/stateRecords.ts) → คนละคนบันทึกพร้อมกันไม่ทับกัน
// - อ่านจากฐานข้อมูลเฉพาะแถวที่เปลี่ยนหลังครั้งก่อน (rev) ที่เหลือใช้ที่จำไว้ในหน่วยความจำของเซิร์ฟเวอร์

const ACADEMIC_DEFAULTS: SuperAdminState["academicConfig"] = {
  currentAcademicYear: "2568",
  currentSemester: "2",
  defaultDocPrefix: "อว 7316/",
  deanSignatory: "ผู้ช่วยศาสตราจารย์ ดร.พรเทพ โรจนวสุ",
  deanPosition: "คณบดีคณะเทคโนโลยีสารสนเทศและการสื่อสาร",
  signatureDataUrl: "",
  updatedAt: new Date(0).toISOString(),
};

const META_SECTION = "_meta";
const WRITE_CHANGES_SQL = `
  WITH r AS (
    UPDATE "AppState" SET "rev" = "rev" + 1, "updatedAt" = now() WHERE "section" = '_meta' AND "key" = 'rev' RETURNING "rev"
  ), c AS (
    SELECT * FROM jsonb_to_recordset($1::jsonb) AS x("section" text, "key" text, "op" text, "data" jsonb, "patch" jsonb, "removed" jsonb, "sort" float8)
  ), changed AS (
    UPDATE "AppState" t SET
      "data" = CASE
        WHEN c."op" = 'delete' THEN NULL
        WHEN jsonb_typeof(c."patch") = 'object' AND jsonb_typeof(t."data") = 'object'
          THEN (t."data" - ARRAY(SELECT jsonb_array_elements_text(c."removed"))) || c."patch"
        ELSE c."data" END,
      "sort" = c."sort", "rev" = r."rev", "updatedAt" = now()
    FROM c, r WHERE t."section" = c."section" AND t."key" = c."key" AND c."op" <> 'insert'
    RETURNING 1
  ), added AS (
    INSERT INTO "AppState" ("section", "key", "data", "sort", "rev", "updatedAt")
    SELECT c."section", c."key", c."data", c."sort", r."rev", now() FROM c, r
    WHERE c."op" = 'insert'
      OR (c."op" = 'update' AND NOT EXISTS (SELECT 1 FROM "AppState" t WHERE t."section" = c."section" AND t."key" = c."key"))
    ON CONFLICT ("section", "key") DO UPDATE
      SET "data" = EXCLUDED."data", "sort" = EXCLUDED."sort", "rev" = EXCLUDED."rev", "updatedAt" = now()
    RETURNING 1
  )
  SELECT "rev" FROM r`;

interface StateRow { section: string; key: string; data: unknown; sort: number; rev: number }
type CachedRecord = RecordSnapshot & { rev: number };

const cache: { rev: number; sections: Map<string, Map<string, CachedRecord>> } = { rev: -1, sections: new Map() };
/** ค่าตอนโหลดของ state แต่ละชุด ใช้เทียบตอนบันทึก */
const baselines = new WeakMap<SuperAdminState, Map<Section, SectionSnapshot>>();

async function refreshCache(): Promise<void> {
  const rows = await prisma.$queryRaw<StateRow[]>`SELECT "section", "key", "data", "sort", "rev" FROM "AppState" WHERE "rev" > ${cache.rev}`;
  const copied = new Set<string>();
  for (const row of rows) {
    if (row.section !== META_SECTION) {
      // คัดลอกหมวดก่อนแก้ เพราะ state ที่โหลดไปก่อนหน้ายังอ้างถึงชุดเดิมอยู่
      if (!copied.has(row.section)) { cache.sections.set(row.section, new Map(cache.sections.get(row.section))); copied.add(row.section); }
      const records = cache.sections.get(row.section)!;
      const known = records.get(row.key);
      if (!known || known.rev < row.rev) records.set(row.key, { json: row.data === null ? "" : JSON.stringify(row.data), sort: row.sort, rev: row.rev });
    }
    if (row.rev > cache.rev) cache.rev = row.rev;
  }
}

function snapshotOf(section: Section): SectionSnapshot {
  const live = new Map<string, RecordSnapshot>();
  for (const [key, r] of cache.sections.get(section) ?? []) if (r.json) live.set(key, r); // json ว่าง = ถูกลบแล้ว
  if (section === "academicConfig") {
    const saved = live.get(ONE_KEY);
    live.set(ONE_KEY, { json: JSON.stringify({ ...ACADEMIC_DEFAULTS, ...(saved ? JSON.parse(saved.json) : {}) }), sort: saved?.sort ?? 0 });
  }
  return live;
}

export async function loadSuperAdminState(): Promise<SuperAdminState> {
  await refreshCache();
  const state = {} as SuperAdminState;
  const baseline = new Map<Section, SectionSnapshot>();
  for (const section of SECTION_NAMES) {
    const snapshot = snapshotOf(section);
    baseline.set(section, snapshot);
    // แปลงจาก JSON เมื่อถูกใช้จริงเท่านั้น (หมวดที่ไม่ได้แตะไม่ต้องแปลงและไม่ต้องเทียบตอนบันทึก)
    const settle = (value: unknown) => Object.defineProperty(state, section, { value, writable: true, enumerable: true, configurable: true });
    Object.defineProperty(state, section, {
      enumerable: true,
      configurable: true,
      get() { const value = readSection(STATE_SECTIONS[section], snapshot); settle(value); return value; },
      set(value) { settle(value); },
    });
  }
  baselines.set(state, baseline);
  return state;
}

/** บันทึกสิ่งที่เปลี่ยนจากตอนโหลด · ไม่สำเร็จ = throw (หน้าจอต้องแจ้งว่าบันทึกไม่ได้ ห้ามกลืน error) */
export async function saveSuperAdminState(state: SuperAdminState): Promise<void> {
  const baseline = baselines.get(state);
  if (!baseline) throw new Error("saveSuperAdminState: ต้องเป็น state ที่ได้จาก loadSuperAdminState()");
  const changes: RecordChange[] = [];
  const settled: Array<[Section, SectionSnapshot]> = [];
  for (const section of SECTION_NAMES) {
    if (Object.getOwnPropertyDescriptor(state, section)?.get) continue; // ไม่ได้ถูกใช้ = ไม่เปลี่ยน
    const diff = diffSection(section, STATE_SECTIONS[section], baseline.get(section)!, state[section]);
    changes.push(...diff.changes);
    settled.push([section, diff.next]);
  }
  if (changes.length > 0) await writeChanges(changes);
  for (const [section, next] of settled) baseline.set(section, next); // บันทึกซ้ำด้วย state เดิมได้
}

/** เขียนทุกรายการในคำสั่งเดียว (สำเร็จหรือไม่สำเร็จพร้อมกัน) · แถว _meta ล็อกให้เลข rev เรียงตามลำดับที่บันทึกจริง */
async function writeChanges(changes: RecordChange[]): Promise<void> {
  const done = await prisma.$queryRawUnsafe<Array<{ rev: number }>>(WRITE_CHANGES_SQL, JSON.stringify(changes));
  if (done.length !== 1) throw new Error("AppState: ไม่พบตัวนับ rev (แถว _meta) — บันทึกไม่สำเร็จ");
}

export function getStudentRoundState(studentId: number, defaultTerm: string, state: SuperAdminState): StudentRoundState {
  return state.studentRoundsMap?.[String(studentId)] ?? {
    studentId,
    currentRound: 1,
    currentTerm: defaultTerm,
    isRound1Completed: false,
    historyRounds: [],
  };
}

export async function saveStudentRoundState(studentId: number, roundState: StudentRoundState): Promise<void> {
  const state = await loadSuperAdminState();
  state.studentRoundsMap = { ...state.studentRoundsMap, [String(studentId)]: roundState };
  await saveSuperAdminState(state);
}

export function calculateEventHours(startTime: string, endTime: string): {
  rawHours: number;
  creditedHours: number;
} {
  const [sh, sm] = (startTime || "09:00").split(":").map((n) => parseInt(n, 10) || 0);
  const [eh, em] = (endTime || "16:00").split(":").map((n) => parseInt(n, 10) || 0);
  const startMinutes = sh * 60 + sm;
  const endMinutes = eh * 60 + em;
  const diffHours = Math.max(1, Math.round(((endMinutes - startMinutes) / 60) * 10) / 10);
  const rawHours = Math.max(1, Math.round(diffHours));
  const creditedHours = Math.min(6, rawHours); // สูงสุดไม่เกิน 6 ชั่วโมง/วัน ตามข้อกำหนดพี่จอม
  return { rawHours, creditedHours };
}
