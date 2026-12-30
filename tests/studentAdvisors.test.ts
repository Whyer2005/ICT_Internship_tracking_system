import { test } from "node:test";
import assert from "node:assert/strict";
import { advisorNames, isAdvisorOf, otherAdvisorReview, parseAdvisorChange } from "../src/utils/studentAdvisors";

const two = { advisors: [{ staffId: 7, staff: { name: "อ.ก" } }, { staffId: 9, staff: { name: "อ.ข" } }] };

test("ที่ปรึกษาทุกคนในรายชื่อมีสิทธิ์เท่ากัน · คนนอกรายชื่อไม่มีสิทธิ์", () => {
  assert.equal(isAdvisorOf(two, 7), true);
  assert.equal(isAdvisorOf(two, 9), true);
  assert.equal(isAdvisorOf(two, 8), false);
  assert.equal(isAdvisorOf({ advisors: [] }, 7), false);
  assert.equal(isAdvisorOf(null, 7), false);
  // บัญชีที่ไม่มีข้อมูลบุคลากร ต้องไม่ผ่าน แม้นิสิตไม่มีที่ปรึกษา
  assert.equal(isAdvisorOf({ advisors: [] }, undefined), false);
  assert.equal(isAdvisorOf(two, null), false);
});

test("แสดงชื่อที่ปรึกษาครบทุกคน", () => {
  assert.equal(advisorNames(two), "อ.ก, อ.ข");
  assert.equal(advisorNames({ advisors: [] }, "ยังไม่ระบุ"), "ยังไม่ระบุ");
  assert.equal(advisorNames(undefined), "");
});

test("ที่ปรึกษาอีกคนตรวจไว้แล้ว: ผลเดียวกันไม่บันทึกซ้ำ · เปลี่ยนผลต้องยืนยัน", () => {
  const byOther = { decided: true, byMe: false, status: "APPROVED", note: "ดี" };
  assert.equal(otherAdvisorReview(byOther, { status: "APPROVED" }), "SAME");
  assert.equal(otherAdvisorReview(byOther, { status: "APPROVED", note: " ดี " }), "SAME");
  assert.equal(otherAdvisorReview(byOther, { status: "APPROVED", note: "ขอเพิ่มเบอร์" }), "CHANGE");
  assert.equal(otherAdvisorReview(byOther, { status: "REJECTED" }), "CHANGE");
  assert.equal(otherAdvisorReview({ ...byOther, byMe: true }, { status: "REJECTED" }), null);
  assert.equal(otherAdvisorReview({ ...byOther, decided: false, status: "PENDING" }, { status: "APPROVED" }), null);
});

test("ตั้งที่ปรึกษา: ตรวจข้อมูลจากหน้าต่าง", () => {
  assert.match((parseAdvisorChange({ add: [1] }) as any).error, /เลือกนิสิต/);
  assert.match((parseAdvisorChange({ studentIds: [1] }) as any).error, /เพิ่มหรือเอาออก/);
  assert.deepEqual((parseAdvisorChange({ studentIds: ["1", 1, 2, -3, "x"], add: [5, 5], remove: [5, 6] }) as any).data, { studentIds: [1, 2], add: [5], remove: [6] });
});
