import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeStudentIdsOfBatch,
  appendStudentsToBatch,
  findAppendableBatch,
  backfillLegacyBatches,
  batchProvinces,
  legacyProvinceFromPlacements,
  placementProvinceFor,
  batchesForStudent,
  cancelLetterBatch,
  cancelLetterBlockReason,
  checklistChangeBlockReason,
  findIneligibleForLetter,
  latestCancelledRequestBatch,
  getLetterBatch,
  newBatchId,
  saveLetterBatch,
  supersededByDocNos,
  toBatchStudent,
} from "../src/utils/letterBatches";
import type { LetterBatchStudent, StudentDocWorkflowRecord } from "../src/utils/superAdminStore";

function wf(id: number, extra: Partial<StudentDocWorkflowRecord> = {}): StudentDocWorkflowRecord {
  return {
    studentId: id,
    studentCode: String(67000000 + id),
    companyName: "tesla",
    requestLetterIssued: false,
    companyResponseStatus: "NOT_SENT",
    dispatchLetterIssued: false,
    isLocked: false,
    ...extra,
  };
}

const info = (id: number): LetterBatchStudent => ({
  studentId: id, studentCode: String(67000000 + id), nameTh: `นิสิต ${id}`, major: "SE", position: "Dev", phone: "-",
});

test("newBatchId แยกประเภทและไม่ซ้ำ", () => {
  assert.match(newBatchId("REQUEST"), /^REQ-\d+-[A-Z0-9]+$/);
  assert.match(newBatchId("DISPATCH"), /^DSP-\d+-[A-Z0-9]+$/);
  assert.notEqual(newBatchId("REQUEST", 1), newBatchId("REQUEST", 1));
});

test("toBatchStudent ใช้ค่าเริ่มต้นเมื่อไม่มีข้อมูลตำแหน่ง/เบอร์", () => {
  const s = toBatchStudent({ id: 5, studentCode: "67000005", nameTh: "ก", major: null, phone: null, placement: null });
  assert.equal(s.position, "นิสิตฝึกงาน");
  assert.equal(s.phone, "-");
  assert.equal(s.major, "-");
  assert.equal(s.internStartDate, undefined);
  assert.equal(s.internEndDate, undefined);
});

test("toBatchStudent เก็บช่วงฝึกของรอบออกฝึก ณ วันที่ออกหนังสือ", () => {
  const s = toBatchStudent({
    id: 6, studentCode: "67000006", nameTh: "ข", major: "SE", phone: "0800000000", placement: null,
    internshipWindow: { internStartDate: new Date("2026-11-02T00:00:00.000Z"), internEndDate: new Date("2027-02-19T00:00:00.000Z") },
  });
  assert.equal(s.internStartDate, "2026-11-02");
  assert.equal(s.internEndDate, "2027-02-19");
});

test("REQUEST: นิสิตที่มีหนังสือแล้วออกซ้ำไม่ได้", () => {
  const state = { docWorkflowMap: { "1": wf(1, { requestLetterIssued: true, requestLetterDocNo: "อว 1" }), "2": wf(2) } };
  const bad = findIneligibleForLetter(state, [1, 2, 3], "REQUEST");
  assert.deepEqual(bad.map((b) => b.studentId), [1]);
});

test("DISPATCH: ต้องบริษัทตอบรับแล้ว และยังไม่ส่งตัว", () => {
  const state = {
    docWorkflowMap: {
      "1": wf(1, { companyResponseStatus: "ACCEPTED" }),
      "2": wf(2, { companyResponseStatus: "WAITING_RESPONSE" }),
      "3": wf(3, { companyResponseStatus: "ACCEPTED", dispatchLetterIssued: true }),
    },
  };
  const bad = findIneligibleForLetter(state, [1, 2, 3, 4], "DISPATCH");
  assert.deepEqual(bad.map((b) => b.studentId).sort(), [2, 3, 4]);
});

test("รายชื่อในฉบับเป็น snapshot และค้นฉบับของนิสิตได้ (ใหม่ → เก่า)", () => {
  const state: any = { docWorkflowMap: {} };
  saveLetterBatch(state, { batchId: "A", type: "REQUEST", companyName: "tesla", docNo: "1", letterDate: "2026-11-01",
    signatureSnapshot: "", students: [info(1), info(2), info(3)], issuedAt: "2026-11-01T00:00:00Z" });
  saveLetterBatch(state, { batchId: "B", type: "REQUEST", companyName: "google", docNo: "2", letterDate: "2026-11-10",
    signatureSnapshot: "", students: [info(1)], issuedAt: "2026-11-10T00:00:00Z" });
  assert.deepEqual(batchesForStudent(state, 1).map((b) => b.batchId), ["B", "A"]);
  assert.deepEqual(batchesForStudent(state, 3).map((b) => b.batchId), ["A"]);
  assert.equal(getLetterBatch(state, "A")?.students.length, 3);
  assert.equal(getLetterBatch(state, "ZZZ"), null);
  assert.equal(getLetterBatch(state, undefined), null);
});

test("backfill: รวมข้อมูลเดิมเป็นฉบับตาม batchId / เลขที่+บริษัท และไม่ทำซ้ำ", () => {
  const state: any = {
    docWorkflowMap: {
      "1": wf(1, { requestLetterIssued: true, requestLetterDocNo: "ว 10", requestLetterBatchId: "OLD-1", requestLetterDate: "2026-11-02" }),
      "2": wf(2, { requestLetterIssued: true, requestLetterDocNo: "ว 10", requestLetterBatchId: "OLD-1", requestLetterDate: "2026-11-02" }),
      "3": wf(3, { requestLetterIssued: true, requestLetterDocNo: "ว 11", companyName: "google",
        companyResponseStatus: "ACCEPTED", dispatchLetterIssued: true, dispatchLetterDocNo: "ว 50" }),
      "4": wf(4),
    },
  };
  const map = new Map([1, 2, 3, 4].map((i) => [i, info(i)]));
  assert.equal(backfillLegacyBatches(state, map), true);
  assert.equal(state.letterBatches["OLD-1"].students.length, 2);
  assert.equal(state.letterBatches["OLD-1"].legacy, true);
  const req3 = state.docWorkflowMap["3"].requestLetterBatchId;
  assert.equal(req3, "LEGACY-REQ-ว 11|google");
  assert.equal(state.letterBatches[req3].students[0].studentId, 3);
  const dsp3 = state.docWorkflowMap["3"].dispatchLetterBatchId;
  assert.equal(state.letterBatches[dsp3].type, "DISPATCH");
  assert.equal(state.docWorkflowMap["4"].requestLetterBatchId, undefined);
  // เรียกซ้ำต้องไม่สร้างใหม่
  assert.equal(backfillLegacyBatches(state, map), false);
});

// ===== ยกเลิกหนังสือขอความอนุเคราะห์ที่ออกผิด (BR-45.1 · CR-027) =====
function issuedState() {
  const state: any = {
    docWorkflowMap: {
      "1": wf(1, { requestLetterIssued: true, requestLetterDocNo: "อว 7316/ว 101", requestLetterBatchId: "REQ-A", companyResponseStatus: "WAITING_RESPONSE", isLocked: true, interviewDate: "2026-12-20" }),
      "2": wf(2, { requestLetterIssued: true, requestLetterDocNo: "อว 7316/ว 101", requestLetterBatchId: "REQ-A", companyResponseStatus: "WAITING_RESPONSE", isLocked: true }),
      // คนที่ 3 อยู่ในฉบับ แต่บริษัทปฏิเสธไปแล้ว (เวิร์กโฟลว์ถูกล้าง) → ไม่ใช่ผู้ใช้ฉบับนี้อีก
      "3": wf(3, { companyResponseStatus: "REJECTED" }),
    },
    letterBatches: {},
  };
  saveLetterBatch(state, {
    batchId: "REQ-A", type: "REQUEST", companyName: "tesla", docNo: "อว 7316/ว 101", letterDate: "2026-12-01",
    signatureSnapshot: "", students: [info(1), info(2), info(3)], issuedAt: "2026-12-01T03:00:00.000Z",
  });
  return state;
}

test("ยกเลิกหนังสือ: นับเฉพาะนิสิตที่ยังใช้ฉบับนี้ · ยกเลิกได้ก่อนมีใครอัปโหลดแบบตอบรับ", () => {
  const state = issuedState();
  assert.deepEqual(activeStudentIdsOfBatch(state, getLetterBatch(state, "REQ-A")!), [1, 2]);
  assert.equal(cancelLetterBlockReason(state, "REQ-A"), null);
  assert.equal(cancelLetterBlockReason(state, "NOPE"), "ไม่พบหนังสือฉบับนี้");

  state.docWorkflowMap["2"].companyResponseFileUrl = "https://x/acc.pdf";
  state.docWorkflowMap["2"].companyResponseStatus = "WAITING_ADVISOR_APPROVAL";
  assert.match(cancelLetterBlockReason(state, "REQ-A")!, /อัปโหลดแบบตอบรับ.*นิสิต 2/);
});

test("ยกเลิกหนังสือ: ยกเลิกไม่ได้ถ้าเป็นหนังสือส่งตัว / ยกเลิกไปแล้ว / ไม่มีใครใช้ฉบับนี้แล้ว", () => {
  const state = issuedState();
  saveLetterBatch(state, {
    batchId: "DSP-A", type: "DISPATCH", companyName: "tesla", docNo: "อว 9", letterDate: "2026-12-02",
    signatureSnapshot: "", students: [info(1)], issuedAt: "2026-12-02T03:00:00.000Z",
  });
  assert.equal(cancelLetterBlockReason(state, "DSP-A"), "ยกเลิกได้เฉพาะหนังสือขอความอนุเคราะห์");

  state.docWorkflowMap["1"] = wf(1, { companyResponseStatus: "REJECTED" });
  state.docWorkflowMap["2"] = wf(2, { requestLetterIssued: true, requestLetterBatchId: "REQ-B" });
  assert.match(cancelLetterBlockReason(state, "REQ-A")!, /ไม่ต้องยกเลิก/);
});

test("ฉบับที่ไม่มีนิสิตใช้แล้ว: บอกเลขที่ฉบับใหม่ที่ใช้แทน · ฉบับที่ยังใช้อยู่/ยกเลิกแล้ว = null", () => {
  const state = issuedState();
  const reqA = () => getLetterBatch(state, "REQ-A")!;
  assert.equal(supersededByDocNos(state, reqA()), null); // ยังมีนิสิตใช้อยู่

  // ออกฉบับใหม่ทับ: คนที่ 1 ได้ฉบับ REQ-B · คนที่ 2 บริษัทปฏิเสธ
  state.docWorkflowMap["1"] = wf(1, { requestLetterIssued: true, requestLetterBatchId: "REQ-B", requestLetterDocNo: "อว 7316/ว 202" });
  state.docWorkflowMap["2"] = wf(2, { companyResponseStatus: "REJECTED" });
  assert.deepEqual(supersededByDocNos(state, reqA()), ["อว 7316/ว 202"]);

  state.docWorkflowMap["1"] = wf(1, { companyResponseStatus: "REJECTED" });
  assert.deepEqual(supersededByDocNos(state, reqA()), []); // ไม่มีฉบับใหม่แทน

  reqA().cancelledAt = "2026-12-04T08:00:00.000Z";
  assert.equal(supersededByDocNos(state, reqA()), null); // ยกเลิกแล้วแสดงป้ายยกเลิกแทน
});

test("ยกเลิกหนังสือ: ฉบับเดิมเก็บเป็นประวัติ · นิสิตกลับไปรอออกหนังสือ และออกฉบับใหม่ได้", () => {
  const state = issuedState();
  assert.throws(() => cancelLetterBatch(state, "REQ-A", { by: "staff@up.ac.th", reason: "   " }), /เหตุผล/);

  const { batch, studentIds } = cancelLetterBatch(state, "REQ-A", {
    by: "staff@up.ac.th", reason: "พิมพ์ชื่อผู้รับผิด", now: "2026-12-04T08:00:00.000Z",
  });
  assert.deepEqual(studentIds, [1, 2]);
  assert.equal(batch.cancelledAt, "2026-12-04T08:00:00.000Z");
  assert.equal(batch.cancelReason, "พิมพ์ชื่อผู้รับผิด");
  assert.deepEqual(batch.cancelledStudentIds, [1, 2]);
  assert.equal(batch.students.length, 3); // รายชื่อในฉบับเดิมไม่เปลี่ยน (BR-45)

  const w1 = state.docWorkflowMap["1"];
  assert.equal(w1.requestLetterIssued, false);
  assert.equal(w1.requestLetterBatchId, "");
  assert.equal(w1.companyResponseStatus, "NOT_SENT");
  assert.equal(w1.isLocked, false);
  assert.equal(w1.companyName, "tesla"); // คงบริษัทและวันสัมภาษณ์เดิมไว้ให้ออกฉบับใหม่
  assert.equal(w1.interviewDate, "2026-12-20");
  assert.equal(state.docWorkflowMap["3"].companyResponseStatus, "REJECTED"); // คนที่ไม่ได้ใช้ฉบับนี้ไม่ถูกแตะ

  assert.deepEqual(findIneligibleForLetter(state, [1, 2], "REQUEST"), []);
  assert.equal(cancelLetterBlockReason(state, "REQ-A"), "หนังสือฉบับนี้ถูกยกเลิกไปแล้ว");
  assert.throws(() => cancelLetterBatch(state, "REQ-A", { by: "x", reason: "ซ้ำ" }), /ยกเลิกไปแล้ว/);

  // ประวัติ: ฉบับที่ยกเลิกยังอยู่ในรายการของนิสิต · หาเจอว่าเป็นฉบับล่าสุดที่ยกเลิก (คนที่ 3 ไม่ถูกนับ)
  assert.deepEqual(batchesForStudent(state, 1).map((b) => b.batchId), ["REQ-A"]);
  assert.equal(latestCancelledRequestBatch(state, 1)?.batchId, "REQ-A");
  assert.equal(latestCancelledRequestBatch(state, 3), null);
});

test("ล็อกผล Checklist หลังออกหนังสือ: เปลี่ยนเป็นไม่ผ่าน/รอผลไม่ได้ · อนุมัติซ้ำได้ · ยังไม่ออกหนังสือเปลี่ยนได้", () => {
  const issued = wf(1, { requestLetterIssued: true, requestLetterDocNo: "อว 1" });
  assert.match(checklistChangeBlockReason(issued, "REJECTED")!, /ออกหนังสือขอความอนุเคราะห์แล้ว \(เลขที่ อว 1\)/);
  assert.ok(checklistChangeBlockReason(issued, "PENDING"));
  assert.equal(checklistChangeBlockReason(issued, "APPROVED"), null);
  assert.equal(checklistChangeBlockReason(wf(2), "REJECTED"), null);
  assert.equal(checklistChangeBlockReason(undefined, "REJECTED"), null);
});

test("ยกเลิกหนังสือ: แบบตอบรับเคยถูกส่งกลับให้แก้ (BR-41.1) = บริษัทได้หนังสือแล้ว ยกเลิกไม่ได้ · ฉบับอื่นไม่โดน", () => {
  const state = issuedState();
  const returnRec = { fileName: "acc.pdf", fileUrl: "https://x/acc.pdf", uploadedAt: "", note: "ไม่ชัด", returnedAt: "2026-12-09T00:00:00.000Z", returnedBy: "อ." };
  // ส่งกลับแล้ว ไฟล์ปัจจุบันว่าง สถานะกลับเป็นรอผล แต่ยังยกเลิกไม่ได้
  state.docWorkflowMap["2"].advisorAcceptanceStatus = "RETURNED";
  state.docWorkflowMap["2"].acceptanceReturns = [{ ...returnRec, requestLetterBatchId: "REQ-A" }];
  assert.match(cancelLetterBlockReason(state, "REQ-A")!, /อัปโหลดแบบตอบรับ.*นิสิต 2/);

  // ประวัติที่ส่งกลับเป็นของหนังสือฉบับอื่น → ไม่กันฉบับนี้
  state.docWorkflowMap["2"].acceptanceReturns = [{ ...returnRec, requestLetterBatchId: "REQ-OLD" }];
  assert.equal(cancelLetterBlockReason(state, "REQ-A"), null);
});

test("หนังสือส่งตัวฉบับเดิมที่เพิ่มชื่อได้: บริษัทเดียวกัน + รอบเดียวกัน + ยังไม่ยกเลิก · ล่าสุดก่อน (SCRUM-171)", () => {
  const stu = (id: number, start?: string) => ({ studentId: id, studentCode: `6700000${id}`, nameTh: `นิสิต ${id}`, major: "SE", position: "Dev", phone: "-", ...(start ? { internStartDate: start } : {}) });
  const base = { signatureSnapshot: "", letterDate: "2027-05-01" };
  const batches: any = {
    A: { ...base, batchId: "A", type: "DISPATCH", companyName: "บริษัท เอ จำกัด", docNo: "อว 1", students: [stu(1, "2027-06-01")], issuedAt: "2027-05-01T00:00:00Z" },
    B: { ...base, batchId: "B", type: "DISPATCH", companyName: "บริษัทเอจำกัด", docNo: "อว 2", students: [stu(2, "2027-06-01")], issuedAt: "2027-05-10T00:00:00Z" },
    C: { ...base, batchId: "C", type: "DISPATCH", companyName: "บริษัท เอ จำกัด", docNo: "อว 3", students: [stu(3, "2027-11-01")], issuedAt: "2027-10-01T00:00:00Z" },
    X: { ...base, batchId: "X", type: "DISPATCH", companyName: "บริษัท เอ จำกัด", docNo: "อว 9", students: [stu(4, "2027-06-01")], issuedAt: "2027-05-20T00:00:00Z", cancelledAt: "2027-05-21" },
    R: { ...base, batchId: "R", type: "REQUEST", companyName: "บริษัท เอ จำกัด", docNo: "อว 0", students: [stu(5, "2027-06-01")], issuedAt: "2027-05-25T00:00:00Z" },
  };
  assert.equal(findAppendableBatch(batches, "DISPATCH", "บริษัท เอ จำกัด", "2027-06-01")?.batchId, "B"); // ล่าสุดในรอบเดียวกัน (ข้ามฉบับที่ยกเลิก)
  assert.equal(findAppendableBatch(batches, "DISPATCH", "บริษัท เอ จำกัด", "2027-11-01")?.batchId, "C"); // คนละรอบ = คนละฉบับ
  assert.equal(findAppendableBatch(batches, "DISPATCH", "บริษัท เอ จำกัด", "2028-01-01"), null);
  assert.equal(findAppendableBatch(batches, "DISPATCH", "บริษัท บี จำกัด", "2027-06-01"), null);

  const target = batches.B;
  const added = appendStudentsToBatch(target, [stu(2, "2027-06-01"), stu(6, "2027-06-01")], [{ major: "CS", name: "อ.ซี", phone: "1" }], "staff@up.ac.th", "2027-06-02T00:00:00Z");
  assert.equal(added, 1); // คนที่มีชื่ออยู่แล้วไม่เพิ่มซ้ำ
  assert.deepEqual(target.students.map((s: any) => s.studentId), [2, 6]);
  assert.equal(target.revisedAt, "2027-06-02T00:00:00Z");
  assert.deepEqual(target.instructors, [{ major: "CS", name: "อ.ซี", phone: "1" }]);
});

test("เพิ่มชื่อเข้าฉบับเดิม: ต้องจังหวัดเดียวกัน (คนละสาขา = คนละฉบับ) · ใช้กับหนังสือขอความอนุเคราะห์ด้วย (SCRUM-171)", () => {
  const stu = (id: number, province?: string) => ({ studentId: id, studentCode: `6700000${id}`, nameTh: `นิสิต ${id}`, major: "SE", position: "Dev", phone: "-", internStartDate: "2027-06-01", ...(province ? { province } : {}) });
  const base = { signatureSnapshot: "", letterDate: "2027-05-01", type: "REQUEST", companyName: "บริษัท เอ จำกัด" };
  const batches: any = {
    BKK: { ...base, batchId: "BKK", docNo: "อว 1", students: [stu(1, "กรุงเทพฯ")], issuedAt: "2027-05-01T00:00:00Z" },
    CM: { ...base, batchId: "CM", docNo: "อว 2", students: [stu(2, "จังหวัดเชียงใหม่")], issuedAt: "2027-05-02T00:00:00Z" },
  };
  // จังหวัดตรง (ปรับรูปแบบ กทม./จังหวัด… ก่อนเทียบ)
  assert.equal(findAppendableBatch(batches, "REQUEST", "บริษัท เอ จำกัด", "2027-06-01", { province: "กรุงเทพมหานคร" })?.batchId, "BKK");
  assert.equal(findAppendableBatch(batches, "REQUEST", "บริษัท เอ จำกัด", "2027-06-01", { province: "เชียงใหม่" })?.batchId, "CM");
  // สาขาใหม่ = ไม่มีฉบับให้เพิ่ม
  assert.equal(findAppendableBatch(batches, "REQUEST", "บริษัท เอ จำกัด", "2027-06-01", { province: "ขอนแก่น" }), null);
  // นิสิตไม่ระบุจังหวัด = ไม่เทียบ (ฉบับล่าสุด)
  assert.equal(findAppendableBatch(batches, "REQUEST", "บริษัท เอ จำกัด", "2027-06-01", { province: "รอระบุจังหวัด" })?.batchId, "CM");
  // ชนิดต่างกันไม่ปนกัน
  assert.equal(findAppendableBatch(batches, "DISPATCH", "บริษัท เอ จำกัด", "2027-06-01", { province: "เชียงใหม่" }), null);

  // ฉบับเก่าที่ไม่ได้เก็บจังหวัด → ใช้ Placement ปัจจุบันของคนในฉบับ ถ้ายังเป็นบริษัทเดียวกัน
  const legacy: any = { OLD: { ...base, batchId: "OLD", docNo: "อว 3", students: [stu(3), stu(4)], issuedAt: "2027-05-03T00:00:00Z" } };
  const provinceOf = legacyProvinceFromPlacements(new Map([
    [3, { companyNameTh: "บริษัทเอ จำกัด", province: "ลำปาง" }],
    [4, { companyNameTh: "บริษัท บี จำกัด", province: "ภูเก็ต" }], // ย้ายบริษัทแล้ว = ไม่นับ
  ]));
  assert.deepEqual(batchProvinces(legacy.OLD, provinceOf), ["ลำปาง"]);
  assert.equal(findAppendableBatch(legacy, "REQUEST", "บริษัท เอ จำกัด", "2027-06-01", { province: "ลำปาง", provinceOf })?.batchId, "OLD");
  assert.equal(findAppendableBatch(legacy, "REQUEST", "บริษัท เอ จำกัด", "2027-06-01", { province: "ภูเก็ต", provinceOf }), null);
  // ไม่รู้จังหวัดของฉบับเลย = ถือว่าตรง
  assert.equal(findAppendableBatch(legacy, "REQUEST", "บริษัท เอ จำกัด", "2027-06-01", { province: "ภูเก็ต" })?.batchId, "OLD");

  assert.equal(placementProvinceFor({ companyNameTh: "บริษัท เอ จำกัด", province: "ลำปาง" }, "บริษัทเอ จำกัด"), "ลำปาง");
  assert.equal(placementProvinceFor({ companyNameTh: "บริษัท บี จำกัด", province: "ลำปาง" }, "บริษัท เอ จำกัด"), "");
  assert.equal(placementProvinceFor(null, "บริษัท เอ จำกัด"), "");
});

test("toBatchStudent เก็บจังหวัดของบริษัท (ไม่เก็บค่ารอระบุ)", () => {
  const a = toBatchStudent({ id: 1, studentCode: "67000001", nameTh: "ก", placement: { position: "Dev", province: "เชียงราย" } });
  assert.equal(a.province, "เชียงราย");
  const b = toBatchStudent({ id: 2, studentCode: "67000002", nameTh: "ข", placement: { position: "Dev", province: "รอระบุจังหวัด" } });
  assert.equal(b.province, undefined);
});
