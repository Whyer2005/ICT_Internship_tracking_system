// =====================================================================
// บริษัทที่อยู่ในประกาศสหกิจ ยื่นเป็นฝึกงานไม่ได้ (BR-74.1 · CR-081 · FR-CKL-11 · ประชุม 24 ธ.ค. 2569)
// - คณะขอให้บริษัทรับทางเดียว: ชื่อตรงกับประกาศสหกิจ (ชื่อไทยหรืออังกฤษ) = ล็อก ไม่ดูจังหวัด
// - นับทุกประกาศ รวมที่ปิดรับหรือหมดเขตแล้ว · เลิกล็อก = เจ้าหน้าที่ลบประกาศ
// - ระบบแจ้งเตือนเท่านั้น ไม่เปลี่ยนประเภทเป็นสหกิจให้ — นิสิตต้องเลือกเอง
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล) · ทดสอบที่ tests/coopCompanyLock.test.ts
// =====================================================================
import { coopPostingStatus } from "./coopPostings";

export interface CoopLockPosting {
  companyName: string;
  companyNameEn?: string | null;
  isClosed: boolean;
  applyUntil?: Date | string | null;
}

export interface CoopLockMaster {
  nameTh: string;
  nameEn?: string | null;
}

/**
 * ชื่อบริษัทสำหรับเทียบกับประกาศสหกิจ: ตัดคำบอกประเภทนิติบุคคล วรรคตอน ช่องว่าง และตัวพิมพ์
 * เช่น "บริษัท ล้านนาซอฟต์ จำกัด" = "ล้านนาซอฟต์" · "Lanna Soft Co., Ltd." = "lannasoft"
 * แก้ที่นี่ต้องแก้ src/client/components/coop_company_lock.ts ให้ตรงกัน (มีเทสต์เทียบ)
 */
export function coopLockKey(name: unknown): string {
  return String(name ?? "")
    .replace(/\u0E4D\u0E32/g, "\u0E33") // สระอำแบบแยกตัว → ตัวเดียว
    .toLowerCase()
    .replace(/บริษัท|ห้างหุ้นส่วน|จำกัด|มหาชน|บจก\.?|บมจ\.?|หจก\.?/g, " ")
    .replace(/\b(company|co|limited|ltd|public|pcl|plc|inc|corporation|corp)\b/g, " ")
    .replace(/[\s.,()\-–—_'"“”‘’/&]+/g, "");
}

/** ประกาศสหกิจที่ชื่อตรงกับบริษัทนี้ — masters ช่วยเทียบชื่อไทย/อังกฤษของบริษัทเดียวกันในฐานข้อมูลกลาง */
export function findCoopPostingForCompany<T extends CoopLockPosting>(
  postings: T[],
  name: unknown,
  masters: CoopLockMaster[] = []
): T | null {
  const key = coopLockKey(name);
  if (!key) return null;
  const keys = new Set([key]);
  for (const m of masters) {
    const own = [coopLockKey(m.nameTh), coopLockKey(m.nameEn)].filter(Boolean);
    if (own.includes(key)) own.forEach((k) => keys.add(k));
  }
  const matches = (p: T) => [p.companyName, p.companyNameEn].some((n) => keys.has(coopLockKey(n)));
  const hits = postings.filter(matches);
  // บริษัทเดียวกันมีได้หลายประกาศ (คนละจังหวัด) — ใช้ประกาศที่เปิดรับก่อน เพื่อแจ้งให้เลือกสหกิจได้
  return hits.find((p) => coopPostingStatus(p) === "OPEN") || hits[0] || null;
}

/** ข้อความแจ้งนิสิต (ใช้ทั้งหน้าเว็บและ API) */
export function coopLockMessage(posting: CoopLockPosting): string {
  return coopPostingStatus(posting) === "OPEN"
    ? `"${posting.companyName}" เป็นบริษัทสหกิจศึกษา จึงยื่นเป็นฝึกงานไม่ได้ — ถ้าต้องการบริษัทนี้ ให้เลือกประเภท "สหกิจศึกษา" ด้วยตนเอง หรือเลือกบริษัทอื่น · ถ้าต้องการตำแหน่งที่ไม่มีในประกาศ ให้ติดต่อเจ้าหน้าที่ (Admin) เพื่อเพิ่มตำแหน่ง`
    : `"${posting.companyName}" เป็นบริษัทสหกิจศึกษา (ตอนนี้ปิดรับสมัคร) จึงยื่นเป็นฝึกงานไม่ได้ — ให้เลือกบริษัทอื่น หรือติดต่อเจ้าหน้าที่ (Admin)`;
}
