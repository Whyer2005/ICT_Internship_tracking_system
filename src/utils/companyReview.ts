// =====================================================================
// ตรวจบริษัทที่นิสิตเพิ่มใหม่ (CR-042 · BR-35 · OI-19 ข้อ 3)
// - อาจารย์ที่ปรึกษาตรวจเฉพาะบริษัทของนิสิตในที่ปรึกษาตัวเอง (อาจารย์ประจำวิชาไม่ตรวจ)
// - ทำได้ 3 อย่าง: ยืนยันชื่อ (แก้ตัวสะกดได้) · ยุบรวมกับบริษัทเดิม · ย้อนกลับการยุบรวมของตัวเอง
// - แก้ข้อมูลอื่นในฐานข้อมูลบริษัทกลาง (ที่อยู่ / HR / สถานะ / Blacklist) ไม่ได้ — เป็นงานของเจ้าหน้าที่
// - ย้อนกลับได้จนกว่าจะออกหนังสือขอความอนุเคราะห์ (หลังจากนั้นชื่ออยู่ในเอกสารราชการแล้ว)
// - บริษัทเดิมแต่จังหวัดใหม่ (SCRUM-193 · CR-082): ชื่อผ่านการตรวจแล้ว เหลือแค่ยืนยันสาขา
//   → ที่ปรึกษากดได้ 2 อย่าง "ยืนยันสาขานี้" / "จังหวัดผิด ให้นิสิตแก้" · ไม่เปลี่ยนชื่อ ไม่ยุบรวม · อนุมัติแล้วจบ เจ้าหน้าที่ไม่ต้องตรวจซ้ำ
// - เทียบกับฐานข้อมูลกลางด้วย "ชื่อ + จังหวัด" แบบเดียวกับตอนนิสิตยื่น (SCRUM-164 · companyBranch.ts)
//   ชื่อเดียวกันคนละจังหวัด = คนละสาขา → เป็นรายการรอตรวจแยกกัน · ยุบรวมข้ามจังหวัดไม่ได้ (ให้ยืนยันเป็นสาขาใหม่)
// ไฟล์นี้เป็นตรรกะล้วน (ไม่แตะ DB) — route อยู่ที่ src/api/advisorRoutes.ts และ adminRoutes.ts
// =====================================================================
import { findMasterCompanyBranch, normProvince } from "./companyBranch";
import { type CompanyInfo, companyInfoFor, isCoopChecklist, placementIsFor } from "./multiCompany";
import type { CompanyMergeLog, MasterCompanyRecord, StudentDocWorkflowRecord } from "./superAdminStore";

export const COMPANY_NAME_MAX = 200;

/** คีย์เทียบชื่อบริษัท — ตัดช่องว่างทั้งหมด + ตัวพิมพ์เล็ก (แบบเดียวกับที่ระบบใช้ซิงก์ชื่อบริษัทเข้าฐานข้อมูลกลาง) */
export function companyKey(name: string | null | undefined): string {
  return String(name || "").replace(/\s+/g, "").toLowerCase();
}

/** บริษัทที่ผ่านการตรวจแล้ว (ทุกสถานะยกเว้นรอตรวจ — รวม Blacklist เพราะไม่ใช่บริษัทใหม่) */
export function knownCompanies(master: MasterCompanyRecord[]): MasterCompanyRecord[] {
  return master.filter((c) => c.status !== "PENDING_REVIEW");
}

/** จังหวัดอื่นที่มีบริษัทชื่อเดียวกันในฐานข้อมูลกลางแล้ว (บอกอาจารย์ว่ารายการนี้เป็นสาขาใหม่) */
export function otherBranchProvinces(master: MasterCompanyRecord[], name: string, province: string): string[] {
  const own = normProvince(province);
  const list = knownCompanies(master)
    .filter((c) => companyKey(c.nameTh) === companyKey(name) && normProvince(c.province) && normProvince(c.province) !== own)
    .map((c) => c.province.trim());
  return [...new Set(list)];
}

/** บริษัทเดิมแต่จังหวัดใหม่ (ชื่อนี้ตรวจแล้วที่จังหวัดอื่น) — ที่ปรึกษายืนยันแค่สาขา */
export function isNewBranchItem(item: { name: string; province: string }, master: MasterCompanyRecord[]): boolean {
  return Boolean(normProvince(item.province)) && otherBranchProvinces(master, item.name, item.province).length > 0;
}

/**
 * แถวของนิสิต (Checklist / ที่ฝึกงาน) เป็นของบริษัทกลางรายการนี้ไหม — ใช้ตอนเจ้าหน้าที่แก้ชื่อ/ยุบรวม
 * ให้กระทบเฉพาะสาขานั้น ไม่ใช่บริษัทชื่อเดียวกันทุกจังหวัด
 * - ระบุจังหวัดทั้งคู่ → ต้องตรงกัน
 * - ฝั่งใดไม่ระบุ → เป็นของรายการนี้เมื่อไม่มีสาขาอื่นที่ตรงกว่า
 */
export function rowBelongsToBranch(
  master: Array<Pick<MasterCompanyRecord, "id" | "nameTh" | "province">>,
  target: Pick<MasterCompanyRecord, "id" | "nameTh" | "province">,
  row: { name: string | null | undefined; province?: string | null }
): boolean {
  const key = companyKey(target.nameTh);
  if (!key || companyKey(row.name) !== key) return false;
  const tp = normProvince(target.province);
  const p = normProvince(row.province);
  if (tp && p) return tp === p;
  const siblings = master.filter((c) => c.id !== target.id && companyKey(c.nameTh) === key);
  return p ? !siblings.some((c) => normProvince(c.province) === p) : siblings.length === 0;
}

/**
 * รายการรอตรวจที่เจ้าหน้าที่ไม่ต้องทำ (id) = บริษัทเดิมแต่จังหวัดใหม่
 * - waiting: มีนิสิตที่มีที่ปรึกษาใช้อยู่ → รอที่ปรึกษายืนยันสาขา
 * - unused: ไม่มีนิสิตใช้แล้ว (Checklist ไม่ผ่าน / แก้จังหวัดแล้ว)
 * นิสิตที่ยังไม่มีที่ปรึกษา → เจ้าหน้าที่ยังเห็นตามเดิม (ไม่งั้นไม่มีใครตรวจ)
 */
export function branchPendingNotForStaff(
  students: Array<ReviewStudentInput & { hasAdvisor: boolean }>,
  master: MasterCompanyRecord[],
  wfMap: Record<string, StudentDocWorkflowRecord | undefined>,
  dismissedNames: string[] = []
): { waiting: Set<string>; unused: Set<string> } {
  const branchIds = new Set(
    master
      .filter((c) => c.status === "PENDING_REVIEW" && isNewBranchItem({ name: c.nameTh, province: c.province }, master))
      .map((c) => c.id)
  );
  const usedBy = (hasAdvisor: boolean) =>
    new Set(
      buildCompanyReviewItems(students.filter((s) => s.hasAdvisor === hasAdvisor), master, wfMap, dismissedNames)
        .map((i) => i.pending?.id)
        .filter((id): id is string => Boolean(id))
    );
  const withAdvisor = usedBy(true);
  const without = usedBy(false);
  const waiting = new Set<string>();
  const unused = new Set<string>();
  for (const id of branchIds) {
    if (without.has(id)) continue;
    (withAdvisor.has(id) ? waiting : unused).add(id);
  }
  return { waiting, unused };
}

/**
 * นิสิตแก้จังหวัดของบริษัท → จัดรายการรอตรวจของจังหวัดเดิมที่ไม่มีใครใช้แล้ว (แก้ master ในหน่วยความจำ)
 * - จังหวัดใหม่มีในฐานข้อมูลกลางแล้ว → ลบรายการเดิม ("removed")
 * - ยังไม่มี → ย้ายรายการเดิมไปจังหวัดใหม่ ("moved")
 * - ยังมีนิสิตคนอื่นใช้ / ไม่มีรายการรอตรวจ → ไม่ทำอะไร (null)
 */
export function settlePendingAfterProvinceChange(
  master: MasterCompanyRecord[],
  change: { name: string; from: string | null | undefined; to: string | null | undefined; address?: string | null },
  used: Array<{ name: string | null | undefined; province?: string | null }>
): "removed" | "moved" | null {
  const from = normProvince(change.from);
  const to = normProvince(change.to);
  if (!from || !to || from === to) return null;
  const key = companyKey(change.name);
  const index = master.findIndex(
    (c) => c.status === "PENDING_REVIEW" && companyKey(c.nameTh) === key && normProvince(c.province) === from
  );
  if (index < 0) return null;
  // แถวที่ไม่ระบุจังหวัดไม่นับว่าใช้สาขานี้ (มีรายการของชื่อเดียวกันรองรับอยู่แล้ว)
  if (used.some((u) => companyKey(u.name) === key && normProvince(u.province) === from)) return null;
  if (findMasterCompanyBranch(master.filter((_, i) => i !== index), change.name, change.to)) {
    master.splice(index, 1);
    return "removed";
  }
  master[index].province = String(change.to).trim();
  if (change.address && String(change.address).trim()) master[index].address = String(change.address).trim();
  return "moved";
}

/** ยุบรวมเข้าบริษัทนี้ได้ไหม: ต้องจังหวัดเดียวกัน (ฝั่งใดยังไม่ระบุจังหวัด = ได้) */
export function canMergeIntoBranch(itemProvince: string, targetProvince: string | null | undefined): boolean {
  const a = normProvince(itemProvince);
  const b = normProvince(targetProvince);
  return !a || !b || a === b;
}

/** บริษัทที่ใช้เป็นปลายทางยุบรวมได้ (ยืนยันแล้ว / คณะเป็นผู้เพิ่ม) — ไม่รวมรอตรวจและ Blacklist */
export function mergeTargetCompanies(master: MasterCompanyRecord[]): MasterCompanyRecord[] {
  return master.filter((c) => c.status === "VERIFIED" || c.status === "PARTNER");
}

/** ออกหนังสือขอความอนุเคราะห์ของบริษัทชื่อนี้ให้นิสิตคนนี้แล้วหรือยัง */
export function isLetterIssuedFor(wf: StudentDocWorkflowRecord | undefined | null, name: string): boolean {
  return Boolean(wf?.requestLetterIssued && companyKey(wf.companyName) === companyKey(name));
}

export interface ReviewStudentInput {
  id: number;
  studentCode: string;
  nameTh: string;
  /** province ว่าง = เทียบด้วยชื่ออย่างเดียว */
  companies: Array<{ id: number; name: string; checklistStatus: string; province?: string | null }>;
  placement?: { id: number; companyNameTh: string | null; status: string; province?: string | null } | null;
}

type ReviewCompanyRow = { id: number; name: string; checklistStatus: unknown; programType?: string | null };
type ReviewPlacementRow = { id: number; companyId?: number | null; companyNameTh: string | null; status: unknown; province?: string | null };

/**
 * จังหวัดของบริษัทที่นิสิตกรอก (ข้อมูลแยกต่อบริษัท → Placement ของบริษัทนั้น)
 * Checklist สหกิจ = "" (บริษัทมาจากประกาศของเจ้าหน้าที่ ไม่แยกสาขาในฐานข้อมูลกลาง → เทียบด้วยชื่ออย่างเดียว)
 */
export function companyProvinceOf(
  c: ReviewCompanyRow,
  placement: ReviewPlacementRow | null | undefined,
  infoById: Record<string, CompanyInfo> | undefined
): string {
  const like = { ...c, checklistStatus: String(c.checklistStatus) };
  if (isCoopChecklist(like)) return "";
  return companyInfoFor(infoById, like, placement)?.province || "";
}

/** แปลงแถวนิสิตจากฐานข้อมูลเป็นข้อมูลสำหรับ buildCompanyReviewItems (แนบจังหวัดของแต่ละบริษัท) */
export function toReviewStudent(
  s: { id: number; studentCode: string; nameTh: string; companies?: ReviewCompanyRow[] | null; placement?: ReviewPlacementRow | null },
  infoById: Record<string, CompanyInfo> | undefined
): ReviewStudentInput {
  const companies = (s.companies || []).map((c) => ({
    id: c.id,
    name: c.name,
    checklistStatus: String(c.checklistStatus),
    province: companyProvinceOf(c, s.placement, infoById),
  }));
  // Placement ของบริษัทไหน ใช้จังหวัดของบริษัทนั้น (ไม่ให้บริษัทเดียวกันแตกเป็น 2 รายการ)
  const p = s.placement || null;
  const owner = p ? companies.find((c) => placementIsFor(p, c)) : undefined;
  return {
    id: s.id,
    studentCode: s.studentCode,
    nameTh: s.nameTh,
    companies,
    placement: p
      ? { id: p.id, companyNameTh: p.companyNameTh, status: String(p.status), province: owner?.province || p.province }
      : null,
  };
}

export interface ReviewStudentRow {
  studentId: number;
  studentCode: string;
  nameTh: string;
  companyIds: number[];
  placementId: number | null;
  checklistStatus: string | null;
  /** ออกหนังสือแล้ว → เปลี่ยนชื่อ/ยุบรวมแถวนี้ไม่ได้ */
  letterIssued: boolean;
}

export interface CompanyReviewItem {
  /** ชื่อ + จังหวัด (ใช้อ้างอิงรายการจากหน้าเว็บ) */
  key: string;
  /** จังหวัดที่นิสิตกรอก ("" = ไม่ระบุ) */
  province: string;
  /** ชื่อที่นิสิตพิมพ์ (ใช้ชื่อในรายการรอตรวจถ้ามี) */
  name: string;
  pending: MasterCompanyRecord | null;
  students: ReviewStudentRow[];
}

/**
 * รายการบริษัทใหม่ที่ต้องตรวจ จากนิสิตชุดที่ส่งมา (นิสิตในที่ปรึกษาของอาจารย์คนนั้น)
 * = บริษัทใน Checklist (ไม่นับที่ไม่ผ่าน) และที่ฝึกงาน (ไม่นับที่ถูกปฏิเสธ) ที่ "ชื่อ + จังหวัด" ยังไม่ตรงกับบริษัทที่ตรวจแล้ว
 * ชื่อที่เจ้าหน้าที่กดลบทิ้ง (dismissed) ไม่นับ เว้นแต่มีรายการรอตรวจของสาขานั้นอยู่ (นิสิตยื่นเข้ามาใหม่)
 */
export function buildCompanyReviewItems(
  students: ReviewStudentInput[],
  master: MasterCompanyRecord[],
  wfMap: Record<string, StudentDocWorkflowRecord | undefined>,
  dismissedNames: string[] = []
): CompanyReviewItem[] {
  const known = knownCompanies(master);
  const waiting = master.filter((c) => c.status === "PENDING_REVIEW");
  const dismissed = new Set(dismissedNames.map(companyKey));

  const items = new Map<string, CompanyReviewItem>();
  for (const s of students) {
    const add = (
      rawName: string | null,
      rawProvince: string | null | undefined,
      companyId: number | null,
      placementId: number | null,
      checklistStatus: string | null
    ) => {
      const clean = String(rawName || "").trim();
      const nameKey = companyKey(clean);
      if (!nameKey || findMasterCompanyBranch(known, clean, rawProvince)) return;
      const pending = findMasterCompanyBranch(waiting, clean, rawProvince) || null;
      if (dismissed.has(nameKey) && !pending) return;
      const key = `${nameKey}|${normProvince(rawProvince)}`;
      let item = items.get(key);
      if (!item) {
        const province = normProvince(rawProvince) ? String(rawProvince).trim() : "";
        item = { key, province, name: pending?.nameTh || clean, pending, students: [] };
        items.set(key, item);
      }
      let row = item.students.find((r) => r.studentId === s.id);
      if (!row) {
        row = {
          studentId: s.id,
          studentCode: s.studentCode,
          nameTh: s.nameTh,
          companyIds: [],
          placementId: null,
          checklistStatus: null,
          letterIssued: isLetterIssuedFor(wfMap[String(s.id)], clean),
        };
        item.students.push(row);
      }
      if (companyId != null) {
        row.companyIds.push(companyId);
        row.checklistStatus = row.checklistStatus || checklistStatus;
      }
      if (placementId != null) row.placementId = placementId;
    };
    for (const c of s.companies || []) {
      if (c.checklistStatus !== "REJECTED") add(c.name, c.province, c.id, null, c.checklistStatus);
    }
    if (s.placement?.companyNameTh && s.placement.status !== "REJECTED") {
      add(s.placement.companyNameTh, s.placement.province, null, s.placement.id, null);
    }
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name, "th") || a.province.localeCompare(b.province, "th"));
}

/** แถวที่เปลี่ยนชื่อได้ (ยังไม่ออกหนังสือ) */
export function editableRows(item: CompanyReviewItem): { companyIds: number[]; placementIds: number[]; studentIds: number[] } {
  const rows = item.students.filter((r) => !r.letterIssued);
  return {
    companyIds: rows.flatMap((r) => r.companyIds),
    placementIds: rows.map((r) => r.placementId).filter((id): id is number => id != null),
    studentIds: rows.map((r) => r.studentId),
  };
}

/** ตรวจชื่อที่อาจารย์ยืนยัน (แก้ตัวสะกดได้) — ซ้ำได้ถ้าเป็นคนละจังหวัด (สาขาใหม่) · คืนข้อความ error หรือ null */
export function validateConfirmName(
  newName: string,
  item: { name: string; province?: string },
  master: MasterCompanyRecord[]
): string | null {
  if (isNewBranchItem({ name: item.name, province: item.province || "" }, master) && companyKey(newName) !== companyKey(item.name)) {
    return "ชื่อบริษัทนี้ตรวจแล้ว — ยืนยันได้เฉพาะสาขา เปลี่ยนชื่อไม่ได้";
  }
  const clean = String(newName || "").replace(/\s+/g, " ").trim();
  if (!clean) return "กรุณาระบุชื่อบริษัท";
  if (clean.length > COMPANY_NAME_MAX) return `ชื่อบริษัทยาวเกิน ${COMPANY_NAME_MAX} ตัวอักษร`;
  if (companyKey(clean) !== companyKey(item.name) && findMasterCompanyBranch(knownCompanies(master), clean, item.province)) {
    return "มีบริษัทชื่อนี้ในฐานข้อมูลกลางแล้ว — ให้ใช้ \"ยุบรวม\" แทน";
  }
  return null;
}

/** ชื่อหลังยุบช่องว่างซ้ำ (ใช้บันทึกจริง) */
export function cleanCompanyName(name: string): string {
  return String(name || "").replace(/\s+/g, " ").trim();
}

export interface MergeActor {
  role: "ADVISOR" | "STAFF";
  staffId: number | null;
}

/** เหตุผลที่ย้อนกลับการยุบรวมไม่ได้ — null = ย้อนกลับได้ */
export function undoBlockReason(
  log: CompanyMergeLog,
  wfMap: Record<string, StudentDocWorkflowRecord | undefined>,
  actor: MergeActor
): string | null {
  if (log.undoneAt) return "ย้อนกลับไปแล้ว";
  if (actor.role === "ADVISOR" && (log.byRole !== "ADVISOR" || log.byStaffId !== actor.staffId)) {
    return "ย้อนกลับได้เฉพาะรายการที่คุณยุบรวมเอง";
  }
  if (log.studentIds.some((id) => isLetterIssuedFor(wfMap[String(id)], log.targetName))) {
    return "ออกหนังสือขอความอนุเคราะห์แล้ว ย้อนกลับไม่ได้";
  }
  return null;
}

/** ตอนย้อนกลับ: ใส่รายการรอตรวจเดิมคืน ถ้าเคยถูกลบและยังไม่มีสาขานี้ (ชื่อ + จังหวัด) ในฐานข้อมูลกลาง (คืน true ถ้าใส่คืน) */
export function restoreRemovedPending(master: MasterCompanyRecord[], log: CompanyMergeLog): boolean {
  if (!log.removedPending) return false;
  if (findMasterCompanyBranch(master, log.fromName, log.removedPending.province)) return false;
  master.unshift({ ...log.removedPending });
  return true;
}

/**
 * บริษัทสาขานี้ (ชื่อ + จังหวัด) ยังมีแถวไหนใช้อยู่ไหม — ใช้ตัดสินว่าจะลบ/แปลงรายการรอตรวจได้หรือยัง
 * ฝั่งใดไม่ระบุจังหวัด = ถือว่ายังใช้อยู่ (กันลบรายการที่ยังมีนิสิตใช้)
 */
export function isBranchStillUsed(
  branch: { name: string; province?: string | null },
  used: Array<{ name: string | null | undefined; province?: string | null }>
): boolean {
  const key = companyKey(branch.name);
  const p = normProvince(branch.province);
  return used.some((u) => {
    if (companyKey(u.name) !== key) return false;
    const up = normProvince(u.province);
    return !p || !up || p === up;
  });
}
