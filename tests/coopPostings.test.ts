import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  COOP_IMPORT_COLUMNS,
  COOP_MIN_GPAX,
  buildCoopImportPlan,
  buildCoopImportTemplate,
  coopPostingStatus,
  detectCoopField,
  parseCoopPostingSheet,
  parseSeats,
  validateCoopPostingInput,
  isStudentProgramPath,
  studentProgramPath,
  coopProgress,
  isCoopProgressKey,
  canChangeCoopStatus,
  isActiveCoopApplication,
  isCoopRoundFinished,
  coopRoundHistoryFields,
} from "../src/utils/coopPostings";
import { THAI_PROVINCES, normalizeProvince } from "../src/utils/thaiProvinces";

describe("ประกาศสหกิจ: สถานะและเกณฑ์", () => {
  test("ปิดรับได้ด้วยปุ่มของเจ้าหน้าที่เท่านั้น (รอบ/วันปิดยื่นตามรอบออกฝึก)", () => {
    assert.equal(coopPostingStatus({ isClosed: true }), "CLOSED");
    assert.equal(coopPostingStatus({ isClosed: false }), "OPEN");
  });

  test("GPAX ขั้นต่ำของสหกิจคงที่ 2.00", () => {
    assert.equal(COOP_MIN_GPAX, 2);
  });
});

describe("จังหวัด", () => {
  test("มีครบ 77 จังหวัด ไม่ซ้ำ", () => {
    assert.equal(THAI_PROVINCES.length, 77);
    assert.equal(new Set(THAI_PROVINCES).size, 77);
  });

  test("normalizeProvince ตัดคำนำหน้า รองรับชื่อย่อ และแยกค่าที่ไม่รู้จัก", () => {
    assert.equal(normalizeProvince("เชียงใหม่"), "เชียงใหม่");
    assert.equal(normalizeProvince("จ.เชียงใหม่"), "เชียงใหม่");
    assert.equal(normalizeProvince("จังหวัด พะเยา"), "พะเยา");
    assert.equal(normalizeProvince("กทม"), "กรุงเทพมหานคร");
    assert.equal(normalizeProvince("Bangkok"), "กรุงเทพมหานคร");
    assert.equal(normalizeProvince("ต่างประเทศ"), "ต่างประเทศ");
    assert.equal(normalizeProvince(""), "");
    assert.equal(normalizeProvince("เชียงใหม"), null);
  });
});

describe("แปลงค่าจากฟอร์ม/Excel", () => {
  test("parseSeats", () => {
    assert.equal(parseSeats("3 คน"), 3);
    assert.equal(parseSeats(""), null);
    assert.equal(parseSeats("0"), "INVALID");
  });

  test("หัวคอลัมน์ทุกช่องของไฟล์ตัวอย่างจับคู่ฟิลด์ได้ถูกต้อง", () => {
    for (const col of COOP_IMPORT_COLUMNS) assert.equal(detectCoopField(col.header), col.field, col.header);
  });

  test("คอลัมน์ที่เลิกใช้ (รอบเทอม / วันปิดรับ / สาขา / GPAX / วันเริ่ม–สิ้นสุด) ไม่ถูกนำเข้า", () => {
    for (const h of ["รอบเทอมที่ออกฝึก", "วันปิดรับสมัคร", "สาขาที่รับ", "GPAX ขั้นต่ำ", "วันเริ่มฝึก", "วันสิ้นสุดการฝึก"]) {
      assert.equal(detectCoopField(h), null, h);
    }
  });
});

describe("validateCoopPostingInput", () => {
  const base = {
    companyName: " บริษัท ก จำกัด ",
    province: "จ.เชียงใหม่",
    website: "example.com",
    positions: [{ title: "Full-Stack Developer", seats: "3", description: "เขียนโปรแกรม" }, { title: "", seats: "", description: "" }],
  };

  test("ข้อมูลถูกต้อง: ตัดช่องว่าง จังหวัดมาตรฐาน ข้ามแถวตำแหน่งว่าง เติม https:// ให้เว็บไซต์", () => {
    const { data, error } = validateCoopPostingInput(base);
    assert.equal(error, undefined);
    assert.equal(data!.companyName, "บริษัท ก จำกัด");
    assert.equal(data!.province, "เชียงใหม่");
    assert.equal(data!.website, "https://example.com");
    assert.deepEqual(data!.positions, [{ title: "Full-Stack Developer", seats: 3, description: "เขียนโปรแกรม" }]);
  });

  test("แจ้งข้อผิดพลาดที่พบบ่อย", () => {
    assert.match(validateCoopPostingInput({ ...base, companyName: "" }).error!, /ชื่อบริษัท/);
    assert.match(validateCoopPostingInput({ ...base, province: "เชียงใหม" }).error!, /ไม่รู้จักจังหวัด/);
    assert.match(validateCoopPostingInput({ ...base, positions: [] }).error!, /อย่างน้อย 1/);
    assert.match(validateCoopPostingInput({ ...base, positions: [{ title: "Dev" }, { title: " dev " }] }).error!, /ซ้ำ/);
    assert.match(validateCoopPostingInput({ ...base, positions: [{ title: "Dev", seats: "0" }] }).error!, /จำนวนที่รับ/);
  });
});

describe("นำเข้า Excel", () => {
  test("ไฟล์ตัวอย่างอ่านกลับได้ครบ: 2 ประกาศ 3 ตำแหน่ง ไม่มีข้อผิดพลาด", () => {
    const rows = parseCoopPostingSheet(buildCoopImportTemplate());
    assert.equal(rows.length, 3);
    const plan = buildCoopImportPlan(rows, []);
    assert.deepEqual(plan.errors, []);
    assert.equal(plan.groups.length, 2);
    const first = plan.groups[0];
    assert.equal(first.action, "CREATE");
    assert.deepEqual(first.positions.map((p) => p.title), ["Full-Stack Developer", "QA / Software Tester"]);
    assert.equal(first.data.province, "กรุงเทพมหานคร");
    assert.equal(first.data.hrPhone, "02-123-4567");
  });

  test("บริษัทเดิม = UPDATE, ตำแหน่งชื่อเดิม = UPDATE, แถวผิดถูกข้าม", () => {
    const rows = [
      { rowNumber: 2, cells: { companyName: "บริษัท  ก จำกัด", positionTitle: "developer", seats: 2 } },
      { rowNumber: 3, cells: { companyName: "บริษัท ก จำกัด", positionTitle: "Designer", province: "กทม" } },
      { rowNumber: 4, cells: { companyName: "บริษัท ค", positionTitle: "" } },
      { rowNumber: 5, cells: { companyName: "บริษัท ก จำกัด", positionTitle: "Designer" } },
      { rowNumber: 6, cells: { companyName: "บริษัท จ", positionTitle: "Dev", province: "ดาวอังคาร" } },
      { rowNumber: 7, cells: { companyName: "บริษัท ฉ", positionTitle: "Dev", seats: "หลายคน" } },
    ];
    const existing = [{ id: 7, companyName: "บริษัท ก จำกัด", positions: [{ id: 70, title: "Developer" }] }];
    const plan = buildCoopImportPlan(rows, existing);
    assert.equal(plan.groups.length, 1);
    assert.equal(plan.groups[0].action, "UPDATE");
    assert.equal(plan.groups[0].existingId, 7);
    assert.equal(plan.groups[0].data.province, "กรุงเทพมหานคร");
    assert.deepEqual(plan.groups[0].positions.map((p) => [p.title, p.action, p.existingPositionId]), [
      ["developer", "UPDATE", 70],
      ["Designer", "CREATE", undefined],
    ]);
    assert.deepEqual(plan.errors.map((e) => e.rowNumber), [4, 5, 6, 7]);
  });
});

describe("เส้นทางนิสิต (ป้าย/ตัวกรอง ฝึกงาน · สหกิจ)", () => {
  test("สหกิจ = มีใบสมัครที่ยังไม่จบ (ไม่ผ่าน/ยกเลิก ไม่นับ)", () => {
    assert.equal(studentProgramPath({ coopApplications: [{ status: "SUBMITTED" }] }), "COOP");
    assert.equal(studentProgramPath({ coopApplications: [{ status: "ACCEPTED" }] }), "COOP");
    assert.equal(studentProgramPath({ coopApplications: [{ status: "REJECTED" }, { status: "CANCELLED" }] }), "NONE");
  });
  test("ฝึกงาน = ยื่น Checklist แล้ว รอตรวจ/ผ่าน · ไม่ผ่านอย่างเดียว = ยังไม่เลือก", () => {
    assert.equal(studentProgramPath({ companies: [{ checklistStatus: "PENDING" }] }), "INTERNSHIP");
    assert.equal(studentProgramPath({ companies: [{ checklistStatus: "REJECTED" }, { checklistStatus: "APPROVED" }] }), "INTERNSHIP");
    assert.equal(studentProgramPath({ companies: [{ checklistStatus: "REJECTED" }] }), "NONE");
    assert.equal(studentProgramPath({}), "NONE");
  });
  test("มีทั้งคู่ (ข้อมูลผิดปกติ) ยึดสหกิจ เหมือน Export Co-op 01 · ค่าตัวกรองที่รับ", () => {
    assert.equal(studentProgramPath({ coopApplications: [{ status: "SENT_TO_COMPANY" }], companies: [{ checklistStatus: "APPROVED" }] }), "COOP");
    assert.equal(isStudentProgramPath("COOP"), true);
    assert.equal(isStudentProgramPath("NONE"), true);
    assert.equal(isStudentProgramPath("coop"), false);
    assert.equal(isStudentProgramPath(undefined), false);
  });
});

describe("สถานะสหกิจแบบสั้น (คอลัมน์สถานะ / ตัวกรอง)", () => {
  test("ตามขั้นของใบสมัครที่ยังไม่จบ", () => {
    assert.deepEqual(coopProgress([{ status: "SUBMITTED" }]), { key: "coop_reviewing", label: "รอพิจารณาใบสมัคร", tone: "wait" });
    assert.equal(coopProgress([{ status: "SENT_TO_COMPANY" }])?.label, "รอผลบริษัท");
    assert.equal(coopProgress([{ status: "ACCEPTED", docStep: "NONE" }])?.label, "ผ่านแล้ว · รอหนังสือ");
    assert.equal(coopProgress([{ status: "ACCEPTED", docStep: "REQUEST_LETTER" }])?.label, "ผ่านแล้ว · รอแบบตอบรับ");
    assert.equal(coopProgress([{ status: "ACCEPTED", docStep: "ACCEPTANCE_FORM" }])?.key, "coop_accepted_docs");
    assert.deepEqual(coopProgress([{ status: "ACCEPTED", docStep: "DISPATCH_LETTER" }]), { key: "coop_ready", label: "ผ่านการคัดเลือกแล้ว", tone: "done" });
  });
  test("ไม่มีใบที่ยังไม่จบ = null · ใบเก่าที่ไม่ผ่านไม่นับ · ค่าตัวกรองที่รับ", () => {
    assert.equal(coopProgress([{ status: "REJECTED" }, { status: "CANCELLED" }]), null);
    assert.equal(coopProgress([]), null);
    assert.equal(coopProgress(undefined), null);
    assert.equal(coopProgress([{ status: "REJECTED" }, { status: "ACCEPTED", docStep: null }])?.label, "ผ่านแล้ว · รอหนังสือ");
    assert.equal(isCoopProgressKey("coop_ready"), true);
    assert.equal(isCoopProgressKey("checklist_pending"), false);
  });
});

describe("สถานะ \"จบรอบแล้ว\" (COMPLETED) ตอนเริ่มฝึกรอบที่ 2", () => {
  test("จบรอบแล้ว = เข้าประวัติ: ไม่นับเป็นใบที่ยังไม่จบ / ไม่เป็นเส้นทางสหกิจ / ไม่มีสถานะในคอลัมน์", () => {
    assert.equal(isActiveCoopApplication("COMPLETED"), false);
    assert.equal(studentProgramPath({ coopApplications: [{ status: "COMPLETED" }] }), "NONE");
    assert.equal(coopProgress([{ status: "COMPLETED", docStep: "DISPATCH_LETTER" }]), null);
  });
  test("เจ้าหน้าที่ตั้ง/เปลี่ยนสถานะ จบรอบแล้ว เองไม่ได้", () => {
    assert.equal(canChangeCoopStatus("ACCEPTED", "COMPLETED"), false);
    assert.equal(canChangeCoopStatus("SUBMITTED", "COMPLETED"), false);
    assert.equal(canChangeCoopStatus("COMPLETED", "ACCEPTED"), false);
    assert.equal(canChangeCoopStatus("COMPLETED", "CANCELLED"), false);
  });
  test("เริ่มรอบที่ 2 ได้เมื่อผ่านการคัดเลือก + ออกหนังสือส่งตัวแล้ว", () => {
    assert.equal(isCoopRoundFinished({ status: "ACCEPTED", docStep: "DISPATCH_LETTER" }), true);
    assert.equal(isCoopRoundFinished({ status: "ACCEPTED", docStep: "ACCEPTANCE_FORM" }), false);
    assert.equal(isCoopRoundFinished({ status: "SENT_TO_COMPANY", docStep: "NONE" }), false);
    assert.equal(isCoopRoundFinished(null), false);
  });
  test("ประวัติรอบที่ 1 จากใบสมัครสหกิจ (ไม่ใส่ข้อมูลติดต่อ HR)", () => {
    const at = new Date("2026-11-27T03:00:00Z");
    const h = coopRoundHistoryFields({
      id: 6, status: "ACCEPTED", docStep: "DISPATCH_LETTER", companyName: "บริษัท ทดสอบ จำกัด", positionTitle: "Full-Stack Developer",
      requestLetterAt: at, acceptanceFormAt: at, acceptanceFormUrl: "https://example.com/a.pdf", acceptanceFormName: "a.pdf", dispatchLetterAt: at,
      posting: { address: "123 ถ.ทดสอบ", province: "เชียงใหม่" },
    });
    assert.equal(h.programType, "COOP");
    assert.equal(h.companyName, "บริษัท ทดสอบ จำกัด");
    assert.equal(h.province, "เชียงใหม่");
    assert.equal(h.phone, "-");
    assert.equal(h.requestLetterIssued, true);
    assert.equal(h.dispatchLetterIssued, true);
    assert.equal(h.companyResponseFileUrl, "https://example.com/a.pdf");
    assert.equal(h.coopStatusLabel, "ผ่านการคัดเลือก · ออกหนังสือส่งตัวแล้ว");
    assert.deepEqual([h.coopApplicationId, h.coopStatusBefore], [6, "ACCEPTED"]);
  });
});
