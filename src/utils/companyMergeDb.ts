// ย้อนกลับการยุบรวมชื่อบริษัท (CR-042) — ใช้ร่วมกันระหว่างอาจารย์ที่ปรึกษา (advisorRoutes) และเจ้าหน้าที่ (adminRoutes)
// เช็กสิทธิ์/เงื่อนไขก่อนเรียกด้วย undoBlockReason() ใน companyReview.ts
import prisma from "../db";
import { companyProvinceOf, restoreRemovedPending, rowBelongsToBranch } from "./companyReview";
import { placementIsFor } from "./multiCompany";
import type { CompanyMergeLog, MasterCompanyRecord, SuperAdminState } from "./superAdminStore";

interface CompanyBranchRow {
  id: number;
  studentId: number;
  name: string;
  province: string;
}

/** บริษัท (ชื่อ + จังหวัด) ทุกแถวของนิสิตในระบบ: Checklist และที่ฝึกงาน */
async function loadCompanyBranchRows(
  state: Pick<SuperAdminState, "companyInfoById">
): Promise<{ companies: CompanyBranchRow[]; placements: CompanyBranchRow[] }> {
  const placementSelect = { id: true, companyId: true, companyNameTh: true, status: true, province: true } as const;
  const [companies, placements] = await Promise.all([
    prisma.company.findMany({
      select: {
        id: true,
        studentId: true,
        name: true,
        checklistStatus: true,
        programType: true,
        student: { select: { placement: { select: placementSelect } } },
      },
    }),
    prisma.internshipPlacement.findMany({ select: { id: true, studentId: true, companyNameTh: true, province: true } }),
  ]);
  // ที่ฝึกงานของบริษัทไหน ใช้จังหวัดของบริษัทนั้น (แบบเดียวกับ toReviewStudent) — ไม่ให้บริษัทกับที่ฝึกงานแยกไปคนละสาขา
  const provinceOfPlacement = new Map<number, string>();
  const companyRows = companies.map((c) => {
    const placement = c.student?.placement;
    const province = companyProvinceOf(c, placement, state.companyInfoById);
    if (placement && province && placementIsFor(placement, { ...c, checklistStatus: String(c.checklistStatus) })) provinceOfPlacement.set(placement.id, province);
    return { id: c.id, studentId: c.studentId, name: c.name, province };
  });
  return {
    companies: companyRows,
    placements: placements.map((p) => ({
      id: p.id,
      studentId: p.studentId,
      name: p.companyNameTh || "",
      province: provinceOfPlacement.get(p.id) || p.province || "",
    })),
  };
}

/** บริษัท (ชื่อ + จังหวัด) ที่ยังมีนิสิตใช้อยู่ — ใช้ตัดสินว่าจะลบ/แปลงรายการรอตรวจได้หรือยัง */
export async function allUsedCompanyBranches(
  state: Pick<SuperAdminState, "companyInfoById">
): Promise<Array<{ name: string; province: string }>> {
  const { companies, placements } = await loadCompanyBranchRows(state);
  return [...companies, ...placements].map(({ name, province }) => ({ name, province }));
}

/** แถวของนิสิตที่เป็นของบริษัทกลางรายการนี้ (ชื่อ + จังหวัด) — เจ้าหน้าที่แก้ชื่อ/ยุบรวมแล้วไม่กระทบสาขาจังหวัดอื่น (SCRUM-193) */
export async function rowsOfMasterBranch(
  state: Pick<SuperAdminState, "companyInfoById" | "companyMasterData">,
  target: Pick<MasterCompanyRecord, "id" | "nameTh" | "province">
): Promise<{ companyIds: number[]; placementIds: number[]; studentIds: number[] }> {
  const { companies, placements } = await loadCompanyBranchRows(state);
  const own = (r: CompanyBranchRow) => rowBelongsToBranch(state.companyMasterData, target, r);
  const c = companies.filter(own);
  const p = placements.filter(own);
  return {
    companyIds: c.map((r) => r.id),
    placementIds: p.map((r) => r.id),
    studentIds: [...new Set([...c, ...p].map((r) => r.studentId))],
  };
}

/** เปลี่ยนชื่อบริษัทเฉพาะแถวที่ระบุ */
export async function renameCompanyRows(rows: { companyIds: number[]; placementIds: number[] }, name: string): Promise<void> {
  if (rows.companyIds.length > 0) {
    await prisma.company.updateMany({ where: { id: { in: rows.companyIds } }, data: { name } });
  }
  if (rows.placementIds.length > 0) {
    await prisma.internshipPlacement.updateMany({ where: { id: { in: rows.placementIds } }, data: { companyNameTh: name } });
  }
}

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
