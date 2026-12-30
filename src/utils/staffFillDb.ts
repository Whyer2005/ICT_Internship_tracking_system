// บันทึกประวัติ + แจ้งนิสิต เมื่อเจ้าหน้าที่กรอกแทน (SCRUM-189) — กติกาอยู่ที่ src/utils/staffFill.ts
import type { Request } from "express";
import prisma from "../db";
import { parseYmd } from "./internshipWindowRules";
import { notifyStudents } from "./notifications";
import { STAFF_FILL_ACTION_LABEL, type StaffFillAction, type StaffFillMeta } from "./staffFill";

/** ใส่ใน req โดย src/api/staffFillRoutes.ts เท่านั้น (หลังตรวจสิทธิ์เจ้าหน้าที่) — ไม่ได้มาจากข้อมูลที่ client ส่ง */
export interface OnBehalf {
  studentId: number;
  userId: number;
  staffName: string;
  meta?: StaffFillMeta;
}

export function onBehalfOf(req: Request): OnBehalf | null {
  return ((req as any).onBehalf as OnBehalf | undefined) || null;
}

/** ผู้ใช้เจ้าของข้อมูล: นิสิตที่ login อยู่ หรือนิสิตที่เจ้าหน้าที่กำลังกรอกแทน */
export function actingUserId(req: Request): number {
  return onBehalfOf(req)?.userId ?? req.session.user!.id;
}

/** ต่อท้ายหัวข้อแจ้งเตือนอาจารย์ ให้รู้ว่านิสิตไม่ได้ยื่นเอง */
export const onBehalfSuffix = (req: Request): string => (onBehalfOf(req) ? " (เจ้าหน้าที่กรอกแทน)" : "");

/** คืนข้อความเตือนเมื่อบันทึกประวัติไม่สำเร็จ (ตัวงานบันทึกไปแล้ว) · ปกติ = "" */
export async function recordStaffFill(req: Request, action: StaffFillAction, detail: string, companyId: number | null = null): Promise<string> {
  const by = onBehalfOf(req);
  if (!by?.meta) return "";
  await notifyStudents([by.studentId], {
    type: `STAFF_FILLED_${action}`,
    category: action === "CHECKLIST" ? "approval" : "document",
    priority: "HIGH",
    title: `เจ้าหน้าที่กรอก ${STAFF_FILL_ACTION_LABEL[action]} แทนคุณแล้ว`,
    message: `${detail} · เหตุผล: ${by.meta.reason} · ถ้าคุณไม่ได้มาติดต่อเอง แจ้งเจ้าหน้าที่ฝ่ายฝึกงานทันที`,
    link: "/status-all",
    entityType: "Student",
    entityId: by.studentId,
  });
  try {
    await prisma.staffFillLog.create({
      data: { studentId: by.studentId, action, detail: detail.slice(0, 300), companyId, effectiveDate: parseYmd(by.meta.effectiveDate)!, reason: by.meta.reason, filledBy: by.staffName },
    });
    return "";
  } catch (err) {
    console.error("recordStaffFill error:", err);
    return " (แต่บันทึกประวัติการกรอกแทนไม่สำเร็จ กรุณาแจ้งผู้ดูแลระบบ)";
  }
}
