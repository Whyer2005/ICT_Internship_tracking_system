// ยื่น Checklist ได้หลายบริษัทพร้อมกัน แต่ยื่นจริง (ขอหนังสือขอความอนุเคราะห์) ได้ 1 บริษัท
//
// - นิสิตยื่น Checklist ให้อาจารย์ที่ปรึกษาตรวจได้หลายบริษัท (ไม่เกิน MAX_ACTIVE_CHECKLIST_COMPANIES ที่ยังไม่ถูกปฏิเสธ)
// - มีบริษัทที่ยังไม่ถูกปฏิเสธ > 1 แห่ง = "รอนิสิตเลือกบริษัทที่ยื่นจริง" → ยังออกหนังสือขอความอนุเคราะห์ไม่ได้
// - นิสิตกด "เลือกบริษัทนี้ยื่นจริง" (ต้องอนุมัติแล้ว) → บริษัทอื่นถูกปิด (เก็บเข้าประวัติ reason CANCELLED)
//   เหลือ 1 บริษัท → ขั้นตอนเดิมทั้งหมด (หนังสือ/แบบตอบรับ/ส่งตัว) ทำงานแบบบริษัทเดียวเหมือนเดิม
//
// ข้อมูลบริษัท/ผู้ติดต่อของแต่ละบริษัทเก็บใน state.companyInfoById (key = companyId) เพราะ InternshipPlacement
// มีได้ 1 แถวต่อนิสิต — Placement ยังเป็นข้อมูลของบริษัทที่กำลังโฟกัส (ล่าสุดที่ยื่น / บริษัทที่เลือกยื่นจริง)

export const MAX_ACTIVE_CHECKLIST_COMPANIES = 5;

export interface CompanyInfo {
  position: string;
  contactPersonName: string;
  contactPersonPosition: string;
  companyAddress: string;
  province: string;
  companyPhone1: string;
  companyPhone2: string;
  companyEmail: string;
  latitude: number | null;
  longitude: number | null;
}

export interface CompanyChoice {
  companyId: number;
  chosenAt: string;
}

type CompanyLike = { id: number; name?: string | null; checklistStatus: string };
type PlacementLike = {
  companyId?: number | null;
  companyNameTh?: string | null;
  position?: string | null;
  contactPersonName?: string | null;
  contactPersonPosition?: string | null;
  companyAddress?: string | null;
  province?: string | null;
  companyPhone1?: string | null;
  companyPhone2?: string | null;
  companyEmail?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

/** บริษัทที่ยังอยู่ในการพิจารณา (ยังไม่ถูกอาจารย์ที่ปรึกษาปฏิเสธ) */
export function activeChecklistCompanies<T extends CompanyLike>(companies: T[] | null | undefined): T[] {
  return (companies || []).filter((c) => c.checklistStatus !== "REJECTED");
}

/** มีบริษัทที่ยังไม่ถูกปฏิเสธมากกว่า 1 แห่ง → ต้องให้นิสิตเลือกบริษัทที่ยื่นจริงก่อนออกหนังสือ */
export function needsCompanyChoice(companies: CompanyLike[] | null | undefined): boolean {
  return activeChecklistCompanies(companies).length > 1;
}

const norm = (v: unknown) => String(v || "").replace(/\s+/g, "").toLowerCase();

/** Placement เป็นข้อมูลของบริษัทนี้หรือไม่ (ผูก companyId ไว้ หรือชื่อบริษัทตรงกัน) */
export function placementIsFor(placement: PlacementLike | null | undefined, company: CompanyLike): boolean {
  if (!placement) return false;
  if (placement.companyId) return placement.companyId === company.id;
  if (!placement.companyNameTh) return true;
  return norm(placement.companyNameTh) === norm(company.name);
}

export function companyInfoFromPlacement(p: PlacementLike): CompanyInfo {
  return {
    position: p.position || "",
    contactPersonName: p.contactPersonName || "",
    contactPersonPosition: p.contactPersonPosition || "",
    companyAddress: p.companyAddress || "",
    province: p.province || "",
    companyPhone1: p.companyPhone1 || "",
    companyPhone2: p.companyPhone2 || "",
    companyEmail: p.companyEmail || "",
    latitude: typeof p.latitude === "number" ? p.latitude : null,
    longitude: typeof p.longitude === "number" ? p.longitude : null,
  };
}

/** ข้อมูลบริษัท/ผู้ติดต่อของบริษัทนี้: จาก state ก่อน · ข้อมูลเก่า (ก่อนมีระบบหลายบริษัท) ใช้ Placement ถ้าเป็นบริษัทเดียวกัน */
export function companyInfoFor(
  infoById: Record<string, CompanyInfo> | undefined,
  company: CompanyLike,
  placement: PlacementLike | null | undefined
): CompanyInfo | null {
  const saved = infoById?.[String(company.id)];
  if (saved) return saved;
  return placement && placementIsFor(placement, company) ? companyInfoFromPlacement(placement) : null;
}

/** แนบ info (+ชื่อบริษัทในรูปแบบเดียวกับ Placement) ให้แต่ละบริษัท สำหรับส่งให้หน้าเว็บ */
export function withCompanyInfo<T extends CompanyLike>(
  companies: T[],
  infoById: Record<string, CompanyInfo> | undefined,
  placement: PlacementLike | null | undefined
): Array<T & { info: (CompanyInfo & { companyNameTh: string }) | null }> {
  return companies.map((c) => {
    const info = companyInfoFor(infoById, c, placement);
    return { ...c, info: info ? { ...info, companyNameTh: c.name || "" } : null };
  });
}

/** บริษัทที่นิสิตเลือกยื่นจริง (ยังมีอยู่และยังไม่ถูกปฏิเสธ) — ไม่มี = null */
export function chosenCompanyId(
  choiceByStudent: Record<string, CompanyChoice> | undefined,
  studentId: number,
  companies: CompanyLike[] | null | undefined
): number | null {
  const choice = choiceByStudent?.[String(studentId)];
  if (!choice) return null;
  return activeChecklistCompanies(companies).some((c) => c.id === choice.companyId) ? choice.companyId : null;
}
