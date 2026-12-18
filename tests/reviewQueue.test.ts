import test from "node:test";
import assert from "node:assert/strict";
import {
  REVIEW_RECENT_DAYS,
  acceptanceQueueTab,
  acceptanceReviewBlockReason,
  buildTrainingQueue,
  checklistQueueTab,
  countStudentsWithPendingTraining,
  cvQueueTab,
  isFacultyTrainingRecord,
  isReturnedForFix,
  isWithinRecentDays,
  returnAcceptanceForFix,
  trainingRecordTabs,
} from "../src/utils/reviewQueue";

const NOW = new Date("2026-12-04T10:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);

test("isWithinRecentDays: นับรวมวันที่ 7 ไม่นับวันที่ 8 / ไม่มีเวลา / เวลาในอนาคต", () => {
  assert.equal(REVIEW_RECENT_DAYS, 7);
  assert.equal(isWithinRecentDays(daysAgo(0), NOW), true);
  assert.equal(isWithinRecentDays(daysAgo(7), NOW), true);
  assert.equal(isWithinRecentDays(daysAgo(8), NOW), false);
  assert.equal(isWithinRecentDays(null, NOW), false);
  assert.equal(isWithinRecentDays("not-a-date", NOW), false);
  assert.equal(isWithinRecentDays(new Date(NOW.getTime() + 60_000), NOW), false);
});

test("isFacultyTrainingRecord: ชั่วโมงที่คณะ/อาจารย์เพิ่มให้ ไม่เข้าคิวตรวจ", () => {
  assert.equal(isFacultyTrainingRecord({ source: "STAFF_IMPORT" }), true);
  assert.equal(isFacultyTrainingRecord({ source: "ADMIN_IMPORT" }), true);
  assert.equal(isFacultyTrainingRecord({ source: "BASE_IMPORT" }), true);
  assert.equal(isFacultyTrainingRecord({ source: "STUDENT_UPLOAD", title: "[Check-in] Hackathon" }), true);
  assert.equal(isFacultyTrainingRecord({ source: "STUDENT_UPLOAD", title: "อบรม React" }), false);
  assert.equal(isFacultyTrainingRecord({ source: null, title: null }), false);
});

test("trainingRecordTabs: รอตรวจ / ไม่ผ่าน / ตรวจล่าสุด", () => {
  const base = { id: 1, skillType: "SOFT", hours: 3, source: "STUDENT_UPLOAD" };
  assert.deepEqual(trainingRecordTabs({ ...base, status: "PENDING" }, NOW), ["pending"]);
  assert.deepEqual(trainingRecordTabs({ ...base, status: null }, NOW), ["pending"]);
  assert.deepEqual(trainingRecordTabs({ ...base, status: "REJECTED", reviewedAt: daysAgo(1) }, NOW), ["rejected", "recent"]);
  assert.deepEqual(trainingRecordTabs({ ...base, status: "REJECTED", reviewedAt: daysAgo(30) }, NOW), ["rejected"]);
  assert.deepEqual(trainingRecordTabs({ ...base, status: "APPROVED", reviewedAt: daysAgo(2) }, NOW), ["recent"]);
  assert.deepEqual(trainingRecordTabs({ ...base, status: "APPROVED", reviewedAt: daysAgo(9) }, NOW), []);
  assert.deepEqual(trainingRecordTabs({ ...base, source: "ADMIN_IMPORT", status: "APPROVED", reviewedAt: daysAgo(1) }, NOW), []);
});

test("buildTrainingQueue: เฉพาะนิสิตที่มีรายการในคิว · ชั่วโมงนับทุกหมวดที่ผ่าน · คนรอนานสุดอยู่บน", () => {
  const students = [
    {
      id: 1, studentCode: "67000001", nameTh: "ก", major: "SE",
      trainingRecords: [
        { id: 11, status: "PENDING", source: "STUDENT_UPLOAD", skillType: "SOFT", hours: 3, createdAt: daysAgo(1) },
        { id: 12, status: "APPROVED", source: "ADMIN_IMPORT", skillType: "FACULTY_HARD", hours: 6, reviewedAt: daysAgo(1) },
        { id: 13, status: "APPROVED", source: "STUDENT_UPLOAD", skillType: "HARD", hours: 12, reviewedAt: daysAgo(20) },
      ],
    },
    {
      id: 2, studentCode: "67000002", nameTh: "ข", major: "SE",
      trainingRecords: [
        { id: 21, status: "PENDING", source: "STUDENT_UPLOAD", skillType: "HARD", hours: 2, createdAt: daysAgo(5) },
        { id: 22, status: "REJECTED", source: "STUDENT_UPLOAD", skillType: "SOFT", hours: 4, reviewedAt: daysAgo(3) },
      ],
    },
    {
      id: 3, studentCode: "67000003", nameTh: "ค", major: "SE",
      trainingRecords: [{ id: 31, status: "APPROVED", source: "STUDENT_UPLOAD", skillType: "SOFT", hours: 12, reviewedAt: daysAgo(40) }],
    },
    {
      id: 4, studentCode: "67000004", nameTh: "ง", major: "SE",
      trainingRecords: [{ id: 41, status: "APPROVED", source: "STUDENT_UPLOAD", skillType: "SOFT", hours: 2, reviewedAt: daysAgo(2) }],
    },
  ];
  const q = buildTrainingQueue(students, NOW);
  assert.deepEqual(q.students.map((s) => s.id), [2, 1, 4]); // รอนานสุดก่อน · ไม่มีรอตรวจไว้ท้าย · คนที่ 3 ไม่มีรายการในคิว
  const first = q.students.find((s) => s.id === 1)!;
  assert.deepEqual(first.hours, { soft: 0, hard: 12, facultyHard: 6 });
  assert.deepEqual(first.records.map((r) => r.id), [11]); // ของคณะ และที่ตรวจนานแล้วไม่อยู่ในแถว
  assert.deepEqual(q.studentCounts, { pending: 2, rejected: 1, recent: 2 });
  assert.deepEqual(q.recordCounts, { pending: 2, rejected: 1, recent: 2 });
});

test("countStudentsWithPendingTraining: ตรงกับแท็บรอตรวจ (ไม่นับของคณะ)", () => {
  assert.equal(countStudentsWithPendingTraining([
    { trainingRecords: [{ id: 1, status: "PENDING", source: "STUDENT_UPLOAD", skillType: "SOFT", hours: 1 }] },
    { trainingRecords: [{ id: 2, status: "PENDING", source: "STAFF_IMPORT", skillType: "HARD", hours: 1 }] },
    { trainingRecords: [] },
    { trainingRecords: null },
  ]), 1);
});

test("cvQueueTab: รอคอมเมนต์ / คอมเมนต์ล่าสุด / ไม่มี CV", () => {
  assert.equal(cvQueueTab(null, NOW), null);
  assert.equal(cvQueueTab({ fileUrl: "x.pdf", uploadedAt: daysAgo(2) }, NOW), "pending");
  assert.equal(cvQueueTab({ fileUrl: "x.pdf", uploadedAt: daysAgo(1), lastCommentAt: daysAgo(3) }, NOW), "pending"); // อัปโหลดใหม่หลังคอมเมนต์
  assert.equal(cvQueueTab({ fileUrl: "x.pdf", uploadedAt: daysAgo(5), lastCommentAt: daysAgo(1) }, NOW), "recent");
  assert.equal(cvQueueTab({ fileUrl: "x.pdf", uploadedAt: daysAgo(30), lastCommentAt: daysAgo(20) }, NOW), null);
});

test("acceptanceQueueTab: รอตรวจต้องมีไฟล์ · อนุมัติล่าสุดอยู่ในตรวจล่าสุด", () => {
  assert.equal(acceptanceQueueTab(null, NOW), null);
  assert.equal(acceptanceQueueTab({ companyResponseStatus: "WAITING_ADVISOR_APPROVAL" }, NOW), null);
  assert.equal(acceptanceQueueTab({ companyResponseStatus: "WAITING_ADVISOR_APPROVAL", companyResponseFileUrl: "a.pdf" }, NOW), "pending");
  assert.equal(acceptanceQueueTab({
    companyResponseStatus: "ADVISOR_APPROVED", companyResponseFileUrl: "a.pdf",
    advisorAcceptanceStatus: "APPROVED", advisorAcceptanceReviewedAt: daysAgo(2).toISOString(),
  }, NOW), "recent");
  assert.equal(acceptanceQueueTab({
    companyResponseStatus: "ACCEPTED", companyResponseFileUrl: "a.pdf",
    advisorAcceptanceStatus: "APPROVED", advisorAcceptanceReviewedAt: daysAgo(10).toISOString(),
  }, NOW), null);
});

test("acceptanceReviewBlockReason: เปลี่ยนผลได้จนกว่าเจ้าหน้าที่จะยืนยัน", () => {
  assert.equal(acceptanceReviewBlockReason("WAITING_ADVISOR_APPROVAL", "APPROVED"), null);
  assert.equal(acceptanceReviewBlockReason("WAITING_ADVISOR_APPROVAL", "REJECTED"), null);
  assert.equal(acceptanceReviewBlockReason("ADVISOR_APPROVED", "REJECTED"), null);
  assert.equal(acceptanceReviewBlockReason("ADVISOR_APPROVED", "APPROVED"), "อนุมัติแบบตอบรับนี้ไปแล้ว");
  assert.equal(acceptanceReviewBlockReason("ACCEPTED", "REJECTED"), "เจ้าหน้าที่ยืนยันแบบตอบรับแล้ว เปลี่ยนผลไม่ได้");
  assert.equal(acceptanceReviewBlockReason("WAITING_RESPONSE", "APPROVED"), "แบบตอบรับนี้ไม่ได้อยู่ในสถานะรอตรวจ");
  assert.equal(acceptanceReviewBlockReason(undefined, "APPROVED"), "แบบตอบรับนี้ไม่ได้อยู่ในสถานะรอตรวจ");
});

test("checklistQueueTab: รอตรวจ / ตรวจล่าสุด", () => {
  assert.equal(checklistQueueTab({ checklistStatus: "PENDING" }, NOW), "pending");
  assert.equal(checklistQueueTab({ checklistStatus: "APPROVED", reviewedAt: daysAgo(1) }, NOW), "recent");
  assert.equal(checklistQueueTab({ checklistStatus: "REJECTED", reviewedAt: daysAgo(6) }, NOW), "recent");
  assert.equal(checklistQueueTab({ checklistStatus: "APPROVED", reviewedAt: daysAgo(15) }, NOW), null);
  assert.equal(checklistQueueTab({ checklistStatus: "APPROVED", reviewedAt: null }, NOW), null);
});

// ===== ไม่อนุมัติแบบตอบรับแบบ "ส่งกลับให้แก้" (BR-41.1 · CR-031) =====
const uploadedWf = (extra: Record<string, unknown> = {}): any => ({
  studentId: 1,
  studentCode: "67000001",
  companyName: "tesla",
  requestLetterIssued: true,
  requestLetterBatchId: "REQ-A",
  companyResponseStatus: "WAITING_ADVISOR_APPROVAL",
  companyResponseFileName: "acc.pdf",
  companyResponseFileUrl: "https://x/acc.pdf",
  companyResponseUploadedAt: "2026-12-08T03:00:00.000Z",
  companyResponseSubmittedByStudent: true,
  companyResponseOcr: { status: "DONE", result: "ACCEPTED", confidence: 0.4 },
  advisorAcceptanceStatus: "PENDING",
  dispatchLetterIssued: false,
  isLocked: true,
  ...extra,
});

test("returnAcceptanceForFix: กลับไปรอนิสิตอัปโหลด · เก็บไฟล์เดิม · บริษัทและหนังสือคงเดิม", () => {
  const wf = uploadedWf();
  const next = returnAcceptanceForFix(wf, { note: "  ไฟล์ไม่ชัด บริษัทยังไม่ลงนาม  ", by: "อ.ที่ปรึกษา", now: "2026-12-09T05:00:00.000Z" });
  assert.equal(next.companyResponseStatus, "WAITING_RESPONSE");
  assert.equal(next.companyResponseFileUrl, "");
  assert.equal(next.companyResponseSubmittedByStudent, false);
  assert.equal(next.companyResponseOcr, undefined);
  assert.equal(next.advisorAcceptanceStatus, "RETURNED");
  assert.equal(next.advisorAcceptanceNote, "ไฟล์ไม่ชัด บริษัทยังไม่ลงนาม");
  assert.equal(next.companyName, "tesla");
  assert.equal(next.requestLetterIssued, true);
  assert.equal(next.requestLetterBatchId, "REQ-A");
  assert.equal(next.acceptanceReturns?.length, 1);
  assert.equal(next.acceptanceReturns?.[0].fileUrl, "https://x/acc.pdf");
  assert.equal(next.acceptanceReturns?.[0].requestLetterBatchId, "REQ-A");
  assert.equal(next.acceptanceReturns?.[0].ocr?.result, "ACCEPTED");
  assert.equal(wf.companyResponseFileUrl, "https://x/acc.pdf"); // ไม่แก้ของเดิม
  assert.ok(isReturnedForFix(next));

  // ส่งกลับซ้ำหลังนิสิตอัปโหลดใหม่ → ประวัติต่อท้าย
  const again = returnAcceptanceForFix({ ...next, companyResponseStatus: "WAITING_ADVISOR_APPROVAL", companyResponseFileUrl: "https://x/acc2.pdf" },
    { note: "ยังไม่มีตราประทับ", by: "อ.ที่ปรึกษา" });
  assert.equal(again.acceptanceReturns?.length, 2);
});

test("returnAcceptanceForFix: ต้องมีเหตุผล · ทำได้เฉพาะตอนรอตรวจหรืออนุมัติแล้วแต่เจ้าหน้าที่ยังไม่ยืนยัน", () => {
  assert.throws(() => returnAcceptanceForFix(uploadedWf(), { note: "   ", by: "x" }), /ระบุสิ่งที่ต้องแก้/);
  assert.throws(() => returnAcceptanceForFix(uploadedWf(), { note: "ก".repeat(1001), by: "x" }), /ยาวเกิน/);
  assert.throws(() => returnAcceptanceForFix(uploadedWf({ companyResponseFileUrl: "" }), { note: "x", by: "x" }), /ไม่พบไฟล์/);
  assert.throws(() => returnAcceptanceForFix(uploadedWf({ companyResponseStatus: "ACCEPTED" }), { note: "x", by: "x" }), /ยืนยันแบบตอบรับแล้ว/);
  assert.equal(returnAcceptanceForFix(uploadedWf({ companyResponseStatus: "ADVISOR_APPROVED" }), { note: "ตรวจผิด", by: "x" }).advisorAcceptanceStatus, "RETURNED");
});

test("acceptanceQueueTab: ส่งกลับให้แก้อยู่ในตรวจล่าสุด 7 วัน · อัปโหลดใหม่แล้วกลับไปรอตรวจ", () => {
  const returned = returnAcceptanceForFix(uploadedWf(), { note: "แก้", by: "x", now: daysAgo(1).toISOString() });
  assert.equal(acceptanceQueueTab(returned, NOW), "recent");
  assert.equal(acceptanceQueueTab({ ...returned, advisorAcceptanceReviewedAt: daysAgo(15).toISOString() }, NOW), null);
  const reuploaded = { ...returned, companyResponseStatus: "WAITING_ADVISOR_APPROVAL", companyResponseFileUrl: "b.pdf", advisorAcceptanceStatus: "PENDING" };
  assert.equal(isReturnedForFix(reuploaded), false);
  assert.equal(acceptanceQueueTab(reuploaded, NOW), "pending");
});
