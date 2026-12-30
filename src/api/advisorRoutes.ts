import express, { Request, Response } from "express";
import prisma from "../db";
import { coopSummaryForProfile } from "./coopRoutes";
import { coopProgress, isCoopProgressKey, isStudentProgramPath, studentProgramPath } from "../utils/coopPostings";
import {
  curriculumSummary,
  gradeLabel,
  isUp23Blocked,
  sortUp23Rows,
  up23AllowError,
  up23ChangedToPassed,
  up23ReviewLog,
  up23Status,
  up23UnlockEditError,
} from "../utils/curriculumCheck";
import { curriculumCheckStaffView, currentRoundOf, findCurrentCurriculumCheck } from "../utils/curriculumCheckDb";
import { classYearLabel, currentAcademicTerm, isInternshipPhaseKey, phaseOfStudent, studentClassYear } from "../utils/studentPhase";
import { studentDispatchStage } from "../utils/dispatchStage";
import { systemStatusText } from "../utils/notInterning";
import { getChecklistFormIdForMajor } from "../utils/checklistFormsDb";
import { CV_COMMENT_ROLE_LABEL, CV_STATE_LABEL, cvState, hasCv, isCommentForOlderFile, uploadedAfterLastComment } from "../utils/cvReview";
import type { CvCommentRole } from "../utils/cvReview";
import {
  REVIEW_RECENT_DAYS,
  acceptanceQueueTab,
  acceptanceReviewBlockReason,
  checklistQueueTab,
  cvQueueTab,
  isReturnedForFix,
  isWithinRecentDays,
  returnAcceptanceForFix,
} from "../utils/reviewQueue";
import requireAdvisor from "../auth/requireAdvisor";
import { loadSuperAdminState, saveSuperAdminState, getStudentRoundState } from "../utils/superAdminStore";
import { checklistChangeBlockReason } from "../utils/letterBatches";
import type { MasterCompanyRecord, SuperAdminState } from "../utils/superAdminStore";
import {
  buildCompanyReviewItems,
  canMergeIntoBranch,
  cleanCompanyName,
  editableRows,
  isBranchStillUsed,
  isNewBranchItem,
  mergeTargetCompanies,
  otherBranchProvinces,
  toReviewStudent,
  undoBlockReason,
  validateConfirmName,
} from "../utils/companyReview";
import type { CompanyReviewItem } from "../utils/companyReview";
import { allUsedCompanyBranches, undoCompanyMerge } from "../utils/companyMergeDb";
import { normProvince } from "../utils/companyBranch";
import { findMajor } from "../utils/majors";
import { pendingCourseAcceptance } from "../utils/courseAcceptance";
import { bestInterviewView, interviewText } from "../utils/interviewStatus";
import { advisorSummaryMajorCodes } from "../utils/companySummary";
import { companySummaryFiltersFromQuery, loadCompanySummary } from "../utils/companySummaryDb";
import { notifyStaffUsers, notifyStudents } from "../utils/notifications";
import { checklistResultPayload, docWorkflowPayload, placementResultPayload, withNote } from "../utils/notificationRules";

import {
  isHardLacking,
  isSoftLacking,
  isTrainingComplete as isTrainingHoursComplete,
  sumTrainingHours,
  trainingHoursText,
  hoursSummaryOf,
} from "../utils/trainingHours";
import { ADVISOR_LINKS, advisedBy, advisorNames, isAdvisorOf, otherAdvisorReview } from "../utils/studentAdvisors";
import { reviewerNames, withReviewerName } from "../utils/studentAdvisorsDb";
import { NO_COMPANY_YET, chosenCompanyId, companyInfoFor, companyInfoFromPlacement, focusInternshipCompany, needsCompanyChoice, pausedInternshipCompanyIds, withCompanyInfo } from "../utils/multiCompany";
import { refocusAfterInternshipCompanyRemoved } from "../utils/multiCompanyDb";

const router = express.Router();

// ต้องผ่าน requireAdvisor ทุก route
router.use(requireAdvisor);

// Helper function: จัดกลุ่ม Checklist Status ของนิสิต
function getStudentChecklistStatus(s: any) {
  const companies = s.companies || [];
  if (companies.length === 0) {
    return { key: "pending", label: "รอผล", status: "PENDING" };
  }

  const hasApproved = companies.some((c: any) => c.checklistStatus === "APPROVED");
  const allRejected = companies.every((c: any) => c.checklistStatus === "REJECTED");

  if (hasApproved) {
    return { key: "reviewed", label: "อาจารย์รีวิวแล้ว", status: "APPROVED" };
  } else if (allRejected) {
    return { key: "failed", label: "ไม่ผ่าน / ทำ checklist เพิ่ม", status: "REJECTED" };
  } else {
    return { key: "pending", label: "รอผล", status: "PENDING" };
  }
}

// Helper function: จัดกลุ่ม Readiness Status ของนิสิต
function getStudentReadinessStatus(s: any) {
  // เกณฑ์ Soft 12 · Hard 12 · Soft ของคณะ 6 (src/utils/trainingHours.ts)
  const isTrainingComplete = isTrainingHoursComplete(sumTrainingHours(s.trainingRecords));

  const hasPlacement = s.placement && (s.placement.status === "APPROVED" || s.placement.status === "PENDING");
  const hasPassedInterview = s.companies && s.companies.some((c: any) => c.submission && c.submission.status === "INTERVIEW_PASSED");

  if (hasPlacement || hasPassedInterview) {
    return { key: "registered", label: "ยื่นสมัครสำเร็จ" };
  } else if (hasCv(s.cv)) {
    // CV: อาจารย์คอมเมนต์อย่างเดียว ไม่อนุมัติ -> อัปโหลดแล้วนับว่าพร้อมส่วน CV
    return { key: "cvUploaded", label: "มี CV แล้ว" };
  } else if (isTrainingComplete) {
    return { key: "trainingComplete", label: "ตรวจชม.อบรมครบ" };
  } else if (s.trainingRecords && s.trainingRecords.length > 0) {
    return { key: "hoursIncomplete", label: "ชั่วโมงอบรมยังไม่ครบ" };
  } else {
    return { key: "noData", label: "ยังไม่มีข้อมูล" };
  }
}

// [REQ-06] ตรวจสอบว่าสถานประกอบการที่ยื่นฝึกงานจริง ตรงกับ 1 ในบริษัทที่ผ่านการอนุมัติใน Checklist หรือไม่
function checkPlacementMatchesChecklist(placement: any, companies: any[]): boolean {
  if (!placement || !placement.companyNameTh || !placement.companyNameTh.trim()) return true;
  const approvedList = (companies || []).filter((c: any) => c.checklistStatus === "APPROVED");
  if (approvedList.length === 0) return true;

  if (placement.companyId && approvedList.some((c: any) => c.id === placement.companyId)) {
    return true;
  }

  const targetName = (placement.companyNameTh || "").trim().toLowerCase();
  return approvedList.some((c: any) => {
    const cName = (c.name || "").trim().toLowerCase();
    return cName && (cName === targetName || cName.includes(targetName) || targetName.includes(cName));
  });
}

// ==========================================

// Helper: คำนวณระดับความวิกฤตของนิสิต (Risk Priority: 1 วิกฤตสุด -> 5 เบาสุด)
function getStudentRiskPriority(s: any): number {
  // ยังไม่ไปฝึกงานรอบนี้ (อาจารย์ประจำวิชาตั้งพร้อมเหตุผลแล้ว) = ไม่ต้องติดตาม → ท้ายสุด
  if (s.notInterning) return 5;
  // สหกิจ: ออกหนังสือส่งตัวแล้ว = พร้อมฝึก (ท้ายสุด) · ขั้นอื่น = อยู่ระหว่างดำเนินการ (คณะ/บริษัทดำเนินการ ไม่ใช่ปัญหาของนิสิต)
  if (s.coopProgress) return s.coopProgress.key === "coop_ready" ? 5 : 4;

  // Rank 1: วิกฤตสูงสุด - ยังไม่มีข้อมูลใดๆ หรือยังไม่เริ่มทำอะไรเลย
  const isNoData = s.readinessStatusKey === "noData" ||
    (!s.hasCv &&
      (s.trainingApprovedSoft || 0) === 0 &&
      (s.trainingApprovedHard || 0) === 0 &&
      s.checklistStatusCode !== "APPROVED" &&
      !s.placementStatus);
  if (isNoData) return 1;

  // Rank 2: มีปัญหา / ติดขัด / ถูกปฏิเสธ / บริษัทไม่ตรง Checklist [REQ-06]
  const hasIssue = s.placementStatus === "REJECTED" ||
    s.isMatchedWithChecklist === false ||
    s.checklistStatusCode === "REJECTED";
  if (hasIssue) return 2;

  // Rank 3: ตกเกณฑ์ / ชั่วโมงไม่ครบ / ยังไม่ทำ CV
  const isLacking = !s.isTrainingComplete ||
    s.readinessStatusKey === "hoursIncomplete" ||
    !s.hasCv;
  if (isLacking) return 3;

  // Rank 4: อยู่ระหว่างรอดำเนินการ / รอตรวจ
  const isPending = s.placementStatus === "PENDING" ||
    s.hasPendingPlacement ||
    s.hasPendingChecklist ||
    s.cvStatus === "WAITING" || // อัปโหลด CV แล้ว รอคอมเมนต์
    s.checklistStatusCode === "PENDING";
  if (isPending) return 4;

  // Rank 5: เบาสุด / ปลอดภัย
  return 5;
}

// 1. Dashboard Summary ของอาจารย์ที่ปรึกษา / อาจารย์นิเทศก์
// ==========================================
router.get("/dashboard-summary", async (req: Request, res: Response) => {
  try {
    const advisorStaffId = req.staff!.id;
    const isSupervisorMode =
      req.query.roleMode === "SUPERVISOR" ||
      (req.session.user?.activeRole === "SUPERVISOR" && !req.query.roleMode);

    const whereClause = isSupervisorMode
      ? { supervisorId: advisorStaffId, isDropped: false }
      : { ...advisedBy(advisorStaffId), isDropped: false };

    // นิสิตที่อาจารย์คนนี้ดูแล (เฉพาะที่ยังไม่ดรอป)
    const students = await prisma.student.findMany({
      where: whereClause,
      include: {
        user: true,
        cv: true,
        trainingRecords: true,
        companies: { include: { submission: true } },
        placement: true,
        curriculumChecks: { select: { round: true, hasFailed: true, allowedAt: true } }, // UP23
      },
    });

    const totalStudents = students.length;

    // กราฟ 1: สถานะ Checklist ของนิสิต (อาจารย์รีวิวแล้ว, รอผล, ไม่ผ่าน/ทำchecklist เพิ่ม)
    const checklistStats: Record<string, number> = {
      reviewed: 0, // อาจารย์รีวิวแล้ว
      pending: 0,  // รอผล
      failed: 0,   // ไม่ผ่าน / ทำ checklist เพิ่ม
    };

    // กราฟ 2: สถานะความพร้อม (ยื่นสมัครสำเร็จ, มี CV แล้ว, ยังไม่มีข้อมูล, ชั่วโมงอบรมยังไม่ครบ, ตรวจชม.อบรมครบ)
    const readinessStats: Record<string, number> = {
      registered: 0,
      cvUploaded: 0,
      noData: 0,
      hoursIncomplete: 0,
      trainingComplete: 0,
    };

    let pendingChecklistCount = 0;
    let pendingPlacementCount = 0;
    let mismatchedPlacementCount = 0;
    // ตัวเลขงานค้างบนแถบเมนูด้านซ้าย (CR-041)
    let pendingAcceptanceCount = 0;
    let cvWaitingCount = 0;
    let up23WaitingCount = 0; // ติดวิชา (UP23) รอพิจารณา — เฉพาะโหมดอาจารย์ที่ปรึกษา
    const summaryState = await loadSuperAdminState();

    students.forEach((s) => {
      const cStatus = getStudentChecklistStatus(s);
      checklistStats[cStatus.key]++;

      const rStatus = getStudentReadinessStatus(s);
      readinessStats[rStatus.key]++;

      if ((s.companies || []).some((c) => c.checklistStatus === "PENDING")) {
        pendingChecklistCount++;
      }
      if (s.placement && s.placement.status === "PENDING") {
        pendingPlacementCount++;
      }
      if (s.placement && !checkPlacementMatchesChecklist(s.placement, s.companies || [])) {
        mismatchedPlacementCount++;
      }
      if (summaryState.docWorkflowMap[String(s.id)]?.companyResponseStatus === "WAITING_ADVISOR_APPROVAL") {
        pendingAcceptanceCount++;
      }
      if (cvState(s.cv) === "WAITING") cvWaitingCount++;
      if (!isSupervisorMode && isUp23Blocked(s.curriculumChecks.find((c) => c.round === currentRoundOf(s, summaryState)))) {
        up23WaitingCount++;
      }
    });

    // บริษัทใหม่รอตรวจ (CR-042) — เฉพาะโหมดอาจารย์ที่ปรึกษา
    const pendingCompanyCount = isSupervisorMode
      ? 0
      : buildCompanyReviewItems(
          students.map((s) => toReviewStudent(s, summaryState.companyInfoById)),
          summaryState.companyMasterData,
          summaryState.docWorkflowMap,
          summaryState.dismissedCompanyNames || []
        ).length;

    res.json({
      success: true,
      advisorName: req.staff!.name,
      totalStudents,
      checklistStats,
      readinessStats,
      pendingChecklistCount,
      pendingPlacementCount,
      mismatchedPlacementCount,
      pendingAcceptanceCount,
      cvWaitingCount,
      up23WaitingCount,
      pendingCompanyCount,
    });
  } catch (err) {
    console.error("GET /api/advisor/dashboard-summary error:", err);
    res.status(500).json({ success: false, message: "ดึงข้อมูลสรุปไม่สำเร็จ" });
  }
});

// ==========================================
// 2. รายชื่อนิสิตที่อาจารย์คนนี้เป็นที่ปรึกษา / อาจารย์นิเทศก์
// ==========================================
router.get("/students", async (req: Request, res: Response) => {
  try {
    const advisorStaffId = req.staff!.id;
    const { page, limit, search, chartType, chartKey } = req.query as Record<string, string | undefined>;
    const pageNum = parseInt(page || "1", 10);
    const limitNum = parseInt(limit || "12", 10);
    const skip = (pageNum - 1) * limitNum;

    const isSupervisorMode =
      req.query.roleMode === "SUPERVISOR" ||
      (req.session.user?.activeRole === "SUPERVISOR" && !req.query.roleMode);

    const whereClause = isSupervisorMode
      ? { supervisorId: advisorStaffId, isDropped: false }
      : { ...advisedBy(advisorStaffId), isDropped: false };

    const allStudents = await prisma.student.findMany({
      where: whereClause,
      include: {
        user: true,
        cv: true,
        trainingRecords: true,
        companies: { include: { submission: true } },
        placement: true,
        coopApplications: true,
        curriculumChecks: { select: { round: true, hasFailed: true, failedCourses: true, allowedAt: true } }, // UP23 (SCRUM-160)
      },
      orderBy: { studentCode: "desc" },
    });

    const state = await loadSuperAdminState();
    // วันเริ่มฝึกของรอบออกฝึก — ใช้ตัดสินสถานะ "ส่งตัวแล้ว" (src/utils/dispatchStage.ts)
    const windowStarts = await prisma.internshipWindow.findMany({
      select: { id: true, majorCode: true, term: true, internStartDate: true, internEndDate: true, isCompleted: true, cohort: { select: { code: true } } },
    });

    // ชั้นปีปัจจุบัน + ช่วงการฝึก (SCRUM-169) — ปีการศึกษาตามปฏิทิน ม.พะเยา
    const academicTerm = currentAcademicTerm();

    let mapped = allStudents.map((s) => {
      // สหกิจศึกษา: อาจารย์ไม่ต้องอนุมัติ แต่เห็นบริษัทที่นิสิตเลือกและสถานะ (อ่านอย่างเดียว)
      const coopActive = coopSummaryForProfile(s.coopApplications).active;
      const cStatus = getStudentChecklistStatus(s);
      const rStatus = getStudentReadinessStatus(s);

      const wf = state.docWorkflowMap[String(s.id)];
      const hasPendingAcceptance = Boolean(wf && wf.companyResponseStatus === "WAITING_ADVISOR_APPROVAL");
      // ส่งกลับให้แก้ (BR-41.1) แสดงแยกจาก "รอนิสิตอัปโหลด" ปกติ
      const acceptanceStatus = isReturnedForFix(wf) ? "RETURNED" : wf?.companyResponseStatus || "NONE";
      const acceptanceFileName = wf?.companyResponseFileName || "";
      const acceptanceFileUrl = wf?.companyResponseFileUrl || "";

      const hoursSum = sumTrainingHours(s.trainingRecords);
      const softHours = hoursSum.soft;
      const hardHours = hoursSum.hard;
      const facultyHardHours = hoursSum.facultyHard;
      const isTrainingComplete = isTrainingHoursComplete(hoursSum);
      // CV: NONE | WAITING (รอคอมเมนต์) | COMMENTED — ไม่มีการอนุมัติ
      const cvStatus = cvState(s.cv);
      const placementStatus = s.placement ? s.placement.status : "NONE";
      const isMatchedWithChecklist = s.placement
        ? checkPlacementMatchesChecklist(s.placement, s.companies || [])
        : null;
      const hasPendingChecklist = (s.companies || []).some((c) => c.checklistStatus === "PENDING");
      const hasPendingPlacement = Boolean(s.placement && s.placement.status === "PENDING");
      const roundInfo = getStudentRoundState(s.id, `${s.semester || "2"}/${s.academicYear || "2568"}`, state);

      return {
        id: s.id,
        studentCode: s.studentCode,
        nameTh: s.nameTh,
        nameEn: s.nameEn,
        major: s.major,
        nickname: s.nickname || (s.major ? `ปี ${s.year}` : "-"),
        email: s.user.email,
        phone: s.phone,
        semester: s.semester || "2",
        academicYear: s.academicYear,
        advisorName: req.staff!.name,
        checklistStatusKey: cStatus.key,
        checklistStatusLabel: cStatus.label,
        checklistStatusCode: cStatus.status,
        readinessStatusKey: rStatus.key,
        readinessStatusLabel: rStatus.label,
        companiesCount: s.companies.length,
        isTrainingComplete,
        trainingApprovedSoft: softHours,
        trainingApprovedHard: hardHours,
        trainingApprovedFacultyHard: facultyHardHours,
        cvStatus,
        cvStatusLabel: CV_STATE_LABEL[cvStatus],
        hasCv: cvStatus !== "NONE",
        cvUploadedAfterComment: uploadedAfterLastComment(s.cv),
        placementStatus,
        isMatchedWithChecklist,
        hasPendingChecklist,
        hasPendingPlacement,
        hasPendingAcceptance,
        acceptanceStatus,
        acceptanceFileName,
        acceptanceFileUrl,
        roundInfo,
        // ยังไม่ไปฝึกงานรอบนี้ (BR-58) — อาจารย์ประจำวิชาตั้ง · อาจารย์ที่ปรึกษาดูอย่างเดียว
        notInterning: s.notInterning,
        notInterningReason: s.notInterningReason,
        notInterningAt: s.notInterningAt,
        programPath: studentProgramPath(s), // ฝึกงาน / สหกิจ / ยังไม่เลือก — ป้ายข้างชื่อ + ตัวกรอง "ประเภท"
        // ตรวจสอบโครงสร้างหลักสูตร (UP23) ของรอบปัจจุบัน — ป้ายแดง "ติดวิชา N" ข้างชื่อ (SCRUM-160)
        curriculum: curriculumSummary(s.curriculumChecks.find((c) => c.round === currentRoundOf(s, state)) || null),
        // ชั้นปีปัจจุบัน + ช่วงการฝึก (SCRUM-169): ป้ายข้างชื่อ + ตัวกรอง "ช่วงการฝึก"
        classYear: studentClassYear(s.studentCode, academicTerm.year),
        classYearLabel: classYearLabel(studentClassYear(s.studentCode, academicTerm.year), academicTerm),
        phase: phaseOfStudent(s, state.docWorkflowMap[String(s.id)], windowStarts),
        interviewStatus: bestInterviewView(s.companies, state.docWorkflowMap[String(s.id)]), // ป้ายสถานะสัมภาษณ์ + วันนัด ในคอลัมน์ที่ฝึกงาน (SCRUM-195)
        coopProgress: coopProgress(s.coopApplications), // สถานะสหกิจแบบสั้น (คอลัมน์สถานะ) — null = ไม่ใช่สหกิจ
        // ขั้นเอกสารหลัง Checklist (ฝึกงาน + สหกิจ): ออกหนังสือขอความอนุเคราะห์แล้ว → … → ส่งตัวแล้ว — null = ยังไม่ถึงขั้นเอกสาร
        dispatchStage: studentDispatchStage(
          {
            student: s,
            coopApplications: s.coopApplications,
            docWorkflow: wf,
            placementApproved: s.placement?.status === "APPROVED",
            currentTerm: roundInfo.currentTerm,
            companies: s.companies,
          },
          windowStarts
        ),
        coop: coopActive
          ? {
              companyName: coopActive.companyName,
              positionTitle: coopActive.positionTitle,
              status: coopActive.status,
              statusLabel: coopActive.statusLabel,
              docStep: coopActive.docStep,
              docStepLabel: coopActive.docStepLabel,
            }
          : null,
      };
    });

    const sortBy = (req.query.sortBy as string) || "critical";
    mapped.sort((a: any, b: any) => {
      if (sortBy === "critical" || sortBy === "ready_first") {
        // ready_first = กลับด้านของ "ต้องติดตามก่อน" (พร้อมฝึกงานขึ้นก่อน) แต่ "ยังไม่ไปฝึกงาน" ยังอยู่ท้ายสุดเสมอ
        const rank = (s: any) => sortBy === "ready_first" ? (s.notInterning ? 0 : getStudentRiskPriority(s)) : getStudentRiskPriority(s);
        const pA = rank(a);
        const pB = rank(b);
        if (pA !== pB) {
          return sortBy === "ready_first" ? pB - pA : pA - pB;
        }
        try {
          const codeA = BigInt(a.studentCode);
          const codeB = BigInt(b.studentCode);
          return codeA === codeB ? 0 : codeA > codeB ? -1 : 1;
        } catch {
          return (a.studentCode || "").localeCompare(b.studentCode || "");
        }
      } else if (sortBy === "studentCode_desc") {
        try {
          const codeA = BigInt(a.studentCode);
          const codeB = BigInt(b.studentCode);
          return codeA === codeB ? 0 : codeA > codeB ? -1 : 1;
        } catch {
          return (b.studentCode || "").localeCompare(a.studentCode || "");
        }
      } else if (sortBy === "studentCode_asc") {
        try {
          const codeA = BigInt(a.studentCode);
          const codeB = BigInt(b.studentCode);
          return codeA === codeB ? 0 : codeA < codeB ? -1 : 1;
        } catch {
          return (a.studentCode || "").localeCompare(b.studentCode || "");
        }
      } else if (sortBy === "name_asc") {
        return (a.nameTh || "").localeCompare(b.nameTh || "", "th");
      }
      return 0;
    });

    // กรองตาม Search query
    if (search) {
      const q = search.toLowerCase();
      mapped = mapped.filter(
        (s) =>
          s.studentCode.toLowerCase().includes(q) ||
          s.nameTh.toLowerCase().includes(q) ||
          (s.nameEn && s.nameEn.toLowerCase().includes(q)) ||
          s.email.toLowerCase().includes(q)
      );
    }

    // Filter ตามปีของรหัสนิสิต (2 หลักแรก เช่น 67, 68)
    const yearPrefix = req.query.yearPrefix as string | undefined;
    if (yearPrefix) {
      mapped = mapped.filter((s) => s.studentCode && s.studentCode.startsWith(yearPrefix));
    }

    // ตัวกรอง "ช่วงการฝึก" (SCRUM-169): PREP / READY / INTERNING / DONE
    if (isInternshipPhaseKey(req.query.phase)) {
      const phaseKey = req.query.phase;
      mapped = mapped.filter((s) => s.phase.key === phaseKey);
    }

    // Filter ตาม dropdown "สถานะ"
    const statusFilter = req.query.statusFilter as string | undefined;
    if (statusFilter) {
      switch (statusFilter) {
        case "training_passed":
          mapped = mapped.filter((s) => s.isTrainingComplete);
          break;
        case "training_incomplete":
        case "training_failed":
          mapped = mapped.filter((s) => !s.isTrainingComplete);
          break;
        // CV: ไม่มีการอนุมัติ (cv_approved / cv_pending คงไว้รองรับลิงก์เดิม)
        case "cv_uploaded":
        case "cv_approved":
        case "cv_passed":
          mapped = mapped.filter((s) => s.hasCv);
          break;
        case "cv_waiting":
        case "cv_pending":
          mapped = mapped.filter((s) => s.cvStatus === "WAITING");
          break;
        case "cv_commented":
          mapped = mapped.filter((s) => s.cvStatus === "COMMENTED");
          break;
        case "cv_none":
        case "cv_rejected":
        case "cv_failed":
          mapped = mapped.filter((s) => !s.hasCv);
          break;
        case "checklist_approved":
        case "checklist_passed":
          mapped = mapped.filter((s) => s.checklistStatusCode === "APPROVED");
          break;
        // รอตรวจ = มีบริษัทที่ยื่นแล้วรออาจารย์ตรวจ (ตรงกับตัวเลขบนการ์ด/เมนู) · ไม่ผ่าน = ทุกบริษัทไม่ผ่าน
        case "checklist_pending":
          mapped = mapped.filter((s) => s.hasPendingChecklist);
          break;
        case "checklist_rejected":
        case "checklist_failed":
          mapped = mapped.filter((s) => s.checklistStatusCode === "REJECTED");
          break;
        // แบบตอบรับที่นิสิตอัปโหลดแล้ว รออาจารย์ที่ปรึกษาตรวจ (CR-041)
        case "acceptance_waiting":
          mapped = mapped.filter((s) => s.acceptanceStatus === "WAITING_ADVISOR_APPROVAL");
          break;
        case "placement_approved":
          mapped = mapped.filter((s) => s.placementStatus === "APPROVED");
          break;
        case "placement_pending":
          mapped = mapped.filter((s) => s.placementStatus !== "APPROVED");
          break;
        // การออกฝึกรอบนี้ (BR-58)
        case "not_interning":
          mapped = mapped.filter((s) => s.notInterning);
          break;
        case "interning":
          mapped = mapped.filter((s) => !s.notInterning);
          break;
        default:
          // กลุ่ม "สหกิจศึกษา" ในตัวกรองสถานะ (coopProgress ใน src/utils/coopPostings.ts)
          if (isCoopProgressKey(statusFilter)) mapped = mapped.filter((s) => s.coopProgress?.key === statusFilter);
      }
    }

    // Filter ตาม dropdown "Skill" (Soft/Hard skill)
    const skillFilter = req.query.skillFilter as string | undefined;
    if (skillFilter) {
      switch (skillFilter) {
        case "lack_soft":
          mapped = mapped.filter((s) => isSoftLacking(hoursSummaryOf(s.trainingApprovedSoft, s.trainingApprovedHard, s.trainingApprovedFacultyHard)));
          break;
        case "lack_hard":
          mapped = mapped.filter((s) => isHardLacking(hoursSummaryOf(s.trainingApprovedSoft, s.trainingApprovedHard, s.trainingApprovedFacultyHard)));
          break;
        case "lack_both":
          mapped = mapped.filter((s) => isSoftLacking(hoursSummaryOf(s.trainingApprovedSoft, s.trainingApprovedHard, s.trainingApprovedFacultyHard)) && isHardLacking(hoursSummaryOf(s.trainingApprovedSoft, s.trainingApprovedHard, s.trainingApprovedFacultyHard)));
          break;
      }
    }

    // ตัวกรอง "ประเภท": ฝึกงาน / สหกิจ / ยังไม่เลือกเส้นทาง (studentProgramPath ใน src/utils/coopPostings.ts)
    if (isStudentProgramPath(req.query.programPath)) {
      mapped = mapped.filter((s) => s.programPath === req.query.programPath);
    }

    // สถิติสำหรับกราฟวงกลม: คำนวณจากข้อมูลที่ผ่าน filter ค้นหา/ปี/สถานะ/skill แล้ว
    const chartStats: {
      totalStudents: number;
      checklistStats: Record<string, number>;
      readinessStats: Record<string, number>;
    } = {
      totalStudents: mapped.length,
      checklistStats: { reviewed: 0, pending: 0, failed: 0 },
      readinessStats: { registered: 0, cvUploaded: 0, noData: 0, hoursIncomplete: 0, trainingComplete: 0 },
    };

    mapped.forEach((s) => {
      chartStats.checklistStats[s.checklistStatusKey] = (chartStats.checklistStats[s.checklistStatusKey] || 0) + 1;
      chartStats.readinessStats[s.readinessStatusKey] = (chartStats.readinessStats[s.readinessStatusKey] || 0) + 1;
    });

    // กรองตาม Chart ที่คลิกถ้ามี
    if (chartType && chartKey) {
      if (chartType === "checklist") {
        mapped = mapped.filter((s) => s.checklistStatusKey === chartKey);
      } else if (chartType === "readiness") {
        mapped = mapped.filter((s) => s.readinessStatusKey === chartKey);
      }
    }

    const total = mapped.length;
    const paginated = mapped.slice(skip, skip + limitNum);

    res.json({
      success: true,
      students: paginated,
      total,
      // จำนวนนิสิตที่ "ยังไม่ไปฝึกงาน" ในผลลัพธ์ปัจจุบัน — แสดง "ไปฝึก X · ยังไม่ไปฝึก Y" ใต้ตาราง
      notInterningCount: mapped.filter((s) => s.notInterning).length,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum) || 1,
      chartStats,
    });
  } catch (err) {
    console.error("GET /api/advisor/students error:", err);
    res.status(500).json({ success: false, message: "ดึงรายชื่อนิสิตไม่สำเร็จ" });
  }
});

// ==========================================
// 2.1 สรุปรายบริษัท (CR-025 · FR-RPT-06) — ดูอย่างเดียว
// อาจารย์ที่ปรึกษาเห็นนิสิตทั้งสาขา (ตกลงกับผู้ใช้ 9 ธ.ค. 2569): สาขาในข้อมูลอาจารย์ + สาขาของนิสิตในที่ปรึกษา / นิเทศ
// ==========================================
router.get("/company-summary", async (req: Request, res: Response) => {
  try {
    const staffId = req.staff!.id;
    const mine = await prisma.student.findMany({
      where: { isDropped: false, OR: [advisedBy(staffId), { supervisorId: staffId }] },
      select: { major: true, curriculum: true },
    });
    const codes = advisorSummaryMajorCodes(req.staff?.department, mine.map((s) => s.major || s.curriculum));
    const result = await loadCompanySummary(
      (s) => {
        const code = findMajor(s.major || s.curriculum)?.code;
        return Boolean(code && codes.includes(code));
      },
      companySummaryFiltersFromQuery(req.query)
    );
    const names = codes.map((c) => findMajor(c)?.name || c);
    res.json({ success: true, scopeLabel: names.length ? `สาขา${names.join(" · ")}` : "", ...result });
  } catch (err) {
    console.error("GET /api/advisor/company-summary error:", err);
    res.status(500).json({ success: false, message: "โหลดสรุปรายบริษัทไม่สำเร็จ" });
  }
});

// ==========================================
// 3. Batch ตั้งสถานะ Checklist นิสิตหลายคนพร้อมกัน
// ==========================================
/**
 * แยกนิสิตที่เปลี่ยนผล Checklist ไม่ได้ เพราะออกหนังสือขอความอนุเคราะห์แล้ว (BR-45.1)
 * — ไม่งั้นอาจารย์ตั้ง "ไม่ผ่าน" แล้วนิสิตยื่นบริษัทใหม่เองได้ ทั้งที่หนังสือฉบับเดิมยังใช้อยู่
 */
async function splitByLetterLock(ids: number[], status: string): Promise<{ allowed: number[]; locked: number[] }> {
  const docMap = (await loadSuperAdminState()).docWorkflowMap;
  const locked = ids.filter((id) => checklistChangeBlockReason(docMap[String(id)], status));
  return { allowed: ids.filter((id) => !locked.includes(id)), locked };
}

const LETTER_LOCK_ALL_MESSAGE =
  "นิสิตที่เลือกทุกคนออกหนังสือขอความอนุเคราะห์แล้ว จึงเปลี่ยนผล Checklist ไม่ได้ — ถ้าต้องแก้ ติดต่อเจ้าหน้าที่ให้ยกเลิกหนังสือก่อน";
const letterLockSkipNote = (n: number) => (n > 0 ? ` · ข้าม ${n} คนที่ออกหนังสือขอความอนุเคราะห์แล้ว` : "");

router.put("/batch-checklist-status", async (req: Request, res: Response) => {
  try {
    const advisorStaffId = req.staff!.id;
    const { studentIds, status, note } = req.body;

    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ success: false, message: "กรุณาเลือกนิสิตอย่างน้อย 1 คน" });
    }

    if (!["APPROVED", "REJECTED", "PENDING"].includes(status)) {
      return res.status(400).json({ success: false, message: "สถานะไม่ถูกต้อง" });
    }

    // ตรวจสอบว่าเป็นนิสิตของอาจารย์คนนี้จริง
    const validStudents = await prisma.student.findMany({
      where: {
        id: { in: studentIds.map((id: any) => parseInt(id, 10)) },
        ...advisedBy(advisorStaffId),
      },
      select: { id: true },
    });

    const ownIds = validStudents.map((s) => s.id);
    if (ownIds.length === 0) {
      return res.status(403).json({ success: false, message: "ไม่มีนิสิตในความดูแลที่ตรงกับที่เลือก" });
    }
    const { allowed: validIds, locked } = await splitByLetterLock(ownIds, status);
    if (validIds.length === 0) {
      return res.status(400).json({ success: false, message: LETTER_LOCK_ALL_MESSAGE });
    }

    // อัปเดตสถานะ Checklist ของทุกบริษัทที่นิสิตส่ง
    const updateResult = await prisma.company.updateMany({
      where: { studentId: { in: validIds } },
      data: {
        checklistStatus: status,
        checklistNote: note || null,
        reviewedById: req.session.user!.id,
        reviewedAt: new Date(),
      },
    });

    if (status !== "PENDING" && updateResult.count > 0) {
      // แจ้งเฉพาะนิสิตที่มีบริษัทถูกอัปเดตจริง
      const withCompanies = await prisma.company.findMany({ where: { studentId: { in: validIds } }, select: { studentId: true }, distinct: ["studentId"] });
      await notifyStudents(withCompanies.map((c) => c.studentId), checklistResultPayload(status, note));
    }

    res.json({
      success: true,
      message: `อัปเดตสถานะ Checklist ให้กับนิสิต ${validIds.length} คน (${updateResult.count} บริษัท) เรียบร้อยแล้ว${letterLockSkipNote(locked.length)}`,
    });
  } catch (err) {
    console.error("PUT /api/advisor/batch-checklist-status error:", err);
    res.status(500).json({ success: false, message: "บันทึกสถานะไม่สำเร็จ" });
  }
});

// ==========================================
// 3.1 Batch ตั้งสถานะนิสิต (Checklist หรือ ข้อมูลบริษัทที่เข้าฝึกงาน)
// ==========================================
router.put("/batch-status", async (req: Request, res: Response) => {
  try {
    const advisorStaffId = req.staff!.id;
    const { studentIds, statusType, status, note } = req.body;

    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ success: false, message: "กรุณาเลือกนิสิตอย่างน้อย 1 คน" });
    }

    if (!["checklist", "placement"].includes(statusType)) {
      return res.status(400).json({ success: false, message: "ประเภทสถานะไม่ถูกต้อง (ต้องเป็น checklist หรือ placement)" });
    }

    if (!["APPROVED", "REJECTED", "PENDING"].includes(status)) {
      return res.status(400).json({ success: false, message: "สถานะไม่ถูกต้อง" });
    }

    // ตรวจสอบว่าเป็นนิสิตของอาจารย์ที่ปรึกษาคนนี้จริง
    const validStudents = await prisma.student.findMany({
      where: {
        id: { in: studentIds.map((id: any) => parseInt(id, 10)) },
        ...advisedBy(advisorStaffId),
      },
      select: { id: true },
    });

    const validIds = validStudents.map((s) => s.id);
    if (validIds.length === 0) {
      return res.status(403).json({ success: false, message: "ไม่มีนิสิตในความดูแลที่ตรงกับที่เลือก" });
    }

    if (statusType === "checklist") {
      const split = await splitByLetterLock(validIds, status);
      if (split.allowed.length === 0) {
        return res.status(400).json({ success: false, message: LETTER_LOCK_ALL_MESSAGE });
      }
      validIds.splice(0, validIds.length, ...split.allowed);
      // ไม่ทับผลที่ที่ปรึกษาอีกท่านตรวจแล้ว (SCRUM-149) — จะเปลี่ยนต้องกดทีละบริษัทและยืนยัน
      const me = req.session.user!.id;
      const skipped = await prisma.company.count({
        where: { studentId: { in: validIds }, checklistStatus: { notIn: ["PENDING", status] }, reviewedById: { not: null, notIn: [me] } },
      });
      const updateResult = await prisma.company.updateMany({
        where: { studentId: { in: validIds }, OR: [{ checklistStatus: "PENDING" }, { reviewedById: null }, { reviewedById: me }] },
        data: {
          checklistStatus: status,
          checklistNote: note || null,
          reviewedById: req.session.user!.id,
          reviewedAt: new Date(),
        },
      });

      if (status !== "PENDING" && updateResult.count > 0) {
      // แจ้งเฉพาะนิสิตที่มีบริษัทถูกอัปเดตจริง
      const withCompanies = await prisma.company.findMany({ where: { studentId: { in: validIds }, checklistStatus: status, reviewedById: me }, select: { studentId: true }, distinct: ["studentId"] });
      await notifyStudents(withCompanies.map((c) => c.studentId), checklistResultPayload(status, note));
    }

      return res.json({
        success: true,
        message: `อัปเดตสถานะ Checklist ให้กับนิสิต ${validIds.length} คน (${updateResult.count} บริษัท) เรียบร้อยแล้ว${letterLockSkipNote(split.locked.length)}${skipped ? ` · ข้าม ${skipped} บริษัทที่ที่ปรึกษาอีกท่านตรวจแล้ว (เปลี่ยนผลได้ทีละบริษัท)` : ""}`,
      });
    } else if (statusType === "placement") {
      await Promise.all(
        validIds.map((sid) =>
          prisma.internshipPlacement.upsert({
            where: { studentId: sid },
            create: {
              studentId: sid,
              status,
              note: note || null,
              reviewedById: req.session.user!.id,
              reviewedAt: new Date(),
            },
            update: {
              status,
              note: note || null,
              reviewedById: req.session.user!.id,
              reviewedAt: new Date(),
            },
          })
        )
      );

      if (status !== "PENDING") await notifyStudents(validIds, placementResultPayload(status, note));

      return res.json({
        success: true,
        message: `อัปเดตสถานะที่ฝึกงานให้กับนิสิต ${validIds.length} คน เรียบร้อยแล้ว`,
      });
    }
  } catch (err) {
    console.error("PUT /api/advisor/batch-status error:", err);
    res.status(500).json({ success: false, message: "บันทึกสถานะไม่สำเร็จ" });
  }
});

// ==========================================
// 4. ดู Checklist ของนิสิตรายบุคคล (สำหรับอาจารย์ที่ปรึกษา)
// ==========================================
router.get("/students/:studentId/checklist", async (req: Request, res: Response) => {
  try {
    const advisorStaffId = req.staff!.id;
    const studentId = parseInt(req.params.studentId as string, 10);

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      include: {
        user: true,
        placement: true,
        advisors: ADVISOR_LINKS,
        companies: {
          include: {
            answers: {
              include: {
                checklistItem: {
                  include: { section: true },
                },
              },
            },
          },
          orderBy: { id: "asc" },
        },
      },
    });

    if (!student) {
      return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    }

    const isCourseAdminOrStaff = Boolean(
      req.staff?.isCourseAdmin ||
        req.staff?.isStaff ||
        req.session.user!.role === "ADMIN" ||
        req.session.user!.role === "STAFF"
    );

    // ตรวจสอบสิทธิ์ (ถ้าไม่ใช่ ADMIN / STAFF ต้องเป็นอาจารย์ที่ปรึกษาหรือนิเทศก์ของนิสิต)
    if (
      !isCourseAdminOrStaff &&
      !isAdvisorOf(student, advisorStaffId) &&
      student.supervisorId !== advisorStaffId
    ) {
      return res.status(403).json({
        success: false,
        message: "คุณไม่มีสิทธิ์เข้าดู Checklist ของนิสิตที่ไม่ได้อยู่ในความดูแล",
      });
    }

    // ดึง Checklist Template ตามเวอร์ชันที่นิสิตยื่น (หรือ Active Version)
    const primaryCompany = student.companies?.[0];
    const targetVersionId = primaryCompany?.checklistVersionId;

    let targetVersion = targetVersionId
      ? await prisma.checklistVersion.findUnique({
          where: { id: targetVersionId },
          include: {
            sections: {
              orderBy: { order: "asc" },
              include: { items: { orderBy: { order: "asc" } } },
            },
          },
        })
      : null;

    if (!targetVersion) {
      // ยังไม่ได้ยื่น -> แบบฟอร์มตามสาขาของนิสิต (ไม่มีแบบฟอร์มเฉพาะสาขา -> แบบฟอร์มกลาง)
      const formId = await getChecklistFormIdForMajor(student.major);
      targetVersion = await prisma.checklistVersion.findFirst({
        where: formId ? { id: formId } : { status: "ACTIVE" },
        include: {
          sections: {
            orderBy: { order: "asc" },
            include: { items: { orderBy: { order: "asc" } } },
          },
        },
      });
    }

    if (!targetVersion) {
      targetVersion = await prisma.checklistVersion.findFirst({
        orderBy: { id: "asc" },
        include: {
          sections: {
            orderBy: { order: "asc" },
            include: { items: { orderBy: { order: "asc" } } },
          },
        },
      });
    }

    const sections = targetVersion?.sections || [];

    const activeRole = req.session.user?.activeRole || req.session.user?.role;
    const isActingAsAdvisor = (activeRole === "ADVISOR");

    const canReview = Boolean(
      isActingAsAdvisor && isAdvisorOf(student, advisorStaffId)
    );

    const isMatchedWithChecklist = student.placement
      ? checkPlacementMatchesChecklist(student.placement, student.companies || [])
      : false;

    const state = await loadSuperAdminState();
    const wfKey = String(student.id);
    const acceptanceWorkflow = state.docWorkflowMap[wfKey] || null;
    const studentArchives = state.archivedApplications.filter(
      (a) => a.studentId === student.id || a.studentCode === student.studentCode
    );

    res.json({
      success: true,
      canReview,
      student: {
        id: student.id,
        studentCode: student.studentCode,
        nameTh: student.nameTh,
        nameEn: student.nameEn,
        nickname: student.nickname,
        year: student.year,
        major: student.major,
        gpa: student.gpa,
        email: student.user.email,
        phone: student.phone,
        lineId: student.lineId,
      },
      sections,
      // info = ข้อมูลบริษัท/ผู้ติดต่อของแต่ละบริษัท (นิสิตยื่น Checklist ได้หลายบริษัท — src/utils/multiCompany.ts)
      companies: withCompanyInfo(await withReviewerName(student.companies), state.companyInfoById, student.placement),
      needsCompanyChoice: needsCompanyChoice(student.companies, chosenCompanyId(state.companyChoiceByStudent, student.id, student.companies)),
      chosenCompanyId: chosenCompanyId(state.companyChoiceByStudent, student.id, student.companies),
      pausedCompanyIds: pausedInternshipCompanyIds(student.companies, chosenCompanyId(state.companyChoiceByStudent, student.id, student.companies)),
      acceptanceWorkflow,
      archivedApplications: studentArchives,
      // บริษัทที่อาจารย์ที่ปรึกษาอนุญาตให้นิสิตแก้ไขข้อมูลบริษัท/ผู้ติดต่อ (หลังอนุมัติ Checklist)
      editUnlockedCompanyIds: (student.companies || [])
        .filter((c) => state.companyInfoEditUnlocks?.[String(c.id)])
        .map((c) => c.id),
      placement: student.placement
        ? {
            ...student.placement,
            isMatchedWithChecklist,
          }
        : null,
    });
  } catch (err) {
    console.error("GET /api/advisor/students/:id/checklist error:", err);
    res.status(500).json({ success: false, message: "ดึงข้อมูล Checklist นิสิตไม่สำเร็จ" });
  }
});

// ==========================================
// 5. บันทึกผลการตรวจ Checklist ของบริษัทใดบริษัทหนึ่ง
// ==========================================
router.put("/companies/:companyId/checklist-review", async (req: Request, res: Response) => {
  try {
    const advisorStaffId = req.staff!.id;
    const companyId = parseInt(req.params.companyId as string, 10);
    const { status, note } = req.body;

    if (!["APPROVED", "REJECTED", "PENDING"].includes(status)) {
      return res.status(400).json({ success: false, message: "สถานะไม่ถูกต้อง" });
    }

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      include: { student: { include: { advisors: ADVISOR_LINKS } } },
    });

    if (!company) {
      return res.status(404).json({ success: false, message: "ไม่พบบริษัท" });
    }

    // สิทธิ์การตรวจประเมิน Checklist:
    // ต้องเป็นอาจารย์ที่ปรึกษาของนิสิตคนนี้เท่านั้น (คนใดคนหนึ่งในรายชื่อที่ปรึกษา และอยู่ในบทบาทที่ปรึกษา)
    const activeRole = req.session.user?.activeRole || req.session.user?.role;
    if (activeRole !== "ADVISOR") {
      return res.status(403).json({
        success: false,
        message: "เฉพาะอาจารย์ที่ปรึกษาในบทบาทที่ปรึกษาเท่านั้นที่สามารถตรวจประเมิน Checklist ได้",
      });
    }

    if (!isAdvisorOf(company.student, advisorStaffId)) {
      return res.status(403).json({
        success: false,
        message: "ไม่มีสิทธิ์ประเมิน Checklist (สิทธิ์นี้เป็นของอาจารย์ที่ปรึกษาที่ดูแลนิสิตคนนี้เท่านั้น)",
      });
    }

    // ออกหนังสือขอความอนุเคราะห์แล้ว → เปลี่ยนผลไม่ได้ (BR-45.1)
    const letterLock = checklistChangeBlockReason((await loadSuperAdminState()).docWorkflowMap[String(company.studentId)], status);
    if (letterLock) return res.status(400).json({ success: false, message: letterLock });

    // ที่ปรึกษาอีกคนตรวจไว้แล้ว (SCRUM-149): ผลเดียวกัน = ไม่ต้องบันทึกซ้ำ · เปลี่ยนผล = ถามก่อน
    const other = otherAdvisorReview(
      { decided: company.checklistStatus !== "PENDING" && Boolean(company.reviewedById), byMe: company.reviewedById === req.session.user!.id, status: company.checklistStatus, note: company.checklistNote },
      { status, note }
    );
    if (other && req.body.confirmChange !== true) {
      const by = (await reviewerNames([company.reviewedById])).get(company.reviewedById!) || "อาจารย์อีกท่าน";
      const did = `${by} ${company.checklistStatus === "APPROVED" ? "อนุมัติ" : "ไม่อนุมัติ"} Checklist นี้ไปแล้ว`;
      if (other === "SAME") return res.json({ success: true, message: `${did} ไม่ต้องตรวจซ้ำ`, company });
      return res.status(409).json({ success: false, needConfirm: true, message: `${did}\n\nต้องการบันทึกผลของคุณแทนหรือไม่?` });
    }

    const updated = await prisma.company.update({
      where: { id: companyId },
      data: {
        checklistStatus: status,
        checklistNote: note || null,
        reviewedById: req.session.user!.id,
        reviewedAt: new Date(),
      },
    });

    // เปลี่ยนผลตรวจแล้ว → ยกเลิกการอนุญาตแก้ไขข้อมูลบริษัทที่ค้างอยู่ (ถ้ามี)
    if (status !== "APPROVED") {
      const reviewState = await loadSuperAdminState();
      if (reviewState.companyInfoEditUnlocks?.[String(companyId)]) {
        delete reviewState.companyInfoEditUnlocks[String(companyId)];
        await saveSuperAdminState(reviewState);
      }
    }

    if (status !== "PENDING") {
      await notifyStudents([company.studentId], checklistResultPayload(status, note, company.name, company.id));
    }

    res.json({
      success: true,
      message: "บันทึกผลการตรวจ Checklist เรียบร้อยแล้ว",
      company: updated,
    });
  } catch (err) {
    console.error("PUT /api/advisor/companies/:id/checklist-review error:", err);
    res.status(500).json({ success: false, message: "บันทึกผลตรวจไม่สำเร็จ" });
  }
});

// ==========================================
// 5.1 อนุญาต / ยกเลิกการอนุญาต ให้นิสิตแก้ไขข้อมูลบริษัทและผู้ติดต่อ หลัง Checklist อนุมัติแล้ว
//     (แก้ได้เฉพาะข้อมูลบริษัท/ผู้ติดต่อ ไม่รวมชื่อบริษัทและคำตอบ Checklist — ใช้ได้ 1 ครั้งต่อการอนุญาต)
// ==========================================
router.put("/companies/:companyId/allow-info-edit", async (req: Request, res: Response) => {
  try {
    const advisorStaffId = req.staff!.id;
    const companyId = parseInt(req.params.companyId as string, 10);
    const allow = Boolean(req.body?.allow);

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      include: { student: { include: { advisors: ADVISOR_LINKS } } },
    });
    if (!company) {
      return res.status(404).json({ success: false, message: "ไม่พบบริษัท" });
    }

    const activeRole = req.session.user?.activeRole || req.session.user?.role;
    if (
      activeRole !== "ADVISOR" ||
      !isAdvisorOf(company.student, advisorStaffId)
    ) {
      return res.status(403).json({
        success: false,
        message: "เฉพาะอาจารย์ที่ปรึกษาที่ดูแลนิสิตคนนี้เท่านั้นที่อนุญาตให้แก้ไขข้อมูลได้",
      });
    }
    if (company.checklistStatus !== "APPROVED") {
      return res.status(400).json({
        success: false,
        message: "อนุญาตให้แก้ไขได้เฉพาะ Checklist ที่อนุมัติแล้ว (กรณีอื่นนิสิตแก้ไขได้อยู่แล้ว)",
      });
    }

    const state = await loadSuperAdminState();
    state.companyInfoEditUnlocks = state.companyInfoEditUnlocks || {};
    const key = String(company.id);
    if (allow) {
      state.companyInfoEditUnlocks[key] = {
        companyId: company.id,
        studentId: company.studentId,
        unlockedBy: req.staff?.name || req.session.user?.username || "",
        unlockedAt: new Date().toISOString(),
      };
    } else {
      delete state.companyInfoEditUnlocks[key];
    }
    await saveSuperAdminState(state);

    if (allow) {
      await notifyStudents([company.studentId], {
        type: "COMPANY_INFO_EDIT_UNLOCKED",
        category: "account",
        title: `อาจารย์ที่ปรึกษาเปิดให้แก้ไขข้อมูลบริษัท ${company.name}`,
        message: "แก้ไขข้อมูลบริษัท/ผู้ติดต่อได้ 1 ครั้ง (ไม่รวมชื่อบริษัทและคำตอบ Checklist)",
        link: "/status-all",
        entityType: "Company",
        entityId: company.id,
      });
    }

    res.json({
      success: true,
      allowed: allow,
      message: allow
        ? "อนุญาตให้นิสิตแก้ไขข้อมูลบริษัท/ผู้ติดต่อแล้ว (สถานะ Checklist ยังคงอนุมัติ)"
        : "ยกเลิกการอนุญาตแก้ไขแล้ว",
    });
  } catch (err) {
    console.error("PUT /api/advisor/companies/:id/allow-info-edit error:", err);
    res.status(500).json({ success: false, message: "บันทึกไม่สำเร็จ" });
  }
});

// ==========================================
// 5.1.1 UP23: นิสิตติดวิชา → อนุญาตให้ทำต่อ / เปิดให้แก้ UP23 ที่ล็อกแล้ว (ประชุม 22 ธ.ค. 2569)
// เฉพาะอาจารย์ที่ปรึกษาของนิสิตคนนั้น — อาจารย์ประจำวิชา / เจ้าหน้าที่ดูอย่างเดียว · กติกา src/utils/curriculumCheck.ts
// ==========================================
// รายชื่อนิสิตในที่ปรึกษา + ผล UP23 ของรอบปัจจุบัน (เมนู "โครงสร้างหลักสูตร (UP23)" ใน /advisor-dashboard)
router.get("/up23-checks", async (req: Request, res: Response) => {
  try {
    if (!isAdvisorActiveRole(req)) {
      return res.status(403).json({ success: false, message: "เฉพาะอาจารย์ที่ปรึกษา (ไม่ใช่โหมดอาจารย์นิเทศก์) เท่านั้นที่พิจารณา UP23 ได้" });
    }
    const state = await loadSuperAdminState();
    const students = await prisma.student.findMany({
      where: { ...advisedBy(req.staff!.id), isDropped: false },
      select: {
        id: true,
        studentCode: true,
        nameTh: true,
        major: true,
        semester: true,
        academicYear: true,
        curriculumChecks: true,
        _count: { select: { companies: true } },
      },
    });
    const rows = students.map((s) => {
      const round = currentRoundOf(s, state);
      const check = s.curriculumChecks.find((c) => c.round === round) || null;
      const view = curriculumCheckStaffView(check);
      return {
        student: { id: s.id, studentCode: s.studentCode, nameTh: s.nameTh, major: s.major },
        round,
        status: up23Status(check),
        changedToPassed: up23ChangedToPassed(check),
        canUnlockEdit: up23UnlockEditError(check, s._count.companies) === null,
        check: view && { ...view, failedCourses: view.failedCourses.map((c) => ({ ...c, gradeLabel: gradeLabel(c.grade) })) },
      };
    });
    res.json({ success: true, students: sortUp23Rows(rows) });
  } catch (err) {
    console.error("GET /api/advisor/up23-checks error:", err);
    res.status(500).json({ success: false, message: "โหลดผลตรวจสอบโครงสร้างหลักสูตรไม่สำเร็จ" });
  }
});

async function loadOwnAdviseeUp23(req: Request, res: Response) {
  const studentId = parseInt(req.params.studentId as string, 10);
  const student = Number.isInteger(studentId)
    ? await prisma.student.findUnique({
        where: { id: studentId },
        select: { id: true, nameTh: true, semester: true, academicYear: true, advisorId: true, advisors: ADVISOR_LINKS, _count: { select: { companies: true } } },
      })
    : null;
  if (!student) {
    res.status(404).json({ success: false, message: "ไม่พบนิสิต" });
    return null;
  }
  if (!isAdvisorActiveRole(req) || !isAdvisorOf(student, req.staff!.id)) {
    res.status(403).json({ success: false, message: "เฉพาะอาจารย์ที่ปรึกษาที่ดูแลนิสิตคนนี้เท่านั้นที่พิจารณา UP23 ได้" });
    return null;
  }
  const { check } = await findCurrentCurriculumCheck(student);
  // นิสิตแก้ผลหลังจากอาจารย์เปิดหน้านี้ → ให้ดูข้อมูลล่าสุดก่อนตัดสินใจ
  if (check && String(req.body?.updatedAt || "") !== check.updatedAt.toISOString()) {
    res.status(409).json({ success: false, message: "นิสิตเพิ่งแก้ผล UP23 — โหลดหน้าใหม่เพื่อดูข้อมูลล่าสุดก่อน" });
    return null;
  }
  return { student, check, by: req.staff?.name || req.session.user?.username || "" };
}

const UP23_CHANGED_MESSAGE = "ข้อมูล UP23 มีการเปลี่ยนแปลงระหว่างบันทึก — โหลดหน้าใหม่แล้วลองอีกครั้ง";

router.put("/students/:studentId/curriculum-check/allow", async (req: Request, res: Response) => {
  try {
    const ctx = await loadOwnAdviseeUp23(req, res);
    if (!ctx) return;
    const error = up23AllowError(ctx.check, req.body?.reason);
    if (error || !ctx.check) return res.status(400).json({ success: false, message: error });

    const now = new Date();
    const reason = String(req.body.reason).trim();
    const saved = await prisma.curriculumCheck.updateMany({
      where: { id: ctx.check.id, updatedAt: ctx.check.updatedAt, allowedAt: null },
      data: {
        allowedAt: now,
        allowedBy: ctx.by,
        allowedReason: reason,
        reviewLog: [...up23ReviewLog(ctx.check.reviewLog), { action: "ALLOW", at: now.toISOString(), by: ctx.by, reason }] as any,
        updatedAt: ctx.check.updatedAt, // คงวันที่นิสิตตรวจไว้ (หน้าเว็บแสดงเป็น "ตรวจเมื่อ")
      },
    });
    if (saved.count === 0) return res.status(409).json({ success: false, message: UP23_CHANGED_MESSAGE });

    await notifyStudents([ctx.student.id], {
      type: "UP23_ALLOWED",
      category: "account",
      title: "อาจารย์ที่ปรึกษาอนุญาตให้ทำขั้นตอนต่อไปได้ (UP23)",
      message: "คุณยื่น Checklist / สมัครสหกิจได้แล้ว แม้มีวิชาติดอยู่",
      link: "/status-all",
      entityType: "Student",
      entityId: ctx.student.id,
    });
    res.json({ success: true, message: `อนุญาตให้ ${ctx.student.nameTh} ทำขั้นตอนต่อไปได้แล้ว` });
  } catch (err) {
    console.error("PUT /api/advisor/students/:id/curriculum-check/allow error:", err);
    res.status(500).json({ success: false, message: "บันทึกไม่สำเร็จ" });
  }
});

router.put("/students/:studentId/curriculum-check/unlock-edit", async (req: Request, res: Response) => {
  try {
    const ctx = await loadOwnAdviseeUp23(req, res);
    if (!ctx) return;
    const error = up23UnlockEditError(ctx.check, ctx.student._count.companies);
    if (error || !ctx.check) return res.status(400).json({ success: false, message: error });

    const now = new Date();
    const saved = await prisma.curriculumCheck.updateMany({
      where: { id: ctx.check.id, updatedAt: ctx.check.updatedAt, editUnlockedAt: null },
      data: {
        editUnlockedAt: now,
        editUnlockedBy: ctx.by,
        reviewLog: [...up23ReviewLog(ctx.check.reviewLog), { action: "UNLOCK_EDIT", at: now.toISOString(), by: ctx.by }] as any,
        updatedAt: ctx.check.updatedAt,
      },
    });
    if (saved.count === 0) return res.status(409).json({ success: false, message: UP23_CHANGED_MESSAGE });

    await notifyStudents([ctx.student.id], {
      type: "UP23_EDIT_UNLOCKED",
      category: "account",
      title: "อาจารย์ที่ปรึกษาเปิดให้แก้ผลตรวจสอบโครงสร้างหลักสูตร (UP23)",
      message: "แก้ได้ 1 ครั้ง — บันทึกแล้วระบบจะล็อกอีกครั้ง",
      link: "/status-all",
      entityType: "Student",
      entityId: ctx.student.id,
    });
    res.json({ success: true, message: `เปิดให้ ${ctx.student.nameTh} แก้ UP23 ได้ 1 ครั้งแล้ว` });
  } catch (err) {
    console.error("PUT /api/advisor/students/:id/curriculum-check/unlock-edit error:", err);
    res.status(500).json({ success: false, message: "บันทึกไม่สำเร็จ" });
  }
});

// ==========================================
// 5.2 ตรวจบริษัทที่นิสิตในที่ปรึกษาเพิ่มใหม่ (CR-042 · BR-35 · ตรรกะ src/utils/companyReview.ts)
// อาจารย์ที่ปรึกษา: ยืนยันชื่อ (แก้ตัวสะกดได้) / ยุบรวมกับบริษัทเดิม / ย้อนกลับการยุบรวมของตัวเอง
// แก้ข้อมูลอื่นในฐานข้อมูลบริษัทกลางไม่ได้ · ทำได้เฉพาะแถวของนิสิตในที่ปรึกษาตัวเองที่ยังไม่ออกหนังสือ
// ==========================================
function isAdvisorActiveRole(req: Request): boolean {
  const activeRole = req.session.user?.activeRole || req.session.user?.role;
  return activeRole === "ADVISOR";
}

const COMPANY_REVIEW_FORBIDDEN = "เฉพาะอาจารย์ที่ปรึกษา (ไม่ใช่โหมดอาจารย์นิเทศก์) เท่านั้นที่ตรวจบริษัทใหม่ได้";

async function loadOwnCompanyReview(advisorStaffId: number, state: SuperAdminState) {
  const students = await prisma.student.findMany({
    where: { ...advisedBy(advisorStaffId), isDropped: false },
    select: {
      id: true,
      studentCode: true,
      nameTh: true,
      companies: { select: { id: true, name: true, checklistStatus: true, programType: true } },
      placement: {
        select: {
          id: true,
          companyId: true,
          companyNameTh: true,
          status: true,
          province: true,
          companyAddress: true,
          contactPersonName: true,
          companyPhone1: true,
          companyEmail: true,
          position: true,
        },
      },
    },
  });
  const items = buildCompanyReviewItems(
    students.map((s) => toReviewStudent(s, state.companyInfoById)),
    state.companyMasterData,
    state.docWorkflowMap,
    state.dismissedCompanyNames || []
  );
  return { items, students };
}

function reviewItemPayload(item: CompanyReviewItem, state: SuperAdminState) {
  const master = state.companyMasterData;
  const province = item.province || item.pending?.province || "";
  // แจ้งนิสิตให้แก้จังหวัดนี้ไปแล้ว (ยังไม่แก้)
  const askedAt = item.students
    .flatMap((r) => r.companyIds)
    .map((id) => state.companyInfoEditUnlocks?.[String(id)])
    .filter((u) => u?.wrongProvince && normProvince(u.wrongProvince) === normProvince(item.province))
    .map((u) => u!.unlockedAt)
    .sort()
    .pop();
  return {
    key: item.key,
    name: item.name,
    province,
    provinceKey: normProvince(item.province),
    // ชื่อนี้มีในฐานข้อมูลกลางแล้วที่จังหวัดอื่น = รายการนี้เป็นสาขาใหม่
    otherBranches: otherBranchProvinces(master, item.name, item.province),
    // บริษัทเดิมแต่จังหวัดใหม่ → หน้าเว็บมีแค่ "ยืนยันสาขานี้" / "จังหวัดผิด ให้นิสิตแก้" (SCRUM-193)
    isBranch: isNewBranchItem(item, master),
    provinceFixAskedAt: askedAt || null,
    address: item.pending?.address || "",
    submittedByStudentName: item.pending?.submittedByStudentName || "",
    students: item.students,
    editableCount: item.students.filter((r) => !r.letterIssued).length,
  };
}

router.get("/company-review", async (req: Request, res: Response) => {
  try {
    if (!isAdvisorActiveRole(req)) return res.status(403).json({ success: false, message: COMPANY_REVIEW_FORBIDDEN });
    const advisorStaffId = req.staff!.id;
    const state = await loadSuperAdminState();
    const { items } = await loadOwnCompanyReview(advisorStaffId, state);
    const actor = { role: "ADVISOR" as const, staffId: advisorStaffId };
    const logs = (state.companyMergeLogs || [])
      .filter((l) => l.byRole === "ADVISOR" && l.byStaffId === advisorStaffId)
      .slice(0, 50)
      .map((l) => ({
        id: l.id,
        mergedAt: l.mergedAt,
        fromName: l.fromName,
        targetName: l.targetName,
        studentCount: l.studentIds.length,
        undoneAt: l.undoneAt || null,
        undoBlockReason: undoBlockReason(l, state.docWorkflowMap, actor),
      }));
    res.json({
      success: true,
      items: items.map((i) => reviewItemPayload(i, state)),
      targets: mergeTargetCompanies(state.companyMasterData).map((c) => ({
        id: c.id,
        nameTh: c.nameTh,
        nameEn: c.nameEn && c.nameEn !== "-" ? c.nameEn : "",
        province: c.province && c.province !== "-" ? c.province : "",
        provinceKey: normProvince(c.province),
      })),
      logs,
    });
  } catch (err) {
    console.error("GET /api/advisor/company-review error:", err);
    res.status(500).json({ success: false, message: "ดึงรายการบริษัทใหม่ไม่สำเร็จ" });
  }
});

// ยืนยันชื่อบริษัท (แก้ตัวสะกดได้) → เข้าฐานข้อมูลกลางเป็น "ยืนยันแล้ว"
router.post("/company-review/confirm", async (req: Request, res: Response) => {
  try {
    if (!isAdvisorActiveRole(req)) return res.status(403).json({ success: false, message: COMPANY_REVIEW_FORBIDDEN });
    const advisorStaffId = req.staff!.id;
    const key = String(req.body?.key || "");
    const state = await loadSuperAdminState();
    const { items, students } = await loadOwnCompanyReview(advisorStaffId, state);
    const item = items.find((i) => i.key === key);
    if (!item) {
      return res.status(404).json({ success: false, message: "ไม่พบบริษัทนี้ในรายการรอตรวจของนิสิตในที่ปรึกษา (อาจถูกตรวจไปแล้ว)" });
    }

    // บริษัทเดิมแต่จังหวัดใหม่: ยืนยันแค่สาขา ใช้ชื่อเดิม (SCRUM-193)
    const isBranch = isNewBranchItem(item, state.companyMasterData);
    const nameInput = isBranch ? item.name : req.body?.nameTh;
    const error = validateConfirmName(nameInput, item, state.companyMasterData);
    if (error) return res.status(400).json({ success: false, message: error });
    const finalName = isBranch ? item.name : cleanCompanyName(nameInput);
    const renamed = finalName !== item.name;
    const rows = editableRows(item);

    if (renamed) {
      await prisma.company.updateMany({ where: { id: { in: rows.companyIds } }, data: { name: finalName } });
      await prisma.internshipPlacement.updateMany({ where: { id: { in: rows.placementIds } }, data: { companyNameTh: finalName } });
    }

    const nowIso = new Date().toISOString();
    const verifiedBy = {
      verifiedAt: nowIso,
      verifiedByRole: "ADVISOR" as const,
      verifiedByName: req.staff?.name || "อาจารย์ที่ปรึกษา",
    };
    const branch = { name: item.name, province: item.province || item.pending?.province };
    const oldNameStillUsed = renamed && isBranchStillUsed(branch, await allUsedCompanyBranches(state));
    const pending = item.pending ? state.companyMasterData.find((c) => c.id === item.pending!.id) : undefined;

    if (pending && !oldNameStillUsed) {
      // แปลงรายการรอตรวจเป็นบริษัทที่ยืนยันแล้ว
      pending.nameTh = finalName;
      pending.status = "VERIFIED";
      // รายการรอตรวจที่ยังไม่มีจังหวัด → ใช้จังหวัดที่นิสิตกรอก (ไม่งั้นจะไปตรงกับทุกจังหวัดของชื่อนี้)
      if (item.province && !normProvince(pending.province)) pending.province = item.province;
      Object.assign(pending, verifiedBy);
    } else {
      // ไม่มีรายการรอตรวจ หรือยังมีนิสิตคนอื่นใช้ชื่อเดิม (เก็บรายการรอตรวจไว้ให้อาจารย์ของนิสิตคนนั้นยุบรวมต่อ) → สร้างรายการใหม่
      const owner = students.find((s) => rows.studentIds.includes(s.id)) || students.find((s) => item.students.some((r) => r.studentId === s.id));
      const ownerRow = item.students.find((r) => r.studentId === owner?.id);
      const ownerCompany = owner?.companies.find((c) => ownerRow?.companyIds.includes(c.id));
      // ข้อมูลของบริษัทนี้เอง (นิสิตมีได้หลายบริษัท — Placement อาจเป็นของบริษัทอื่น)
      const plc = ownerCompany
        ? companyInfoFor(state.companyInfoById, ownerCompany, owner?.placement)
        : owner?.placement
          ? companyInfoFromPlacement(owner.placement)
          : null;
      state.companyMasterData.unshift({
        id: `COMP-ADV-${Date.now().toString(36)}`,
        nameTh: finalName,
        nameEn: pending?.nameEn || "-",
        province: item.province || pending?.province || plc?.province || "รอระบุจังหวัด",
        address: pending?.address || plc?.companyAddress || "รอตรวจสอบที่อยู่จากนิสิต",
        hrContactName: pending?.hrContactName || plc?.contactPersonName || "-",
        hrPhone: pending?.hrPhone || plc?.companyPhone1 || "-",
        hrEmail: pending?.hrEmail || plc?.companyEmail || "-",
        recommendedPositions: pending?.recommendedPositions || plc?.position || "นักศึกษาฝึกงาน / สหกิจศึกษา",
        status: "VERIFIED",
        createdAt: nowIso,
        ...verifiedBy,
      });
    }
    // ยืนยันแล้ว → เลิกคำขอ "แก้จังหวัด" ที่ค้างอยู่ของรายการนี้
    for (const id of item.students.flatMap((r) => r.companyIds)) {
      if (state.companyInfoEditUnlocks?.[String(id)]?.wrongProvince) delete state.companyInfoEditUnlocks[String(id)];
    }
    await saveSuperAdminState(state);

    const skipped = item.students.length - rows.studentIds.length;
    res.json({
      success: true,
      message: isBranch
        ? `ยืนยันสาขา "${finalName}" (${item.province}) แล้ว — เจ้าหน้าที่ไม่ต้องตรวจซ้ำ`
        : `ยืนยัน "${finalName}" เข้าฐานข้อมูลบริษัทกลางแล้ว` +
        (renamed && skipped > 0 ? ` (ไม่ได้เปลี่ยนชื่อของนิสิต ${skipped} คนที่ออกหนังสือแล้ว)` : ""),
    });
  } catch (err) {
    console.error("POST /api/advisor/company-review/confirm error:", err);
    res.status(500).json({ success: false, message: "ยืนยันบริษัทไม่สำเร็จ" });
  }
});

// บริษัทเดิมแต่จังหวัดผิด → เปิดให้นิสิตแก้จังหวัด + แจ้งเตือน (SCRUM-193) — สถานะ Checklist ไม่เปลี่ยน
router.post("/company-review/wrong-province", async (req: Request, res: Response) => {
  try {
    if (!isAdvisorActiveRole(req)) return res.status(403).json({ success: false, message: COMPANY_REVIEW_FORBIDDEN });
    const key = String(req.body?.key || "");
    const state = await loadSuperAdminState();
    const { items } = await loadOwnCompanyReview(req.staff!.id, state);
    const item = items.find((i) => i.key === key);
    if (!item) {
      return res.status(404).json({ success: false, message: "ไม่พบบริษัทนี้ในรายการรอตรวจของนิสิตในที่ปรึกษา (อาจถูกตรวจไปแล้ว)" });
    }
    if (!isNewBranchItem(item, state.companyMasterData)) {
      return res.status(400).json({ success: false, message: "ใช้ได้เฉพาะบริษัทเดิมที่เปลี่ยนจังหวัด" });
    }
    const rows = item.students.filter((r) => !r.letterIssued && r.companyIds.length > 0);
    if (rows.length === 0) {
      return res.status(400).json({ success: false, message: "ออกหนังสือขอความอนุเคราะห์แล้ว นิสิตแก้จังหวัดเองไม่ได้ — ติดต่อเจ้าหน้าที่" });
    }
    const now = new Date().toISOString();
    state.companyInfoEditUnlocks = state.companyInfoEditUnlocks || {};
    for (const r of rows) {
      for (const companyId of r.companyIds) {
        state.companyInfoEditUnlocks[String(companyId)] = {
          companyId,
          studentId: r.studentId,
          unlockedBy: req.staff?.name || req.session.user?.username || "",
          unlockedAt: now,
          wrongProvince: item.province,
        };
      }
    }
    await saveSuperAdminState(state);
    await notifyStudents(rows.map((r) => r.studentId), {
      type: "COMPANY_PROVINCE_FIX_REQUESTED",
      category: "account",
      title: `ตรวจสอบจังหวัดของบริษัท ${item.name}`,
      message: `อาจารย์ที่ปรึกษาแจ้งว่าจังหวัด "${item.province}" ไม่ถูกต้อง กรุณาแก้จังหวัดในข้อมูลบริษัท (สถานะ Checklist ไม่เปลี่ยน)`,
      link: rows.length === 1 ? `/checklist?companyId=${rows[0].companyIds[0]}` : "/checklist",
      entityType: "Company",
      entityId: rows[0].companyIds[0],
    });
    res.json({ success: true, message: `แจ้งนิสิต ${rows.length} คนให้แก้จังหวัดของ "${item.name}" แล้ว` });
  } catch (err) {
    console.error("POST /api/advisor/company-review/wrong-province error:", err);
    res.status(500).json({ success: false, message: "แจ้งนิสิตไม่สำเร็จ" });
  }
});

// ยุบรวมชื่อที่นิสิตพิมพ์เข้ากับบริษัทเดิมในฐานข้อมูลกลาง (เฉพาะแถวของนิสิตในที่ปรึกษาตัวเอง)
router.post("/company-review/merge", async (req: Request, res: Response) => {
  try {
    if (!isAdvisorActiveRole(req)) return res.status(403).json({ success: false, message: COMPANY_REVIEW_FORBIDDEN });
    const advisorStaffId = req.staff!.id;
    const key = String(req.body?.key || "");
    const targetId = String(req.body?.targetCompanyId || "");
    const state = await loadSuperAdminState();
    const { items } = await loadOwnCompanyReview(advisorStaffId, state);
    const item = items.find((i) => i.key === key);
    if (!item) {
      return res.status(404).json({ success: false, message: "ไม่พบบริษัทนี้ในรายการรอตรวจของนิสิตในที่ปรึกษา (อาจถูกตรวจไปแล้ว)" });
    }
    if (isNewBranchItem(item, state.companyMasterData)) {
      return res.status(400).json({ success: false, message: `"${item.name}" เป็นบริษัทเดิมแต่จังหวัดใหม่ — ยืนยันสาขา หรือให้นิสิตแก้จังหวัด (ยุบรวมไม่ได้)` });
    }
    const target = mergeTargetCompanies(state.companyMasterData).find((c) => c.id === targetId);
    if (!target) return res.status(400).json({ success: false, message: "กรุณาเลือกบริษัทปลายทางจากฐานข้อมูลกลาง" });
    if (!canMergeIntoBranch(item.province, target.province)) {
      return res.status(400).json({
        success: false,
        message: `"${target.nameTh}" ในฐานข้อมูลกลางอยู่ที่${target.province} แต่นิสิตกรอก${item.province} — ถ้าเป็นคนละสาขา ให้แก้ชื่อให้ตรงแล้วกด "ยืนยันชื่อ" แทน`,
      });
    }

    const rows = editableRows(item);
    if (rows.studentIds.length === 0) {
      return res.status(400).json({ success: false, message: "นิสิตทุกคนที่ใช้ชื่อนี้ออกหนังสือขอความอนุเคราะห์แล้ว ยุบรวมไม่ได้" });
    }
    await prisma.company.updateMany({ where: { id: { in: rows.companyIds } }, data: { name: target.nameTh } });
    await prisma.internshipPlacement.updateMany({ where: { id: { in: rows.placementIds } }, data: { companyNameTh: target.nameTh } });

    // ลบรายการรอตรวจเมื่อไม่มีใครใช้ชื่อเดิมแล้ว (เก็บสำเนาไว้ใน log เพื่อย้อนกลับ)
    let removedPending: MasterCompanyRecord | null = null;
    const branch = { name: item.name, province: item.province || item.pending?.province };
    if (item.pending && !isBranchStillUsed(branch, await allUsedCompanyBranches(state))) {
      removedPending = state.companyMasterData.find((c) => c.id === item.pending!.id) || null;
      state.companyMasterData = state.companyMasterData.filter((c) => c.id !== item.pending!.id);
    }
    state.companyMergeLogs = state.companyMergeLogs || [];
    state.companyMergeLogs.unshift({
      id: `MRG-${Date.now().toString(36)}`,
      mergedAt: new Date().toISOString(),
      byRole: "ADVISOR",
      byStaffId: advisorStaffId,
      byName: req.staff?.name || "อาจารย์ที่ปรึกษา",
      fromName: item.name,
      targetId: target.id,
      targetName: target.nameTh,
      companyIds: rows.companyIds,
      placementIds: rows.placementIds,
      studentIds: rows.studentIds,
      removedPending,
    });
    await saveSuperAdminState(state);

    const skipped = item.students.length - rows.studentIds.length;
    res.json({
      success: true,
      message:
        `ยุบรวม "${item.name}" เข้ากับ "${target.nameTh}" แล้ว (นิสิต ${rows.studentIds.length} คน)` +
        (skipped > 0 ? ` · ข้ามนิสิต ${skipped} คนที่ออกหนังสือแล้ว` : "") +
        ` — ถ้ายุบผิด กด "ย้อนกลับ" ได้ในประวัติการยุบรวม`,
    });
  } catch (err) {
    console.error("POST /api/advisor/company-review/merge error:", err);
    res.status(500).json({ success: false, message: "ยุบรวมไม่สำเร็จ" });
  }
});

// ย้อนกลับการยุบรวมของตัวเอง (ก่อนออกหนังสือขอความอนุเคราะห์)
router.post("/company-merges/:id/undo", async (req: Request, res: Response) => {
  try {
    if (!isAdvisorActiveRole(req)) return res.status(403).json({ success: false, message: COMPANY_REVIEW_FORBIDDEN });
    const state = await loadSuperAdminState();
    const log = (state.companyMergeLogs || []).find((l) => l.id === req.params.id);
    if (!log) return res.status(404).json({ success: false, message: "ไม่พบประวัติการยุบรวมนี้" });
    const blocked = undoBlockReason(log, state.docWorkflowMap, { role: "ADVISOR", staffId: req.staff!.id });
    if (blocked) return res.status(400).json({ success: false, message: blocked });

    await undoCompanyMerge(log, state, req.staff?.name || "อาจารย์ที่ปรึกษา");
    await saveSuperAdminState(state);
    res.json({ success: true, message: `ย้อนกลับแล้ว — ชื่อบริษัทของนิสิตกลับเป็น "${log.fromName}" (รอตรวจอีกครั้ง)` });
  } catch (err) {
    console.error("POST /api/advisor/company-merges/:id/undo error:", err);
    res.status(500).json({ success: false, message: "ย้อนกลับไม่สำเร็จ" });
  }
});

// ==========================================
// 5.3 คิวงานค้างของอาจารย์ที่ปรึกษา (CR-044): CV รอคอมเมนต์ · แบบตอบรับรอตรวจ · Checklist รอตรวจ
//     แต่ละคิวมีแท็บ "รอตรวจ" และ "ตรวจล่าสุด" (REVIEW_RECENT_DAYS วัน) · เฉพาะนิสิตในที่ปรึกษาของตัวเอง
// ==========================================
const REVIEW_QUEUE_FORBIDDEN = "เฉพาะอาจารย์ที่ปรึกษา (ไม่ใช่โหมดอาจารย์นิเทศก์) เท่านั้นที่ใช้คิวตรวจได้";

const queueTimeOf = (v: Date | string | null | undefined): number => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
};

/** รอตรวจ: รอนานสุดก่อน · ตรวจล่าสุด: ล่าสุดก่อน */
function sortQueue<T extends { tab: string; pendingSince: number; reviewedAt: number }>(items: T[]): T[] {
  return items.sort((a, b) => {
    if (a.tab !== b.tab) return a.tab === "pending" ? -1 : 1;
    return a.tab === "pending" ? a.pendingSince - b.pendingSince : b.reviewedAt - a.reviewedAt;
  });
}

router.get("/review-queues", async (req: Request, res: Response) => {
  try {
    if (!isAdvisorActiveRole(req)) return res.status(403).json({ success: false, message: REVIEW_QUEUE_FORBIDDEN });
    const advisorStaffId = req.staff!.id;
    const myUserId = req.session.user!.id;
    const now = new Date();
    const state = await loadSuperAdminState();
    const students = await prisma.student.findMany({
      where: { ...advisedBy(advisorStaffId), isDropped: false },
      select: {
        id: true,
        studentCode: true,
        nameTh: true,
        major: true,
        cv: { select: { fileUrl: true, fileName: true, uploadedAt: true, lastCommentAt: true } },
        cvComments: {
          orderBy: { createdAt: "desc" },
          take: 5,
          select: { id: true, authorUserId: true, authorName: true, authorRole: true, message: true, createdAt: true, cvUploadedAt: true },
        },
        companies: { select: { id: true, name: true, programType: true, checklistStatus: true, checklistNote: true, reviewedById: true, reviewedAt: true, createdAt: true } },
      },
      orderBy: { studentCode: "asc" },
    });

    const reviewers = await reviewerNames(students.flatMap((s) => s.companies.map((c) => c.reviewedById)));
    const cv: any[] = [];
    const acceptance: any[] = [];
    const checklist: any[] = [];
    for (const s of students) {
      const who = { id: s.id, studentCode: s.studentCode, nameTh: s.nameTh, major: s.major };

      const cvTab = cvQueueTab(s.cv, now);
      if (cvTab && s.cv) {
        cv.push({
          tab: cvTab,
          pendingSince: queueTimeOf(s.cv.uploadedAt),
          reviewedAt: queueTimeOf(s.cv.lastCommentAt),
          student: who,
          cv: {
            fileUrl: s.cv.fileUrl,
            fileName: s.cv.fileName,
            uploadedAt: s.cv.uploadedAt,
            lastCommentAt: s.cv.lastCommentAt,
            reuploaded: uploadedAfterLastComment(s.cv),
          },
          comments: s.cvComments.map((c) => ({
            id: c.id,
            authorName: c.authorName,
            roleLabel: CV_COMMENT_ROLE_LABEL[c.authorRole as CvCommentRole] || "อาจารย์",
            message: c.message,
            createdAt: c.createdAt,
            mine: c.authorUserId === myUserId,
            forOlderFile: isCommentForOlderFile(c.cvUploadedAt, s.cv?.uploadedAt),
          })),
        });
      }

      const wf = state.docWorkflowMap[String(s.id)];
      const accTab = acceptanceQueueTab(wf, now);
      if (accTab && wf) {
        // ส่งกลับให้แก้แล้ว: ไม่มีไฟล์ปัจจุบัน → แสดงไฟล์ที่ถูกส่งกลับล่าสุด
        const returned = isReturnedForFix(wf);
        const lastReturn = returned ? (wf.acceptanceReturns || []).slice(-1)[0] : undefined;
        acceptance.push({
          tab: accTab,
          pendingSince: queueTimeOf(wf.companyResponseUploadedAt),
          reviewedAt: queueTimeOf(wf.advisorAcceptanceReviewedAt),
          student: who,
          companyName: wf.companyName || "",
          fileName: lastReturn ? lastReturn.fileName : wf.companyResponseFileName || "",
          fileUrl: lastReturn ? lastReturn.fileUrl : wf.companyResponseFileUrl || "",
          uploadedAt: (lastReturn ? lastReturn.uploadedAt : wf.companyResponseUploadedAt) || null,
          status: returned ? "RETURNED" : wf.companyResponseStatus,
          reviewedAtIso: wf.advisorAcceptanceReviewedAt || null,
          reviewedBy: wf.advisorAcceptanceReviewedBy || "",
          note: accTab === "recent" ? wf.advisorAcceptanceNote || "" : "",
          canChange: acceptanceReviewBlockReason(wf.companyResponseStatus, "REJECTED") === null,
        });
      }
      // ไม่อนุมัติแล้ว = ย้ายเข้าประวัติ (Archive) — แสดงในตรวจล่าสุดแบบอ่านอย่างเดียว
      for (const a of state.archivedApplications) {
        if (a.studentId !== s.id || a.reason !== "ADVISOR_REJECTED" || !isWithinRecentDays(a.archivedAt, now)) continue;
        acceptance.push({
          tab: "recent",
          pendingSince: 0,
          reviewedAt: queueTimeOf(a.archivedAt),
          student: who,
          companyName: a.companyName || "",
          fileName: a.fileName || "",
          fileUrl: a.fileUrl || "",
          uploadedAt: null,
          status: "REJECTED",
          reviewedAtIso: a.archivedAt,
          reviewedBy: a.reviewedBy || "",
          note: a.note || "",
          canChange: false,
        });
      }

      const companies = s.companies
        .map((c) => ({ ...c, tab: checklistQueueTab(c, now) }))
        .filter((c) => c.tab);
      for (const tab of ["pending", "recent"] as const) {
        const inTab = companies.filter((c) => c.tab === tab);
        if (!inTab.length) continue;
        checklist.push({
          tab,
          pendingSince: Math.min(...inTab.map((c) => queueTimeOf(c.createdAt))),
          reviewedAt: Math.max(...inTab.map((c) => queueTimeOf(c.reviewedAt))),
          student: who,
          companies: inTab.map((c) => ({
            id: c.id,
            name: c.name,
            programType: c.programType === "COOP" ? "COOP" : "INTERNSHIP", // ป้าย/ตัวกรอง ฝึกงาน · สหกิจ (SCRUM-173)
            status: c.checklistStatus,
            note: c.checklistNote || "",
            submittedAt: c.createdAt,
            reviewedAt: c.reviewedAt,
            reviewedBy: (c.reviewedById && reviewers.get(c.reviewedById)) || "",
          })),
        });
      }
    }

    res.json({
      success: true,
      recentDays: REVIEW_RECENT_DAYS,
      cv: sortQueue(cv),
      acceptance: sortQueue(acceptance),
      checklist: sortQueue(checklist),
    });
  } catch (err) {
    console.error("GET /api/advisor/review-queues error:", err);
    res.status(500).json({ success: false, message: "โหลดคิวตรวจไม่สำเร็จ" });
  }
});

// ==========================================
// 6. Export ข้อมูลนิสิตแบบละเอียด (สำหรับ CSV)
// ==========================================
router.get("/export", async (req: Request, res: Response) => {
  try {
    const advisorStaffId = req.staff!.id;

    const students = await prisma.student.findMany({
      where: advisedBy(advisorStaffId),
      include: {
        user: true,
        cv: true,
        trainingRecords: true,
        companies: {
          include: {
            submission: true,
          },
        },
        placement: true,
        advisors: ADVISOR_LINKS,
        coopApplications: { select: { status: true, docStep: true } },
      },
      orderBy: { studentCode: "asc" },
    });

    const exportWf = (await loadSuperAdminState()).docWorkflowMap;
    let exportData = students.map((s) => {
      // 5. ชั่วโมงอบรม Soft Skill & Hard Skill ที่ Approved
      const hoursSum = sumTrainingHours(s.trainingRecords);
      const softHours = hoursSum.soft;
      const hardHours = hoursSum.hard;
      const facultyHardHours = hoursSum.facultyHard;
      const totalHours = softHours + hardHours + facultyHardHours;
      const isTrainingComplete = isTrainingHoursComplete(hoursSum);
      const trainingProgress = isTrainingComplete
        ? `ผ่านครบ ${totalHours} ชม. (${trainingHoursText(hoursSum)})`
        : `ยังไม่ครบ (${trainingHoursText(hoursSum)})`;

      // 6. สถานะ CV (คอมเมนต์อย่างเดียว ไม่มีผ่าน/ไม่ผ่าน)
      const cvStatus = CV_STATE_LABEL[cvState(s.cv)];

      // 7. สถานะ Checklist
      const companies = s.companies || [];
      let checklistStatus = "ยังไม่มีข้อมูล";
      if (companies.length > 0) {
        const hasApproved = companies.some((c) => c.checklistStatus === "APPROVED");
        const allRejected = companies.every((c) => c.checklistStatus === "REJECTED");
        if (hasApproved) checklistStatus = "ผ่าน";
        else if (allRejected) checklistStatus = "ไม่ผ่าน";
        else checklistStatus = "รอผล";
      }

      // 8. ผลการสมัคร/สัมภาษณ์ (4 สถานะ · SCRUM-195)
      const interviewStatus = interviewText(bestInterviewView(companies, exportWf[String(s.id)]));

      // ข้อมูล Placement และบริษัท
      const p = s.placement;
      const passedCompany = companies.find((c) => c.submission && c.submission.status === "INTERVIEW_PASSED");
      const companyNameTh = (p && p.companyNameTh) || (passedCompany ? passedCompany.name : "");

      // 17. สถานะอนุมัติที่ฝึกงาน
      let placementStatus = "ยังไม่ระบุที่ฝึกงาน";
      if (p) {
        if (p.status === "APPROVED") placementStatus = "อนุมัติแล้ว";
        else if (p.status === "REJECTED") placementStatus = "ไม่อนุมัติ";
        else placementStatus = "รออนุมัติ";
      }

      // 18. สถานะในระบบ: ดรอป > ยังไม่ไปฝึกงาน (พร้อมเหตุผล) > ปกติ
      const dropStatus = systemStatusText(s);

      const cStatus = getStudentChecklistStatus(s);
      const rStatus = getStudentReadinessStatus(s);

      return {
        id: s.id,
        studentCode: s.studentCode,
        nameTh: s.nameTh,
        phone: s.phone || "",
        advisorName: advisorNames(s, req.staff?.name || ""),
        trainingProgress,
        cvStatus,
        checklistStatus,
        interviewStatus,
        companyNameTh,
        position: p ? (p.position || "") : "",
        contactPersonName: p ? (p.contactPersonName || "") : "",
        contactPersonPosition: p ? (p.contactPersonPosition || "") : "",
        companyAddress: p ? (p.companyAddress || "") : "",
        province: p ? (p.province || "") : "",
        companyPhone: p ? ([p.companyPhone1, p.companyPhone2].filter(Boolean).join(", ")) : "",
        companyEmail: p ? (p.companyEmail || "") : "",
        placementStatus,
        dropStatus,
        // ฟิลด์เพิ่มเติมเผื่อใช้งาน
        year: s.year,
        email: s.user ? s.user.email : "",
        lineId: s.lineId || "",
        facebook: s.facebook || "",
        cvLink: s.cv ? s.cv.fileUrl : "",
        softHours,
        hardHours,
        facultyHardHours,
        totalHours,
        isDropped: s.isDropped,
        dropReason: s.dropReason || "",
        notInterning: s.notInterning,
        notInterningReason: s.notInterningReason || "",
        isTrainingComplete,
        checklistStatusKey: cStatus.key,
        checklistStatusCode: cStatus.status,
        readinessStatusKey: rStatus.key,
        programPath: studentProgramPath(s),
        coopProgress: coopProgress(s.coopApplications),
      };
    });

    // 1. กรองตาม IDs (เฉพาะรายการที่เลือกผ่าน checkbox)
    if (req.query.ids) {
      const idList = String(req.query.ids).split(",").map((id) => parseInt(id.trim(), 10)).filter(Boolean);
      if (idList.length > 0) {
        const idSet = new Set(idList);
        exportData = exportData.filter((s) => idSet.has(s.id));
      }
    } else if (req.query.all !== "true") {
      // 2. กรองตามเงื่อนไข (Filtered)
      if (req.query.search) {
        const q = String(req.query.search).toLowerCase();
        exportData = exportData.filter(
          (s) =>
            (s.studentCode && s.studentCode.toLowerCase().includes(q)) ||
            (s.nameTh && s.nameTh.toLowerCase().includes(q)) ||
            (s.email && s.email.toLowerCase().includes(q))
        );
      }

      // กรองตาม yearPrefix
      if (req.query.yearPrefix) {
        exportData = exportData.filter((s) => s.studentCode && s.studentCode.startsWith(String(req.query.yearPrefix)));
      }

      // กรองตาม statusFilter
      if (req.query.statusFilter) {
        switch (req.query.statusFilter) {
          case "training_passed":
            exportData = exportData.filter((s) => s.isTrainingComplete);
            break;
          case "training_failed":
            exportData = exportData.filter((s) => !s.isTrainingComplete);
            break;
          case "cv_passed":
          case "cv_uploaded":
            exportData = exportData.filter((s) => s.cvStatus !== CV_STATE_LABEL.NONE);
            break;
          case "cv_failed":
          case "cv_none":
            exportData = exportData.filter((s) => s.cvStatus === CV_STATE_LABEL.NONE);
            break;
          case "checklist_passed":
            exportData = exportData.filter((s) => s.checklistStatusCode === "APPROVED");
            break;
          case "checklist_failed":
            exportData = exportData.filter((s) => s.checklistStatusCode !== "APPROVED");
            break;
          case "placement_approved":
            exportData = exportData.filter((s) => s.placementStatus === "อนุมัติแล้ว");
            break;
          case "placement_pending":
            exportData = exportData.filter((s) => s.placementStatus !== "อนุมัติแล้ว");
            break;
          case "not_interning":
            exportData = exportData.filter((s) => s.notInterning);
            break;
          case "interning":
            exportData = exportData.filter((s) => !s.notInterning);
            break;
          default:
            if (isCoopProgressKey(req.query.statusFilter)) {
              exportData = exportData.filter((s) => s.coopProgress?.key === req.query.statusFilter);
            }
        }
      }

      // กรองตาม skillFilter
      if (req.query.skillFilter) {
        switch (req.query.skillFilter) {
          case "lack_soft":
            exportData = exportData.filter((s) => isSoftLacking(hoursSummaryOf(s.softHours, s.hardHours, s.facultyHardHours)));
            break;
          case "lack_hard":
            exportData = exportData.filter((s) => isHardLacking(hoursSummaryOf(s.softHours, s.hardHours, s.facultyHardHours)));
            break;
          case "lack_both":
            exportData = exportData.filter((s) => isSoftLacking(hoursSummaryOf(s.softHours, s.hardHours, s.facultyHardHours)) && isHardLacking(hoursSummaryOf(s.softHours, s.hardHours, s.facultyHardHours)));
            break;
        }
      }

      // กรองตาม "ประเภท" (ฝึกงาน / สหกิจ / ยังไม่เลือกเส้นทาง)
      if (isStudentProgramPath(req.query.programPath)) {
        exportData = exportData.filter((s) => s.programPath === req.query.programPath);
      }

      // กรองตาม chartType และ chartKey
      if (req.query.chartType && req.query.chartKey) {
        const ct = req.query.chartType;
        const ck = req.query.chartKey;
        if (ct === "checklist") exportData = exportData.filter((s) => s.checklistStatusKey === ck);
        else if (ct === "readiness") exportData = exportData.filter((s) => s.readinessStatusKey === ck);
      }
    }

    res.json({ success: true, data: exportData });
  } catch (err) {
    console.error("GET /api/advisor/export error:", err);
    res.status(500).json({ success: false, message: "ดึงข้อมูล Export ไม่สำเร็จ" });
  }
});

// ==========================================
// ตั้งสถานะอนุมัติที่ฝึกงานของนิสิต (อาจารย์ที่ปรึกษา)
// ==========================================
router.put("/students/:studentId/placement-status", async (req: Request, res: Response) => {
  try {
    const advisorStaffId = req.staff!.id;
    const studentId = parseInt(req.params.studentId as string, 10);
    const { status, note } = req.body;

    if (!["APPROVED", "REJECTED", "PENDING"].includes(status)) {
      return res.status(400).json({ success: false, message: "สถานะไม่ถูกต้อง" });
    }

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      include: { companies: true, advisors: ADVISOR_LINKS },
    });

    if (!student) {
      return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    }

    if (!isAdvisorOf(student, advisorStaffId) && req.session.user!.role !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "ไม่มีสิทธิ์อนุมัติที่ฝึกงาน (สิทธิ์นี้เป็นของอาจารย์ที่ปรึกษาที่ดูแลนิสิตคนนี้เท่านั้น)",
      });
    }

    const updated = await prisma.internshipPlacement.upsert({
      where: { studentId },
      create: {
        studentId,
        status,
        note: note || null,
        reviewedById: req.session.user!.id,
        reviewedAt: new Date(),
      },
      update: {
        status,
        note: note || null,
        reviewedById: req.session.user!.id,
        reviewedAt: new Date(),
      },
    });

    const isMatchedWithChecklist = checkPlacementMatchesChecklist(
      updated,
      student.companies || []
    );

    if (status !== "PENDING") {
      await notifyStudents([studentId], placementResultPayload(status, note, updated.id));
    }

    res.json({
      success: true,
      placement: {
        ...updated,
        isMatchedWithChecklist,
      },
    });
  } catch (err) {
    console.error("PUT /api/advisor/students/:id/placement-status error:", err);
    res.status(500).json({ success: false, message: "อัพเดตสถานะอนุมัติฝึกงานไม่สำเร็จ" });
  }
});

// ==========================================
// 8. อาจารย์ที่ปรึกษาตรวจและอนุมัติแบบตอบรับจากสถานประกอบการ
// (เมื่อผ่าน จะส่งต่อไปให้ Super Admin กดอนุมัติรับเข้าฝึกงาน / ถ้าไม่ผ่าน จะปลดล็อกให้นิสิตยื่นใหม่)
// ==========================================
router.post("/documents/review-acceptance", async (req: Request, res: Response) => {
  try {
    const advisorStaffId = req.staff!.id;
    const { studentId, status, note } = req.body;
    const student = await prisma.student.findUnique({
      where: { id: Number(studentId) },
      include: { companies: true, placement: true, advisors: ADVISOR_LINKS },
    });
    if (!student) {
      return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    }

    const activeRole = req.session.user?.activeRole || req.session.user?.role;
    if (activeRole !== "ADVISOR") {
      return res.status(403).json({
        success: false,
        message: "เฉพาะอาจารย์ที่ปรึกษาในบทบาทที่ปรึกษาเท่านั้นที่สามารถตรวจประเมินแบบตอบรับได้",
      });
    }

    if (!isAdvisorOf(student, advisorStaffId) && student.supervisorId !== advisorStaffId) {
      return res.status(403).json({
        success: false,
        message: "คุณไม่มีสิทธิ์ตรวจแบบตอบรับของนิสิตท่านนี้ (สิทธิ์นี้เป็นของอาจารย์ที่ปรึกษาของนิสิต)",
      });
    }

    const state = await loadSuperAdminState();
    const wfKey = String(student.id);
    const wf = state.docWorkflowMap[wfKey];
    if (!wf || !wf.companyResponseFileUrl) {
      return res.status(400).json({ success: false, message: "ไม่พบไฟล์แบบตอบรับของนิสิต" });
    }
    // อาจารย์ประจำวิชาบันทึกผลให้แล้ว → ที่ปรึกษาไม่ต้องตรวจซ้ำ (SCRUM-194)
    if (pendingCourseAcceptance(wf)) {
      return res.status(400).json({ success: false, message: "อาจารย์ประจำวิชาบันทึกผลจากบริษัทแล้ว ไม่ต้องตรวจซ้ำ — รอเจ้าหน้าที่ยืนยัน" });
    }
    // ที่ปรึกษาอีกคนอนุมัติไว้แล้ว (SCRUM-149): อนุมัติซ้ำไม่ต้อง · เปลี่ยนผล = ถามก่อน
    const reviewedBy = wf.companyResponseStatus === "ADVISOR_APPROVED" ? wf.advisorAcceptanceReviewedBy || "" : "";
    const other = otherAdvisorReview({ decided: Boolean(reviewedBy), byMe: reviewedBy === (req.staff?.name || req.session.user?.username), status: "APPROVED" }, { status });
    if (other === "SAME") return res.json({ success: true, message: `${reviewedBy} อนุมัติแบบตอบรับนี้ไปแล้ว ไม่ต้องตรวจซ้ำ` });
    if (other === "CHANGE" && req.body.confirmChange !== true) {
      return res.status(409).json({ success: false, needConfirm: true, message: `${reviewedBy} อนุมัติแบบตอบรับนี้ไปแล้ว\n\nต้องการบันทึกผลของคุณแทนหรือไม่?` });
    }
    // เปลี่ยนผลได้จนกว่าเจ้าหน้าที่จะยืนยัน (CR-044 · src/utils/reviewQueue.ts)
    const reviewBlock = acceptanceReviewBlockReason(wf.companyResponseStatus, status === "APPROVED" ? "APPROVED" : "REJECTED");
    if (reviewBlock) {
      return res.status(400).json({ success: false, message: reviewBlock });
    }

    // ส่งกลับให้แก้ (BR-41.1 แบบที่ 1): บริษัทรับแล้วแต่ไฟล์/ข้อมูลผิด → นิสิตอัปโหลดใหม่ บริษัทและ Checklist คงเดิม
    if (status === "RETURNED") {
      let next;
      try {
        next = returnAcceptanceForFix(wf, { note, by: req.staff?.name || req.session.user?.username || "" });
      } catch (e: any) {
        return res.status(400).json({ success: false, message: e?.message || "ส่งกลับให้แก้ไม่สำเร็จ" });
      }
      state.docWorkflowMap[wfKey] = next;
      await saveSuperAdminState(state);
      await notifyStudents([student.id], docWorkflowPayload(student.id, "ACCEPTANCE_RETURNED", "อาจารย์ที่ปรึกษาส่งแบบตอบรับกลับให้แก้",
        withNote(`${wf.companyName || "สถานประกอบการ"} · กรุณาอัปโหลดแบบตอบรับฉบับที่ถูกต้องอีกครั้ง`, next.advisorAcceptanceNote), "HIGH"));
      return res.json({
        success: true,
        message: `ส่งแบบตอบรับของ ${student.nameTh} กลับให้แก้แล้ว นิสิตจะได้รับแจ้งเตือนพร้อมเหตุผล และอัปโหลดใหม่ได้ทันที`,
      });
    }

    if (status === "APPROVED") {
      state.docWorkflowMap[wfKey] = {
        ...wf,
        companyResponseStatus: "ADVISOR_APPROVED",
        advisorAcceptanceStatus: "APPROVED",
        advisorAcceptanceNote: note || "อาจารย์ที่ปรึกษาตรวจสอบและอนุมัติแบบตอบรับแล้ว",
        advisorAcceptanceReviewedAt: new Date().toISOString(),
        advisorAcceptanceReviewedBy: req.staff?.name || req.session.user?.username || "",
      };
      await saveSuperAdminState(state);
      await notifyStudents([student.id], docWorkflowPayload(student.id, "ACCEPTANCE_ADVISOR_APPROVED", "อาจารย์ที่ปรึกษาอนุมัติแบบตอบรับแล้ว",
        withNote(`${wf.companyName || "สถานประกอบการ"} · รอเจ้าหน้าที่คณะยืนยันและออกหนังสือส่งตัว`, note)));
      await notifyStaffUsers({
        type: "ACCEPTANCE_READY_FOR_DISPATCH",
        category: "document",
        priority: "HIGH",
        title: `${student.nameTh} พร้อมออกหนังสือส่งตัว`,
        message: `อาจารย์ที่ปรึกษาอนุมัติแบบตอบรับจาก ${wf.companyName || "สถานประกอบการ"} แล้ว (รหัส ${student.studentCode})`,
        link: "/admin-dashboard?ws=documents",
        entityType: "DocWorkflow",
        entityId: student.id,
      }, student.id);
      return res.json({
        success: true,
        message: `อนุมัติแบบตอบรับของ ${student.nameTh} เรียบร้อยแล้ว ระบบได้ส่งเรื่องต่อไปยังเจ้าหน้าที่คณะ (Super Admin) เพื่อยืนยันและออกหนังสือส่งตัว`,
      });
    } else {
      // อาจารย์ที่ปรึกษาไม่อนุมัติแบบตอบรับ -> ย้ายเข้า Archive ฉบับเต็มและปลดล็อก
      // บริษัทที่ยื่นจริง (ไม่ใช่บริษัทที่พักไว้ / Checklist สหกิจ · SCRUM-161)
      const activeComp = focusInternshipCompany(student.companies, chosenCompanyId(state.companyChoiceByStudent, student.id, student.companies));
      const companyName = student.placement?.companyNameTh || activeComp?.name || wf.companyName || "สถานประกอบการ";
      const position = student.placement?.position || "นิสิตฝึกงาน / สหกิจศึกษา";

      const existingAnswers = activeComp
        ? await prisma.companyChecklistAnswer.findMany({
            where: { companyId: activeComp.id },
            include: { checklistItem: true },
          })
        : [];

      state.archivedApplications.unshift({
        id: `ARCH-${Date.now().toString().slice(-6)}`,
        studentId: student.id,
        studentCode: student.studentCode,
        studentName: student.nameTh,
        major: student.major || "วิศวกรรมซอฟต์แวร์",
        companyName,
        position,
        companyAddress: student.placement?.companyAddress || "-",
        province: student.placement?.province || "-",
        contactPersonName: student.placement?.contactPersonName || "-",
        phone: student.placement?.companyPhone1 || "-",
        email: student.placement?.companyEmail || "-",
        reason: "ADVISOR_REJECTED",
        reviewedBy: req.staff?.name || req.session.user?.username || "",
        note: note || "อาจารย์ที่ปรึกษาไม่อนุมัติแบบตอบรับ / สถานประกอบการปฏิเสธ (ปลดล็อกให้ยื่นบริษัทใหม่)",
        fileName: wf.companyResponseFileName || "",
        fileUrl: wf.companyResponseFileUrl || "",
        ocr: wf.companyResponseOcr || undefined,
        answers: existingAnswers.map((a) => ({
          itemId: a.checklistItemId,
          description: a.checklistItem?.description || "",
          checked: a.checked,
          detail: a.detail || "",
        })),
        archivedAt: new Date().toISOString(),
      });

      if (activeComp) {
        await prisma.companyChecklistAnswer.deleteMany({ where: { companyId: activeComp.id } });
        await prisma.companySubmission.deleteMany({ where: { companyId: activeComp.id } });
        await prisma.company.delete({ where: { id: activeComp.id } });
      }

      if (student.placement) {
        await prisma.internshipPlacement.update({
          where: { id: student.placement.id },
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
            status: "REJECTED",
            note: note || "อาจารย์ที่ปรึกษาไม่อนุมัติแบบตอบรับ",
          },
        });
      }

      state.docWorkflowMap[wfKey] = {
        studentId: student.id,
        studentCode: student.studentCode,
        companyName: NO_COMPANY_YET,
        requestLetterIssued: false,
        requestLetterDocNo: "",
        requestLetterDate: "",
        companyResponseStatus: "REJECTED",
        companyResponseNote: note || "อาจารย์ที่ปรึกษาไม่อนุมัติแบบตอบรับ — เก็บประวัติเข้า Archive แล้ว",
        companyResponseFileName: "",
        companyResponseFileUrl: "",
        companyResponseUploadedAt: "",
        companyResponseSubmittedByStudent: false,
        companyResponseOcr: undefined,
        advisorAcceptanceStatus: "REJECTED",
        dispatchLetterIssued: false,
        isLocked: false,
      };
      // เหลือบริษัทฝึกงานที่พักไว้แห่งเดียว → ย้ายไปดำเนินการบริษัทนั้นต่อ · หลายแห่ง → รอนิสิตเลือกยื่นจริง (SCRUM-161)
      const refocus = await refocusAfterInternshipCompanyRemoved(state, student, student.placement?.id);

      await saveSuperAdminState(state);
      const nextStep = refocus.next
        ? `ระบบย้ายไปดำเนินการ "${refocus.next}" (บริษัทที่พักไว้) ต่อ`
        : refocus.pausedCount > 1
        ? `เลือกบริษัทที่พักไว้ ${refocus.pausedCount} แห่งเพื่อยื่นจริง หรือยื่นบริษัทใหม่`
        : "กรุณายื่นบริษัทใหม่";
      await notifyStudents([student.id], docWorkflowPayload(student.id, "ACCEPTANCE_ADVISOR_REJECTED", "อาจารย์ที่ปรึกษาไม่อนุมัติแบบตอบรับ",
        withNote(`${companyName} · ระบบเก็บเข้าประวัติแล้ว ${nextStep}`, note), "HIGH"));
      return res.json({
        success: true,
        message: `บันทึกไม่อนุมัติแบบตอบรับของ ${student.nameTh} เรียบร้อยแล้ว ระบบได้เก็บประวัติเข้า Archive และปลดล็อกให้นิสิตยื่นบริษัทใหม่`,
      });
    }
  } catch (err) {
    console.error("POST /api/advisor/documents/review-acceptance error:", err);
    res.status(500).json({ success: false, message: "บันทึกผลการตรวจแบบตอบรับไม่สำเร็จ" });
  }
});

export default router;
