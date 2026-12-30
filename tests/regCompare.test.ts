import assert from "node:assert/strict";
import { test } from "node:test";
import * as xlsx from "xlsx";
import {
  buildRegResultFile, buildRegSampleFile, compareReg, isNotifiableRegFlag, normalizeRegTerm,
  parseRegGrades, parseRegRegistrations, regCourseOf, regGradePassed,
  type RegRow, type RegSystemStudent,
} from "../src/utils/regCompare";

// ตรวจสอบกับ REG หลังเตรียมความพร้อม (SCRUM-179)
const SE = "วิศวกรรมซอฟต์แวร์";
const grade = (studentCode: string, g: string, term = "1/2569"): RegRow => ({ rowNumber: 2, studentCode, nameTh: "ชื่อในไฟล์", major: SE, courseCode: "", courseName: "เตรียมความพร้อมฝึกงาน", grade: g, term });
const reg = (studentCode: string, courseName = "ฝึกงาน", term = "2/2569", major = SE): RegRow => ({ rowNumber: 2, studentCode, nameTh: "ชื่อในไฟล์", major, courseCode: "", courseName, grade: "", term });
const st = (studentCode: string, over: Partial<RegSystemStudent> = {}): RegSystemStudent => ({
  id: Number(studentCode), studentCode, nameTh: "นิสิต", major: SE, advisorName: "", path: "INTERNSHIP",
  hasLetter: true, isDone: false, notGoing: false, term: "2/2569", statusText: "", ...over,
});
const one = (input: Parameters<typeof compareReg>[0], code: string) => compareReg(input).find((r) => r.studentCode === code);
const book = (...sheets: unknown[][][]) => {
  const wb = xlsx.utils.book_new();
  sheets.forEach((s, i) => xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet(s), `S${i}`));
  return xlsx.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
};

test("แยกวิชาจากชื่อ: เตรียมสหกิจ = วิชาเตรียมฯ ไม่ใช่วิชาสหกิจ", () => {
  assert.equal(regCourseOf("เตรียมสหกิจศึกษา"), "PREP");
  assert.equal(regCourseOf("สหกิจศึกษา"), "COOP");
  assert.equal(regCourseOf("Co-operative Education"), "COOP");
  assert.equal(regCourseOf("การฝึกงาน"), "INTERNSHIP");
  assert.equal(regCourseOf("แคลคูลัส 1"), null);
});

test("ภาคเรียน: หลายรูปแบบได้ค่าเดียวกัน", () => {
  for (const v of ["2/2569", "2/69", "ภาคเรียนที่ 2/2569"]) assert.equal(normalizeRegTerm(v), "2/2569");
  assert.equal(normalizeRegTerm("2", "2569"), "2/2569");
  assert.equal(normalizeRegTerm("ฤดูร้อน", 2569), "3/2569");
  assert.equal(normalizeRegTerm("ไม่ระบุ"), "");
});

test("เกรด: S ผ่าน · U/F/I ไม่ผ่าน · ว่าง = ยังไม่รู้", () => {
  assert.deepEqual(["S", "U", "F", "I", ""].map(regGradePassed), [true, false, false, false, null]);
});

test("ตรงกันครบ: ผ่านเตรียมฯ + หนังสือส่งตัว + ลงวิชาถูก", () => {
  const r = one({ grades: [grade("68000001", "S")], registrations: [reg("68000001")], students: [st("68000001")] }, "68000001")!;
  assert.equal(r.level, "OK");
  assert.deepEqual(r.flags, []);
});

test("ลงทะเบียนแล้วแต่ไม่มีหนังสือส่งตัว / ไม่ผ่านเตรียมฯ / ไม่ไปรอบนี้", () => {
  const input = {
    grades: [grade("68000001", "S"), grade("68000002", "U"), grade("68000003", "S")],
    registrations: [reg("68000001"), reg("68000002"), reg("68000003")],
    students: [st("68000001", { hasLetter: false }), st("68000002"), st("68000003", { hasLetter: false, notGoing: true })],
  };
  assert.deepEqual(one(input, "68000001")!.flags, ["REGISTERED_NO_LETTER"]);
  assert.deepEqual(one(input, "68000002")!.flags, ["REGISTERED_NOT_PASSED"]);
  assert.deepEqual(one(input, "68000003")!.flags, ["REGISTERED_NOT_INTERNING"]);
});

test("ลงวิชาผิดประเภท: สหกิจในระบบแต่ลงฝึกงาน และกลับกัน และลงทั้งสองวิชา", () => {
  const input = {
    grades: null,
    registrations: [reg("68000001", "ฝึกงาน"), reg("68000002", "สหกิจศึกษา"), reg("68000003", "ฝึกงาน"), reg("68000003", "สหกิจศึกษา"), reg("68000004", "สหกิจศึกษา")],
    students: [st("68000001", { path: "COOP" }), st("68000002"), st("68000003"), st("68000004", { path: "COOP" })],
  };
  for (const c of ["68000001", "68000002", "68000003"]) assert.deepEqual(one(input, c)!.flags, ["WRONG_COURSE"], c);
  assert.equal(one(input, "68000004")!.level, "OK");
});

test("ยังไม่ลงทะเบียน: ตรวจเฉพาะสาขาและเทอมที่ไฟล์ครอบคลุม", () => {
  const input = {
    grades: [grade("68000003", "S"), grade("68000006", "U")],
    registrations: [reg("68000001")],
    students: [
      st("68000001"), st("68000002"), st("68000003", { hasLetter: false }),
      st("68000004", { major: "วิทยาการคอมพิวเตอร์" }), st("68000005", { term: "1/2570" }), st("68000006", { hasLetter: false }), st("68000007", { isDone: true }),
    ],
  };
  assert.deepEqual(one(input, "68000002")!.flags, ["LETTER_NOT_REGISTERED"]);
  assert.deepEqual(one(input, "68000003")!.flags, ["PASSED_NOT_REGISTERED"]);
  assert.equal(one(input, "68000003")!.level, "CHECK");
  for (const c of ["68000004", "68000005", "68000007"]) assert.equal(one(input, c), undefined, c); // สาขาอื่น / เทอมอื่น / ฝึกจบแล้ว
  assert.equal(one(input, "68000006")!.level, "NONE"); // ไม่ผ่านและไม่ได้ลงทะเบียน = ปกติ
});

test("ไม่มีไฟล์ลงทะเบียน → ไม่ฟ้องว่ายังไม่ลงทะเบียน · ไม่มีไฟล์เกรด → ไม่ฟ้องเรื่องเกรด", () => {
  assert.deepEqual(compareReg({ grades: [grade("68000001", "S")], registrations: null, students: [st("68000001"), st("68000002")] }).map((r) => [r.studentCode, r.flags.length]), [["68000001", 0]]);
  assert.equal(one({ grades: null, registrations: [reg("68000001")], students: [st("68000001")] }, "68000001")!.level, "OK");
});

test("เรียนซ้ำ: ผ่านครั้งใดครั้งหนึ่ง = ผ่าน · ไม่พบเกรด / ไม่พบในระบบ = ควรตรวจ", () => {
  const input = { grades: [grade("68000001", "S", "1/2569"), grade("68000001", "U", "1/2568")], registrations: [reg("68000001"), reg("68000002"), reg("68000009")], students: [st("68000001"), st("68000002")] };
  assert.equal(one(input, "68000001")!.level, "OK");
  assert.deepEqual(one(input, "68000002")!.flags, ["NO_GRADE"]);
  const outside = one(input, "68000009")!;
  assert.deepEqual([outside.flags[0], outside.studentId, outside.nameTh], ["NOT_IN_SYSTEM", null, "ชื่อในไฟล์"]);
});

test("อ่านไฟล์: มีหัวรายงานก่อนหัวตาราง หลายแผ่นงาน และแถวรวมท้ายตาราง", () => {
  const head = ["ลำดับ", "รหัสนิสิต", "ชื่อ - สกุล", "รหัสวิชา", "ชื่อวิชา", "GPAX", "เกรด", "ภาคเรียน", "ปีการศึกษา"];
  const rows = parseRegGrades(book(
    [["มหาวิทยาลัยพะเยา"], ["รายงานผลการเรียน"], [], head, [1, 68000001, "ก ข", "1", "เตรียมความพร้อมฝึกงาน", 3.5, "s", 1, 2569], [2, "68000001", "ก ข", "2", "แคลคูลัส", 3.5, "F", 1, 2569], ["", "รวม 1 คน"]],
    [head, [1, "68000002", "ค ง", "1", "เตรียมความพร้อมฝึกงาน", 2, "U", 1, 2569]],
  ));
  assert.deepEqual(rows.map((r) => [r.studentCode, r.grade, r.term, r.nameTh]), [["68000001", "S", "1/2569", "ก ข"], ["68000002", "U", "1/2569", "ค ง"]]);
});

test("อ่านไฟล์: บอกคอลัมน์ที่ขาด และไฟล์ที่ไม่มีวิชาฝึกงาน", () => {
  assert.throws(() => parseRegGrades(book([["รหัสนิสิต", "ชื่อ"], ["68000001", "ก"]])), /ไม่พบคอลัมน์ เกรด/);
  assert.throws(() => parseRegGrades(book([["a"], ["b"]])), /รหัสนิสิต, เกรด/);
  assert.throws(() => parseRegRegistrations(book([["รหัสนิสิต", "ชื่อวิชา"], ["68000001", "แคลคูลัส"]])), /ไม่พบวิชาฝึกงานหรือสหกิจศึกษา/);
});

test("ไฟล์ตัวอย่างอ่านกลับได้ และส่งออกผลได้", () => {
  const grades = parseRegGrades(buildRegSampleFile("grades"));
  const registrations = parseRegRegistrations(buildRegSampleFile("registrations"));
  assert.deepEqual([grades.length, registrations.length], [2, 2]);
  const out = xlsx.read(buildRegResultFile(compareReg({ grades, registrations, students: [] })), { type: "buffer" });
  const table = xlsx.utils.sheet_to_json<string[]>(out.Sheets[out.SheetNames[0]], { header: 1 });
  assert.equal(table.length, 3);
  assert.match(String(table[1][9]), /ไม่พบรหัสนี้ในระบบ/);
});

test("แจ้งเตือนได้เฉพาะผลตรวจที่กำหนด", () => {
  assert.equal(isNotifiableRegFlag("WRONG_COURSE"), true);
  assert.equal(isNotifiableRegFlag("NOT_IN_SYSTEM"), false);
  assert.equal(isNotifiableRegFlag("toString"), false);
});
