import test from "node:test";
import assert from "node:assert/strict";
import {
  bestInterviewView,
  interviewContextFor,
  interviewText,
  interviewViewOf,
  interviewWaitDays,
  maxInterviewYmd,
  parseInterviewChange,
  withInterview,
} from "../src/utils/interviewStatus";

const NOW = new Date("2026-12-25T05:00:00.000Z"); // 25 ธ.ค. เที่ยง
const key = (sub: any, ctx: any = {}) => interviewViewOf(sub, { now: NOW, ...ctx }).key;

test("4 สถานะ: ออกหนังสือ = รอนัด · มีวัน = รอสัมภาษณ์ · ผ่าน · ไม่ผ่าน", () => {
  assert.equal(key(null), "NONE");
  assert.equal(key({ status: "NOT_SUBMITTED" }, { letterIssued: true }), "WAIT_SCHEDULE");
  assert.equal(key({ status: "SUBMITTED_WAITING" }), "WAIT_SCHEDULE"); // นิสิตติดต่อบริษัทเองก่อนออกหนังสือ
  assert.equal(key({ status: "SUBMITTED_WAITING", interviewAt: "2027-01-05T03:00:00Z" }), "SCHEDULED");
  assert.equal(key({ status: "INTERVIEW_PASSED" }, { letterIssued: true }), "PASSED");
  assert.equal(key({ status: "INTERVIEW_FAILED_REAPPLIED", interviewAt: "2026-12-20T03:00:00Z" }), "FAILED");
});

test("พ้นวันนัด = เตือนรอแจ้งผล (รวมข้อมูลเดิม 'สัมภาษณ์แล้ว รอผล')", () => {
  const past = interviewViewOf({ status: "SUBMITTED_WAITING", interviewAt: "2026-12-24T03:00:00Z" }, { now: NOW });
  assert.deepEqual([past.key, past.overdue, past.note], ["SCHEDULED", true, "เลยวันสัมภาษณ์แล้ว รอแจ้งผล"]);
  assert.equal(interviewViewOf({ status: "SUBMITTED_WAITING", interviewAt: "2026-12-25T06:00:00Z" }, { now: NOW }).overdue, false); // วันนี้บ่ายโมง
  const old = interviewViewOf({ status: "INTERVIEWED_PENDING" }, { now: NOW });
  assert.deepEqual([old.key, old.overdue, old.at], ["SCHEDULED", true, null]);
});

test("ได้แบบตอบรับแล้ว = หลุดจากรอนัด · เจ้าหน้าที่ยืนยันรับ = ผ่าน", () => {
  assert.equal(key({ status: "NOT_SUBMITTED" }, { letterIssued: true, responded: true }), "RESPONDED");
  assert.equal(key({ status: "NOT_SUBMITTED" }, { letterIssued: true, accepted: true }), "PASSED");
  const wf = { companyName: "บริษัท เอ", requestLetterIssued: true, companyResponseStatus: "WAITING_RESPONSE" };
  assert.deepEqual(interviewContextFor("บริษัทเอ", wf), { letterIssued: true, accepted: false, responded: false });
  assert.deepEqual(interviewContextFor("บริษัท บี", wf), {}); // หนังสือของอีกบริษัท
  assert.equal(interviewContextFor("บริษัท เอ", { ...wf, companyResponseStatus: "ADVISOR_APPROVED" }).responded, true);
  assert.equal(interviewContextFor("บริษัท เอ", { ...wf, advisorAcceptanceStatus: "RETURNED" }).responded, true);
});

test("แนบให้เฉพาะบริษัทที่ Checklist ผ่าน · เลือกสถานะที่ไปไกลสุด", () => {
  const wf = { companyName: "เอ", requestLetterIssued: true, companyResponseStatus: "WAITING_RESPONSE" };
  const companies = [
    { name: "บี", checklistStatus: "PENDING", submission: null },
    { name: "ซี", checklistStatus: "APPROVED", submission: { status: "INTERVIEW_FAILED_REAPPLIED" } },
    { name: "เอ", checklistStatus: "APPROVED", submission: { status: "NOT_SUBMITTED" } },
  ];
  assert.deepEqual(withInterview(companies, wf, NOW).map((c) => c.interview?.key ?? null), [null, "FAILED", "WAIT_SCHEDULE"]);
  assert.equal(bestInterviewView(companies, wf, NOW).key, "WAIT_SCHEDULE");
  assert.equal(bestInterviewView([], null, NOW).key, "NONE");
  assert.match(interviewText(interviewViewOf({ status: "SUBMITTED_WAITING", interviewAt: "2027-01-05T03:00:00Z" }, { now: NOW })), /^รอสัมภาษณ์ 5 ม\.ค\. 2570.*10:00$/);
});

test("รอนัดมากี่วัน นับจากวันที่ในหนังสือ", () => {
  const wait = interviewViewOf({ status: "NOT_SUBMITTED" }, { letterIssued: true, now: NOW });
  assert.equal(interviewWaitDays(wait, "2026-12-11", "2026-12-25"), 14);
  assert.equal(interviewWaitDays(wait, "2026-12-30", "2026-12-25"), 0); // ลงวันที่ล่วงหน้า
  assert.equal(interviewWaitDays(wait, "", "2026-12-25"), null);
  assert.equal(interviewWaitDays(interviewViewOf({ status: "INTERVIEW_PASSED" }), "2026-12-11", "2026-12-25"), null);
});

test("นิสิตเปลี่ยนสถานะ: รอสัมภาษณ์ต้องมีวัน · รอนัด = ล้างวัน · ผล = คงวันเดิม", () => {
  const p = (b: any) => parseInterviewChange(b, "2026-12-25") as any;
  assert.deepEqual(p({ interview: "WAIT_SCHEDULE", date: "2026-12-28" }).data, { status: "SUBMITTED_WAITING", interviewAt: null });
  assert.deepEqual(p({ interview: "PASSED" }).data, { status: "INTERVIEW_PASSED" });
  assert.deepEqual(p({ interview: "FAILED" }).data, { status: "INTERVIEW_FAILED_REAPPLIED" });
  assert.equal(p({ interview: "SCHEDULED", date: "2026-12-28", time: "13:30" }).data.interviewAt.toISOString(), "2026-12-28T06:30:00.000Z");
  assert.equal(p({ date: "2026-12-28" }).data.status, "SUBMITTED_WAITING"); // ใส่แค่วัน
  assert.match(p({ interview: "SCHEDULED" }).error, /เลือกวันสัมภาษณ์/);
  assert.match(p({ interview: "INTERVIEWED_PENDING" }).error, /ไม่ถูกต้อง/); // ค่าเดิมเลือกไม่ได้แล้ว
  assert.match(p({}).error, /ไม่ถูกต้อง/);
  assert.match(p({ date: "2026-12-24" }).error, /ตั้งแต่วันนี้/);
  assert.match(p({ date: "2027-01-26" }).error, /1 เดือน/);
  assert.match(p({ date: "2027-02-31" }).error, /รูปแบบวันที่/);
  assert.match(p({ date: "2026-12-28", time: "24:00" }).error, /เวลา/);
  assert.equal(maxInterviewYmd("2027-01-31"), "2027-02-28");
  assert.equal(maxInterviewYmd("2026-12-25"), "2027-01-25");
});
