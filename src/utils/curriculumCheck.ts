// =====================================================================
// ตรวจสอบโครงสร้างหลักสูตร (UP23) — นิสิตตรวจเองใน REG (SCRUM-159 / SCRUM-160 · ประชุม 15 ธ.ค. 2569)
// - อยู่ในหน้าข้อมูลส่วนตัว card "ข้อมูลการศึกษา / ทะเบียนประวัติ" ต่อจากชั้นปี / GPAX
// - ไม่ติดวิชา = แนบไฟล์ UP23 เป็นหลักฐาน · ติดวิชา = กรอกรายวิชาเอง (ไม่ต้องแนบไฟล์) · ไม่ต้องรออาจารย์ตรวจ
// - ยังไม่ทำ = อัปโหลด CV / ยื่นชั่วโมง / ยื่น Checklist / สมัครสหกิจ ไม่ได้ (ขั้นที่เดินอยู่แล้วไม่ล็อก)
// - ทำใหม่ทุกรอบออกฝึก (1 แถวต่อนิสิตต่อรอบ) · แก้ได้จนกว่าจะยื่น Checklist ใบแรกของรอบนั้น (ยังไม่มีปุ่มเปิดให้แก้)
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล) — ส่วนอ่าน/เขียนฐานข้อมูลอยู่ที่ curriculumCheckDb.ts
// =====================================================================

export const REG_UP23_URL = "https://reg.up.ac.th/app/main";
export const REG_UP23_PATH = 'เข้าสู่ระบบ REG → เมนู "ประมวลผลการศึกษา" → "ตรวจสอบโครงสร้างหลักสูตร (UP23)"';

export const CURRICULUM_GRADES = [
  { code: "F", label: "F" },
  { code: "W", label: "W" },
  { code: "I", label: "I" },
  { code: "U", label: "U" },
  { code: "NOT_REGISTERED", label: "ยังไม่ได้ลงทะเบียน" },
] as const;

export type CurriculumGrade = (typeof CURRICULUM_GRADES)[number]["code"];

export const MAX_FAILED_COURSES = 30;

export const UP23_REQUIRED_MESSAGE =
  'กรุณาตรวจสอบโครงสร้างหลักสูตร (UP23) ในหน้า "ข้อมูลส่วนตัวนิสิต" ก่อน จึงจะทำขั้นตอนนี้ได้';

export const UP23_LOCKED_MESSAGE =
  "ผลตรวจสอบโครงสร้างหลักสูตร (UP23) ของรอบนี้ถูกล็อกแล้ว เพราะยื่น Checklist ไปแล้ว";

export interface FailedCourse {
  code: string;
  name: string;
  grade: CurriculumGrade;
  term: string; // ภาคเรียน/ปีการศึกษา เช่น "1/2568" (3 = ภาคฤดูร้อน)
}

export interface CurriculumCheckLike {
  hasFailed: boolean;
  failedCourses?: unknown;
}

export function gradeLabel(code: unknown): string {
  return CURRICULUM_GRADES.find((g) => g.code === code)?.label || String(code || "-");
}

const COURSE_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9\- ]{1,19}$/;
const TERM_RE = /^[123]\/25\d{2}$/;

/** ตรวจ + จัดรูปรายวิชาที่ติด (มาจากฟอร์มนิสิต) */
export function normalizeFailedCourses(raw: unknown): { ok: true; courses: FailedCourse[] } | { ok: false; error: string } {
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
    if (!TERM_RE.test(term)) return { ok: false, error: `วิชาที่ ${n}: ภาคเรียนต้องเป็นรูปแบบ 1/2568` };
    courses.push({ code: code.toUpperCase(), name, grade: grade as CurriculumGrade, term });
  }
  return { ok: true, courses };
}

/**
 * ตรวจข้อมูลที่นิสิตส่งมา
 * - ไม่ติดวิชา: ต้องมีไฟล์ UP23 (อัปโหลดใหม่ หรือมีไฟล์เดิมของรอบนี้อยู่แล้ว)
 * - ติดวิชา: ต้องกรอกรายวิชาอย่างน้อย 1 วิชา (ไม่ต้องแนบไฟล์)
 */
export function validateCurriculumCheck(input: {
  hasFailed: unknown;
  courses?: unknown;
  hasFile: boolean;
}): { ok: true; hasFailed: boolean; courses: FailedCourse[] } | { ok: false; error: string } {
  const flag = String(input.hasFailed ?? "").trim().toLowerCase();
  if (flag !== "true" && flag !== "false") return { ok: false, error: "กรุณาเลือกผลการตรวจสอบ (ติดวิชา / ไม่ติดวิชา)" };
  const hasFailed = flag === "true";
  if (!hasFailed) {
    if (!input.hasFile) return { ok: false, error: "กรุณาแนบไฟล์ UP23 เป็นหลักฐาน" };
    return { ok: true, hasFailed: false, courses: [] };
  }
  const result = normalizeFailedCourses(input.courses);
  if (!result.ok) return result;
  return { ok: true, hasFailed: true, courses: result.courses };
}

/** แก้ได้จนกว่าจะยื่น Checklist ใบแรกของรอบ: มีผลของรอบนี้แล้ว + มี Checklist แล้ว = ล็อก */
export function isCurriculumCheckLocked(hasRecord: boolean, companyCount: number): boolean {
  return hasRecord && companyCount > 0;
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
} {
  if (!check) return { done: false, hasFailed: false, failedCount: 0 };
  const failedCount = storedFailedCourses(check).length;
  return { done: true, hasFailed: Boolean(check.hasFailed), failedCount };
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
