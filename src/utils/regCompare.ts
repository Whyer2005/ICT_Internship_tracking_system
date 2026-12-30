// =====================================================================
// ตรวจสอบกับ REG หลังเตรียมความพร้อม (SCRUM-179 · CR-038 · FR-INT-02 · ประชุม 22 และ 24 ธ.ค. 2569)
// เทียบ 3 แหล่ง: เกรดวิชาเตรียมความพร้อม (REG) · สถานะในระบบเรา · รายชื่อผู้ลงทะเบียนวิชาฝึกงาน / สหกิจ (REG)
// - ไฟล์ Excel อ่านในหน่วยความจำแล้วทิ้ง ไม่บันทึกเกรดหรือรายชื่อลงฐานข้อมูล (PDPA)
// - รูปแบบคอลัมน์ในไฟล์เป็น "แบบจำลอง" รอไฟล์จริงจาก REG (OI-08) → จับหัวคอลัมน์แบบยืดหยุ่น และแยกวิชาจากชื่อวิชา
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
// =====================================================================
import * as xlsx from "xlsx";
import { readWorkbook, type StudentProgramPath } from "./coopPostings";
import { findMajor } from "./majors";

export type RegCourse = "PREP" | "INTERNSHIP" | "COOP";

export const REG_COURSE_LABEL: Record<RegCourse, string> = {
  PREP: "เตรียมความพร้อม",
  INTERNSHIP: "วิชาฝึกงาน",
  COOP: "วิชาสหกิจศึกษา",
};

/** แยกประเภทวิชาจากชื่อวิชา ("เตรียมสหกิจศึกษา" = วิชาเตรียมความพร้อม จึงเช็ก "เตรียม" ก่อน) · ไม่เกี่ยวข้อง = null */
export function regCourseOf(name: unknown): RegCourse | null {
  const s = String(name ?? "").toLowerCase().replace(/\s+/g, "");
  if (!s) return null;
  if (/เตรียม|pre-?(intern|co-?op)|preparation/.test(s)) return "PREP";
  if (/สหกิจ|co-?op/.test(s)) return "COOP";
  if (/ฝึกงาน|ฝึกประสบการณ์|internship|practicum/.test(s)) return "INTERNSHIP";
  return null;
}

/** "2/2569" · "2/69" · ภาคเรียน + ปีแยกคอลัมน์ · "ฤดูร้อน/2569" = 3/2569 · อ่านไม่ได้ = "" */
export function normalizeRegTerm(term: unknown, year?: unknown): string {
  const text = `${String(term ?? "")}${year !== undefined && year !== "" ? `/${String(year)}` : ""}`.replace(/ฤดูร้อน|summer/gi, "3");
  const m = text.match(/([123])\D+(\d{4}|\d{2})(?!\d)/);
  if (!m) return "";
  return `${m[1]}/${m[2].length === 2 ? `25${m[2]}` : m[2]}`;
}

export interface RegRow {
  rowNumber: number;
  studentCode: string;
  nameTh: string;
  major: string;
  courseCode: string;
  courseName: string;
  grade: string;
  term: string; // "2/2569" หรือ ""
}

type RegField = "studentCode" | "nameTh" | "major" | "courseCode" | "courseName" | "grade" | "term" | "year";

function regFieldOf(header: unknown): RegField | null {
  const h = String(header ?? "").toLowerCase().replace(/\s+/g, "");
  if (!h) return null;
  if (/รหัส.*นิสิต|รหัส.*นักศึกษา|student(code|id)/.test(h)) return "studentCode";
  if (/รหัส.*วิชา|course(code|id)/.test(h)) return "courseCode";
  if (/สาขา|หลักสูตร|major|program/.test(h)) return "major";
  if (/ชื่อ.*วิชา|^(ราย)?วิชา$|course(name)?$/.test(h)) return "courseName";
  if (/ชื่อ|สกุล|name/.test(h)) return "nameTh";
  if (/เฉลี่ย|gpa/.test(h)) return null; // เกรดเฉลี่ยไม่ใช่เกรดของวิชา
  if (/เกรด|ผลการเรียน|grade/.test(h)) return "grade";
  if (/ภาคเรียน|ภาคการศึกษา|เทอม|term|semester/.test(h)) return "term";
  if (/ปีการศึกษา|^ปี$|academicyear|^year$/.test(h)) return "year";
  return null;
}

/** จำนวนแถวบนสุดที่ยอมให้เป็นหัวรายงาน (ชื่อรายงาน / มหาวิทยาลัย) ก่อนถึงหัวตาราง */
const HEADER_SCAN_ROWS = 15;

/** อ่านทุกแผ่นงานที่มีคอลัมน์รหัสนิสิต — ไม่เจอเลย = throw พร้อมชื่อคอลัมน์ที่ขาด */
function readRegRows(buffer: Buffer, need: RegField[], fileLabel: string): RegRow[] {
  const NAMES: Partial<Record<RegField, string>> = { studentCode: "รหัสนิสิต", grade: "เกรด", courseName: "ชื่อวิชา" };
  const wb = readWorkbook(buffer);
  const rows: RegRow[] = [];
  let bestMissing: RegField[] = need;
  let found = false;
  for (const name of wb.SheetNames || []) {
    const grid = xlsx.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: "", raw: false, blankrows: true });
    const headAt = grid.slice(0, HEADER_SCAN_ROWS).findIndex((r) => r.some((c) => regFieldOf(c) === "studentCode"));
    if (headAt < 0) continue;
    const col = new Map<RegField, number>();
    grid[headAt].forEach((c, i) => {
      const f = regFieldOf(c);
      if (f && !col.has(f)) col.set(f, i);
    });
    const missing = need.filter((f) => !col.has(f));
    if (missing.length) {
      bestMissing = missing;
      continue;
    }
    found = true;
    const cell = (r: unknown[], f: RegField) => (col.has(f) ? String(r[col.get(f)!] ?? "").trim() : "");
    for (let i = headAt + 1; i < grid.length; i++) {
      const r = grid[i];
      const studentCode = cell(r, "studentCode").replace(/\D/g, "");
      if (!/^\d{8}$/.test(studentCode)) continue; // แถวว่าง / แถวรวมท้ายตาราง / รหัสผิดรูปแบบ
      rows.push({
        rowNumber: i + 1,
        studentCode,
        nameTh: cell(r, "nameTh"),
        major: cell(r, "major"),
        courseCode: cell(r, "courseCode"),
        courseName: cell(r, "courseName"),
        grade: cell(r, "grade").toUpperCase(),
        term: normalizeRegTerm(cell(r, "term"), cell(r, "year")),
      });
    }
  }
  if (!found) {
    throw new Error(`${fileLabel}: ไม่พบคอลัมน์ ${bestMissing.map((f) => NAMES[f] || f).join(", ")} (ดาวน์โหลดไฟล์ตัวอย่างเพื่อดูหัวคอลัมน์)`);
  }
  if (!rows.length) throw new Error(`${fileLabel}: ไม่พบรหัสนิสิต 8 หลักในไฟล์`);
  return rows;
}

/** ไฟล์เกรดวิชาเตรียมความพร้อม — ถ้าไฟล์มีหลายวิชา ใช้เฉพาะแถวที่ชื่อวิชาเป็นวิชาเตรียมฯ */
export function parseRegGrades(buffer: Buffer): RegRow[] {
  const rows = readRegRows(buffer, ["studentCode", "grade"], "ไฟล์เกรดวิชาเตรียมความพร้อม");
  const prep = rows.filter((r) => regCourseOf(r.courseName) === "PREP");
  return prep.length ? prep : rows;
}

/** ไฟล์รายชื่อผู้ลงทะเบียน — เก็บเฉพาะวิชาฝึกงาน / สหกิจ */
export function parseRegRegistrations(buffer: Buffer): RegRow[] {
  const label = "ไฟล์รายชื่อผู้ลงทะเบียน";
  const rows = readRegRows(buffer, ["studentCode", "courseName"], label).filter((r) => {
    const c = regCourseOf(r.courseName);
    return c === "INTERNSHIP" || c === "COOP";
  });
  if (!rows.length) throw new Error(`${label}: ไม่พบวิชาฝึกงานหรือสหกิจศึกษา (ดูจากชื่อวิชา)`);
  return rows;
}

/** ผลวิชาเตรียมความพร้อม: S (หรือ A–D) = ผ่าน · U / F / I / W = ไม่ผ่าน · ว่างหรืออ่านไม่ได้ = null */
export function regGradePassed(grade: string): boolean | null {
  const g = grade.trim().toUpperCase();
  if (/^(S|A|B\+?|C\+?|D\+?)$/.test(g)) return true;
  if (/^(U|F|I|W)$/.test(g)) return false;
  return null;
}

// ---------------------------------------------------------------------
// ผลตรวจ
// ---------------------------------------------------------------------
export type RegFlag =
  | "WRONG_COURSE"
  | "REGISTERED_NOT_INTERNING"
  | "REGISTERED_NO_LETTER"
  | "REGISTERED_NOT_PASSED"
  | "LETTER_NOT_REGISTERED"
  | "NOT_IN_SYSTEM"
  | "PASSED_NOT_REGISTERED"
  | "NO_GRADE";

/** BAD = ข้อมูลขัดกัน ต้องแก้ · CHECK = เจ้าหน้าที่ตรวจเอง · notify = ส่งแจ้งเตือนนิสิต + อาจารย์ที่ปรึกษาได้ */
export const REG_FLAGS: Record<RegFlag, { label: string; level: "BAD" | "CHECK"; notify: boolean; student: string }> = {
  WRONG_COURSE: {
    label: "ลงวิชาไม่ตรงกับประเภทในระบบ", level: "BAD", notify: true,
    student: "วิชาที่ลงทะเบียนใน REG ไม่ตรงกับประเภทการฝึก (ฝึกงาน / สหกิจ) ในระบบ ถ้าไม่แก้อาจไม่จบ",
  },
  REGISTERED_NOT_INTERNING: {
    label: "ลงทะเบียนแล้ว แต่ในระบบไม่ไปฝึกงานรอบนี้", level: "BAD", notify: true,
    student: "ลงทะเบียนวิชาฝึกงาน / สหกิจใน REG แล้ว แต่สถานะในระบบคือไม่ไปฝึกงานรอบนี้",
  },
  REGISTERED_NO_LETTER: {
    label: "ลงทะเบียนแล้ว แต่ยังไม่มีหนังสือส่งตัว", level: "BAD", notify: true,
    student: "ลงทะเบียนวิชาฝึกงาน / สหกิจใน REG แล้ว แต่ในระบบยังไม่ออกหนังสือส่งตัว",
  },
  REGISTERED_NOT_PASSED: {
    label: "ลงทะเบียนแล้ว แต่ยังไม่ผ่านวิชาเตรียมความพร้อม", level: "BAD", notify: true,
    student: "ลงทะเบียนวิชาฝึกงาน / สหกิจใน REG แล้ว แต่ผลวิชาเตรียมความพร้อมยังไม่ผ่าน",
  },
  LETTER_NOT_REGISTERED: {
    label: "มีหนังสือส่งตัวแล้ว แต่ยังไม่ลงทะเบียน", level: "BAD", notify: true,
    student: "คณะออกหนังสือส่งตัวแล้ว แต่ยังไม่พบการลงทะเบียนวิชาใน REG",
  },
  NOT_IN_SYSTEM: { label: "ไม่พบรหัสนี้ในระบบ", level: "CHECK", notify: false, student: "" },
  PASSED_NOT_REGISTERED: {
    label: "ผ่านวิชาเตรียมฯ แล้ว แต่ยังไม่ลงทะเบียน", level: "CHECK", notify: true,
    student: "ผ่านวิชาเตรียมความพร้อมแล้ว แต่ยังไม่พบการลงทะเบียนวิชาฝึกงาน / สหกิจใน REG",
  },
  NO_GRADE: { label: "ไม่พบเกรดในไฟล์ (อาจผ่านเทอมก่อน)", level: "CHECK", notify: false, student: "" },
};

export function isNotifiableRegFlag(v: unknown): v is RegFlag {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(REG_FLAGS, v) && REG_FLAGS[v as RegFlag].notify;
}

/** สถานะในระบบเราของนิสิต 1 คน (ประกอบที่ src/api/regCompareRoutes.ts) */
export interface RegSystemStudent {
  id: number;
  studentCode: string;
  nameTh: string;
  major: string;
  advisorName: string;
  path: StudentProgramPath;
  /** ออกหนังสือส่งตัวแล้ว (รวมส่งตัวแล้ว) */
  hasLetter: boolean;
  /** จบการฝึกรอบนั้นแล้ว — ไม่ต้องลงทะเบียนอีก */
  isDone: boolean;
  /** ดรอป หรือ "ยังไม่ไปฝึกงาน" */
  notGoing: boolean;
  /** รอบออกฝึก เช่น "2/2569" · ว่าง = ไม่ทราบ */
  term: string;
  statusText: string;
}

export type RegLevel = "BAD" | "CHECK" | "OK" | "NONE";

export interface RegResultRow {
  studentId: number | null;
  studentCode: string;
  nameTh: string;
  major: string;
  advisorName: string;
  path: StudentProgramPath;
  grade: string;
  gradeTerm: string;
  passed: boolean | null;
  statusText: string;
  registered: Array<{ course: RegCourse; label: string; term: string }>;
  flags: RegFlag[];
  /** BAD = มีปัญหา · CHECK = ควรตรวจ · OK = ตรงกันครบ · NONE = ยังไม่ครบขั้นตอน เช่น ไม่ผ่านและไม่ได้ลงทะเบียน */
  level: RegLevel;
}

/** หลายแถวต่อคน (เรียนซ้ำ): ผ่านครั้งใดครั้งหนึ่ง = ผ่าน · ไม่งั้นใช้แถวล่าสุดของไฟล์ */
function bestGrade(rows: RegRow[]): RegRow | null {
  return rows.find((r) => regGradePassed(r.grade) === true) || rows[rows.length - 1] || null;
}

const majorCodeOf = (raw: string) => findMajor(raw)?.code || "";

/** ไฟล์ที่ไม่ได้ส่งมา = null → ไม่ตรวจข้อที่ต้องใช้ไฟล์นั้น */
export function compareReg(input: { grades: RegRow[] | null; registrations: RegRow[] | null; students: RegSystemStudent[] }): RegResultRow[] {
  const group = (rows: RegRow[] | null) => {
    const m = new Map<string, RegRow[]>();
    for (const r of rows || []) m.set(r.studentCode, [...(m.get(r.studentCode) || []), r]);
    return m;
  };
  const gradeMap = group(input.grades);
  const regMap = group(input.registrations);
  const system = new Map(input.students.map((s) => [s.studentCode, s]));

  // ไฟล์ลงทะเบียนอาจมาทีละสาขา / ทีละเทอม → "ยังไม่ลงทะเบียน" ตรวจเฉพาะสาขาและเทอมที่ไฟล์ครอบคลุม
  const regMajors = new Set<string>();
  const regTerms = new Set<string>();
  for (const r of input.registrations || []) {
    const code = majorCodeOf(system.get(r.studentCode)?.major || r.major);
    if (code) regMajors.add(code);
    if (r.term) regTerms.add(r.term);
  }
  const coveredByReg = (major: string, term: string) =>
    Boolean(input.registrations) && regMajors.has(majorCodeOf(major)) && (!term || !regTerms.size || regTerms.has(term));

  const codes = new Set([...gradeMap.keys(), ...regMap.keys()]);
  for (const s of input.students) {
    if (s.hasLetter && !s.isDone && !s.notGoing && coveredByReg(s.major, s.term)) codes.add(s.studentCode);
  }

  const rows = [...codes].map((code): RegResultRow => {
    const s = system.get(code) || null;
    const g = bestGrade(gradeMap.get(code) || []);
    const regs = regMap.get(code) || [];
    const any = regs[0] || g;
    const major = s?.major || findMajor(any?.major)?.name || any?.major || "";
    const passed = g ? regGradePassed(g.grade) : null;
    const courses = [...new Set(regs.map((r) => regCourseOf(r.courseName)!))];
    const registered = courses.map((c) => ({ course: c, label: REG_COURSE_LABEL[c], term: regs.find((r) => regCourseOf(r.courseName) === c)?.term || "" }));

    const flags: RegFlag[] = [];
    if (!s) flags.push("NOT_IN_SYSTEM");
    if (courses.length) {
      if (s) {
        const right: RegCourse | null = s.path === "COOP" ? "COOP" : s.path === "INTERNSHIP" ? "INTERNSHIP" : null;
        if (courses.length > 1 || (right && !courses.includes(right))) flags.push("WRONG_COURSE");
        if (s.notGoing) flags.push("REGISTERED_NOT_INTERNING");
        else if (!s.hasLetter) flags.push("REGISTERED_NO_LETTER");
      }
      if (input.grades) {
        if (passed === false) flags.push("REGISTERED_NOT_PASSED");
        else if (passed === null) flags.push("NO_GRADE");
      }
    } else if (s && !s.notGoing && !s.isDone && coveredByReg(major, s.term)) {
      if (s.hasLetter) flags.push("LETTER_NOT_REGISTERED");
      else if (passed) flags.push("PASSED_NOT_REGISTERED");
    }

    const level: RegLevel = flags.some((f) => REG_FLAGS[f].level === "BAD")
      ? "BAD"
      : flags.length
        ? "CHECK"
        : s?.hasLetter && courses.length && (passed || !input.grades)
          ? "OK"
          : "NONE";
    return {
      studentId: s?.id ?? null,
      studentCode: code,
      nameTh: s?.nameTh || any?.nameTh || "",
      major,
      advisorName: s?.advisorName || "",
      path: s?.path || "NONE",
      grade: g?.grade || "",
      gradeTerm: g?.term || "",
      passed,
      statusText: s?.statusText || "ไม่พบในระบบ",
      registered,
      flags,
      level,
    };
  });
  const rank: Record<RegLevel, number> = { BAD: 0, CHECK: 1, OK: 2, NONE: 3 };
  return rows.sort((a, b) => rank[a.level] - rank[b.level] || a.studentCode.localeCompare(b.studentCode));
}

export const REG_LEVEL_LABEL: Record<RegLevel, string> = { BAD: "มีปัญหา", CHECK: "ควรตรวจ", OK: "ตรงกัน", NONE: "ยังไม่ครบขั้นตอน" };

// ---------------------------------------------------------------------
// ไฟล์ Excel: ตัวอย่างหัวคอลัมน์ (แบบจำลอง) + ส่งออกผลตรวจ
// ---------------------------------------------------------------------
export type RegFileKind = "grades" | "registrations";

export function isRegFileKind(v: unknown): v is RegFileKind {
  return v === "grades" || v === "registrations";
}

const REG_FILE_HEADERS: Record<RegFileKind, string[]> = {
  grades: ["รหัสนิสิต", "ชื่อ-สกุล", "สาขาวิชา", "รหัสวิชา", "ชื่อวิชา", "เกรด", "ภาคเรียน", "ปีการศึกษา"],
  registrations: ["รหัสนิสิต", "ชื่อ-สกุล", "สาขาวิชา", "รหัสวิชา", "ชื่อวิชา", "ภาคเรียน", "ปีการศึกษา"],
};

const SAMPLE_ROWS: Record<RegFileKind, string[][]> = {
  grades: [
    ["99000001", "นิสิต ตัวอย่างหนึ่ง", "วิศวกรรมซอฟต์แวร์", "000001", "เตรียมความพร้อมฝึกงาน", "S", "1", "2569"],
    ["99000002", "นิสิต ตัวอย่างสอง", "วิศวกรรมซอฟต์แวร์", "000001", "เตรียมความพร้อมฝึกงาน", "U", "1", "2569"],
  ],
  registrations: [
    ["99000001", "นิสิต ตัวอย่างหนึ่ง", "วิศวกรรมซอฟต์แวร์", "000002", "ฝึกงาน", "2", "2569"],
    ["99000002", "นิสิต ตัวอย่างสอง", "วิศวกรรมซอฟต์แวร์", "000003", "สหกิจศึกษา", "2", "2569"],
  ],
};

function toXlsx(sheetName: string, rows: Array<Array<string | number>>, widths: number[]): Buffer {
  const sheet = xlsx.utils.aoa_to_sheet(rows);
  sheet["!cols"] = widths.map((wch) => ({ wch }));
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, sheet, sheetName);
  return xlsx.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function buildRegSampleFile(kind: RegFileKind, rows: string[][] = SAMPLE_ROWS[kind]): Buffer {
  const headers = REG_FILE_HEADERS[kind];
  return toXlsx(kind === "grades" ? "เกรดเตรียมความพร้อม" : "ลงทะเบียน", [headers, ...rows], headers.map((h) => (/ชื่อ|สาขา/.test(h) ? 28 : 12)));
}

const PATH_LABEL: Record<StudentProgramPath, string> = { INTERNSHIP: "ฝึกงาน", COOP: "สหกิจ", NONE: "ยังไม่เลือก" };

export function buildRegResultFile(rows: RegResultRow[]): Buffer {
  const head = ["รหัสนิสิต", "ชื่อ-สกุล", "สาขาวิชา", "อาจารย์ที่ปรึกษา", "เกรดเตรียมความพร้อม", "ประเภทในระบบ", "สถานะในระบบ", "ลงทะเบียนใน REG", "ผลตรวจ", "รายละเอียด"];
  const body = rows.map((r) => [
    r.studentCode, r.nameTh, r.major, r.advisorName, r.grade || "-", PATH_LABEL[r.path], r.statusText,
    r.registered.map((x) => x.label + (x.term ? ` (${x.term})` : "")).join(", ") || "-",
    REG_LEVEL_LABEL[r.level], r.flags.map((f) => REG_FLAGS[f].label).join(" · "),
  ]);
  return toXlsx("ผลตรวจกับ REG", [head, ...body], [12, 28, 26, 26, 12, 14, 32, 26, 14, 60]);
}
