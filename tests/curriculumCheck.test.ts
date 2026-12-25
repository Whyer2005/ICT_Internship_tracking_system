import { test } from "node:test";
import assert from "node:assert/strict";
import {
  courseYearOptions,
  curriculumNeedsLockConfirm,
  curriculumSummary,
  isUp23Blocked,
  sortUp23Rows,
  up23AllowError,
  up23BlockedMessage,
  up23ChangedToPassed,
  up23EditLockedMessage,
  up23ReviewAfterSave,
  up23ReviewLog,
  up23Status,
  up23UnlockEditError,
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

test("UP23 ติดวิชา: ต้องแนบไฟล์ และกรอกอย่างน้อย 1 วิชาครบทุกช่อง (SCRUM-184)", () => {
  assert.deepEqual(validateCurriculumCheck({ hasFailed: "true", hasFile: false, courses: [course()] }), { ok: false, error: "กรุณาแนบไฟล์ UP23 เป็นหลักฐาน" });
  const ok = validateCurriculumCheck({ hasFailed: "true", hasFile: true, courses: JSON.stringify([course({ code: " se311 ", name: "  Project   I " })]) });
  assert.deepEqual(ok, { ok: true, hasFailed: true, courses: [{ code: "SE311", name: "Project I", grade: "F", term: "1/2568" }] });
  assert.equal(validateCurriculumCheck({ hasFailed: "true", hasFile: true, courses: [] }).ok, false);
  assert.equal(validateCurriculumCheck({ hasFailed: "true", hasFile: true, courses: [course({ name: "" })] }).ok, false);
});

test("UP23 ต้องเลือกผลก่อน (ติด / ไม่ติด)", () => {
  assert.equal(validateCurriculumCheck({ hasFailed: undefined, hasFile: true }).ok, false);
  assert.equal(validateCurriculumCheck({ hasFailed: "yes", hasFile: true }).ok, false);
});

test("รายวิชาที่ติด: เกรดต้องมาจากรายการ · ภาคเรียนรูปแบบ 1/2568 · จำนวนไม่เกินกำหนด", () => {
  assert.equal(normalizeFailedCourses([course({ grade: "D" })]).ok, false);
  for (const grade of ["F", "I", "U"]) assert.equal(normalizeFailedCourses([course({ grade })]).ok, true, grade);
  // ได้ W / ยังไม่ได้ลงทะเบียน = ไม่ติด (SCRUM-184) → กรอกใหม่ไม่ได้
  for (const grade of ["W", "NOT_REGISTERED"]) assert.equal(normalizeFailedCourses([course({ grade })]).ok, false, grade);
  assert.equal(normalizeFailedCourses([course({ term: "/" })]).ok, false); // ยังไม่เลือกเทอม/ปี
  assert.equal(normalizeFailedCourses([course({ term: "1/2568" })], [2569, 2568, 2567]).ok, true);
  assert.equal(normalizeFailedCourses([course({ term: "1/2566" })], [2569, 2568, 2567]).ok, false); // ก่อนเข้าเรียน
  assert.equal(normalizeFailedCourses([course({ term: "2568/1" })]).ok, false);
  assert.equal(normalizeFailedCourses([course({ term: "4/2568" })]).ok, false);
  assert.equal(normalizeFailedCourses([course({ term: "3/2567" })]).ok, true); // 3 = ภาคฤดูร้อน
  assert.equal(normalizeFailedCourses([course({ code: "<b>" })]).ok, false);
  assert.equal(normalizeFailedCourses("not json").ok, false);
  assert.equal(normalizeFailedCourses(Array.from({ length: MAX_FAILED_COURSES + 1 }, () => course())).ok, false);
});

test("ล็อก: แก้ได้จนกว่าจะยื่น Checklist ใบแรก · คนที่ยื่นไปแล้วบันทึกครั้งแรกได้แต่ต้องยืนยัน", () => {
  assert.equal(isCurriculumCheckLocked(null, 0), false);
  assert.equal(isCurriculumCheckLocked({ hasFailed: false }, 0), false); // ยังไม่ยื่น Checklist → แก้ได้
  assert.equal(isCurriculumCheckLocked({ hasFailed: false }, 1), true); // บันทึกแล้ว + ยื่น Checklist แล้ว → ล็อก
  assert.equal(isCurriculumCheckLocked(null, 2), false); // ยื่น Checklist ไปก่อนมีระบบ UP23 → ยังบันทึกครั้งแรกได้
  assert.equal(curriculumNeedsLockConfirm(false, 2), true);
  assert.equal(curriculumNeedsLockConfirm(false, 0), false);
  assert.equal(curriculumNeedsLockConfirm(true, 2), false);
});

test("สรุปสำหรับป้าย 'ติดวิชา N' หน้าอาจารย์ที่ปรึกษา", () => {
  assert.deepEqual(curriculumSummary(null), { done: false, hasFailed: false, failedCount: 0, status: "NOT_CHECKED" });
  assert.deepEqual(curriculumSummary({ hasFailed: false, failedCourses: null }), { done: true, hasFailed: false, failedCount: 0, status: "PASSED" });
  assert.deepEqual(curriculumSummary({ hasFailed: true, failedCourses: [course(), course({ code: "205312" })] }), {
    done: true,
    hasFailed: true,
    failedCount: 2,
    status: "WAITING_ADVISOR",
  });
  assert.equal(curriculumSummary({ hasFailed: true, failedCourses: [course()], allowedAt: new Date() }).status, "ALLOWED");
  // ข้อมูลเสียในฐานข้อมูลไม่ทำให้หน้าเว็บพัง
  assert.deepEqual(storedFailedCourses({ hasFailed: true, failedCourses: [null, { code: 1 }, course()] }), [course()]);
  assert.deepEqual(storedFailedCourses({ hasFailed: true, failedCourses: "x" }), []);
  // เกรดที่เลิกใช้แล้ว ข้อมูลเดิมยังแสดงได้
  assert.equal(gradeLabel("NOT_REGISTERED"), "ยังไม่ได้ลงทะเบียน");
  assert.equal(gradeLabel("W"), "W");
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

test("ปีการศึกษาที่เลือกได้: ปีปัจจุบันถึงปีที่เข้าเรียนตามรหัสนิสิต", () => {
  assert.deepEqual(courseYearOptions("67000000", 2569), [2569, 2568, 2567]);
  assert.deepEqual(courseYearOptions("69000001", 2569), [2569]);
  assert.equal(courseYearOptions("", 2569).length, 8); // ไม่มีรหัส = ย้อนหลัง 8 ปี
  assert.equal(courseYearOptions("99000001", 2569).length, 8); // รหัสอยู่ในอนาคต/ผิดปกติ
});

test("ล็อกเพราะติดวิชา: ล็อกจนกว่าอาจารย์ที่ปรึกษาจะอนุญาต · ไม่ติด / ยังไม่ตรวจ ไม่ใช่การล็อกแบบนี้", () => {
  assert.equal(up23Status(null), "NOT_CHECKED");
  assert.equal(isUp23Blocked(null), false); // ยังไม่ตรวจ ใช้ด่านเดิม (ต้องตรวจก่อน)
  assert.equal(isUp23Blocked({ hasFailed: false }), false);
  assert.equal(isUp23Blocked({ hasFailed: true }), true);
  assert.equal(isUp23Blocked({ hasFailed: true, allowedAt: "2026-12-23T00:00:00.000Z" }), false);
  assert.match(up23BlockedMessage(true), /อาจารย์ที่ปรึกษาอนุญาตก่อน/);
  assert.match(up23BlockedMessage(false), /ติดต่ออาจารย์ประจำวิชา/); // ไม่มีที่ปรึกษา → ให้ตั้งก่อน
});

test("อนุญาต: ต้องติดวิชา ยังไม่เคยอนุญาต และต้องมีเหตุผล", () => {
  assert.ok(up23AllowError(null, "x"));
  assert.ok(up23AllowError({ hasFailed: false }, "x"));
  assert.ok(up23AllowError({ hasFailed: true, allowedAt: new Date() }, "x"));
  assert.ok(up23AllowError({ hasFailed: true }, "   "));
  assert.ok(up23AllowError({ hasFailed: true }, "ก".repeat(501)));
  assert.equal(up23AllowError({ hasFailed: true }, "ลงเรียนซ้ำเทอมหน้า"), null);
});

test("เปิดให้แก้ UP23: ใช้ได้หลังยื่น Checklist แล้ว และเปิดซ้อนไม่ได้", () => {
  const open = { editUnlockedAt: new Date() };
  assert.ok(up23UnlockEditError(null, 1));
  assert.ok(up23UnlockEditError({ hasFailed: false }, 0)); // ไม่ติด + ยังไม่ยื่น Checklist = แก้เองได้อยู่แล้ว
  assert.ok(up23UnlockEditError({ hasFailed: false, ...open }, 1));
  assert.equal(up23UnlockEditError({ hasFailed: false }, 1), null);
  assert.equal(up23UnlockEditError({ hasFailed: true }, 0), null); // ติดวิชา เปิดให้แก้ได้แม้ยังไม่ยื่น Checklist
  assert.equal(isCurriculumCheckLocked({ hasFailed: false, ...open }, 1), false); // เปิดให้แก้ไว้ → ไม่ล็อก
});

test("กันข้ามการอนุญาต: บันทึกว่าติดวิชาแล้วแก้เป็น 'ไม่ติด' เองไม่ได้ แม้ยังไม่ยื่น Checklist", () => {
  assert.equal(isCurriculumCheckLocked({ hasFailed: true }, 0), true);
  assert.equal(isCurriculumCheckLocked({ hasFailed: true, editUnlockedAt: null }, 0), true);
  assert.equal(isCurriculumCheckLocked({ hasFailed: true, editUnlockedAt: new Date() }, 0), false); // ที่ปรึกษาเปิดให้แก้เท่านั้น
  assert.match(up23EditLockedMessage({ hasFailed: true }), /ติดวิชา.*อาจารย์ที่ปรึกษา/);
  assert.match(up23EditLockedMessage({ hasFailed: false }), /ยื่น Checklist/);
});

test("บันทึกใหม่หลังได้รับอนุญาต: รายวิชาเดิม = คงไว้ · รายวิชา/เกรดเปลี่ยน = ล็อกใหม่พร้อมประวัติ · เปลี่ยนเป็นไม่ติด = ล้าง", () => {
  const c = { code: "205311", name: "วิชา ก", grade: "F" as const, term: "1/2568" };
  const allow = { action: "ALLOW", at: "2026-12-23T00:00:00.000Z", by: "อ.ก", reason: "ok" };
  const prev = { hasFailed: true, failedCourses: [c], allowedAt: new Date(), reviewLog: [allow] };
  const now = new Date("2026-12-24T00:00:00.000Z");

  assert.deepEqual(up23ReviewAfterSave(null, { hasFailed: true, courses: [c] }, now), { keepAllowed: false });
  assert.deepEqual(up23ReviewAfterSave({ ...prev, allowedAt: null }, { hasFailed: true, courses: [c] }, now), { keepAllowed: false });
  assert.deepEqual(up23ReviewAfterSave(prev, { hasFailed: true, courses: [{ ...c, name: "แก้ชื่อ" }] }, now), { keepAllowed: true });

  // เปลี่ยนเป็นไม่ติด = เก็บรายวิชาเดิมไว้ในประวัติ แม้ไม่เคยได้รับอนุญาต
  for (const p of [prev, { ...prev, allowedAt: null }]) {
    const passed = up23ReviewAfterSave(p, { hasFailed: false, courses: [] }, now);
    assert.equal(passed.keepAllowed, false);
    assert.deepEqual(passed.reviewLog?.map((e) => e.action), ["ALLOW", "CHANGED_TO_PASSED"]);
    assert.match(passed.reviewLog?.[1].courses || "", /205311/);
  }

  const changed = up23ReviewAfterSave(prev, { hasFailed: true, courses: [c, { ...c, code: "205312" }] }, now);
  assert.equal(changed.keepAllowed, false);
  assert.deepEqual(changed.reviewLog?.map((e) => e.action), ["ALLOW", "RELOCK"]);
  assert.match(changed.reviewLog?.[1].courses || "", /205312/);

  // ลบวิชาออกบางวิชา = รายวิชาเปลี่ยน → พิจารณาใหม่
  const two = { ...prev, failedCourses: [c, { ...c, code: "205312" }] };
  assert.equal(up23ReviewAfterSave(two, { hasFailed: true, courses: [c] }, now).keepAllowed, false);

  assert.deepEqual(up23ReviewLog("เสีย"), []);
  assert.deepEqual(up23ReviewLog([null, 1, allow]), [allow]);
});

test("UP23 หน้าอาจารย์ที่ปรึกษา: รอพิจารณามาก่อน (รอนานสุดก่อน) ที่เหลือเรียงตามรหัส", () => {
  const row = (studentCode: string, status: any, updatedAt: string | null) => ({ status, student: { studentCode }, check: updatedAt ? { updatedAt } : null });
  const rows = [
    row("67000004", "NOT_CHECKED", null),
    row("67000003", "WAITING_ADVISOR", "2026-12-20T00:00:00Z"),
    row("67000001", "PASSED", "2026-12-01T00:00:00Z"),
    row("67000002", "WAITING_ADVISOR", "2026-12-22T00:00:00Z"),
  ];
  assert.deepEqual(sortUp23Rows(rows).map((r) => r.student.studentCode), ["67000003", "67000002", "67000001", "67000004"]);
  assert.equal(rows[0].student.studentCode, "67000004"); // ไม่แก้ array เดิม
});

test("UP23 เดิมแจ้งว่าติดแล้วแก้เป็นไม่ติด: ขึ้นป้ายให้ตรวจไฟล์", () => {
  const log = [{ action: "UNLOCK_EDIT", at: "", by: "" }, { action: "CHANGED_TO_PASSED", at: "", by: "นิสิต" }];
  assert.equal(up23ChangedToPassed({ hasFailed: false, reviewLog: log }), true);
  assert.equal(up23ChangedToPassed({ hasFailed: true, reviewLog: log }), false);
  assert.equal(up23ChangedToPassed({ hasFailed: false, reviewLog: [] }), false);
  assert.equal(up23ChangedToPassed(null), false);
});
