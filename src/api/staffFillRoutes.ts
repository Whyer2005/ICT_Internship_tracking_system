// =====================================================================
// API: เจ้าหน้าที่กรอกแทนนิสิต (SCRUM-189) — /api/admin/super-admin/on-behalf/:studentId (ผ่าน requireAdmin แล้ว)
// ใช้ handler ตัวเดียวกับที่นิสิตยื่นเอง (src/api/studentRoutes.ts) จึงผ่านกติกาเดียวกันทุกข้อ ยกเว้นวันปิดยื่นของรอบ
// =====================================================================
import express, { NextFunction, Request, Response } from "express";
import prisma from "../db";
import { requireStaffOnly } from "../auth/requireStaffOnly";
import { up23ChecklistGate } from "../utils/curriculumCheckDb";
import { getStudentWindowEligibility, windowDisplayLabel, ymd } from "../utils/internshipWindows";
import { audienceFromActiveRole } from "../utils/notificationRules";
import { NOT_INTERNING_LABEL } from "../utils/notInterning";
import { staffFillWindows, validateStaffFill, windowStatusLabel } from "../utils/staffFill";
import { onBehalfOf, type OnBehalf } from "../utils/staffFillDb";
import { loadSuperAdminState } from "../utils/superAdminStore";
import {
  acceptanceUpload,
  createStudentCompany,
  getStudentChecklistTemplate,
  getStudentCompanies,
  submitStudentAcceptance,
} from "./studentRoutes";

export const staffFillRouter = express.Router({ mergeParams: true });

staffFillRouter.use(requireStaffOnly("เฉพาะเจ้าหน้าที่ฝ่ายฝึกงาน (Staff) เท่านั้นที่กรอกแทนนิสิตได้"));

// ระบุนิสิตที่กรอกแทน — ตั้งค่าที่นี่ที่เดียว หลังตรวจสิทธิ์แล้ว
staffFillRouter.use(async (req: Request, res: Response, next: NextFunction) => {
  try {
    const u = req.session.user!;
    if (audienceFromActiveRole(u.activeRole, u.role) !== "STAFF") {
      return res.status(403).json({ success: false, message: "กรุณาสลับเป็นบทบาทเจ้าหน้าที่ก่อนกรอกแทนนิสิต" });
    }
    const student = await prisma.student.findUnique({
      where: { id: Number(req.params.studentId) || 0 },
      select: { id: true, userId: true, studentCode: true, nameTh: true, major: true, isDropped: true, notInterning: true, notInterningReason: true, internshipType: true, internshipWindowId: true, semester: true, academicYear: true },
    });
    if (!student) return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    const by: OnBehalf = { studentId: student.id, userId: student.userId, staffName: String((req as any).staff?.name || u.username || u.email || "เจ้าหน้าที่") };
    (req as any).onBehalf = by;
    res.locals.student = student;
    next();
  } catch (err) {
    console.error("on-behalf error:", err);
    res.status(500).json({ success: false, message: "โหลดข้อมูลนิสิตไม่สำเร็จ" });
  }
});

/** เหตุที่กรอกไม่ได้ก่อนถึงกติกาของแต่ละขั้น */
const studentBlock = (s: any): string => (s.isDropped ? "นิสิตอยู่ในสถานะดรอป" : s.notInterning ? `อาจารย์ประจำวิชาตั้งสถานะ "${NOT_INTERNING_LABEL}" ไว้ ต้องให้อาจารย์ยกเลิกก่อน` : "");

// กรอกอะไรแทนได้บ้างตอนนี้ (หน้าต่าง "กรอกแทนนิสิต")
staffFillRouter.get("/", async (_req: Request, res: Response) => {
  try {
    const s = res.locals.student;
    const wf = (await loadSuperAdminState()).docWorkflowMap[String(s.id)];
    const windows = staffFillWindows((await getStudentWindowEligibility(s)).windows);
    const block = studentBlock(s);
    const up23 = await up23ChecklistGate(s); // กติกาเดียวกับนิสิต — บอกตั้งแต่ตรงนี้ ไม่ต้องกรอกจนจบแล้วค่อยรู้
    const up23Reason = !up23.message ? "" : up23.done ? "นิสิตติดวิชา รออาจารย์ที่ปรึกษาอนุญาตก่อน (UP23)" : "นิสิตยังไม่ได้ตรวจสอบโครงสร้างหลักสูตร (UP23)";
    const checklist = block || up23Reason || (wf?.dispatchLetterIssued ? "ได้หนังสือส่งตัวแล้ว" : windows.length ? "" : "ไม่มีรอบออกฝึกที่ยังไม่จบของสาขาและรุ่นนี้");
    const acceptance = block || (!wf?.requestLetterIssued ? "ยังไม่ได้ออกหนังสือขอความอนุเคราะห์" : wf.companyResponseStatus === "ACCEPTED" ? "ยืนยันผลแบบตอบรับแล้ว" : "");
    res.json({
      success: true,
      student: { id: s.id, studentCode: s.studentCode, nameTh: s.nameTh, major: s.major || "" },
      checklist: { allowed: !checklist, reason: checklist },
      acceptance: { allowed: !acceptance, reason: acceptance, companyName: wf?.companyName || "", hasFile: Boolean(wf?.companyResponseFileUrl) },
      windows: windows.map((w) => ({ id: w.id, label: windowDisplayLabel(w), status: windowStatusLabel(w.status), closeDate: ymd(w.closeDate) })),
    });
  } catch (err) {
    console.error("GET on-behalf error:", err);
    res.status(500).json({ success: false, message: "โหลดข้อมูลไม่สำเร็จ" });
  }
});

// ข้อมูลที่หน้า /checklist ใช้ (โหมดกรอกแทน)
staffFillRouter.get("/profile", (_req: Request, res: Response) => {
  const { studentCode, nameTh, major, isDropped, notInterning, notInterningReason } = res.locals.student;
  res.json({ success: true, student: { studentCode, nameTh, major, isDropped, notInterning, notInterningReason } });
});
staffFillRouter.get("/checklist-template", getStudentChecklistTemplate);
staffFillRouter.get("/companies", getStudentCompanies);

/** เหตุผล + วันที่ + ยืนยันว่านิสิตมาเอง — ต้องครบก่อนบันทึกทุกครั้ง */
function requireFillMeta(req: Request, res: Response, next: NextFunction) {
  const block = studentBlock(res.locals.student);
  if (block) return res.status(400).json({ success: false, message: block });
  const v = validateStaffFill(req.body?.staffFill && typeof req.body.staffFill === "object" ? req.body.staffFill : req.body);
  if ("error" in v) return res.status(400).json({ success: false, message: v.error });
  onBehalfOf(req)!.meta = v.data;
  next();
}

staffFillRouter.post("/companies", requireFillMeta, createStudentCompany);
staffFillRouter.post(
  "/acceptance-form",
  (req: Request, res: Response, next: NextFunction) =>
    acceptanceUpload(req, res, (err: any) =>
      err ? res.status(400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "ไฟล์ใหญ่เกินกำหนด" : err.message || "อัปโหลดไฟล์ไม่สำเร็จ" }) : next()
    ),
  requireFillMeta,
  submitStudentAcceptance
);
