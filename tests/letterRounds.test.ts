import { test } from "node:test";
import assert from "node:assert/strict";
import {
  batchRoundOf,
  dispatchDueDate,
  nextInternStart,
  requestRoundOf,
  resolveSendRound,
  roundCalendarRows,
  roundsByTerm,
  spanText,
  studentRoundText,
  suggestedDispatch,
  toRoundRows,
  validateTermRounds,
  type TermRounds,
} from "../src/utils/letterRounds";
import { findAppendableBatch } from "../src/utils/letterBatches";
import { mergeCalendar, withLetterRounds, type CalendarViewItem } from "../src/utils/facultyCalendar";
import type { LetterBatch } from "../src/utils/superAdminStore";

const T: TermRounds = {
  term: "2/2569",
  request: [{ start: "2027-01-05", end: "2027-01-09" }, { start: "2027-01-19", end: "2027-01-23" }],
  dispatch: { start: "2027-02-08", end: "2027-02-12" },
};

test("วันที่กดออกบอกรอบ · นอกช่วงได้รอบที่แนะนำ · ไม่ตั้งรอบ = null", () => {
  assert.deepEqual(requestRoundOf(T, "2027-01-05"), { roundNo: 1, outside: false });
  assert.deepEqual(requestRoundOf(T, "2027-01-09"), { roundNo: 1, outside: false });
  assert.deepEqual(requestRoundOf(T, "2027-01-23"), { roundNo: 2, outside: false });
  assert.deepEqual(requestRoundOf(T, "2027-01-04"), { roundNo: 1, outside: true });
  assert.deepEqual(requestRoundOf(T, "2027-01-10"), { roundNo: 2, outside: true });
  assert.deepEqual(requestRoundOf(T, "2027-01-24"), { roundNo: 2, outside: true });
  assert.equal(requestRoundOf({ ...T, request: [null, null] }, "2027-01-05"), null);
  assert.equal(requestRoundOf(null, "2027-01-05"), null);
});

test("นอกช่วงต้องให้เจ้าหน้าที่เลือกรอบ · ในช่วงใช้รอบของวันนั้น ไม่สนค่าที่ส่งมา", () => {
  assert.deepEqual(resolveSendRound([T], "2027-01-06", 2), { roundNo: 1, needChoice: false, suggested: 1 });
  assert.deepEqual(resolveSendRound([T], "2027-01-12"), { roundNo: null, needChoice: true, suggested: 2 });
  assert.deepEqual(resolveSendRound([T], "2027-01-12", 3), { roundNo: null, needChoice: true, suggested: 2 });
  assert.deepEqual(resolveSendRound([T], "2027-01-12", 1), { roundNo: 1, needChoice: false, suggested: 2 });
  assert.deepEqual(resolveSendRound([null, undefined], "2027-01-12"), { roundNo: null, needChoice: false, suggested: null });
  // หลายเทอมที่วันนี้อยู่คนละรอบ → ต้องเลือก
  const other: TermRounds = { term: "1/2570", request: [{ start: "2027-01-19", end: "2027-01-30" }, null], dispatch: null };
  assert.equal(resolveSendRound([T, other], "2027-01-20").needChoice, true);
});

const batch = (o: Partial<LetterBatch>): LetterBatch => ({
  batchId: "REQ-1", type: "REQUEST", companyName: "บริษัท ก", docNo: "อว 1", letterDate: "2027-01-06", signatureSnapshot: "", issuedAt: "2027-01-06T03:00:00Z",
  students: [{ studentId: 1, studentCode: "67000001", nameTh: "ก", major: "SE", position: "-", phone: "-", companyAddress: "", internStartDate: "2027-03-01" } as any],
  ...o,
});
const roundOf = (b: LetterBatch) => batchRoundOf(b, T);

test("รอบเดียวกันเพิ่มชื่อลงฉบับเดิม · คนละรอบไม่ได้ · ฉบับเก่าเทียบจากวันที่ในหนังสือ", () => {
  const find = (b: LetterBatch, sendRound: number | null, type: "REQUEST" | "DISPATCH" = "REQUEST") =>
    findAppendableBatch({ x: b }, type, "บริษัท ก", "2027-03-01", { sendRound, roundOf })?.batchId ?? null;
  assert.equal(find(batch({ sendRound: 1 }), 1), "REQ-1");
  assert.equal(find(batch({ sendRound: 1 }), 2), null);
  assert.equal(find(batch({}), 1), "REQ-1");
  assert.equal(find(batch({}), 2), null);
  assert.equal(find(batch({ letterDate: "2027-01-20" }), 2), "REQ-1");
  assert.equal(find(batch({ sendRound: 1 }), null), "REQ-1", "เทอมที่ยังไม่ตั้งรอบใช้กฎเดิม");
  assert.equal(find(batch({ type: "DISPATCH", letterDate: "2027-02-09" }), 1, "DISPATCH"), "REQ-1", "หนังสือส่งตัวไม่แยกรอบ");
});

test("ฟอร์ม: ลำดับวันและช่องที่ขาด", () => {
  const bad = (body: any) => ("error" in validateTermRounds(body) ? (validateTermRounds(body) as any).error : "");
  assert.match(bad({ term: "x" }), /เลือกเทอม/);
  assert.match(bad({ term: "2/2569", request: [{ start: "2027-01-05" }] }), /ทั้งวันเริ่มและวันสุดท้าย/);
  assert.match(bad({ term: "2/2569", request: [{ start: "2027-02-31", end: "2027-03-01" }] }), /ไม่ถูกต้อง/);
  assert.match(bad({ term: "2/2569", request: [{ start: "2027-01-09", end: "2027-01-05" }] }), /ก่อนวันเริ่ม/);
  assert.match(bad({ term: "2/2569", request: [null, { start: "2027-01-05", end: "2027-01-06" }] }), /รอบที่ 1 ก่อน/);
  assert.match(bad({ term: "2/2569", request: [T.request[0], { start: "2027-01-09", end: "2027-01-12" }] }), /หลังรอบที่ 1 จบ/);
  const ok = validateTermRounds({ ...T });
  assert.ok("data" in ok);
  assert.deepEqual(roundsByTerm(toRoundRows((ok as any).data)).get("2/2569"), T);
  assert.equal(toRoundRows({ term: "2/2569", request: [null, null], dispatch: null }).length, 0);
});

test("ข้อความให้นิสิต", () => {
  assert.equal(spanText(T.request[0]!), "5 – 9 ม.ค. 2570");
  assert.equal(spanText({ start: "2026-12-28", end: "2027-01-08" }), "28 ธ.ค. 2569 – 8 ม.ค. 2570");
  assert.equal(spanText({ start: "2027-01-28", end: "2027-02-02" }), "28 ม.ค. – 2 ก.พ. 2570");
  assert.match(studentRoundText(T, "REQUEST", "2027-01-01"), /รอบที่ 1 ช่วง 5 – 9 ม.ค. 2570 · ถ้าไม่ทัน รอรอบที่ 2/);
  assert.match(studentRoundText(T, "REQUEST", "2027-01-12"), /^คณะออกหนังสือรอบที่ 2/);
  assert.match(studentRoundText(T, "REQUEST", "2027-01-24"), /ติดต่อห้องสำนักงานคณะ/);
  assert.match(studentRoundText({ ...T, request: [T.request[0], null] }, "REQUEST", "2027-01-24"), /รอเจ้าหน้าที่แจ้ง/);
  assert.match(studentRoundText(T, "DISPATCH", "2027-01-24"), /หนังสือส่งตัวช่วง 8 – 12 ก.พ. 2570/);
  assert.equal(studentRoundText(null, "REQUEST", "2027-01-24"), "");
  assert.equal(dispatchDueDate("2027-03-01"), "2027-02-15");
  assert.equal(dispatchDueDate(""), "");
  // เติมวันส่งตัวให้: 1 สัปดาห์ที่จบก่อนเริ่มฝึก 2 สัปดาห์ · เลยวันนั้นแล้วไม่เติม
  assert.deepEqual(suggestedDispatch("2027-06-14", "2026-12-28"), { start: "2027-05-25", end: "2027-05-31" });
  assert.deepEqual(suggestedDispatch("2027-06-14", "2027-05-31"), { start: "2027-05-25", end: "2027-05-31" });
  assert.equal(suggestedDispatch("2027-06-14", "2027-06-01"), null);
  assert.equal(suggestedDispatch("", "2026-12-28"), null);
  assert.equal(nextInternStart(["2026-11-02", "2027-04-01", ""], "2026-12-28"), "2027-04-01");
  assert.equal(nextInternStart(["2026-11-02", "2026-11-09"], "2026-12-28"), "2026-11-09");
  assert.equal(nextInternStart([], "2026-12-28"), "");
});

test("ปฏิทิน: แสดงรอบส่งหนังสือ และไม่ซ้ำกับรายการที่เจ้าหน้าที่พิมพ์เอง", () => {
  const typed: CalendarViewItem = { id: 9, start: "2027-01-05", end: "2027-01-09", title: "ออกหนังสือรอบแรก", owners: ["STAFF"], target: "", note: "", kind: "OTHER", scope: "" };
  const rows = withLetterRounds(mergeCalendar([typed], []), roundCalendarRows(T));
  assert.deepEqual(rows.map((r) => r.title), ["ออกหนังสือรอบแรก", "คณะออกหนังสือขอความอนุเคราะห์ รอบที่ 2", "คณะออกหนังสือส่งตัว"]);
  assert.equal(withLetterRounds([typed], roundCalendarRows(null)).length, 1);
});
