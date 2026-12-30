// =====================================================================
// บริษัทที่ควรพิจารณาก่อนส่งนิสิต (SCRUM-142 · CR-083 · BR-65 · ประชุม 24 ธ.ค. 2569)
// - เจ้าหน้าที่ใส่ชื่อและเหตุผล · อาจารย์กดเปิดดูเอง · ระบบไม่เตือนอาจารย์และไม่บล็อก · นิสิตไม่เห็น
// - ใช้คำว่า "ควรพิจารณา" ทุกหน้าจอ (ผู้ใช้เลือกคำที่เบาที่สุด 25 ธ.ค. 2569)
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
// =====================================================================
import { companyKey } from "./companyReview";
import { normalizeProvince } from "./thaiProvinces";

export const ADVISORY_NAME_MAX = 200;
export const ADVISORY_REASON_MAX = 300;

/**
 * ชื่อสำหรับเทียบ: ตัดคำนำ/ท้ายของนิติบุคคล เครื่องหมาย และช่องว่าง
 * "บริษัท ตัวอย่าง จำกัด (มหาชน)" = "บมจ.ตัวอย่าง" = "ตัวอย่าง" · ชื่อที่ยาวกว่ากัน = คนละบริษัท
 */
export function advisoryKey(name: unknown): string {
  const key = String(name ?? "")
    .toLowerCase()
    .replace(/\b(company|co|limited|ltd|public|plc|incorporated|inc|corporation|corp)\b\.?/g, " ")
    .replace(/ห้างหุ้นส่วนจำกัด|บริษัท|บจก|บมจ|หจก|มหาชน|จำกัด/g, " ")
    .replace(/[^a-z0-9ก-๙]/g, "");
  return key || companyKey(String(name ?? ""));
}

export function validateAdvisoryInput(body: any): { data: { name: string; nameKey: string; province: string; reason: string } } | { error: string } {
  const clean = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
  const name = clean(body?.name);
  const reason = clean(body?.reason);
  if (!name) return { error: "กรุณาระบุชื่อบริษัท" };
  if (name.length > ADVISORY_NAME_MAX) return { error: `ชื่อบริษัทยาวได้ไม่เกิน ${ADVISORY_NAME_MAX} ตัวอักษร` };
  const province = normalizeProvince(body?.province); // ว่าง = ทุกสาขา
  if (province === null) return { error: "ไม่รู้จักจังหวัดนี้ กรุณาเลือกจากรายการ" };
  if (!reason) return { error: "กรุณาระบุเหตุผล" };
  if (reason.length > ADVISORY_REASON_MAX) return { error: `เหตุผลยาวได้ไม่เกิน ${ADVISORY_REASON_MAX} ตัวอักษร` };
  return { data: { name, nameKey: advisoryKey(name), province, reason } };
}

export interface AdvisoryRow {
  nameKey: string;
  province: string;
  reason: string;
}

/**
 * เหตุผลที่ตรงกับบริษัทนี้ (ป้ายในคิวออกหนังสือ) — ไม่ตรง = ""
 * - รายการที่ไม่ระบุจังหวัด = ทุกสาขา · ระบุจังหวัด = เฉพาะสาขานั้น
 * - ยังไม่รู้จังหวัดของบริษัทในคิว → แสดงทุกรายการของชื่อนี้ พร้อมชื่อจังหวัดให้ตรวจเอง
 */
export function advisoryReasonFor(rows: AdvisoryRow[], companyName: unknown, companyProvince: unknown): string {
  const key = advisoryKey(companyName);
  const at = normalizeProvince(String(companyProvince ?? "").replace(/^-$/, "")) || "";
  return rows
    .filter((r) => r.nameKey === key && (!r.province || !at || r.province === at))
    .map((r) => (r.province ? `${r.province}: ${r.reason}` : r.reason))
    .join(" · ");
}
