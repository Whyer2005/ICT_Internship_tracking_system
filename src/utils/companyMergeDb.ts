// ย้อนกลับการยุบรวมชื่อบริษัท (CR-042) — ใช้ร่วมกันระหว่างอาจารย์ที่ปรึกษา (advisorRoutes) และเจ้าหน้าที่ (adminRoutes)
// เช็กสิทธิ์/เงื่อนไขก่อนเรียกด้วย undoBlockReason() ใน companyReview.ts
import prisma from "../db";
import { restoreRemovedPending } from "./companyReview";
import type { CompanyMergeLog, SuperAdminState } from "./superAdminStore";

/**
 * คืนชื่อเดิมให้เฉพาะแถวที่ถูกยุบรวมในครั้งนั้น และยังใช้ชื่อปลายทางอยู่ (แถวที่นิสิตเปลี่ยนเป็นบริษัทอื่นไปแล้วไม่แตะ)
 * แล้วใส่รายการ "รอตรวจ" เดิมคืน (ถ้าเคยถูกลบ) · แก้ state ในหน่วยความจำ — ผู้เรียกต้อง saveSuperAdminState เอง
 */
export async function undoCompanyMerge(log: CompanyMergeLog, state: SuperAdminState, byName: string): Promise<void> {
  if (log.companyIds.length > 0) {
    await prisma.company.updateMany({
      where: { id: { in: log.companyIds }, name: log.targetName },
      data: { name: log.fromName },
    });
  }
  if (log.placementIds.length > 0) {
    await prisma.internshipPlacement.updateMany({
      where: { id: { in: log.placementIds }, companyNameTh: log.targetName },
      data: { companyNameTh: log.fromName },
    });
  }
  restoreRemovedPending(state.companyMasterData, log);
  log.undoneAt = new Date().toISOString();
  log.undoneByName = byName;
}
