import fs from "fs";
import path from "path";
import type { AcceptanceOcrResult } from "./acceptanceOcr";
import type { CourseAcceptanceRecord } from "./courseAcceptance";
import type { IssueReport } from "./issueReports";
import type { CompanyChoice, CompanyInfo } from "./multiCompany";

export interface MajorUnlockRule {
  code: string;
  majorName: string;
  prepSchedule: string;
  internSchedule: string;
  targetTerm: string;
  isUnlocked: boolean;
  openDate: string;
  closeDate: string;
  note: string;
  updatedAt: string;
}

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
  majorUnlockRules: MajorUnlockRule[];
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

const DATA_DIR = path.join(process.cwd(), "data");
const STATE_FILE = path.join(DATA_DIR, "super_admin_state.json");

const DEFAULT_STATE: SuperAdminState = {
  academicConfig: {
    currentAcademicYear: "2568",
    currentSemester: "2",
    defaultDocPrefix: "อว 7316/",
    deanSignatory: "ผู้ช่วยศาสตราจารย์ ดร.พรเทพ โรจนวสุ",
    deanPosition: "คณบดีคณะเทคโนโลยีสารสนเทศและการสื่อสาร",
    signatureDataUrl: "",
    updatedAt: new Date().toISOString(),
  },
  majorUnlockRules: [
    {
      code: "SE",
      majorName: "วิศวกรรมซอฟต์แวร์",
      prepSchedule: "ปี 3 เทอม 1",
      internSchedule: "ปี 3 เทอม 2 (ออกฝึกงานเทอมถัดไปทันที)",
      targetTerm: "2/2568",
      isUnlocked: true,
      openDate: "2026-01-01",
      closeDate: "2026-04-30",
      note: "เรียนเตรียมความพร้อมเทอมนี้ และออกฝึกงานในเทอมถัดไปทันที",
      updatedAt: new Date().toISOString(),
    },
    {
      code: "CS",
      majorName: "วิทยาการคอมพิวเตอร์",
      prepSchedule: "ปี 3 เทอม 1-2",
      internSchedule: "ปี 4 เทอม 1 หรือ เทอม 2 (เว้นช่วง 1 ปี)",
      targetTerm: "1/2569",
      isUnlocked: false,
      openDate: "2026-06-01",
      closeDate: "2026-08-31",
      note: "เรียนเตรียมความพร้อมตอนปี 3 รอปลดล็อกยื่นขอฝึกงานตอนขึ้นปี 4",
      updatedAt: new Date().toISOString(),
    },
    {
      code: "CPE",
      majorName: "วิศวกรรมคอมพิวเตอร์",
      prepSchedule: "ปี 3 เทอม 1-2",
      internSchedule: "ปี 4 เทอม 1 หรือ เทอม 2 (เว้นช่วง 1 ปี)",
      targetTerm: "1/2569",
      isUnlocked: false,
      openDate: "2026-06-01",
      closeDate: "2026-08-31",
      note: "เรียนเตรียมความพร้อมตอนปี 3 รอปลดล็อกยื่นขอฝึกงานตอนขึ้นปี 4",
      updatedAt: new Date().toISOString(),
    },
    {
      code: "IT",
      majorName: "เทคโนโลยีสารสนเทศ",
      prepSchedule: "ปี 3 เทอม 2",
      internSchedule: "ปี 4 เทอม 1",
      targetTerm: "1/2569",
      isUnlocked: true,
      openDate: "2026-01-15",
      closeDate: "2026-05-15",
      note: "เปิดให้ยื่น Checklist และขอหนังสือขอความอนุเคราะห์รอบ 1/2569",
      updatedAt: new Date().toISOString(),
    },
    {
      code: "DB",
      majorName: "ธุรกิจดิจิทัล",
      prepSchedule: "ปี 3 เทอม 2",
      internSchedule: "ปี 4 เทอม 1",
      targetTerm: "1/2569",
      isUnlocked: true,
      openDate: "2026-01-15",
      closeDate: "2026-05-15",
      note: "เปิดให้ยื่น Checklist และขอหนังสือขอความอนุเคราะห์รอบ 1/2569",
      updatedAt: new Date().toISOString(),
    },
    {
      code: "CGM",
      majorName: "คอมพิวเตอร์กราฟิกและมัลติมีเดีย",
      prepSchedule: "ปี 3 เทอม 2",
      internSchedule: "ปี 4 เทอม 1",
      targetTerm: "1/2569",
      isUnlocked: false,
      openDate: "2026-06-01",
      closeDate: "2026-08-31",
      note: "อยู่ระหว่างสะสมชั่วโมงเตรียมความพร้อม รอปลดล็อกระบบยื่นบริษัท",
      updatedAt: new Date().toISOString(),
    },
    {
      code: "GIS",
      majorName: "ภูมิสารสนเทศศาสตร์",
      prepSchedule: "ปี 3 เทอม 2",
      internSchedule: "ปี 4 เทอม 1",
      targetTerm: "1/2569",
      isUnlocked: true,
      openDate: "2026-01-15",
      closeDate: "2026-05-15",
      note: "เปิดให้ยื่น Checklist สถานประกอบการตามกำหนดการหลักสูตร",
      updatedAt: new Date().toISOString(),
    },
    {
      code: "DSA",
      majorName: "วิทยาการข้อมูลและการประยุกต์",
      prepSchedule: "ปี 3 เทอม 1-2",
      internSchedule: "ปี 4 เทอม 1",
      targetTerm: "1/2569",
      isUnlocked: false,
      openDate: "2026-06-01",
      closeDate: "2026-08-31",
      note: "เรียนเตรียมความพร้อมปี 3 รอปลดล็อกยื่นสถานประกอบการตอนปี 4",
      updatedAt: new Date().toISOString(),
    },
  ],
  trainingEvents: [
    {
      id: "EVT-2568-01",
      title: "อบรมเตรียมความพร้อมสหกิจศึกษา: เทคนิคการเขียน Resume และการสัมภาษณ์งาน",
      skillType: "SOFT",
      eventDate: "2026-01-18",
      startTime: "09:00",
      endTime: "16:00",
      rawHours: 7,
      creditedHours: 6,
      targetMajor: "ALL",
      location: "ห้องประชุม ICT อาคารคณะเทคโนโลยีสารสนเทศและการสื่อสาร",
      academicYear: "2568",
      createdBy: "พี่จอม (เจ้าหน้าที่คณะ / Super Admin)",
      createdAt: "2026-01-10T09:00:00.000Z",
      checkIns: [],
    },
    {
      id: "EVT-2568-02",
      title: "ICT Project Day & Hackathon เตรียมความพร้อมสายพัฒนาซอฟต์แวร์",
      skillType: "HARD",
      eventDate: "2026-01-25",
      startTime: "08:30",
      endTime: "16:30",
      rawHours: 8,
      creditedHours: 6,
      targetMajor: "ALL",
      location: "ลานกิจกรรมชั้น 1 คณะ ICT มหาวิทยาลัยพะเยา",
      academicYear: "2568",
      createdBy: "พี่จอม (เจ้าหน้าที่คณะ / Super Admin)",
      createdAt: "2026-01-12T10:30:00.000Z",
      checkIns: [],
    },
  ],
  companyMasterData: [
    {
      id: "COMP-M01",
      nameTh: "บริษัท เมกัส ซอฟต์แวร์ จำกัด",
      nameEn: "Magus Software Co., Ltd.",
      province: "เชียงใหม่",
      address: "199/8 ถนนห้วยแก้ว ต.สุเทพ อ.เมือง จ.เชียงใหม่ 50200",
      hrContactName: "คุณสิริพร ฝ่ายทรัพยากรบุคคล",
      hrPhone: "053-218-555",
      hrEmail: "hr@magussoftware.com",
      recommendedPositions: "Full-stack Developer, Frontend Developer, QA Tester",
      status: "PARTNER",
      createdAt: "2025-11-01T08:00:00.000Z",
      verifiedAt: "2025-11-01T08:00:00.000Z",
    },
    {
      id: "COMP-M02",
      nameTh: "บริษัท บานาน่า โค้ดดิ้ง จำกัด",
      nameEn: "Banana Coding Co., Ltd.",
      province: "เชียงใหม่",
      address: "34/5 ถ.นิมมานเหมินท์ ต.สุเทพ อ.เมือง จ.เชียงใหม่ 50200",
      hrContactName: "คุณณัฐพล ฝ่ายบุคคล (HR)",
      hrPhone: "053-221-988",
      hrEmail: "career@bananacoding.com",
      recommendedPositions: "Software Engineer, Ruby on Rails / React Developer, Mobile Dev",
      status: "PARTNER",
      createdAt: "2025-11-05T08:00:00.000Z",
      verifiedAt: "2025-11-05T08:00:00.000Z",
    },
    {
      id: "COMP-M03",
      nameTh: "บริษัท กสิกร บิซิเนส-เทคโนโลยี กรุ๊ป (KBTG)",
      nameEn: "KASIKORN Business-Technology Group",
      province: "นนทบุรี",
      address: "อาคาร KBTG เมืองทองธานี อ.ปากเกร็ด จ.นนทบุรี 11120",
      hrContactName: "ทีม People & Internship Recruitment",
      hrPhone: "02-008-8888",
      hrEmail: "recruitment@kbtg.tech",
      recommendedPositions: "Software Engineer, Data Scientist, Cybersecurity, UX/UI",
      status: "PARTNER",
      createdAt: "2025-11-10T08:00:00.000Z",
      verifiedAt: "2025-11-10T08:00:00.000Z",
    },
    {
      id: "COMP-M04",
      nameTh: "บริษัท อาร์ตติซาน ดิจิทัล เอเชีย จำกัด",
      nameEn: "Artisan Digital Asia Co., Ltd.",
      province: "เชียงใหม่",
      address: "ต.ช้างเผือก อ.เมืองเชียงใหม่ จ.เชียงใหม่ 50300",
      hrContactName: "ฝ่ายทรัพยากรบุคคล (HR Department)",
      hrPhone: "052-001-234",
      hrEmail: "people@artisandigital.xyz",
      recommendedPositions: "Frontend / Backend Developer, Business Analyst, Digital Marketing",
      status: "VERIFIED",
      createdAt: "2025-11-15T08:00:00.000Z",
      verifiedAt: "2025-11-15T08:00:00.000Z",
    },
    {
      id: "COMP-M05",
      nameTh: "สำนักงานพัฒนาเทคโนโลยีอวกาศและภูมิสารสนเทศ (GISTDA)",
      nameEn: "Geo-Informatics and Space Technology Development Agency",
      province: "กรุงเทพมหานคร",
      address: "120 อาคารรวมหน่วยราชการ ศูนย์ราชการเฉลิมพระเกียรติฯ ถ.แจ้งวัฒนะ กรุงเทพฯ 10210",
      hrContactName: "ฝ่ายบริหารทรัพยากรบุคคลและฝึกงาน",
      hrPhone: "02-141-4444",
      hrEmail: "hr@gistda.or.th",
      recommendedPositions: "GIS Analyst, Remote Sensing, Spatial Data Engineer",
      status: "PARTNER",
      createdAt: "2025-11-18T08:00:00.000Z",
      verifiedAt: "2025-11-18T08:00:00.000Z",
    },
  ],
  docWorkflowMap: {},
  archivedApplications: [
    {
      id: "ARCH-001",
      studentId: 0,
      studentCode: "67023115",
      studentName: "นายธีรภัทร วงศ์สวัสดิ์",
      major: "วิศวกรรมซอฟต์แวร์",
      companyName: "บริษัท เทคสตาร์ทอัพ ทดลอง จำกัด",
      position: "Web Developer Intern",
      reason: "COMPANY_REJECTED",
      note: "สถานประกอบการแจ้งเต็มอัตราในรอบเทอมนี้ (ปลดล็อกให้ยื่นบริษัทใหม่แล้ว)",
      archivedAt: "2026-01-08T14:20:00.000Z",
    },
  ],
};

export function loadSuperAdminState(): SuperAdminState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STATE_FILE)) {
      fs.writeFileSync(STATE_FILE, JSON.stringify(DEFAULT_STATE, null, 2), "utf8");
      return JSON.parse(JSON.stringify(DEFAULT_STATE));
    }
    const raw = fs.readFileSync(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      academicConfig: { ...DEFAULT_STATE.academicConfig, ...(parsed.academicConfig || {}) },
      majorUnlockRules: Array.isArray(parsed.majorUnlockRules) && parsed.majorUnlockRules.length > 0
        ? parsed.majorUnlockRules
        : DEFAULT_STATE.majorUnlockRules,
      trainingEvents: Array.isArray(parsed.trainingEvents)
        ? parsed.trainingEvents
        : DEFAULT_STATE.trainingEvents,
      companyMasterData: Array.isArray(parsed.companyMasterData) && parsed.companyMasterData.length > 0
        ? parsed.companyMasterData
        : DEFAULT_STATE.companyMasterData,
      dismissedCompanyNames: Array.isArray(parsed.dismissedCompanyNames)
        ? parsed.dismissedCompanyNames
        : [],
      docWorkflowMap: parsed.docWorkflowMap || {},
      archivedApplications: Array.isArray(parsed.archivedApplications)
        ? parsed.archivedApplications
        : DEFAULT_STATE.archivedApplications,
      studentRoundsMap: parsed.studentRoundsMap || {},
      companyInfoEditUnlocks: parsed.companyInfoEditUnlocks || {},
      companyInfoById: parsed.companyInfoById || {},
      companyChoiceByStudent: parsed.companyChoiceByStudent || {},
      // ต้องโหลดกลับด้วย ไม่งั้นการบันทึก state ครั้งถัดไป (ส่วนอื่น) จะลบทิ้งทั้งหมด
      letterBatches: parsed.letterBatches || {},
      issueReports: Array.isArray(parsed.issueReports) ? parsed.issueReports : [],
      profileEditUnlocks: parsed.profileEditUnlocks || {},
      profileEditHistory: parsed.profileEditHistory || {},
      companyMergeLogs: Array.isArray(parsed.companyMergeLogs) ? parsed.companyMergeLogs : [],
    };
  } catch (err) {
    console.error("Failed to load super_admin_state.json, using default:", err);
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }
}

/** loadedState = state ที่โหลดไว้แล้ว (หน้ารายชื่อนิสิตส่งมา กันอ่าน/parse ไฟล์ JSON ซ้ำทีละคน) */
export function getStudentRoundState(
  studentId: number,
  defaultTerm: string = "2/2568",
  loadedState?: SuperAdminState
): StudentRoundState {
  const state = loadedState || loadSuperAdminState();
  const map = state.studentRoundsMap || {};
  const key = String(studentId);
  if (!map[key]) {
    return {
      studentId,
      currentRound: 1,
      currentTerm: defaultTerm,
      isRound1Completed: false,
      historyRounds: [],
    };
  }
  return map[key];
}

export function saveStudentRoundState(studentId: number, roundState: StudentRoundState): void {
  const state = loadSuperAdminState();
  if (!state.studentRoundsMap) state.studentRoundsMap = {};
  state.studentRoundsMap[String(studentId)] = roundState;
  saveSuperAdminState(state);
}

export function saveSuperAdminState(state: SuperAdminState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to save super_admin_state.json:", err);
  }
}

export function saveSuperAdminStateOrThrow(state: SuperAdminState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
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
