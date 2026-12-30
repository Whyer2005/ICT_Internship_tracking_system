import test from "node:test";
import assert from "node:assert/strict";
import { DEMO_STUDENT_CODES, isDemoStudentEmail } from "../src/utils/demoAccounts";

test("isDemoStudentEmail: ข้ามเฉพาะอีเมลของนิสิตจำลอง", () => {
  assert.equal(new Set(DEMO_STUDENT_CODES).size, 16);
  assert.equal(isDemoStudentEmail(`${DEMO_STUDENT_CODES[0]}@up.ac.th`), true);
  assert.equal(isDemoStudentEmail(` ${DEMO_STUDENT_CODES[0]}@UP.AC.TH `), true);
  assert.equal(isDemoStudentEmail("67000000@up.ac.th"), false);
  assert.equal(isDemoStudentEmail(`${DEMO_STUDENT_CODES[0]}@gmail.com`), false);
  assert.equal(isDemoStudentEmail(null), false);
});
