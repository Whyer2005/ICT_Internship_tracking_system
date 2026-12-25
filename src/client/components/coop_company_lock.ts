// ===== ชื่อบริษัทสำหรับเทียบกับประกาศสหกิจ (หน้า Checklist · BR-74.1) =====
// ต้องตรงกับ coopLockKey ใน src/utils/coopCompanyLock.ts (tests/coopCompanyLock.test.ts เทียบให้)
// กฎจริงบังคับที่ API — ฝั่งหน้าเว็บใช้แสดงล็อกและเตือนก่อนส่ง
(function () {
  (globalThis as any).coopLockKey = function (name: unknown): string {
    return String(name ?? '')
      .replace(/\u0E4D\u0E32/g, '\u0E33')
      .toLowerCase()
      .replace(/บริษัท|ห้างหุ้นส่วน|จำกัด|มหาชน|บจก\.?|บมจ\.?|หจก\.?/g, ' ')
      .replace(/\b(company|co|limited|ltd|public|pcl|plc|inc|corporation|corp)\b/g, ' ')
      .replace(/[\s.,()\-–—_'"“”‘’/&]+/g, '');
  };
})();
