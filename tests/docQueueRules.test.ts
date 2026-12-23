import test from "node:test";
import assert from "node:assert/strict";
import "../src/client/components/doc_queue_rules";

const R = (globalThis as any).DocQueueRules;
const item = (over: Record<string, unknown> = {}) => ({ companyName: "google", checklistStatus: "APPROVED", companyResponseStatus: "NOT_SENT", ...over });
const READY = item();
const REVIEWING = item({ checklistStatus: "PENDING" });
const SENT = item({ requestLetterIssued: true, companyResponseStatus: "WAITING_RESPONSE" });
const CONFIRM = item({ requestLetterIssued: true, companyResponseStatus: "ADVISOR_APPROVED" });
const ACCEPTED = item({ requestLetterIssued: true, companyResponseStatus: "ACCEPTED" });
const DONE = item({ requestLetterIssued: true, companyResponseStatus: "ACCEPTED", dispatchLetterIssued: true });
const NONE = item({ companyName: "ยังไม่ยื่นบริษัท" });

test("กลุ่มงาน: เฉพาะที่เจ้าหน้าที่ทำได้ตอนนี้ = ACTION (รวมรอยืนยันแบบตอบรับ)", () => {
  assert.deepEqual([READY, CONFIRM, ACCEPTED].map(R.bucketOf), ["ACTION", "ACTION", "ACTION"]);
  assert.equal(R.stageOf(CONFIRM), "CONFIRM_RESPONSE");
  assert.deepEqual([REVIEWING, SENT, { ...SENT, companyResponseStatus: "WAITING_ADVISOR_APPROVAL" }].map(R.bucketOf), ["WAITING", "WAITING", "WAITING"]);
  assert.deepEqual([DONE, NONE].map(R.bucketOf), ["DONE", "NONE"]);
});

test("กลุ่มงาน: ติด UP23 / ชั่วโมงไม่ครบ = BLOCKED เฉพาะขั้นที่ต้องออกหนังสือ", () => {
  assert.equal(R.bucketOf({ ...READY, up23Blocked: "ติดวิชา" }), "BLOCKED");
  assert.equal(R.bucketOf({ ...ACCEPTED, up23Blocked: "ติดวิชา" }), "BLOCKED");
  assert.equal(R.bucketOf({ ...ACCEPTED, hoursShortfall: "ขาด Soft 2 ชม." }), "BLOCKED");
  assert.equal(R.bucketOf({ ...READY, hoursShortfall: "ขาด Soft 2 ชม." }), "ACTION"); // หนังสือขอความอนุเคราะห์ไม่ดูชั่วโมง
  assert.equal(R.bucketOf({ ...REVIEWING, up23Blocked: "ติดวิชา" }), "WAITING");
  assert.equal(R.bucketOf({ ...DONE, up23Blocked: "ติดวิชา" }), "DONE");
});

test("บริษัทที่มีหลายสถานะ = ใช้กลุ่มที่เร่งด่วนที่สุด และเวลาของคนที่รอนานที่สุดในกลุ่มนั้น", () => {
  const old = "2026-12-01T03:00:00.000Z";
  const info = R.groupInfo([DONE, { ...REVIEWING, checklistSubmittedAt: "2026-11-01" }, { ...READY, checklistReviewedAt: "2026-12-10" }, { ...READY, checklistReviewedAt: old }]);
  assert.deepEqual(info, { bucket: "ACTION", since: new Date(old).getTime() });
  assert.equal(R.groupInfo([DONE, SENT]).bucket, "WAITING");
  assert.deepEqual(R.groupInfo([DONE]), { bucket: "DONE", since: 0 });
});

test("เรียง: งานที่ต้องทำก่อน → รอนานก่อน · ไม่ทราบวันที่ท้ายกลุ่ม · เสร็จล่าสุดก่อน · ยังไม่ยื่นท้ายสุดเสมอ", () => {
  const g = (name: string, items: any[], province = "") => ({ name, province, items });
  const groups = [
    g("none", [NONE, NONE, NONE, NONE]),
    g("done-old", [{ ...DONE, dispatchLetterDate: "2026-11-01" }]),
    g("done-new", [{ ...DONE, dispatchLetterDate: "2026-12-01" }]),
    g("wait", [SENT, DONE, DONE]),
    g("blocked", [{ ...READY, up23Blocked: "x" }]),
    g("act-nodate", [READY, READY]),
    g("act-new", [{ ...READY, checklistReviewedAt: "2026-12-20" }]),
    g("act-old", [{ ...CONFIRM, advisorAcceptanceReviewedAt: "2026-12-05" }]),
  ];
  const names = (mode: string) => R.sortGroups(groups, mode).map((x: any) => x.name);
  assert.deepEqual(names("WORK"), ["act-old", "act-new", "act-nodate", "blocked", "wait", "done-new", "done-old", "none"]);
  assert.deepEqual(names("COUNT").slice(0, 2), ["wait", "act-nodate"]);
  assert.equal(names("COUNT").at(-1), "none");
  const same = [g("ข", [READY]), g("google", [READY], "เชียงใหม่"), g("ก", [DONE]), g("google", [DONE, DONE], "กรุงเทพมหานคร")];
  assert.deepEqual(R.sortGroups(same, "NAME").filter((x: any) => x.name === "google").map((x: any) => x.province), ["กรุงเทพมหานคร", "เชียงใหม่"]);
  const thai = R.sortGroups(same, "NAME").map((x: any) => x.name);
  assert.ok(thai.indexOf("ก") < thai.indexOf("ข"));
});

test("จำนวนวันที่รอ นับตามวันในปฏิทิน", () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
  assert.equal(R.daysWaiting(at(22, 23), at(23, 1)), 1);
  assert.equal(R.daysWaiting(at(23, 1), at(23, 23)), 0);
  assert.equal(R.daysWaiting(0, at(23, 1)), 0);
});
