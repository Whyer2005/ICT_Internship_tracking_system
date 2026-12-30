// =====================================================================
// API: อาจารย์ประจำวิชาบันทึกผลแบบตอบรับแทนนิสิต (SCRUM-194) — /api/admin/course-acceptance (ผ่าน requireAdmin แล้ว)
// กติกาอยู่ที่ src/utils/courseAcceptance.ts · เจ้าหน้าที่ยืนยันต่อที่ /super-admin/documents/record-company-response
// =====================================================================
import express, { NextFunction, Request, Response } from "express";
import prisma from "../db";
import { inCourseAdminScope, isCourseAdminRequest } from "../auth/courseAdminScope";
import { analyzeAcceptanceForm } from "../utils/acceptanceOcr";
import { uploadToCloudinary } from "../utils/cloudinary";
import {
  applyCourseAcceptance,
  buildCourseAcceptanceQueue,
  COURSE_ACCEPTANCE_RESULT_LABEL,
  courseAcceptanceBlockReason,
  courseAcceptanceText,
  isSameCompanyForAcceptance,
  validateCourseAcceptance,
} from "../utils/courseAcceptance";
import { todayYmdBangkok } from "../utils/internshipWindowRules";
import { audienceFromActiveRole, docWorkflowPayload, studentEventPayload } from "../utils/notificationRules";
import { notifyAdvisorsOfStudents, notifyStaffUsers, notifyStudents } from "../utils/notifications";
import { loadSuperAdminState, saveSuperAdminState } from "../utils/superAdminStore";
import type { SuperAdminState } from "../utils/superAdminStore";
import { acceptanceUpload } from "./studentRoutes";

export const courseAcceptanceRouter = express.Router();

courseAcceptanceRouter.use((req: Request, res: Response, next: NextFunction) => {
  const u = req.session.user!;
  if (!isCourseAdminRequest(req) || audienceFromActiveRole(u.activeRole, u.role) !== "COURSE_ADMIN") {
    return res.status(403).json({ success: false, message: "เฉพาะอาจารย์ประจำวิชาเท่านั้นที่บันทึกผลแบบตอบรับแทนนิสิตได้" });
  }
  next();
});

const STUDENT_SELECT = {
  id: true,
  studentCode: true,
  nameTh: true,
  major: true,
  placement: { select: { province: true } },
} as const;

// เมนู "ผลตอบรับจากบริษัท": นิสิตในสาขาที่รอผล / บันทึกแล้วรอเจ้าหน้าที่ยืนยัน จัดกลุ่มตามบริษัท
courseAcceptanceRouter.get("/", async (req: Request, res: Response) => {
  try {
    const { docWorkflowMap } = await loadSuperAdminState();
    const students = await prisma.student.findMany({ where: { isDropped: false, notInterning: false }, select: STUDENT_SELECT });
    const rows = students
      .filter((s) => inCourseAdminScope(req, s.major))
      .map((s) => ({ id: s.id, studentCode: s.studentCode, nameTh: s.nameTh, province: s.placement?.province, wf: docWorkflowMap[String(s.id)] }));
    res.json({ success: true, ...buildCourseAcceptanceQueue(rows, todayYmdBangkok()) });
  } catch (err) {
    console.error("GET /api/admin/course-acceptance (list) error:", err);
    res.status(500).json({ success: false, message: "โหลดรายการไม่สำเร็จ" });
  }
});

// ข้อมูลเปิดหน้าต่าง: บริษัทของนิสิต + เพื่อนในสาขาที่ยื่นบริษัทเดียวกันและยังไม่ได้ผล
courseAcceptanceRouter.get("/:studentId", async (req: Request, res: Response) => {
  try {
    const student = await prisma.student.findFirst({ where: { id: Number(req.params.studentId) || 0, isDropped: false }, select: STUDENT_SELECT });
    if (!student) return res.status(404).json({ success: false, message: "ไม่พบข้อมูลนิสิต" });
    if (!inCourseAdminScope(req, student.major)) {
      return res.status(403).json({ success: false, message: "บันทึกได้เฉพาะนิสิตในสาขาของตัวเอง" });
    }
    const { docWorkflowMap } = await loadSuperAdminState();
    const wf = docWorkflowMap[String(student.id)];
    const reason = courseAcceptanceBlockReason(wf);
    const self = { companyName: wf?.companyName, province: student.placement?.province };

    const others = reason
      ? []
      : await prisma.student.findMany({ where: { id: { not: student.id }, isDropped: false }, select: STUDENT_SELECT, orderBy: { studentCode: "asc" } });
    const peers = others.filter((s) => {
      const w = docWorkflowMap[String(s.id)];
      return (
        inCourseAdminScope(req, s.major) &&
        !courseAcceptanceBlockReason(w) &&
        isSameCompanyForAcceptance(self, { companyName: w?.companyName, province: s.placement?.province })
      );
    });
    const row = (s: typeof student) => {
      const w = docWorkflowMap[String(s.id)];
      return { id: s.id, studentCode: s.studentCode, nameTh: s.nameTh, hasFile: Boolean(w?.companyResponseFileUrl), recorded: w?.courseAcceptance ? courseAcceptanceText(w.courseAcceptance) : "" };
    };
    res.json({
      success: true,
      allowed: !reason,
      reason,
      companyName: wf?.companyName || "",
      province: student.placement?.province || "",
      students: [row(student), ...peers.map(row)],
    });
  } catch (err) {
    console.error("GET /api/admin/course-acceptance error:", err);
    res.status(500).json({ success: false, message: "โหลดข้อมูลไม่สำเร็จ" });
  }
});

courseAcceptanceRouter.post(
  "/",
  (req: Request, res: Response, next: NextFunction) =>
    acceptanceUpload(req, res, (err: any) =>
      err ? res.status(400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "ไฟล์ใหญ่เกินกำหนด" : err.message || "อัปโหลดไฟล์ไม่สำเร็จ" }) : next()
    ),
  async (req: Request, res: Response) => {
    try {
      const v = validateCourseAcceptance(req.body);
      if ("error" in v) return res.status(400).json({ success: false, message: v.error });
      if (!req.file) return res.status(400).json({ success: false, message: "กรุณาแนบหลักฐานจากบริษัท (PDF หรือรูปภาพ)" });
      const { result, channel, note, studentIds } = v.data;

      const students = await prisma.student.findMany({ where: { id: { in: studentIds }, isDropped: false }, select: STUDENT_SELECT });
      if (students.length !== studentIds.length) return res.status(404).json({ success: false, message: "ไม่พบนิสิตบางคนที่เลือก กรุณาเปิดหน้าต่างใหม่" });
      const outside = students.find((s) => !inCourseAdminScope(req, s.major));
      if (outside) return res.status(403).json({ success: false, message: `บันทึกได้เฉพาะนิสิตในสาขาของตัวเอง (${outside.studentCode})` });

      const check = (map: SuperAdminState["docWorkflowMap"]): string => {
        const first = students[0];
        for (const s of students) {
          const reason = courseAcceptanceBlockReason(map[String(s.id)]);
          if (reason) return `${s.studentCode} ${s.nameTh}: ${reason}`;
          const same = isSameCompanyForAcceptance(
            { companyName: map[String(first.id)]?.companyName, province: first.placement?.province },
            { companyName: map[String(s.id)]?.companyName, province: s.placement?.province }
          );
          if (!same) return "บันทึกพร้อมกันได้เฉพาะนิสิตที่ยื่นบริษัทเดียวกัน";
        }
        return "";
      };
      const before = check((await loadSuperAdminState()).docWorkflowMap);
      if (before) return res.status(400).json({ success: false, message: before });

      const { buffer, originalname, mimetype } = req.file;
      const utf8Name = Buffer.from(originalname, "latin1").toString("utf8");
      const fileName = utf8Name.includes("�") ? originalname : utf8Name;
      const fileUrl = await uploadToCloudinary(buffer, fileName, "acceptance_forms");
      // อีเมล / LINE ไม่ใช่แบบฟอร์มของคณะ → ไม่ใช้ OCR (อ่านช่องติ๊กไม่ได้)
      const ocr = channel === "FORM" ? await analyzeAcceptanceForm(buffer, fileName, mimetype, fileUrl) : undefined;

      // โหลดใหม่หลังอัปโหลด — เจ้าหน้าที่อาจยืนยันไปแล้วระหว่างนั้น
      const state = await loadSuperAdminState();
      const after = check(state.docWorkflowMap);
      if (after) return res.status(409).json({ success: false, message: after });
      const by = req.staff?.name || req.session.user?.username || "อาจารย์ประจำวิชา";
      const at = new Date().toISOString();
      for (const s of students) {
        const key = String(s.id);
        state.docWorkflowMap[key] = applyCourseAcceptance(
          state.docWorkflowMap[key],
          { result, channel, note, by, byStaffId: req.staff?.id ?? null, at, fileName, fileUrl },
          ocr
        );
      }
      await saveSuperAdminState(state);

      const companyName = state.docWorkflowMap[String(students[0].id)].companyName || "สถานประกอบการ";
      const label = COURSE_ACCEPTANCE_RESULT_LABEL[result];
      const ids = students.map((s) => s.id);
      await notifyStudents(ids, (s) =>
        docWorkflowPayload(
          s.id,
          "COURSE_ACCEPTANCE_RECORDED",
          `อาจารย์ประจำวิชาบันทึกผลจาก ${companyName}: ${label}`,
          result === "ACCEPTED"
            ? "ไม่ต้องอัปโหลดแบบตอบรับเอง — รอเจ้าหน้าที่ยืนยัน"
            : "รอเจ้าหน้าที่ยืนยัน แล้วจึงยื่นบริษัทใหม่ได้",
          "HIGH"
        )
      );
      await notifyAdvisorsOfStudents(ids, (s) =>
        studentEventPayload(s, {
          type: "COURSE_ACCEPTANCE_RECORDED",
          category: "document",
          priority: "LOW",
          entityType: "DocWorkflow",
          title: `${s.nameTh}: ${companyName} ${label}`,
          message: `อาจารย์ประจำวิชาบันทึกผลให้แล้ว ไม่ต้องตรวจแบบตอบรับ`,
        })
      );
      const names = students.map((s) => s.nameTh);
      await notifyStaffUsers(
        {
          type: "ACCEPTANCE_READY_FOR_DISPATCH",
          category: "document",
          priority: "HIGH",
          title: `รอยืนยันผลจาก ${companyName}: ${label}`,
          message: `อาจารย์ประจำวิชาบันทึกให้นิสิต ${students.length} คน (${names.slice(0, 3).join(", ")}${names.length > 3 ? ` และอีก ${names.length - 3} คน` : ""})`,
          link: "/admin-dashboard?ws=documents",
          entityType: "DocWorkflow",
          entityId: students[0].id,
        },
        students[0].id
      );
      res.json({ success: true, message: `บันทึกผล "${label}" ของนิสิต ${students.length} คนแล้ว ส่งให้เจ้าหน้าที่ยืนยันต่อ` });
    } catch (err) {
      console.error("POST /api/admin/course-acceptance error:", err);
      res.status(500).json({ success: false, message: "บันทึกผลไม่สำเร็จ กรุณาลองใหม่" });
    }
  }
);
