// =====================================================================
// API: ตรวจสอบกับ REG หลังเตรียมความพร้อม (SCRUM-179) — mount ใต้ /api/admin (ผ่าน requireAdmin แล้ว)
// เฉพาะเจ้าหน้าที่ฝ่ายฝึกงาน · ไฟล์อ่านในหน่วยความจำแล้วทิ้ง ไม่บันทึกเกรด/รายชื่อ
// =====================================================================
import express, { NextFunction, Request, Response } from "express";
import multer from "multer";
import prisma from "../db";
import { ADVISOR_LINKS, advisorNames } from "../utils/studentAdvisors";
import { requireStaffOnly } from "../auth/requireStaffOnly";
import { coopProgress, studentProgramPath } from "../utils/coopPostings";
import { studentDispatchStage } from "../utils/dispatchStage";
import { todayYmdBangkok } from "../utils/internshipWindowRules";
import { normalizeMajor } from "../utils/majors";
import { notifyAdvisorsOfStudents, notifyStudents } from "../utils/notifications";
import { studentEventPayload } from "../utils/notificationRules";
import { NOT_INTERNING_LABEL } from "../utils/notInterning";
import {
  buildRegResultFile,
  buildRegSampleFile,
  compareReg,
  isNotifiableRegFlag,
  isRegFileKind,
  parseRegGrades,
  parseRegRegistrations,
  REG_FLAGS,
  type RegFlag,
  type RegSystemStudent,
} from "../utils/regCompare";
import { phaseOfStudent } from "../utils/studentPhase";
import { getStudentRoundState, loadSuperAdminState } from "../utils/superAdminStore";

export const regCompareRouter = express.Router();

const staffOnly = requireStaffOnly("เฉพาะเจ้าหน้าที่ฝ่ายฝึกงาน (Staff) เท่านั้นที่ตรวจสอบกับ REG ได้");
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const uploadFields = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 2 } }).fields([
  { name: "grades", maxCount: 1 },
  { name: "registrations", maxCount: 1 },
]);
const upload = (req: Request, res: Response, next: NextFunction) =>
  uploadFields(req, res, (err: any) => {
    if (!err) return next();
    res.status(400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "ไฟล์ใหญ่เกิน 10 MB" : "อัปโหลดไฟล์ไม่สำเร็จ" });
  });

/** สถานะในระบบของนิสิตทุกคน (ขั้นเอกสารใช้กติกาเดียวกับหน้ารายชื่อนิสิต) */
async function loadSystemStudents(): Promise<RegSystemStudent[]> {
  const [students, windows] = await Promise.all([
    prisma.student.findMany({
      select: {
        id: true, studentCode: true, nameTh: true, major: true, semester: true, academicYear: true,
        internshipWindowId: true, isDropped: true, notInterning: true,
        advisors: ADVISOR_LINKS,
        placement: { select: { status: true } },
        companies: { select: { checklistStatus: true } },
        coopApplications: { select: { status: true, docStep: true, windowId: true, createdAt: true } },
      },
    }),
    prisma.internshipWindow.findMany({
      select: { id: true, majorCode: true, term: true, internStartDate: true, internEndDate: true, isCompleted: true, cohort: { select: { code: true } } },
    }),
  ]);
  const state = await loadSuperAdminState();
  return students.map((s) => {
    const wf = state.docWorkflowMap[String(s.id)];
    const stage = studentDispatchStage(
      {
        student: s,
        coopApplications: s.coopApplications,
        docWorkflow: wf,
        placementApproved: s.placement?.status === "APPROVED",
        currentTerm: getStudentRoundState(s.id, `${s.semester || "2"}/${s.academicYear || "2568"}`, state).currentTerm,
        companies: s.companies,
      },
      windows
    );
    const phase = phaseOfStudent(s, wf, windows);
    const checklist = (status: string) => s.companies.some((c) => c.checklistStatus === status);
    const statusText = s.isDropped
      ? "ดรอป"
      : s.notInterning
        ? NOT_INTERNING_LABEL
        : stage?.label
          || coopProgress(s.coopApplications)?.label
          || (checklist("APPROVED") ? "Checklist ผ่านแล้ว รอออกหนังสือ" : checklist("PENDING") ? "Checklist รอตรวจ" : "ยังไม่มีสถานที่ฝึก");
    return {
      id: s.id,
      studentCode: s.studentCode,
      nameTh: s.nameTh,
      major: normalizeMajor(s.major),
      advisorName: advisorNames(s),
      path: studentProgramPath(s),
      hasLetter: stage?.key === "dispatch_letter_issued" || stage?.key === "dispatched",
      isDone: phase.key === "DONE",
      notGoing: s.isDropped || s.notInterning,
      term: phase.term,
      statusText,
    };
  });
}

async function compareUpload(req: Request) {
  const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
  const gradeFile = files.grades?.[0];
  const regFile = files.registrations?.[0];
  if (!gradeFile && !regFile) throw new Error("กรุณาเลือกไฟล์ Excel อย่างน้อย 1 ไฟล์");
  const grades = gradeFile ? parseRegGrades(gradeFile.buffer) : null;
  const registrations = regFile ? parseRegRegistrations(regFile.buffer) : null;
  return { rows: compareReg({ grades, registrations, students: await loadSystemStudents() }), grades, registrations };
}

// ไฟล์ตัวอย่างหัวคอลัมน์ (แบบจำลอง — รอไฟล์จริงจาก REG · OI-08)
regCompareRouter.get("/super-admin/reg-compare/template", staffOnly, (req: Request, res: Response) => {
  const kind = req.query.kind;
  if (!isRegFileKind(kind)) return res.status(400).json({ success: false, message: "ไม่รู้จักประเภทไฟล์ตัวอย่าง" });
  res.setHeader("Content-Type", XLSX_TYPE);
  res.setHeader("Content-Disposition", `attachment; filename="reg_${kind}_sample.xlsx"`);
  res.send(buildRegSampleFile(kind));
});

regCompareRouter.post("/super-admin/reg-compare", staffOnly, upload, async (req: Request, res: Response) => {
  try {
    const { rows, grades, registrations } = await compareUpload(req);
    res.json({
      success: true,
      rows,
      flags: Object.fromEntries(Object.entries(REG_FLAGS).map(([k, f]) => [k, { label: f.label, level: f.level, notify: f.notify }])),
      files: { grades: grades?.length ?? null, registrations: registrations?.length ?? null },
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err?.message || "อ่านไฟล์ไม่สำเร็จ" });
  }
});

regCompareRouter.post("/super-admin/reg-compare/export", staffOnly, upload, async (req: Request, res: Response) => {
  try {
    const { rows } = await compareUpload(req);
    res.setHeader("Content-Type", XLSX_TYPE);
    res.setHeader("Content-Disposition", 'attachment; filename="reg_compare.xlsx"');
    res.send(buildRegResultFile(rows));
  } catch (err: any) {
    res.status(400).json({ success: false, message: err?.message || "ส่งออกไม่สำเร็จ" });
  }
});

// แจ้งนิสิต + อาจารย์ที่ปรึกษา (แจ้งในระบบ) · ข้อความสร้างที่ server จากรหัสผลตรวจ · วันเดียวกันเรื่องเดียวกันแจ้งครั้งเดียว
regCompareRouter.post("/super-admin/reg-compare/notify", staffOnly, async (req: Request, res: Response) => {
  try {
    const items = new Map<number, RegFlag[]>();
    for (const x of Array.isArray(req.body?.items) ? req.body.items : []) {
      const id = Number(x?.studentId);
      const flags = (Array.isArray(x?.flags) ? x.flags : []).filter(isNotifiableRegFlag);
      if (Number.isInteger(id) && id > 0 && flags.length) items.set(id, [...new Set<RegFlag>(flags)].sort());
    }
    if (!items.size) return res.status(400).json({ success: false, message: "กรุณาเลือกนิสิตที่ต้องการแจ้งอย่างน้อย 1 คน" });
    const ids = [...items.keys()];
    const dedupeKey = (id: number) => `reg:${todayYmdBangkok()}:${id}:${items.get(id)!.join(",")}`;
    const students = await notifyStudents(ids, (st) => ({
      type: "REG_MISMATCH",
      category: "document",
      priority: "HIGH",
      title: "ตรวจสอบการลงทะเบียนวิชาใน REG",
      message: `${items.get(st.id)!.map((f) => REG_FLAGS[f].student).join(" · ")} — ติดต่อเจ้าหน้าที่ฝ่ายฝึกงานหรืออาจารย์ที่ปรึกษา`,
      link: "/status-all",
      entityType: "Student",
      entityId: st.id,
      dedupeKey: dedupeKey(st.id),
    }));
    const advisors = await notifyAdvisorsOfStudents(ids, (st) =>
      studentEventPayload(st, {
        type: "ADVISEE_REG_MISMATCH",
        category: "document",
        priority: "HIGH",
        entityType: "Student",
        title: `${st.nameTh}: การลงทะเบียนใน REG ไม่ตรงกับระบบ`,
        message: items.get(st.id)!.map((f) => REG_FLAGS[f].label).join(" · "),
        dedupeKey: dedupeKey(st.id),
      })
    );
    const repeated = ids.length - students;
    res.json({
      success: true,
      students,
      advisors,
      message: `แจ้งนิสิต ${students} คน · อาจารย์ที่ปรึกษา ${advisors} รายการ` + (repeated > 0 ? ` (ข้าม ${repeated} คนที่แจ้งเรื่องเดิมไปแล้ววันนี้)` : ""),
    });
  } catch (err) {
    console.error("POST /api/admin/super-admin/reg-compare/notify error:", err);
    res.status(500).json({ success: false, message: "ส่งแจ้งเตือนไม่สำเร็จ" });
  }
});
