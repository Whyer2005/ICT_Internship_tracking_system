import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classYearLabel,
  currentAcademicTerm,
  phaseOfStudent,
  semesterOf,
  studentClassYear,
  studentInternshipPhase,
  targetWindowOf,
} from "../src/utils/studentPhase";

const at = (s: string) => new Date(`${s}T05:00:00.000Z`);
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

test("ปีการศึกษา / ภาคเรียนตามปฏิทิน ม.พะเยา (ตัดรอบ มิ.ย.)", () => {
  assert.deepEqual(currentAcademicTerm(at("2026-12-18")), { year: 2569, semester: 2, label: "2/2569" });
  assert.deepEqual(currentAcademicTerm(at("2027-02-01")), { year: 2569, semester: 2, label: "2/2569" });
  assert.deepEqual(currentAcademicTerm(at("2027-04-20")), { year: 2569, semester: 3, label: "ฤดูร้อน/2569" });
  assert.deepEqual(currentAcademicTerm(at("2027-06-15")), { year: 2570, semester: 1, label: "1/2570" });
  assert.equal(semesterOf(at("2026-10-31")), 1);
  assert.equal(semesterOf(at("2026-11-01")), 2);
});

test("ชั้นปีปัจจุบันจากรุ่นในรหัสนิสิต (ขึ้นปีเองทุกปี)", () => {
  assert.equal(studentClassYear("67024964", 2569), 3);
  assert.equal(studentClassYear("66000001", 2569), 4);
  assert.equal(studentClassYear("65000001", 2569), 5); // ตกค้าง
  assert.equal(studentClassYear("67024964", 2570), 4);
  assert.equal(studentClassYear("", 2569), null);
  assert.equal(studentClassYear("80000000", 2569), null); // รุ่นอนาคต
  assert.equal(classYearLabel(3, { year: 2569, semester: 2, label: "2/2569" }), "ปี 3 · เทอม 2");
  assert.equal(classYearLabel(4, { year: 2569, semester: 3, label: "ฤดูร้อน/2569" }), "ปี 4 · ฤดูร้อน");
});

const W1 = { id: 1, term: "1/2570", majorCode: "SE", internStartDate: d("2027-06-15"), internEndDate: d("2027-10-15"), cohort: { code: "67" } };
const W0 = { id: 0, term: "2/2569", majorCode: "SE", internStartDate: d("2026-11-10"), internEndDate: d("2027-03-10"), cohort: { code: "66" } };

test("ช่วงการฝึก 4 ช่วง: เตรียม → พร้อมออกฝึก → กำลังฝึก → เสร็จแล้ว", () => {
  assert.deepEqual(studentInternshipPhase({ ready: false, targetWindow: W1, today: "2026-12-18" }), {
    key: "PREP",
    label: "กำลังเตรียม",
    term: "1/2570",
    text: "กำลังเตรียม · ออกฝึก 1/2570",
  });
  assert.equal(studentInternshipPhase({ ready: true, window: W1, today: "2027-05-01" }).text, "พร้อมออกฝึก · 1/2570");
  assert.equal(studentInternshipPhase({ ready: true, window: W0, today: "2026-12-18" }).text, "กำลังฝึก · 2/2569");
  assert.equal(studentInternshipPhase({ ready: true, window: W0, today: "2027-03-11" }).key, "DONE");
  assert.equal(studentInternshipPhase({ ready: true, window: { ...W1, isCompleted: true }, today: "2027-05-01" }).key, "DONE");
  assert.equal(studentInternshipPhase({ ready: false, today: "2026-12-18" }).text, "กำลังเตรียม");
});

test("รอบเป้าหมายเมื่อยังไม่ผูก = รอบแรกที่ยังไม่จบของรุ่น + สาขา", () => {
  const W2 = { id: 2, term: "2/2570", majorCode: "SE", cohort: { code: "67" } };
  const done = { id: 3, term: "2/2569", majorCode: "SE", isCompleted: true, cohort: { code: "67" } };
  assert.equal(targetWindowOf([W2, W1, done, W0], "67024964", "SE")?.id, 1);
  assert.equal(targetWindowOf([W1], "67024964", "CS"), null);
});

test("ข้อมูลนิสิต → ช่วงการฝึก: ฝึกงาน (หนังสือส่งตัว) · สหกิจ (ผ่านการคัดเลือก) · ข้อมูลเก่า", () => {
  const windows = [W0, W1];
  const base = { studentCode: "67024964", major: "SE", internshipWindowId: null as number | null };
  assert.equal(phaseOfStudent(base, null, windows, "2026-12-18").text, "กำลังเตรียม · ออกฝึก 1/2570");
  assert.equal(phaseOfStudent({ ...base, internshipWindowId: 1 }, { dispatchLetterIssued: true }, windows, "2027-05-01").key, "READY");
  // สหกิจผ่านการคัดเลือก — ใช้รอบของใบสมัคร
  assert.equal(
    phaseOfStudent({ ...base, studentCode: "66000001", coopApplications: [{ status: "ACCEPTED", windowId: 0, createdAt: "2026-09-01" }] }, null, windows, "2026-12-18").text,
    "กำลังฝึก · 2/2569"
  );
  // ใบสมัครสหกิจที่ยังไม่ผ่าน = ยังเตรียม
  assert.equal(phaseOfStudent({ ...base, coopApplications: [{ status: "SUBMITTED", windowId: 1 }] }, null, windows, "2026-12-18").key, "PREP");
  // ไม่มี workflow (ข้อมูลเก่า) แต่สถานที่ฝึกอนุมัติแล้ว = ถือว่าได้หนังสือส่งตัว
  assert.equal(phaseOfStudent({ ...base, internshipWindowId: 1, placement: { status: "APPROVED" } }, undefined, windows, "2027-07-01").key, "INTERNING");
});
