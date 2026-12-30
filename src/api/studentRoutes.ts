import express, { Request, Response } from "express";
import multer from "multer";
import path from "path";
import { Prisma } from "@prisma/client";
import { findMasterCompanyBranch, normProvince } from "../utils/companyBranch";
import { settlePendingAfterProvinceChange } from "../utils/companyReview";
import { allUsedCompanyBranches } from "../utils/companyMergeDb";
import type { SuperAdminState } from "../utils/superAdminStore";
import { courseAcceptanceText, pendingCourseAcceptance } from "../utils/courseAcceptance";
import { interviewContextFor, interviewViewOf, parseInterviewChange, withInterview } from "../utils/interviewStatus";
import { todayYmdBangkok } from "../utils/internshipWindowRules";
import { studentTrainingDeadline } from "../utils/trainingDeadlineDb";
import { appendProfileEdit, profileEditChanges, profileEditSummary } from "../utils/profileEditHistory";
import prisma from "../db";
import { refocusAfterInternshipCompanyRemoved } from "../utils/multiCompanyDb";
import { loadTermRounds } from "./letterRoundRoutes";
import { studentRoundText } from "../utils/letterRounds";
import { ADVISOR_LINKS, advisorNames } from "../utils/studentAdvisors";
import { clearStudentAdvisors, reviewerNames, withReviewerName } from "../utils/studentAdvisorsDb";
import { acceptanceLockOf } from "../utils/acceptanceDeadline";
import { NO_RESPONSE_NOTE, silentBlockReason, silentCompanyOf } from "../utils/silentCompany";
import requireLogin from "../auth/requireLogin";
import { uploadToCloudinary } from "../utils/cloudinary";
import {
  CURRICULUM_GRADES,
  MAX_FAILED_COURSES,
  REG_UP23_PATH,
  REG_UP23_URL,
  courseYearOptions,
  curriculumNeedsLockConfirm,
  failedCoursesNoticeText,
  isCurriculumCheckLocked,
  storedFailedCourses,
  up23BlockedMessage,
  up23EditLockedMessage,
  up23FailedNeedsNotice,
  up23ReviewAfterSave,
  isUp23Blocked,
  validateCurriculumCheck,
} from "../utils/curriculumCheck";
import { curriculumCheckView, curriculumGate, findCurrentCurriculumCheck, up23ChecklistGate } from "../utils/curriculumCheckDb";
import { currentAcademicTerm } from "../utils/studentPhase";
import { findMajor, ICT_DEGREES } from "../utils/majors";
import {
  excludeUsedWindows,
  getInternshipLock,
  getStudentWindowEligibility,
  usedWindowKeys,
  pickRound1ResetWindow,
  resolveSubmissionWindow,
  termSortKey,
  windowDisplayLabel,
} from "../utils/internshipWindows";
import { checklistClosedMessage, CONTACT_STAFF_TEXT, staffFillWindows, windowStatusLabel } from "../utils/staffFill";
import { actingUserId, onBehalfOf, onBehalfSuffix, recordStaffFill } from "../utils/staffFillDb";
import {
  batchesForStudent,
  getLetterBatch,
  latestCancelledRequestBatch,
  letterHeaderSnapshot,
  toBatchStudent,
} from "../utils/letterBatches";
import { analyzeAcceptanceForm } from "../utils/acceptanceOcr";
import { getStudentStepDeadlines } from "../utils/studentStepDeadlines";
import { acceptanceFormOptionsForMajor, getAcceptanceFormPdf } from "../utils/acceptanceForm";
import {
  loadSuperAdminState,
  saveSuperAdminState,
  getStudentRoundState,
  saveStudentRoundState,
  StudentRoundState,
} from "../utils/superAdminStore";
import { resolveGoogleMapsLink } from "../utils/googleMapsLink";
import {
  IssueReport,
  ISSUE_CATEGORIES,
  ISSUE_PAGES,
  ISSUE_FILE_EXTS,
  ISSUE_FILE_MAX_BYTES,
  ISSUE_MAX_FILES,
  nextIssueId,
  validateIssueInput,
} from "../utils/issueReports";
import { studentCoopRouter } from "./coopRoutes";
import { COOP_FINAL_STATUSES, coopRoundHistoryFields, isCoopRoundFinished } from "../utils/coopPostings";
import { getChecklistFormIdForMajor } from "../utils/checklistFormsDb";
import { cleanOrganizer, isStudentUploadSource, normalizeHttpLink, parseActivityDate, studentCanEditTraining, trainingEvidenceError } from "../utils/trainingEvidence";
import { notifyAdvisorsOfStudents, notifyCourseAdminsForStudents, notifyStaffUsers } from "../utils/notifications";
import { priorityFromUrgency, studentEventPayload } from "../utils/notificationRules";
import { CV_COMMENT_ROLE_LABEL, CV_STATE_LABEL, CvCommentRole, cvState, hasCv, isCommentForOlderFile, unseenCommentCount } from "../utils/cvReview";
import { isFacultyTrainingSource } from "../utils/baseTrainingHours";
import { isTrainingComplete as isTrainingHoursComplete, sumTrainingHours, trainingShortfallText } from "../utils/trainingHours";
import { PROFILE_KEY_FIELD_LABEL, isBlankProfileValue, isProfileKeyEditable, isValidStudentCode, isValidStudentPhone, missingProfileKeyFields, parseStudentYear } from "../utils/profileLock";
import { NOT_INTERNING_SUBMIT_BLOCK_MESSAGE } from "../utils/notInterning";
import {
  CHECKLIST_PROGRAM_LABEL,
  CompanyInfo,
  activeChecklistCompanies,
  activeInternshipCompanies,
  chosenCompanyId,
  companyInfoFor,
  focusInternshipCompany,
  NO_COMPANY_YET,
  isCoopChecklist,
  needsCompanyChoice,
  normalizeProgramType,
  pausedInternshipCompanyIds,
  placementIsFor,
  withCompanyInfo,
} from "../utils/multiCompany";
import { coopLockedInfo, coopPostingContact, coopPostingKey, coopPostingStatus, matchCoopPosition } from "../utils/coopPostings";
import { coopLockKey, coopLockMessage, findCoopPostingForCompany } from "../utils/coopCompanyLock";

const router = express.Router();

// ต้อง login ทุก route ภายใต้ /api/student
router.use(requireLogin);

// ประกาศรับนิสิตสหกิจศึกษา (อ่านอย่างเดียว)
router.use(studentCoopRouter);

// แปลงลิงก์ Google Maps / พิกัดที่คัดลอกมา → lat,lng สำหรับปักหมุดสถานประกอบการ
// (ลิงก์ย่อ maps.app.goo.gl ต้องให้ server ตาม redirect เพราะ browser อ่าน redirect ข้ามโดเมนไม่ได้)
router.post("/map-link", async (req: Request, res: Response) => {
  const link = String(req.body?.link || "").trim().slice(0, 2000);
  if (!link) {
    return res.status(400).json({ success: false, message: "กรุณาวางลิงก์ Google Maps หรือพิกัด" });
  }
  try {
    const coords = await resolveGoogleMapsLink(link);
    if (!coords) {
      return res.status(400).json({
        success: false,
        message: "ไม่พบพิกัดในลิงก์นี้ — ใน Google Maps ให้คลิกขวาที่ตำแหน่งบริษัท แล้วกดตัวเลขพิกัดเพื่อคัดลอกมาวางแทน",
      });
    }
    res.json({ success: true, ...coords });
  } catch (err) {
    console.error("POST /api/student/map-link error:", err);
    res.status(502).json({ success: false, message: "เปิดลิงก์ Google Maps ไม่สำเร็จ กรุณาลองใหม่ หรือวางพิกัดแทน" });
  }
});

// ==========================================
// 1. ตั้งค่าการอัปโหลดไฟล์ด้วย Multer (Memory Storage)
// ==========================================
const storage = multer.memoryStorage();

const fileFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const allowedExts = [".pdf", ".jpg", ".jpeg", ".png", ".webp"];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error("รองรับเฉพาะไฟล์ PDF หรือรูปภาพ (JPG, PNG, WebP) เท่านั้น"));
  }
};

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter,
});

// ==========================================
// แจ้งปัญหาการใช้งานระบบ (เมนู "อื่นๆ" → แจ้งปัญหา) — เก็บในตาราง AppState
// ==========================================
const issueUpload = multer({
  storage,
  limits: { fileSize: ISSUE_FILE_MAX_BYTES, files: ISSUE_MAX_FILES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ISSUE_FILE_EXTS.includes(ext)) cb(null, true);
    else cb(new Error("แนบได้เฉพาะไฟล์ PNG, JPG หรือ PDF"));
  },
}).array("attachments", ISSUE_MAX_FILES);

// เรื่องที่นิสิตคนนี้เคยแจ้ง (ไม่ส่งข้อมูลภายในอื่นของเจ้าหน้าที่ นอกจากสถานะและหมายเหตุตอบกลับ)
router.get("/issue-reports", async (req: Request, res: Response) => {
  try {
    // ตัวเลือกในฟอร์มส่งจาก server ที่เดียว (หน้าเว็บไม่ต้องเก็บรายการซ้ำ)
    const options = { categories: ISSUE_CATEGORIES, pages: ISSUE_PAGES };
    const student = await prisma.student.findUnique({ where: { userId: req.session.user!.id }, select: { id: true } });
    if (!student) return res.json({ success: true, reports: [], options });
    const reports = ((await loadSuperAdminState()).issueReports || [])
      .filter((r) => r.studentId === student.id)
      .map(({ studentId, email, ...rest }) => rest);
    res.json({ success: true, reports, options });
  } catch (err) {
    console.error("GET /api/student/issue-reports error:", err);
    res.status(500).json({ success: false, message: "โหลดเรื่องที่เคยแจ้งไม่สำเร็จ" });
  }
});

router.post("/issue-reports", (req: Request, res: Response) => {
  issueUpload(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      const message = uploadErr.code === "LIMIT_FILE_SIZE"
        ? "ไฟล์แนบต้องมีขนาดไม่เกิน 5MB ต่อไฟล์"
        : uploadErr.code === "LIMIT_FILE_COUNT" || uploadErr.code === "LIMIT_UNEXPECTED_FILE"
          ? `แนบไฟล์ได้สูงสุด ${ISSUE_MAX_FILES} ไฟล์`
          : uploadErr.message || "อัปโหลดไฟล์แนบไม่สำเร็จ";
      return res.status(400).json({ success: false, message });
    }
    try {
      const { value, error } = validateIssueInput(req.body || {});
      if (!value) return res.status(400).json({ success: false, message: error });

      const user = await prisma.user.findUnique({
        where: { id: req.session.user!.id },
        select: { email: true, student: { select: { id: true, studentCode: true, nameTh: true } } },
      });
      if (!user?.student) {
        return res.status(400).json({ success: false, message: "กรุณากรอกข้อมูลส่วนตัวนิสิตก่อนแจ้งปัญหา" });
      }

      const files = (req.files as Express.Multer.File[]) || [];
      const attachments: IssueReport["attachments"] = [];
      for (const f of files) {
        // multer อ่านชื่อไฟล์เป็น latin1 → ชื่อภาษาไทยเพี้ยน แปลงกลับเป็น UTF-8 (วิธีเดียวกับอัปโหลดใบตอบรับ)
        const utf8Name = Buffer.from(f.originalname, "latin1").toString("utf8");
        const name = (utf8Name.includes("�") ? f.originalname : utf8Name).slice(0, 200);
        attachments.push({ name, url: await uploadToCloudinary(f.buffer, name, "issue-reports") });
      }

      // อัปโหลดเสร็จแล้วค่อยโหลด state ล่าสุด → ลดโอกาสทับการบันทึกของคนอื่นระหว่างรออัปโหลด
      const state = await loadSuperAdminState();
      const list = state.issueReports || [];
      const now = new Date().toISOString();
      const report: IssueReport = {
        id: nextIssueId(list),
        studentId: user.student.id,
        studentCode: user.student.studentCode,
        studentName: user.student.nameTh,
        email: user.email,
        ...value,
        attachments,
        status: "OPEN",
        createdAt: now,
        updatedAt: now,
      };
      state.issueReports = [report, ...list];
      await saveSuperAdminState(state);

      await notifyStaffUsers({
        type: "ISSUE_REPORT_NEW",
        category: "issue",
        priority: priorityFromUrgency(report.urgency),
        title: `เรื่องแจ้งปัญหาใหม่ ${report.id}: ${report.title}`,
        message: `${report.studentName} (${report.studentCode}) · หน้า ${report.page}`,
        link: "/admin-dashboard?ws=issues",
        entityType: "IssueReport",
        entityId: report.id,
      }, report.studentId);

      const { studentId, email, ...publicReport } = report;
      res.json({ success: true, message: `ส่งเรื่อง ${report.id} เรียบร้อยแล้ว`, report: publicReport });
    } catch (err) {
      console.error("POST /api/student/issue-reports error:", err);
      res.status(500).json({ success: false, message: "ส่งเรื่องไม่สำเร็จ กรุณาลองใหม่" });
    }
  });
});

// Helper: ดึงหรือสร้าง student id ของ user ปัจจุบัน
async function getStudentByUserId(userId: number) {
  return await prisma.student.findUnique({
    where: { userId },
    include: {
      advisors: ADVISOR_LINKS,
      cv: true,
      trainingRecords: true,
      companies: {
        include: {
          answers: true,
          submission: true,
        },
      },
      placement: true,
      internshipWindow: { select: { term: true, internStartDate: true, internEndDate: true } }, // ช่วงฝึกงานบน Dashboard + การ์ด Checklist
    },
  });
}

type StudentWithRelations = NonNullable<Awaited<ReturnType<typeof getStudentByUserId>>>;

async function getRoundStateFor(student: StudentWithRelations, state?: SuperAdminState) {
  const defaultTerm = `${student.semester || "2"}/${student.academicYear || "2568"}`;
  return getStudentRoundState(student.id, defaultTerm, state ?? (await loadSuperAdminState()));
}

/** ล็อก CV / ชั่วโมงอบรมระหว่างกำลังฝึกงาน (ออกหนังสือส่งตัวแล้ว -> จบรอบ) */
async function getStudentInternshipLock(student: StudentWithRelations) {
  const state = await loadSuperAdminState();
  // ใช้เงื่อนไขเดียวกับคิวออกหนังสือ: ไม่มี workflow -> ถือว่าส่งตัวแล้วเมื่อสถานที่ฝึกได้รับอนุมัติ
  const wf = state.docWorkflowMap?.[String(student.id)];
  const dispatched = wf ? Boolean(wf.dispatchLetterIssued) : student.placement?.status === "APPROVED";
  return getInternshipLock(student, dispatched, (await getRoundStateFor(student, state)).currentTerm);
}

/** รอบที่ยื่น Checklist ได้ + ข้อความเมื่อยื่นไม่ได้ · เจ้าหน้าที่กรอกแทน = ทุกรอบที่ยังไม่จบ แม้เลยวันปิด (SCRUM-189) */
async function submittableWindows(req: Request, student: StudentWithRelations) {
  const raw = await getStudentWindowEligibility(student);
  const roundState = await getRoundStateFor(student);
  const openWindows = excludeUsedWindows(onBehalfOf(req) ? staffFillWindows(raw.windows) : raw.openWindows, roundState);
  const closedMessage = openWindows.length
    ? ""
    : onBehalfOf(req)
      ? "ไม่มีรอบออกฝึกที่ยังไม่จบของสาขาและรุ่นนี้"
      : checklistClosedMessage(excludeUsedWindows(raw.windows, roundState));
  // รอบที่นิสิตผูกไว้ปิดแล้ว แต่ยังมีรอบอื่นเปิดอยู่ → บอกว่าถ้าจะฝึกรอบเดิมต้องติดต่อใคร
  const assigned = excludeUsedWindows(raw.windows, roundState).find((w) => w.id === student.internshipWindowId);
  const assignedNote = !onBehalfOf(req) && openWindows.length && assigned ? checklistClosedMessage([assigned]) : "";
  return { ...raw, openWindows, closedMessage, lateWindowNote: assignedNote.includes(CONTACT_STAFF_TEXT) ? assignedNote : "" };
}

/** รอบออกฝึกที่เลือกได้สำหรับ "รอบที่ 2" = รอบที่เปิดอยู่และอยู่หลังรอบปัจจุบัน */
async function getRound2Options(student: StudentWithRelations) {
  const roundState = await getRoundStateFor(student);
  const eligibility = await getStudentWindowEligibility(student);
  const used = usedWindowKeys(roundState, true);
  const current = student.internshipWindowId
    ? eligibility.windows.find((w) => w.id === student.internshipWindowId)
    : null;
  const currentTerm = current?.term || String(roundState.currentTerm || "").match(/[123]\/\d{4}/)?.[0] || "";
  const minKey = currentTerm ? termSortKey(currentTerm) : 0;
  return eligibility.openWindows.filter(
    (w) =>
      w.id !== student.internshipWindowId &&
      !used.ids.has(w.id) &&
      !used.terms.has(w.term) &&
      termSortKey(w.term) > minKey
  );
}

function lockedResponse(res: Response, message: string) {
  return res.status(403).json({ success: false, lockedDuringInternship: true, message });
}

/** ด่านวันปิดรับชั่วโมงอบรม (SCRUM-167): เลยวันปิด = นิสิตยื่น / แก้ / ลบชั่วโมงเองไม่ได้ */
async function trainingDeadlineResponse(res: Response, student: StudentWithRelations) {
  const dl = await studentTrainingDeadline(student);
  if (!dl.locked) return null;
  return res.status(403).json({ success: false, trainingDeadlineLocked: true, message: dl.message });
}

/** ด่าน UP23 (SCRUM-159): ยังไม่ตรวจสอบโครงสร้างหลักสูตรในรอบนี้ → ยื่นเรื่องใหม่ไม่ได้ */
async function curriculumGateResponse(res: Response, student: { id: number; semester?: string | null; academicYear?: string | null }) {
  const gate = await curriculumGate(student);
  if (gate.done) return null;
  return res.status(403).json({ success: false, curriculumCheckRequired: true, message: gate.message });
}

/** ด่าน UP23 ตั้งแต่ Checklist: ยังไม่ตรวจ หรือติดวิชาและที่ปรึกษายังไม่อนุญาต → ยื่น Checklist / เลือกยื่นจริงไม่ได้ */
async function up23ChecklistGateResponse(res: Response, student: StudentWithRelations) {
  const gate = await up23ChecklistGate(student);
  if (!gate.message) return null;
  return res.status(403).json({ success: false, curriculumCheckRequired: !gate.done, up23Blocked: gate.blocked, message: gate.message });
}

/**
 * พิกัดที่นิสิตปักหมุดจากแผนที่
 * - ไม่ได้ส่งทั้ง latitude/longitude มาเลย → {} (ไม่แตะค่าเดิมใน DB)
 * - ส่ง null / ค่าไม่ถูกต้อง → null ทั้งคู่ (ล้างหมุด)
 */
function parseCoords(
  latitude: unknown,
  longitude: unknown
): { latitude?: number | null; longitude?: number | null } {
  if (latitude === undefined && longitude === undefined) return {};
  const lat = latitude === null || latitude === undefined || latitude === "" ? NaN : Number(latitude);
  const lng = longitude === null || longitude === undefined || longitude === "" ? NaN : Number(longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    return { latitude: lat, longitude: lng };
  }
  return { latitude: null, longitude: null };
}

// ==========================================
// 2. ข้อมูลส่วนตัวนิสิต (Student Profile)
// ==========================================
router.get("/profile", async (req: Request, res: Response) => {
  try {
    // include เหมือน getStudentByUserId + อีเมลอาจารย์ที่ปรึกษา (ปุ่ม "ติดต่ออาจารย์" หน้า Profile) ใน query เดียว
    // แยกจาก helper กลาง เพื่อไม่ให้ endpoint อื่นต้องดึงอีเมลอาจารย์ไปด้วย
    const student = await prisma.student.findUnique({
      where: { userId: req.session.user!.id },
      include: {
        advisors: { ...ADVISOR_LINKS, select: { staffId: true, staff: { select: { name: true, department: true, user: { select: { email: true } } } } } },
        cv: true,
        trainingRecords: true,
        companies: { include: { answers: true, submission: true } },
        placement: true,
        internshipWindow: { select: { internStartDate: true, internEndDate: true } },
      },
    });
    // ชื่อสาขา/หลักสูตรจาก findMajor (ไม่ต้องจับคู่ฝั่ง client)
    const majorInfo = student ? findMajor(student.major) : null;
    res.json({
      success: true,
      user: req.session.user,
      // advisor.name = ชื่อที่ปรึกษาทุกคน · advisors = รายคน (หน้า Profile)
      student: student ? { ...student, advisor: student.advisors.length ? { name: advisorNames(student), department: student.advisors[0].staff.department } : null } : null,
      advisors: (student?.advisors || []).map((a) => ({ name: a.staff.name, department: a.staff.department || "", email: a.staff.user.email })),
      // admin เปิดให้แก้ ชื่อ-สกุล / GPAX (ล็อกกลับหลังนิสิตบันทึกยืนยัน 1 ครั้ง)
      profileEditUnlocked: Boolean(student && (await loadSuperAdminState()).profileEditUnlocks?.[String(student.id)]),
      // "แก้ไขแล้ว x ครั้ง" (SCRUM-166) — นับการแก้ข้อมูลที่ล็อกที่บันทึกจริง
      profileEdit: profileEditSummary(student ? (await loadSuperAdminState()).profileEditHistory?.[String(student.id)] : null),
      // ข้อมูลสำคัญ (รหัส / ชื่อไทย / ชั้นปี) ยังไม่ครบ → นิสิตกรอก/แก้เองได้ (src/utils/profileLock.ts)
      profileKeyEditable: isProfileKeyEditable(student),
      profileMissingFields: missingProfileKeyFields(student).map((f) => PROFILE_KEY_FIELD_LABEL[f]),
      majorName: majorInfo ? majorInfo.name : null,
      degreeName: majorInfo ? ICT_DEGREES.find((d) => d.code === majorInfo.degreeCode)?.name || null : null,
    });
  } catch (err) {
    console.error("GET /api/student/profile error:", err);
    res.status(500).json({ success: false, message: "เกิดข้อผิดพลาดในการดึงข้อมูล" });
  }
});

router.get("/advisors", async (_req: Request, res: Response) => {
  try {
    const advisors = await prisma.staff.findMany({
      where: {
        OR: [
          { isAdvisor: true },
          { user: { role: "ADVISOR" } },
        ],
      },
      select: {
        id: true,
        name: true,
        department: true,
      },
      orderBy: { name: "asc" },
    });
    res.json({ success: true, advisors });
  } catch (err) {
    console.error("GET /api/student/advisors error:", err);
    res.status(500).json({ success: false, message: "ดึงรายชื่ออาจารย์ที่ปรึกษาไม่สำเร็จ" });
  }
});

router.post("/profile", upload.single("profileImage"), async (req: Request, res: Response) => {
  try {
    const userId = req.session.user!.id;
    const {
      studentCode,
      nameTh,
      nameEn,
      nickname,
      year,
      major,
      gpa,
      phone,
      lineId,
      facebook,
      otherInfo,
    } = req.body;
    // อาจารย์ที่ปรึกษา: นิสิตกำหนดเองไม่ได้แล้ว (ลดการเลือกผิด) — ค่า advisorId จาก body ถูกละทิ้ง
    // เจ้าหน้าที่/อาจารย์ประจำวิชากำหนดผ่าน PUT /api/admin/advisor-assignments

    // ข้อมูลเพิ่มเติม (การ์ด "อื่นๆ") — ไม่เกิน 2000 ตัวอักษร (เกินแจ้งกลับ ไม่ตัดทิ้งเงียบ ๆ)
    const OTHER_INFO_MAX = 2000;
    if (otherInfo && String(otherInfo).trim().length > OTHER_INFO_MAX) {
      return res.status(400).json({ success: false, message: `ข้อมูลเพิ่มเติมยาวเกิน ${OTHER_INFO_MAX} ตัวอักษร` });
    }
    if (String(phone ?? "").trim() && !isValidStudentPhone(phone)) {
      return res.status(400).json({ success: false, message: "เบอร์โทรศัพท์ติดต่อต้องเป็นตัวเลข 10 หลัก" });
    }
    const cleanOtherInfo = (v: unknown) => (v ? String(v).trim() || null : null);

    const existingStudent = await prisma.student.findUnique({
      where: { userId },
    });

    if (!existingStudent && (!studentCode || !nameTh || !nameEn)) {
      return res.status(400).json({
        success: false,
        message: "กรุณากรอกรหัสนิสิต, ชื่อภาษาไทย และชื่อภาษาอังกฤษให้ครบถ้วน",
      });
    }

    // ข้อมูลสำคัญยังไม่ครบ (สร้างใหม่ / แถวเดิมที่ข้อมูลขาด) → รับ รหัส / ชื่อ / ชั้นปี / GPAX จากนิสิต — ตรวจรูปแบบก่อน
    const keyEditable = isProfileKeyEditable(existingStudent);
    const cleanCode = String(studentCode ?? "").trim();
    if (keyEditable && studentCode !== undefined) {
      if (!isValidStudentCode(cleanCode)) {
        return res.status(400).json({ success: false, message: "รหัสนิสิตต้องเป็นตัวเลข 8 หลัก" });
      }
      const codeOwner = await prisma.student.findUnique({ where: { studentCode: cleanCode }, select: { userId: true } });
      if (codeOwner && codeOwner.userId !== userId) {
        return res.status(400).json({ success: false, message: `รหัสนิสิต ${cleanCode} มีในระบบแล้ว (บัญชีอื่น) — กรุณาตรวจสอบรหัส หรือติดต่อเจ้าหน้าที่` });
      }
    }
    if (keyEditable && year !== undefined && String(year).trim() !== "" && parseStudentYear(year) === null) {
      return res.status(400).json({ success: false, message: "ชั้นปีต้องเป็นตัวเลข 1 - 8" });
    }
    const gpaInput = String(gpa ?? "").trim();
    const gpaInvalid = gpaInput !== "" && (!/^\d(\.\d{1,2})?$/.test(gpaInput) || Number(gpaInput) > 4);
    // GPAX รับจากนิสิตเมื่อข้อมูลสำคัญยังไม่ครบ หรือยังไม่เคยมีค่า (มีค่าแล้วต้องให้เจ้าหน้าที่เปิดให้แก้)
    const gpaAccepted = gpaInput !== "" && (keyEditable || existingStudent?.gpa === null);
    if (gpaAccepted && gpaInvalid) {
      return res.status(400).json({ success: false, message: "GPAX ต้องเป็นตัวเลข 0.00 - 4.00 (ทศนิยมไม่เกิน 2 ตำแหน่ง)" });
    }

    let profileImageUrl: string | undefined = undefined;
    if (req.file) {
      profileImageUrl = await uploadToCloudinary(
        req.file.buffer,
        req.file.originalname,
        "profiles"
      );
    }

    // [REQ-04] Locked REG Fields:
    // หากมีข้อมูลนิสิตในระบบแล้ว (เช่น นำเข้าจาก REG) ห้ามนิสิตแก้ไขรหัสนิสิต, ชื่อ-สกุลไทย, ชั้นปี, สาขาวิชา, GPAX
    // อนุญาตให้แก้ไขเฉพาะข้อมูลติดต่อ (ชื่อเล่น, ชื่ออังกฤษ, เบอร์โทร, Line ID, Facebook, รูปโปรไฟล์, อาจารย์ที่ปรึกษาถ้ายังไม่ถูกล็อค)
    let student;
    if (existingStudent) {
      const updateData: any = {
        phone: phone !== undefined ? (phone ? String(phone).trim() : null) : existingStudent.phone,
        lineId: lineId !== undefined ? (lineId ? String(lineId).trim() : null) : existingStudent.lineId,
        facebook: facebook !== undefined ? (facebook ? String(facebook).trim() : null) : existingStudent.facebook,
        otherInfo: otherInfo !== undefined ? cleanOtherInfo(otherInfo) : existingStudent.otherInfo,
      };
      if (nickname !== undefined) {
        updateData.nickname = nickname ? String(nickname).trim() : null;
      }
      // ชื่อภาษาอังกฤษล็อกเหมือนชื่อไทย: แก้ได้เมื่อ admin เปิดให้ (ด้านล่าง) หรือยังไม่เคยมีค่า (เติมครั้งแรก)
      const currentNameEn = String(existingStudent.nameEn || "").trim();
      if ((!currentNameEn || currentNameEn === "-") && nameEn && String(nameEn).trim() && String(nameEn).trim() !== "-") {
        updateData.nameEn = String(nameEn).replace(/\s+/g, " ").trim().slice(0, 200);
      }
      if (keyEditable) {
        // ข้อมูลสำคัญยังไม่ครบ → แก้เองได้ (บันทึกแล้วถ้าครบ จะล็อกตาม REG อัตโนมัติ)
        if (studentCode !== undefined) updateData.studentCode = cleanCode;
        const cleanNameTh = String(nameTh ?? "").replace(/\s+/g, " ").trim();
        if (nameTh !== undefined && !isBlankProfileValue(cleanNameTh)) updateData.nameTh = cleanNameTh.slice(0, 200);
        const cleanNameEnKey = String(nameEn ?? "").replace(/\s+/g, " ").trim();
        if (nameEn !== undefined && !isBlankProfileValue(cleanNameEnKey)) updateData.nameEn = cleanNameEnKey.slice(0, 200);
        const yearNum = parseStudentYear(year);
        if (yearNum !== null) updateData.year = yearNum;
      }
      if (gpaAccepted) updateData.gpa = Number(gpaInput);
      if (profileImageUrl) {
        updateData.profileImageUrl = profileImageUrl;
      }

      // admin เปิดให้แก้ข้อมูลที่ล็อกตาม REG (ชื่อ-สกุลไทย/อังกฤษ / GPAX) ได้ 1 ครั้ง → บันทึกครั้งนี้ใช้สิทธิ์และล็อกกลับ
      const unlockKey = String(existingStudent.id);
      const editUnlocked = Boolean((await loadSuperAdminState()).profileEditUnlocks?.[unlockKey]);
      if (editUnlocked) {
        const cleanNameTh = String(nameTh ?? "").replace(/\s+/g, " ").trim();
        if (!cleanNameTh || cleanNameTh.length > 200) {
          return res.status(400).json({ success: false, message: "กรุณากรอกชื่อ-สกุล (ภาษาไทย) ให้ถูกต้อง (ไม่เกิน 200 ตัวอักษร)" });
        }
        updateData.nameTh = cleanNameTh;
        const cleanNameEn = String(nameEn ?? "").replace(/\s+/g, " ").trim();
        if (!cleanNameEn || cleanNameEn.length > 200) {
          return res.status(400).json({ success: false, message: "กรุณากรอก Name & Surname (English) ให้ถูกต้อง (ไม่เกิน 200 ตัวอักษร)" });
        }
        updateData.nameEn = cleanNameEn;
        const gpaRaw = String(gpa ?? "").trim();
        if (gpaRaw) {
          const gpaNum = Number(gpaRaw);
          if (!/^\d(\.\d{1,2})?$/.test(gpaRaw) || !Number.isFinite(gpaNum) || gpaNum < 0 || gpaNum > 4) {
            return res.status(400).json({ success: false, message: "GPAX ต้องเป็นตัวเลข 0.00 - 4.00 (ทศนิยมไม่เกิน 2 ตำแหน่ง)" });
          }
          updateData.gpa = gpaNum;
        }
      }

      student = await prisma.student.update({
        where: { userId },
        data: updateData,
      });

      if (editUnlocked) {
        const state = await loadSuperAdminState();
        const unlockInfo = state.profileEditUnlocks?.[unlockKey];
        if (state.profileEditUnlocks) delete state.profileEditUnlocks[unlockKey];
        // ประวัติ "แก้ไขแล้ว x ครั้ง" (SCRUM-166) — เก็บเฉพาะเมื่อมีอะไรเปลี่ยนจริง
        if (!state.profileEditHistory) state.profileEditHistory = {};
        appendProfileEdit(state.profileEditHistory, existingStudent.id, {
          editedAt: new Date().toISOString(),
          unlockedAt: unlockInfo?.unlockedAt,
          unlockedBy: unlockInfo?.unlockedBy,
          changes: profileEditChanges(existingStudent, student),
        });
        await saveSuperAdminState(state);

        const nameChanged = existingStudent.nameTh !== student.nameTh || existingStudent.nameEn !== student.nameEn;
        await notifyStaffUsers({
          type: "PROFILE_EDIT_DONE",
          category: "account",
          title: `${student.nameTh} บันทึกการแก้ไขข้อมูลส่วนตัวแล้ว`,
          message: nameChanged
            ? `ชื่อเดิม: ${existingStudent.nameTh} → ชื่อใหม่: ${student.nameTh} (${student.nameEn})`
            : `รหัส ${student.studentCode} · ใช้สิทธิ์แก้ไขแล้ว ระบบล็อกข้อมูลกลับเรียบร้อย`,
          link: `/admin-student-detail?id=${student.id}`,
          entityType: "Student",
          entityId: student.id,
        }, student.id);
      }
    } else {
      const createData: any = {
        userId,
        studentCode: cleanCode,
        nameTh: String(nameTh).replace(/\s+/g, " ").trim().slice(0, 200),
        nameEn: String(nameEn).replace(/\s+/g, " ").trim().slice(0, 200),
        nickname: nickname ? String(nickname).trim() : null,
        year: parseStudentYear(year) ?? 3,
        major: major ? String(major).trim() : "วิศวกรรมซอฟต์แวร์",
        gpa: gpaAccepted ? Number(gpaInput) : null,
        phone: phone ? String(phone).trim() : null,
        lineId: lineId ? String(lineId).trim() : null,
        facebook: facebook ? String(facebook).trim() : null,
        otherInfo: cleanOtherInfo(otherInfo),
        stage: "PENDING_DOCUMENTS",
      };
      if (profileImageUrl) {
        createData.profileImageUrl = profileImageUrl;
      }
      student = await prisma.student.create({
        data: createData,
      });
    }

    res.json({
      success: true,
      message: "บันทึกข้อมูลส่วนตัวสำเร็จ",
      student,
    });
  } catch (err: any) {
    console.error("POST /api/student/profile error:", err);
    res.status(500).json({ success: false, message: "บันทึกข้อมูลไม่สำเร็จ: " + err.message });
  }
});

// ==========================================
// 3. ชั่วโมงการอบรม Soft/Hard Skill
// ==========================================
router.get("/trainings", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.json({ success: true, trainings: [], totalSoft: 0, totalHard: 0 });
    }

    const trainings = await prisma.trainingRecord.findMany({
      where: { studentId: student.id },
      orderBy: { createdAt: "asc" },
    });

    const totals = sumTrainingHours(trainings, false);
    const totalSoft = totals.soft;
    const totalHard = totals.hard;
    const totalFacultyHard = totals.facultyHard;

    const internshipLock = await getStudentInternshipLock(student);
    res.json({
      success: true,
      trainings,
      totalSoft,
      totalHard,
      totalFacultyHard,
      internshipLock: { locked: internshipLock.locked, message: internshipLock.message },
      // วันปิดรับชั่วโมงอบรมที่นิสิตยื่นเอง (SCRUM-167) — deadline null = ไม่ล็อก
      trainingDeadline: await studentTrainingDeadline(student),
    });
  } catch (err) {
    console.error("GET /api/student/trainings error:", err);
    res.status(500).json({ success: false, message: "ดึงข้อมูลชั่วโมงอบรมไม่สำเร็จ" });
  }
});

router.post("/trainings", upload.single("certificate"), async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.status(400).json({
        success: false,
        message: "กรุณากรอกข้อมูลส่วนตัวนิสิตในขั้นตอนแรกก่อน",
      });
    }

    const internshipLock = await getStudentInternshipLock(student);
    if (internshipLock.locked) return lockedResponse(res, internshipLock.message);
    if (await curriculumGateResponse(res, student)) return;
    if (await trainingDeadlineResponse(res, student)) return;

    const { title, skillType, hours } = req.body;
    if (!hours || isNaN(hours)) {
      return res.status(400).json({ success: false, message: "กรุณาระบุจำนวนชั่วโมงให้ถูกต้อง" });
    }

    // T-03: นิสิตอัปโหลดเอง -> บังคับหน่วยงานผู้จัด + ลิงก์ประชาสัมพันธ์/ลงทะเบียน (http/https เท่านั้น กัน javascript: ฯลฯ)
    const evidenceErr = trainingEvidenceError(req.body.organizer, req.body.certificateLink);
    if (evidenceErr) return res.status(400).json({ success: false, message: evidenceErr });
    const certificateLink = normalizeHttpLink(req.body.certificateLink);
    const organizer = cleanOrganizer(req.body.organizer);
    // วันที่ลงกิจกรรม (บังคับ · ไม่เป็นวันในอนาคต) — อาจารย์เห็นตอนตรวจ
    const activity = parseActivityDate(req.body.activityDate);
    if (activity.error) return res.status(400).json({ success: false, message: activity.error });

    let certificateFileUrl: string | null = null;
    if (req.file) {
      certificateFileUrl = await uploadToCloudinary(
        req.file.buffer,
        req.file.originalname,
        "certificates"
      );
    }

    const normalizedSkillType =
      String(skillType).toLowerCase().includes("hard") ? "HARD" : "SOFT";

    const training = await prisma.trainingRecord.create({
      data: {
        studentId: student.id,
        title: title ? String(title).trim() : `อบรม ${normalizedSkillType === "HARD" ? "Hard" : "Soft"} skill`,
        skillType: normalizedSkillType,
        hours: parseInt(hours, 10),
        activityDate: activity.date,
        certificateFileUrl,
        certificateLink,
        organizer,
        source: "STUDENT_UPLOAD",
        status: "PENDING",
      },
    });

    // ไม่แจ้งอาจารย์รายวิชาทันที — รวมไว้ในสรุปงานรอตรวจทุกวันศุกร์ (sendWeeklyReviewReminders · src/utils/notifications.ts)

    res.json({
      success: true,
      message: "เพิ่มข้อมูลการอบรมสำเร็จ",
      training,
    });
  } catch (err: any) {
    console.error("POST /api/student/trainings error:", err);
    res.status(500).json({ success: false, message: "เพิ่มข้อมูลไม่สำเร็จ: " + err.message });
  }
});

// แก้รายการอบรมที่นิสิตอัปโหลดเอง (ยังไม่ผ่านการตรวจ) — ต้องกรอกหน่วยงานผู้จัด + ลิงก์ให้ครบ (T-03) · แนบไฟล์ใหม่ได้ (ไม่บังคับ)
// บันทึกแล้วกลับเป็น "รอตรวจ" ให้อาจารย์ตรวจใหม่
router.put("/trainings/:id", upload.single("certificate"), async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    }

    const internshipLock = await getStudentInternshipLock(student);
    if (internshipLock.locked) return lockedResponse(res, internshipLock.message);
    if (await trainingDeadlineResponse(res, student)) return;
    const trainingId = parseInt(req.params.id as string, 10);
    const { title, skillType, hours } = req.body;

    const training = await prisma.trainingRecord.findFirst({
      where: { id: trainingId, studentId: student.id },
    });

    if (!training) {
      return res.status(404).json({ success: false, message: "ไม่พบรายการอบรมนี้" });
    }

    if (!isStudentUploadSource(training.source)) {
      return res.status(403).json({
        success: false,
        message: "ไม่สามารถแก้ไขรายการอบรมที่นำเข้าจากระบบคณะหรืออาจารย์ประจำวิชาได้",
      });
    }
    if (!studentCanEditTraining(training)) {
      return res.status(400).json({ success: false, message: "รายการนี้อาจารย์อนุมัติแล้ว แก้ไขไม่ได้" });
    }

    // ค่าที่จะบันทึก = ค่าที่ส่งมา (ไม่ส่ง = ค่าเดิม) -> ต้องครบทั้งหน่วยงานผู้จัดและลิงก์ (รายการเก่าที่ยังไม่มีต้องกรอกก่อน)
    const nextOrganizer = req.body.organizer !== undefined ? req.body.organizer : training.organizer;
    const nextLink = req.body.certificateLink !== undefined ? req.body.certificateLink : training.certificateLink;
    const evidenceErr = trainingEvidenceError(nextOrganizer, nextLink);
    if (evidenceErr) return res.status(400).json({ success: false, message: evidenceErr });
    if (hours !== undefined && hours !== "" && (!Number.isInteger(Number(hours)) || Number(hours) <= 0)) {
      return res.status(400).json({ success: false, message: "จำนวนชั่วโมงต้องเป็นจำนวนเต็มมากกว่า 0" });
    }
    // วันที่ลงกิจกรรม: ส่งมา = ตรวจแล้วใช้ค่าใหม่ · ไม่ส่ง = ค่าเดิม (รายการเก่าที่ยังไม่มีวันที่ ต้องกรอก)
    let activityDate = training.activityDate;
    if (req.body.activityDate !== undefined || !training.activityDate) {
      const activity = parseActivityDate(req.body.activityDate);
      if (activity.error) return res.status(400).json({ success: false, message: activity.error });
      activityDate = activity.date;
    }

    let certificateFileUrl = training.certificateFileUrl;
    if (req.file) {
      certificateFileUrl = await uploadToCloudinary(req.file.buffer, req.file.originalname, "certificates");
    }

    const updated = await prisma.trainingRecord.update({
      where: { id: trainingId },
      data: {
        title: title ? String(title).trim() : training.title,
        skillType: skillType ? (String(skillType).toLowerCase().includes("hard") ? "HARD" : "SOFT") : training.skillType,
        hours: hours ? parseInt(hours, 10) : training.hours,
        activityDate,
        organizer: cleanOrganizer(nextOrganizer),
        certificateLink: normalizeHttpLink(nextLink),
        certificateFileUrl,
        // แก้แล้วให้อาจารย์ตรวจใหม่
        status: "PENDING",
        note: null,
        reviewedById: null,
        reviewedAt: null,
      },
    });

    // แก้แล้วกลับเป็นรอตรวจ — ไม่แจ้งทันที รวมไว้ในสรุปงานรอตรวจทุกวันศุกร์

    res.json({ success: true, message: "แก้ไขข้อมูลสำเร็จ", training: updated });
  } catch (err) {
    console.error("PUT /api/student/trainings/:id error:", err);
    res.status(500).json({ success: false, message: "แก้ไขข้อมูลไม่สำเร็จ" });
  }
});

router.delete("/trainings/:id", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    }

    const internshipLock = await getStudentInternshipLock(student);
    if (internshipLock.locked) return lockedResponse(res, internshipLock.message);
    if (await trainingDeadlineResponse(res, student)) return;
    const trainingId = parseInt(req.params.id as string, 10);

    const training = await prisma.trainingRecord.findFirst({
      where: { id: trainingId, studentId: student.id },
    });

    if (!training) {
      return res.status(404).json({ success: false, message: "ไม่พบรายการอบรมนี้" });
    }

    if (isFacultyTrainingSource(training.source)) {
      return res.status(403).json({
        success: false,
        message: "ไม่สามารถลบรายการอบรมที่นำเข้าจากระบบคณะหรืออาจารย์ประจำวิชาได้",
      });
    }

    await prisma.trainingRecord.delete({ where: { id: trainingId } });
    res.json({ success: true, message: "ลบรายการอบรมสำเร็จ" });
  } catch (err) {
    console.error("DELETE /api/student/trainings/:id error:", err);
    res.status(500).json({ success: false, message: "ลบรายการไม่สำเร็จ" });
  }
});

// ==========================================
// 4. กรอกใบ CV
// ==========================================
router.get("/cv", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.json({ success: true, cv: null });
    }
    const internshipLock = await getStudentInternshipLock(student);

    // อาจารย์ไม่อนุมัติ CV แล้ว — คอมเมนต์อย่างเดียว (นิสิตอ่านอย่างเดียว) · src/utils/cvReview.ts
    const comments = await prisma.cvComment.findMany({
      where: { studentId: student.id },
      orderBy: { createdAt: "desc" },
    });
    const state = cvState(student.cv);

    res.json({
      success: true,
      cv: student.cv
        ? {
            ...student.cv,
            state,
            stateLabel: CV_STATE_LABEL[state],
            unseenComments: unseenCommentCount(comments, student.cv.commentsSeenAt),
          }
        : null,
      comments: comments.map((c) => ({
        id: c.id,
        authorName: c.authorName,
        authorRoleLabel: CV_COMMENT_ROLE_LABEL[c.authorRole as CvCommentRole] || c.authorRole,
        message: c.message,
        createdAt: c.createdAt,
        cvFileName: c.cvFileName,
        forOlderFile: isCommentForOlderFile(c.cvUploadedAt, student.cv?.uploadedAt),
      })),
      internshipLock: { locked: internshipLock.locked, message: internshipLock.message },
    });
  } catch (err) {
    console.error("GET /api/student/cv error:", err);
    res.status(500).json({ success: false, message: "ดึงข้อมูล CV ไม่สำเร็จ" });
  }
});

router.post("/cv", upload.single("cv"), async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.status(400).json({
        success: false,
        message: "กรุณากรอกข้อมูลส่วนตัวนิสิตก่อนอัปโหลด CV",
      });
    }

    const internshipLock = await getStudentInternshipLock(student);
    if (internshipLock.locked) return lockedResponse(res, internshipLock.message);
    if (await curriculumGateResponse(res, student)) return;

    if (!req.file) {
      return res.status(400).json({ success: false, message: "กรุณาเลือกไฟล์ CV" });
    }

    // multer อ่านชื่อไฟล์เป็น latin1 → แปลงกลับเป็น UTF-8 เพื่อให้ชื่อภาษาไทยไม่เพี้ยน
    let fileName = req.file.originalname;
    const utf8Name = Buffer.from(fileName, "latin1").toString("utf8");
    if (!utf8Name.includes("�")) fileName = utf8Name;

    const fileUrl = await uploadToCloudinary(
      req.file.buffer,
      fileName,
      "cv"
    );

    const cv = await prisma.studentCV.upsert({
      where: { studentId: student.id },
      update: {
        fileUrl,
        fileName,
        status: "PENDING",
        note: null,
        uploadedAt: new Date(),
      },
      create: {
        studentId: student.id,
        fileUrl,
        fileName,
        status: "PENDING",
      },
    });

    // ไม่แจ้งอาจารย์ที่ปรึกษาทันที — CV ที่รอคอมเมนต์รวมไว้ในสรุปงานรอตรวจทุกวันศุกร์ (sendWeeklyReviewReminders)

    res.json({ success: true, message: "อัปโหลด CV สำเร็จ", cv });
  } catch (err: any) {
    console.error("POST /api/student/cv error:", err);
    res.status(500).json({ success: false, message: "อัปโหลด CV ไม่สำเร็จ: " + err.message });
  }
});

// ==========================================
// ตรวจสอบโครงสร้างหลักสูตร (UP23) — นิสิตตรวจเองใน REG (SCRUM-159 · กติกา src/utils/curriculumCheck.ts)
// ==========================================
async function curriculumCheckPayload(student: StudentWithRelations) {
  const { round, check } = await findCurrentCurriculumCheck(student);
  const companyCount = student.companies.length;
  const history = await prisma.curriculumCheck.findMany({
    where: { studentId: student.id, round: { not: round } },
    orderBy: { round: "desc" },
  });
  return {
    success: true,
    round,
    check: curriculumCheckView(check),
    locked: isCurriculumCheckLocked(check, companyCount),
    lockedMessage: isCurriculumCheckLocked(check, companyCount) ? up23EditLockedMessage(check) : "",
    editUnlocked: Boolean(check?.editUnlockedAt), // อาจารย์ที่ปรึกษาเปิดให้แก้ 1 ครั้ง
    blocked: isUp23Blocked(check), // ติดวิชา รออาจารย์ที่ปรึกษาอนุญาต
    blockedMessage: isUp23Blocked(check) ? up23BlockedMessage(Boolean(student.advisorId)) : "",
    needsConfirm: curriculumNeedsLockConfirm(Boolean(check), companyCount),
    history: history.map((h) => curriculumCheckView(h)),
    grades: CURRICULUM_GRADES,
    yearOptions: courseYearOptions(student.studentCode, currentAcademicTerm().year), // dropdown ปีที่เรียนวิชานั้น
    maxCourses: MAX_FAILED_COURSES,
    regUrl: REG_UP23_URL,
    regPath: REG_UP23_PATH,
  };
}

router.get("/curriculum-check", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) return res.json({ success: true, noStudent: true, check: null, locked: false, needsConfirm: false, history: [], grades: CURRICULUM_GRADES, yearOptions: [], maxCourses: MAX_FAILED_COURSES, regUrl: REG_UP23_URL, regPath: REG_UP23_PATH });
    res.json(await curriculumCheckPayload(student));
  } catch (err: any) {
    console.error("GET /api/student/curriculum-check error:", err);
    res.status(500).json({ success: false, message: "โหลดผลตรวจสอบโครงสร้างหลักสูตรไม่สำเร็จ" });
  }
});

// multipart: hasFailed ("true" / "false") · courses (JSON — กรณีติดวิชา) · up23 (ไฟล์ — ต้องมีทุกกรณี ไม่ส่งใหม่ = ใช้ไฟล์เดิมของรอบนี้)
router.put("/curriculum-check", upload.single("up23"), async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.status(400).json({ success: false, message: "กรุณากรอกข้อมูลส่วนตัวนิสิตก่อน" });
    }

    const { round, check: existing } = await findCurrentCurriculumCheck(student);
    if (isCurriculumCheckLocked(existing, student.companies.length)) {
      return res.status(409).json({ success: false, message: up23EditLockedMessage(existing) });
    }

    const valid = validateCurriculumCheck({
      hasFailed: req.body?.hasFailed,
      courses: req.body?.courses,
      hasFile: Boolean(req.file || existing?.fileUrl),
      years: courseYearOptions(student.studentCode, currentAcademicTerm().year),
    });
    if (!valid.ok) return res.status(400).json({ success: false, message: valid.error });

    // ไม่ส่งไฟล์ใหม่ = ใช้ไฟล์เดิมของรอบนี้ (แม้เปลี่ยนคำตอบ ติด ↔ ไม่ติด)
    let fileUrl: string | null = existing?.fileUrl || null;
    let fileName: string | null = existing?.fileName || null;
    if (req.file) {
      // multer อ่านชื่อไฟล์เป็น latin1 → แปลงกลับเป็น UTF-8 เพื่อให้ชื่อภาษาไทยไม่เพี้ยน
      fileName = req.file.originalname;
      const utf8Name = Buffer.from(fileName, "latin1").toString("utf8");
      if (!utf8Name.includes("\uFFFD")) fileName = utf8Name;
      fileUrl = await uploadToCloudinary(req.file.buffer, fileName, "up23");
    }

    const data = {
      hasFailed: valid.hasFailed,
      failedCourses: valid.hasFailed ? (valid.courses as any) : Prisma.DbNull,
      fileUrl,
      fileName,
    };
    if (existing) {
      // การเปิดให้แก้ใช้ได้ 1 ครั้ง · รายวิชาที่ติดเปลี่ยน = การอนุญาตเดิมใช้ไม่ได้ (ล็อกใหม่)
      const review = up23ReviewAfterSave(existing, { hasFailed: valid.hasFailed, courses: valid.courses });
      const saved = await prisma.curriculumCheck.updateMany({
        // กันบันทึกทับตอนที่อาจารย์เพิ่งกดอนุญาต / เปิดให้แก้ หรือบันทึกพร้อมกันสองหน้าจอ
        where: { id: existing.id, updatedAt: existing.updatedAt, allowedAt: existing.allowedAt, editUnlockedAt: existing.editUnlockedAt },
        data: {
          ...data,
          editUnlockedAt: null,
          editUnlockedBy: null,
          ...(review.keepAllowed ? {} : { allowedAt: null, allowedBy: null, allowedReason: null }),
          ...(review.reviewLog ? { reviewLog: review.reviewLog as any } : {}),
        },
      });
      if (saved.count === 0) {
        return res.status(409).json({ success: false, message: "ข้อมูล UP23 มีการเปลี่ยนแปลงระหว่างบันทึก — โหลดหน้าใหม่แล้วลองอีกครั้ง" });
      }
    } else {
      await prisma.curriculumCheck.upsert({
        where: { studentId_round: { studentId: student.id, round } },
        update: data,
        create: { studentId: student.id, round, ...data },
      });
    }

    // ติดวิชา → แจ้งอาจารย์ที่ปรึกษา (ต้องพิจารณา) + อาจารย์ประจำวิชาของสาขา (รับทราบ) — กระดิ่งอย่างเดียว · ผู้ใช้ 22 ธ.ค. 2569
    // ไม่มีอาจารย์ที่ปรึกษา → อาจารย์ประจำวิชาต้องตั้งให้ก่อน จึงแจ้งเป็นเรื่องปกติ (ไม่ใช่รับทราบเฉย ๆ)
    // แจ้งเมื่อติดครั้งแรก หรือรายวิชาที่ติดเปลี่ยน — บันทึกซ้ำแบบเดิมไม่แจ้งซ้ำ
    if (valid.hasFailed && up23FailedNeedsNotice(
      existing ? { hasFailed: existing.hasFailed, courses: storedFailedCourses(existing) } : null,
      valid.courses
    )) {
      const courses = valid.courses;
      const coursesText = failedCoursesNoticeText(courses);
      const notice = (s: { id: number; nameTh: string; studentCode: string }, tail: string, message: string, priority?: "LOW") => ({
        type: "UP23_FAILED_COURSES",
        category: "account" as const,
        ...(priority ? { priority } : {}),
        title: `${s.nameTh} (${s.studentCode}) ติดวิชา ${courses.length} วิชา${tail}`,
        message,
        link: `/admin-student-detail?id=${s.id}`,
        entityType: "Student",
        entityId: s.id,
      });
      await notifyAdvisorsOfStudents([student.id], (s) =>
        notice(s, " — รอคุณพิจารณา", `${coursesText} · นิสิตยื่น Checklist ไม่ได้จนกว่าคุณจะอนุญาต`)
      );
      await notifyCourseAdminsForStudents([student.id], (s) =>
        student.advisorId
          ? notice(s, " จาก UP23", coursesText, "LOW")
          : notice(s, " และยังไม่มีอาจารย์ที่ปรึกษา", `ตั้งอาจารย์ที่ปรึกษาให้นิสิตก่อน จึงจะพิจารณาได้ · ${coursesText}`)
      );
    }

    // ที่ปรึกษาเปิดให้แก้ แล้วนิสิตเปลี่ยนเป็น "ไม่ติด" = ปลดล็อกทันที → แจ้งที่ปรึกษาให้ตรวจไฟล์ได้
    if (existing?.hasFailed && !valid.hasFailed) {
      await notifyAdvisorsOfStudents([student.id], (s) => ({
        type: "UP23_CHANGED_TO_PASSED",
        category: "account",
        title: `${s.nameTh} (${s.studentCode}) แก้ UP23 เป็น "ไม่ติดวิชา"`,
        message: `เดิมแจ้งว่าติด: ${failedCoursesNoticeText(storedFailedCourses(existing))} · ตรวจไฟล์ UP23 ได้ในหน้ารายละเอียดนิสิต`,
        link: `/admin-student-detail?id=${s.id}`,
        entityType: "Student",
        entityId: s.id,
      }));
    }

    const payload = await curriculumCheckPayload(student);
    res.json({ ...payload, message: "บันทึกผลตรวจสอบโครงสร้างหลักสูตร (UP23) แล้ว" });
  } catch (err: any) {
    console.error("PUT /api/student/curriculum-check error:", err);
    res.status(500).json({ success: false, message: "บันทึกผลตรวจสอบไม่สำเร็จ: " + (err?.message || "") });
  }
});

// นิสิตเปิดอ่านคอมเมนต์ CV แล้ว -> ลบป้าย "มีคอมเมนต์ใหม่"
router.post("/cv/comments/seen", async (req: Request, res: Response) => {
  try {
    const student = await prisma.student.findUnique({ where: { userId: req.session.user!.id }, select: { id: true } });
    if (!student) return res.json({ success: true });
    await prisma.studentCV.updateMany({ where: { studentId: student.id }, data: { commentsSeenAt: new Date() } });
    res.json({ success: true });
  } catch (err) {
    console.error("POST /api/student/cv/comments/seen error:", err);
    res.status(500).json({ success: false, message: "บันทึกไม่สำเร็จ" });
  }
});

// ==========================================
// 4.1 แบบตอบรับ/ปฏิเสธ การรับนิสิตฝึกงาน (นิสิตอัปโหลดไฟล์ที่บริษัทกรอกแล้ว -> OCR ตรวจ -> พี่จอมยืนยัน)
// ==========================================
function toStudentAcceptanceView(wf: any, state?: any, student?: any, letterStudents?: any[]) {
  if (!wf) {
    return { requestLetterIssued: false, dispatchLetterIssued: false, status: "NOT_SENT" };
  }
  const cfg = state?.academicConfig || {};
  const fallbackStudent = student
    ? [
        {
          studentCode: student.studentCode || "",
          nameTh: student.nameTh || "",
          major: student.major || "วิศวกรรมซอฟต์แวร์",
          position: student.placement?.position || "นิสิตฝึกงาน",
          phone: student.phone || "-",
          companyAddress: student.placement?.companyAddress || "",
        },
      ]
    : [];
  return {
    requestLetterIssued: Boolean(wf.requestLetterIssued),
    requestLetterDocNo: wf.requestLetterDocNo || "",
    requestLetterDate: wf.requestLetterDate || "",
    // ลายเซ็น: ใช้ลายเซ็นปัจจุบันในตั้งค่าก่อนเสมอ · ไม่มี → ลายเซ็นที่เก็บไว้ตอนออกหนังสือ
    requestLetterSignatureSnapshot: cfg.signatureDataUrl || wf.requestLetterSignatureSnapshot || "",
    dispatchLetterIssued: Boolean(wf.dispatchLetterIssued),
    dispatchLetterDocNo: wf.dispatchLetterDocNo || "",
    dispatchLetterDate: wf.dispatchLetterDate || "",
    dispatchLetterSignatureSnapshot: cfg.signatureDataUrl || wf.dispatchLetterSignatureSnapshot || "",
    companyName: wf.companyName || student?.placement?.companyNameTh || student?.companies?.[0]?.name || "",
    companyAddress: student?.placement?.companyAddress || "",
    status: wf.companyResponseStatus || "NOT_SENT",
    advisorAcceptanceStatus: wf.advisorAcceptanceStatus || "NONE",
    advisorAcceptanceNote: wf.advisorAcceptanceNote || "",
    advisorName: advisorNames(student, "อาจารย์ที่ปรึกษา"),
    // อาจารย์ประจำวิชาบันทึกผลให้ รอเจ้าหน้าที่ยืนยัน (SCRUM-194) — นิสิตไม่ต้องอัปโหลดเอง
    courseAcceptance: pendingCourseAcceptance(wf)
      ? { result: wf.courseAcceptance.result, text: courseAcceptanceText(wf.courseAcceptance), at: wf.courseAcceptance.at }
      : null,
    fileName: wf.companyResponseFileName || "",
    fileUrl: wf.companyResponseFileUrl || "",
    uploadedAt: wf.companyResponseUploadedAt || "",
    submittedByStudent: Boolean(wf.companyResponseSubmittedByStudent),
    note: wf.companyResponseStatus === "REJECTED" ? wf.companyResponseNote || "" : "",
    academicConfig: {
      currentAcademicYear: cfg.currentAcademicYear || "2568",
      deanSignatory: cfg.deanSignatory || "ผู้ช่วยศาสตราจารย์ ดร.พรเทพ โรจนวสุ",
      deanPosition: cfg.deanPosition || "คณบดีคณะเทคโนโลยีสารสนเทศและการสื่อสาร",
      officePhone: cfg.officePhone || "",
    },
    letterStudents: letterStudents && letterStudents.length > 0 ? letterStudents : fallbackStudent,
  };
}

// แบบตอบรับเปล่า (PDF) — หัวฟอร์มเป็นสาขานิสิต · อีเมลท้ายกรอบเป็นอีเมลอาจารย์รายวิชาของสาขา (src/utils/acceptanceForm.ts)
router.get("/acceptance-form/blank.pdf", async (req: Request, res: Response) => {
  try {
    const student = await prisma.student.findUnique({ where: { userId: req.session.user!.id }, select: { major: true } });
    const pdf = await getAcceptanceFormPdf(
      acceptanceFormOptionsForMajor((await loadSuperAdminState()).academicConfig.courseInstructors, student?.major)
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent("แบบตอบรับนิสิตฝึกงาน.pdf")}`);
    res.send(pdf);
  } catch (err) {
    console.error("GET /api/student/acceptance-form/blank.pdf error:", err);
    res.status(500).send("สร้างแบบตอบรับไม่สำเร็จ");
  }
});

router.get("/acceptance-form", async (req: Request, res: Response) => {
  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.session.user!.id },
      include: { placement: true, advisors: ADVISOR_LINKS, companies: { include: { submission: { select: { status: true, interviewAt: true } } } }, internshipWindow: { select: { term: true, acceptanceDeadline: true } }, trainingRecords: { select: { skillType: true, hours: true, status: true } } },
    });
    if (!student) return res.json({ success: true, acceptance: toStudentAcceptanceView(null) });
    const state = await loadSuperAdminState();
    const wf = state.docWorkflowMap[String(student.id)];

    // รายชื่อในหนังสือมาจาก "ฉบับหนังสือ" (snapshot ณ วันที่ออก) — ถ้าเป็นข้อมูลเก่าที่ยังไม่มีฉบับ ใช้วิธีเดิม
    const reqBatch = getLetterBatch(state, wf?.requestLetterBatchId);
    const dspBatch = getLetterBatch(state, wf?.dispatchLetterBatchId);
    let letterStudents: any[] = reqBatch ? reqBatch.students : [];
    if (wf && !reqBatch) {
      const batchIds = wf.requestLetterBatchId
        ? Object.values(state.docWorkflowMap)
            .filter((item: any) => item && item.requestLetterBatchId === wf.requestLetterBatchId)
            .map((item: any) => Number(item.studentId))
            .filter((n) => !isNaN(n))
        : [student.id];
      const targetIds = batchIds.length > 0 ? batchIds : [student.id];
      const dbStudents = await prisma.student.findMany({
        where: { id: { in: targetIds } },
        include: { placement: true },
      });
      letterStudents = dbStudents.map((s) => toBatchStudent(s));
    }

    const view: any = toStudentAcceptanceView(wf, state, student, letterStudents);

    // ส่วนหัว/ท้ายหนังสือ (เรียน / ผู้ประสานงาน / ผู้ลงนาม): ฉบับที่ออกแล้วใช้ค่า ณ วันที่ออก
    // ฉบับเก่าที่ไม่มีค่า → ใช้ข้อมูลปัจจุบัน (ผู้รับจากข้อมูลบริษัทของนิสิตเอง · อาจารย์รายวิชาตามสาขาในรายชื่อ)
    // useOwnPlacement=false: หนังสือบริษัทเดิม (ฉบับก่อนหน้า) — ข้อมูลบริษัทปัจจุบันของนิสิตไม่ใช่ผู้รับของฉบับนั้น
    const headerOf = (batch: any, listStudents: any[], useOwnPlacement = true) => {
      const fallback = letterHeaderSnapshot(state.academicConfig, [
        { major: student.major, placement: useOwnPlacement ? student.placement : null },
        ...(listStudents || []).map((s: any) => ({ major: s?.major })),
      ]);
      return {
        recipientName: batch?.recipientName || fallback.recipientName,
        recipientPosition: batch?.recipientName ? batch.recipientPosition || "" : fallback.recipientPosition,
        instructors: batch?.instructors?.length ? batch.instructors : fallback.instructors,
        // ผู้ลงนาม: ใช้ค่าตั้งค่าปัจจุบันเสมอ (แก้ในตั้งค่าแล้วหนังสือทุกฉบับเปลี่ยนตาม) · ไม่มีค่า → ค่าที่เก็บไว้ในฉบับ
        signatoryName: fallback.signatoryName || batch?.signatoryName || "",
        signatoryPosition: fallback.signatoryPosition || batch?.signatoryPosition || "",
      };
    };
    view.requestLetterHeader = headerOf(reqBatch, view.letterStudents);

    if (wf) {
      if (reqBatch) {
        view.requestLetterDocNo = reqBatch.docNo;
        view.requestLetterDate = reqBatch.letterDate;
        view.requestLetterRevisedAt = reqBatch.revisedAt || ""; // หน้า 2 "ปรับปรุงรายชื่อ ณ วันที่ ..." (SCRUM-171)
        view.requestLetterSignatureSnapshot = state.academicConfig?.signatureDataUrl || reqBatch.signatureSnapshot || "";
        view.companyName = reqBatch.companyName || view.companyName;
      }
      // หนังสือส่งตัวแนบรายชื่อเฉพาะนิสิตที่บริษัทตอบรับ (ไม่ใช่รายชื่อของหนังสือขอความอนุเคราะห์)
      view.dispatchLetterStudents = dspBatch ? dspBatch.students : view.letterStudents;
      view.dispatchLetterHeader = headerOf(dspBatch, view.dispatchLetterStudents);
      if (dspBatch) {
        view.dispatchLetterDocNo = dspBatch.docNo;
        view.dispatchLetterDate = dspBatch.letterDate;
        view.dispatchLetterRevisedAt = dspBatch.revisedAt || "";
        view.dispatchLetterSignatureSnapshot = state.academicConfig?.signatureDataUrl || dspBatch.signatureSnapshot || "";
      }
    }
    // หนังสือฉบับก่อนหน้าที่มีชื่อนิสิต (เช่น บริษัทเดิมที่ปฏิเสธ) — ยังดาวน์โหลดย้อนหลังได้
    const currentIds = new Set([wf?.requestLetterBatchId, wf?.dispatchLetterBatchId].filter(Boolean));
    // ฉบับที่เจ้าหน้าที่ยกเลิก (ออกผิด) แสดงในประวัติแต่ดาวน์โหลดไม่ได้ — กันนิสิตส่งฉบับผิดให้บริษัท (BR-45.1)
    view.pastLetters = batchesForStudent(state, student.id)
      .filter((b) => !currentIds.has(b.batchId))
      .map((b) =>
        b.cancelledAt
          ? {
              batchId: b.batchId,
              type: b.type,
              companyName: b.companyName,
              docNo: b.docNo,
              letterDate: b.letterDate,
              cancelled: true,
              cancelledAt: b.cancelledAt,
              cancelReason: b.cancelReason || "",
            }
          : {
              batchId: b.batchId,
              type: b.type,
              companyName: b.companyName,
              docNo: b.docNo,
              letterDate: b.letterDate,
              revisedAt: b.revisedAt || "",
              signatureSnapshot: state.academicConfig?.signatureDataUrl || b.signatureSnapshot || "",
              students: b.students,
              header: headerOf(b, b.students, false),
            }
      );
    // ยังไม่มีหนังสือฉบับใหม่ หลังเจ้าหน้าที่ยกเลิกฉบับเดิม → แจ้งในสถานะ "รอออกหนังสือ"
    if (wf && !wf.requestLetterIssued) {
      const cancelled = latestCancelledRequestBatch(state, student.id);
      const sameCompany = (a?: string | null, b?: string | null) =>
        (a || "").replace(/\s+/g, "").toLowerCase() === (b || "").replace(/\s+/g, "").toLowerCase();
      if (cancelled && sameCompany(cancelled.companyName, wf.companyName)) {
        view.cancelledRequestLetter = {
          docNo: cancelled.docNo,
          companyName: cancelled.companyName,
          cancelledAt: cancelled.cancelledAt,
          cancelReason: cancelled.cancelReason || "",
        };
      }
    }

    // ชั่วโมงอบรมที่ผ่านการตรวจยังไม่ครบ = ยังออกหนังสือส่งตัวไม่ได้ (SCRUM-168) — "" = ครบแล้ว
    view.dispatchHoursShortfall = trainingShortfallText(sumTrainingHours(student.trainingRecords));

    // วันสุดท้ายส่งแบบตอบรับ — เลยแล้วส่งเองไม่ได้ (SCRUM-191)
    view.acceptanceLock = acceptanceLockOf(student.internshipWindow, wf);
    // บริษัทเงียบเกิน 2 สัปดาห์ → เลือกหาที่ใหม่หรือรอต่อ (SCRUM-138)
    const focus = focusInternshipCompany(student.companies, chosenCompanyId(state.companyChoiceByStudent, student.id, student.companies));
    const silent = silentCompanyOf(focus, wf, todayYmdBangkok());
    view.silentCompany = silent ? { ...silent, afterText: silent.due ? await afterLeavingText(req, focus!.id) : "" } : null;

    // กำลังรอหนังสือ → บอกช่วงวันของรอบส่ง (SCRUM-140) · โหลดไม่ได้ = ไม่แสดงวัน
    const waitingFor = !wf?.requestLetterIssued ? "REQUEST" : wf.companyResponseStatus === "ACCEPTED" && !wf.dispatchLetterIssued ? "DISPATCH" : null;
    const term = student.internshipWindow?.term || "";
    if (waitingFor && term) {
      const rounds = await loadTermRounds([term]).catch((err) => (console.error("load letter rounds error:", err), null));
      view.letterRoundText = studentRoundText(rounds?.get(term), waitingFor, todayYmdBangkok());
    }
    res.json({ success: true, acceptance: view });
  } catch (err) {
    console.error("GET /api/student/acceptance-form error:", err);
    res.status(500).json({ success: false, message: "ดึงข้อมูลแบบตอบรับไม่สำเร็จ" });
  }
});

/** ตัวรับไฟล์แบบตอบรับ — ใช้ร่วมกับเจ้าหน้าที่กรอกแทน (src/api/staffFillRoutes.ts) */
export const acceptanceUpload = upload.single("file");

// 4.1 อัปโหลดแบบตอบรับจากสถานประกอบการ (ส่งต่อให้อาจารย์ที่ปรึกษาตรวจก่อน)
export async function submitStudentAcceptance(req: Request, res: Response) {
  try {
    const student = await prisma.student.findUnique({
      where: { userId: actingUserId(req) },
      include: { internshipWindow: { select: { acceptanceDeadline: true } } },
    });
    if (!student) {
      return res.status(400).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: "กรุณาเลือกไฟล์แบบตอบรับ (PDF หรือรูปภาพ)" });
    }

    const state = await loadSuperAdminState();
    const wfKey = String(student.id);
    const wf = state.docWorkflowMap[wfKey];
    if (!wf || !wf.requestLetterIssued) {
      return res.status(400).json({
        success: false,
        message: "ยังไม่มีการออกหนังสือขอความอนุเคราะห์ จึงยังอัปโหลดแบบตอบรับไม่ได้",
      });
    }
    if (wf.companyResponseStatus === "ACCEPTED") {
      return res.status(400).json({
        success: false,
        message: "เจ้าหน้าที่ยืนยันผลการตอบรับเรียบร้อยแล้ว หากต้องการแก้ไขกรุณาติดต่อเจ้าหน้าที่คณะ",
      });
    }
    if (pendingCourseAcceptance(wf)) {
      return res.status(400).json({
        success: false,
        message: "อาจารย์ประจำวิชาบันทึกผลจากบริษัทให้แล้ว ไม่ต้องอัปโหลดเอง — รอเจ้าหน้าที่ยืนยัน",
      });
    }
    // เลยวันสุดท้ายส่งแบบตอบรับ → นิสิตส่งเองไม่ได้ เจ้าหน้าที่กรอกแทนได้ (SCRUM-191)
    if (!onBehalfOf(req)) {
      const lock = acceptanceLockOf(student.internshipWindow, wf);
      if (lock.locked) return res.status(403).json({ success: false, deadlineLocked: true, message: lock.message });
    }

    const { buffer, originalname, mimetype } = req.file;
    let cleanFileName = originalname;
    try {
      const utf8Name = Buffer.from(originalname, "latin1").toString("utf8");
      if (!utf8Name.includes("\ufffd")) cleanFileName = utf8Name;
    } catch {
      // ignore
    }

    const fileUrl = await uploadToCloudinary(buffer, cleanFileName, "acceptance_forms");
    const ocr = await analyzeAcceptanceForm(buffer, cleanFileName, mimetype, fileUrl);

    // โหลด state ใหม่อีกครั้งหลังรอ OCR เพื่อไม่ทับการเปลี่ยนแปลงที่เกิดระหว่างนั้น
    const latest = await loadSuperAdminState();
    const current = latest.docWorkflowMap[wfKey] || wf;
    latest.docWorkflowMap[wfKey] = {
      ...current,
      companyResponseStatus: "WAITING_ADVISOR_APPROVAL",
      courseAcceptance: undefined,
      companyResponseFileName: cleanFileName,
      companyResponseFileUrl: fileUrl,
      companyResponseUploadedAt: new Date().toISOString(),
      companyResponseSubmittedByStudent: true,
      companyResponseOcr: ocr,
      advisorAcceptanceStatus: "PENDING",
      advisorAcceptanceNote: "",
      advisorAcceptanceReviewedAt: "",
    };
    await saveSuperAdminState(latest);

    const wasReturned = current.advisorAcceptanceStatus === "RETURNED"; // ฉบับแก้หลังอาจารย์ส่งกลับ (BR-41.1)
    await notifyAdvisorsOfStudents([student.id], (s) =>
      studentEventPayload(s, { type: "ACCEPTANCE_FORM_SUBMITTED", category: "document", priority: "HIGH", entityType: "DocWorkflow", link: "/advisor-dashboard?ws=acceptance",
        title: (wasReturned ? `${s.nameTh} ส่งแบบตอบรับฉบับแก้ไขแล้ว รอคุณตรวจ` : `${s.nameTh} ส่งแบบตอบรับจากบริษัท รอคุณอนุมัติ`) + onBehalfSuffix(req),
        message: `ไฟล์ ${cleanFileName}` })
    );

    const fillWarning = await recordStaffFill(req, "ACCEPTANCE", `${current.companyName || "-"} · ${cleanFileName}`);
    res.json({
      success: true,
      message: "อัปโหลดแบบตอบรับเรียบร้อยแล้ว ระบบได้ส่งเรื่องให้อาจารย์ที่ปรึกษาตรวจสอบก่อน" + fillWarning,
      acceptance: toStudentAcceptanceView(latest.docWorkflowMap[wfKey], latest, student),
    });
  } catch (err: any) {
    console.error("POST /api/student/acceptance-form error:", err);
    res.status(500).json({ success: false, message: "อัปโหลดแบบตอบรับไม่สำเร็จ: " + (err?.message || err) });
  }
}
router.post("/acceptance-form", acceptanceUpload, submitStudentAcceptance);

// ==========================================
// 5. Checklist แม่แบบและประเมินบริษัท
// ==========================================
export async function getStudentChecklistTemplate(req: Request, res: Response) {
  try {
    // แบบฟอร์มตามสาขาของนิสิต (ไม่มีแบบฟอร์มเฉพาะสาขา -> แบบฟอร์มกลาง) — src/utils/checklistForms.ts
    const me = await prisma.student.findUnique({ where: { userId: actingUserId(req) }, select: { major: true } });
    const formId = await getChecklistFormIdForMajor(me?.major);
    const activeVersion = formId
      ? await prisma.checklistVersion.findUnique({
          where: { id: formId },
          include: {
            sections: {
              orderBy: { order: "asc" },
              include: {
                items: {
                  where: { isActive: true },
                  orderBy: { order: "asc" },
                },
              },
            },
          },
        })
      : null;

    const sections = activeVersion ? activeVersion.sections : [];
    res.json({ success: true, version: activeVersion, sections });
  } catch (err) {
    console.error("GET /api/student/checklist-template error:", err);
    res.status(500).json({ success: false, message: "ดึงแบบฟอร์ม Checklist ไม่สำเร็จ" });
  }
}
router.get("/checklist-template", getStudentChecklistTemplate);

export async function getStudentCompanies(req: Request, res: Response) {
  try {
    const state = await loadSuperAdminState();
    const masterCompanies = state.companyMasterData.filter((c) => c.status !== "BLACKLIST");

    const student = await getStudentByUserId(actingUserId(req));
    if (!student) {
      return res.json({
        success: true,
        companies: [],
        masterCompanies,
        archivedCompanies: [],
        majorRule: null,
      });
    }

    const companies = await prisma.company.findMany({
      where: { studentId: student.id },
      orderBy: { createdAt: "asc" },
      include: {
        answers: true,
        submission: true,
      },
    });

    const archivedCompanies = state.archivedApplications.filter(
      (a) => a.studentId === student.id || a.studentCode === student.studentCode
    );
    const eligibility = await submittableWindows(req, student);

    const chosenId = chosenCompanyId(state.companyChoiceByStudent, student.id, companies);
    // ติดวิชาใน UP23 และที่ปรึกษายังไม่อนุญาต → ยื่นใหม่ / เลือกยื่นจริงไม่ได้ (Checklist ที่ยื่นไปแล้วยังดูและแก้ได้)
    const up23Gate = await up23ChecklistGate(student);
    const up23BlockReason = up23Gate.blocked ? up23Gate.message : "";
    // เลยวันปิดยื่น / ยังไม่เปิดรอบ → บอกตั้งแต่เปิดหน้า ไม่ต้องกรอกจนจบแล้วค่อยรู้ (SCRUM-189)
    const addBlockReason = addCompanyBlockReason(state, student, companies) || up23BlockReason || eligibility.closedMessage || null;
    // เลือกบริษัทฝึกงานที่ยื่นจริงได้: ยังไม่ออกหนังสือ + ไม่มีใบสมัครสหกิจค้าง (เลือกได้ทางเดียว · SCRUM-161/173)
    const activeCoopApp = await prisma.coopApplication.findFirst({
      where: { studentId: student.id, status: { notIn: COOP_FINAL_STATUSES } },
      select: { companyName: true },
    });
    const letterIssued = Boolean(state.docWorkflowMap[String(student.id)]?.requestLetterIssued);
    const chooseBlockReason = letterIssued
      ? "ออกหนังสือขอความอนุเคราะห์แล้ว จึงเปลี่ยนบริษัทที่ยื่นจริงไม่ได้ (ถ้าบริษัทปฏิเสธ ระบบจะปลดล็อกให้เลือกบริษัทที่พักไว้)"
      : activeCoopApp
      ? `คุณสมัครสหกิจ "${activeCoopApp.companyName}" อยู่ (เลือกได้ทางเดียว) — ไม่ผ่านหรือยกเลิกใบสมัครแล้วจึงเลือกบริษัทฝึกงานได้`
      : up23BlockReason;
    // ประกาศสหกิจที่เปิดรับ — ใช้เป็นรายชื่อบริษัทของ Checklist ประเภทสหกิจ (บริษัทสหกิจต้องมาจากประกาศเท่านั้น)
    const allCoopPostings = await prisma.coopPosting.findMany({
      select: {
        id: true, companyName: true, companyNameEn: true, province: true, address: true, isClosed: true, applyUntil: true,
        hrContactName: true, hrPhone: true, hrEmail: true,
        positions: { select: { title: true, seats: true }, orderBy: { sortOrder: "asc" } },
      },
      orderBy: { companyName: "asc" },
    });
    // ประกาศที่เปิดรับมาก่อน (บริษัทเดียวกันหลายจังหวัด → หน้าเว็บใช้ข้อความของประกาศที่เปิดรับ)
    allCoopPostings.sort((a, b) => Number(coopPostingStatus(b) === "OPEN") - Number(coopPostingStatus(a) === "OPEN"));
    // บริษัทในประกาศสหกิจ (รวมที่ปิดรับ) ยื่นเป็นฝึกงานไม่ได้ (BR-74.1) — หน้าเว็บใช้แสดงล็อก · API ตรวจซ้ำทุกครั้ง
    const coopLockedCompanies = allCoopPostings.map((p) => ({
      companyName: p.companyName,
      companyNameEn: p.companyNameEn || "",
      province: p.province || "",
      message: coopLockMessage(p),
    }));
    // Checklist ฝึกงานที่ยื่นไว้ก่อนแล้ว แต่บริษัทอยู่ในประกาศสหกิจ → เลือกยื่นจริงไม่ได้ (companyId → เหตุผล)
    const coopLockByCompanyId: Record<string, string> = {};
    for (const c of companies) {
      if (isCoopChecklist(c)) continue;
      const posting = findCoopPostingForCompany(allCoopPostings, c.name, state.companyMasterData);
      if (posting) coopLockByCompanyId[String(c.id)] = coopLockMessage(posting);
    }
    // + ประกาศของ Checklist ที่ยื่นไว้แล้ว (แม้ปิดรับ · isOpen = false) ให้หน้าแก้ไขแสดงตำแหน่งของประกาศได้
    // contact = ผู้ติดต่อ HR สำหรับเติมในฟอร์ม Checklist (ผู้ใช้ให้นิสิตเห็นได้ 25 ธ.ค. 2569 — แทน BR-71 เดิมที่เห็นเฉพาะเจ้าหน้าที่)
    const ownPostingIds = new Set(companies.filter(isCoopChecklist).map((c) => c.coopPostingId));
    const coopPostings = allCoopPostings
      .map((p) => ({
        id: p.id,
        companyName: p.companyName,
        companyNameEn: p.companyNameEn || "",
        province: p.province || "",
        address: p.address || "",
        isOpen: coopPostingStatus(p) === "OPEN",
        contact: coopPostingContact(p),
        positions: p.positions,
      }))
      .filter((p) => p.isOpen || ownPostingIds.has(p.id));

    res.json({
      success: true,
      // info = ข้อมูลบริษัท/ผู้ติดต่อของแต่ละบริษัท (ยื่น Checklist ได้หลายบริษัท — src/utils/multiCompany.ts)
      companies: withCompanyInfo(await withReviewerName(companies), state.companyInfoById, student.placement),
      masterCompanies,
      archivedCompanies,
      // ยื่น Checklist ได้หลายบริษัท แต่ยื่นจริงได้ 1 บริษัท
      needsCompanyChoice: needsCompanyChoice(companies, chosenId),
      chosenCompanyId: chosenId,
      // บริษัทฝึกงานที่พักไว้ (เลือกยื่นจริงบริษัทอื่นอยู่) — บริษัทที่ยื่นปฏิเสธ → กลับมาเลือกได้โดยไม่ต้องตรวจใหม่
      pausedCompanyIds: pausedInternshipCompanyIds(companies, chosenId),
      canChooseCompany: !chooseBlockReason,
      chooseCompanyBlockReason: chooseBlockReason,
      canAddCompany: !addBlockReason,
      addCompanyBlockReason: addBlockReason,
      coopPostings,
      coopLockedCompanies,
      coopLockByCompanyId,
      // บริษัทที่อาจารย์ที่ปรึกษาอนุญาตให้แก้ไขข้อมูลบริษัท/ผู้ติดต่อ หลัง Checklist อนุมัติแล้ว
      // ที่ปรึกษาแจ้งว่าจังหวัดผิด ให้นิสิตแก้ (SCRUM-193): companyId → จังหวัดที่กรอกไว้
      wrongProvinceByCompanyId: Object.fromEntries(
        companies
          .map((c) => [c.id, state.companyInfoEditUnlocks?.[String(c.id)]?.wrongProvince] as const)
          .filter(([, province]) => Boolean(province))
      ),
      infoEditUnlockedCompanyIds: companies
        .filter((c) => state.companyInfoEditUnlocks?.[String(c.id)])
        .map((c) => c.id),
      // รอบที่เปิดรับยื่นอยู่ตอนนี้ (1 รอบ = ผูกอัตโนมัติ / หลายรอบ = แสดง dropdown ให้เลือก)
      openInternshipWindows: eligibility.openWindows.map((w) => ({
        id: w.id,
        term: w.term,
        label: windowDisplayLabel(w),
        cohortCode: w.cohort.code,
        closeDate: w.closeDate ? w.closeDate.toISOString().slice(0, 10) : "",
        statusLabel: windowStatusLabel(w.status),
      })),
      assignedWindowId: student.internshipWindowId || null,
      isStraggler: eligibility.isStraggler,
      canSubmitChecklist: eligibility.openWindows.length > 0,
      lateWindowNote: activeChecklistCompanies(companies).length ? "" : eligibility.lateWindowNote,
      placement: student.placement || null,
      // ช่วงฝึกตามรอบออกฝึกที่ผูกไว้ (เจ้าหน้าที่กำหนด) — ใช้แสดง "ช่วงเวลาฝึกงาน" ในการ์ด Checklist
      windowPeriod: {
        internStartDate: student.internshipWindow?.internStartDate?.toISOString().slice(0, 10) || "",
        internEndDate: student.internshipWindow?.internEndDate?.toISOString().slice(0, 10) || "",
      },
    });
  } catch (err) {
    console.error("GET /api/student/companies error:", err);
    res.status(500).json({ success: false, message: "ดึงข้อมูลบริษัทไม่สำเร็จ" });
  }
}
router.get("/companies", getStudentCompanies);

// ย้าย Checklist บริษัทที่อาจารย์ที่ปรึกษาไม่อนุมัติ (REJECTED) เข้า Archive แบบเก็บข้อมูลครบ
// (ตำแหน่ง/ที่อยู่/ผู้ติดต่อ/คำตอบ Checklist) แล้วลบออกจากรายการปัจจุบัน เพื่อเริ่ม Checklist บริษัทใหม่
// หมายเหตุ: เรียก await saveSuperAdminState(state) เองหลังเรียกฟังก์ชันนี้
async function archiveRejectedChecklistCompany(
  state: SuperAdminState,
  student: StudentWithRelations,
  companyId: number
) {
  return archiveChecklistCompany(state, student, companyId, "ADVISOR_REJECTED");
}

const coopChecklistPostingSelect = {
  id: true, companyName: true, province: true, address: true, isClosed: true, applyUntil: true,
  hrContactName: true, hrPhone: true, hrEmail: true,
  positions: { select: { title: true } },
} as const;

const coopPositionError = (companyName: string) =>
  `กรุณาเลือกตำแหน่งที่ "${companyName}" ระบุไว้ในประกาศสหกิจ — ถ้าต้องการตำแหน่งอื่น ให้ติดต่อเจ้าหน้าที่ (Admin)`;

/**
 * แก้ไข Checklist สหกิจ: ตำแหน่งต้องอยู่ในประกาศ · เปลี่ยนจังหวัด = เปลี่ยนเป็นประกาศของบริษัทเดียวกันอีกจังหวัด
 * ประกาศถูกลบไปแล้ว = ไม่ตรวจ · ตำแหน่งเดิมที่ยื่นไว้ (ประกาศเดิม) ใช้ต่อได้
 */
async function resolveCoopChecklistEdit(
  company: { id: number; coopPostingId: number | null },
  siblings: { id: number; checklistStatus: string; coopPostingId: number | null }[],
  body: any,
  prevPosition: string,
  canSwitch: boolean
): Promise<{ error?: string; postingId?: number; companyName?: string; position?: string; locked?: ReturnType<typeof coopLockedInfo> }> {
  const current = company.coopPostingId
    ? await prisma.coopPosting.findUnique({ where: { id: company.coopPostingId }, select: coopChecklistPostingSelect })
    : null;
  if (!current) return {};
  let target = current;
  const wantedId = parseInt(String(body.coopPostingId || ""), 10);
  if (canSwitch && Number.isInteger(wantedId) && wantedId !== current.id) {
    const next = await prisma.coopPosting.findUnique({ where: { id: wantedId }, select: coopChecklistPostingSelect });
    if (!next || coopPostingKey(next.companyName) !== coopPostingKey(current.companyName)) {
      return { error: "เปลี่ยนได้เฉพาะจังหวัดของบริษัทเดิม — ถ้าต้องการบริษัทอื่น ให้ยื่น Checklist ใหม่" };
    }
    if (coopPostingStatus(next) !== "OPEN") return { error: `ประกาศสหกิจ "${next.companyName}" (${next.province || "ไม่ระบุจังหวัด"}) ปิดรับสมัครแล้ว` };
    if (siblings.some((c) => c.id !== company.id && c.checklistStatus !== "REJECTED" && c.coopPostingId === next.id)) {
      return { error: `คุณยื่น Checklist "${next.companyName}" (${next.province || "ไม่ระบุจังหวัด"}) อยู่แล้ว` };
    }
    target = next;
  }
  const sent = String(body.position ?? "").trim();
  const unchanged = target.id === current.id && (!sent || sent === prevPosition.trim());
  const position = matchCoopPosition(target.positions, sent);
  if (!position && !unchanged) return { error: coopPositionError(target.companyName) };
  return {
    postingId: target.id,
    companyName: target.companyName,
    position: position || sent,
    locked: coopLockedInfo(target),
  };
}

// บริษัทที่อยู่ในประกาศสหกิจ ยื่นเป็นฝึกงานไม่ได้ (BR-74.1) — คืนข้อความเหตุผล หรือ null = ยื่นได้
async function internshipCoopLockReason(state: SuperAdminState, companyName: string): Promise<string | null> {
  const postings = await prisma.coopPosting.findMany({
    select: { companyName: true, companyNameEn: true, isClosed: true, applyUntil: true },
  });
  const posting = findCoopPostingForCompany(postings, companyName, state.companyMasterData);
  return posting ? coopLockMessage(posting) : null;
}

// เก็บ Checklist บริษัทเข้า Archive แล้วลบออกจากรายการปัจจุบัน
// ADVISOR_REJECTED = อาจารย์ที่ปรึกษาไม่อนุมัติ (ต้องเป็น REJECTED) · CANCELLED = นิสิตเลือกยื่นจริงบริษัทอื่น
// NO_RESPONSE = บริษัทเงียบเกิน 2 สัปดาห์ (เก็บเลขที่หนังสือฉบับเดิมไว้ด้วย · SCRUM-138)
async function archiveChecklistCompany(
  state: SuperAdminState,
  student: StudentWithRelations,
  companyId: number,
  reason: "ADVISOR_REJECTED" | "CANCELLED" | "NO_RESPONSE",
  cancelNote = ""
) {
  const company = await prisma.company.findFirst({
    where: { id: companyId, studentId: student.id },
    include: { answers: { include: { checklistItem: true } } },
  });
  if (!company) return false;
  if (reason === "ADVISOR_REJECTED" && company.checklistStatus !== "REJECTED") return false;

  // ข้อมูลบริษัท/ผู้ติดต่อ: state.companyInfoById (หลายบริษัท) หรือ InternshipPlacement (ข้อมูลเก่า)
  const p = student.placement;
  const placementMatches = Boolean(p && placementIsFor(p, company));
  const info = companyInfoFor(state.companyInfoById, company, p);
  const wf = reason === "NO_RESPONSE" ? state.docWorkflowMap[String(student.id)] : undefined;

  state.archivedApplications.unshift({
    id: `ARCH-${Date.now().toString().slice(-6)}-${company.id}`,
    studentId: student.id,
    studentCode: student.studentCode,
    studentName: student.nameTh,
    major: student.major || "วิศวกรรมซอฟต์แวร์",
    companyName: company.name,
    position: info?.position || "-",
    companyAddress: info?.companyAddress || "-",
    province: info?.province || "-",
    contactPersonName: info?.contactPersonName || "-",
    phone: info?.companyPhone1 || "-",
    email: info?.companyEmail || "-",
    reason,
    ...(reason === "ADVISOR_REJECTED" && company.reviewedById ? { reviewedBy: (await reviewerNames([company.reviewedById])).get(company.reviewedById) || "" } : {}),
    ...(wf ? { requestLetterBatchId: wf.requestLetterBatchId || "", requestLetterDocNo: wf.requestLetterDocNo || "" } : {}),
    note:
      reason === "NO_RESPONSE"
        ? NO_RESPONSE_NOTE
        : reason === "CANCELLED"
        ? cancelNote || "นิสิตปิดคำขอนี้"
        : company.checklistNote || "อาจารย์ที่ปรึกษาไม่อนุมัติ Checklist (ปลดล็อกให้ยื่นบริษัทใหม่)",
    answers: company.answers.map((a) => ({
      itemId: a.checklistItemId,
      description: a.checklistItem?.description || "",
      checked: a.checked,
      detail: a.detail || "",
    })),
    archivedAt: new Date().toISOString(),
  });

  await prisma.companyChecklistAnswer.deleteMany({ where: { companyId: company.id } });
  await prisma.companySubmission.deleteMany({ where: { companyId: company.id } });
  await prisma.company.delete({ where: { id: company.id } });
  delete state.companyInfoById?.[String(company.id)];
  delete state.companyInfoEditUnlocks?.[String(company.id)];

  if (p && placementMatches) {
    // เหลือบริษัทฝึกงาน (รอผล/อนุมัติ) แห่งเดียว → ย้าย Placement ไปบริษัทนั้น · หลายแห่ง → ล้างไว้ รอนิสิตเลือกยื่นจริง
    const remaining = activeInternshipCompanies(
      await prisma.company.findMany({ where: { studentId: student.id }, orderBy: { createdAt: "asc" } })
    );
    const next = remaining.length === 1 ? remaining[0] : null;
    const nextInfo = next ? state.companyInfoById?.[String(next.id)] : null;
    if (next && nextInfo) {
      await prisma.internshipPlacement.update({
        where: { id: p.id },
        data: { ...nextInfo, companyId: next.id, companyNameTh: next.name, status: "PENDING", note: null, reviewedById: null, reviewedAt: null },
      });
      p.companyId = next.id;
      p.companyNameTh = next.name;
      return true;
    }
    await prisma.internshipPlacement.update({
      where: { id: p.id },
      data: {
        companyNameTh: null,
        position: null,
        companyAddress: null,
        province: null,
        contactPersonName: null,
        contactPersonPosition: null,
        companyPhone1: null,
        companyPhone2: null,
        companyEmail: null,
        companyId: null,
        latitude: null,
        longitude: null,
      },
    });
    p.companyId = null;
    p.companyNameTh = null;
  }
  return true;
}

// เหตุผลที่ยื่น Checklist บริษัทเพิ่มไม่ได้ (null = ยื่นเพิ่มได้)
function addCompanyBlockReason(
  state: SuperAdminState,
  student: { id: number },
  companies: Array<{ id: number; name: string; checklistStatus: string }>
): string | null {
  // ยื่น Checklist ได้ไม่จำกัด (SCRUM-161 · ผู้ใช้ 22 ธ.ค. 2569) — เลือกยื่นจริงแล้วยื่นเพิ่มได้ (เก็บไว้เป็นบริษัทสำรอง)
  // ปิดเมื่อได้หนังสือส่งตัวแล้ว (กำลังจะออกฝึก — ไม่มีเหตุให้ยื่นบริษัทอื่น)
  void companies;
  if (state.docWorkflowMap[String(student.id)]?.dispatchLetterIssued) {
    return "ได้หนังสือส่งตัวเข้าฝึกงานแล้ว จึงยื่น Checklist บริษัทอื่นเพิ่มไม่ได้";
  }
  return null;
}

// คิวงานเอกสารราชการของนิสิต เริ่มใหม่สำหรับบริษัทนี้ (ยังไม่ออกหนังสือ)
function resetDocWorkflowFor(
  state: SuperAdminState,
  student: { id: number; studentCode: string },
  companyName: string
) {
  state.docWorkflowMap[String(student.id)] = {
    studentId: student.id,
    studentCode: student.studentCode,
    companyName,
    requestLetterIssued: false,
    requestLetterDocNo: "",
    requestLetterDate: "",
    companyResponseStatus: "NOT_SENT",
    companyResponseFileName: "",
    companyResponseFileUrl: "",
    companyResponseUploadedAt: "",
    companyResponseSubmittedByStudent: false,
    companyResponseOcr: undefined,
    advisorAcceptanceStatus: "NONE",
    dispatchLetterIssued: false,
    isLocked: false,
  };
}

function cleanCoords(latitude: unknown, longitude: unknown): { latitude: number | null; longitude: number | null } {
  const c = parseCoords(latitude, longitude);
  return {
    latitude: typeof c.latitude === "number" ? c.latitude : null,
    longitude: typeof c.longitude === "number" ? c.longitude : null,
  };
}

function cleanCompanyInfo(body: any): CompanyInfo {
  const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  return {
    position: str(body?.position, 200),
    contactPersonName: str(body?.contactPersonName, 200),
    contactPersonPosition: str(body?.contactPersonPosition, 200),
    companyAddress: str(body?.companyAddress, 1000),
    province: str(body?.province, 100),
    companyPhone1: str(body?.companyPhone1, 50),
    companyPhone2: str(body?.companyPhone2, 50),
    companyEmail: str(body?.companyEmail, 200),
    ...cleanCoords(body?.latitude, body?.longitude),
  };
}

// นิสิตกด "ยื่นบริษัทใหม่" หลังอาจารย์ที่ปรึกษาไม่อนุมัติ Checklist → เก็บบริษัทเดิมเข้า Archive ทันที
router.post("/companies/:id/archive", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    }
    if (student.isDropped) {
      return res.status(403).json({ success: false, message: "บัญชีอยู่ในสถานะดรอป ไม่สามารถยื่นบริษัทใหม่ได้" });
    }
    const companyId = parseInt(req.params.id as string, 10);
    const state = await loadSuperAdminState();
    const archived = await archiveRejectedChecklistCompany(state, student, companyId);
    if (!archived) {
      return res.status(400).json({
        success: false,
        message: "เก็บเข้าประวัติได้เฉพาะ Checklist ที่อาจารย์ที่ปรึกษาไม่อนุมัติเท่านั้น",
      });
    }
    await saveSuperAdminState(state);
    res.json({ success: true, message: "เก็บบริษัทเดิมเข้าประวัติแล้ว กรุณากรอก Checklist บริษัทแห่งใหม่" });
  } catch (err: any) {
    console.error("POST /api/student/companies/:id/archive error:", err);
    res.status(500).json({ success: false, message: "เก็บเข้าประวัติไม่สำเร็จ: " + err.message });
  }
});

// นิสิตเลือกบริษัทฝึกงานที่ "ยื่นจริง" (ต้องอนุมัติ Checklist แล้ว) → บริษัทอื่นพักไว้ (ไม่ปิดทิ้ง · SCRUM-161)
// เปลี่ยนบริษัทที่ยื่นจริงได้จนกว่าจะออกหนังสือขอความอนุเคราะห์ · Checklist สหกิจยื่นจริงด้วยการส่งใบสมัครในแท็บสหกิจ
router.post("/companies/:id/choose", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    }
    if (student.isDropped) {
      return res.status(403).json({ success: false, message: "บัญชีอยู่ในสถานะดรอป ไม่สามารถเลือกบริษัทได้" });
    }
    if (student.notInterning) {
      return res.status(403).json({ success: false, message: NOT_INTERNING_SUBMIT_BLOCK_MESSAGE });
    }
    // ติดวิชาใน UP23 และที่ปรึกษายังไม่อนุญาต → เลือกยื่นจริงไม่ได้ · ยังไม่มีผล UP23 = ยื่น Checklist มาก่อนมีระบบ UP23 จึงไม่กัน
    const up23Gate = await up23ChecklistGate(student);
    if (up23Gate.blocked) {
      return res.status(403).json({ success: false, up23Blocked: true, message: up23Gate.message });
    }
    const companyId = parseInt(req.params.id as string, 10);
    const chosen = (student.companies || []).find((c) => c.id === companyId);
    if (!chosen) {
      return res.status(404).json({ success: false, message: "ไม่พบบริษัทนี้" });
    }
    if (chosen.checklistStatus !== "APPROVED") {
      return res.status(400).json({
        success: false,
        message: "เลือกยื่นจริงได้เฉพาะบริษัทที่อาจารย์ที่ปรึกษาอนุมัติ Checklist แล้ว",
      });
    }
    // Checklist สหกิจ: ยื่นจริง = ส่งใบสมัครในแท็บสหกิจ (ไม่ใช่ปุ่มนี้)
    if (isCoopChecklist(chosen)) {
      return res.status(400).json({ success: false, message: "Checklist นี้เป็นประเภทสหกิจศึกษา — ไปสมัครประกาศนี้ที่แท็บ \"สหกิจศึกษา\"" });
    }

    // เลือกได้ทางเดียว: มีใบสมัครสหกิจที่ยังไม่จบ -> เลือกบริษัทฝึกงานที่ยื่นจริงไม่ได้
    const activeCoop = await prisma.coopApplication.findFirst({
      where: { studentId: student.id, status: { notIn: COOP_FINAL_STATUSES } },
      select: { companyName: true },
    });
    if (activeCoop) {
      return res.status(400).json({
        success: false,
        message: `คุณสมัครสหกิจศึกษา "${activeCoop.companyName}" อยู่ (เลือกได้ทางเดียว: ฝึกงาน หรือ สหกิจ) — ถ้าไม่ผ่านการคัดเลือกหรือยกเลิกใบสมัครแล้ว จึงจะเลือกบริษัทฝึกงานที่ยื่นจริงได้`,
      });
    }

    const state = await loadSuperAdminState();
    const wfKey = String(student.id);
    if (state.docWorkflowMap[wfKey]?.requestLetterIssued) {
      return res.status(400).json({
        success: false,
        message: "ออกหนังสือขอความอนุเคราะห์แล้ว จึงเปลี่ยนบริษัทที่ยื่นจริงไม่ได้",
      });
    }
    // บริษัทอยู่ในประกาศสหกิจ → ยื่นจริงเป็นฝึกงานไม่ได้ (BR-74.1)
    const coopLock = await internshipCoopLockReason(state, chosen.name);
    if (coopLock) {
      return res.status(400).json({ success: false, coopLocked: true, message: coopLock });
    }

    // อ่านข้อมูลบริษัทที่เลือกก่อนปิดบริษัทอื่น (การปิดจะล้าง Placement ถ้าเป็นของบริษัทนั้น)
    const info = companyInfoFor(state.companyInfoById, chosen, student.placement);
    const samePlacement = Boolean(student.placement && placementIsFor(student.placement, chosen));

    // บริษัทอื่น "พักไว้" (ไม่ปิดทิ้ง · SCRUM-161 ผู้ใช้ 22 ธ.ค. 2569) — บริษัทที่เลือกปฏิเสธ → กลับมาเลือกได้โดยไม่ต้องตรวจใหม่
    const others = activeInternshipCompanies(student.companies).filter((c) => c.id !== chosen.id);

    // Placement + คิวเอกสาร = บริษัทที่เลือก
    const placementData = {
      companyId: chosen.id,
      companyNameTh: chosen.name,
      position: info?.position || student.placement?.position || null,
      contactPersonName: info?.contactPersonName || null,
      contactPersonPosition: info?.contactPersonPosition || null,
      companyAddress: info?.companyAddress || null,
      province: info?.province || null,
      companyPhone1: info?.companyPhone1 || null,
      companyPhone2: info?.companyPhone2 || null,
      companyEmail: info?.companyEmail || null,
      latitude: info?.latitude ?? null,
      longitude: info?.longitude ?? null,
    };
    if (student.placement) {
      await prisma.internshipPlacement.update({
        where: { id: student.placement.id },
        // เปลี่ยนเป็นบริษัทอื่น → สถานที่ฝึกต้องให้อาจารย์ประจำวิชาพิจารณาใหม่
        data: samePlacement ? placementData : { ...placementData, status: "PENDING", note: null, reviewedById: null, reviewedAt: null },
      });
    } else {
      await prisma.internshipPlacement.create({ data: { studentId: student.id, ...placementData, status: "PENDING" } });
    }
    const wf = state.docWorkflowMap[wfKey];
    if (wf) wf.companyName = chosen.name;
    else resetDocWorkflowFor(state, student, chosen.name);

    state.companyChoiceByStudent = state.companyChoiceByStudent || {};
    state.companyChoiceByStudent[wfKey] = { companyId: chosen.id, chosenAt: new Date().toISOString() };
    await saveSuperAdminState(state);

    if (others.length > 0) {
      await notifyAdvisorsOfStudents([student.id], (s) => ({
        type: "CHECKLIST_COMPANY_CHOSEN",
        category: "approval",
        priority: "LOW",
        title: `${s.nameTh} เลือกยื่นจริงกับ ${chosen.name}`,
        message: `พัก Checklist บริษัทอื่นไว้ ${others.length} แห่ง`,
        link: `/advisor-checklist-review?studentId=${s.id}&companyId=${chosen.id}`,
        entityType: "Company",
        entityId: chosen.id,
      }));
    }

    res.json({
      success: true,
      message: `เลือก "${chosen.name}" เป็นบริษัทที่ยื่นจริงแล้ว${others.length ? ` (พักบริษัทอื่นไว้ ${others.length} แห่ง — ถ้าบริษัทนี้ปฏิเสธ กลับมาเลือกได้)` : ""}`,
    });
  } catch (err: any) {
    console.error("POST /api/student/companies/:id/choose error:", err);
    res.status(500).json({ success: false, message: "เลือกบริษัทไม่สำเร็จ: " + err.message });
  }
});

/** หลังเลิกรอบริษัทเดิม นิสิตต้องทำอะไรต่อ — บอกก่อนกดยืนยัน (ปิดยื่นแล้วและไม่มีบริษัทสำรอง = ต้องไปหาเจ้าหน้าที่) */
async function afterLeavingText(req: Request, leavingId: number): Promise<string> {
  const student = (await getStudentByUserId(req.session.user!.id))!;
  const spare = activeInternshipCompanies(student.companies).filter((c) => c.id !== leavingId);
  if (spare.length === 1) return `ระบบจะย้ายไปดำเนินการ "${spare[0].name}" ที่ยื่น Checklist ไว้แล้ว`;
  if (spare.length) return `เลือกบริษัทที่ยื่น Checklist ไว้แล้ว ${spare.length} แห่ง หรือยื่นบริษัทใหม่`;
  const { openWindows } = await submittableWindows(req, student);
  return openWindows.length ? "จากนั้นยื่น Checklist บริษัทใหม่ได้เลย" : `ตอนนี้ปิดรับ Checklist แล้ว ถ้าหาที่ใหม่ต้อง${CONTACT_STAFF_TEXT}`;
}

// บริษัทเงียบเกิน 2 สัปดาห์: action = WAIT (รอต่อ) | NEW (หาที่ใหม่ — บริษัทเดิมเก็บเข้าประวัติ) · SCRUM-138 · BR-30.1
router.post("/silent-company", async (req: Request, res: Response) => {
  try {
    const action = req.body?.action;
    if (action !== "WAIT" && action !== "NEW") return res.status(400).json({ success: false, message: "กรุณาเลือกหาที่ใหม่หรือรอต่อ" });
    const base = await getStudentByUserId(req.session.user!.id);
    if (!base) return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    if (base.isDropped) return res.status(403).json({ success: false, message: "คุณถูกดรอป/ถอนออกจากรอบการฝึกงานแล้ว" });
    const state = await loadSuperAdminState();
    const wf = state.docWorkflowMap[String(base.id)];
    const company = focusInternshipCompany(base.companies, chosenCompanyId(state.companyChoiceByStudent, base.id, base.companies));
    const silent = silentCompanyOf(company, wf, todayYmdBangkok());
    const block = silentBlockReason(silent);
    if (block || !company || !silent) return res.status(400).json({ success: false, message: block });

    if (action === "WAIT") {
      wf.silentWaitAt = new Date().toISOString();
      await saveSuperAdminState(state);
      return res.json({ success: true, message: `บันทึกว่ารอ "${company.name}" ต่อแล้ว เปลี่ยนใจหาที่ใหม่ได้ทุกเมื่อ` });
    }

    const after = await afterLeavingText(req, company.id); // คิดก่อนลบบริษัทเดิม
    await archiveChecklistCompany(state, base, company.id, "NO_RESPONSE");
    resetDocWorkflowFor(state, base, NO_COMPANY_YET);
    await refocusAfterInternshipCompanyRemoved(state, base, base.placement?.id);
    await saveSuperAdminState(state);

    const detail = `${company.name} ไม่ตอบ ${silent.days} วันหลังได้หนังสือ (${wf.requestLetterDocNo || "-"})`;
    await notifyAdvisorsOfStudents([base.id], (s) =>
      studentEventPayload(s, { type: "COMPANY_NO_RESPONSE", category: "document", priority: "NORMAL", entityType: "DocWorkflow", title: `${s.nameTh} ขอหาที่ฝึกใหม่`, message: detail })
    );
    await notifyStaffUsers({
      type: "COMPANY_NO_RESPONSE", category: "document", priority: "NORMAL", title: `${base.nameTh} ขอหาที่ฝึกใหม่`, message: `${detail} · รหัส ${base.studentCode}`,
      link: "/admin-dashboard?ws=documents", entityType: "DocWorkflow", entityId: base.id,
    }, base.id);

    res.json({ success: true, message: `เก็บ "${company.name}" เข้าประวัติแล้ว\n${after}` });
  } catch (err) {
    console.error("POST /api/student/silent-company error:", err);
    res.status(500).json({ success: false, message: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" });
  }
});

/** นิสิตแก้จังหวัดของบริษัท → ลบ/ย้ายรายการ "รอตรวจ" ของจังหวัดเดิมที่ไม่มีใครใช้แล้ว (SCRUM-193) — true = state เปลี่ยน ผู้เรียกต้องบันทึก */
async function settlePendingBranch(
  state: SuperAdminState,
  name: string,
  from: string | null | undefined,
  to: string | null | undefined,
  address?: string | null
): Promise<boolean> {
  if (!from || !to || normProvince(from) === normProvince(to)) return false;
  return settlePendingAfterProvinceChange(state.companyMasterData, { name, from, to, address }, await allUsedCompanyBranches(state)) !== null;
}

// บันทึกบริษัทและคำตอบ Checklist (สร้างใหม่ หรือ บันทึกชุดข้อมูล — นโยบายยื่นได้ทีละ 1 บริษัท + Archive + Master Data Auto-suggest)
export async function createStudentCompany(req: Request, res: Response) {
  try {
    const student = await getStudentByUserId(actingUserId(req));
    if (!student) {
      return res.status(400).json({
        success: false,
        message: "กรุณากรอกข้อมูลส่วนตัวนิสิตก่อน",
      });
    }
    // ยังไม่ไปฝึกงานรอบนี้ (BR-58) — อาจารย์ประจำวิชาตั้งไว้ ยื่นสถานประกอบการไม่ได้
    if (student.notInterning) {
      return res.status(403).json({ success: false, message: NOT_INTERNING_SUBMIT_BLOCK_MESSAGE });
    }

    // ยังไม่ตรวจสอบโครงสร้างหลักสูตร (UP23) ในรอบนี้ / ติดวิชาและที่ปรึกษายังไม่อนุญาต → ยื่น Checklist ไม่ได้ (SCRUM-159)
    if (await up23ChecklistGateResponse(res, student)) return;

    // Checklist ฝึกงาน/สหกิจมีพร้อมกันได้ — "เลือกได้ทางเดียว" ล็อกตอนยื่นจริง (เลือกบริษัทฝึกงาน / ส่งใบสมัครสหกิจ · SCRUM-173)

    const state = await loadSuperAdminState();
    // ตรวจรอบออกฝึก (รุ่น + สาขา): ต้องมีรอบที่ปลดล็อกและอยู่ในช่วงเปิดยื่น (หรือเปิดต่อพิเศษ)
    const eligibility = await submittableWindows(req, student);
    if (eligibility.openWindows.length === 0) {
      return res.status(400).json({ success: false, message: eligibility.closedMessage });
    }
    // ผูกรอบออกฝึก: เปิดรอบเดียว = อัตโนมัติ / หลายรอบ = นิสิตต้องเลือก
    const resolvedWindow = resolveSubmissionWindow(
      eligibility.openWindows,
      req.body.internshipWindowId,
      student.internshipWindowId
    );
    if (!resolvedWindow.window) {
      return res.status(400).json({ success: false, message: resolvedWindow.error, needWindowSelection: true });
    }

    // CV และชั่วโมงอบรมไม่ล็อกการยื่น Checklist (CV: ผู้ใช้ 22 ธ.ค. 2569 · ชั่วโมง: มติ 2 ธ.ค. 2569) — แสดงสถานะอย่างเดียว
    // ด่านที่เหลือก่อนยื่น Checklist ใบแรก = ตรวจสอบโครงสร้างหลักสูตร (UP23) ด้านบน

    // ยื่น Checklist ได้ไม่จำกัด แต่ยื่นจริงได้ทีละ 1 ที่ — ยื่นเพิ่มไม่ได้เมื่อได้หนังสือส่งตัวแล้ว (src/utils/multiCompany.ts)
    // หากบริษัทเดิมไม่ผ่าน (REJECTED) จะถูกย้ายเข้า Archive อัตโนมัติ
    const existingCompanies = await prisma.company.findMany({
      where: { studentId: student.id },
    });

    const blockReason = addCompanyBlockReason(state, student, existingCompanies);
    if (blockReason) {
      return res.status(400).json({ success: false, message: blockReason });
    }

    const {
      name,
      answers,
      position,
      contactPersonName,
      contactPersonPosition,
      companyAddress,
      province,
      companyPhone1,
      companyPhone2,
      companyEmail,
      latitude,
      longitude,
    } = req.body;
    // ประเภท Checklist (SCRUM-173): สหกิจ = บริษัทต้องมาจากประกาศสหกิจของเจ้าหน้าที่ (ชื่อ/ที่อยู่ใช้ตามประกาศ)
    const programType = normalizeProgramType(req.body.programType);
    const isCoop = programType === "COOP";
    let coopPosting: { id: number; companyName: string; province: string | null; address: string | null } | null = null;
    let coopLocked: ReturnType<typeof coopLockedInfo> = {};
    let coopPosition: string | null = null;
    if (isCoop) {
      const postingId = parseInt(String(req.body.coopPostingId || ""), 10);
      const posting = Number.isInteger(postingId)
        ? await prisma.coopPosting.findUnique({
            where: { id: postingId },
            select: coopChecklistPostingSelect,
          })
        : null;
      if (!posting) {
        return res.status(400).json({ success: false, message: "Checklist สหกิจต้องเลือกบริษัทจากประกาศสหกิจศึกษาของเจ้าหน้าที่" });
      }
      if (coopPostingStatus(posting) !== "OPEN") {
        return res.status(400).json({ success: false, message: `ประกาศสหกิจ "${posting.companyName}" ปิดรับสมัครแล้ว` });
      }
      // ตำแหน่งต้องเป็นตำแหน่งที่ประกาศระบุไว้เท่านั้น
      coopPosition = matchCoopPosition(posting.positions, position);
      if (!coopPosition) {
        return res.status(400).json({ success: false, message: coopPositionError(posting.companyName) });
      }
      coopPosting = posting;
      coopLocked = coopLockedInfo(posting);
    }
    if (!isCoop && (!name || !name.trim())) {
      return res.status(400).json({ success: false, message: "กรุณาระบุชื่อบริษัท" });
    }
    // ฝึกงาน: บริษัทที่อยู่ในประกาศสหกิจยื่นไม่ได้ — แจ้งให้นิสิตเลือกเอง ไม่สลับประเภทให้ (BR-74.1)
    if (!isCoop) {
      const coopLock = await internshipCoopLockReason(state, name);
      if (coopLock) {
        return res.status(400).json({ success: false, coopLocked: true, message: coopLock });
      }
    }

    const cleanName = coopPosting ? coopPosting.companyName.trim() : name.trim();
    const norm = cleanName.replace(/\s+/g, "").toLowerCase();
    // ยื่นบริษัทเดียวกันซ้ำไม่ได้ (บริษัทที่ยังรอผล/อนุมัติอยู่)
    // สหกิจ: ชื่อเดียวกันคนละจังหวัด = คนละประกาศ ยื่นแยกได้
    const duplicate = activeChecklistCompanies(existingCompanies).find((c) =>
      coopPosting && c.coopPostingId
        ? c.coopPostingId === coopPosting.id
        : c.name.replace(/\s+/g, "").toLowerCase() === norm
    );
    if (duplicate) {
      return res.status(400).json({
        success: false,
        message: `คุณยื่น Checklist บริษัท "${duplicate.name}" อยู่แล้ว — แก้ไขข้อมูลจากรายการบริษัทเดิมแทน`,
      });
    }

    // หากมีบริษัทที่ถูก REJECTED ค้างอยู่ ให้ย้ายเข้า Archive แบบย่อและเคลียร์เพื่อให้ยื่นบริษัทใหม่ได้
    // (ทำหลังตรวจข้อมูลครบแล้ว — ถ้าตอบ 400 ก่อนหน้านี้ จะไม่ลบบริษัทโดยไม่ได้บันทึกประวัติ)
    const rejectedCompanies = existingCompanies.filter((c) => c.checklistStatus === "REJECTED");
    for (const rej of rejectedCompanies) {
      await archiveRejectedChecklistCompany(state, student, rej.id);
    }
    // จับคู่ฐานข้อมูลกลางด้วย "ชื่อ + จังหวัด" — ชื่อเดียวกันคนละจังหวัด = อีกสาขา (บริษัทใหม่ รออาจารย์ที่ปรึกษาตรวจ) · SCRUM-164
    // สหกิจ: ใช้ชื่อตามประกาศ ไม่เพิ่มเข้าฐานข้อมูลบริษัทกลาง (เจ้าหน้าที่ดูแลประกาศเอง)
    const matchedMaster = isCoop ? undefined : findMasterCompanyBranch(state.companyMasterData, cleanName, province);

    if (!matchedMaster && !isCoop) {
      state.companyMasterData.unshift({
        id: `COMP-NEW-${Date.now().toString().slice(-5)}`,
        nameTh: cleanName,
        nameEn: "-",
        province: province || "รอระบุจังหวัด",
        address: companyAddress || "รอตรวจสอบที่อยู่",
        hrContactName: contactPersonName || "-",
        hrPhone: companyPhone1 || "-",
        hrEmail: companyEmail || "-",
        recommendedPositions: position || "นิสิตฝึกงาน / สหกิจศึกษา",
        status: "PENDING_REVIEW",
        submittedByStudentCode: student.studentCode,
        submittedByStudentName: student.nameTh,
        createdAt: new Date().toISOString(),
      });
    }

    // สร้างหรืออัปเดตข้อมูลสถานที่ฝึกงาน (InternshipPlacement) ให้ตรงกับที่นิสิตกรอกใน Checklist
    const finalCompName = matchedMaster ? matchedMaster.nameTh : cleanName;
    // สหกิจ: ช่องที่ประกาศมีข้อมูลล็อกตามประกาศ (ไม่ใช้ค่าที่ส่งมา)
    const finalAddress = coopLocked.companyAddress || companyAddress || matchedMaster?.address || "รอระบุที่อยู่";
    const finalProvince = coopLocked.province || province || matchedMaster?.province || "รอระบุจังหวัด";
    const finalContact = coopLocked.contactPersonName || contactPersonName || matchedMaster?.hrContactName || "ฝ่ายทรัพยากรบุคคล (HR)";
    const finalContactPos = contactPersonPosition || "ผู้จัดการฝ่ายบุคคล";
    const finalPhone = coopLocked.companyPhone1 || companyPhone1 || matchedMaster?.hrPhone || "-";
    const finalPhone2 = coopLocked.companyPhone2 || companyPhone2 || "-";
    const finalEmail = coopLocked.companyEmail || companyEmail || matchedMaster?.hrEmail || "-";
    const finalPosition = coopPosition || position || "Software Developer";

    // Placement / คิวเอกสาร = บริษัทฝึกงานที่กำลังโฟกัส: มีบริษัทฝึกงานอื่นที่ยังรอผล/อนุมัติอยู่ → คงไว้เป็นบริษัทเดิม
    // (นิสิตกด "เลือกบริษัทนี้ยื่นจริง" แล้วจึงย้ายไปบริษัทที่เลือก — POST /companies/:id/choose)
    // Checklist สหกิจไม่แตะ Placement / คิวหนังสือ (สหกิจเดินผ่านใบสมัครในแท็บสหกิจ)
    const touchPlacement = !isCoop && activeInternshipCompanies(existingCompanies).length === 0;
    if (!touchPlacement) {
      // ไม่แตะ Placement / คิวเอกสารของบริษัทเดิม
    } else if (student.placement) {
      await prisma.internshipPlacement.update({
        where: { id: student.placement.id },
        data: {
          companyNameTh: finalCompName,
          position: finalPosition,
          contactPersonName: finalContact,
          contactPersonPosition: finalContactPos,
          companyAddress: finalAddress,
          province: finalProvince,
          companyPhone1: finalPhone,
          companyPhone2: finalPhone2,
          companyEmail: finalEmail,
          ...parseCoords(latitude, longitude),
          status: "PENDING",
        },
      });
    } else {
      await prisma.internshipPlacement.create({
        data: {
          studentId: student.id,
          companyNameTh: finalCompName,
          position: finalPosition,
          contactPersonName: finalContact,
          contactPersonPosition: finalContactPos,
          companyAddress: finalAddress,
          province: finalProvince,
          companyPhone1: finalPhone,
          companyPhone2: finalPhone2,
          companyEmail: finalEmail,
          ...parseCoords(latitude, longitude),
          status: "PENDING",
        },
      });
    }

    // รีเซ็ตคิวงานเอกสารให้พร้อมสำหรับบริษัทใหม่
    if (touchPlacement) resetDocWorkflowFor(state, student, finalCompName);
    await saveSuperAdminState(state);

    // สร้างบริษัทใหม่
    // ผูกแบบฟอร์มตามสาขาของนิสิต ณ วันที่ยื่น (แก้แบบฟอร์มภายหลังไม่กระทบ Checklist ที่ยื่นแล้ว)
    const formId = await getChecklistFormIdForMajor(student.major);
    const company = await prisma.company.create({
      data: {
        studentId: student.id,
        name: matchedMaster ? matchedMaster.nameTh : cleanName,
        programType,
        coopPostingId: coopPosting?.id ?? null,
        checklistVersionId: formId ?? 1,
        checklistStatus: "PENDING",
        submission: {
          create: {
            status: "NOT_SUBMITTED",
          },
        },
      },
    });

    // ข้อมูลบริษัท/ผู้ติดต่อของบริษัทนี้ (แยกต่อบริษัท) + ผูก Placement กับบริษัทล่าสุดที่ยื่น
    const infoState = await loadSuperAdminState();
    infoState.companyInfoById = infoState.companyInfoById || {};
    infoState.companyInfoById[String(company.id)] = {
      position: finalPosition,
      contactPersonName: finalContact,
      contactPersonPosition: finalContactPos,
      companyAddress: finalAddress,
      province: finalProvince,
      companyPhone1: finalPhone,
      companyPhone2: finalPhone2,
      companyEmail: finalEmail,
      ...cleanCoords(latitude, longitude),
    };
    await saveSuperAdminState(infoState);
    if (touchPlacement) {
      await prisma.internshipPlacement.update({
        where: { studentId: student.id },
        data: { companyId: company.id },
      });
    }

    // ถ้ามีคำตอบ checklist ส่งมาด้วย ให้บันทึกคำตอบ
    if (Array.isArray(answers) && answers.length > 0) {
      for (const ans of answers) {
        if (ans.checklistItemId) {
          await prisma.companyChecklistAnswer.create({
            data: {
              companyId: company.id,
              checklistItemId: parseInt(ans.checklistItemId, 10),
              checked: Boolean(ans.checked),
              detail: ans.detail ? String(ans.detail).trim() : null,
            },
          });
        }
      }
    }

    const createdCompany = await prisma.company.findUnique({
      where: { id: company.id },
      include: { answers: true, submission: true },
    });

    await prisma.student.update({
      where: { id: student.id },
      data: { internshipWindowId: resolvedWindow.window.id },
    });

    await notifyAdvisorsOfStudents([student.id], (s) => ({
      type: "CHECKLIST_SUBMITTED",
      category: "approval",
      title: `${s.nameTh} ยื่น Checklist ${isCoop ? "สหกิจศึกษา" : "บริษัทใหม่"} รอคุณตรวจ${onBehalfSuffix(req)}`,
      message: `${finalCompName} · ตำแหน่ง ${finalPosition}`,
      link: `/advisor-checklist-review?studentId=${s.id}&companyId=${company.id}`,
      entityType: "Company",
      entityId: company.id,
    }));
    await notifyCourseAdminsForStudents([student.id], (s) => ({
      type: "PLACEMENT_SUBMITTED",
      category: "approval",
      priority: "LOW",
      title: `${s.nameTh} ยื่น${isCoop ? " Checklist สหกิจ" : "สถานที่ฝึกงานใหม่"}${onBehalfSuffix(req)}`,
      message: `${finalCompName} (${finalProvince}) · รอบ ${windowDisplayLabel(resolvedWindow.window!)}${matchedMaster ? "" : " · บริษัทยังไม่อยู่ในฐานข้อมูลกลาง"}`,
      link: `/admin-student-detail?id=${s.id}`,
      entityType: "InternshipPlacement",
      entityId: s.id,
    }));

    const fillWarning = await recordStaffFill(req, "CHECKLIST", finalCompName, company.id);
    res.json({
      success: true,
      message: `บันทึกข้อมูลบริษัทและ Checklist ${CHECKLIST_PROGRAM_LABEL[programType]} เรียบร้อยแล้ว (รอบออกฝึก ${windowDisplayLabel(resolvedWindow.window)})${isCoop ? " — อาจารย์ที่ปรึกษาอนุมัติแล้ว สมัครประกาศนี้ได้ที่แท็บสหกิจศึกษา" : ""}` + fillWarning,
      company: createdCompany,
      internshipWindowId: resolvedWindow.window.id,
    });
  } catch (err: any) {
    console.error("POST /api/student/companies error:", err);
    res.status(500).json({ success: false, message: "บันทึกไม่สำเร็จ: " + err.message });
  }
}
router.post("/companies", createStudentCompany);

// แก้ไขชื่อบริษัทและคำตอบ Checklist
router.put("/companies/:id", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    }
    const companyId = parseInt(req.params.id as string, 10);
    const {
      name,
      answers,
      position,
      contactPersonName,
      contactPersonPosition,
      companyAddress,
      province,
      companyPhone1,
      companyPhone2,
      companyEmail,
      latitude,
      longitude,
    } = req.body;

    const company = await prisma.company.findFirst({
      where: { id: companyId, studentId: student.id },
    });

    if (!company) {
      return res.status(404).json({ success: false, message: "ไม่พบบริษัทนี้" });
    }

    if (company.checklistStatus === "APPROVED") {
      // อาจารย์ที่ปรึกษากดอนุญาตให้แก้ไข → แก้ได้เฉพาะข้อมูลบริษัท/ผู้ติดต่อ (ไม่แก้ชื่อบริษัท/คำตอบ Checklist)
      const editState = await loadSuperAdminState();
      const unlockKey = String(company.id);
      if (!editState.companyInfoEditUnlocks?.[unlockKey]) {
        return res.status(400).json({
          success: false,
          message: "อาจารย์ที่ปรึกษาอนุมัติ Checklist แล้ว ไม่สามารถแก้ไขข้อมูลได้ (ติดต่ออาจารย์ที่ปรึกษาเพื่อขอแก้ไข)",
        });
      }
      const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");
      const infoData = {
        position: clean(position),
        contactPersonName: clean(contactPersonName),
        contactPersonPosition: clean(contactPersonPosition),
        companyAddress: clean(companyAddress),
        province: clean(province),
        companyPhone1: clean(companyPhone1),
        companyPhone2: clean(companyPhone2),
        companyEmail: clean(companyEmail),
        ...parseCoords(latitude, longitude),
      };
      if (!infoData.position || !infoData.companyAddress || !infoData.province) {
        return res.status(400).json({ success: false, message: "กรุณากรอกตำแหน่ง ที่อยู่ และจังหวัดให้ครบ" });
      }
      const prevInfo = companyInfoFor(editState.companyInfoById, company, student.placement);
      if (isCoopChecklist(company)) {
        // อนุมัติแล้ว: เปลี่ยนตำแหน่งได้เฉพาะในประกาศเดิม เปลี่ยนจังหวัดไม่ได้
        const coopEdit = await resolveCoopChecklistEdit(company, student.companies || [], req.body, prevInfo?.position || "", false);
        if (coopEdit.error) return res.status(400).json({ success: false, message: coopEdit.error });
        if (coopEdit.position) infoData.position = coopEdit.position;
        Object.assign(infoData, coopEdit.locked);
      }
      editState.companyInfoById = editState.companyInfoById || {};
      editState.companyInfoById[unlockKey] = {
        ...infoData,
        latitude: infoData.latitude !== undefined ? infoData.latitude : prevInfo?.latitude ?? null,
        longitude: infoData.longitude !== undefined ? infoData.longitude : prevInfo?.longitude ?? null,
      };
      // Placement เก็บข้อมูลบริษัทที่กำลังโฟกัส → อัปเดตเฉพาะเมื่อเป็นบริษัทนี้
      if (student.placement && placementIsFor(student.placement, company)) {
        await prisma.internshipPlacement.update({
          where: { id: student.placement.id },
          data: { ...infoData, companyNameTh: company.name, companyId: company.id },
        });
      } else if (!student.placement) {
        await prisma.internshipPlacement.create({
          data: { studentId: student.id, ...infoData, companyNameTh: company.name, companyId: company.id, status: "PENDING" },
        });
      }
      delete editState.companyInfoEditUnlocks![unlockKey];
      if (!isCoopChecklist(company)) await settlePendingBranch(editState, company.name, prevInfo?.province, infoData.province, infoData.companyAddress);
      await saveSuperAdminState(editState);

      const unchanged = await prisma.company.findUnique({
        where: { id: companyId },
        include: { answers: true, submission: true },
      });
      return res.json({
        success: true,
        message: "บันทึกการแก้ไขข้อมูลบริษัท/ผู้ติดต่อเรียบร้อยแล้ว (Checklist ยังคงสถานะอนุมัติ)",
        company: unchanged,
      });
    }

    // Checklist สหกิจ: ตำแหน่งตามประกาศ + เปลี่ยนจังหวัด (ประกาศของบริษัทเดียวกัน) ได้ก่อนอนุมัติ
    let coopSwitched = false;
    if (isCoopChecklist(company)) {
      const prevInfo = companyInfoFor((await loadSuperAdminState()).companyInfoById, company, student.placement);
      const coopEdit = await resolveCoopChecklistEdit(company, student.companies || [], req.body, prevInfo?.position || "", true);
      if (coopEdit.error) return res.status(400).json({ success: false, message: coopEdit.error });
      if (coopEdit.position) req.body.position = coopEdit.position;
      Object.assign(req.body, coopEdit.locked);
      if (coopEdit.postingId && coopEdit.postingId !== company.coopPostingId) {
        coopSwitched = true;
        await prisma.company.update({
          where: { id: companyId },
          data: { coopPostingId: coopEdit.postingId, name: coopEdit.companyName!.trim() },
        });
      }
    }

    // อัปเดตชื่อบริษัท (Checklist สหกิจ: ชื่อตามประกาศ แก้ไม่ได้)
    if (name && name.trim() && !isCoopChecklist(company)) {
      // เปลี่ยนชื่อเป็นบริษัทในประกาศสหกิจไม่ได้ (BR-74.1) · ชื่อเดิมที่ยื่นไว้ก่อนมีประกาศ ยังแก้ข้อมูลอื่นได้
      if (coopLockKey(name) !== coopLockKey(company.name)) {
        const coopLock = await internshipCoopLockReason(await loadSuperAdminState(), name);
        if (coopLock) {
          return res.status(400).json({ success: false, coopLocked: true, message: coopLock });
        }
      }
      await prisma.company.update({
        where: { id: companyId },
        data: { name: name.trim() },
      });
    }

    // ข้อมูลบริษัท/ผู้ติดต่อของบริษัทนี้ (แยกต่อบริษัท — src/utils/multiCompany.ts)
    // Checklist สหกิจไม่แตะ Placement (Placement = บริษัทฝึกงานที่กำลังโฟกัส)
    const placementForThis = !isCoopChecklist(company) && (!student.placement || placementIsFor(student.placement, company));
    let provinceBefore = "";
    if (position || companyAddress || contactPersonName || province || companyPhone1) {
      const infoState = await loadSuperAdminState();
      const prev = companyInfoFor(infoState.companyInfoById, company, student.placement);
      const sent = cleanCompanyInfo(req.body);
      // ช่องที่ส่งมาว่าง = คงค่าเดิม · ยกเว้นเปลี่ยนจังหวัดสหกิจ (ข้อมูลเดิมเป็นของอีกสาขา)
      const keep = (k: keyof CompanyInfo) => ((sent as any)[k] ? (sent as any)[k] : coopSwitched ? "" : (prev as any)?.[k] ?? "");
      const coordsSent = latitude !== undefined || longitude !== undefined;
      infoState.companyInfoById = infoState.companyInfoById || {};
      infoState.companyInfoById[String(company.id)] = {
        position: keep("position"),
        contactPersonName: keep("contactPersonName"),
        contactPersonPosition: keep("contactPersonPosition"),
        companyAddress: keep("companyAddress"),
        province: keep("province"),
        companyPhone1: keep("companyPhone1"),
        companyPhone2: keep("companyPhone2"),
        companyEmail: keep("companyEmail"),
        latitude: coordsSent ? sent.latitude : prev?.latitude ?? null,
        longitude: coordsSent ? sent.longitude : prev?.longitude ?? null,
      };
      // แก้จังหวัดแล้ว → เลิกคำขอ "จังหวัดผิด" ของที่ปรึกษา (SCRUM-193)
      if (infoState.companyInfoEditUnlocks?.[String(company.id)]?.wrongProvince) delete infoState.companyInfoEditUnlocks[String(company.id)];
      await saveSuperAdminState(infoState);
      provinceBefore = prev?.province || "";
    }

    // อัปเดตข้อมูลสถานที่ฝึกงาน (InternshipPlacement) ถ้ามีส่งมา — เฉพาะเมื่อ Placement เป็นของบริษัทนี้
    if (placementForThis && (position || companyAddress || contactPersonName || province || companyPhone1)) {
      const placementData: any = {};
      if (name && name.trim()) placementData.companyNameTh = name.trim();
      if (position) placementData.position = position;
      if (contactPersonName) placementData.contactPersonName = contactPersonName;
      if (contactPersonPosition) placementData.contactPersonPosition = contactPersonPosition;
      if (companyAddress) placementData.companyAddress = companyAddress;
      if (province) placementData.province = province;
      if (companyPhone1) placementData.companyPhone1 = companyPhone1;
      if (companyPhone2) placementData.companyPhone2 = companyPhone2;
      if (companyEmail) placementData.companyEmail = companyEmail;
      Object.assign(placementData, parseCoords(latitude, longitude));
      placementData.companyId = company.id;

      if (student.placement) {
        await prisma.internshipPlacement.update({
          where: { id: student.placement.id },
          data: placementData,
        });
      } else {
        await prisma.internshipPlacement.create({
          data: {
            studentId: student.id,
            companyId: company.id,
            companyNameTh: name?.trim() || "สถานประกอบการ",
            position: position || "Software Developer",
            contactPersonName: contactPersonName || "ฝ่ายทรัพยากรบุคคล (HR)",
            contactPersonPosition: contactPersonPosition || "-",
            companyAddress: companyAddress || "-",
            province: province || "-",
            companyPhone1: companyPhone1 || "-",
            companyPhone2: companyPhone2 || "-",
            companyEmail: companyEmail || "-",
            ...parseCoords(latitude, longitude),
            status: "PENDING",
          },
        });
      }
    }

    // แก้จังหวัด → จัดรายการรอตรวจของจังหวัดเดิม ไม่ให้ค้าง (หลังบันทึก Placement แล้ว)
    if (!isCoopChecklist(company) && provinceBefore && province) {
      const branchState = await loadSuperAdminState();
      if (await settlePendingBranch(branchState, name?.trim() || company.name, provinceBefore, province, companyAddress)) await saveSuperAdminState(branchState);
    }

    // อัปเดตคำตอบ checklist
    if (Array.isArray(answers)) {
      for (const ans of answers) {
        if (ans.checklistItemId) {
          await prisma.companyChecklistAnswer.upsert({
            where: {
              companyId_checklistItemId: {
                companyId,
                checklistItemId: parseInt(ans.checklistItemId, 10),
              },
            },
            update: {
              checked: Boolean(ans.checked),
              detail: ans.detail ? String(ans.detail).trim() : null,
            },
            create: {
              companyId,
              checklistItemId: parseInt(ans.checklistItemId, 10),
              checked: Boolean(ans.checked),
              detail: ans.detail ? String(ans.detail).trim() : null,
            },
          });
        }
      }
    }

    // อัปเดตรอบออกฝึก (ถ้ามีรอบเปิดอยู่) — ไม่บังคับตอนแก้ไข เพื่อไม่ให้แก้ Checklist เดิมไม่ได้เมื่อรอบปิดไปแล้ว
    const editEligibility = await getStudentWindowEligibility(student);
    const editWindow = resolveSubmissionWindow(
      editEligibility.openWindows,
      req.body.internshipWindowId,
      student.internshipWindowId
    ).window;
    if (editWindow && editWindow.id !== student.internshipWindowId) {
      await prisma.student.update({ where: { id: student.id }, data: { internshipWindowId: editWindow.id } });
    }

    const updatedCompany = await prisma.company.findUnique({
      where: { id: companyId },
      include: { answers: true, submission: true },
    });

    res.json({
      success: true,
      message: "อัปเดตข้อมูล Checklist สำเร็จ",
      company: updatedCompany,
    });
  } catch (err) {
    console.error("PUT /api/student/companies/:id error:", err);
    res.status(500).json({ success: false, message: "อัปเดตไม่สำเร็จ" });
  }
});

// ==========================================
// 6. สถานะการยื่น (Submission Status)
//    (แสดงเฉพาะบริษัทที่ checklistStatus === 'APPROVED')
// ==========================================
router.get("/submissions", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.json({ success: true, approvedCompanies: [] });
    }

    // ยื่น Checklist ฝึกงานหลายบริษัทและยังไม่เลือกบริษัทที่ยื่นจริง → ยังไม่เข้าขั้นสถานะการยื่น
    const chosenId = chosenCompanyId((await loadSuperAdminState()).companyChoiceByStudent, student.id, student.companies);
    if (needsCompanyChoice(student.companies, chosenId)) {
      return res.json({ success: true, approvedCompanies: [], awaitingCompanyChoice: true });
    }

    // เฉพาะบริษัทฝึกงานที่กำลังดำเนินการ (อนุมัติแล้ว) — บริษัทที่พักไว้ / Checklist สหกิจ ไม่อยู่ในขั้นนี้
    const focus = focusInternshipCompany(student.companies, chosenId);
    const approvedCompanies = focus && focus.checklistStatus === "APPROVED"
      ? await prisma.company.findMany({
          where: { id: focus.id, studentId: student.id },
          include: { submission: true },
        })
      : [];

    // interview = สถานะสัมภาษณ์ 4 แบบ คำนวณจากหนังสือ + วันนัด + ผล (SCRUM-195)
    const wf = (await loadSuperAdminState()).docWorkflowMap[String(student.id)];
    res.json({ success: true, approvedCompanies: withInterview(approvedCompanies, wf) });
  } catch (err) {
    console.error("GET /api/student/submissions error:", err);
    res.status(500).json({ success: false, message: "ดึงสถานะการยื่นไม่สำเร็จ" });
  }
});

router.put("/submissions/:companyId", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    }
    const companyId = parseInt(req.params.companyId as string, 10);

    const company = await prisma.company.findFirst({
      where: { id: companyId, studentId: student.id },
      include: { submission: true },
    });

    if (!company) {
      return res.status(404).json({ success: false, message: "ไม่พบบริษัทนี้" });
    }

    const chosenForSubmission = chosenCompanyId((await loadSuperAdminState()).companyChoiceByStudent, student.id, student.companies);
    if (needsCompanyChoice(student.companies, chosenForSubmission)) {
      return res.status(400).json({
        success: false,
        message: "กรุณาเลือกบริษัทที่ยื่นจริงก่อน (แท็บ Checklist สถานประกอบการ)",
      });
    }
    if (focusInternshipCompany(student.companies, chosenForSubmission)?.id !== company.id) {
      return res.status(400).json({ success: false, message: "บันทึกสถานะการยื่นได้เฉพาะบริษัทที่เลือกยื่นจริง" });
    }

    // เลือกได้ทางเดียว: สมัครสหกิจไว้ตอนยังมีหลายบริษัท แล้วเหลือบริษัทเดียว -> ยังเดินขั้นฝึกงานไม่ได้จนกว่าใบสหกิจจะจบ
    const activeCoop = await prisma.coopApplication.findFirst({
      where: { studentId: student.id, status: { notIn: COOP_FINAL_STATUSES } },
      select: { companyName: true },
    });
    if (activeCoop) {
      return res.status(400).json({
        success: false,
        message: `คุณสมัครสหกิจศึกษา "${activeCoop.companyName}" อยู่ (เลือกได้ทางเดียว) — ถ้าไม่ผ่านการคัดเลือกหรือยกเลิกใบสมัครแล้ว จึงจะอัปเดตสถานะการยื่นได้`,
      });
    }

    // สถานะการยื่นอัปเดตได้เฉพาะบริษัทที่อาจารย์อนุมัติ Checklist แล้ว (ตรงกับรายการที่ GET /submissions ส่งให้)
    if (company.checklistStatus !== "APPROVED") {
      return res.status(400).json({
        success: false,
        message: "บริษัทนี้ยังไม่ผ่านการอนุมัติ Checklist จึงยังอัปเดตสถานะการยื่นไม่ได้",
      });
    }

    const change = parseInterviewChange(req.body, todayYmdBangkok());
    if ("error" in change) return res.status(400).json({ success: false, message: change.error });

    const submission = await prisma.companySubmission.upsert({
      where: { companyId },
      update: change.data,
      create: { companyId, ...change.data },
    });
    const wf = (await loadSuperAdminState()).docWorkflowMap[String(student.id)];
    const interview = interviewViewOf(submission, interviewContextFor(company.name, wf));

    res.json({ success: true, message: "อัปเดตสถานะการยื่นสำเร็จ", submission, interview });
  } catch (err) {
    console.error("PUT /api/student/submissions/:companyId error:", err);
    res.status(500).json({ success: false, message: "อัปเดตสถานะการยื่นไม่สำเร็จ" });
  }
});

// [REQ-06] ตรวจสอบว่าสถานประกอบการที่ยื่นฝึกงานจริง ตรงกับ 1 ในบริษัทที่ผ่านการอนุมัติใน Checklist หรือไม่
function checkPlacementMatchesChecklist(placement: any, companies: any[]): boolean {
  if (!placement) return false;
  const approvedList = (companies || []).filter((c) => c.checklistStatus === "APPROVED");
  if (approvedList.length === 0) return false;

  if (placement.companyId && approvedList.some((c) => c.id === placement.companyId)) {
    return true;
  }

  const targetName = (placement.companyNameTh || "").trim().toLowerCase();
  if (!targetName) return false;

  return approvedList.some((c) => {
    const cName = (c.name || "").trim().toLowerCase();
    return cName && (cName === targetName || cName.includes(targetName) || targetName.includes(cName));
  });
}

// ==========================================
// 7. ข้อมูลบริษัทที่เข้าฝึกงานจริง (Internship Placement)
// ==========================================
router.get("/placement", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student || !student.placement) {
      return res.json({ success: true, placement: null });
    }
    const isMatchedWithChecklist = checkPlacementMatchesChecklist(
      student.placement,
      student.companies || []
    );
    res.json({
      success: true,
      placement: {
        ...student.placement,
        isMatchedWithChecklist,
      },
    });
  } catch (err) {
    console.error("GET /api/student/placement error:", err);
    res.status(500).json({ success: false, message: "ดึงข้อมูลสถานที่ฝึกงานไม่สำเร็จ" });
  }
});

router.post("/placement", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.status(400).json({
        success: false,
        message: "กรุณากรอกข้อมูลส่วนตัวนิสิตก่อน",
      });
    }

    const {
      position,
      contactPersonName,
      contactPersonPosition,
      companyAddress,
      companyPhone1,
      companyPhone2,
      companyEmail,
      province,
      companyId,
    } = req.body;

    // ชื่อบริษัทต้องมาจากบริษัทใน Checklist ของนิสิตที่ "สัมภาษณ์ผ่านแล้ว" เท่านั้น (ห้ามพิมพ์เอง)
    // เพื่อให้ชื่อตรงกับฐานข้อมูลสถานประกอบการ และคิวออกหนังสือราชการ
    const selectedCompany = (student.companies || []).find(
      (c) => String(c.id) === String(companyId) && c.submission?.status === "INTERVIEW_PASSED"
    );
    if (!selectedCompany) {
      return res.status(400).json({
        success: false,
        message: "กรุณาเลือกบริษัทที่สัมภาษณ์ผ่านแล้วจากรายการ (ไม่สามารถพิมพ์ชื่อบริษัทเองได้)",
      });
    }
    const companyNameTh = selectedCompany.name;

    // บังคับกรอกครบทุกช่อง (กันการข้าม validation ฝั่งหน้าเว็บ)
    const requiredMap: Record<string, any> = {
      position,
      contactPersonName,
      contactPersonPosition,
      companyAddress,
      companyPhone1,
      companyPhone2,
      companyEmail,
      province,
    };
    const missing = Object.keys(requiredMap).filter(
      (k) => !requiredMap[k] || !String(requiredMap[k]).trim()
    );
    if (missing.length > 0) {
      return res.status(400).json({
        success: false,
        message: "กรุณากรอกข้อมูลให้ครบทุกช่อง",
        missing,
      });
    }

    const placementData: any = {
      position: position ? String(position).trim() : null,
      companyNameTh: companyNameTh.trim(),
      contactPersonName: contactPersonName ? String(contactPersonName).trim() : null,
      contactPersonPosition: contactPersonPosition ? String(contactPersonPosition).trim() : null,
      companyAddress: companyAddress ? String(companyAddress).trim() : null,
      companyPhone1: companyPhone1 ? String(companyPhone1).trim() : null,
      companyPhone2: companyPhone2 ? String(companyPhone2).trim() : null,
      companyEmail: companyEmail ? String(companyEmail).trim() : null,
      province: province ? String(province).trim() : null,
      companyId: selectedCompany.id,
    };

    const placement = await prisma.internshipPlacement.upsert({
      where: { studentId: student.id },
      update: placementData,
      create: {
        studentId: student.id,
        ...placementData,
      },
    });

    const isMatchedWithChecklist = checkPlacementMatchesChecklist(
      placement,
      student.companies || []
    );

    res.json({
      success: true,
      message: "บันทึกข้อมูลแหล่งฝึกงานสำเร็จ",
      placement: {
        ...placement,
        isMatchedWithChecklist,
      },
    });
  } catch (err: any) {
    console.error("POST /api/student/placement error:", err);
    res.status(500).json({ success: false, message: "บันทึกไม่สำเร็จ: " + err.message });
  }
});

// ==========================================
// 8. สรุปข้อมูลทั้งหมดสำหรับหน้า Dashboard (ภาพ 1 / ภาพ 5)
// ==========================================
router.get("/dashboard-summary", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) {
      return res.json({
        success: true,
        hasProfile: false,
        user: req.session.user,
      });
    }

    // รวมชั่วโมงทั้งหมด
    const totals = sumTrainingHours(student.trainingRecords, false);
    const totalSoft = totals.soft;
    const totalHard = totals.hard;
    const totalFacultyHard = totals.facultyHard;

    // รวมชั่วโมงเฉพาะที่อาจารย์อนุมัติแล้ว (APPROVED) — เกณฑ์ Soft 12 · Hard 12 · Soft ของคณะ 6
    const approvedSum = sumTrainingHours(student.trainingRecords);
    const approvedSoft = approvedSum.soft;
    const approvedHard = approvedSum.hard;
    const approvedFacultyHard = approvedSum.facultyHard;

    // คำนวณสถานะการอบรมโดยรวม (หมายเหตุของอาจารย์อยู่ในแต่ละ record — Dashboard แสดงรายแถว)
    let trainingStatus = "PENDING";

    const hasRejected = student.trainingRecords.some((t) => t.status === "REJECTED");

    if (isTrainingHoursComplete(approvedSum) && !hasRejected) {
      trainingStatus = "APPROVED";
    } else if (hasRejected || (student.trainingRecords.length > 0 && student.trainingRecords.every(t => t.status === "REJECTED"))) {
      trainingStatus = "REJECTED";
    } else if (student.trainingRecords.length > 0) {
      trainingStatus = "PENDING";
    }

    // บริษัทที่ผ่าน
    const approvedCompanies = student.companies.filter((c) => c.checklistStatus === "APPROVED");

    // บริษัทที่สัมภาษณ์ผ่านแล้ว
    const passedInterview = student.companies.find(
      (c) => c.submission && c.submission.status === "INTERVIEW_PASSED"
    );

    const isMatchedWithChecklist = student.placement
      ? checkPlacementMatchesChecklist(student.placement, student.companies || [])
      : false;

    const state = await loadSuperAdminState();
    const defaultTerm = `${student.semester || "2"}/${student.academicYear || "2568"}`;
    const roundState = getStudentRoundState(student.id, defaultTerm, await loadSuperAdminState());

    const isPlacementApproved = Boolean(student.placement && student.placement.status === "APPROVED");
    const docWf = state.docWorkflowMap?.[String(student.id)];
    const hasDispatchLetter = Boolean(docWf?.dispatchLetterIssued);
    // สหกิจ: ผ่านการคัดเลือก + ออกหนังสือส่งตัวแล้ว ก็จบรอบที่ 1 ได้ (2 ธ.ค. 2569)
    const coopFinished = roundState.currentRound === 1 && isCoopRoundFinished(await findActiveCoopApplication(student.id));
    const canCompleteRound1 = isPlacementApproved || hasDispatchLetter || coopFinished || roundState.isRound1Completed;

    // Dashboard: ชื่อผู้ตรวจที่ฝึกงาน — reviewedById = User.id (ไม่ใช่ Staff.id)
    // แสดงเฉพาะเมื่อผู้ตรวจเป็นอาจารย์ (เจ้าหน้าที่ที่อนุมัติผ่านการออกหนังสือส่งตัวไม่นับเป็นผู้ตรวจ → หน้าเว็บใช้อาจารย์ที่ปรึกษาแทน)
    const reviewerStaff = student.placement?.reviewedById
      ? await prisma.staff.findUnique({
          where: { userId: student.placement.reviewedById },
          select: { name: true, isAdvisor: true, isCourseAdmin: true, isSupervisor: true },
        })
      : null;
    const placementReviewerName =
      reviewerStaff && (reviewerStaff.isAdvisor || reviewerStaff.isCourseAdmin || reviewerStaff.isSupervisor)
        ? reviewerStaff.name
        : null;
    // หาสาขา/หลักสูตรที่ server (ใช้ findMajor ตัวเดียวกับทั้งระบบ) → Dashboard ไม่ต้องจับคู่เอง
    const majorInfo = findMajor(student.major);

    res.json({
      success: true,
      hasProfile: true,
      user: req.session.user,
      student: {
        id: student.id,
        studentCode: student.studentCode,
        nameTh: student.nameTh,
        nameEn: student.nameEn,
        nickname: student.nickname,
        faculty: student.faculty,
        curriculum: student.curriculum,
        academicYear: student.academicYear,
        studentStatus: student.studentStatus,
        internshipType: student.internshipType,
        year: student.year,
        major: student.major,
        gpa: student.gpa,
        phone: student.phone,
        lineId: student.lineId,
        facebook: student.facebook,
        profileImageUrl: student.profileImageUrl,
        stage: student.stage,
        // แถบแจ้งเตือนบน Dashboard: ดรอป / ยังไม่ไปฝึกงานรอบนี้ (BR-58)
        isDropped: student.isDropped,
        dropReason: student.dropReason,
        droppedAt: student.droppedAt,
        notInterning: student.notInterning,
        notInterningReason: student.notInterningReason,
        notInterningAt: student.notInterningAt,
        advisor: advisorNames(student) || null,
        majorName: majorInfo ? majorInfo.name : null,
        degreeName: majorInfo ? ICT_DEGREES.find((d) => d.code === majorInfo.degreeCode)?.name || null : null,
      },
      cv: student.cv,
      trainings: {
        records: student.trainingRecords,
        totalSoft,
        totalHard,
        totalFacultyHard,
        approvedSoft,
        approvedHard,
        approvedFacultyHard,
        status: trainingStatus,
      },
      companies: student.companies,
      approvedCompaniesCount: approvedCompanies.length,
      passedInterviewCompany: passedInterview || null,
      placement: student.placement
        ? {
            ...student.placement,
            isMatchedWithChecklist,
            reviewerName: placementReviewerName,
          }
        : null,
      // ช่วงฝึกงาน: วันเริ่ม/สิ้นสุดจากรอบออกฝึกที่ผูกไว้ (เจ้าหน้าที่กำหนดในหน้า "รอบฝึกงาน & ปลดล็อก")
      internshipPeriod: {
        startDate: student.internshipWindow?.internStartDate || null,
        endDate: student.internshipWindow?.internEndDate || null,
      },
      roundInfo: {
        currentRound: roundState.currentRound,
        currentTerm: roundState.currentTerm || defaultTerm,
        windowTerm: student.internshipWindow?.term || null, // เทอมของรอบออกฝึกที่ผูกอยู่จริง (ป้ายบน Test Toolbar)
        isRound1Completed: roundState.isRound1Completed,
        canCompleteRound1,
        isSameCompanyAsRound1: Boolean(roundState.isSameCompanyAsRound1),
        round1CompletedAt: roundState.round1CompletedAt || null,
        historyRounds: roundState.historyRounds || [],
        // รอบออกฝึกที่เลือกได้สำหรับรอบที่ 2 (จากการตั้งค่ารุ่น/รอบของพี่จอม)
        round2Windows: canCompleteRound1 && roundState.currentRound === 1
          ? (await getRound2Options(student)).map((w) => ({
              id: w.id,
              label: windowDisplayLabel(w),
              cohortCode: w.cohort.code,
              closeDate: w.closeDate ? w.closeDate.toISOString().slice(0, 10) : "",
            }))
          : [],
      },
      internshipLock: await getStudentInternshipLock(student).then((l) => ({ locked: l.locked, message: l.message })),
      // Deadline รายขั้นตอนตามรอบออกฝึก (BR-26) — แสดง + เตือนอย่างเดียว ไม่ล็อก
      stepDeadlines: await getStudentStepDeadlines(student.id).catch((e) => {
        console.error("getStudentStepDeadlines error:", e);
        return { window: null, steps: [] };
      }),
    });
  } catch (err) {
    console.error("GET /api/student/dashboard-summary error:", err);
    res.status(500).json({ success: false, message: "ดึงข้อมูลสรุป Dashboard ไม่สำเร็จ" });
  }
});

// ==========================================
// 9. การจัดการรอบการฝึกงาน (SCRUM-73: Multi-Round Internship)
// ==========================================
/** ใบสมัครสหกิจที่ยังไม่จบ (ใบล่าสุด) ของนิสิต — ใช้เช็ค/ปิดตอนเริ่มรอบที่ 2 */
function findActiveCoopApplication(studentId: number) {
  return prisma.coopApplication.findFirst({
    where: { studentId, status: { notIn: COOP_FINAL_STATUSES } },
    orderBy: { createdAt: "desc" },
    include: { posting: { select: { address: true, province: true } } },
  });
}

router.post("/round/complete-round-1", async (req: Request, res: Response) => {
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });

    const { action } = req.body;
    if (action !== "SAME_COMPANY" && action !== "NEW_COMPANY") {
      return res.status(400).json({ success: false, message: "กรุณาเลือกว่าจะฝึกที่เดิมหรือเปลี่ยนสถานที่ใหม่" });
    }

    const state = await loadSuperAdminState();
    const defaultTerm = `${student.semester || "2"}/${student.academicYear || "2568"}`;
    const roundState = getStudentRoundState(student.id, defaultTerm, await loadSuperAdminState());

    const docWf = state.docWorkflowMap?.[String(student.id)];
    // บริษัทฝึกงานที่ดำเนินการอยู่ (เลือกยื่นจริง / แห่งเดียว) — ไม่ใช่บริษัทที่พักไว้หรือ Checklist สหกิจ
    const focusComp = focusInternshipCompany(student.companies, chosenCompanyId(state.companyChoiceByStudent, student.id, student.companies));
    const approvedComp = focusComp && focusComp.checklistStatus === "APPROVED" ? focusComp : undefined;

    // ใบสหกิจที่ยังไม่จบของรอบที่ 1 — เริ่มรอบ 2 แล้วเก็บเข้าประวัติ (สถานะ "จบรอบแล้ว")
    const activeCoop = await findActiveCoopApplication(student.id);

    // ต้องจบขั้นตอนรอบที่ 1 ก่อน (ได้หนังสือส่งตัว / สถานที่ฝึกได้รับอนุมัติ / สหกิจออกหนังสือส่งตัวแล้ว)
    const canCompleteRound1 =
      Boolean(student.placement && student.placement.status === "APPROVED") ||
      Boolean(docWf?.dispatchLetterIssued) ||
      isCoopRoundFinished(activeCoop) ||
      roundState.isRound1Completed;
    if (!canCompleteRound1) {
      return res.status(400).json({ success: false, message: "ยังไม่สามารถเริ่มรอบที่ 2 ได้ (ต้องได้หนังสือส่งตัวรอบที่ 1 ก่อน)" });
    }
    if (roundState.currentRound >= 2) {
      return res.status(400).json({ success: false, message: "คุณเริ่มรอบที่ 2 ไปแล้ว" });
    }

    // รอบออกฝึกของรอบที่ 2 มาจากการตั้งค่ารุ่น/รอบของพี่จอม (เปิดรอบเดียว = เลือกให้อัตโนมัติ)
    const round2Options = await getRound2Options(student);
    const chosenWindow = resolveSubmissionWindow(round2Options, req.body.internshipWindowId).window;
    if (!chosenWindow) {
      return res.status(400).json({
        success: false,
        message: round2Options.length
          ? "กรุณาเลือกรอบออกฝึกสำหรับรอบที่ 2"
          : "ยังไม่มีรอบออกฝึกถัดไปที่เปิดรับสำหรับสาขาของคุณ (รอเจ้าหน้าที่คณะเปิดรอบ)",
      });
    }
    const term = chosenWindow.termType === "SUMMER" ? `${chosenWindow.term} (Summer)` : chosenWindow.term;

    // เก็บคำตอบ Checklist ของรอบที่ 1 ไว้ในประวัติ (กรณีเปลี่ยนที่ใหม่ Checklist เดิมจะถูกล้าง)
    const round1Answers = approvedComp
      ? await prisma.companyChecklistAnswer.findMany({
          where: { companyId: approvedComp.id },
          include: { checklistItem: true },
        })
      : [];

    // 1. บันทึกข้อมูลของรอบที่ 1 เข้า historyRounds (ถ้ายังไม่เคยบันทึก)
    //    เส้นทางสหกิจ (มีใบที่ยังไม่จบ) → ประวัติจากใบสมัครสหกิจ · นอกนั้น = ฝึกงาน (Checklist / ที่ฝึกงาน / หนังสือ)
    if (roundState.historyRounds.length === 0 && activeCoop) {
      roundState.historyRounds.push({
        round: 1,
        term: roundState.currentTerm || defaultTerm,
        internshipWindowId: activeCoop.windowId ?? student.internshipWindowId ?? null,
        academicYear: student.academicYear || "2568",
        semester: student.semester || "2",
        ...coopRoundHistoryFields(activeCoop),
        completedAt: new Date().toISOString(),
      });
    } else if (roundState.historyRounds.length === 0) {
      roundState.historyRounds.push({
        round: 1,
        term: roundState.currentTerm || defaultTerm,
        internshipWindowId: student.internshipWindowId || null,
        academicYear: student.academicYear || "2568",
        semester: student.semester || "2",
        companyName: student.placement?.companyNameTh || approvedComp?.name || docWf?.companyName || "สถานประกอบการรอบที่ 1",
        position: student.placement?.position || "ไม่ระบุตำแหน่ง",
        companyAddress: student.placement?.companyAddress || "-",
        province: student.placement?.province || "-",
        contactPersonName: student.placement?.contactPersonName || "-",
        phone: student.placement?.companyPhone1 || "-",
        email: student.placement?.companyEmail || "-",
        checklistStatus: approvedComp?.checklistStatus || "APPROVED",
        checklistAnswers: round1Answers.map((a) => ({
          itemId: a.checklistItemId,
          description: a.checklistItem?.description || "",
          checked: a.checked,
          detail: a.detail || "",
        })),
        requestLetterDocNo: docWf?.requestLetterDocNo,
        requestLetterDate: docWf?.requestLetterDate,
        requestLetterIssued: docWf?.requestLetterIssued,
        companyResponseStatus: docWf?.companyResponseStatus,
        companyResponseFileUrl: docWf?.companyResponseFileUrl,
        companyResponseFileName: docWf?.companyResponseFileName,
        dispatchLetterDocNo: docWf?.dispatchLetterDocNo,
        dispatchLetterDate: docWf?.dispatchLetterDate,
        dispatchLetterIssued: docWf?.dispatchLetterIssued,
        completedAt: new Date().toISOString(),
      });
    }

    // 2. ใบสหกิจที่ยังไม่จบของรอบก่อน → "จบรอบแล้ว" (เข้าประวัติ ไม่ล็อกการเลือกสถานประกอบการ/สหกิจของรอบใหม่)
    await prisma.coopApplication.updateMany({
      where: { studentId: student.id, status: { notIn: COOP_FINAL_STATUSES } },
      data: { status: "COMPLETED", statusNote: "จบรอบที่ 1 — เริ่มฝึกรอบที่ 2", statusUpdatedAt: new Date(), statusUpdatedBy: "ระบบ (เริ่มรอบที่ 2)" },
    });

    roundState.currentRound = 2;
    roundState.currentTerm = term;
    roundState.isRound1Completed = true;
    roundState.round1CompletedAt = new Date().toISOString();

    const isSummer = chosenWindow.termType === "SUMMER" || chosenWindow.term.startsWith("3/");
    const termSemester = chosenWindow.term.split("/")[0];
    const newSemester = isSummer ? "SUMMER" : termSemester || "1";
    const newYear = chosenWindow.term.split("/")[1] || student.academicYear || "2569";

    if (action === "SAME_COMPANY") {
      // ฝึกที่เดิม: Checklist / ข้อมูลบริษัทเดิมใช้ต่อได้ -> เริ่มที่ "รอพี่จอมออกหนังสือขอความอนุเคราะห์" ของรอบใหม่
      roundState.isSameCompanyAsRound1 = true;
      await prisma.student.update({
        where: { id: student.id },
        data: {
          semester: newSemester,
          academicYear: newYear,
          internshipWindowId: chosenWindow.id,
        },
      });

      if (!state.docWorkflowMap) state.docWorkflowMap = {};
      state.docWorkflowMap[String(student.id)] = {
        studentId: student.id,
        studentCode: student.studentCode,
        companyName: activeCoop?.companyName || docWf?.companyName || approvedComp?.name || student.placement?.companyNameTh || "ยังไม่ยื่นบริษัท",
        requestLetterIssued: false,
        companyResponseStatus: "NOT_SENT",
        dispatchLetterIssued: false,
        isLocked: false,
      };
      await saveSuperAdminState(state);
    } else {
      // NEW_COMPANY (เปลี่ยนสถานที่ฝึกใหม่)
      roundState.isSameCompanyAsRound1 = false;

      // 1. ดึง ID ของบริษัททั้งหมดของนิสิตคนนี้
      const existingCompanies = await prisma.company.findMany({
        where: { studentId: student.id },
        select: { id: true },
      });
      const companyIds = existingCompanies.map((c) => c.id);

      if (companyIds.length > 0) {
        // ลบ answers และ submission ก่อนเพื่อไม่ให้ติด Foreign Key Constraint
        await prisma.companyChecklistAnswer.deleteMany({
          where: { companyId: { in: companyIds } },
        });
        await prisma.companySubmission.deleteMany({
          where: { companyId: { in: companyIds } },
        });
        await prisma.company.deleteMany({
          where: { id: { in: companyIds } },
        });
      }

      // 2. ลบ placement เดิม เพื่อเปิดให้นิสิตยื่นที่ใหม่
      await prisma.internshipPlacement.deleteMany({
        where: { studentId: student.id },
      });

      // 3. ปรับปรุงสถานะนิสิต: รีเซ็ต stage กลับเป็น PENDING_DOCUMENTS
      // ถ้าไม่ใช่ Summer (เช่น 1/2570 ปี 4) ให้อาจารย์ประจำวิชาใหม่เป็นผู้จัดสรรอาจารย์ที่ปรึกษา (ล้างรายชื่อเดิม)
      const updateData: any = {
        semester: newSemester,
        academicYear: newYear,
        stage: "PENDING_DOCUMENTS",
        internshipWindowId: chosenWindow.id,
      };
      await prisma.student.update({
        where: { id: student.id },
        data: updateData,
      });
      if (!isSummer) await clearStudentAdvisors(student.id);

      // 4. รีเซ็ต docWorkflow สำหรับรอบใหม่
      if (!state.docWorkflowMap) state.docWorkflowMap = {};
      state.docWorkflowMap[String(student.id)] = {
        studentId: student.id,
        studentCode: student.studentCode,
        companyName: "ยังไม่ยื่นบริษัท",
        requestLetterIssued: false,
        companyResponseStatus: "NOT_SENT",
        dispatchLetterIssued: false,
        isLocked: false,
      };
      await saveSuperAdminState(state);
    }

    await saveStudentRoundState(student.id, roundState);

    res.json({
      success: true,
      message:
        action === "SAME_COMPANY"
          ? `ยืนยันฝึกงานที่เดิมต่อสำหรับรอบที่ 2 (${term}) เรียบร้อยแล้ว — รอเจ้าหน้าที่คณะออกหนังสือขอความอนุเคราะห์`
          : `เริ่มต้นรอบที่ 2 สำหรับสถานที่ฝึกงานใหม่ (${term}) เรียบร้อยแล้ว กรุณากรอก Checklist บริษัทใหม่`,
      roundState,
    });
  } catch (err) {
    console.error("POST /api/student/round/complete-round-1 error:", err);
    res.status(500).json({ success: false, message: "เกิดข้อผิดพลาดในการเปลี่ยนรอบฝึกงาน" });
  }
});

// เครื่องมือสำหรับ Developer / Tester ในการจำลองจบรอบหรือรีเซ็ตกลับรอบ 1
router.post("/round/dev-toggle-round", async (req: Request, res: Response) => {
  // เครื่องมือทดสอบ: ใช้ได้เฉพาะตอนรัน dev (npm run dev) หรือตั้ง ENABLE_DEV_TOOLS=true — บน Vercel (production) ปิด
  // กันนิสิตจำลองผ่านรอบ 1 / สร้างข้อมูลบริษัทตัวอย่างใส่ข้อมูลจริงของตัวเอง
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_DEV_TOOLS !== "true") {
    return res.status(403).json({ success: false, message: "เครื่องมือทดสอบปิดอยู่บนระบบจริง" });
  }
  try {
    const student = await getStudentByUserId(req.session.user!.id);
    if (!student) return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });

    const { mode } = req.body;
    const defaultTerm = `${student.semester || "2"}/${student.academicYear || "2568"}`;
    const roundState = getStudentRoundState(student.id, defaultTerm, await loadSuperAdminState());

    // ล้างผลตรวจสอบโครงสร้างหลักสูตร (UP23) ของรอบปัจจุบัน — ทดสอบหน้า UP23 ซ้ำได้ (SCRUM-159)
    if (mode === "RESET_UP23") {
      const round = roundState.currentRound || 1;
      const { count } = await prisma.curriculumCheck.deleteMany({ where: { studentId: student.id, round } });
      return res.json({
        success: true,
        message: count
          ? `ล้างผลตรวจสอบโครงสร้างหลักสูตร (UP23) ของรอบที่ ${round} แล้ว — ต้องตรวจใหม่ก่อนทำขั้นอื่น`
          : `รอบที่ ${round} ยังไม่มีผลตรวจสอบโครงสร้างหลักสูตร (UP23) อยู่แล้ว`,
      });
    }

    if (mode === "RESET_ROUND_1") {
      const hist = roundState.historyRounds && roundState.historyRounds[0];
      // กลับรอบ 1: ผล UP23 ของรอบ 2 ขึ้นไปไม่ใช้แล้ว (ไม่งั้นรอบ 2 ครั้งถัดไปจะดูเหมือนตรวจแล้ว)
      await prisma.curriculumCheck.deleteMany({ where: { studentId: student.id, round: { gt: 1 } } });

      // รอบออกฝึกของรอบที่ 1 = รอบจริงของรุ่นที่ยังมีรอบถัดไป (ไม่งั้นรีเซ็ตแล้วไม่มีรอบให้เลือกเป็นรอบที่ 2)
      const { windows: cohortWindows } = await getStudentWindowEligibility(student);
      const round1Window = pickRound1ResetWindow(cohortWindows, hist?.internshipWindowId ?? student.internshipWindowId);
      const round1Term = round1Window?.term || "2/2568";
      const [round1Semester, round1Year] = round1Term.split("/");

      roundState.currentRound = 1;
      roundState.currentTerm = round1Term;
      roundState.isRound1Completed = false;
      roundState.isSameCompanyAsRound1 = false;
      roundState.round1CompletedAt = undefined;
      roundState.historyRounds = [];
      await saveStudentRoundState(student.id, roundState);

      // รอบ 1 เป็นสหกิจ → คืนใบสมัครที่ระบบตั้งเป็น "จบรอบแล้ว" กลับเป็นสถานะเดิม (ไม่กู้ข้อมูลฝึกงานตัวอย่าง)
      const wasCoop = hist?.programType === "COOP";
      if (wasCoop && hist?.coopApplicationId) {
        await prisma.coopApplication.updateMany({
          where: { id: hist.coopApplicationId, studentId: student.id, status: "COMPLETED" },
          data: {
            status: (hist.coopStatusBefore as any) || "ACCEPTED",
            statusNote: null,
            statusUpdatedAt: new Date(),
            statusUpdatedBy: "Dev: รีเซ็ตรอบ 1",
          },
        });
      }

      // ใบสมัครสหกิจที่ยังไม่จบต้องอยู่รอบเดียวกับนิสิต (ตอนขึ้นรอบ 2 ระบบใช้รอบของใบนี้เป็นประวัติรอบ 1)
      if (round1Window) {
        await prisma.coopApplication.updateMany({
          where: { studentId: student.id, status: { notIn: COOP_FINAL_STATUSES }, windowId: { not: round1Window.id } },
          data: { windowId: round1Window.id },
        });
      }

      // ถ้าในตารางไม่มีบริษัท (เนื่องจากก่อนหน้านี้กดเปลี่ยนที่ใหม่แล้วลบไป) -> กู้คืนบริษัทและ placement ของรอบ 1 ให้
      if (!wasCoop && (!student.companies || student.companies.length === 0)) {
        const comp = await prisma.company.create({
          data: {
            studentId: student.id,
            name: hist?.companyName || "บริษัท กสิกร บิซิเนส-เทคโนโลยี กรุ๊ป (KBTG)",
            checklistVersionId: 1,
            checklistStatus: "APPROVED",
            reviewedById: 15,
            reviewedAt: new Date(),
          },
        });

        const items = await prisma.checklistItem.findMany({
          where: { section: { versionId: 1 } },
        });

        if (items.length > 0) {
          await prisma.companyChecklistAnswer.createMany({
            data: items.map((it, idx) => ({
              companyId: comp.id,
              checklistItemId: it.id,
              checked: idx < 8,
            })),
          });
        }

        await prisma.companySubmission.create({
          data: {
            companyId: comp.id,
            status: "INTERVIEW_PASSED",
          },
        });

        await prisma.internshipPlacement.upsert({
          where: { studentId: student.id },
          create: {
            studentId: student.id,
            companyId: comp.id,
            companyNameTh: hist?.companyName || "บริษัท กสิกร บิซิเนส-เทคโนโลยี กรุ๊ป (KBTG)",
            position: hist?.position || "Frontend Developer",
            companyAddress: hist?.companyAddress || "46/1 อาคาร KBTG ถ.สาทรเหนือ แขวงสีลม เขตบางรัก",
            province: hist?.province || "กรุงเทพมหานคร",
            companyPhone1: hist?.phone || "02-008-0000",
            companyEmail: hist?.email || "recruitment@kbtg.tech",
            status: "APPROVED",
          },
          update: {
            companyId: comp.id,
            companyNameTh: hist?.companyName || "บริษัท กสิกร บิซิเนส-เทคโนโลยี กรุ๊ป (KBTG)",
            position: hist?.position || "Frontend Developer",
            status: "APPROVED",
          },
        });
      }

      // คืนรอบออกฝึกของรอบที่ 1 ด้วย (ตอนเข้ารอบ 2 ระบบย้ายนิสิตไปรอบใหม่) — สาขานี้ไม่มีรอบในระบบ = ไม่แตะ
      await prisma.student.update({
        where: { id: student.id },
        data: {
          semester: round1Semester,
          academicYear: round1Year,
          stage: "READY",
          ...(round1Window ? { internshipWindowId: round1Window.id } : {}),
        },
      });

      const state = await loadSuperAdminState();
      if (!state.docWorkflowMap) state.docWorkflowMap = {};
      if (wasCoop) {
        // สหกิจ: เอกสารอยู่ในใบสมัครสหกิจ — คิวหนังสือฝึกงานกลับเป็นยังไม่เริ่ม
        delete state.docWorkflowMap[String(student.id)];
        await saveSuperAdminState(state);
        return res.json({ success: true, message: `รีเซ็ตกลับรอบที่ 1 (${round1Term}) และคืนใบสมัครสหกิจเรียบร้อยแล้ว`, roundState });
      }
      state.docWorkflowMap[String(student.id)] = {
        studentId: student.id,
        studentCode: student.studentCode,
        // ใช้ชื่อบริษัทจริงของนิสิตก่อน (เดิมไม่มีประวัติ = ใส่ KBTG ตัวอย่าง ทั้งที่บริษัทจริงเป็นที่อื่น)
        companyName: hist?.companyName || student.placement?.companyNameTh || student.companies?.[0]?.name || "บริษัท กสิกร บิซิเนส-เทคโนโลยี กรุ๊ป (KBTG)",
        requestLetterIssued: true,
        requestLetterDocNo: hist?.requestLetterDocNo || "อว 7316/ว 253",
        requestLetterDate: hist?.requestLetterDate || "2026-11-11",
        companyResponseStatus: "ADVISOR_APPROVED",
        companyResponseFileName: hist?.companyResponseFileName || "แบบตอบรับนิสิตฝึกงานtest.pdf",
        companyResponseFileUrl: hist?.companyResponseFileUrl || "https://res.cloudinary.com/j5ccelrs/image/upload/v1794388940/se_internship/acceptance_forms/1794388937255-____________________test.pdf",
        advisorAcceptanceStatus: "APPROVED",
        dispatchLetterIssued: false,
        isLocked: false,
        unlockedByAdmin: true,
      };
      await saveSuperAdminState(state);

      return res.json({ success: true, message: `รีเซ็ตสถานะและกู้คืนข้อมูลบริษัทกลับสู่รอบที่ 1 (${round1Term}) เรียบร้อยแล้ว`, roundState });
    }

    if (mode === "SIMULATE_COMPLETE") {
      roundState.isRound1Completed = true;
      await saveStudentRoundState(student.id, roundState);
      return res.json({ success: true, message: "จำลองการจบรอบที่ 1 เรียบร้อยแล้ว (พร้อมเลือกขึ้นรอบ 2)", roundState });
    }

    res.status(400).json({ success: false, message: "โหมดไม่ถูกต้อง" });
  } catch (err) {
    console.error("POST /api/student/round/dev-toggle-round error:", err);
    res.status(500).json({ success: false, message: "เกิดข้อผิดพลาด" });
  }
});

export default router;
