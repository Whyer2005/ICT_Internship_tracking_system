import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildPositionGroupTerms,
  companyProvinceKey,
  isCompanyContactIncomplete,
  matchJobPositionGroups,
  normalizePositionText,
  positionTextHasTerm,
  withCompanyFilterFields,
} from "../src/utils/companyMasterFilters";
import { JOB_POSITION_GROUPS } from "../src/utils/jobPositions";

const [DEV, DATA, NET, CGM, GIS, DB] = JOB_POSITION_GROUPS.map((g) => g.label);

test("ทุกสายงานใน jobPositions.ts มีคำจับคู่ และไม่มีคำทั่วไปอย่าง developer / engineer", () => {
  const groups = buildPositionGroupTerms();
  assert.equal(groups.length, JOB_POSITION_GROUPS.length);
  for (const g of groups) {
    assert.ok(g.terms.length > 0, g.label);
    for (const generic of ["developer", "engineer", "analyst", "business", "ข้อมูล"]) {
      assert.ok(!g.terms.includes(generic), `${g.label} มีคำทั่วไป ${generic}`);
    }
  }
});

test("positionTextHasTerm: ขึ้นต้นคำ / คำสั้นต้องจบคำ / ภาษาไทยเทียบในข้อความ", () => {
  const t = (s: string) => normalizePositionText(s);
  assert.equal(positionTextHasTerm(t("QA Tester"), "test"), true);
  assert.equal(positionTextHasTerm(t("Cybersecurity"), "security"), false);
  assert.equal(positionTextHasTerm(t("Airline Staff"), "ai"), false);
  assert.equal(positionTextHasTerm(t("AI Engineer"), "ai"), true);
  assert.equal(positionTextHasTerm(t("UX/UI"), "ui"), true);
  assert.equal(positionTextHasTerm(t("Community Manager"), "unity"), false);
  assert.equal(positionTextHasTerm(t("Full-Stack Developer"), "full stack"), true);
  assert.equal(positionTextHasTerm("นักพัฒนาเว็บไซต์", "เว็บ"), true);
});

test("matchJobPositionGroups จัดสายงานบริษัทตัวอย่างในหน้าฐานข้อมูลบริษัท", () => {
  assert.deepEqual(matchJobPositionGroups("Software Developer"), [DEV]);
  assert.deepEqual(matchJobPositionGroups("Full-stack Developer, Frontend Developer, QA Tester"), [DEV]);
  assert.deepEqual(matchJobPositionGroups("Software Engineer, Ruby on Rails / React Developer, Mobile Dev"), [DEV]);
  assert.deepEqual(matchJobPositionGroups("Software Engineer, Data Scientist, Cybersecurity, UX/UI"), [DEV, DATA, NET, CGM]);
  assert.deepEqual(matchJobPositionGroups("Frontend / Backend Developer, Business Analyst, Digital Marketing"), [DEV, DB]);
  assert.ok(matchJobPositionGroups("GIS Analyst, Remote Sensing, Spatial Data Engineer").includes(GIS));
  assert.deepEqual(matchJobPositionGroups("Game Developer, 3D Animator"), [CGM]);
  assert.deepEqual(matchJobPositionGroups("Network Admin, IT Support"), [NET]);
});

test("matchJobPositionGroups: ตำแหน่งทั่วไป / ว่าง ไม่เข้าสายงานใด", () => {
  assert.deepEqual(matchJobPositionGroups("นักศึกษาฝึกงาน / สหกิจศึกษา"), []);
  assert.deepEqual(matchJobPositionGroups("Developer"), []);
  assert.deepEqual(matchJobPositionGroups(""), []);
  assert.deepEqual(matchJobPositionGroups(undefined), []);
});

test("companyProvinceKey รวมชื่อกรุงเทพที่เขียนต่างกัน และเก็บค่าที่ไม่รู้จักไว้ตามเดิม", () => {
  assert.equal(companyProvinceKey("กรุงเทพ"), "กรุงเทพมหานคร");
  assert.equal(companyProvinceKey("กทม"), "กรุงเทพมหานคร");
  assert.equal(companyProvinceKey("กรุงเทพมหานคร"), "กรุงเทพมหานคร");
  assert.equal(companyProvinceKey("จ.เชียงใหม่"), "เชียงใหม่");
  assert.equal(companyProvinceKey(" Tokyo "), "Tokyo");
  assert.equal(companyProvinceKey("-"), "");
  assert.equal(companyProvinceKey(""), "");
});

test("isCompanyContactIncomplete: ขาดชื่อ เบอร์ หรืออีเมล (ว่างหรือ -) อย่างใดอย่างหนึ่ง", () => {
  assert.equal(isCompanyContactIncomplete({ hrContactName: "-", hrPhone: "-", hrEmail: "-" }), true);
  assert.equal(isCompanyContactIncomplete({ hrContactName: "คุณเอ", hrPhone: "053-000-000", hrEmail: "" }), true);
  assert.equal(isCompanyContactIncomplete({ hrContactName: "คุณเอ", hrPhone: "053-000-000", hrEmail: "a@b.co" }), false);
});

test("withCompanyFilterFields เติมค่าโดยไม่แก้ object เดิม", () => {
  const c = { id: "X", province: "กรุงเทพ", recommendedPositions: "Data Analyst", hrContactName: "", hrPhone: "", hrEmail: "" };
  const out = withCompanyFilterFields(c);
  assert.deepEqual(out.positionGroups, [DATA]);
  assert.equal(out.provinceKey, "กรุงเทพมหานคร");
  assert.equal(out.contactIncomplete, true);
  assert.equal(out.id, "X");
  assert.ok(!("positionGroups" in c));
});
