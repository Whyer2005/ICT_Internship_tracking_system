import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parseYmd } from "../src/utils/internshipWindowRules";
import { completedSteps, computeStepDeadlines } from "../src/utils/stepDeadlines";

const win = {
  closeDate: parseYmd("2026-07-31"),
  requestLetterDeadline: parseYmd("2026-08-15"),
  interviewDeadline: null,
  acceptanceDeadline: parseYmd("2026-10-15"),
};

describe("completedSteps — ฝึกงาน", () => {
  test("ยังไม่ยื่นอะไร", () => {
    assert.deepEqual(completedSteps({}), { checklist: false, request_letter: false, interview: false, acceptance: false });
  });
  test("ยื่น Checklist แล้ว", () => {
    const r = completedSteps({ companies: [{ checklistStatus: "PENDING" }] });
    assert.equal(r.checklist, true);
    assert.equal(r.request_letter, false);
  });
  test("ออกหนังสือขอความอนุเคราะห์แล้ว", () => {
    const r = completedSteps({ companies: [{ checklistStatus: "APPROVED" }], docWorkflow: { requestLetterIssued: true } });
    assert.equal(r.request_letter, true);
    assert.equal(r.interview, false);
  });
  test("สัมภาษณ์ผ่าน = ขั้นก่อนหน้าเสร็จหมด", () => {
    const r = completedSteps({ companies: [{ checklistStatus: "APPROVED", submission: { status: "INTERVIEW_PASSED" } }] });
    assert.deepEqual(r, { checklist: true, request_letter: true, interview: true, acceptance: false });
  });
  test("Checklist ถูก REJECTED หมด = ยังไม่ยื่น", () => {
    assert.equal(completedSteps({ companies: [{ checklistStatus: "REJECTED" }] }).checklist, false);
  });
  test("มี REJECTED ปน PENDING = ยื่นแล้ว", () => {
    const r = completedSteps({ companies: [{ checklistStatus: "REJECTED" }, { checklistStatus: "PENDING" }] });
    assert.equal(r.checklist, true);
  });
  test("สัมภาษณ์แล้วรอผล (INTERVIEWED_PENDING) = สัมภาษณ์เสร็จ", () => {
    const r = completedSteps({ companies: [{ checklistStatus: "APPROVED", submission: { status: "INTERVIEWED_PENDING" } }] });
    assert.deepEqual(r, { checklist: true, request_letter: true, interview: true, acceptance: false });
  });
  test("ไม่มี Deadline สัมภาษณ์ — ค่า interviewDeadline เดิมในรอบถูกข้าม", () => {
    const w = { ...win, interviewDeadline: parseYmd("2026-09-01") };
    const steps = computeStepDeadlines(w, {}, "2026-09-10");
    assert.equal(steps.some((s) => s.key === "interview"), false);
  });
  test("อัปโหลดแบบตอบรับ / สถานที่ฝึกอนุมัติ = ครบทุกขั้น", () => {
    assert.equal(completedSteps({ docWorkflow: { companyResponseSubmittedByStudent: true } }).acceptance, true);
    assert.equal(completedSteps({ placementApproved: true }).acceptance, true);
  });
});

describe("completedSteps — สหกิจ", () => {
  test("ส่งใบสมัครแล้ว = ยื่นแล้ว", () => {
    const r = completedSteps({ coopApplications: [{ status: "SUBMITTED", docStep: "NONE" }] });
    assert.deepEqual(r, { checklist: true, request_letter: false, interview: false, acceptance: false });
  });
  test("ได้รับแบบตอบรับ = ครบ", () => {
    assert.equal(completedSteps({ coopApplications: [{ status: "ACCEPTED", docStep: "ACCEPTANCE_FORM" }] }).acceptance, true);
  });
  test("ใบที่จบแล้วไม่นับ → ใช้ข้อมูลฝึกงาน", () => {
    assert.equal(completedSteps({ coopApplications: [{ status: "REJECTED", docStep: "NONE" }] }).checklist, false);
  });
});

describe("computeStepDeadlines", () => {
  test("แสดงเฉพาะขั้นที่กำหนดวัน + คำนวณวันเหลือ/เลยกำหนด", () => {
    const steps = computeStepDeadlines(win, { companies: [{ checklistStatus: "PENDING" }] }, "2026-08-20");
    // วันออกหนังสือเป็นรอบส่งหนังสือของเจ้าหน้าที่แล้ว ไม่ใช่สิ่งที่นิสิตต้องส่ง (SCRUM-140)
    assert.deepEqual(steps.map((s) => s.key), ["checklist", "acceptance"]);
    const [ckl, acc] = steps;
    assert.equal(ckl.done, true);
    assert.equal(ckl.overdue, false);
    assert.equal(acc.daysLeft, 56);
    assert.equal(acc.overdue, false);
    assert.equal(computeStepDeadlines(win, {}, "2026-10-20")[1].overdue, true);
  });
  test("วันครบกำหนด = ยังไม่เลย", () => {
    const [, acc] = computeStepDeadlines(win, {}, "2026-10-15");
    assert.equal(acc.daysLeft, 0);
    assert.equal(acc.overdue, false);
  });
  test("ไม่มีรอบ = ว่าง", () => {
    assert.deepEqual(computeStepDeadlines(null, {}), []);
  });
});
