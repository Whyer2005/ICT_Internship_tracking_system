// =====================================================================
// API: บริษัทที่ควรพิจารณาก่อนส่งนิสิต (SCRUM-142 · BR-65) — /api/company-advisories
// ดู = อาจารย์ที่ปรึกษา / อาจารย์ประจำวิชา / เจ้าหน้าที่ · แก้ = เจ้าหน้าที่ขณะใช้บทบาทเจ้าหน้าที่ · นิสิตและอาจารย์นิเทศก์ดูไม่ได้
// =====================================================================
import express, { NextFunction, Request, Response } from "express";
import prisma from "../db";
import { isStaffUser } from "../auth/requireStaffOnly";
import { validateAdvisoryInput } from "../utils/companyAdvisory";
import { audienceFromActiveRole } from "../utils/notificationRules";

const router = express.Router();

/** สิทธิ์จากฐานข้อมูลทุกครั้ง ไม่เชื่อค่าใน session */
async function accessOf(req: Request): Promise<{ view: boolean; edit: boolean }> {
  const u = req.session?.user;
  if (!u) return { view: false, edit: false };
  const user = await prisma.user.findUnique({
    where: { id: u.id },
    select: { role: true, staff: { select: { isAdvisor: true, isCourseAdmin: true, isStaff: true } } },
  });
  if (!user || user.role === "STUDENT") return { view: false, edit: false };
  const staff = isStaffUser(user.role, user.staff);
  return {
    view: staff || user.role === "ADVISOR" || user.role === "ADMIN" || Boolean(user.staff?.isAdvisor || user.staff?.isCourseAdmin),
    edit: staff && audienceFromActiveRole(u.activeRole, u.role) === "STAFF",
  };
}

const guard = (need: "view" | "edit") => async (req: Request, res: Response, next: NextFunction) => {
  if (!req.session?.user) return res.status(401).json({ success: false, message: "กรุณาเข้าสู่ระบบ" });
  try {
    const access = await accessOf(req);
    if (!access[need]) return res.status(403).json({ success: false, message: need === "edit" ? "เฉพาะเจ้าหน้าที่ฝ่ายฝึกงาน (Staff) เท่านั้นที่แก้รายชื่อนี้ได้" : "ไม่มีสิทธิ์ดูรายชื่อนี้" });
    res.locals.canEdit = access.edit;
    res.setHeader("Cache-Control", "private, no-store");
    next();
  } catch (err) {
    console.error("company-advisories guard error:", err);
    res.status(500).json({ success: false, message: "ตรวจสอบสิทธิ์ไม่สำเร็จ" });
  }
};

const actorOf = (req: Request) => String(req.session.user?.username || req.session.user?.email || "Staff");
const fail = (res: Response, err: any, where: string) => {
  if (err?.code === "P2002") return res.status(409).json({ success: false, message: "มีบริษัทนี้ (จังหวัดเดียวกัน) ในรายชื่ออยู่แล้ว กดแก้ไขรายการเดิมแทน" });
  if (err?.code === "P2025") return res.status(404).json({ success: false, message: "ไม่พบรายการนี้ อาจถูกนำออกไปแล้ว" });
  console.error(`${where} /api/company-advisories error:`, err);
  res.status(500).json({ success: false, message: where === "GET" ? "โหลดรายชื่อไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" : "บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" });
};

router.get("/", guard("view"), async (_req: Request, res: Response) => {
  try {
    const items = await prisma.companyAdvisory.findMany({ select: { id: true, name: true, province: true, reason: true, updatedAt: true }, orderBy: [{ name: "asc" }, { province: "asc" }] });
    res.json({ success: true, items, canEdit: res.locals.canEdit });
  } catch (err) {
    fail(res, err, "GET");
  }
});

router.post("/", guard("edit"), async (req: Request, res: Response) => {
  const v = validateAdvisoryInput(req.body);
  if ("error" in v) return res.status(400).json({ success: false, message: v.error });
  try {
    await prisma.companyAdvisory.create({ data: { ...v.data, updatedBy: actorOf(req) } });
    res.json({ success: true, message: `เพิ่ม "${v.data.name}" แล้ว` });
  } catch (err) {
    fail(res, err, "POST");
  }
});

router.put("/:id", guard("edit"), async (req: Request, res: Response) => {
  const v = validateAdvisoryInput(req.body);
  if ("error" in v) return res.status(400).json({ success: false, message: v.error });
  try {
    await prisma.companyAdvisory.update({ where: { id: Number(req.params.id) || 0 }, data: { ...v.data, updatedBy: actorOf(req) } });
    res.json({ success: true, message: `บันทึก "${v.data.name}" แล้ว` });
  } catch (err) {
    fail(res, err, "PUT");
  }
});

router.delete("/:id", guard("edit"), async (req: Request, res: Response) => {
  try {
    await prisma.companyAdvisory.delete({ where: { id: Number(req.params.id) || 0 } });
    res.json({ success: true, message: "นำออกจากรายชื่อแล้ว" });
  } catch (err) {
    fail(res, err, "DELETE");
  }
});

export default router;
