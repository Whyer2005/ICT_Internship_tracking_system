// =====================================================================
// สาขาของบริษัทในฐานข้อมูลกลาง (SCRUM-164 · ประชุม 15 ธ.ค. 2569 [P35–36])
// - ชื่อบริษัทเดียวกันแต่คนละจังหวัด = คนละบริษัท (เช่น บริษัทเดียวกันมีทั้งกรุงเทพฯ และเชียงใหม่)
// - นิสิตยื่น Checklist: จับคู่ฐานข้อมูลกลางด้วย "ชื่อ + จังหวัด" · ชื่อตรงแต่จังหวัดต่าง = เพิ่มเป็นบริษัทใหม่
//   (เข้าคิวให้อาจารย์ที่ปรึกษาตรวจบริษัทใหม่ตามเดิม — CR-042)
// - บริษัทในฐานข้อมูลที่ยังไม่ระบุจังหวัด ("รอระบุจังหวัด" / "-") ถือว่าเป็นบริษัทเดียวกัน (ไม่สร้างซ้ำ)
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
// =====================================================================

/** ชื่อบริษัทสำหรับเทียบ: ตัดช่องว่าง + ตัวพิมพ์เล็ก */
export function normCompanyName(name: unknown): string {
  return String(name ?? "").replace(/\s+/g, "").toLowerCase();
}

const PROVINCE_PLACEHOLDERS = ["", "-", "รอระบุจังหวัด", "ไม่ระบุ"];

/** จังหวัดสำหรับเทียบ: ตัด "จังหวัด" นำหน้า / ช่องว่าง · กรุงเทพฯ / กทม. = กรุงเทพมหานคร · ค่าว่าง/รอระบุ = "" */
export function normProvince(province: unknown): string {
  const p = String(province ?? "").replace(/^\s*จังหวัด/, "").replace(/\s+/g, "").toLowerCase();
  if (PROVINCE_PLACEHOLDERS.includes(p)) return "";
  if (p.startsWith("กรุงเทพ") || p === "กทม" || p === "กทม." || p === "bangkok") return "กรุงเทพมหานคร";
  return p;
}

/**
 * บริษัทในฐานข้อมูลกลางที่ตรงกับที่นิสิตกรอก (ชื่อ + จังหวัด)
 * - ไม่มีชื่อตรง → undefined (บริษัทใหม่)
 * - นิสิตไม่ระบุจังหวัด → สาขาแรกที่ชื่อตรง (พฤติกรรมเดิม)
 * - มีสาขาจังหวัดตรง → สาขานั้น · ไม่มี → สาขาที่ยังไม่ระบุจังหวัด · ไม่มีอีก → undefined (สาขาใหม่)
 */
export function findMasterCompanyBranch<T extends { nameTh: string; province?: string | null }>(
  masters: T[],
  name: unknown,
  province: unknown
): T | undefined {
  const n = normCompanyName(name);
  if (!n) return undefined;
  const sameName = masters.filter((c) => normCompanyName(c.nameTh) === n);
  if (!sameName.length) return undefined;
  const p = normProvince(province);
  if (!p) return sameName[0];
  return sameName.find((c) => normProvince(c.province) === p) || sameName.find((c) => !normProvince(c.province));
}
