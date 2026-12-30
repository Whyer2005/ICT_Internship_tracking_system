// =====================================================================
// ล็อกข้อมูลส่วนตัวตาม REG [REQ-04] — กติกากลางของฟอร์ม /personal-info และแท็บข้อมูลส่วนตัว (/status-all)
// - ข้อมูลสำคัญ = รหัสนิสิต (8 หลัก) · ชื่อ-สกุลไทย · ชั้นปี
//   ยังไม่มีแถวนิสิต หรือข้อมูลสำคัญยังไม่ครบ/ไม่ถูกต้อง → นิสิตกรอก/แก้เองได้
//   (ถ้าไม่มีข้อมูลพวกนี้ นิสิตจะไม่ขึ้นในตารางของอาจารย์/เจ้าหน้าที่ ที่จะกด "เปิดให้แก้ไข" ให้ได้)
// - ข้อมูลสำคัญครบแล้ว → ล็อก แก้ได้เมื่อเจ้าหน้าที่เปิดให้แก้ 1 ครั้ง (profileEditUnlocks)
// - ชื่ออังกฤษ / GPAX ไม่นับเป็นข้อมูลสำคัญ (นิสิตจาก REG จำนวนมากยังไม่มีชื่ออังกฤษ) — ค่าว่างกรอกครั้งแรกได้เสมอ
// =====================================================================

export type ProfileKeyField = "studentCode" | "nameTh" | "year";

export const PROFILE_KEY_FIELD_LABEL: Record<ProfileKeyField, string> = {
  studentCode: "รหัสนิสิต",
  nameTh: "ชื่อ-สกุล (ไทย)",
  year: "ชั้นปี",
};

/** รหัสนิสิต ม.พะเยา = ตัวเลข 8 หลัก (2 หลักแรก = รุ่น) */
export function isValidStudentCode(raw: unknown): boolean {
  return /^\d{8}$/.test(String(raw ?? "").trim());
}

/** เบอร์โทรศัพท์ติดต่อของนิสิต = ตัวเลข 10 หลัก */
export function isValidStudentPhone(raw: unknown): boolean {
  return /^\d{10}$/.test(String(raw ?? "").trim());
}

/** ชั้นปีที่รับได้: จำนวนเต็ม 1–8 (คืน null ถ้าไม่ถูกต้อง) */
export function parseStudentYear(raw: unknown): number | null {
  const s = String(raw ?? "").trim();
  if (!/^\d+$/.test(s)) return null;
  const n = parseInt(s, 10);
  return n >= 1 && n <= 8 ? n : null;
}

/** ค่าว่าง หรือกรอกแค่ "-" */
export function isBlankProfileValue(raw: unknown): boolean {
  const s = String(raw ?? "").trim();
  return !s || s === "-";
}

interface ProfileKeySource {
  studentCode?: string | null;
  nameTh?: string | null;
  year?: number | null;
}

/** ข้อมูลสำคัญที่ยังขาด / ไม่ถูกต้อง (ยังไม่มีแถวนิสิต = ขาดทุกช่อง) */
export function missingProfileKeyFields(s: ProfileKeySource | null | undefined): ProfileKeyField[] {
  if (!s) return ["studentCode", "nameTh", "year"];
  const missing: ProfileKeyField[] = [];
  if (!isValidStudentCode(s.studentCode)) missing.push("studentCode");
  if (isBlankProfileValue(s.nameTh)) missing.push("nameTh");
  if (parseStudentYear(s.year) === null) missing.push("year");
  return missing;
}

/** นิสิตแก้ รหัส / ชื่อไทย / ชื่ออังกฤษ / ชั้นปี / GPAX เองได้ไหม (= ข้อมูลสำคัญยังไม่ครบ) */
export function isProfileKeyEditable(s: ProfileKeySource | null | undefined): boolean {
  return missingProfileKeyFields(s).length > 0;
}
