import test from "node:test";
import assert from "node:assert/strict";
import {
  branchPendingNotForStaff,
  buildCompanyReviewItems,
  canMergeIntoBranch,
  companyKey,
  editableRows,
  isBranchStillUsed,
  isNewBranchItem,
  isLetterIssuedFor,
  mergeTargetCompanies,
  otherBranchProvinces,
  restoreRemovedPending,
  rowBelongsToBranch,
  settlePendingAfterProvinceChange,
  toReviewStudent,
  undoBlockReason,
  validateConfirmName,
} from "../src/utils/companyReview";
import type { CompanyMergeLog, MasterCompanyRecord, StudentDocWorkflowRecord } from "../src/utils/superAdminStore";

function master(id: string, nameTh: string, status: MasterCompanyRecord["status"], province = "-"): MasterCompanyRecord {
  return {
    id,
    nameTh,
    nameEn: "-",
    province,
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
    province: "",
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
  const item = { name: "บ. เอบีซี" };
  assert.equal(validateConfirmName("  ", item, MASTER), "กรุณาระบุชื่อบริษัท");
  assert.match(String(validateConfirmName("ก".repeat(201), item, MASTER)), /ยาวเกิน/);
  assert.match(String(validateConfirmName("บริษัท  เอบีซี จำกัด", item, MASTER)), /ยุบรวม/);
  assert.equal(validateConfirmName("บริษัท เอบีซี (ประเทศไทย) จำกัด", item, MASTER), null);
  assert.equal(validateConfirmName("บ.เอบีซี", item, MASTER), null); // ชื่อเดิม (ต่างแค่ช่องว่าง)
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

test("isBranchStillUsed: ชื่อไม่สนช่องว่าง + จังหวัดเดียวกัน (ไม่ระบุจังหวัด = ถือว่ายังใช้)", () => {
  assert.equal(isBranchStillUsed({ name: "บ. เอบีซี" }, [{ name: "บริษัทอื่น" }, { name: "บ.เอบีซี" }]), true);
  assert.equal(isBranchStillUsed({ name: "บ. เอบีซี" }, [{ name: "บริษัทอื่น" }, { name: null }]), false);
  const cm = { name: "google", province: "เชียงใหม่" };
  assert.equal(isBranchStillUsed(cm, [{ name: "google", province: "กรุงเทพมหานคร" }]), false);
  assert.equal(isBranchStillUsed(cm, [{ name: "Google", province: "จังหวัดเชียงใหม่" }]), true);
  assert.equal(isBranchStillUsed(cm, [{ name: "google", province: "" }]), true);
});

// ---------- ชื่อเดียวกันคนละจังหวัด = คนละสาขา (SCRUM-164) ----------
const G_BKK = master("G1", "google", "VERIFIED", "กรุงเทพมหานคร");
const G_CNX = master("G2", "google", "PENDING_REVIEW", "เชียงใหม่");
const student = (id: number, province: string, programType = "INTERNSHIP") => ({
  id,
  studentCode: `6700000${id}`,
  nameTh: `น${id}`,
  companies: [{ id: id * 10, name: "google", checklistStatus: "APPROVED", programType }],
  placement: { id: id * 100, companyId: id * 10, companyNameTh: "google", status: "PENDING", province },
});

test("สาขาใหม่: ชื่อตรงกับบริษัทที่ตรวจแล้วแต่คนละจังหวัด → ขึ้นให้ที่ปรึกษาตรวจ · จังหวัดเดียวกันไม่ขึ้น", () => {
  const rows = [student(1, "เชียงใหม่"), student(2, "กทม."), student(3, "ขอนแก่น"), student(4, "")].map((s) => toReviewStudent(s, {}));
  const items = buildCompanyReviewItems(rows, [G_CNX, G_BKK], {});
  assert.deepEqual(items.map((i) => [i.province, i.pending?.id ?? null, i.students.map((r) => r.studentId)]), [
    ["ขอนแก่น", null, [3]],
    ["เชียงใหม่", "G2", [1]],
  ]);
  // บริษัท + Placement ของคนเดียวกันรวมเป็นแถวเดียว
  assert.deepEqual([items[1].students[0].companyIds, items[1].students[0].placementId], [[10], 100]);
  assert.deepEqual(otherBranchProvinces([G_CNX, G_BKK], "Google", "เชียงใหม่"), ["กรุงเทพมหานคร"]);
  // ยืนยันสาขาเชียงใหม่แล้ว → หายเฉพาะรายการนั้น
  const after = buildCompanyReviewItems(rows, [{ ...G_CNX, status: "VERIFIED" }, G_BKK], {});
  assert.deepEqual(after.map((i) => i.province), ["ขอนแก่น"]);
});

test("สาขาใหม่: ใช้จังหวัดที่กรอกแยกต่อบริษัทก่อน Placement · Checklist สหกิจเทียบด้วยชื่ออย่างเดียว", () => {
  const s = student(1, "กรุงเทพมหานคร");
  const info = { province: "เชียงใหม่" } as any;
  const [item, ...rest] = buildCompanyReviewItems([toReviewStudent(s, { "10": info })], [G_BKK], {});
  assert.equal(item.province, "เชียงใหม่");
  assert.equal(rest.length, 0); // Placement ของบริษัทเดียวกันไม่แตกเป็นอีกรายการ
  const coop = { ...student(2, "เชียงใหม่", "COOP"), placement: null };
  assert.equal(buildCompanyReviewItems([toReviewStudent(coop, { "20": info })], [G_BKK], {}).length, 0);
});

test("สาขาใหม่: เคยลบชื่อนี้ แต่นิสิตยื่นสาขานี้เข้ามาใหม่ (มีรายการรอตรวจ) → ยังขึ้น", () => {
  const rows = [toReviewStudent(student(1, "เชียงใหม่"), {})];
  assert.equal(buildCompanyReviewItems(rows, [G_BKK, G_CNX], {}, ["google"]).length, 1);
  assert.equal(buildCompanyReviewItems(rows, [G_BKK], {}, ["google"]).length, 0);
});

test("สาขาใหม่: แก้ตัวสะกดเป็นชื่อที่มีในจังหวัดอื่นได้ · จังหวัดเดียวกันต้องยุบรวม · ยุบรวมข้ามจังหวัดไม่ได้", () => {
  assert.equal(validateConfirmName("google", { name: "goggle", province: "เชียงใหม่" }, [G_BKK]), null);
  assert.match(String(validateConfirmName("google", { name: "goggle", province: "กรุงเทพฯ" }, [G_BKK])), /ยุบรวม/);
  assert.equal(canMergeIntoBranch("เชียงใหม่", "กรุงเทพมหานคร"), false);
  assert.equal(canMergeIntoBranch("กทม.", "กรุงเทพมหานคร"), true);
  assert.equal(canMergeIntoBranch("เชียงใหม่", "-"), true);
  assert.equal(canMergeIntoBranch("", "กรุงเทพมหานคร"), true);
});

test("สาขาใหม่: ย้อนกลับการยุบรวม → ใส่รายการรอตรวจของสาขาเดิมคืน แม้มีชื่อนี้ที่จังหวัดอื่น", () => {
  const list = [G_BKK];
  const l = log({ fromName: "google", removedPending: G_CNX });
  assert.equal(restoreRemovedPending(list, l), true);
  assert.equal(restoreRemovedPending(list, l), false);
});

// ---------- SCRUM-193 ----------
test("บริษัทเดิมแต่จังหวัดใหม่: ยืนยันได้แค่สาขา เปลี่ยนชื่อไม่ได้", () => {
  assert.equal(isNewBranchItem({ name: "Google", province: "เชียงใหม่" }, [G_BKK]), true);
  assert.equal(isNewBranchItem({ name: "google", province: "กทม." }, [G_BKK]), false); // จังหวัดเดิม
  assert.equal(isNewBranchItem({ name: "google", province: "" }, [G_BKK]), false); // ไม่ระบุจังหวัด
  assert.equal(isNewBranchItem({ name: "บริษัทใหม่", province: "เชียงใหม่" }, [G_BKK]), false);
  assert.equal(isNewBranchItem({ name: "google", province: "เชียงใหม่" }, [G_CNX]), false); // อีกสาขายังรอตรวจ = ยังไม่ใช่บริษัทเดิม
  const item = { name: "google", province: "เชียงใหม่" };
  assert.match(String(validateConfirmName("กูเกิล", item, [G_BKK])), /ยืนยันได้เฉพาะสาขา/);
  assert.equal(validateConfirmName("google", item, [G_BKK]), null);
});

test("แก้ชื่อ/ยุบรวมของเจ้าหน้าที่ กระทบเฉพาะแถวของสาขานั้น", () => {
  const list = [G_CNX, G_BKK];
  const own = (target: MasterCompanyRecord, province: string, m = list) => rowBelongsToBranch(m, target, { name: "Google", province });
  assert.deepEqual([own(G_CNX, "เชียงใหม่"), own(G_CNX, "กรุงเทพฯ"), own(G_CNX, "ขอนแก่น")], [true, false, false]);
  // แถวไม่ระบุจังหวัด: มีหลายสาขา = ไม่รู้ว่าของใคร ไม่แตะ · สาขาเดียว = ของรายการนั้น
  assert.equal(own(G_BKK, ""), false);
  assert.equal(own(G_BKK, "", [G_BKK]), true);
  // บริษัทกลางไม่ระบุจังหวัด: รับทุกแถวที่ไม่มีสาขาตรงกว่า
  const noProv = master("G3", "google", "VERIFIED", "-");
  assert.equal(own(noProv, "ขอนแก่น", [noProv, G_BKK]), true);
  assert.equal(own(noProv, "กทม.", [noProv, G_BKK]), false);
  assert.equal(rowBelongsToBranch(list, G_BKK, { name: "googol", province: "กทม." }), false);
});

test("รายการรอตรวจของเจ้าหน้าที่: สาขาใหม่ที่มีที่ปรึกษาไม่ขึ้น · ไม่มีที่ปรึกษายังขึ้น · บริษัทใหม่จริงยังขึ้น", () => {
  const fresh = master("N1", "บริษัทใหม่จริง", "PENDING_REVIEW", "เชียงใหม่");
  const list = [fresh, G_CNX, G_BKK];
  const of = (hasAdvisor: boolean) => [{ ...toReviewStudent(student(1, "เชียงใหม่"), {}), hasAdvisor }];
  const got = (r: ReturnType<typeof branchPendingNotForStaff>) => [[...r.waiting], [...r.unused]];
  assert.deepEqual(got(branchPendingNotForStaff(of(true), list, {})), [["G2"], []]);
  assert.deepEqual(got(branchPendingNotForStaff(of(false), list, {})), [[], []]);
  assert.deepEqual(got(branchPendingNotForStaff([], list, {})), [[], ["G2"]]); // ไม่มีนิสิตใช้แล้ว
});

test("นิสิตแก้จังหวัด: รายการรอตรวจเดิมไม่ค้าง", () => {
  const change = { name: "google", from: "เชียงใหม่", to: "กรุงเทพมหานคร" };
  const a = [{ ...G_CNX }, { ...G_BKK }];
  assert.equal(settlePendingAfterProvinceChange(a, change, []), "removed"); // จังหวัดใหม่มีอยู่แล้ว
  assert.deepEqual(a.map((c) => c.id), ["G1"]);
  const b = [{ ...G_CNX }, { ...G_BKK }];
  assert.equal(settlePendingAfterProvinceChange(b, { ...change, to: "ขอนแก่น", address: "1 ถ.ใหม่" }, []), "moved");
  assert.deepEqual([b[0].province, b[0].address], ["ขอนแก่น", "1 ถ.ใหม่"]);
  const c = [{ ...G_CNX }, { ...G_BKK }];
  assert.equal(settlePendingAfterProvinceChange(c, change, [{ name: "Google", province: "เชียงใหม่" }]), null); // คนอื่นยังใช้
  assert.equal(settlePendingAfterProvinceChange(c, { ...change, to: "จังหวัดเชียงใหม่" }, []), null); // จังหวัดเดิม
  assert.equal(settlePendingAfterProvinceChange([{ ...G_BKK }], { ...change, from: "กทม.", to: "ขอนแก่น" }, []), null); // บริษัทที่ตรวจแล้วไม่แตะ
});
