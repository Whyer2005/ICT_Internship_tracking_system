import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCompanyReviewItems,
  companyKey,
  editableRows,
  isLetterIssuedFor,
  isNameStillUsed,
  mergeTargetCompanies,
  restoreRemovedPending,
  undoBlockReason,
  validateConfirmName,
} from "../src/utils/companyReview";
import type { CompanyMergeLog, MasterCompanyRecord, StudentDocWorkflowRecord } from "../src/utils/superAdminStore";

function master(id: string, nameTh: string, status: MasterCompanyRecord["status"]): MasterCompanyRecord {
  return {
    id,
    nameTh,
    nameEn: "-",
    province: "-",
    address: "-",
    hrContactName: "-",
    hrPhone: "-",
    hrEmail: "-",
    recommendedPositions: "-",
    status,
    createdAt: "2026-12-01T00:00:00.000Z",
  };
}

function wf(companyName: string, requestLetterIssued: boolean): StudentDocWorkflowRecord {
  return { studentId: 1, studentCode: "1", companyName, requestLetterIssued, companyResponseStatus: "NOT_SENT" } as StudentDocWorkflowRecord;
}

const MASTER = [
  master("M1", "บริษัท เอบีซี จำกัด", "VERIFIED"),
  master("M2", "บริษัท คณะ จำกัด", "PARTNER"),
  master("M3", "บริษัท ห้ามส่ง จำกัด", "BLACKLIST"),
  master("P1", "บ. เอบีซี", "PENDING_REVIEW"),
];

test("companyKey: ตัดช่องว่างทั้งหมดและไม่สนตัวพิมพ์", () => {
  assert.equal(companyKey("  ABC  Co ,Ltd "), "abcco,ltd");
  assert.equal(companyKey(null), "");
});

test("buildCompanyReviewItems: เอาเฉพาะชื่อที่ยังไม่ผ่านการตรวจ และรวมนิสิตที่ใช้ชื่อเดียวกัน", () => {
  const items = buildCompanyReviewItems(
    [
      {
        id: 1,
        studentCode: "67000001",
        nameTh: "ก",
        companies: [
          { id: 11, name: "บ.เอบีซี", checklistStatus: "PENDING" }, // ตรงกับรายการรอตรวจ (ช่องว่างต่างกัน)
          { id: 12, name: "บริษัท เอบีซี จำกัด", checklistStatus: "PENDING" }, // ตรวจแล้ว → ไม่นับ
          { id: 13, name: "บริษัทที่ไม่ผ่าน", checklistStatus: "REJECTED" }, // Checklist ไม่ผ่าน → ไม่นับ
        ],
        placement: { id: 101, companyNameTh: "บ. เอบีซี", status: "PENDING" },
      },
      {
        id: 2,
        studentCode: "67000002",
        nameTh: "ข",
        companies: [
          { id: 21, name: "บ. เอบีซี", checklistStatus: "APPROVED" },
          { id: 22, name: "บริษัท ห้ามส่ง จำกัด", checklistStatus: "PENDING" }, // Blacklist ไม่ใช่บริษัทใหม่
          { id: 23, name: "บริษัทใหม่ไม่มีในระบบ", checklistStatus: "PENDING" },
        ],
      },
    ],
    MASTER,
    { "2": wf("บ.เอบีซี", true) }
  );
  assert.deepEqual(items.map((i) => i.name).sort(), ["บ. เอบีซี", "บริษัทใหม่ไม่มีในระบบ"].sort());
  const abc = items.find((i) => i.name === "บ. เอบีซี")!;
  assert.equal(abc.pending?.id, "P1");
  assert.deepEqual(abc.students.map((r) => [r.studentId, r.companyIds, r.placementId, r.letterIssued]), [
    [1, [11], 101, false],
    [2, [21], null, true],
  ]);
  assert.equal(items.find((i) => i.name === "บริษัทใหม่ไม่มีในระบบ")!.pending, null);
});

test("buildCompanyReviewItems: ชื่อที่เจ้าหน้าที่ลบทิ้งไม่นับ", () => {
  const items = buildCompanyReviewItems(
    [{ id: 1, studentCode: "1", nameTh: "ก", companies: [{ id: 1, name: "ทดสอบ", checklistStatus: "PENDING" }] }],
    MASTER,
    {},
    ["ทด สอบ"]
  );
  assert.equal(items.length, 0);
});

test("editableRows: ข้ามนิสิตที่ออกหนังสือแล้ว", () => {
  const rows = editableRows({
    key: "k",
    name: "x",
    pending: null,
    students: [
      { studentId: 1, studentCode: "1", nameTh: "ก", companyIds: [11, 12], placementId: 101, checklistStatus: "PENDING", letterIssued: false },
      { studentId: 2, studentCode: "2", nameTh: "ข", companyIds: [21], placementId: 201, checklistStatus: "APPROVED", letterIssued: true },
    ],
  });
  assert.deepEqual(rows, { companyIds: [11, 12], placementIds: [101], studentIds: [1] });
});

test("validateConfirmName: ต้องมีชื่อ ไม่ยาวเกิน และห้ามซ้ำกับบริษัทที่ตรวจแล้ว (ให้ใช้ยุบรวม)", () => {
  const key = companyKey("บ. เอบีซี");
  assert.equal(validateConfirmName("  ", key, MASTER), "กรุณาระบุชื่อบริษัท");
  assert.match(String(validateConfirmName("ก".repeat(201), key, MASTER)), /ยาวเกิน/);
  assert.match(String(validateConfirmName("บริษัท  เอบีซี จำกัด", key, MASTER)), /ยุบรวม/);
  assert.equal(validateConfirmName("บริษัท เอบีซี (ประเทศไทย) จำกัด", key, MASTER), null);
  assert.equal(validateConfirmName("บ.เอบีซี", key, MASTER), null); // ชื่อเดิม (ต่างแค่ช่องว่าง)
});

test("mergeTargetCompanies: เฉพาะยืนยันแล้ว / คณะเป็นผู้เพิ่ม", () => {
  assert.deepEqual(mergeTargetCompanies(MASTER).map((c) => c.id), ["M1", "M2"]);
});

test("isLetterIssuedFor: ต้องออกหนังสือแล้วและเป็นบริษัทเดียวกัน", () => {
  assert.equal(isLetterIssuedFor(wf("บริษัท เอบีซี จำกัด", true), "บริษัทเอบีซี จำกัด"), true);
  assert.equal(isLetterIssuedFor(wf("บริษัทอื่น", true), "บริษัท เอบีซี จำกัด"), false);
  assert.equal(isLetterIssuedFor(wf("บริษัท เอบีซี จำกัด", false), "บริษัท เอบีซี จำกัด"), false);
  assert.equal(isLetterIssuedFor(undefined, "x"), false);
});

function log(over: Partial<CompanyMergeLog> = {}): CompanyMergeLog {
  return {
    id: "L1",
    mergedAt: "2026-12-04T00:00:00.000Z",
    byRole: "ADVISOR",
    byStaffId: 7,
    byName: "อ.ที่ปรึกษา",
    fromName: "บ. เอบีซี",
    targetId: "M1",
    targetName: "บริษัท เอบีซี จำกัด",
    companyIds: [11],
    placementIds: [101],
    studentIds: [1],
    removedPending: master("P1", "บ. เอบีซี", "PENDING_REVIEW"),
    ...over,
  };
}

test("undoBlockReason: อาจารย์ย้อนได้เฉพาะของตัวเอง · เจ้าหน้าที่ย้อนได้ทุกรายการ · ออกหนังสือแล้วห้ามย้อน", () => {
  assert.equal(undoBlockReason(log(), {}, { role: "ADVISOR", staffId: 7 }), null);
  assert.match(String(undoBlockReason(log(), {}, { role: "ADVISOR", staffId: 8 })), /เฉพาะรายการที่คุณยุบรวมเอง/);
  assert.match(String(undoBlockReason(log({ byRole: "STAFF", byStaffId: 7 }), {}, { role: "ADVISOR", staffId: 7 })), /เฉพาะรายการที่คุณยุบรวมเอง/);
  assert.equal(undoBlockReason(log(), {}, { role: "STAFF", staffId: null }), null);
  assert.match(String(undoBlockReason(log({ undoneAt: "x" }), {}, { role: "STAFF", staffId: null })), /ย้อนกลับไปแล้ว/);
  assert.match(
    String(undoBlockReason(log(), { "1": wf("บริษัท เอบีซี จำกัด", true) }, { role: "STAFF", staffId: null })),
    /ออกหนังสือ/
  );
});

test("restoreRemovedPending: ใส่คืนเมื่อเคยถูกลบและยังไม่มีชื่อนี้ในฐานข้อมูลกลาง", () => {
  const list = [master("M1", "บริษัท เอบีซี จำกัด", "VERIFIED")];
  assert.equal(restoreRemovedPending(list, log()), true);
  assert.equal(list[0].id, "P1");
  assert.equal(restoreRemovedPending(list, log()), false); // มีแล้ว ไม่ใส่ซ้ำ
  assert.equal(restoreRemovedPending([], log({ removedPending: null })), false);
});

test("isNameStillUsed: เทียบแบบไม่สนช่องว่าง", () => {
  assert.equal(isNameStillUsed("บ. เอบีซี", ["บริษัทอื่น", "บ.เอบีซี"]), true);
  assert.equal(isNameStillUsed("บ. เอบีซี", ["บริษัทอื่น", null]), false);
});
