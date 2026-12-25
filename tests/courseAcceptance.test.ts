import test from "node:test";
import assert from "node:assert/strict";
import {
  applyCourseAcceptance,
  buildCourseAcceptanceQueue,
  courseAcceptanceBlockReason,
  courseAcceptanceText,
  isSameCompanyForAcceptance,
  pendingCourseAcceptance,
  validateCourseAcceptance,
} from "../src/utils/courseAcceptance";
import { acceptanceQueueTab } from "../src/utils/reviewQueue";
import type { StudentDocWorkflowRecord } from "../src/utils/superAdminStore";

const wf = (over: Partial<StudentDocWorkflowRecord> = {}): StudentDocWorkflowRecord => ({
  studentId: 1,
  studentCode: "67000001",
  companyName: "บริษัท เอ",
  requestLetterIssued: true,
  requestLetterDocNo: "อว 1/2569",
  companyResponseStatus: "WAITING_RESPONSE",
  dispatchLetterIssued: false,
  isLocked: true,
  ...over,
});
const REC = { result: "REJECTED", channel: "LINE", note: "เต็มแล้ว", by: "อ.ก", byStaffId: 9, at: "2026-12-25T03:00:00.000Z", fileName: "line.png", fileUrl: "https://x/line.png" } as const;

test("ข้อมูลฟอร์ม: ต้องเลือกผล ช่องทาง และนิสิต", () => {
  const ok = { result: "ACCEPTED", channel: "EMAIL", studentIds: "3, 5,3", note: " ok " };
  assert.deepEqual(validateCourseAcceptance(ok), { data: { result: "ACCEPTED", channel: "EMAIL", note: "ok", studentIds: [3, 5] } });
  const err = (o: object) => (validateCourseAcceptance({ ...ok, ...o }) as { error?: string }).error || "";
  assert.match(err({ result: "" }), /รับ หรือ ไม่รับ/);
  assert.match(err({ result: "toString" }), /รับ หรือ ไม่รับ/);
  assert.match(err({ channel: "FAX" }), /แบบตอบรับ อีเมล หรือ LINE/);
  assert.match(err({ studentIds: "" }), /อย่างน้อย 1 คน/);
  assert.match(err({ studentIds: "3,abc" }), /อย่างน้อย 1 คน/);
  assert.match(err({ note: "ก".repeat(501) }), /ยาวเกิน/);
  assert.match(err({ studentIds: Array.from({ length: 51 }, (_, i) => i + 1).join(",") }), /ไม่เกิน 50/);
});

test("บันทึกได้เฉพาะหลังออกหนังสือ จนกว่าเจ้าหน้าที่จะยืนยัน", () => {
  assert.match(courseAcceptanceBlockReason(null), /ยังไม่ได้ออกหนังสือ/);
  assert.match(courseAcceptanceBlockReason(wf({ requestLetterIssued: false })), /ยังไม่ได้ออกหนังสือ/);
  assert.match(courseAcceptanceBlockReason(wf({ companyResponseStatus: "ACCEPTED" })), /ยืนยันผล/);
  assert.match(courseAcceptanceBlockReason(wf({ dispatchLetterIssued: true })), /ส่งตัว/);
  for (const s of ["WAITING_RESPONSE", "WAITING_ADVISOR_APPROVAL", "ADVISOR_APPROVED"] as const) {
    assert.equal(courseAcceptanceBlockReason(wf({ companyResponseStatus: s })), "");
  }
});

test("บันทึกแล้ว: รอเจ้าหน้าที่ยืนยัน ไม่เข้าคิวที่ปรึกษา และไม่ปลดล็อกนิสิตเอง", () => {
  const next = applyCourseAcceptance(wf(), REC);
  assert.equal(next.companyResponseStatus, "ADVISOR_APPROVED"); // เงื่อนไขที่เจ้าหน้าที่ยืนยันได้
  assert.equal(next.requestLetterIssued, true); // "ไม่รับ" ยังไม่ปลดล็อก
  assert.equal(next.companyName, "บริษัท เอ");
  assert.equal(next.courseAcceptance?.replaced, undefined);
  assert.equal(acceptanceQueueTab(next, new Date("2026-12-25T04:00:00Z")), null);
  assert.equal(pendingCourseAcceptance(next)?.result, "REJECTED");
  assert.equal(pendingCourseAcceptance({ ...next, companyResponseStatus: "ACCEPTED" }), null);
  assert.equal(courseAcceptanceText(REC), "อาจารย์ประจำวิชาบันทึก: ไม่รับ (LINE)");
});

test("บันทึกทับไฟล์นิสิต / บันทึกใหม่: เก็บไฟล์เดิมและประวัติทุกครั้ง", () => {
  const uploaded = wf({ companyResponseStatus: "WAITING_ADVISOR_APPROVAL", companyResponseFileName: "a.pdf", companyResponseFileUrl: "https://x/a.pdf", companyResponseUploadedAt: "2026-12-20", companyResponseSubmittedByStudent: true, advisorAcceptanceStatus: "PENDING" });
  const first = applyCourseAcceptance(uploaded, REC);
  assert.deepEqual(first.courseAcceptance?.replaced, { fileName: "a.pdf", fileUrl: "https://x/a.pdf", uploadedAt: "2026-12-20", status: "WAITING_ADVISOR_APPROVAL" });
  assert.equal(first.companyResponseSubmittedByStudent, false);
  const second = applyCourseAcceptance(first, { ...REC, result: "ACCEPTED", fileUrl: "https://x/b.png" });
  assert.deepEqual(second.courseAcceptanceLog?.map((r) => r.result), ["REJECTED", "ACCEPTED"]);
  assert.equal(second.courseAcceptance?.replaced?.fileUrl, "https://x/line.png");
  assert.equal(uploaded.companyResponseStatus, "WAITING_ADVISOR_APPROVAL"); // ไม่แก้ของเดิม
});

test("บันทึกพร้อมกันได้เฉพาะบริษัทเดียวกัน (ชื่อ + จังหวัด)", () => {
  const a = { companyName: "Google", province: "กรุงเทพฯ" };
  assert.equal(isSameCompanyForAcceptance(a, { companyName: "google ", province: "กรุงเทพมหานคร" }), true);
  assert.equal(isSameCompanyForAcceptance(a, { companyName: "google", province: "เชียงใหม่" }), false);
  assert.equal(isSameCompanyForAcceptance(a, { companyName: "อื่น", province: "กรุงเทพฯ" }), false);
  assert.equal(isSameCompanyForAcceptance({ companyName: "" }, { companyName: "" }), false);
});

test("เมนูผลตอบรับ: จัดกลุ่มตามบริษัท+จังหวัด · รอนานก่อน · แยกรอผล / บันทึกแล้ว", () => {
  const row = (id: number, over: Partial<StudentDocWorkflowRecord>, province = "กรุงเทพมหานคร") => ({ id, studentCode: `6700000${id}`, nameTh: `น${id}`, province, wf: wf(over) });
  const rows = [
    row(3, { companyName: "บริษัท เอ", requestLetterDate: "2026-12-20" }, "กทม."),
    row(1, { companyName: "บริษัท  เอ", requestLetterDate: "2026-12-11" }), // กลุ่มเดียวกัน (ต่างช่องว่าง)
    row(2, { companyName: "บริษัท เอ", requestLetterDate: "2026-12-01" }, "เชียงใหม่"), // คนละสาขา
    row(4, { companyName: "บริษัท บี", companyResponseStatus: "WAITING_ADVISOR_APPROVAL", companyResponseFileUrl: "https://x/b.pdf" }), // ไม่ทราบวันที่
    row(5, { companyResponseStatus: "ADVISOR_APPROVED" }), // ที่ปรึกษาอนุมัติแล้ว
    row(6, { companyResponseStatus: "ACCEPTED" }),
    row(7, { requestLetterIssued: false }),
    { id: 8, studentCode: "67000008", nameTh: "น8", province: "กรุงเทพมหานคร", wf: applyCourseAcceptance(wf(), REC) },
    { id: 9, studentCode: "67000009", nameTh: "น9", province: null, wf: undefined },
  ];
  const q = buildCourseAcceptanceQueue(rows, "2026-12-25");
  assert.deepEqual(q.waiting.map((g) => [g.companyName, g.province, g.waitDays, g.students.map((s) => s.id)]), [
    ["บริษัท เอ", "เชียงใหม่", 24, [2]],
    ["บริษัท เอ", "กทม.", 14, [1, 3]],
    ["บริษัท บี", "กรุงเทพมหานคร", null, [4]],
  ]);
  assert.equal(q.waiting[2].students[0].uploaded, true);
  assert.deepEqual(q.recorded.map((g) => g.students.map((s) => [s.id, s.recorded?.result])), [[[8, "REJECTED"]]]);
});
