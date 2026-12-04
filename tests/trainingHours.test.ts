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

test("เกณฑ์รวม 30 ชม. (Soft 12 + Hard 12 + Hard ของคณะ 6)", () => {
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
  // Hard ของคณะเกิน แต่ Hard ทั่วไปขาด
  assert.equal(isTrainingComplete({ soft: 12, hard: 10, facultyHard: 20 }), false);
  // Hard ทั่วไปเกิน แต่ Hard ของคณะขาด
  assert.equal(isTrainingComplete({ soft: 12, hard: 30, facultyHard: 5 }), false);
});

test("isHardLacking: Hard ทั่วไป หรือ Hard ของคณะ ข้อใดข้อหนึ่งขาด", () => {
  assert.equal(isHardLacking({ soft: 0, hard: 12, facultyHard: 6 }), false);
  assert.equal(isHardLacking({ soft: 0, hard: 11, facultyHard: 6 }), true);
  assert.equal(isHardLacking({ soft: 0, hard: 12, facultyHard: 5 }), true);
  assert.equal(isSoftLacking({ soft: 11, hard: 12, facultyHard: 6 }), true);
});

test("trainingHoursText", () => {
  assert.equal(trainingHoursText({ soft: 12, hard: 8, facultyHard: 6 }), "Soft 12/12 · Hard 8/12 · Hard คณะ 6/6");
});
