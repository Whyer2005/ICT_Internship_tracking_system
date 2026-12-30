import { test } from "node:test";
import assert from "node:assert/strict";
import { letterWaitStart, silentBlockReason, silentCompanyOf } from "../src/utils/silentCompany";
import { acceptanceLockOf } from "../src/utils/acceptanceDeadline";
import { requestRangeFor, type TermRounds } from "../src/utils/letterRounds";
import { parseYmd } from "../src/utils/internshipWindowRules";

const company = (submission: any = null) => ({ name: "บริษัท ก", checklistStatus: "APPROVED", submission });
const wf = (o: any = {}) => ({ companyName: "บริษัท ก", requestLetterIssued: true, companyResponseStatus: "WAITING_RESPONSE", requestLetterDate: "2026-12-01", ...o });

test("ครบ 14 วันนับจากวันออกหนังสือ จึงเลือกหาที่ใหม่ได้", () => {
  const before = silentCompanyOf(company(), wf(), "2026-12-14")!;
  assert.deepEqual([before.days, before.due, before.dueDate], [13, false, "2026-12-15"]);
  assert.match(silentBlockReason(before), /15 ธ\.ค\. 2569/);
  const after = silentCompanyOf(company(), wf(), "2026-12-15")!;
  assert.equal(after.due, true);
  assert.equal(silentBlockReason(after), "");
});

test("เพิ่มชื่อลงฉบับเดิมทีหลัง = นับจากวันที่เพิ่มชื่อ", () => {
  const w = wf({ requestLetterAddedAt: "2026-12-10" });
  assert.equal(letterWaitStart(w), "2026-12-10");
  assert.equal(silentCompanyOf(company(), w, "2026-12-15")!.due, false);
  assert.equal(silentCompanyOf(company(), w, "2026-12-24")!.due, true);
});

test("บริษัทตอบแล้ว / ได้วันนัด / มีผลสัมภาษณ์ / หนังสือของบริษัทอื่น = ไม่เข้าเงื่อนไข", () => {
  const on = "2026-12-28";
  assert.equal(silentCompanyOf(company({ status: "SUBMITTED_WAITING", interviewAt: "2027-01-05T03:00:00Z" }), wf(), on), null);
  assert.equal(silentCompanyOf(company({ status: "INTERVIEW_PASSED" }), wf(), on), null);
  assert.equal(silentCompanyOf(company({ status: "INTERVIEW_FAILED_REAPPLIED" }), wf(), on), null);
  assert.equal(silentCompanyOf(company(), wf({ companyResponseStatus: "WAITING_ADVISOR_APPROVAL" }), on), null);
  assert.equal(silentCompanyOf(company(), wf({ advisorAcceptanceStatus: "RETURNED" }), on), null);
  assert.equal(silentCompanyOf(company(), wf({ companyResponseStatus: "ACCEPTED" }), on), null);
  assert.equal(silentCompanyOf(company(), wf({ requestLetterIssued: false }), on), null);
  assert.equal(silentCompanyOf(company(), wf({ companyName: "บริษัท ข" }), on), null);
  assert.equal(silentCompanyOf(null, wf(), on), null);
  assert.notEqual(silentBlockReason(null), "");
});

test("เลือกรอต่อแล้วยังเปลี่ยนใจได้", () => {
  const s = silentCompanyOf(company(), wf({ silentWaitAt: "2026-12-20T02:00:00Z" }), "2026-12-28")!;
  assert.equal(s.waitedAt, "2026-12-20T02:00:00Z");
  assert.equal(silentBlockReason(s), "");
});

test("วันสุดท้ายส่งแบบตอบรับ: วันสุดท้ายยังส่งได้ · เลยแล้วล็อก · ส่งกลับให้แก้ยังแก้ได้ · ไม่ตั้งวันไม่ล็อก", () => {
  const w = { acceptanceDeadline: parseYmd("2027-01-15") };
  assert.equal(acceptanceLockOf(w, {}, "2027-01-15").locked, false);
  const late = acceptanceLockOf(w, {}, "2027-01-16");
  assert.equal(late.locked, true);
  assert.match(late.message, /15 ม\.ค\. 2570.*ห้องสำนักงาน/);
  assert.equal(acceptanceLockOf(w, { advisorAcceptanceStatus: "RETURNED" }, "2027-01-16").locked, false);
  assert.equal(acceptanceLockOf({ acceptanceDeadline: null }, {}, "2027-01-16").locked, false);
  assert.equal(acceptanceLockOf(null, null, "2027-01-16").locked, false);
});

test("กำหนดการหนังสือในหน้าภาพรวม: พ้นรอบ 1 แล้วใช้รอบ 2", () => {
  const t: TermRounds = { term: "2/2569", request: [{ start: "2027-01-05", end: "2027-01-09" }, { start: "2027-01-19", end: "2027-01-23" }], dispatch: null };
  assert.equal(requestRangeFor(t, "2027-01-09")!.end, "2027-01-09");
  assert.equal(requestRangeFor(t, "2027-01-10")!.end, "2027-01-23");
  assert.equal(requestRangeFor({ ...t, request: [t.request[0], null] }, "2027-01-10")!.end, "2027-01-09");
  assert.equal(requestRangeFor(null, "2027-01-10"), null);
});
