// =====================================================================
// เลขที่หนังสือราชการ (อว.) อัตโนมัติ (SCRUM-139 · BR-44 · CR-030)
// ⏳ สมมติฐานที่ใช้ไปก่อน รอเจ้าหน้าที่ยืนยัน (OI-09 · 25 ธ.ค. 2569):
//   - "อว 7316/ว <เลขลำดับ>" · หนังสือขอความอนุเคราะห์และหนังสือส่งตัวใช้ชุดเดียวกัน
//   - เริ่มนับใหม่ทุกปีปฏิทิน (ตามวันที่ในหนังสือ) · เลขของฉบับที่ยกเลิกไม่ถูกเสนอซ้ำ
//   - เจ้าหน้าที่แก้เลขได้ทุกฉบับ และตั้งเลขถัดไปได้ในการ์ดตั้งค่าเอกสาร
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล / ไฟล์)
// =====================================================================

export interface LetterNumberConfig {
  /** เลขลำดับถัดไปของปี year */
  next: number;
  /** ปี ค.ศ. ที่ next ใช้อยู่ — ขึ้นปีใหม่ = เริ่ม 1 */
  year: string;
}

interface NumberState {
  academicConfig: { defaultDocPrefix: string; letterNumber?: LetterNumberConfig };
  letterBatches?: Record<string, { docNo?: string; letterDate?: string; issuedAt?: string; companyName?: string; cancelledAt?: string }>;
}

export const LETTER_NO_MAX = 99999;

const arabic = (s: string) => s.replace(/[๐-๙]/g, (c) => String("๐๑๒๓๔๕๖๗๘๙".indexOf(c)));
const compact = (s: unknown) => arabic(String(s ?? "")).replace(/\s+/g, "");
const yearOf = (b: { letterDate?: string; issuedAt?: string }) => String(b.letterDate || b.issuedAt || "").slice(0, 4);

/** เลขลำดับท้ายเลขที่หนังสือ: "อว 7316/ว 815" = 815 · รูปแบบอื่น = null */
export function runningNoOf(docNo: unknown): number | null {
  const m = compact(docNo).match(/\/ว\.?(\d{1,5})$/);
  return m ? Number(m[1]) : null;
}

/** เลขที่ต้องการตั้งเป็น "เลขถัดไป" จากฟอร์ม — ไม่ถูกต้อง = null */
export function parseNextLetterNo(v: unknown): number | null {
  const text = compact(v);
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= LETTER_NO_MAX ? n : null;
}

/** เลขที่จะเสนอให้ฉบับถัดไป (ข้ามเลขที่ใช้ไปแล้วในปีเดียวกัน รวมฉบับที่ยกเลิก) */
export function suggestLetterNo(state: NumberState, letterDate: string): { no: number; docNo: string } {
  const year = letterDate.slice(0, 4);
  const cfg = state.academicConfig.letterNumber;
  const used = new Set(
    Object.values(state.letterBatches || {}).filter((b) => yearOf(b) === year).map((b) => runningNoOf(b.docNo)).filter((n) => n !== null)
  );
  let no = cfg && cfg.year === year ? cfg.next : 1;
  while (used.has(no)) no++;
  return { no, docNo: `${state.academicConfig.defaultDocPrefix}ว ${no}` };
}

/** ฉบับที่ใช้เลขนี้ไปแล้วในปีเดียวกัน (รวมฉบับที่ยกเลิก) */
export function findSameLetterNo(state: NumberState, docNo: string, letterDate: string) {
  const key = compact(docNo);
  return Object.values(state.letterBatches || {}).find((b) => compact(b.docNo) === key && yearOf(b) === letterDate.slice(0, 4)) || null;
}

/** ออกหนังสือแล้ว → จำเลขถัดไป (เจ้าหน้าที่พิมพ์เลขสูงกว่า = รันต่อจากเลขนั้น · พิมพ์เลขต่ำกว่า = ไม่ถอยหลัง) */
export function rememberLetterNo(state: NumberState, docNo: string, letterDate: string): void {
  const n = runningNoOf(docNo);
  const year = letterDate.slice(0, 4);
  const cfg = state.academicConfig.letterNumber;
  if (n === null || (cfg && cfg.year > year)) return; // ลงวันที่ย้อนหลังข้ามปี ไม่กระทบเลขของปีปัจจุบัน
  const current = cfg && cfg.year === year ? cfg.next : 1;
  state.academicConfig.letterNumber = { year, next: Math.max(current, n + 1) };
}
