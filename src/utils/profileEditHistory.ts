// =====================================================================
// ประวัติการแก้ข้อมูลที่ล็อกตาม REG (ชื่อ-สกุล ไทย/อังกฤษ · GPAX) — SCRUM-166 · ประชุม 15 ธ.ค. 2569 [P19]
// - นับ "แก้ไขแล้ว x ครั้ง" จากการแก้ที่บันทึกจริง (เปิดให้แก้แล้วนิสิตไม่ได้เปลี่ยนอะไร = ไม่นับ)
// - ทุกบทบาทเห็น (อาจารย์ที่ปรึกษา / อาจารย์ประจำวิชา / เจ้าหน้าที่ / นิสิตเอง) · เริ่มเก็บ 18 ธ.ค. 2569 นับย้อนหลังไม่ได้
// - เก็บใน super_admin_state.json คู่กับ profileEditUnlocks (การเปิดให้แก้)
// ฟังก์ชันคำนวณล้วน (ไม่แตะไฟล์ / ฐานข้อมูล)
// =====================================================================
import type { ProfileEditLogEntry } from "./superAdminStore";

type ProfileValues = { nameTh?: string | null; nameEn?: string | null; gpa?: number | null };

const gpaText = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(2) : "-");
const text = (v: string | null | undefined) => (String(v ?? "").trim() || "-");

/** สิ่งที่เปลี่ยน (เก่า → ใหม่) — ไม่เปลี่ยนเลย = [] */
export function profileEditChanges(before: ProfileValues, after: ProfileValues): string[] {
  const out: string[] = [];
  if (text(before.nameTh) !== text(after.nameTh)) out.push(`ชื่อ-สกุล (ไทย): ${text(before.nameTh)} → ${text(after.nameTh)}`);
  if (text(before.nameEn) !== text(after.nameEn)) out.push(`Name (English): ${text(before.nameEn)} → ${text(after.nameEn)}`);
  if (gpaText(before.gpa) !== gpaText(after.gpa)) out.push(`GPAX: ${gpaText(before.gpa)} → ${gpaText(after.gpa)}`);
  return out;
}

/** เพิ่มประวัติ 1 ครั้ง (ใหม่สุดอยู่ท้าย) · ไม่มีอะไรเปลี่ยน = ไม่บันทึก · คืนจำนวนครั้งล่าสุด */
export function appendProfileEdit(
  history: Record<string, ProfileEditLogEntry[]>,
  studentId: number,
  entry: ProfileEditLogEntry
): number {
  const key = String(studentId);
  if (!entry.changes.length) return (history[key] || []).length;
  history[key] = [...(history[key] || []), entry];
  return history[key].length;
}

export interface ProfileEditSummary {
  count: number;
  lastAt: string | null;
}

export function profileEditSummary(list: ProfileEditLogEntry[] | null | undefined): ProfileEditSummary {
  const items = list || [];
  return { count: items.length, lastAt: items.length ? items[items.length - 1].editedAt : null };
}
