import { test } from "node:test";
import assert from "node:assert/strict";
import { appendProfileEdit, profileEditChanges, profileEditSummary } from "../src/utils/profileEditHistory";

test("สิ่งที่เปลี่ยนตอนแก้ข้อมูลที่ล็อก (เก่า → ใหม่) — SCRUM-166", () => {
  assert.deepEqual(
    profileEditChanges({ nameTh: "นาย ก", nameEn: "Mr. A", gpa: 3.5 }, { nameTh: "นาย ข", nameEn: "Mr. A", gpa: 3.67 }),
    ["ชื่อ-สกุล (ไทย): นาย ก → นาย ข", "GPAX: 3.50 → 3.67"]
  );
  assert.deepEqual(profileEditChanges({ nameTh: "นาย ก", gpa: null }, { nameTh: " นาย ก ", gpa: 3 }), ["GPAX: - → 3.00"]);
  assert.deepEqual(profileEditChanges({ nameTh: "นาย ก", nameEn: "A", gpa: 3 }, { nameTh: "นาย ก", nameEn: "A", gpa: 3 }), []);
});

test("นับเฉพาะครั้งที่มีอะไรเปลี่ยนจริง · ใหม่สุดอยู่ท้าย", () => {
  const history: Record<string, any[]> = {};
  assert.equal(appendProfileEdit(history, 7, { editedAt: "2026-12-18T01:00:00Z", changes: [] }), 0);
  assert.equal(appendProfileEdit(history, 7, { editedAt: "2026-12-18T02:00:00Z", unlockedBy: "staff@up.ac.th", changes: ["GPAX: 3.00 → 3.10"] }), 1);
  assert.equal(appendProfileEdit(history, 7, { editedAt: "2026-12-19T02:00:00Z", changes: ["ชื่อ-สกุล (ไทย): ก → ข"] }), 2);
  assert.deepEqual(profileEditSummary(history["7"]), { count: 2, lastAt: "2026-12-19T02:00:00Z" });
  assert.deepEqual(profileEditSummary(undefined), { count: 0, lastAt: null });
});
