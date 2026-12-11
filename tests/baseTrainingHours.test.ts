import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE_HOURS_SOURCE, currentBaseHours, isFacultyTrainingSource, planBaseHours } from "../src/utils/baseTrainingHours";

test("ยังไม่มีชั่วโมงพื้นฐาน → สร้างเฉพาะประเภทที่ > 0", () => {
  assert.deepEqual(planBaseHours([], { SOFT: 12, HARD: 0 }), [{ kind: "create", skillType: "SOFT", hours: 12 }]);
  assert.deepEqual(planBaseHours([], { SOFT: null, HARD: undefined }), []);
});

test("นำเข้าซ้ำ → อัปเดตตัวเลข (รวมถึงเป็น 0) ไม่สร้างซ้ำ · ไม่แตะชั่วโมงเสริม (Check-in / นิสิตยื่นเอง)", () => {
  const records = [
    { id: 1, skillType: "SOFT", source: BASE_HOURS_SOURCE, hours: 12 },
    { id: 2, skillType: "FACULTY_HARD", source: BASE_HOURS_SOURCE, hours: 10 },
    { id: 3, skillType: "FACULTY_HARD", source: "STAFF_IMPORT", hours: 6 }, // Check-in
    { id: 4, skillType: "SOFT", source: "STUDENT_UPLOAD", hours: 3 },
  ];
  assert.deepEqual(planBaseHours(records, { SOFT: 12, HARD: 20 }), [{ kind: "update", skillType: "HARD", id: 2, from: 10, hours: 20 }]);
  assert.deepEqual(planBaseHours(records, { SOFT: 0 }), [{ kind: "update", skillType: "SOFT", id: 1, from: 12, hours: 0 }]);
  assert.equal(currentBaseHours(records, "HARD"), 10);
  assert.equal(currentBaseHours(records, "SOFT"), 12);
});

test("ค่าที่ไม่ถูกต้องไม่ทำอะไร · แหล่งที่มาของคณะลบเองไม่ได้", () => {
  assert.deepEqual(planBaseHours([], { SOFT: -1, HARD: 2.5 }), []);
  assert.equal(isFacultyTrainingSource(BASE_HOURS_SOURCE), true);
  assert.equal(isFacultyTrainingSource("STAFF_IMPORT"), true);
  assert.equal(isFacultyTrainingSource("STUDENT_UPLOAD"), false);
  assert.equal(isFacultyTrainingSource(null), false);
});
