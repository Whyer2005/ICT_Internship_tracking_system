import assert from "node:assert/strict";
import { test } from "node:test";
import prisma from "../src/db";
import { globalDashboard } from "../src/api/globalDashboard";
import { THAI_PROVINCES } from "../src/utils/thaiProvinces";
import { HEX_CELLS, PROVINCE_CENTER, provinceAnchor } from "../src/app/global-dashboard/thaiHexMap";

test("แผนที่มีครบทุกจังหวัดอย่างน้อย 1 ช่อง", () => {
  assert.deepEqual(Object.keys(PROVINCE_CENTER).sort(), [...THAI_PROVINCES].sort());
  for (const p of THAI_PROVINCES) assert.ok(provinceAnchor(p), p);
  assert.equal(provinceAnchor("ต่างประเทศ"), null);
  assert.ok(HEX_CELLS.length > 300);
});

test("Global Dashboard: เส้นทางเป็นของเจ้าของบัญชี และไม่ส่งชื่อ/รหัสนิสิต", async (t) => {
  function stub(model: any, key: string, fn: Function) {
    const original = model[key];
    model[key] = fn;
    t.after(() => { model[key] = original; });
  }
  let companies: any[] = [];
  const student = { id: -1, userId: 1, studentCode: "67999901", nameTh: "ทดสอบ ลับ", year: 3, major: "SE",
    internshipWindowId: 1, internshipType: null, placement: null, coopApplications: [], cv: null,
    trainingRecords: [
      { skillType: "SOFT", hours: 20, status: "APPROVED" }, // เกินเกณฑ์ นับแค่ 12
      { skillType: "HARD", hours: 5, status: "APPROVED" },
      { skillType: "HARD", hours: 7, status: "PENDING" },
    ] };
  const window = { id: 1, majorCode: "SE", term: "2/2569", cohort: { code: "67" }, isUnlocked: true,
    openDate: new Date("2020-01-01"), closeDate: new Date("2020-02-01") };
  stub(prisma.user, "findUnique", async () => ({ role: "STUDENT" }));
  stub(prisma.internshipWindow, "findMany", async () => [window]);
  stub(prisma.internshipWindow, "findUnique", async () => window);
  stub(prisma.letterRound, "findMany", async () => []);
  stub(prisma.student, "findMany", async () => [student]);
  stub(prisma.student, "findUnique", async () => ({ ...student, companies }));
  for (const [model, key] of [[prisma.curriculumCheck, "findFirst"], [prisma.curriculumCheck, "findMany"], [prisma.curriculumCheck, "findUnique"]] as const)
    stub(model, key, async () => (key === "findMany" ? [] : null));
  async function run() {
    let result: any;
    const save = (v: unknown) => { result = v; };
    await globalDashboard({ session: { user: { id: 1 } } } as any, { set() {}, sendStatus: save, json: save } as any);
    return result;
  }
  let data = await run();
  assert.deepEqual(data.journey.hours, { done: 17, need: 30 });
  assert.match(data.journey.steps[2].count, /17\/30 ชม\. · รอตรวจ 1 รายการ/);
  assert.equal(data.journey.steps.length, 12);
  assert.doesNotMatch(JSON.stringify(data), /67999901|ทดสอบ ลับ/);

  companies = [{ checklistStatus: "REJECTED", submission: null }];
  data = await run();
  assert.equal(data.journey.steps[4].fix, true);
  assert.equal(data.journey.steps[4].complete, false);

  companies.push({ checklistStatus: "PENDING", submission: null });
  data = await run();
  assert.equal(data.journey.steps[4].fix, false);
  assert.equal(data.journey.steps[5].count, "ผ่าน 0 · รอตรวจ 1 · ไม่ผ่าน 1");
});
