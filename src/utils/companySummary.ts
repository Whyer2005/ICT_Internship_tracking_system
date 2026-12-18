// หน้าสรุปรายบริษัท (CR-025 · FR-RPT-06): แต่ละบริษัทมีนิสิตยื่นกี่คน ชื่ออะไร — ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
// ใช้ที่ GET /api/admin/company-summary (เจ้าหน้าที่ทุกสาขา · อาจารย์ประจำวิชาสาขาตน)
// และ GET /api/advisor/company-summary (อาจารย์ที่ปรึกษา: ทั้งสาขาของนิสิตในที่ปรึกษา) — โหลดข้อมูลที่ companySummaryDb.ts
// กฎนับเดียวกับ "คิวออกหนังสือ แยกตามบริษัท" ของเจ้าหน้าที่: บริษัทปัจจุบันของนิสิต (Checklist รอตรวจ / ผ่าน / ไม่ผ่าน)
// บริษัทที่ปฏิเสธแล้วถูกย้ายเข้าประวัติ (Archive) จึงไม่นับ · หน้านี้ดูอย่างเดียว
import { DISPATCH_STAGE_KEYS, DISPATCH_STAGE_LABEL, DispatchStageKey } from "./dispatchStage";
import { findMajor } from "./majors";

/** ชื่อบริษัทที่คิวเอกสารใช้แทน "ยังไม่มีบริษัท" */
export const NO_COMPANY_NAME = "ยังไม่ยื่นบริษัท";

/** คีย์จัดกลุ่มชื่อบริษัท: ตัดช่องว่างทั้งหมด + ตัวพิมพ์เล็ก (แบบเดียวกับการจับคู่ฐานข้อมูลบริษัทกลาง) */
export function companyNameKey(name: string | null | undefined): string {
  return String(name || "").replace(/\s+/g, "").toLowerCase();
}

export interface CompanyLike {
  name: string;
  checklistStatus: string;
}

export interface PlacementLike {
  status: string;
  companyNameTh: string | null;
}

/**
 * บริษัทปัจจุบันของนิสิต (ตรงกับคิวออกหนังสือของเจ้าหน้าที่)
 * ชื่อ: Checklist ที่ผ่านแล้ว → ข้อมูลสถานที่ฝึกที่ไม่ถูกปฏิเสธ → Checklist ล่าสุด
 * สถานะ Checklist: ที่ผ่านแล้ว → Checklist ล่าสุด → NONE
 * @param companies Checklist ของนิสิต เรียงใหม่สุดก่อน
 */
export function currentCompanyOf(
  companies: CompanyLike[] | null | undefined,
  placement: PlacementLike | null | undefined
): { name: string; checklistStatus: string } {
  const list = companies || [];
  const approved = list.find((c) => c.checklistStatus === "APPROVED");
  const active = approved || list[0] || null;
  const placementName = placement && placement.status !== "REJECTED" ? placement.companyNameTh || "" : "";
  const name = (approved?.name || placementName || active?.name || "").trim();
  return { name, checklistStatus: active?.checklistStatus || "NONE" };
}

export type CompanySummaryStatusKey = "CHECKLIST_PENDING" | "CHECKLIST_REJECTED" | "CHECKLIST_APPROVED" | DispatchStageKey;

/** ลำดับสถานะ (ตัวกรอง + เรียงในกลุ่ม) — Checklist → ขั้นเอกสาร 4 ขั้นของ CR-032 */
export const COMPANY_SUMMARY_STATUS_KEYS: CompanySummaryStatusKey[] = [
  "CHECKLIST_PENDING",
  "CHECKLIST_REJECTED",
  "CHECKLIST_APPROVED",
  ...DISPATCH_STAGE_KEYS,
];

export const COMPANY_SUMMARY_STATUS_LABEL: Record<CompanySummaryStatusKey, string> = {
  CHECKLIST_PENDING: "Checklist รอตรวจ",
  CHECKLIST_REJECTED: "Checklist ไม่ผ่าน",
  CHECKLIST_APPROVED: "Checklist ผ่าน · รอออกหนังสือ",
  ...DISPATCH_STAGE_LABEL,
};

/** สถานะของนิสิต 1 คนในหน้าสรุป: ถึงขั้นเอกสารแล้วใช้ขั้นเอกสาร (dispatchStage.ts) ไม่งั้นใช้ผล Checklist */
export function companySummaryStatus(checklistStatus: string, stageKey?: DispatchStageKey | null): CompanySummaryStatusKey {
  if (stageKey) return stageKey;
  if (checklistStatus === "APPROVED") return "CHECKLIST_APPROVED";
  if (checklistStatus === "REJECTED") return "CHECKLIST_REJECTED";
  return "CHECKLIST_PENDING";
}

/** สาขาที่อาจารย์ที่ปรึกษาเห็น: สาขาในข้อมูลอาจารย์ (ถ้าตั้งไว้) + สาขาของนิสิตในที่ปรึกษา / นิเทศ — รหัสสาขาไม่ซ้ำ */
export function advisorSummaryMajorCodes(
  department: string | null | undefined,
  studentMajors: Array<string | null | undefined>
): string[] {
  const codes = new Set<string>();
  for (const raw of [department, ...studentMajors]) {
    const m = findMajor(raw);
    if (m) codes.add(m.code);
  }
  return [...codes];
}

export interface CompanySummaryInput {
  studentId: number;
  studentCode: string;
  nameTh: string;
  /** ค่าดิบจาก Student.major (หรือ curriculum) */
  major: string | null;
  companyName: string;
  checklistStatus: string;
  stageKey: DispatchStageKey | null;
  position: string;
  /** เทอมของรอบออกฝึกที่ผูกไว้ เช่น "1/2569" — ว่าง = ยังไม่ผูกรอบ */
  windowTerm: string;
  notInterning: boolean;
}

export interface MasterCompanyLike {
  nameTh: string;
  province?: string | null;
  status?: string | null;
}

export interface CompanySummaryStudent {
  studentId: number;
  studentCode: string;
  nameTh: string;
  majorCode: string;
  majorName: string;
  position: string;
  status: CompanySummaryStatusKey;
  statusLabel: string;
  cohortCode: string;
  windowTerm: string;
  notInterning: boolean;
}

export interface CompanySummaryGroup {
  key: string;
  companyName: string;
  /** จังหวัดจากฐานข้อมูลบริษัทกลาง — ว่าง = ยังไม่ทราบ */
  province: string;
  /** อยู่ในฐานข้อมูลบริษัทกลางแล้ว (ไม่ใช่ชื่อที่นิสิตพิมพ์เองรอตรวจ) */
  inMasterData: boolean;
  count: number;
  majors: Array<{ code: string; name: string; count: number }>;
  students: CompanySummaryStudent[];
}

export interface CompanySummaryFilters {
  majorCode?: string;
  cohortCode?: string;
  /** "NONE" = นิสิตที่ยังไม่ผูกรอบออกฝึก */
  windowTerm?: string;
  status?: string;
}

export interface CompanySummaryResult {
  groups: CompanySummaryGroup[];
  totals: { companies: number; students: number };
  /** ตัวเลือกของตัวกรอง (จากนิสิตทั้งหมดในขอบเขตที่มีบริษัทแล้ว ไม่ขึ้นกับตัวกรองที่เลือกอยู่) */
  options: {
    majors: Array<{ code: string; name: string }>;
    cohorts: string[];
    windowTerms: string[];
    statuses: Array<{ key: CompanySummaryStatusKey; label: string }>;
  };
}

const PLACEHOLDER_PROVINCES = new Set(["", "-", "รอระบุจังหวัด"]);

/** เทอม "1/2569" → ตัวเลขเรียงใหม่สุดก่อน */
function termSortKey(term: string): number {
  const m = term.match(/^(\d)\/(\d{4})/);
  return m ? parseInt(m[2], 10) * 10 + parseInt(m[1], 10) : 0;
}

function hasFilter(v: string | undefined): v is string {
  return Boolean(v && v !== "ALL");
}

/** จัดกลุ่มนิสิตตามบริษัท (บริษัทที่มีนิสิตมากสุดขึ้นก่อน) พร้อมตัวกรองสาขา / รุ่น / รอบออกฝึก / สถานะ */
export function buildCompanySummary(
  inputs: CompanySummaryInput[],
  masters: MasterCompanyLike[],
  filters: CompanySummaryFilters = {}
): CompanySummaryResult {
  const rows: CompanySummaryStudent[] = [];
  const keyOfRow = new Map<CompanySummaryStudent, string>();
  const nameOf = new Map<string, string>();
  for (const s of inputs) {
    const key = companyNameKey(s.companyName);
    if (!key || s.companyName.trim() === NO_COMPANY_NAME) continue;
    const major = findMajor(s.major);
    const status = companySummaryStatus(s.checklistStatus, s.stageKey);
    if (!nameOf.has(key)) nameOf.set(key, s.companyName.trim());
    const row: CompanySummaryStudent = {
      studentId: s.studentId,
      studentCode: s.studentCode,
      nameTh: s.nameTh,
      majorCode: major?.code || "",
      majorName: major?.name || String(s.major || "").trim(),
      position: s.position,
      status,
      statusLabel: COMPANY_SUMMARY_STATUS_LABEL[status],
      cohortCode: /^\d{2}/.test(s.studentCode) ? s.studentCode.slice(0, 2) : "",
      windowTerm: s.windowTerm || "",
      notInterning: s.notInterning,
    };
    rows.push(row);
    keyOfRow.set(row, key);
  }

  const majorOptions = new Map<string, string>();
  rows.forEach((r) => r.majorCode && majorOptions.set(r.majorCode, r.majorName));
  const options: CompanySummaryResult["options"] = {
    majors: [...majorOptions.entries()].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name, "th")),
    cohorts: [...new Set(rows.map((r) => r.cohortCode).filter(Boolean))].sort().reverse(),
    windowTerms: [...new Set(rows.map((r) => r.windowTerm).filter(Boolean))].sort((a, b) => termSortKey(b) - termSortKey(a)),
    statuses: COMPANY_SUMMARY_STATUS_KEYS.map((key) => ({ key, label: COMPANY_SUMMARY_STATUS_LABEL[key] })),
  };

  const shown = rows.filter((r) => {
    if (hasFilter(filters.majorCode) && r.majorCode !== filters.majorCode) return false;
    if (hasFilter(filters.cohortCode) && r.cohortCode !== filters.cohortCode) return false;
    if (filters.windowTerm === "NONE") {
      if (r.windowTerm) return false;
    } else if (hasFilter(filters.windowTerm) && r.windowTerm !== filters.windowTerm) return false;
    if (hasFilter(filters.status) && r.status !== filters.status) return false;
    return true;
  });

  const masterOf = new Map<string, MasterCompanyLike>();
  for (const m of masters) {
    const k = companyNameKey(m.nameTh);
    if (k && !masterOf.has(k)) masterOf.set(k, m);
  }

  const groupMap = new Map<string, CompanySummaryStudent[]>();
  for (const r of shown) {
    const k = keyOfRow.get(r)!;
    if (!groupMap.has(k)) groupMap.set(k, []);
    groupMap.get(k)!.push(r);
  }

  const statusRank = (s: CompanySummaryStatusKey) => COMPANY_SUMMARY_STATUS_KEYS.indexOf(s);
  const groups: CompanySummaryGroup[] = [...groupMap.entries()].map(([key, students]) => {
    const master = masterOf.get(key);
    const province = String(master?.province || "").trim();
    const majorCount = new Map<string, { code: string; name: string; count: number }>();
    for (const s of students) {
      const mk = s.majorCode || s.majorName;
      const cur = majorCount.get(mk) || { code: s.majorCode, name: s.majorName, count: 0 };
      cur.count++;
      majorCount.set(mk, cur);
    }
    return {
      key,
      companyName: master?.nameTh?.trim() || nameOf.get(key) || key,
      province: PLACEHOLDER_PROVINCES.has(province) ? "" : province,
      inMasterData: Boolean(master && master.status !== "PENDING_REVIEW"),
      count: students.length,
      majors: [...majorCount.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "th")),
      students: [...students].sort(
        (a, b) => statusRank(b.status) - statusRank(a.status) || a.studentCode.localeCompare(b.studentCode)
      ),
    };
  });
  groups.sort((a, b) => b.count - a.count || a.companyName.localeCompare(b.companyName, "th"));

  return {
    groups,
    totals: { companies: groups.length, students: shown.length },
    options,
  };
}
