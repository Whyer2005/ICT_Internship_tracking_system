import { test } from "node:test";
import assert from "node:assert/strict";
import { findMasterCompanyBranch, normCompanyName, normProvince } from "../src/utils/companyBranch";

const masters = [
  { id: "A", nameTh: "บริษัท อินเทอร์เน็ตประเทศไทย จำกัด", province: "กรุงเทพมหานคร" },
  { id: "B", nameTh: "บริษัท อินเทอร์เน็ตประเทศไทย จำกัด", province: "เชียงใหม่" },
  { id: "C", nameTh: "บริษัท ซอฟต์สแควร์ จำกัด", province: "รอระบุจังหวัด" },
];

test("ชื่อเดียวกันคนละจังหวัด = คนละสาขา (SCRUM-164)", () => {
  assert.equal(findMasterCompanyBranch(masters, "บริษัท อินเทอร์เน็ตประเทศไทย จำกัด", "เชียงใหม่")?.id, "B");
  assert.equal(findMasterCompanyBranch(masters, "บริษัทอินเทอร์เน็ตประเทศไทยจำกัด", "กรุงเทพฯ")?.id, "A"); // ช่องว่าง / กรุงเทพฯ
  // จังหวัดใหม่ → ไม่ตรงสาขาไหน = บริษัทใหม่ (เข้าคิวให้อาจารย์ตรวจ)
  assert.equal(findMasterCompanyBranch(masters, "บริษัท อินเทอร์เน็ตประเทศไทย จำกัด", "ขอนแก่น"), undefined);
});

test("ไม่ระบุจังหวัด = สาขาแรกที่ชื่อตรง (พฤติกรรมเดิม) · บริษัทที่ยังไม่ระบุจังหวัดถือเป็นบริษัทเดียวกัน", () => {
  assert.equal(findMasterCompanyBranch(masters, "บริษัท อินเทอร์เน็ตประเทศไทย จำกัด", "")?.id, "A");
  assert.equal(findMasterCompanyBranch(masters, "บริษัท ซอฟต์สแควร์ จำกัด", "เชียงใหม่")?.id, "C");
  assert.equal(findMasterCompanyBranch(masters, "บริษัทที่ไม่มีในระบบ", "เชียงใหม่"), undefined);
  assert.equal(findMasterCompanyBranch(masters, "  ", "เชียงใหม่"), undefined);
});

test("ปรับรูปชื่อ / จังหวัดก่อนเทียบ", () => {
  assert.equal(normCompanyName(" ABC  Co., Ltd "), "abcco.,ltd");
  assert.equal(normProvince("จังหวัดเชียงใหม่"), "เชียงใหม่");
  assert.equal(normProvince("กทม."), "กรุงเทพมหานคร");
  assert.equal(normProvince("กรุงเทพฯ"), "กรุงเทพมหานคร");
  assert.equal(normProvince("รอระบุจังหวัด"), "");
  assert.equal(normProvince("-"), "");
  assert.equal(normProvince(null), "");
});
