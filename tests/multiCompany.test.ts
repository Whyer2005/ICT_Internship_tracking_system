import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  activeChecklistCompanies,
  activeInternshipCompanies,
  approvedCoopPostingIds,
  chosenCompanyId,
  focusInternshipCompany,
  normalizeProgramType,
  pausedInternshipCompanyIds,
  companyInfoFor,
  needsCompanyChoice,
  placementIsFor,
  withCompanyInfo,
} from "../src/utils/multiCompany";

const A = { id: 1, name: "บริษัท เอ จำกัด", checklistStatus: "APPROVED" };
const B = { id: 2, name: "บริษัท บี จำกัด", checklistStatus: "PENDING" };
const C = { id: 3, name: "บริษัท ซี จำกัด", checklistStatus: "REJECTED" };

describe("needsCompanyChoice", () => {
  test("บริษัทเดียว → ไม่ต้องเลือก", () => {
    assert.equal(needsCompanyChoice([A]), false);
  });
  test("ไม่นับบริษัทที่ไม่อนุมัติ", () => {
    assert.equal(needsCompanyChoice([A, C]), false);
    assert.deepEqual(activeChecklistCompanies([A, C]).map((c) => c.id), [1]);
  });
  test("รอผล/อนุมัติ > 1 แห่ง → ต้องเลือก", () => {
    assert.equal(needsCompanyChoice([A, B]), true);
  });
  test("ไม่มีบริษัท", () => {
    assert.equal(needsCompanyChoice(null), false);
  });
});

describe("placementIsFor", () => {
  test("ผูก companyId → ต้องตรง id", () => {
    assert.equal(placementIsFor({ companyId: 1, companyNameTh: "อื่น" }, A), true);
    assert.equal(placementIsFor({ companyId: 2, companyNameTh: A.name }, A), false);
  });
  test("ข้อมูลเก่าไม่มี companyId → เทียบชื่อ (ไม่สนช่องว่าง/ตัวพิมพ์)", () => {
    assert.equal(placementIsFor({ companyNameTh: "บริษัทเอ จำกัด" }, A), true);
    assert.equal(placementIsFor({ companyNameTh: B.name }, A), false);
  });
  test("ยังไม่มีชื่อ → ใช้ได้", () => {
    assert.equal(placementIsFor({ companyNameTh: null }, A), true);
    assert.equal(placementIsFor(null, A), false);
  });
});

describe("companyInfoFor / withCompanyInfo", () => {
  const placement = { companyId: 1, companyNameTh: A.name, position: "Dev", province: "พะเยา", latitude: 19.1, longitude: 99.9 };
  test("state มาก่อน placement", () => {
    const info = companyInfoFor({ "1": { position: "QA" } as any }, A, placement);
    assert.equal(info?.position, "QA");
  });
  test("ไม่มีใน state → ใช้ placement เมื่อเป็นบริษัทเดียวกัน", () => {
    assert.equal(companyInfoFor({}, A, placement)?.position, "Dev");
    assert.equal(companyInfoFor({}, B, placement), null);
  });
  test("แนบ info + companyNameTh ให้ทุกบริษัท", () => {
    const out = withCompanyInfo([A, B], {}, placement);
    assert.equal(out[0].info?.companyNameTh, A.name);
    assert.equal(out[0].info?.latitude, 19.1);
    assert.equal(out[1].info, null);
  });
});

describe("chosenCompanyId", () => {
  test("บริษัทที่เลือกยังอยู่ → คืน id", () => {
    assert.equal(chosenCompanyId({ "7": { companyId: 1, chosenAt: "" } }, 7, [A]), 1);
  });
  test("บริษัทที่เลือกถูกลบ/ไม่อนุมัติ → null (ปลดล็อกให้ยื่นใหม่)", () => {
    assert.equal(chosenCompanyId({ "7": { companyId: 1, chosenAt: "" } }, 7, [B]), null);
    assert.equal(chosenCompanyId({ "7": { companyId: 3, chosenAt: "" } }, 7, [C]), null);
    assert.equal(chosenCompanyId(undefined, 7, [A]), null);
  });
});

describe("ยื่นจริงได้ที่เดียว + พักไว้ + Checklist สหกิจ (SCRUM-161/173)", () => {
  const D = { id: 4, name: "บริษัท ดี จำกัด", checklistStatus: "APPROVED" };
  const COOP1 = { id: 10, name: "บริษัท สหกิจ จำกัด", checklistStatus: "APPROVED", programType: "COOP", coopPostingId: 77 };
  const COOP2 = { id: 11, name: "บริษัท สหกิจสอง จำกัด", checklistStatus: "PENDING", programType: "COOP", coopPostingId: 78 };

  test("ประเภท: ค่าอื่น/ว่าง = ฝึกงาน", () => {
    assert.equal(normalizeProgramType("coop"), "COOP");
    assert.equal(normalizeProgramType(undefined), "INTERNSHIP");
    assert.equal(normalizeProgramType("xyz"), "INTERNSHIP");
  });

  test("Checklist สหกิจไม่นับเป็นบริษัทฝึกงาน (แก้จุดแปลก 1 ใบ/2 ใบ)", () => {
    assert.deepEqual(activeInternshipCompanies([A, COOP1]).map((c) => c.id), [1]);
    assert.equal(needsCompanyChoice([A, COOP1]), false); // ฝึกงานแห่งเดียว + สหกิจ → ไม่ต้องเลือก
    assert.equal(focusInternshipCompany([A, COOP1])?.id, 1);
    assert.equal(focusInternshipCompany([COOP1]), null); // มีแต่สหกิจ → ไม่มีบริษัทฝึกงาน
  });

  test("หลายบริษัท: ยังไม่เลือก = ต้องเลือก · เลือกแล้ว = บริษัทที่เลือก และบริษัทอื่นพักไว้", () => {
    assert.equal(needsCompanyChoice([A, B, D]), true);
    assert.equal(focusInternshipCompany([A, B, D]), null);
    assert.equal(needsCompanyChoice([A, B, D], 4), false);
    assert.equal(focusInternshipCompany([A, B, D], 4)?.id, 4);
    assert.deepEqual(pausedInternshipCompanyIds([A, B, D, COOP1], 4), [1, 2]);
    assert.deepEqual(pausedInternshipCompanyIds([A, B, D], null), []); // ยังไม่เลือก = ไม่มีบริษัทพักไว้
  });

  test("บริษัทที่เลือกถูกเอาออก (บริษัทปฏิเสธ) → กลับไปเลือกจากบริษัทที่พักไว้", () => {
    assert.equal(needsCompanyChoice([A, B], 4), true); // 4 ไม่อยู่แล้ว
    assert.equal(focusInternshipCompany([A], 4)?.id, 1); // เหลือแห่งเดียว = แห่งนั้น
  });

  test("เลือกยื่นจริงได้เฉพาะ Checklist ฝึกงาน", () => {
    assert.equal(chosenCompanyId({ "7": { companyId: 10, chosenAt: "" } }, 7, [A, COOP1]), null);
  });

  test("ประกาศที่สมัครได้ = Checklist สหกิจที่อนุมัติแล้ว", () => {
    assert.deepEqual(approvedCoopPostingIds([A, COOP1, COOP2]), [77]);
    assert.deepEqual(approvedCoopPostingIds([{ ...COOP1, checklistStatus: "REJECTED" }]), []);
  });
});
