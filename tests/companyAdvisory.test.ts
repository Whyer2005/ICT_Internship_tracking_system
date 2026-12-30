import assert from "node:assert/strict";
import { test } from "node:test";
import { advisoryKey, advisoryReasonFor, validateAdvisoryInput } from "../src/utils/companyAdvisory";
import { findSameLetterNo, parseNextLetterNo, rememberLetterNo, runningNoOf, suggestLetterNo } from "../src/utils/letterNumber";

// บริษัทที่ควรพิจารณา (SCRUM-142)
test("ชื่อบริษัทเดียวกันแต่เขียนต่างกัน จับคู่ได้", () => {
  const key = advisoryKey("ตัวอย่าง ซอฟต์แวร์");
  for (const n of ["บริษัท ตัวอย่าง ซอฟต์แวร์ จำกัด", "บริษัท ตัวอย่างซอฟต์แวร์ จำกัด (มหาชน)", "บจก. ตัวอย่าง ซอฟต์แวร์", "หจก.ตัวอย่างซอฟต์แวร์"]) assert.equal(advisoryKey(n), key, n);
  assert.equal(advisoryKey("Example Co., Ltd."), advisoryKey("EXAMPLE Company Limited"));
});

test("ชื่อที่คล้ายแต่ไม่เหมือน = คนละบริษัท และคำอังกฤษที่มี co/inc อยู่ข้างในไม่ถูกตัด", () => {
  assert.notEqual(advisoryKey("บริษัท ตัวอย่าง จำกัด"), advisoryKey("บริษัท ตัวอย่าง ซอฟต์แวร์ จำกัด"));
  assert.equal(advisoryKey("Cocoa Income"), "cocoaincome");
  assert.ok(advisoryKey("บริษัท จำกัด")); // มีแต่คำนิติบุคคล → ไม่เป็นค่าว่าง
});

test("ฟอร์ม: ต้องมีชื่อและเหตุผล", () => {
  assert.ok("error" in validateAdvisoryInput({ name: " ", reason: "x" }));
  assert.ok("error" in validateAdvisoryInput({ name: "ก", reason: "" }));
  assert.ok("error" in validateAdvisoryInput({ name: "ก", reason: "x".repeat(301) }));
  assert.deepEqual((validateAdvisoryInput({ name: " บริษัท  ก  จำกัด ", reason: " ยุติการฝึกก่อนกำหนด " }) as any).data, { name: "บริษัท ก จำกัด", nameKey: "ก", province: "", reason: "ยุติการฝึกก่อนกำหนด" });
});

test("จังหวัด: ไม่บังคับ แปลงชื่อย่อเป็นชื่อมาตรฐาน และไม่รับจังหวัดที่ไม่มีจริง", () => {
  const prov = (province: unknown) => { const v: any = validateAdvisoryInput({ name: "ก", reason: "x", province }); return v.error ? "error" : v.data.province; };
  assert.deepEqual(["", undefined, "กทม", "จังหวัดเชียงใหม่", "ไม่มีจริง"].map(prov), ["", "", "กรุงเทพมหานคร", "เชียงใหม่", "error"]);
});

test("ป้าย: ไม่ระบุจังหวัด = ทุกสาขา · ระบุ = เฉพาะสาขานั้น · ไม่รู้จังหวัด = แสดงให้ตรวจเอง", () => {
  const all = { nameKey: advisoryKey("ก"), province: "", reason: "ทั่วไป" };
  const cm = { nameKey: advisoryKey("ก"), province: "เชียงใหม่", reason: "เฉพาะสาขา" };
  assert.equal(advisoryReasonFor([cm], "บริษัท ก จำกัด", "เชียงใหม่"), "เชียงใหม่: เฉพาะสาขา");
  assert.equal(advisoryReasonFor([cm], "บริษัท ก จำกัด", "กรุงเทพฯ"), "");
  assert.equal(advisoryReasonFor([all], "ก", "ภูเก็ต"), "ทั่วไป");
  assert.equal(advisoryReasonFor([all, cm], "ก", "เชียงใหม่"), "ทั่วไป · เชียงใหม่: เฉพาะสาขา");
  assert.equal(advisoryReasonFor([cm], "ก", "-"), "เชียงใหม่: เฉพาะสาขา");
  assert.equal(advisoryReasonFor([all], "ข", "เชียงใหม่"), "");
});

// เลขที่หนังสือ (SCRUM-139)
const state = (batches: Array<[string, string]> = [], letterNumber?: { next: number; year: string }): any => ({
  academicConfig: { defaultDocPrefix: "อว 7316/", letterNumber },
  letterBatches: Object.fromEntries(batches.map(([docNo, letterDate], i) => [`B${i}`, { docNo, letterDate }])),
});

test("อ่านเลขลำดับ: เลขไทย ช่องว่าง และรูปแบบอื่น", () => {
  assert.deepEqual(["อว 7316/ว 815", "อว7316/ว๑๒", "อว 7316/ว. 3", "7316", "อว 7316/ว ....... (ร่าง)", ""].map(runningNoOf), [815, 12, 3, null, null, null]);
});

test("เสนอเลขถัดไป: เริ่ม 1 ข้ามเลขที่ใช้แล้ว และขึ้นปีใหม่เริ่มใหม่", () => {
  assert.equal(suggestLetterNo(state(), "2026-12-25").docNo, "อว 7316/ว 1");
  assert.equal(suggestLetterNo(state([["อว 7316/ว 1", "2026-11-01"], ["อว 7316/ว 2", "2026-11-02"]]), "2026-12-25").no, 3);
  assert.equal(suggestLetterNo(state([["อว 7316/ว 51", "2026-11-01"]], { next: 50, year: "2026" }), "2026-12-25").no, 50);
  assert.equal(suggestLetterNo(state([["อว 7316/ว 1", "2026-11-01"]], { next: 50, year: "2026" }), "2027-01-04").no, 1);
});

test("จำเลขหลังออก: พิมพ์สูงกว่ารันต่อ พิมพ์ต่ำกว่าไม่ถอย รูปแบบอื่นไม่เปลี่ยน", () => {
  const s = state([], { next: 10, year: "2026" });
  rememberLetterNo(s, "อว 7316/ว 10", "2026-12-25");
  assert.deepEqual(s.academicConfig.letterNumber, { next: 11, year: "2026" });
  rememberLetterNo(s, "อว 7316/ว 40", "2026-12-25");
  assert.equal(s.academicConfig.letterNumber.next, 41);
  rememberLetterNo(s, "อว 7316/ว 5", "2026-12-25");
  rememberLetterNo(s, "ศธ 0590/123", "2026-12-25");
  assert.equal(s.academicConfig.letterNumber.next, 41);
  rememberLetterNo(s, "อว 7316/ว 1", "2027-01-05");
  assert.deepEqual(s.academicConfig.letterNumber, { next: 2, year: "2027" });
  rememberLetterNo(s, "อว 7316/ว 99", "2026-12-30"); // ลงวันที่ย้อนหลังข้ามปี
  assert.deepEqual(s.academicConfig.letterNumber, { next: 2, year: "2027" });
});

test("เลขซ้ำ: ปีเดียวกันเท่านั้น ไม่สนช่องว่างและเลขไทย", () => {
  const s = state([["อว 7316/ว 253", "2026-11-11"]]);
  assert.ok(findSameLetterNo(s, "อว7316/ว ๒๕๓", "2026-12-25"));
  assert.equal(findSameLetterNo(s, "อว 7316/ว 253", "2027-01-05"), null);
});

test("ตั้งเลขถัดไป: รับเฉพาะเลข 1–99999", () => {
  assert.deepEqual(["15", " ๒๐ ", "0", "-3", "1.5", "abc", "100000", ""].map(parseNextLetterNo), [15, 20, null, null, null, null, null, null]);
});
