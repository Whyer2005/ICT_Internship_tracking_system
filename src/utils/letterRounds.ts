// =====================================================================
// รอบส่งหนังสือต่อเทอม (SCRUM-140 · CR-078 · BR-46, BR-48) — ตรรกะล้วน ไม่แตะฐานข้อมูล
// หนังสือขอความอนุเคราะห์ 2 รอบ · หนังสือส่งตัว 1 รอบ กำหนดเป็นช่วงวันต่อเทอมที่ออกฝึก ใช้ร่วมกันทุกสาขา
// - เป็น "กำหนดการ" ของเจ้าหน้าที่ ไม่ออกหนังสือเอง และไม่ล็อกปุ่ม
// - วันที่กดออกบอกว่าเป็นรอบไหน: รอบเดียวกัน = เพิ่มชื่อลงฉบับเดิมได้ · คนละรอบ = ฉบับใหม่ เลขใหม่ ไม่มีชื่อคนเดิม
// - กดนอกช่วง = ยังออกได้ แต่เจ้าหน้าที่ต้องเลือกเองว่านับเป็นรอบไหน
// - เทอมที่ยังไม่ตั้งรอบ = ใช้กฎเดิม (เพิ่มชื่อลงฉบับล่าสุดของบริษัท)
// =====================================================================
import { isValidTerm, parseYmd, ymd } from "./internshipWindowRules";
import { thaiShortDate } from "./trainingDeadline";

export const REQUEST_ROUNDS = [1, 2] as const;
/** หนังสือส่งตัวควรออกก่อนวันเริ่มฝึกกี่วัน (24 ธ.ค. 2569) */
export const DISPATCH_LEAD_DAYS = 14;
/** ความยาวของช่วงออกหนังสือส่งตัวที่เติมให้ในฟอร์ม (วัน) */
export const DISPATCH_SPAN_DAYS = 7;

export interface RoundSpan {
  start: string; // YYYY-MM-DD
  end: string;
}
export interface TermRounds {
  term: string;
  request: [RoundSpan | null, RoundSpan | null]; // รอบ 1 · รอบ 2
  dispatch: RoundSpan | null;
}
export interface LetterRoundRow {
  term: string;
  type: string; // REQUEST | DISPATCH
  roundNo: number;
  startDate: Date | string;
  endDate: Date | string;
}

const day = (v: Date | string) => (typeof v === "string" ? v.slice(0, 10) : ymd(v));
const inside = (r: RoundSpan, date: string) => date >= r.start && date <= r.end;

export function emptyTermRounds(term: string): TermRounds {
  return { term, request: [null, null], dispatch: null };
}

/** แถวจากฐานข้อมูล → รอบแยกตามเทอม */
export function roundsByTerm(rows: LetterRoundRow[]): Map<string, TermRounds> {
  const out = new Map<string, TermRounds>();
  for (const r of rows) {
    const t = out.get(r.term) || emptyTermRounds(r.term);
    const span = { start: day(r.startDate), end: day(r.endDate) };
    if (r.type === "DISPATCH") t.dispatch = span;
    else if (r.roundNo === 1 || r.roundNo === 2) t.request[r.roundNo - 1] = span;
    out.set(r.term, t);
  }
  return out;
}

export interface RoundStatus {
  /** รอบของวันนั้น · นอกช่วง = รอบที่แนะนำ */
  roundNo: number;
  outside: boolean;
}

/** วันนี้อยู่รอบไหนของหนังสือขอความอนุเคราะห์ · เทอมที่ยังไม่ตั้งรอบ = null */
export function requestRoundOf(rounds: TermRounds | null | undefined, date: string): RoundStatus | null {
  const [r1, r2] = rounds?.request || [];
  if (!r1 && !r2) return null;
  if (r1 && inside(r1, date)) return { roundNo: 1, outside: false };
  if (r2 && inside(r2, date)) return { roundNo: 2, outside: false };
  return { roundNo: r1 && date > r1.end ? 2 : 1, outside: true };
}

/** ช่วงของรอบที่กำลังจะถึงหรืออยู่ในช่วง (พ้นรอบ 1 แล้ว = รอบ 2) — ใช้เป็นกำหนดการในหน้าภาพรวม · null = ยังไม่ตั้งรอบ */
export function requestRangeFor(rounds: TermRounds | null | undefined, today: string): RoundSpan | null {
  const [r1, r2] = rounds?.request || [];
  return (r1 && today <= r1.end ? r1 : r2 || r1) || null;
}

/** รอบของฉบับที่ออกไปแล้ว: ค่าที่เก็บไว้ตอนออก · ฉบับก่อนมีระบบรอบ = เทียบจากวันที่ในหนังสือ */
export function batchRoundOf(batch: { sendRound?: number; letterDate?: string }, rounds: TermRounds | null | undefined): number | null {
  if (batch.sendRound) return batch.sendRound;
  return batch.letterDate ? requestRoundOf(rounds, batch.letterDate)?.roundNo ?? null : null;
}

/**
 * รอบที่ใช้กับการกดออกครั้งนี้ (นิสิตที่เลือกอาจอยู่หลายเทอม)
 * - ไม่มีเทอมไหนตั้งรอบ = roundNo null (กฎเดิม)
 * - ทุกเทอมอยู่ในช่วงรอบเดียวกัน = ใช้รอบนั้น · นอกช่วง = ใช้รอบที่เจ้าหน้าที่เลือก ถ้ายังไม่เลือก → needChoice
 */
export function resolveSendRound(
  termRounds: Array<TermRounds | null | undefined>,
  today: string,
  chosen?: unknown
): { roundNo: number | null; needChoice: boolean; suggested: number | null } {
  const list = termRounds.map((t) => requestRoundOf(t, today)).filter((x): x is RoundStatus => Boolean(x));
  if (!list.length) return { roundNo: null, needChoice: false, suggested: null };
  const suggested = list[0].roundNo;
  if (list.every((x) => !x.outside && x.roundNo === suggested)) return { roundNo: suggested, needChoice: false, suggested };
  const picked = REQUEST_ROUNDS.find((n) => n === chosen);
  return { roundNo: picked ?? null, needChoice: !picked, suggested };
}

/** วันเริ่มฝึกที่ใช้แนะนำวันส่งตัว: สาขาเริ่มไม่พร้อมกัน = วันที่ใกล้ที่สุดที่ยังไม่ถึง · เริ่มครบทุกสาขาแล้ว = วันล่าสุด */
export function nextInternStart(starts: string[], today: string): string {
  const list = [...new Set(starts.filter(Boolean))].sort();
  return list.find((d) => d >= today) || list[list.length - 1] || "";
}

/** วันสุดท้ายที่ควรออกหนังสือส่งตัว = ก่อนวันเริ่มฝึก 2 สัปดาห์ */
export function dispatchDueDate(internStart: string): string {
  const d = parseYmd(internStart);
  return d ? ymd(new Date(d.getTime() - DISPATCH_LEAD_DAYS * 864e5)) : "";
}

/** ช่วงออกหนังสือส่งตัวที่เติมให้ในฟอร์ม (SCRUM-191): 1 สัปดาห์ที่จบก่อนเริ่มฝึก 2 สัปดาห์ · null = ไม่รู้วันเริ่มฝึก หรือเลยวันนั้นแล้ว */
export function suggestedDispatch(internStart: string, today: string): RoundSpan | null {
  const end = dispatchDueDate(internStart);
  if (!end || end < today) return null;
  return { start: ymd(new Date(parseYmd(end)!.getTime() - (DISPATCH_SPAN_DAYS - 1) * 864e5)), end };
}

// ---------------------------------------------------------------------
// ฟอร์มของเจ้าหน้าที่
// ---------------------------------------------------------------------
function readSpan(raw: any, label: string): { span: RoundSpan | null } | { error: string } {
  const start = String(raw?.start ?? "").trim();
  const end = String(raw?.end ?? "").trim();
  if (!start && !end) return { span: null };
  if (!start || !end) return { error: `${label}: ใส่ทั้งวันเริ่มและวันสุดท้าย` };
  if (ymd(parseYmd(start)) !== start || ymd(parseYmd(end)) !== end) return { error: `${label}: วันที่ไม่ถูกต้อง` };
  if (end < start) return { error: `${label}: วันสุดท้ายต้องไม่อยู่ก่อนวันเริ่ม` };
  return { span: { start, end } };
}

export function validateTermRounds(body: any): { data: TermRounds } | { error: string } {
  const term = String(body?.term ?? "").trim();
  if (!isValidTerm(term)) return { error: "กรุณาเลือกเทอมที่ออกฝึก" };
  const r1 = readSpan(body?.request?.[0], "ขอความอนุเคราะห์ รอบที่ 1");
  if ("error" in r1) return r1;
  const r2 = readSpan(body?.request?.[1], "ขอความอนุเคราะห์ รอบที่ 2");
  if ("error" in r2) return r2;
  const dispatch = readSpan(body?.dispatch, "หนังสือส่งตัว");
  if ("error" in dispatch) return dispatch;
  if (r2.span && !r1.span) return { error: "ตั้งวันของรอบที่ 1 ก่อนรอบที่ 2" };
  if (r1.span && r2.span && r2.span.start <= r1.span.end) return { error: "รอบที่ 2 ต้องเริ่มหลังรอบที่ 1 จบ" };
  return { data: { term, request: [r1.span, r2.span], dispatch: dispatch.span } };
}

/** แปลงเป็นแถวสำหรับบันทึก (ช่องที่เว้นว่าง = ไม่มีแถว) */
export function toRoundRows(t: TermRounds): Array<{ term: string; type: "REQUEST" | "DISPATCH"; roundNo: number; startDate: Date; endDate: Date }> {
  const row = (type: "REQUEST" | "DISPATCH", roundNo: number, r: RoundSpan | null) =>
    r ? [{ term: t.term, type, roundNo, startDate: parseYmd(r.start)!, endDate: parseYmd(r.end)! }] : [];
  return [...row("REQUEST", 1, t.request[0]), ...row("REQUEST", 2, t.request[1]), ...row("DISPATCH", 1, t.dispatch)];
}

// ---------------------------------------------------------------------
// ข้อความ
// ---------------------------------------------------------------------
/** 5 – 9 ม.ค. 2570 · 28 ธ.ค. 2569 – 8 ม.ค. 2570 */
export function spanText(r: RoundSpan): string {
  const a = thaiShortDate(r.start).split(" ");
  const b = thaiShortDate(r.end);
  const [, m, y] = b.split(" ");
  if (r.start === r.end) return b;
  return `${a[2] !== y ? a.join(" ") : a[1] !== m ? `${a[0]} ${a[1]}` : a[0]} – ${b}`;
}

const OFFICE = "ติดต่อห้องสำนักงานคณะ";

/** ข้อความให้นิสิตที่รอหนังสือ · "" = เทอมนี้ยังไม่ตั้งรอบ */
export function studentRoundText(rounds: TermRounds | null | undefined, type: "REQUEST" | "DISPATCH", today: string): string {
  if (!rounds) return "";
  if (type === "DISPATCH") {
    const d = rounds.dispatch;
    if (!d) return "";
    return today > d.end ? `พ้นช่วงออกหนังสือส่งตัวแล้ว (${spanText(d)}) — ${OFFICE}` : `คณะออกหนังสือส่งตัวช่วง ${spanText(d)}`;
  }
  const [r1, r2] = rounds.request;
  const next = r1 && today <= r1.end ? ({ no: 1, r: r1 } as const) : r2 && today <= r2.end ? ({ no: 2, r: r2 } as const) : null;
  if (next) return `คณะออกหนังสือรอบที่ ${next.no} ช่วง ${spanText(next.r)}${next.no === 1 && r2 ? ` · ถ้าไม่ทัน รอรอบที่ 2 ช่วง ${spanText(r2)}` : ""}`;
  if (r2) return `พ้นรอบออกหนังสือของเทอมนี้แล้ว — ${OFFICE}`;
  return r1 ? "พ้นรอบที่ 1 แล้ว รอเจ้าหน้าที่แจ้งวันของรอบที่ 2" : "";
}

/** รายการในปฏิทินของคณะ */
export function roundCalendarRows(t: TermRounds | null | undefined): Array<RoundSpan & { title: string }> {
  if (!t) return [];
  const one = (r: RoundSpan | null, title: string) => (r ? [{ start: r.start, end: r.end === r.start ? "" : r.end, title }] : []);
  return [
    ...one(t.request[0], "คณะออกหนังสือขอความอนุเคราะห์ รอบที่ 1"),
    ...one(t.request[1], "คณะออกหนังสือขอความอนุเคราะห์ รอบที่ 2"),
    ...one(t.dispatch, "คณะออกหนังสือส่งตัว"),
  ];
}
