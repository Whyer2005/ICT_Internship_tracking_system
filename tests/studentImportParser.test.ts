import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as xlsx from "xlsx";
import {
  calculateCurrentAcademicYear,
  calculateStudentYear,
  parseCheckInSpreadsheet,
  parseStudentSpreadsheet,
  resolveImportMajor,
} from "../src/utils/studentImportParser";
import { normalizeMajor } from "../src/utils/majors";

describe("calculateCurrentAcademicYear", () => {
  test("returns the same BE year for a date in June or later", () => {
    const juneDate = new Date(2026, 5, 15); // month 5 = June (0-indexed)
    assert.equal(calculateCurrentAcademicYear(juneDate), 2569); // 2026 + 543
  });

  test("returns the previous BE year for a date before June", () => {
    const marchDate = new Date(2026, 2, 1); // March
    assert.equal(calculateCurrentAcademicYear(marchDate), 2568); // 2026 + 543 - 1
  });
});

describe("calculateStudentYear", () => {
  test("derives admission year from student code when admissionYear is missing", () => {
    // studentCode "67023097" -> prefix "67" -> admission year 2567 BE
    const year = calculateStudentYear(null, "67023097", 2568);
    assert.equal(year, 2); // 2568 - 2567 + 1
  });

  test("clamps the result to a max of 5", () => {
    const year = calculateStudentYear(2560, "60012345", 2570);
    assert.equal(year, 5); // would be 11 uncapped, clamped down
  });

  test("defaults to year 1 when no admission data can be determined", () => {
    const year = calculateStudentYear(null, "", 2568);
    assert.equal(year, 1);
  });
});

describe("parseCheckInSpreadsheet", () => {
  test("extracts student codes from Excel with headers and deduplicates", () => {
    const rows = [
      ["ลำดับ", "รหัสนิสิต", "ชื่อ - นามสกุล", "สาขาวิชา"],
      [1, "66023110", "นายสมชาย ใจดี", "วิศวกรรมซอฟต์แวร์"],
      [2, "66023111", "นางสาวสมหญิง รักเรียน", "วิทยาการคอมพิวเตอร์"],
      [3, "66023110", "นายสมชาย ใจดี (ซ้ำ)", "วิศวกรรมซอฟต์แวร์"],
    ];
    const ws = xlsx.utils.aoa_to_sheet(rows);
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, ws, "CheckIn");
    const buf = xlsx.write(wb, { type: "buffer", bookType: "xlsx" });

    const extracted = parseCheckInSpreadsheet(buf);
    assert.equal(extracted.length, 2);
    assert.equal(extracted[0].studentCode, "66023110");
    assert.equal(extracted[0].hintName, "นายสมชาย ใจดี");
    assert.equal(extracted[1].studentCode, "66023111");
  });

  test("extracts student codes from headerless sheet and detects typo codes in student code column", () => {
    const rows = [
      ["67023101", "นาย ก ข"],
      ["67023102", "นางสาว ค ง"],
    ];
    const ws = xlsx.utils.aoa_to_sheet(rows);
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, ws, "Sheet1");
    const buf = xlsx.write(wb, { type: "buffer", bookType: "csv" });

    const extracted = parseCheckInSpreadsheet(buf);
    assert.equal(extracted.length, 2);
    assert.equal(extracted[0].studentCode, "67023101");
    assert.equal(extracted[1].studentCode, "67023102");
  });
});


describe("normalizeMajor", () => {
  test("strips numeric prefix from imported major names", () => {
    assert.equal(normalizeMajor("221 วิศวกรรมซอฟต์แวร์"), "วิศวกรรมซอฟต์แวร์");
  });

  test("maps prefixed, short and English names to the canonical major", () => {
    assert.equal(normalizeMajor("สาขาวิชาภูมิสารสนเทศ"), "ภูมิสารสนเทศศาสตร์");
    assert.equal(normalizeMajor("CGM"), "คอมพิวเตอร์กราฟิกและมัลติมีเดีย");
    assert.equal(normalizeMajor("Computer Engineering"), "วิศวกรรมคอมพิวเตอร์");
  });

  test("keeps unknown majors but removes prefixes", () => {
    assert.equal(normalizeMajor("123 สาขาอื่นๆ"), "อื่นๆ");
  });
});

// ไฟล์รูปแบบ "รายงานสรุปชั่วโมงกิจกรรม" (มีแค่คอลัมน์หลักสูตร ไม่มีคอลัมน์สาขาวิชา) — ข้อมูลสมมติ
function reportBuffer(rows: any[][]): Buffer {
  const header = ["ปีการศึกษา", "รหัสนิสิต", "ชื่อ-สกุล", "คณะ", "หลักสูตร", "สถานะนิสิต", "ชั่วโมงกิจกรรมของมหาลัย", "ชั่วโมงกิจกรรมของคณะ", "รวมชั่วโมงกิจกรรมทั้งหมด"];
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet([header, ...rows]), "รายงาน");
  return xlsx.write(wb, { type: "buffer", bookType: "xlsx" });
}

describe("parseStudentSpreadsheet: รายงานสรุปชั่วโมงกิจกรรม", () => {
  const FAC = "คณะเทคโนโลยีสารสนเทศและการสื่อสาร";
  test("สาขามาจากคอลัมน์หลักสูตร (ไม่ตั้งเป็น SE ทุกคน) + ชั่วโมงพื้นฐาน มหาลัย=Soft คณะ=Hard", () => {
    const buf = reportBuffer([
      ["2567", "67000101", "ทดสอบ หนึ่ง", FAC, "หลักสูตรวิศวกรรมศาสตรบัณฑิต สาขาวิชาวิศวกรรมคอมพิวเตอร์", "กำลังศึกษา", 12, 20, 32],
      ["2567", "67000102", "ทดสอบ สอง", FAC, "หลักสูตรศิลปกรรมศาสตรบัณฑิต สาขาวิชาคอมพิวเตอร์กราฟิกและมัลติมีเดีย", "กำลังศึกษา", 0, 8, 8],
      ["2567", "67000103", "ทดสอบ สาม", FAC, "หลักสูตรวิทยาศาสตรบัณฑิต สาขาวิชาเทคโนโลยีสารสนเทศ และหลักสูตรศิลปศาสตรบัณฑิต สาขาวิชาภาษาอังกฤษ", "กำลังศึกษา", 12, 6, 18],
    ]);
    const r = parseStudentSpreadsheet(buf, 2569, { targetDepartment: "วิศวกรรมซอฟต์แวร์", allowAllMajors: true });
    assert.deepEqual(r.matchedStudents.map((s) => s.major), ["วิศวกรรมคอมพิวเตอร์", "คอมพิวเตอร์กราฟิกและมัลติมีเดีย", "เทคโนโลยีสารสนเทศ"]);
    assert.deepEqual(r.matchedStudents.map((s) => [s.baseSoftHours, s.baseHardHours]), [[12, 20], [0, 8], [12, 6]]);
    assert.equal(r.matchedStudents[0].reportYear, "2567");
    assert.equal(r.matchedStudents[0].softSkillHours, null); // คอลัมน์ Co-op ไม่มี → ไม่ปนกับชั่วโมงพื้นฐาน
  });
  test("เจ้าหน้าที่นำเข้าแถวที่ไม่มีทั้งสาขาและหลักสูตร → ข้ามพร้อมเหตุผล (ไม่ตั้งเป็น SE)", () => {
    const buf = reportBuffer([["2567", "67000104", "ทดสอบ สี่", FAC, "", "กำลังศึกษา", 12, 18, 30]]);
    const r = parseStudentSpreadsheet(buf, 2569, { targetDepartment: "วิศวกรรมซอฟต์แวร์", allowAllMajors: true });
    assert.equal(r.matchedStudents.length, 0);
    assert.equal(r.skippedStudents[0].reason, "ไม่พบสาขาวิชา / หลักสูตร");
  });
  test("resolveImportMajor: สาขาวิชา → หลักสูตร → สาขาผู้นำเข้า", () => {
    assert.equal(resolveImportMajor("221 วิศวกรรมซอฟต์แวร์", "หลักสูตร...วิศวกรรมคอมพิวเตอร์"), "วิศวกรรมซอฟต์แวร์");
    assert.equal(resolveImportMajor("", "หลักสูตรวิทยาศาสตรบัณฑิต สาขาวิชาภูมิสารสนเทศศาสตร์"), "ภูมิสารสนเทศศาสตร์");
    assert.equal(resolveImportMajor("", "", "วิทยาการคอมพิวเตอร์"), "วิทยาการคอมพิวเตอร์");
    assert.equal(resolveImportMajor("", "", null), "");
  });
});
