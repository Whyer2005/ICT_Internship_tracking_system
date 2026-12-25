// =====================================================================
// ตรวจสอบโครงสร้างหลักสูตร (UP23) — นิสิตตรวจเองใน REG (SCRUM-159 / SCRUM-160 · ประชุม 15 ธ.ค. 2569)
// - อยู่ในหน้าข้อมูลส่วนตัว card "ข้อมูลการศึกษา / ทะเบียนประวัติ" ต่อจากชั้นปี / GPAX
// - แนบไฟล์ UP23 ทุกกรณี (SCRUM-184 · ประชุม 22 ธ.ค. 2569) · ติดวิชา = กรอกรายวิชาเพิ่ม · ไม่ต้องรออาจารย์ตรวจ
// - ติดวิชา = ได้ F / I / U เท่านั้น · ได้ W หรือยังไม่ได้ลงทะเบียนวิชานั้น = ไม่ติด
// - ยังไม่ทำ = อัปโหลด CV / ยื่นชั่วโมง / ยื่น Checklist / สมัครสหกิจ ไม่ได้ (ขั้นที่เดินอยู่แล้วไม่ล็อก)
// - ทำใหม่ทุกรอบออกฝึก (1 แถวต่อนิสิตต่อรอบ) · "ไม่ติด" แก้ได้จนกว่าจะยื่น Checklist ใบแรกของรอบนั้น
// - บันทึกว่า "ติดวิชา" แล้วแก้เองไม่ได้ทันที (กันเปลี่ยนเป็น "ไม่ติด" เพื่อข้ามการอนุญาต · ผู้ใช้ 23 ธ.ค. 2569)
//   ต้องแก้ = อาจารย์ที่ปรึกษาเปิดให้แก้ (บันทึกได้ 1 ครั้งต่อการเปิด)
// - ติดวิชา = ล็อกตั้งแต่ Checklist (ยื่นใหม่ / เลือกยื่นจริง / สมัครสหกิจ / ออกหนังสือ) จนกว่าอาจารย์ที่ปรึกษาของนิสิตจะอนุญาต
//   CV และชั่วโมงอบรมยังทำได้ · Checklist ที่ยื่นไปแล้วคงไว้ · แก้รายวิชาหลังได้รับอนุญาต = ล็อกใหม่ (ประชุม 22 ธ.ค. 2569)
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล) — ส่วนอ่าน/เขียนฐานข้อมูลอยู่ที่ curriculumCheckDb.ts
// =====================================================================

export const REG_UP23_URL = "https://reg.up.ac.th/app/main";
export const REG_UP23_PATH = 'เข้าสู่ระบบ REG → เมนู "ประมวลผลการศึกษา" → "ตรวจสอบโครงสร้างหลักสูตร (UP23)"';

/** เกรดที่เลือกได้ในฟอร์ม */
export const CURRICULUM_GRADES = [
  { code: "F", label: "F" },
  { code: "I", label: "I" },
  { code: "U", label: "U" },
] as const;

/** เกรดที่เลิกใช้แล้ว (ก่อน SCRUM-184) — กรอกใหม่ไม่ได้ แต่ข้อมูลเดิมยังต้องแสดงได้ */
const LEGACY_GRADES = [
  { code: "W", label: "W" },
  { code: "NOT_REGISTERED", label: "ยังไม่ได้ลงทะเบียน" },
] as const;

export type CurriculumGrade = (typeof CURRICULUM_GRADES)[number]["code"] | (typeof LEGACY_GRADES)[number]["code"];

export const MAX_FAILED_COURSES = 30;

export const UP23_REQUIRED_MESSAGE =
  'กรุณาตรวจสอบโครงสร้างหลักสูตร (UP23) ในหน้า "ข้อมูลส่วนตัวนิสิต" ก่อน จึงจะทำขั้นตอนนี้ได้';

/** ข้อความตอนแก้ผล UP23 เองไม่ได้แล้ว */
export function up23EditLockedMessage(check: { hasFailed: boolean } | null | undefined): string {
  return check?.hasFailed
    ? "บันทึกว่าติดวิชาแล้ว จึงแก้เองไม่ได้ — ถ้ากรอกผิด ให้ติดต่ออาจารย์ที่ปรึกษาเปิดให้แก้"
    : "ล็อกแล้ว เพราะยื่น Checklist ของรอบนี้ไปแล้ว — ถ้าต้องแก้ ให้ติดต่ออาจารย์ที่ปรึกษาเปิดให้แก้";
}

/** ข้อความตอนถูกล็อกเพราะติดวิชา */
export function up23BlockedMessage(hasAdvisor: boolean): string {
  return hasAdvisor
    ? "คุณมีวิชาติดใน UP23 — ต้องให้อาจารย์ที่ปรึกษาอนุญาตก่อน จึงจะทำขั้นตอนนี้ได้ (อัปโหลด CV และเพิ่มชั่วโมงอบรมยังทำได้)"
    : "คุณมีวิชาติดใน UP23 และยังไม่มีอาจารย์ที่ปรึกษา — ติดต่ออาจารย์ประจำวิชาให้ตั้งอาจารย์ที่ปรึกษาก่อน แล้วให้อาจารย์ที่ปรึกษาอนุญาต";
}

export interface FailedCourse {
  code: string;
  name: string;
  grade: CurriculumGrade;
  term: string; // ภาคเรียน/ปีการศึกษา เช่น "1/2568" (3 = ภาคฤดูร้อน)
}

export interface CurriculumCheckLike {
  hasFailed: boolean;
  failedCourses?: unknown;
  allowedAt?: Date | string | null;
}

export function gradeLabel(code: unknown): string {
  return [...CURRICULUM_GRADES, ...LEGACY_GRADES].find((g) => g.code === code)?.label || String(code || "-");
}

/**
 * ปีการศึกษาที่เลือกได้ (ปีที่เรียนวิชานั้น): ปีปัจจุบันย้อนไปถึงปีที่เข้าเรียนตามรหัสนิสิต เช่น 67 → 2567
 * รหัสใช้คำนวณไม่ได้ = ย้อนหลัง 8 ปี
 */
export function courseYearOptions(studentCode: string | null | undefined, currentYear: number): number[] {
  const m = /^(\d{2})\d{6}$/.exec(String(studentCode ?? "").trim());
  const entry = m ? 2500 + Number(m[1]) : NaN;
  const first = entry >= currentYear - 15 && entry <= currentYear ? entry : currentYear - 7;
  return Array.from({ length: currentYear - first + 1 }, (_, i) => currentYear - i);
}

const COURSE_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9\- ]{1,19}$/;
const TERM_RE = /^[123]\/25\d{2}$/;

/** ตรวจ + จัดรูปรายวิชาที่ติด (มาจากฟอร์มนิสิต) · years = ปีการศึกษาที่เลือกได้ (ไม่ส่ง = ไม่ตรวจช่วงปี) */
export function normalizeFailedCourses(
  raw: unknown,
  years?: number[]
): { ok: true; courses: FailedCourse[] } | { ok: false; error: string } {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return { ok: false, error: "ข้อมูลรายวิชาไม่ถูกต้อง" };
    }
  }
  if (!Array.isArray(list)) return { ok: false, error: "ข้อมูลรายวิชาไม่ถูกต้อง" };
  if (list.length === 0) return { ok: false, error: "กรุณากรอกรายวิชาที่ติดอย่างน้อย 1 วิชา" };
  if (list.length > MAX_FAILED_COURSES) return { ok: false, error: `กรอกได้ไม่เกิน ${MAX_FAILED_COURSES} วิชา` };

  const courses: FailedCourse[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = (list[i] || {}) as Record<string, unknown>;
    const n = i + 1;
    const code = String(row.code ?? "").trim().replace(/\s+/g, " ");
    const name = String(row.name ?? "").trim().replace(/\s+/g, " ");
    const grade = String(row.grade ?? "").trim();
    const term = String(row.term ?? "").trim().replace(/\s+/g, "");
    if (!code || !name || !grade || !term) return { ok: false, error: `วิชาที่ ${n}: กรุณากรอกให้ครบทุกช่อง` };
    if (!COURSE_CODE_RE.test(code)) return { ok: false, error: `วิชาที่ ${n}: รหัสวิชาไม่ถูกต้อง` };
    if (name.length > 200) return { ok: false, error: `วิชาที่ ${n}: ชื่อวิชายาวเกินไป` };
    if (!CURRICULUM_GRADES.some((g) => g.code === grade)) return { ok: false, error: `วิชาที่ ${n}: กรุณาเลือกเกรดจากรายการ` };
    if (!TERM_RE.test(term)) return { ok: false, error: `วิชาที่ ${n}: กรุณาเลือกภาคเรียนและปีการศึกษา` };
    if (years && !years.includes(Number(term.slice(2)))) return { ok: false, error: `วิชาที่ ${n}: กรุณาเลือกปีการศึกษาจากรายการ` };
    courses.push({ code: code.toUpperCase(), name, grade: grade as CurriculumGrade, term });
  }
  return { ok: true, courses };
}

/**
 * ตรวจข้อมูลที่นิสิตส่งมา
 * - ทุกกรณี: ต้องมีไฟล์ UP23 (อัปโหลดใหม่ หรือไฟล์เดิมของรอบนี้ แม้เปลี่ยนคำตอบ ติด ↔ ไม่ติด)
 * - ติดวิชา: ต้องกรอกรายวิชาอย่างน้อย 1 วิชาด้วย
 */
export function validateCurriculumCheck(input: {
  hasFailed: unknown;
  courses?: unknown;
  hasFile: boolean;
  years?: number[];
}): { ok: true; hasFailed: boolean; courses: FailedCourse[] } | { ok: false; error: string } {
  const flag = String(input.hasFailed ?? "").trim().toLowerCase();
  if (flag !== "true" && flag !== "false") return { ok: false, error: "กรุณาเลือกผลการตรวจสอบ (ติดวิชา / ไม่ติดวิชา)" };
  const hasFailed = flag === "true";
  if (!hasFailed) {
    if (!input.hasFile) return { ok: false, error: "กรุณาแนบไฟล์ UP23 เป็นหลักฐาน" };
    return { ok: true, hasFailed: false, courses: [] };
  }
  const result = normalizeFailedCourses(input.courses, input.years);
  if (!result.ok) return result;
  if (!input.hasFile) return { ok: false, error: "กรุณาแนบไฟล์ UP23 เป็นหลักฐาน" };
  return { ok: true, hasFailed: true, courses: result.courses };
}

/**
 * นิสิตแก้ผลเองไม่ได้แล้ว: มีผลของรอบนี้ และ (ติดวิชา หรือ ยื่น Checklist แล้ว) — ยกเว้นที่ปรึกษาเปิดให้แก้ไว้
 * ติดวิชาต้องล็อกทันที ไม่รอ Checklist: ไม่อย่างนั้นนิสิตเปลี่ยนเป็น "ไม่ติด" เองแล้วข้ามการอนุญาตได้
 */
export function isCurriculumCheckLocked(
  check: { hasFailed: boolean; editUnlockedAt?: Date | string | null } | null | undefined,
  companyCount: number
): boolean {
  if (!check || check.editUnlockedAt) return false;
  return check.hasFailed || companyCount > 0;
}

/** NOT_CHECKED = ยังไม่ตรวจ · PASSED = ไม่ติด · WAITING_ADVISOR = ติด รอที่ปรึกษาพิจารณา (ล็อก) · ALLOWED = ติด แต่ที่ปรึกษาอนุญาตแล้ว */
export type Up23Status = "NOT_CHECKED" | "PASSED" | "WAITING_ADVISOR" | "ALLOWED";

export function up23Status(check: CurriculumCheckLike | null | undefined): Up23Status {
  if (!check) return "NOT_CHECKED";
  if (!check.hasFailed) return "PASSED";
  return check.allowedAt ? "ALLOWED" : "WAITING_ADVISOR";
}

/** ติดวิชาและที่ปรึกษายังไม่อนุญาต = ล็อกตั้งแต่ Checklist เป็นต้นไป */
export function isUp23Blocked(check: CurriculumCheckLike | null | undefined): boolean {
  return up23Status(check) === "WAITING_ADVISOR";
}

export const UP23_REASON_MAX = 500;

/** ตรวจก่อนที่ปรึกษากดอนุญาต (null = อนุญาตได้) */
export function up23AllowError(check: CurriculumCheckLike | null | undefined, reason: unknown): string | null {
  const status = up23Status(check);
  if (status === "NOT_CHECKED") return "นิสิตยังไม่ได้ตรวจสอบโครงสร้างหลักสูตร (UP23) ในรอบนี้";
  if (status === "PASSED") return "นิสิตไม่ติดวิชา จึงไม่ต้องอนุญาต";
  if (status === "ALLOWED") return "อนุญาตให้นิสิตคนนี้ทำต่อไปแล้ว";
  const text = String(reason ?? "").trim();
  if (!text) return "กรุณาใส่เหตุผลที่อนุญาต";
  if (text.length > UP23_REASON_MAX) return `เหตุผลยาวเกิน ${UP23_REASON_MAX} ตัวอักษร`;
  return null;
}

/** ตรวจก่อนที่ปรึกษากดเปิดให้แก้ UP23 (null = เปิดได้) */
export function up23UnlockEditError(
  check: { hasFailed: boolean; editUnlockedAt?: Date | string | null } | null | undefined,
  companyCount: number
): string | null {
  if (!check) return "นิสิตยังไม่ได้ตรวจสอบโครงสร้างหลักสูตร (UP23) ในรอบนี้";
  if (check.editUnlockedAt) return "เปิดให้แก้ไว้แล้ว รอนิสิตบันทึก";
  if (!isCurriculumCheckLocked(check, companyCount)) return "นิสิตยังไม่ยื่น Checklist จึงแก้ UP23 เองได้อยู่แล้ว";
  return null;
}

export interface Up23ReviewEntry {
  action: "ALLOW" | "UNLOCK_EDIT" | "RELOCK" | "CHANGED_TO_PASSED";
  at: string;
  by: string;
  reason?: string;
  courses?: string;
}

/** ประวัติการพิจารณา (Json) — ข้อมูลเสียให้เป็นรายการว่าง */
export function up23ReviewLog(raw: unknown): Up23ReviewEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((r): r is Up23ReviewEntry => Boolean(r && typeof r === "object" && typeof (r as any).action === "string"));
}

/** ไม่ติดวิชา แต่เดิมเคยแจ้งว่าติด (รายการล่าสุดในประวัติ) → อาจารย์ที่ปรึกษาควรตรวจไฟล์ */
export function up23ChangedToPassed(check: (CurriculumCheckLike & { reviewLog?: unknown }) | null | undefined): boolean {
  return up23Status(check) === "PASSED" && up23ReviewLog(check?.reviewLog).at(-1)?.action === "CHANGED_TO_PASSED";
}

/** เรียงรายชื่อ UP23 ของอาจารย์ที่ปรึกษา: รอพิจารณาก่อน (รอนานสุดก่อน) → สถานะอื่นเรียงตามรหัสนิสิต */
export function sortUp23Rows<T extends { status: Up23Status; student: { studentCode: string }; check: { updatedAt: Date | string } | null }>(rows: T[]): T[] {
  const since = (r: T) => (r.check ? new Date(r.check.updatedAt).getTime() : 0);
  return [...rows].sort((a, b) => {
    const wa = a.status === "WAITING_ADVISOR";
    const wb = b.status === "WAITING_ADVISOR";
    if (wa !== wb) return wa ? -1 : 1;
    return (wa ? since(a) - since(b) : 0) || a.student.studentCode.localeCompare(b.student.studentCode);
  });
}

/** ยื่น Checklist ไปแล้วแต่ยังไม่เคยบันทึก → บันทึกครั้งแรกแล้วล็อกทันที (หน้าเว็บต้องถามยืนยันก่อน) */
export function curriculumNeedsLockConfirm(hasRecord: boolean, companyCount: number): boolean {
  return !hasRecord && companyCount > 0;
}

/** รายวิชาที่ติดจากค่าที่เก็บในฐานข้อมูล (Json) — ข้อมูลเสียให้เป็นรายการว่าง */
export function storedFailedCourses(check: CurriculumCheckLike | null | undefined): FailedCourse[] {
  if (!check || !check.hasFailed || !Array.isArray(check.failedCourses)) return [];
  return (check.failedCourses as unknown[]).filter((c): c is FailedCourse => {
    const r = c as Record<string, unknown> | null;
    return Boolean(r && typeof r.code === "string" && typeof r.name === "string");
  });
}

/** สรุปสำหรับป้าย / ตาราง: ทำแล้วหรือยัง · ติดวิชาไหม · กี่วิชา */
export function curriculumSummary(check: CurriculumCheckLike | null | undefined): {
  done: boolean;
  hasFailed: boolean;
  failedCount: number;
  status: Up23Status;
} {
  const status = up23Status(check);
  if (!check) return { done: false, hasFailed: false, failedCount: 0, status };
  const failedCount = storedFailedCourses(check).length;
  return { done: true, hasFailed: Boolean(check.hasFailed), failedCount, status };
}

// ---------------------------------------------------------------------
// แจ้งเตือนอาจารย์เมื่อนิสิตกรอก UP23 ว่าติดวิชา (ผู้ใช้ 22 ธ.ค. 2569) — กระดิ่งอย่างเดียว ไม่ส่งอีเมล
// ---------------------------------------------------------------------
const courseKey = (c: FailedCourse) => `${String(c.code).trim().toUpperCase()}|${c.grade}`;

/** ต้องแจ้งไหม: ติดวิชาครั้งแรก (เดิมไม่มีผล/ไม่ติด) หรือรายวิชาที่ติดเปลี่ยน (รหัส+เกรด) · บันทึกซ้ำแบบเดิม = ไม่แจ้งซ้ำ */
export function up23FailedNeedsNotice(
  prev: { hasFailed: boolean; courses: FailedCourse[] } | null,
  nextCourses: FailedCourse[]
): boolean {
  if (!nextCourses.length) return false;
  if (!prev || !prev.hasFailed) return true;
  const a = prev.courses.map(courseKey).sort().join(",");
  const b = nextCourses.map(courseKey).sort().join(",");
  return a !== b;
}

/** ข้อความรายวิชาในแจ้งเตือน: "CS101 (F), MA102 (W) และอีก 2 วิชา" */
export function failedCoursesNoticeText(courses: FailedCourse[], max = 4): string {
  const shown = courses.slice(0, max).map((c) => `${String(c.code).trim()} (${c.grade === "NOT_REGISTERED" ? "ยังไม่ลงทะเบียน" : c.grade})`);
  const rest = courses.length - shown.length;
  return shown.join(", ") + (rest > 0 ? ` และอีก ${rest} วิชา` : "");
}

/**
 * ค่าการพิจารณาหลังนิสิตบันทึกผลใหม่
 * - การเปิดให้แก้ใช้ได้ 1 ครั้ง → ล้างทุกครั้งที่บันทึก
 * - เปลี่ยนจากติด เป็นไม่ติด = เก็บประวัติพร้อมรายวิชาเดิมเสมอ (ให้อาจารย์ตรวจย้อนได้)
 * - เคยอนุญาตไว้: รายวิชา (รหัส+เกรด) เหมือนเดิม = คงการอนุญาต · รายวิชาเปลี่ยน / เปลี่ยนเป็นไม่ติด = ล้าง (ติดอยู่ = ล็อกใหม่)
 */
export function up23ReviewAfterSave(
  prev: (CurriculumCheckLike & { reviewLog?: unknown }) | null,
  next: { hasFailed: boolean; courses: FailedCourse[] },
  now: Date = new Date()
): { keepAllowed: boolean; reviewLog?: Up23ReviewEntry[] } {
  if (prev?.hasFailed && !next.hasFailed) {
    return {
      keepAllowed: false,
      reviewLog: [
        ...up23ReviewLog(prev.reviewLog),
        { action: "CHANGED_TO_PASSED", at: now.toISOString(), by: "นิสิต", reason: "รายวิชาเดิมที่แจ้งว่าติด", courses: failedCoursesNoticeText(storedFailedCourses(prev), 30) },
      ],
    };
  }
  if (!prev?.allowedAt) return { keepAllowed: false };
  const changed = up23FailedNeedsNotice({ hasFailed: prev.hasFailed, courses: storedFailedCourses(prev) }, next.courses);
  if (next.hasFailed && !changed) return { keepAllowed: true };
  return {
    keepAllowed: false,
    reviewLog: [
      ...up23ReviewLog(prev.reviewLog),
      { action: "RELOCK", at: now.toISOString(), by: "ระบบ", reason: "นิสิตแก้รายวิชาที่ติด", courses: failedCoursesNoticeText(next.courses, 30) },
    ],
  };
}
