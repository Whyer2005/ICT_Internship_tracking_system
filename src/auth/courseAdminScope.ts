import type { Request } from "express";
import { findMajor } from "../utils/majors";

/** ผู้ใช้เป็นอาจารย์ประจำวิชาหรือไม่ */
export function isCourseAdminRequest(req: Request): boolean {
  return Boolean(req.staff?.isCourseAdmin || req.session.user?.role === "ADMIN");
}

/** อาจารย์ประจำวิชาที่ผูกสาขา (ไม่ใช่เจ้าหน้าที่กลาง) จัดการได้เฉพาะนิสิตในสาขาตน — แบบเดียวกับการตั้งตกค้าง */
export function inCourseAdminScope(req: Request, studentMajor: string | null): boolean {
  const isCentral = Boolean(req.staff?.isStaff || req.session.user?.role === "STAFF");
  const deptCode = findMajor(req.staff?.department)?.code;
  if (isCentral || !deptCode) return true;
  return findMajor(studentMajor)?.code === deptCode;
}
