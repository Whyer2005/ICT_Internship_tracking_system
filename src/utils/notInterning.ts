// สถานะ "ยังไม่ไปฝึกงาน" (BR-58 · CR-033 · มติที่ประชุมอาจารย์ 8 สาขา 2 ธ.ค. 2569)
// นิสิตเตรียมความพร้อมแล้วแต่ไม่ออกฝึกรอบนี้ เช่น ติด F ต้องลงเรียนซ้ำ
// - ต่างจาก "ดรอป" (ถอนรายวิชา — หายจากรายชื่ออาจารย์ที่ปรึกษา) และ "ตกค้าง" (ระบบตั้งตอนปิดรุ่น ไม่มีเหตุผล)
// - ผู้ตั้ง: อาจารย์ประจำวิชา (เฉพาะสาขาตน) · อาจารย์ที่ปรึกษา / เจ้าหน้าที่ / นิสิต ดูอย่างเดียว (ตอบ OI-19 ข้อ 5)
// - ต้องระบุเหตุผล · ตั้งได้ก่อนออกหนังสือส่งตัวเท่านั้น (หลังจากนั้นเป็นเรื่อง "ยุติการฝึก" — OI-11)
// - ระหว่างสถานะนี้ ยื่น Checklist / สมัครสหกิจไม่ได้ แต่ยังสะสมชั่วโมงอบรมและแก้ CV ได้
// - ปิดรุ่น: ระบบตั้งเป็นตกค้าง (RETEST) ตามปกติ แล้วล้างสถานะนี้ (เหตุผลเก็บไว้เป็นประวัติ)
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)

export const NOT_INTERNING_LABEL = "ยังไม่ไปฝึกงาน";

export const NOT_INTERNING_REASONS = [
  { code: "FAILED_COURSE", label: "ติด F / ต้องลงเรียนซ้ำ" },
  { code: "POSTPONED", label: "เลื่อนแผนการฝึก" },
  { code: "PERSONAL", label: "สุขภาพ / เหตุผลส่วนตัว" },
  { code: "OTHER", label: "อื่น ๆ" },
] as const;

export type NotInterningReasonCode = (typeof NOT_INTERNING_REASONS)[number]["code"];

/** ความยาวสูงสุดของรายละเอียดเหตุผลที่พิมพ์เอง */
export const NOT_INTERNING_DETAIL_MAX = 300;

/** ข้อความแจ้งเมื่อนิสิตในสถานะนี้พยายามยื่น Checklist / สมัครสหกิจ */
export const NOT_INTERNING_SUBMIT_BLOCK_MESSAGE =
  'อาจารย์ประจำวิชาตั้งสถานะ "ยังไม่ไปฝึกงาน" ในรอบนี้ — ยื่นสถานประกอบการหรือสมัครสหกิจไม่ได้ (ติดต่ออาจารย์ประจำวิชา)';

export function isNotInterningReasonCode(v: unknown): v is NotInterningReasonCode {
  return NOT_INTERNING_REASONS.some((r) => r.code === v);
}

/**
 * รวมเหตุผลจากตัวเลือก + รายละเอียด เป็นข้อความเดียวที่เก็บใน Student.notInterningReason
 * - "อื่น ๆ" ต้องพิมพ์รายละเอียด และเก็บเฉพาะรายละเอียด
 * - ตัวเลือกอื่น: มีรายละเอียด = "ตัวเลือก — รายละเอียด" / ไม่มี = ชื่อตัวเลือก
 */
export function buildNotInterningReason(code: unknown, detail: unknown): { reason: string } | { error: string } {
  if (!isNotInterningReasonCode(code)) return { error: "กรุณาเลือกเหตุผลที่ยังไม่ไปฝึกงาน" };
  const text = String(detail ?? "").replace(/\s+/g, " ").trim();
  if (text.length > NOT_INTERNING_DETAIL_MAX) {
    return { error: `รายละเอียดเหตุผลยาวได้ไม่เกิน ${NOT_INTERNING_DETAIL_MAX} ตัวอักษร` };
  }
  if (code === "OTHER") {
    return text ? { reason: text } : { error: 'เลือก "อื่น ๆ" ต้องระบุรายละเอียดเหตุผล' };
  }
  const label = NOT_INTERNING_REASONS.find((r) => r.code === code)!.label;
  return { reason: text ? `${label} — ${text}` : label };
}

/** ขั้นเอกสารที่ถือว่าออกหนังสือส่งตัวแล้ว (DispatchStage.key ใน src/utils/dispatchStage.ts) */
const DISPATCHED_STAGE_KEYS = ["dispatch_letter_issued", "dispatched"];

/** เหตุที่ตั้ง/ยกเลิกให้นิสิตคนหนึ่งไม่ได้ — ใช้ทั้งรายคนและแบบเลือกหลายคน (สรุป "ข้าม N คน") */
export type NotInterningSkipCode = "DROPPED" | "DISPATCHED" | "OUT_OF_SCOPE" | "NOT_SET";

/** ข้อความสั้นในสรุปการตั้งแบบหลายคน เช่น "ข้าม 2 คน (ออกหนังสือส่งตัวแล้ว 1 · ดรอปอยู่ 1)" */
export const NOT_INTERNING_SKIP_LABEL: Record<NotInterningSkipCode, string> = {
  DROPPED: "ดรอปอยู่",
  DISPATCHED: "ออกหนังสือส่งตัวแล้ว",
  OUT_OF_SCOPE: "อยู่นอกสาขาของคุณ",
  NOT_SET: "ไม่ได้อยู่ในสถานะนี้",
};

/** เหตุที่ตั้งเป็น "ยังไม่ไปฝึกงาน" ไม่ได้ (ไม่รวมขอบเขตสาขา) — null = ตั้งได้ */
export function notInterningBlockedCode(input: {
  isDropped?: boolean | null;
  dispatchStageKey?: string | null;
}): "DROPPED" | "DISPATCHED" | null {
  if (input.isDropped) return "DROPPED";
  if (input.dispatchStageKey && DISPATCHED_STAGE_KEYS.includes(input.dispatchStageKey)) return "DISPATCHED";
  return null;
}

/**
 * เหตุผลที่ตั้งเป็น "ยังไม่ไปฝึกงาน" ไม่ได้ (ข้อความเต็ม สำหรับหน้ารายละเอียดนิสิต) — null = ตั้งได้
 * (ยกเลิกสถานะได้เสมอ จึงใช้ตรวจเฉพาะตอนตั้ง)
 */
export function notInterningBlockedReason(input: {
  isDropped?: boolean | null;
  dispatchStageKey?: string | null;
}): string | null {
  const code = notInterningBlockedCode(input);
  if (code === "DROPPED") return "นิสิตคนนี้อยู่ในสถานะดรอป — กู้คืนสถานะก่อนจึงจะตั้งได้";
  if (code === "DISPATCHED") return "ออกหนังสือส่งตัวแล้ว — ตั้งเป็นยังไม่ไปฝึกงานไม่ได้ (กรณียุติการฝึกยังรอเคาะ OI-11)";
  return null;
}

/** ข้อความสรุปผลการตั้งแบบหลายคน */
export function notInterningBatchMessage(
  enable: boolean,
  updatedCount: number,
  skipped: Partial<Record<NotInterningSkipCode, number>>
): string {
  const head = enable
    ? `ตั้งเป็น "${NOT_INTERNING_LABEL}" ${updatedCount} คน`
    : `ยกเลิกสถานะ "${NOT_INTERNING_LABEL}" ${updatedCount} คน`;
  const parts = (Object.keys(NOT_INTERNING_SKIP_LABEL) as NotInterningSkipCode[])
    .filter((k) => (skipped[k] || 0) > 0)
    .map((k) => `${NOT_INTERNING_SKIP_LABEL[k]} ${skipped[k]}`);
  const skippedTotal = parts.length ? Object.values(skipped).reduce((a, b) => a + (b || 0), 0) : 0;
  return skippedTotal ? `${head} · ข้าม ${skippedTotal} คน (${parts.join(" · ")})` : head;
}

/** สถานะในระบบสำหรับไฟล์ Export: ดรอป > ยังไม่ไปฝึกงาน > ปกติ */
export function systemStatusText(s: {
  isDropped?: boolean | null;
  dropReason?: string | null;
  notInterning?: boolean | null;
  notInterningReason?: string | null;
}): string {
  if (s.isDropped) return `ดรอป${s.dropReason ? ` (${s.dropReason})` : ""}`;
  if (s.notInterning) return `${NOT_INTERNING_LABEL}${s.notInterningReason ? ` (${s.notInterningReason})` : ""}`;
  return "ปกติ";
}
