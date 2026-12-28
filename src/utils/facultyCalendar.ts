// =====================================================================
// ปฏิทินการฝึกงานของคณะ (SCRUM-181 · CR-070 · FR-WIN-08 · ประชุม 15, 22 และ 24 ธ.ค. 2569)
// - ปฏิทินเดียวทั้งคณะ แยกตามเทอมที่ออกฝึก ทุกบทบาทเปิดดูได้ เจ้าหน้าที่แก้คนเดียว
// - 2 แหล่ง: รายการที่เจ้าหน้าที่ใส่เอง / นำเข้า Excel (CalendarItem) + วันจากรอบออกฝึก (InternshipWindow ไม่เก็บซ้ำ)
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
// =====================================================================
import * as xlsx from "xlsx";
import { readWorkbook } from "./coopPostings";
import { isValidTerm, parseYmd, termSortKey, ymd } from "./internshipWindowRules";
import { ICT_MAJORS } from "./majors";

export type CalendarOwner = "STUDENT" | "TEACHER" | "STAFF" | "COMPANY";

export const CALENDAR_OWNER_LABEL: Record<CalendarOwner, string> = {
  STUDENT: "นิสิต",
  TEACHER: "อาจารย์ / หลักสูตร",
  STAFF: "เจ้าหน้าที่คณะ",
  COMPANY: "สถานประกอบการ",
};
export const CALENDAR_OWNERS = Object.keys(CALENDAR_OWNER_LABEL) as CalendarOwner[];

export type CalendarKind =
  | "OTHER" | "TRAINING_CLOSE" | "CHECKLIST_CLOSE" | "REQUEST_LETTER" | "ACCEPTANCE" | "INTERN_START" | "INTERN_END";

/** ขั้นที่มีวันอยู่ในรอบออกฝึก (field = ชื่อคอลัมน์ใน InternshipWindow · from = วันเริ่มของขั้นที่เป็นช่วง) */
export const SYSTEM_KINDS: Record<Exclude<CalendarKind, "OTHER">, { field: string; title: string; owners: CalendarOwner[]; from?: { field: string; title: string } }> = {
  TRAINING_CLOSE: { field: "trainingDeadline", title: "วันสุดท้ายยื่นชั่วโมงอบรม", owners: ["STUDENT"] },
  CHECKLIST_CLOSE: { field: "closeDate", title: "วันสุดท้ายยื่น Checklist สถานประกอบการ", owners: ["STUDENT"], from: { field: "openDate", title: "ช่วงยื่น Checklist สถานประกอบการ" } },
  REQUEST_LETTER: { field: "requestLetterDeadline", title: "วันสุดท้ายขอหนังสือขอความอนุเคราะห์", owners: ["STUDENT"] },
  ACCEPTANCE: { field: "acceptanceDeadline", title: "วันสุดท้ายส่งแบบตอบรับ", owners: ["STUDENT", "TEACHER"] },
  INTERN_START: { field: "internStartDate", title: "วันแรกของการฝึกงาน", owners: ["STUDENT"] },
  INTERN_END: { field: "internEndDate", title: "วันสุดท้ายของการฝึกงาน", owners: ["STUDENT"] },
};
export const CALENDAR_KINDS: CalendarKind[] = ["OTHER", ...(Object.keys(SYSTEM_KINDS) as CalendarKind[])];

export interface DateSpan {
  start: string; // YYYY-MM-DD
  end: string; // ว่าง = วันเดียว
}

export interface CalendarInput extends DateSpan {
  title: string;
  owners: CalendarOwner[];
  target: string;
  note: string;
  kind: CalendarKind;
}

// ---------------------------------------------------------------------
// อ่านวันที่แบบที่คณะพิมพ์ใน Excel
// ---------------------------------------------------------------------
const MONTHS: Array<[RegExp, number]> = [
  [/^(มกราคม|มค)$/, 1], [/^(กุมภาพันธ์|กพ)$/, 2], [/^(มีนาคม|มีค)$/, 3], [/^(เมษายน|เมย)$/, 4],
  [/^(พฤษภาคม|พค)$/, 5], [/^(มิถุนายน|มิย)$/, 6], [/^(กรกฎาคม|กค)$/, 7], [/^(สิงหาคม|สค)$/, 8],
  [/^(กันยายน|กย)$/, 9], [/^(ตุลาคม|ตค)$/, 10], [/^(พฤศจิกายน|พย)$/, 11], [/^(ธันวาคม|ธค)$/, 12],
];
const monthOf = (s: string): number => MONTHS.find(([re]) => re.test(s.replace(/[.\s]/g, "")))?.[1] || 0;
/** 2569 / 69 = พ.ศ. · 2026 = ค.ศ. */
const ceYear = (s: string): number => {
  const n = Number(s.length === 2 ? `25${s}` : s);
  return n >= 2400 ? n - 543 : n;
};

function toYmd(y: number, m: number, d: number): string {
  const text = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const date = parseYmd(text);
  return y >= 2000 && y <= 2100 && date && ymd(date) === text ? text : ""; // กันวันที่ไม่มีจริง เช่น 31 ก.ย.
}

/**
 * "21 สิงหาคม 2569" · "21, 25 กันยายน 2569" (2 วันแยกกัน) · "23 พ.ย. – 4 ธ.ค. 2569" · "18 – 29 ม.ค. 2570"
 * · 14/09/2569 · 2026-09-14 · วันที่แบบ Excel (ตัวเลข) — อ่านไม่ได้ = []
 */
export function parseCalendarDates(raw: unknown): DateSpan[] {
  if (raw instanceof Date) return parseCalendarDates(ymd(raw));
  if (typeof raw === "number") {
    const p = xlsx.SSF.parse_date_code(raw);
    const one = p ? toYmd(p.y >= 2400 ? p.y - 543 : p.y, p.m, p.d) : "";
    return one ? [{ start: one, end: "" }] : [];
  }
  const text = String(raw ?? "")
    .replace(/[๐-๙]/g, (c) => String("๐๑๒๓๔๕๖๗๘๙".indexOf(c)))
    .replace(/พ\.\s*ศ\.|ค\.\s*ศ\.|วันที่/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return [];
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    const one = toYmd(ceYear(iso[1]), Number(iso[2]), Number(iso[3]));
    return one ? [{ start: one, end: "" }] : [];
  }

  // อ่านจากขวาไปซ้าย: เดือน/ปีที่ไม่ได้พิมพ์ ใช้ของวันถัดไปทางขวา
  let month = 0;
  let year = 0;
  const readDay = (part: string): string => {
    const slash = part.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/);
    if (slash) {
      month = Number(slash[2]);
      year = ceYear(slash[3]);
      return toYmd(year, month, Number(slash[1]));
    }
    const m = part.match(/^(\d{1,2})(?:\s*([ก-๙.\s]+?))?(?:\s*(\d{4}|\d{2}))?$/);
    if (!m) return "";
    const own = m[2] ? monthOf(m[2]) : 0;
    if (m[2] && !own) return "";
    if (m[3]) year = ceYear(m[3]);
    else if (own && month && own > month) year -= 1; // "28 ธ.ค. – 3 ม.ค. 2570"
    if (own) month = own;
    return month && year ? toYmd(year, month, Number(m[1])) : "";
  };
  const spans: DateSpan[] = [];
  for (const piece of text.split(/\s*(?:,|และ|&)\s*/).reverse()) {
    const ends = piece.split(/\s*(?:–|—|-|ถึง)\s*/);
    if (ends.length > 2) return [];
    const end = readDay(ends[ends.length - 1]);
    const start = ends.length === 2 ? readDay(ends[0]) : end;
    if (!start || !end || start > end) return [];
    spans.unshift({ start, end: start === end ? "" : end });
  }
  return spans;
}

// ---------------------------------------------------------------------
// เดาจากชื่อรายการ (เจ้าหน้าที่แก้ได้ทีหลัง)
// ---------------------------------------------------------------------
export function guessCalendarOwners(title: string): CalendarOwner[] {
  const t = title.replace(/\s+/g, "");
  const out: CalendarOwner[] = [];
  const activity = !/[ก-๙]/.test(t); // ชื่อภาษาอังกฤษล้วน = กิจกรรมที่นิสิตเข้าร่วม
  if (activity || /นิสิต(สรรหา|ส่ง|ยื่น|สมัคร|ลงทะเบียน|เลือก|อัปโหลด|เข้าร่วม)|(วันแรก|วันสุดท้าย)ของการ(ปฏิบัติ|ฝึก)|^สอบ|ปฐมนิเทศ|อบรม/.test(t)) out.push("STUDENT");
  if (/หลักสูตร(ส่ง|จัด|ตรวจ|แจ้ง|ประชุม)|อาจารย์(ที่ปรึกษา|ประจำวิชา)?(ส่ง|ตรวจ|อนุมัติ)|^นิเทศ|^สอบ/.test(t)) out.push("TEACHER");
  if (/คณะ(จัดทำ|สรุป|ส่ง|ประกาศ|ออก|แจ้ง|ประชุม)/.test(t)) out.push("STAFF");
  if (/(สถานประกอบการ|บริษัท)(แจ้ง|ตอบรับ|ส่ง|คัดเลือก)/.test(t)) out.push("COMPANY");
  return out;
}

export function guessCalendarKind(title: string): CalendarKind {
  const t = title.replace(/\s+/g, "").toLowerCase();
  if (/ปิดรับชั่วโมง|ยื่นชั่วโมงอบรม/.test(t)) return "TRAINING_CLOSE";
  if (/ส่งแบบตอบรับ/.test(t)) return "ACCEPTANCE";
  if (/สรรหาสถานประกอบการ|ยื่นchecklist/.test(t)) return "CHECKLIST_CLOSE";
  if (/ขอหนังสือ/.test(t)) return "REQUEST_LETTER";
  if (/(วันแรกของการ|วันเริ่ม)(ปฏิบัติ|ฝึก)/.test(t)) return "INTERN_START";
  if (/(วันสุดท้ายของการ|วันสิ้นสุดการ)(ปฏิบัติ|ฝึก)/.test(t)) return "INTERN_END";
  return "OTHER";
}

// ---------------------------------------------------------------------
// นำเข้า Excel
// ---------------------------------------------------------------------
const TITLE_MAX = 300;
const TEXT_MAX = 300;
export const CALENDAR_IMPORT_MAX = 300;
const clean = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

export interface CalendarImport {
  rows: Array<CalendarInput & { rowNumber: number }>;
  skipped: Array<{ rowNumber: number; text: string; reason: string }>;
}

/** คอลัมน์: วันที่ | กิจกรรม | กลุ่มเป้าหมาย | หมายเหตุ — มีหัวตารางหรือไม่มีก็ได้ (ไม่มี = เรียงตามลำดับนี้จากคอลัมน์วันที่) */
export function parseCalendarSheet(buffer: Buffer): CalendarImport {
  const wb = readWorkbook(buffer);
  const sheet = wb.Sheets[wb.SheetNames?.[0] || ""];
  if (!sheet) throw new Error("ไม่พบแผ่นงาน (Sheet) ในไฟล์");
  const grid = xlsx.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true, blankrows: true });
  // หัวตาราง = มีช่องที่เขียนว่า "วันที่" / "วัน เดือน ปี" ล้วน ๆ (ชื่อกิจกรรมที่ขึ้นต้นว่า "วันสุดท้าย..." ไม่นับ)
  const DATE_HEAD = /^(วัน|วันที่|วันเดือนปี|วัน\/เดือน\/ปี|วันเวลา|ช่วงเวลา|กำหนดวัน)$/;
  const TITLE_HEAD = /กิจกรรม|รายการ|กำหนดการ|รายละเอียด/;
  const isDateHead = (c: unknown) => DATE_HEAD.test(clean(c).replace(/\s/g, ""));
  const headAt = grid.slice(0, 15).findIndex((r) => r.some(isDateHead) && r.some((c) => TITLE_HEAD.test(clean(c))));
  let col = { date: -1, title: -1, target: -1, note: -1 };
  if (headAt >= 0) {
    const at = (re: RegExp) => grid[headAt].findIndex((c) => re.test(clean(c)));
    col = { date: grid[headAt].findIndex(isDateHead), title: at(TITLE_HEAD), target: at(/กลุ่ม|ผู้เข้าร่วม|เป้าหมาย|สำหรับ/), note: at(/หมายเหตุ/) };
  } else {
    // ไม่มีหัวตาราง: คอลัมน์แรกที่อ่านเป็นวันที่ได้
    for (const r of grid) {
      const c = r.findIndex((v) => parseCalendarDates(v).length > 0);
      if (c >= 0) {
        col = { date: c, title: c + 1, target: c + 2, note: c + 3 };
        break;
      }
    }
  }
  if (col.date < 0 || col.title < 0) throw new Error("ไม่พบคอลัมน์วันที่และกิจกรรมในไฟล์ (ดาวน์โหลดไฟล์ตัวอย่างเพื่อดูรูปแบบ)");

  // ช่องวันที่ที่ผสานหลายแถว: แถวถัดไปใช้วันเดียวกัน
  const mergedFrom = new Map<number, number>();
  for (const m of sheet["!merges"] || []) {
    if (m.s.c <= col.date && m.e.c >= col.date) for (let r = m.s.r + 1; r <= m.e.r; r++) mergedFrom.set(r, m.s.r);
  }

  const out: CalendarImport = { rows: [], skipped: [] };
  const seen = new Set<string>();
  for (let i = headAt + 1; i < grid.length; i++) {
    const r = grid[i];
    const title = clean(r[col.title]).slice(0, TITLE_MAX);
    const rawDate = clean(r[col.date]) || !mergedFrom.has(i) ? r[col.date] : grid[mergedFrom.get(i)!][col.date];
    if (!title && !clean(rawDate)) continue;
    if (!clean(rawDate)) continue; // ข้อความประกอบที่ไม่มีวันที่
    const spans = parseCalendarDates(rawDate);
    if (!spans.length || !title) {
      out.skipped.push({ rowNumber: i + 1, text: `${clean(rawDate)} ${title}`.trim().slice(0, 120), reason: title ? "อ่านวันที่ไม่ได้" : "ไม่มีชื่อกิจกรรม" });
      continue;
    }
    for (const s of spans) {
      const key = `${s.start}|${s.end}|${title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.rows.push({
        rowNumber: i + 1, ...s, title,
        owners: guessCalendarOwners(title),
        kind: guessCalendarKind(title),
        target: col.target >= 0 ? clean(r[col.target]).slice(0, TEXT_MAX) : "",
        note: col.note >= 0 ? clean(r[col.note]).slice(0, TEXT_MAX) : "",
      });
    }
  }
  if (!out.rows.length) throw new Error("ไม่พบรายการที่มีวันที่ในไฟล์");
  if (out.rows.length > CALENDAR_IMPORT_MAX) throw new Error(`นำเข้าได้ครั้งละไม่เกิน ${CALENDAR_IMPORT_MAX} รายการ`);
  return out;
}

export function buildCalendarSampleFile(rows: string[][] = [
  ["1 กรกฎาคม 2569", "ปฐมนิเทศนิสิตก่อนฝึกงาน", "นิสิตทุกหลักสูตร", "online"],
  ["14 กันยายน 2569", "วันสุดท้ายนิสิตสรรหาสถานประกอบการ", "", ""],
  ["18 – 29 ม.ค. 2570", "นิเทศรอบที่ 2", "", "ติดตามผล"],
]): Buffer {
  const sheet = xlsx.utils.aoa_to_sheet([["วันที่", "กิจกรรม", "กลุ่มเป้าหมาย", "หมายเหตุ"], ...rows]);
  sheet["!cols"] = [{ wch: 24 }, { wch: 70 }, { wch: 24 }, { wch: 34 }];
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, sheet, "ปฏิทิน");
  return xlsx.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** วันที่จากฟอร์ม (YYYY-MM-DD) — ไม่มีจริง เช่น 31 ก.พ. = "" */
const realYmd = (v: unknown): string => {
  const text = clean(v);
  return ymd(parseYmd(text)) === text ? text : "";
};

/** ตรวจข้อมูลจากฟอร์มเพิ่ม/แก้รายการ */
export function validateCalendarInput(body: any): { data: CalendarInput & { term: string } } | { error: string } {
  const term = clean(body?.term);
  if (!isValidTerm(term)) return { error: "กรุณาเลือกเทอมที่ออกฝึก" };
  const start = realYmd(body?.start);
  if (!start) return { error: "กรุณาระบุวันที่" };
  const rawEnd = clean(body?.end);
  const end = rawEnd ? realYmd(rawEnd) : "";
  if (rawEnd && !end) return { error: "วันสิ้นสุดไม่ถูกต้อง" };
  if (end && end < start) return { error: "วันสิ้นสุดต้องไม่อยู่ก่อนวันเริ่ม" };
  const title = clean(body?.title);
  if (!title) return { error: "กรุณาระบุกิจกรรม" };
  if (title.length > TITLE_MAX) return { error: `ชื่อกิจกรรมยาวได้ไม่เกิน ${TITLE_MAX} ตัวอักษร` };
  const target = clean(body?.target);
  const note = clean(body?.note);
  if (target.length > TEXT_MAX || note.length > TEXT_MAX) return { error: `กลุ่มเป้าหมายและหมายเหตุยาวได้ไม่เกิน ${TEXT_MAX} ตัวอักษร` };
  const owners = CALENDAR_OWNERS.filter((o) => Array.isArray(body?.owners) && body.owners.includes(o));
  const kind = CALENDAR_KINDS.includes(body?.kind) ? (body.kind as CalendarKind) : guessCalendarKind(title);
  return { data: { term, start, end: end === start ? "" : end, title, owners, target, note, kind } };
}

// ---------------------------------------------------------------------
// วันจากรอบออกฝึก + รวมปฏิทิน
// ---------------------------------------------------------------------
export interface CalendarWindow {
  id: number;
  term: string;
  majorCode: string;
  isUnlocked?: boolean | null;
  openDate?: Date | null;
  closeDate?: Date | null;
  trainingDeadline?: Date | null;
  requestLetterDeadline?: Date | null;
  acceptanceDeadline?: Date | null;
  internStartDate?: Date | null;
  internEndDate?: Date | null;
  cohort: { code: string; status?: string };
}

/** รอบที่ตั้งวันจริงแล้ว: ไม่เอารุ่นที่ปิดแล้ว และรอบที่ยังล็อกอยู่ซึ่งวันเปิด = วันปิด (ค่าตั้งต้นตอนสร้างรอบ) */
export function isCalendarWindow(w: CalendarWindow): boolean {
  if (w.cohort.status === "ARCHIVED") return false;
  return Boolean(w.isUnlocked) || ymd(w.openDate) !== ymd(w.closeDate);
}

export interface CalendarViewItem extends CalendarInput {
  id: number | null; // null = มาจากรอบออกฝึก แก้ที่หน้า "รอบฝึกงาน & ปลดล็อก"
  /** วันจากรอบออกฝึก: สาขาที่ใช้วันนี้ เช่น "ทุกสาขา" · "SE, CS" */
  scope: string;
  /** วันจากรอบของนิสิตที่เปิดดูเอง */
  personal?: boolean;
  /** วันจากรอบส่งหนังสือ (SCRUM-140) — แก้ที่หน้าเอกสารราชการ */
  letterRound?: boolean;
}

function scopeText(list: CalendarWindow[], multiCohort: boolean): string {
  const byCohort = new Map<string, Set<string>>();
  for (const w of list) byCohort.set(w.cohort.code, (byCohort.get(w.cohort.code) || new Set()).add(w.majorCode));
  return [...byCohort]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, set]) => {
      const majors = set.size === ICT_MAJORS.length ? "ทุกสาขา" : ICT_MAJORS.filter((m) => set.has(m.code)).map((m) => m.code).join(", ");
      return multiCohort ? `${majors} รุ่น ${code}` : majors;
    })
    .join(" · ");
}

/** รายการจากรอบออกฝึก — สาขาที่วันเดียวกันรวมเป็นแถวเดียว · personal = ของนิสิตคนเดียว ไม่ต้องบอกสาขา */
export function systemCalendarItems(windows: CalendarWindow[], personal = false): CalendarViewItem[] {
  const multiCohort = new Set(windows.map((w) => w.cohort.code)).size > 1;
  const out: CalendarViewItem[] = [];
  for (const [kind, k] of Object.entries(SYSTEM_KINDS) as Array<[Exclude<CalendarKind, "OTHER">, (typeof SYSTEM_KINDS)["ACCEPTANCE"]]>) {
    const groups = new Map<string, CalendarWindow[]>();
    for (const w of windows) {
      const last = ymd((w as any)[k.field]);
      if (!last) continue;
      const first = k.from ? ymd((w as any)[k.from.field]) : "";
      const key = first && first < last ? `${first}|${last}` : `${last}|`;
      groups.set(key, [...(groups.get(key) || []), w]);
    }
    for (const [key, list] of groups) {
      const [start, end] = key.split("|");
      out.push({ id: null, start, end, title: end ? k.from!.title : k.title, owners: k.owners, kind, target: "", note: "", scope: personal ? "รอบฝึกของคุณ" : scopeText(list, multiCohort), ...(personal ? { personal } : {}) });
    }
  }
  return out;
}

const lastDay = (x: DateSpan) => x.end || x.start;

/** รวม 2 แหล่ง: วันจากรอบที่ตรงกับรายการของเจ้าหน้าที่ (ขั้นเดียวกัน วันเดียวกัน) แสดงแถวเดียว · ช่วงวันจากรอบคงไว้ถ้าเจ้าหน้าที่ใส่แค่วันสุดท้าย */
export function mergeCalendar(items: CalendarViewItem[], system: CalendarViewItem[]): CalendarViewItem[] {
  const rest = system.filter((s) => !items.some((x) => x.kind === s.kind && lastDay(x) === lastDay(s) && (!s.end || x.start === s.start)));
  return [...items, ...rest].sort((a, b) => a.start.localeCompare(b.start) || lastDay(a).localeCompare(lastDay(b)) || (a.id ?? 1e9) - (b.id ?? 1e9));
}

/** ใส่รอบส่งหนังสือลงปฏิทินที่รวมแล้ว (SCRUM-140) — ข้ามถ้าเจ้าหน้าที่พิมพ์รายการหนังสือช่วงวันเดียวกันไว้แล้ว */
export function withLetterRounds(list: CalendarViewItem[], rounds: Array<DateSpan & { title: string }>): CalendarViewItem[] {
  const add = rounds
    .filter((r) => !list.some((x) => x.id !== null && x.start === r.start && x.end === r.end && /หนังสือ/.test(x.title)))
    .map((r): CalendarViewItem => ({ id: null, ...r, owners: ["STAFF"], target: "", note: "", kind: "OTHER", scope: "", letterRound: true }));
  return [...list, ...add].sort((a, b) => a.start.localeCompare(b.start) || lastDay(a).localeCompare(lastDay(b)));
}

/** วันในปฏิทินกับวันในรอบออกฝึกไม่ตรงกัน (เตือนเฉพาะเจ้าหน้าที่ — วันในรอบเป็นตัวล็อกจริง) */
export function calendarMismatches(items: CalendarViewItem[], system: CalendarViewItem[]) {
  return (Object.keys(SYSTEM_KINDS) as Array<Exclude<CalendarKind, "OTHER">>).flatMap((kind) => {
    const days = items.filter((x) => x.kind === kind).map(lastDay);
    if (!days.length) return [];
    return system
      .filter((s) => s.kind === kind && !days.includes(lastDay(s)))
      .map((s) => ({ kind, title: SYSTEM_KINDS[kind].title, calendar: [...new Set(days)].sort(), system: lastDay(s), scope: s.scope }));
  });
}

/** ขั้นที่ยังไม่มีวันเลย ทั้งในรอบออกฝึกและในรายการของเจ้าหน้าที่ (บอกเจ้าหน้าที่ให้ตั้งวัน) */
export function calendarMissingSteps(items: CalendarViewItem[], system: CalendarViewItem[]): string[] {
  const have = new Set([...items, ...system].map((x) => x.kind));
  return Object.entries(SYSTEM_KINDS).filter(([kind]) => !have.has(kind as CalendarKind)).map(([, k]) => k.title);
}

/** เทอมที่เปิดหน้าแล้วเห็นก่อน: เทอมของนิสิต → เทอมที่ยังไม่จบและมีรายการของคณะ → เทอมที่ยังไม่จบ → เทอมล่าสุด */
export function defaultCalendarTerm(
  terms: Array<{ term: string; lastDay: string; hasItems: boolean }>,
  own: string,
  today: string
): string {
  if (own) return own;
  const sorted = [...terms].sort((a, b) => termSortKey(a.term) - termSortKey(b.term));
  const live = sorted.filter((t) => t.lastDay >= today);
  return (live.find((t) => t.hasItems) || live[0] || sorted[sorted.length - 1])?.term || "";
}
