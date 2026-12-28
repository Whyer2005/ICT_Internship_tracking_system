// ยื่น Checklist ได้ไม่จำกัดจำนวน แต่ "ยื่นจริง" ได้ทีละ 1 ที่ (SCRUM-161 + SCRUM-173 · ยืนยันโดยผู้ใช้ 22 ธ.ค. 2569)
//
// - Checklist มี 2 ประเภท (programType): INTERNSHIP = ฝึกงาน | COOP = สหกิจ (บริษัทต้องมาจากประกาศสหกิจของเจ้าหน้าที่)
//   ใช้แบบฟอร์ม Checklist เดียวกัน · อาจารย์ที่ปรึกษาตรวจทีละบริษัท
// - ฝึกงาน: บริษัทที่กำลังดำเนินการ (focus) = บริษัทที่นิสิตกด "เลือกบริษัทนี้ยื่นจริง" · ไม่ได้เลือกและมีบริษัทฝึกงานแห่งเดียว = แห่งนั้น
//   มีหลายแห่งและยังไม่เลือก = "รอนิสิตเลือกบริษัทที่ยื่นจริง" → ยังออกหนังสือขอความอนุเคราะห์ไม่ได้
// - เลือกยื่นจริงแล้ว บริษัทอื่น "พักไว้" (ไม่ปิดทิ้ง) — ถ้าบริษัทที่ยื่นปฏิเสธ กลับมาเลือกบริษัทที่พักไว้ได้โดยไม่ต้องตรวจใหม่
// - สหกิจ: Checklist สหกิจที่อาจารย์อนุมัติ = สมัครประกาศนั้นในแท็บสหกิจได้ · การส่งใบสมัคร = ยื่นจริงของสหกิจ
// - เลือกได้ทางเดียว: ยื่นจริงทางใดแล้ว (เลือกบริษัทฝึกงาน/ออกหนังสือ หรือมีใบสมัครสหกิจที่ยังไม่จบ) อีกทางล็อก
//
// ข้อมูลบริษัท/ผู้ติดต่อของแต่ละบริษัทเก็บใน state.companyInfoById (key = companyId) เพราะ InternshipPlacement
// มีได้ 1 แถวต่อนิสิต — Placement ยังเป็นข้อมูลของบริษัทที่กำลังโฟกัส (ล่าสุดที่ยื่น / บริษัทที่เลือกยื่นจริง)

/** ประเภท Checklist */
export type ChecklistProgramType = "INTERNSHIP" | "COOP";
export const CHECKLIST_PROGRAM_LABEL: Record<ChecklistProgramType, string> = { INTERNSHIP: "ฝึกงาน", COOP: "สหกิจศึกษา" };

export function normalizeProgramType(v: unknown): ChecklistProgramType {
  return String(v || "").toUpperCase() === "COOP" ? "COOP" : "INTERNSHIP";
}

/** ชื่อในคิวเอกสารของนิสิตที่ออกจากบริษัทเดิมแล้ว ยังไม่ได้เลือกบริษัทใหม่ (ตรงกับ NO_COMPANY_NAMES ใน doc_queue_rules.ts) */
export const NO_COMPANY_YET = "รอเลือกบริษัทใหม่ (ปลดล็อกแล้ว)";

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

type CompanyLike = { id: number; name?: string | null; checklistStatus: string; programType?: string | null; coopPostingId?: number | null };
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

export function isCoopChecklist(c: CompanyLike): boolean {
  return normalizeProgramType(c.programType) === "COOP";
}

/** Checklist ฝึกงานที่ยังอยู่ในการพิจารณา */
export function activeInternshipCompanies<T extends CompanyLike>(companies: T[] | null | undefined): T[] {
  return activeChecklistCompanies(companies).filter((c) => !isCoopChecklist(c));
}

/** Checklist สหกิจที่ยังอยู่ในการพิจารณา */
export function activeCoopCompanies<T extends CompanyLike>(companies: T[] | null | undefined): T[] {
  return activeChecklistCompanies(companies).filter((c) => isCoopChecklist(c));
}

/** ประกาศสหกิจที่ Checklist สหกิจของนิสิตผ่านแล้ว = สมัครได้ในแท็บสหกิจ */
export function approvedCoopPostingIds(companies: CompanyLike[] | null | undefined): number[] {
  return activeCoopCompanies(companies)
    .filter((c) => c.checklistStatus === "APPROVED" && c.coopPostingId)
    .map((c) => Number(c.coopPostingId));
}

/**
 * บริษัทฝึกงานที่กำลังดำเนินการ: เลือกยื่นจริงไว้ (ยังอยู่) → บริษัทนั้น · ไม่ได้เลือก + มีบริษัทฝึกงานแห่งเดียว → แห่งนั้น · อื่น ๆ → null
 * ใช้แทน "บริษัทแรกที่อนุมัติ" ทุกจุด (คิวเอกสาร / ออกหนังสือ / บริษัทปฏิเสธ / แบบตอบรับ)
 */
export function focusInternshipCompany<T extends CompanyLike>(companies: T[] | null | undefined, chosenId: number | null = null): T | null {
  const list = activeInternshipCompanies(companies);
  if (chosenId) {
    const chosen = list.find((c) => c.id === chosenId);
    if (chosen) return chosen;
  }
  return list.length === 1 ? list[0] : null;
}

/** มีบริษัทฝึกงานหลายแห่งและยังไม่ได้เลือกบริษัทที่ยื่นจริง → ต้องให้นิสิตเลือกก่อนออกหนังสือ */
export function needsCompanyChoice(companies: CompanyLike[] | null | undefined, chosenId: number | null = null): boolean {
  return activeInternshipCompanies(companies).length > 1 && !focusInternshipCompany(companies, chosenId);
}

/** บริษัทฝึกงานที่ "พักไว้" (มีบริษัทที่เลือกยื่นจริงแล้ว — บริษัทอื่นที่ยังอยู่) */
export function pausedInternshipCompanyIds(companies: CompanyLike[] | null | undefined, chosenId: number | null = null): number[] {
  const focus = chosenId ? focusInternshipCompany(companies, chosenId) : null;
  if (!focus || focus.id !== chosenId) return [];
  return activeInternshipCompanies(companies).filter((c) => c.id !== focus.id).map((c) => c.id);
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

/** บริษัทฝึกงานที่นิสิตเลือกยื่นจริง (ยังมีอยู่และยังไม่ถูกปฏิเสธ) — ไม่มี = null */
export function chosenCompanyId(
  choiceByStudent: Record<string, CompanyChoice> | undefined,
  studentId: number,
  companies: CompanyLike[] | null | undefined
): number | null {
  const choice = choiceByStudent?.[String(studentId)];
  if (!choice) return null;
  return activeInternshipCompanies(companies).some((c) => c.id === choice.companyId) ? choice.companyId : null;
}
