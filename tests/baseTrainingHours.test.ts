import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BASE_HOURS_CHANGE_LABEL,
  BASE_HOURS_SOURCE,
  currentBaseHours,
  hasImportHourChange,
  importHourChangeTexts,
  importHourColumns,
  importHourDiff,
  isCoopHoursImportRecord,
  isFacultyTrainingSource,
  planBaseHours,
  suggestStudentImportMode,
} from "../src/utils/baseTrainingHours";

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

test("SCRUM-147: กิจกรรมคณะ = Soft คณะ ไม่ใช่ Hard", () => {
  assert.match(BASE_HOURS_CHANGE_LABEL.HARD, /Soft คณะ/);
  assert.doesNotMatch(BASE_HOURS_CHANGE_LABEL.HARD, /Hard/);
  assert.match(BASE_HOURS_CHANGE_LABEL.SOFT, /Soft ม\./);
});

test("คอลัมน์ชั่วโมงในไฟล์ + โหมดที่ระบบแนะนำ (CR-052 · SCRUM-146)", () => {
  const upAcademy = [{ baseSoftHours: 12, baseHardHours: null }, { baseSoftHours: null }];
  assert.deepEqual(importHourColumns(upAcademy), { baseSoft: true, baseFaculty: false, coopSoft: false, coopHard: false });
  assert.equal(suggestStudentImportMode(importHourColumns(upAcademy)), "hoursOnly");
  // ไฟล์ REG (ไม่มีคอลัมน์ชั่วโมง) → นำเข้าข้อมูลนิสิตทั้งหมด
  const reg = [{ baseSoftHours: null, softSkillHours: null }, {}];
  assert.equal(suggestStudentImportMode(importHourColumns(reg)), "full");
  // ค่าไม่ถูกต้องไม่นับเป็นคอลัมน์
  assert.equal(importHourColumns([{ baseSoftHours: -1 }, { baseHardHours: 2.5 }]).baseSoft, false);
});

test("ชั่วโมงเดิม → ในไฟล์ รายคน ตรงกับสิ่งที่ import-confirm จะบันทึก", () => {
  const records = [
    { id: 1, skillType: "SOFT", source: BASE_HOURS_SOURCE, hours: 6 },
    { id: 2, skillType: "FACULTY_HARD", source: BASE_HOURS_SOURCE, hours: 4 },
    { id: 3, skillType: "SOFT", source: "STAFF_IMPORT", title: "ชั่วโมงเตรียมความพร้อม Soft Skill (นำเข้าจากระบบ Co-op)", hours: 3 },
    { id: 4, skillType: "FACULTY_HARD", source: "STAFF_IMPORT", title: "[Check-in กิจกรรมคณะ] Hackathon", hours: 6 }, // Check-in ไม่นับ
  ];
  const diff = importHourDiff(records, { baseSoftHours: 12, baseHardHours: 4, softSkillHours: 3, hardSkillHours: null });
  assert.deepEqual(diff, {
    baseSoft: { from: 6, to: 12, changed: true },
    baseFaculty: { from: 4, to: 4, changed: false },
    coopSoft: { from: 3, to: 3, changed: false },
  });
  assert.equal(hasImportHourChange(diff), true);
  assert.deepEqual(importHourChangeTexts(diff), ["ชั่วโมงพื้นฐาน Soft ม. (กิจกรรมมหาวิทยาลัย): 6 -> 12 ชม."]);
  // planBaseHours ให้ผลเดียวกัน
  assert.deepEqual(planBaseHours(records, { SOFT: 12, HARD: 4 }), [{ kind: "update", skillType: "SOFT", id: 1, from: 6, hours: 12 }]);
});

test("นิสิตใหม่ / ไม่มีรายการเดิม: เดิม = 0 · ไฟล์เป็น 0 ไม่ถือว่าเปลี่ยน", () => {
  const diff = importHourDiff([], { baseSoftHours: 0, baseHardHours: 6 });
  assert.deepEqual(diff, { baseSoft: { from: 0, to: 0, changed: false }, baseFaculty: { from: 0, to: 6, changed: true } });
  assert.equal(hasImportHourChange(importHourDiff([], { baseSoftHours: 0 })), false);
  assert.deepEqual(importHourDiff([], {}), {});
});

test("รายการชั่วโมงจากระบบ Co-op แยกจาก Check-in ที่ใช้ STAFF_IMPORT เหมือนกัน", () => {
  assert.equal(isCoopHoursImportRecord({ source: "STAFF_IMPORT", title: "ชั่วโมงเตรียมความพร้อม Soft Skill (นำเข้าจากระบบ Co-op)" }), true);
  assert.equal(isCoopHoursImportRecord({ source: "STAFF_IMPORT", title: "[Check-in กิจกรรมคณะ] Hackathon" }), false);
  assert.equal(isCoopHoursImportRecord({ source: BASE_HOURS_SOURCE, title: "นำเข้าจากระบบ Co-op" }), false);
});
