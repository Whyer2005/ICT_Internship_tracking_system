import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTrainingDeadline, thaiShortDate, trainingDeadlineLockedMessage } from "../src/utils/trainingDeadline";
import { windowDateOrderError } from "../src/utils/internshipWindowRules";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

test("ผูกรอบแล้ว = ใช้วันปิดของรอบนั้น · วันปิดยังยื่นได้ · เลยวันปิด = ล็อก (SCRUM-167)", () => {
  const w = { id: 1, trainingDeadline: d("2027-03-15") };
  assert.deepEqual(resolveTrainingDeadline({ boundWindow: w, today: "2027-03-10" }), { deadline: "2027-03-15", locked: false, daysLeft: 5 });
  assert.deepEqual(resolveTrainingDeadline({ boundWindow: w, today: "2027-03-15" }), { deadline: "2027-03-15", locked: false, daysLeft: 0 });
  assert.deepEqual(resolveTrainingDeadline({ boundWindow: w, today: "2027-03-16" }), { deadline: "2027-03-15", locked: true, daysLeft: -1 });
});

test("ไม่ได้ตั้งวันปิด = ไม่ล็อก", () => {
  assert.deepEqual(resolveTrainingDeadline({ boundWindow: { id: 1, trainingDeadline: null }, today: "2027-03-16" }), {
    deadline: null,
    locked: false,
    daysLeft: null,
  });
  assert.equal(resolveTrainingDeadline({ candidateWindows: [], today: "2027-03-16" }).locked, false);
});

test("ยังไม่ผูกรอบ: ใช้วันที่ช้าที่สุดของรอบที่ยังไม่จบ · มีรอบไม่ตั้งวันปิด = ไม่ล็อก", () => {
  const cands = [
    { id: 1, trainingDeadline: d("2027-03-15") },
    { id: 2, trainingDeadline: d("2027-08-31") }, // เช่น CS ออกปี 4 เทอม 1 หรือเทอม 2
    { id: 3, trainingDeadline: d("2026-01-01"), isCompleted: true }, // รอบที่จบแล้วไม่นับ
  ];
  assert.equal(resolveTrainingDeadline({ candidateWindows: cands, today: "2027-04-01" }).deadline, "2027-08-31");
  assert.equal(resolveTrainingDeadline({ candidateWindows: cands, today: "2027-04-01" }).locked, false);
  assert.equal(resolveTrainingDeadline({ candidateWindows: [...cands, { id: 4, trainingDeadline: null }], today: "2027-09-01" }).locked, false);
  assert.equal(resolveTrainingDeadline({ candidateWindows: [{ id: 5, trainingDeadline: d("2027-03-15"), status: "COMPLETED" }], today: "2027-09-01" }).locked, false);
});

test("ข้อความ + ตรวจลำดับวันในหน้าตั้งค่ารอบ", () => {
  assert.equal(thaiShortDate("2027-03-15"), "15 มี.ค. 2570");
  assert.match(trainingDeadlineLockedMessage("2027-03-15"), /15 มี\.ค\. 2570/);
  assert.equal(windowDateOrderError({ trainingDeadline: d("2027-06-01"), internStartDate: d("2027-05-01") }), "วันปิดรับชั่วโมงอบรมต้องไม่เกินวันเริ่มฝึก");
  assert.equal(windowDateOrderError({ trainingDeadline: d("2027-03-15"), internStartDate: d("2027-05-01") }), null);
});
