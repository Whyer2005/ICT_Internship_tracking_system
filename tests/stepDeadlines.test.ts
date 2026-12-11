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
  test("สัมภาษณ์รอผล + เลยกำหนดสัมภาษณ์ = ไม่ overdue", () => {
    const w = { ...win, interviewDeadline: parseYmd("2026-09-01") };
    const steps = computeStepDeadlines(
      w,
      { companies: [{ checklistStatus: "APPROVED", submission: { status: "INTERVIEWED_PENDING" } }] },
      "2026-09-10",
    );
    const iv = steps.find((s) => s.key === "interview")!;
    assert.equal(iv.done, true);
    assert.equal(iv.overdue, false);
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
    assert.deepEqual(steps.map((s) => s.key), ["checklist", "request_letter", "acceptance"]);
    const [ckl, letter, acc] = steps;
    assert.equal(ckl.done, true);
    assert.equal(ckl.overdue, false);
    assert.equal(letter.daysLeft, -5);
    assert.equal(letter.overdue, true);
    assert.equal(acc.daysLeft, 56);
    assert.equal(acc.overdue, false);
  });
  test("วันครบกำหนด = ยังไม่เลย", () => {
    const [, letter] = computeStepDeadlines(win, {}, "2026-08-15");
    assert.equal(letter.daysLeft, 0);
    assert.equal(letter.overdue, false);
  });
  test("ไม่มีรอบ = ว่าง", () => {
    assert.deepEqual(computeStepDeadlines(null, {}), []);
  });
});
