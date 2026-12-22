import { test } from "node:test";
import assert from "node:assert/strict";
import {
  curriculumNeedsLockConfirm,
  curriculumSummary,
  gradeLabel,
  isCurriculumCheckLocked,
  MAX_FAILED_COURSES,
  normalizeFailedCourses,
  storedFailedCourses,
  validateCurriculumCheck,
  failedCoursesNoticeText,
  up23FailedNeedsNotice,
} from "../src/utils/curriculumCheck";

const course = (over: Record<string, unknown> = {}) => ({ code: "205311", name: "Software Engineering Project", grade: "F", term: "1/2568", ...over });

test("UP23 ไม่ติดวิชา: ต้องมีไฟล์หลักฐาน (ไฟล์ใหม่หรือไฟล์เดิม)", () => {
  assert.deepEqual(validateCurriculumCheck({ hasFailed: "false", hasFile: false }), { ok: false, error: "กรุณาแนบไฟล์ UP23 เป็นหลักฐาน" });
  assert.deepEqual(validateCurriculumCheck({ hasFailed: "false", hasFile: true, courses: [course()] }), { ok: true, hasFailed: false, courses: [] });
});

test("UP23 ติดวิชา: ไม่ต้องแนบไฟล์ แต่ต้องกรอกอย่างน้อย 1 วิชาครบทุกช่อง", () => {
  const ok = validateCurriculumCheck({ hasFailed: "true", hasFile: false, courses: JSON.stringify([course({ code: " se311 ", name: "  Project   I " })]) });
  assert.deepEqual(ok, { ok: true, hasFailed: true, courses: [{ code: "SE311", name: "Project I", grade: "F", term: "1/2568" }] });
  assert.equal(validateCurriculumCheck({ hasFailed: "true", hasFile: true, courses: [] }).ok, false);
  assert.equal(validateCurriculumCheck({ hasFailed: "true", hasFile: false, courses: [course({ name: "" })] }).ok, false);
});

test("UP23 ต้องเลือกผลก่อน (ติด / ไม่ติด)", () => {
  assert.equal(validateCurriculumCheck({ hasFailed: undefined, hasFile: true }).ok, false);
  assert.equal(validateCurriculumCheck({ hasFailed: "yes", hasFile: true }).ok, false);
});

test("รายวิชาที่ติด: เกรดต้องมาจากรายการ · ภาคเรียนรูปแบบ 1/2568 · จำนวนไม่เกินกำหนด", () => {
  assert.equal(normalizeFailedCourses([course({ grade: "D" })]).ok, false);
  assert.equal(normalizeFailedCourses([course({ grade: "NOT_REGISTERED" })]).ok, true);
  assert.equal(normalizeFailedCourses([course({ term: "2568/1" })]).ok, false);
  assert.equal(normalizeFailedCourses([course({ term: "4/2568" })]).ok, false);
  assert.equal(normalizeFailedCourses([course({ term: "3/2567" })]).ok, true); // 3 = ภาคฤดูร้อน
  assert.equal(normalizeFailedCourses([course({ code: "<b>" })]).ok, false);
  assert.equal(normalizeFailedCourses("not json").ok, false);
  assert.equal(normalizeFailedCourses(Array.from({ length: MAX_FAILED_COURSES + 1 }, () => course())).ok, false);
});

test("ล็อก: แก้ได้จนกว่าจะยื่น Checklist ใบแรก · คนที่ยื่นไปแล้วบันทึกครั้งแรกได้แต่ต้องยืนยัน", () => {
  assert.equal(isCurriculumCheckLocked(false, 0), false);
  assert.equal(isCurriculumCheckLocked(true, 0), false); // ยังไม่ยื่น Checklist → แก้ได้
  assert.equal(isCurriculumCheckLocked(true, 1), true); // บันทึกแล้ว + ยื่น Checklist แล้ว → ล็อก
  assert.equal(isCurriculumCheckLocked(false, 2), false); // ยื่น Checklist ไปก่อนมีระบบ UP23 → ยังบันทึกครั้งแรกได้
  assert.equal(curriculumNeedsLockConfirm(false, 2), true);
  assert.equal(curriculumNeedsLockConfirm(false, 0), false);
  assert.equal(curriculumNeedsLockConfirm(true, 2), false);
});

test("สรุปสำหรับป้าย 'ติดวิชา N' หน้าอาจารย์ที่ปรึกษา", () => {
  assert.deepEqual(curriculumSummary(null), { done: false, hasFailed: false, failedCount: 0 });
  assert.deepEqual(curriculumSummary({ hasFailed: false, failedCourses: null }), { done: true, hasFailed: false, failedCount: 0 });
  assert.deepEqual(curriculumSummary({ hasFailed: true, failedCourses: [course(), course({ code: "205312" })] }), {
    done: true,
    hasFailed: true,
    failedCount: 2,
  });
  // ข้อมูลเสียในฐานข้อมูลไม่ทำให้หน้าเว็บพัง
  assert.deepEqual(storedFailedCourses({ hasFailed: true, failedCourses: [null, { code: 1 }, course()] }), [course()]);
  assert.deepEqual(storedFailedCourses({ hasFailed: true, failedCourses: "x" }), []);
  assert.equal(gradeLabel("NOT_REGISTERED"), "ยังไม่ได้ลงทะเบียน");
  assert.equal(gradeLabel("F"), "F");
});

test("แจ้งอาจารย์เมื่อติดวิชาครั้งแรก หรือรายวิชาเปลี่ยน · บันทึกซ้ำแบบเดิมไม่แจ้ง", () => {
  const c1 = { code: "CS101", name: "Programming", grade: "F" as const, term: "1/2568" };
  const c2 = { code: "MA102", name: "Calculus", grade: "W" as const, term: "2/2568" };
  assert.equal(up23FailedNeedsNotice(null, [c1]), true); // ครั้งแรก
  assert.equal(up23FailedNeedsNotice({ hasFailed: false, courses: [] }, [c1]), true); // เดิมไม่ติด
  assert.equal(up23FailedNeedsNotice({ hasFailed: true, courses: [c1, c2] }, [c2, { ...c1, code: "cs101 " }]), false); // เหมือนเดิม (ลำดับ/ตัวพิมพ์ต่าง)
  assert.equal(up23FailedNeedsNotice({ hasFailed: true, courses: [c1] }, [c1, c2]), true); // เพิ่มวิชา
  assert.equal(up23FailedNeedsNotice({ hasFailed: true, courses: [c1] }, [{ ...c1, grade: "W" }]), true); // เกรดเปลี่ยน
  assert.equal(up23FailedNeedsNotice(null, []), false);
});

test("ข้อความรายวิชาในแจ้งเตือน", () => {
  const mk = (code: string, grade: any) => ({ code, name: "-", grade, term: "1/2568" });
  assert.equal(failedCoursesNoticeText([mk("CS101", "F"), mk("MA102", "NOT_REGISTERED")]), "CS101 (F), MA102 (ยังไม่ลงทะเบียน)");
  assert.equal(failedCoursesNoticeText([mk("A1", "F"), mk("A2", "F"), mk("A3", "F"), mk("A4", "F"), mk("A5", "W"), mk("A6", "I")]), "A1 (F), A2 (F), A3 (F), A4 (F) และอีก 2 วิชา");
});
