import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TRAINING_TOTAL_REQUIRED_HOURS,
  isHardLacking,
  isSoftLacking,
  isTrainingComplete,
  sumTrainingHours,
  trainingHoursText,
} from "../src/utils/trainingHours";

test("เกณฑ์รวม 30 ชม. (Soft 12 + Soft ของคณะ 6 + Hard 12)", () => {
  assert.equal(TRAINING_TOTAL_REQUIRED_HOURS, 30);
});

test("sumTrainingHours: แยก 3 หมวด · นับเฉพาะที่ผ่าน (ค่าเริ่มต้น)", () => {
  const records = [
    { skillType: "SOFT", hours: 12, status: "APPROVED" },
    { skillType: "HARD", hours: 8, status: "APPROVED" },
    { skillType: "HARD", hours: 4, status: "PENDING" },
    { skillType: "FACULTY_HARD", hours: 6, status: "APPROVED" },
  ];
  assert.deepEqual(sumTrainingHours(records), { soft: 12, hard: 8, facultyHard: 6 });
  assert.deepEqual(sumTrainingHours(records, false), { soft: 12, hard: 12, facultyHard: 6 });
});

test("ครบเกณฑ์ต้องครบทุกหมวด — ส่วนเกินไม่นับข้ามหมวด", () => {
  assert.equal(isTrainingComplete({ soft: 12, hard: 12, facultyHard: 6 }), true);
  // Soft ของคณะเกิน แต่ Hard ขาด
  assert.equal(isTrainingComplete({ soft: 12, hard: 10, facultyHard: 20 }), false);
  // Hard เกิน แต่ Soft ของคณะขาด
  assert.equal(isTrainingComplete({ soft: 12, hard: 30, facultyHard: 5 }), false);
});

test("isSoftLacking: Soft ทั่วไป หรือ Soft ของคณะ ข้อใดข้อหนึ่งขาด · isHardLacking: เฉพาะ Hard", () => {
  assert.equal(isSoftLacking({ soft: 12, hard: 0, facultyHard: 6 }), false);
  assert.equal(isSoftLacking({ soft: 11, hard: 12, facultyHard: 6 }), true);
  assert.equal(isSoftLacking({ soft: 12, hard: 12, facultyHard: 5 }), true);
  assert.equal(isHardLacking({ soft: 0, hard: 12, facultyHard: 0 }), false);
  assert.equal(isHardLacking({ soft: 12, hard: 11, facultyHard: 6 }), true);
});

test("trainingHoursText", () => {
  assert.equal(trainingHoursText({ soft: 12, hard: 8, facultyHard: 6 }), "Soft 12/12 · Soft คณะ 6/6 · Hard 8/12");
});
