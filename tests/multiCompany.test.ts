import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  activeChecklistCompanies,
  chosenCompanyId,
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
