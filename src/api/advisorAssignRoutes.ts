// =====================================================================
// API: ตั้งอาจารย์ที่ปรึกษา (หลายคนต่อนิสิต · SCRUM-149 · BR-05, BR-05.1) — /api/admin/advisor-assignments (ผ่าน requireAdmin แล้ว)
// อาจารย์ประจำวิชาตั้งได้เฉพาะสาขาตน · เจ้าหน้าที่ที่ไม่ได้เป็นอาจารย์ประจำวิชาตั้งไม่ได้
// =====================================================================
import express, { NextFunction, Request, Response } from "express";
import prisma from "../db";
import { inCourseAdminScope, isCourseAdminRequest } from "../auth/courseAdminScope";
import { notifyAdvisorStaff, notifyStudents } from "../utils/notifications";
import { staffAssignedPayload } from "../utils/notificationRules";
import { ADVISOR_LINKS, advisorNames, parseAdvisorChange } from "../utils/studentAdvisors";
import { changeStudentAdvisors } from "../utils/studentAdvisorsDb";

export const advisorAssignRouter = express.Router();

advisorAssignRouter.use((req: Request, res: Response, next: NextFunction) => {
  if (isCourseAdminRequest(req)) return next();
  res.status(403).json({ success: false, message: "เฉพาะอาจารย์ประจำวิชาเท่านั้นที่ตั้งอาจารย์ที่ปรึกษาได้" });
});

/** นิสิตที่เลือก เฉพาะที่อยู่ในสาขาที่ดูแล */
async function studentsInScope(req: Request, ids: number[]) {
  const students = await prisma.student.findMany({
    where: { id: { in: ids } },
    select: { id: true, major: true, curriculum: true, advisors: ADVISOR_LINKS },
  });
  return students.filter((s) => inCourseAdminScope(req, s.major || s.curriculum));
}

const OUT_OF_SCOPE = "ตั้งอาจารย์ที่ปรึกษาได้เฉพาะนิสิตในสาขาที่คุณดูแล";

// ที่ปรึกษาตอนนี้ของนิสิตที่เลือก: ?ids=1,2,3 → [{ id, name, count }]
advisorAssignRouter.get("/", async (req: Request, res: Response) => {
  try {
    const ids = String(req.query.ids || "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const students = await studentsInScope(req, ids);
    if (!students.length) return res.status(400).json({ success: false, message: ids.length ? OUT_OF_SCOPE : "กรุณาเลือกนิสิตอย่างน้อย 1 คน" });
    const current = new Map<number, { id: number; name: string; count: number }>();
    for (const s of students) {
      for (const a of s.advisors) {
        const x = current.get(a.staffId) || { id: a.staffId, name: a.staff.name, count: 0 };
        current.set(a.staffId, { ...x, count: x.count + 1 });
      }
    }
    res.json({ success: true, total: students.length, current: [...current.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "th")) });
  } catch (err) {
    console.error("GET advisor-assignments error:", err);
    res.status(500).json({ success: false, message: "โหลดที่ปรึกษาไม่สำเร็จ" });
  }
});

// body = { studentIds, add: staffId[], remove: staffId[] }
advisorAssignRouter.put("/", async (req: Request, res: Response) => {
  try {
    const input = parseAdvisorChange(req.body);
    if ("error" in input) return res.status(400).json({ success: false, message: input.error });
    const { add, remove } = input.data;
    const students = await studentsInScope(req, input.data.studentIds);
    if (students.length !== input.data.studentIds.length) return res.status(403).json({ success: false, message: OUT_OF_SCOPE });

    const staff = await prisma.staff.findMany({ where: { id: { in: add }, OR: [{ isAdvisor: true }, { user: { role: "ADVISOR" } }] }, select: { id: true } });
    if (staff.length !== add.length) return res.status(400).json({ success: false, message: "มีรายชื่อที่ไม่ได้เป็นอาจารย์ที่ปรึกษา กรุณาโหลดหน้าใหม่" });

    const by = req.staff?.name || req.session.user?.username || "";
    const studentIds = students.map((s) => s.id);
    const { withoutAdvisor } = await changeStudentAdvisors({ studentIds, add, remove }, by);

    // แจ้งเฉพาะที่เปลี่ยนจริง: อาจารย์ที่เพิ่งได้นิสิต + นิสิตที่รายชื่อที่ปรึกษาเปลี่ยน
    for (const staffId of add) {
      const count = students.filter((s) => !s.advisors.some((a) => a.staffId === staffId)).length;
      if (count) await notifyAdvisorStaff(staffId, staffAssignedPayload("ADVISOR", staffId, count));
    }
    const after = new Map((await studentsInScope(req, studentIds)).map((s) => [s.id, s]));
    const changed = students.filter((s) => advisorNames(s) !== advisorNames(after.get(s.id)));
    await notifyStudents(changed.filter((s) => after.get(s.id)?.advisors.length).map((s) => s.id), (s) => ({
      type: "ADVISOR_ASSIGNED",
      category: "assignment",
      title: `อาจารย์ที่ปรึกษาของคุณ: ${advisorNames(after.get(s.id))}`,
      message: "อาจารย์ที่ปรึกษาจะเป็นผู้ตรวจ Checklist และแบบตอบรับจากบริษัท",
      link: "/profile",
      entityType: "Staff",
      entityId: after.get(s.id)?.advisors[0]?.staffId,
    }));

    res.json({
      success: true,
      updatedCount: changed.length,
      message: `บันทึกที่ปรึกษาแล้ว ${changed.length} คน${withoutAdvisor ? ` · มี ${withoutAdvisor} คนที่ยังไม่มีที่ปรึกษา` : ""}`,
    });
  } catch (err) {
    console.error("PUT advisor-assignments error:", err);
    res.status(500).json({ success: false, message: "ตั้งอาจารย์ที่ปรึกษาไม่สำเร็จ" });
  }
});
