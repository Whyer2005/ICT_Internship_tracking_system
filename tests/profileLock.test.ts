import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isBlankProfileValue,
  isProfileKeyEditable,
  isValidStudentCode,
  isValidStudentPhone,
  missingProfileKeyFields,
  parseStudentYear,
} from "../src/utils/profileLock";

test("ยังไม่มีแถวนิสิต → ขาดข้อมูลสำคัญทุกช่อง และแก้เองได้", () => {
  assert.deepEqual(missingProfileKeyFields(null), ["studentCode", "nameTh", "year"]);
  assert.equal(isProfileKeyEditable(null), true);
  assert.equal(isProfileKeyEditable(undefined), true);
});

test("ข้อมูลสำคัญครบ (รหัส 8 หลัก + ชื่อไทย + ชั้นปี) → ล็อก แม้ยังไม่มีชื่ออังกฤษ / GPAX", () => {
  const s = { studentCode: "67000002", nameTh: "kuma kuma", year: 3 };
  assert.deepEqual(missingProfileKeyFields(s), []);
  assert.equal(isProfileKeyEditable(s), false);
});

test("ข้อมูลสำคัญขาดหรือไม่ถูกต้อง → แก้เองได้", () => {
  assert.deepEqual(missingProfileKeyFields({ studentCode: "6702", nameTh: "ก", year: 3 }), ["studentCode"]);
  assert.deepEqual(missingProfileKeyFields({ studentCode: "67024964", nameTh: "-", year: 3 }), ["nameTh"]);
  assert.deepEqual(missingProfileKeyFields({ studentCode: "67024964", nameTh: "ก", year: null }), ["year"]);
  assert.equal(isProfileKeyEditable({ studentCode: "abc12345", nameTh: "ก", year: 3 }), true);
});

test("ตัวช่วยตรวจรูปแบบ", () => {
  assert.equal(isValidStudentCode(" 67024964 "), true);
  assert.equal(isValidStudentCode("670xxxxx"), false);
  assert.equal(isValidStudentCode("6702496"), false);
  assert.equal(isValidStudentPhone(" 0812345678 "), true);
  assert.equal(isValidStudentPhone("012345678"), false);
  assert.equal(isValidStudentPhone("08123456789"), false);
  assert.equal(isValidStudentPhone("081-234-567"), false);
  assert.equal(isValidStudentPhone(""), false);
  assert.equal(parseStudentYear("3"), 3);
  assert.equal(parseStudentYear(4), 4);
  assert.equal(parseStudentYear("0"), null);
  assert.equal(parseStudentYear("9"), null);
  assert.equal(parseStudentYear("3.5"), null);
  assert.equal(parseStudentYear(""), null);
  assert.equal(isBlankProfileValue(" - "), true);
  assert.equal(isBlankProfileValue("ก"), false);
});
