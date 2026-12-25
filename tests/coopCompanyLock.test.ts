import { test } from "node:test";
import assert from "node:assert/strict";
import { coopLockKey, coopLockMessage, findCoopPostingForCompany } from "../src/utils/coopCompanyLock";
import "../src/client/components/coop_company_lock";

const postings = [
  { companyName: "บริษัท ล้านนาซอฟต์ จำกัด", companyNameEn: "Lanna Soft Co., Ltd.", isClosed: false, applyUntil: null },
  { companyName: "บริษัท ปิดรับแล้ว จำกัด (มหาชน)", companyNameEn: null, isClosed: true, applyUntil: null },
];
const hit = (name: unknown, masters?: any[]) => findCoopPostingForCompany(postings, name, masters)?.companyName;

test("ชื่อตรงกับประกาศสหกิจ = ล็อก แม้พิมพ์ต่างรูปแบบ (BR-74.1)", () => {
  for (const n of ["บริษัท ล้านนาซอฟต์ จำกัด", "บริษัทล้านนาซอฟต์จำกัด", " ล้านนา ซอฟต์ ", "บจก. ล้านนาซอฟต์", "lanna soft", "LANNA SOFT COMPANY LIMITED"]) {
    assert.equal(hit(n), "บริษัท ล้านนาซอฟต์ จำกัด", n);
  }
  // สระอำแบบแยกตัว (คัดลอกจาก PDF)
  assert.equal(hit("บริษัท ล้านนาซอฟต์ จ\u0E4D\u0E32กัด"), "บริษัท ล้านนาซอฟต์ จำกัด");
});

test("ประกาศที่ปิดรับแล้วก็ล็อก", () => {
  assert.equal(hit("ปิดรับแล้ว"), "บริษัท ปิดรับแล้ว จำกัด (มหาชน)");
});

test("บริษัทอื่น / ชื่อว่าง / มีแค่คำว่าบริษัทจำกัด = ไม่ล็อก", () => {
  for (const n of ["google", "บริษัท ล้านนาซอฟต์แวร์ จำกัด", "ล้านนา", "", null, "บริษัท จำกัด", "-"]) assert.equal(hit(n), undefined, String(n));
});

test("เทียบผ่านชื่อไทย/อังกฤษของบริษัทเดียวกันในฐานข้อมูลกลาง", () => {
  const masters = [{ nameTh: "บริษัท ปิดรับแล้ว จำกัด", nameEn: "Closed Corp" }, { nameTh: "google", nameEn: "-" }];
  assert.equal(hit("Closed Corp"), undefined);
  assert.equal(hit("Closed Corp", masters), "บริษัท ปิดรับแล้ว จำกัด (มหาชน)");
  assert.equal(hit("google", masters), undefined);
});

test("ข้อความ: เปิดรับ = บอกให้เลือกสหกิจเอง · ปิดรับ = ไม่ชวนเลือกสหกิจ · ให้ติดต่อเจ้าหน้าที่ทั้งคู่", () => {
  const [open, closed] = postings.map(coopLockMessage);
  assert.match(open, /เลือกประเภท "สหกิจศึกษา" ด้วยตนเอง/);
  assert.match(open, /ตำแหน่งที่ไม่มีในประกาศ ให้ติดต่อเจ้าหน้าที่ \(Admin\)/);
  assert.doesNotMatch(closed, /เลือกประเภท/);
  assert.match(closed, /ติดต่อเจ้าหน้าที่ \(Admin\)/);
});

test("ตัวเทียบชื่อฝั่งหน้าเว็บตรงกับ server", () => {
  const client = (globalThis as any).coopLockKey;
  for (const n of [...postings.flatMap((p) => [p.companyName, p.companyNameEn]), "บจก. A&B (ประเทศไทย)", "จ\u0E4D\u0E32กัด X", "Foo-Bar Inc.", "หจก.ทดสอบ", null]) {
    assert.equal(client(n), coopLockKey(n), String(n));
  }
});
