// =====================================================================
// ตรวจบริษัทที่นิสิตเพิ่มใหม่ (CR-042 · BR-35 · OI-19 ข้อ 3)
// - อาจารย์ที่ปรึกษาตรวจเฉพาะบริษัทของนิสิตในที่ปรึกษาตัวเอง (อาจารย์ประจำวิชาไม่ตรวจ)
// - ทำได้ 3 อย่าง: ยืนยันชื่อ (แก้ตัวสะกดได้) · ยุบรวมกับบริษัทเดิม · ย้อนกลับการยุบรวมของตัวเอง
// - แก้ข้อมูลอื่นในฐานข้อมูลบริษัทกลาง (ที่อยู่ / HR / สถานะ / Blacklist) ไม่ได้ — เป็นงานของเจ้าหน้าที่
// - ย้อนกลับได้จนกว่าจะออกหนังสือขอความอนุเคราะห์ (หลังจากนั้นชื่ออยู่ในเอกสารราชการแล้ว)
// ไฟล์นี้เป็นตรรกะล้วน (ไม่แตะ DB) — route อยู่ที่ src/api/advisorRoutes.ts และ adminRoutes.ts
// =====================================================================
import type { CompanyMergeLog, MasterCompanyRecord, StudentDocWorkflowRecord } from "./superAdminStore";

export const COMPANY_NAME_MAX = 200;

/** คีย์เทียบชื่อบริษัท — ตัดช่องว่างทั้งหมด + ตัวพิมพ์เล็ก (แบบเดียวกับที่ระบบใช้ซิงก์ชื่อบริษัทเข้าฐานข้อมูลกลาง) */
export function companyKey(name: string | null | undefined): string {
  return String(name || "").replace(/\s+/g, "").toLowerCase();
}

/** ชื่อบริษัทที่ผ่านการตรวจแล้ว (ทุกสถานะยกเว้นรอตรวจ — รวม Blacklist เพราะไม่ใช่บริษัทใหม่) */
export function knownCompanyKeys(master: MasterCompanyRecord[]): Set<string> {
  return new Set(master.filter((c) => c.status !== "PENDING_REVIEW").map((c) => companyKey(c.nameTh)));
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
  companies: Array<{ id: number; name: string; checklistStatus: string }>;
  placement?: { id: number; companyNameTh: string | null; status: string } | null;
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
  key: string;
  /** ชื่อที่นิสิตพิมพ์ (ใช้ชื่อในรายการรอตรวจถ้ามี) */
  name: string;
  pending: MasterCompanyRecord | null;
  students: ReviewStudentRow[];
}

/**
 * รายการบริษัทใหม่ที่ต้องตรวจ จากนิสิตชุดที่ส่งมา (นิสิตในที่ปรึกษาของอาจารย์คนนั้น)
 * = ชื่อบริษัทใน Checklist (ไม่นับที่ไม่ผ่าน) และที่ฝึกงาน (ไม่นับที่ถูกปฏิเสธ) ที่ยังไม่ตรงกับบริษัทที่ตรวจแล้ว
 * ชื่อที่เจ้าหน้าที่กดลบทิ้ง (dismissed) ไม่นับ
 */
export function buildCompanyReviewItems(
  students: ReviewStudentInput[],
  master: MasterCompanyRecord[],
  wfMap: Record<string, StudentDocWorkflowRecord | undefined>,
  dismissedNames: string[] = []
): CompanyReviewItem[] {
  const known = knownCompanyKeys(master);
  const dismissed = new Set(dismissedNames.map(companyKey));
  const pendingByKey = new Map<string, MasterCompanyRecord>();
  master.forEach((c) => {
    if (c.status === "PENDING_REVIEW" && !pendingByKey.has(companyKey(c.nameTh))) pendingByKey.set(companyKey(c.nameTh), c);
  });

  const items = new Map<string, CompanyReviewItem>();
  for (const s of students) {
    const add = (rawName: string | null, companyId: number | null, placementId: number | null, checklistStatus: string | null) => {
      const clean = String(rawName || "").trim();
      const key = companyKey(clean);
      if (!key || known.has(key) || dismissed.has(key)) return;
      let item = items.get(key);
      if (!item) {
        const pending = pendingByKey.get(key) || null;
        item = { key, name: pending?.nameTh || clean, pending, students: [] };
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
      if (c.checklistStatus !== "REJECTED") add(c.name, c.id, null, c.checklistStatus);
    }
    if (s.placement?.companyNameTh && s.placement.status !== "REJECTED") {
      add(s.placement.companyNameTh, null, s.placement.id, null);
    }
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name, "th"));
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

/** ตรวจชื่อที่อาจารย์ยืนยัน (แก้ตัวสะกดได้) — คืนข้อความ error หรือ null */
export function validateConfirmName(newName: string, itemKey: string, master: MasterCompanyRecord[]): string | null {
  const clean = String(newName || "").replace(/\s+/g, " ").trim();
  if (!clean) return "กรุณาระบุชื่อบริษัท";
  if (clean.length > COMPANY_NAME_MAX) return `ชื่อบริษัทยาวเกิน ${COMPANY_NAME_MAX} ตัวอักษร`;
  const key = companyKey(clean);
  if (key !== itemKey && knownCompanyKeys(master).has(key)) {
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

/** ตอนย้อนกลับ: ใส่รายการรอตรวจเดิมคืน ถ้าเคยถูกลบและยังไม่มีชื่อนี้ในฐานข้อมูลกลาง (คืน true ถ้าใส่คืน) */
export function restoreRemovedPending(master: MasterCompanyRecord[], log: CompanyMergeLog): boolean {
  if (!log.removedPending) return false;
  const key = companyKey(log.fromName);
  if (master.some((c) => companyKey(c.nameTh) === key)) return false;
  master.unshift({ ...log.removedPending });
  return true;
}

/** ชื่อบริษัทนี้ยังมีแถวไหนใช้อยู่ไหม (ใช้ตัดสินว่าจะลบรายการรอตรวจได้หรือยัง) */
export function isNameStillUsed(name: string, usedNames: Array<string | null | undefined>): boolean {
  const key = companyKey(name);
  return usedNames.some((n) => companyKey(n) === key);
}
