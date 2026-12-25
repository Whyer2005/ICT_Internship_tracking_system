import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  advisorSummaryMajorCodes,
  buildCompanySummary,
  companyNameKey,
  companySummaryStatus,
  currentCompanyOf,
  NO_COMPANY_NAME,
  type CompanySummaryInput,
} from "../src/utils/companySummary";

function input(over: Partial<CompanySummaryInput>): CompanySummaryInput {
  return {
    studentId: 1,
    studentCode: "67000001",
    nameTh: "นิสิต ทดสอบ",
    major: "วิศวกรรมซอฟต์แวร์",
    companyName: "บริษัท เอ จำกัด",
    checklistStatus: "PENDING",
    stageKey: null,
    position: "",
    windowTerm: "",
    notInterning: false,
    ...over,
  };
}

describe("currentCompanyOf (กฎเดียวกับคิวออกหนังสือของเจ้าหน้าที่)", () => {
  test("Checklist ที่ผ่านแล้วมาก่อน Checklist ล่าสุด", () => {
    const r = currentCompanyOf(
      [
        { name: "บริษัทใหม่", checklistStatus: "PENDING" },
        { name: "บริษัทเดิม", checklistStatus: "APPROVED" },
      ],
      null
    );
    assert.deepEqual(r, { name: "บริษัทเดิม", checklistStatus: "APPROVED" });
  });

  test("ไม่มี Checklist ที่ผ่าน → ใช้ชื่อจากสถานที่ฝึก (ที่ไม่ถูกปฏิเสธ) ก่อน Checklist ล่าสุด", () => {
    const companies = [{ name: "บริษัท Checklist", checklistStatus: "PENDING" }];
    assert.equal(currentCompanyOf(companies, { status: "PENDING", companyNameTh: "บริษัท Placement" }).name, "บริษัท Placement");
    assert.equal(currentCompanyOf(companies, { status: "REJECTED", companyNameTh: "บริษัท Placement" }).name, "บริษัท Checklist");
  });

  test("ไม่มีบริษัทเลย → ชื่อว่าง สถานะ NONE", () => {
    assert.deepEqual(currentCompanyOf([], null), { name: "", checklistStatus: "NONE" });
  });
});

test("companySummaryStatus: ขั้นเอกสารมาก่อนผล Checklist", () => {
  assert.equal(companySummaryStatus("APPROVED", "request_letter_issued"), "request_letter_issued");
  assert.equal(companySummaryStatus("APPROVED", null), "CHECKLIST_APPROVED");
  assert.equal(companySummaryStatus("REJECTED"), "CHECKLIST_REJECTED");
  assert.equal(companySummaryStatus("PENDING"), "CHECKLIST_PENDING");
  assert.equal(companySummaryStatus("NONE"), "CHECKLIST_PENDING");
});

test("advisorSummaryMajorCodes: สาขาของอาจารย์ + สาขาของนิสิตในที่ปรึกษา ไม่ซ้ำ ไม่เอาค่าที่จับคู่ไม่ได้", () => {
  assert.deepEqual(advisorSummaryMajorCodes("วิศวกรรมซอฟต์แวร์", ["221 วิศวกรรมซอฟต์แวร์", "CS", null, "ไม่รู้จัก"]), ["SE", "CS"]);
  assert.deepEqual(advisorSummaryMajorCodes(null, []), []);
});

describe("buildCompanySummary", () => {
  const masters = [
    { nameTh: "บริษัท เอ จำกัด", province: "เชียงใหม่", status: "ACTIVE" },
    { nameTh: "บริษัทใหม่รอตรวจ", province: "รอระบุจังหวัด", status: "PENDING_REVIEW" },
  ];

  test("จัดกลุ่มชื่อที่ต่างกันแค่ช่องว่าง/ตัวพิมพ์ · บริษัทคนมากขึ้นก่อน · ใช้ชื่อและจังหวัดจากฐานข้อมูลกลาง", () => {
    const r = buildCompanySummary(
      [
        input({ studentId: 1, studentCode: "67000001", companyName: "บริษัท เอ จำกัด" }),
        input({ studentId: 2, studentCode: "67000002", companyName: "บริษัทเอ  จำกัด", major: "CS" }),
        input({ studentId: 3, studentCode: "67000003", companyName: "บริษัทใหม่รอตรวจ" }),
      ],
      masters
    );
    assert.equal(r.totals.companies, 2);
    assert.equal(r.totals.students, 3);
    const [a, b] = r.groups;
    assert.equal(a.companyName, "บริษัท เอ จำกัด");
    assert.equal(a.count, 2);
    assert.equal(a.province, "เชียงใหม่");
    assert.equal(a.inMasterData, true);
    assert.deepEqual(a.majors.map((m) => m.code).sort(), ["CS", "SE"]);
    assert.equal(b.companyName, "บริษัทใหม่รอตรวจ");
    assert.equal(b.province, "", "จังหวัดที่ยังเป็นค่ารอระบุไม่แสดง");
    assert.equal(b.inMasterData, false, "ชื่อที่นิสิตพิมพ์เองและยังรอตรวจ ไม่นับว่าอยู่ในฐานข้อมูลกลาง");
  });

  test("ไม่นับนิสิตที่ยังไม่มีบริษัท", () => {
    const r = buildCompanySummary([input({ companyName: "" }), input({ companyName: NO_COMPANY_NAME })], masters);
    assert.equal(r.totals.students, 0);
    assert.equal(r.groups.length, 0);
  });

  test("ตัวกรองสาขา / รุ่น / รอบออกฝึก / สถานะ — ตัวเลือกของตัวกรองไม่หายตามตัวกรองที่เลือก", () => {
    const all = [
      input({ studentId: 1, studentCode: "67000001", major: "SE", windowTerm: "2/2568", checklistStatus: "APPROVED", stageKey: "request_letter_issued" }),
      input({ studentId: 2, studentCode: "66000002", major: "CS", windowTerm: "1/2569" }),
      input({ studentId: 3, studentCode: "67000003", major: "SE", windowTerm: "" }),
    ];
    const bySe = buildCompanySummary(all, masters, { majorCode: "SE" });
    assert.equal(bySe.totals.students, 2);
    assert.deepEqual(bySe.options.majors.map((m) => m.code).sort(), ["CS", "SE"]);
    assert.deepEqual(bySe.options.cohorts, ["67", "66"]);
    assert.deepEqual(bySe.options.windowTerms, ["1/2569", "2/2568"]);

    assert.equal(buildCompanySummary(all, masters, { cohortCode: "66" }).totals.students, 1);
    assert.equal(buildCompanySummary(all, masters, { windowTerm: "2/2568" }).totals.students, 1);
    assert.equal(buildCompanySummary(all, masters, { windowTerm: "NONE" }).totals.students, 1);
    assert.equal(buildCompanySummary(all, masters, { status: "request_letter_issued" }).totals.students, 1);
    assert.equal(buildCompanySummary(all, masters, { majorCode: "ALL", status: "ALL" }).totals.students, 3);
  });

  test("ในกลุ่ม: นิสิตที่ไปถึงขั้นเอกสารไกลกว่าขึ้นก่อน และมีป้ายสถานะ", () => {
    const r = buildCompanySummary(
      [
        input({ studentId: 1, studentCode: "67000001", checklistStatus: "PENDING" }),
        input({ studentId: 2, studentCode: "67000002", checklistStatus: "APPROVED", stageKey: "dispatch_letter_issued" }),
      ],
      masters
    );
    const students = r.groups[0].students;
    assert.deepEqual(students.map((s) => s.studentCode), ["67000002", "67000001"]);
    assert.equal(students[0].statusLabel, "ออกหนังสือส่งตัวแล้ว");
    assert.equal(students[1].statusLabel, "Checklist รอตรวจ");
  });

  test("companyNameKey ตัดช่องว่างและไม่สนตัวพิมพ์", () => {
    assert.equal(companyNameKey("  ABC  Co. Ltd "), "abcco.ltd");
  });
});
