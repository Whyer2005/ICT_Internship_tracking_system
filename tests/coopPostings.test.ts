import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  COOP_IMPORT_COLUMNS,
  COOP_MIN_GPAX,
  buildCoopImportPlan,
  buildCoopImportTemplate,
  coopPostingStatus,
  coopPostingStatusLabel,
  coopDeadlineInfo,
  parseApplyUntil,
  bangkokYmd,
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
  findDuplicateCoopPosting,
  matchCoopPosition,
  coopPostingContact,
  coopLockedInfo,
} from "../src/utils/coopPostings";
import { THAI_PROVINCES, normalizeProvince } from "../src/utils/thaiProvinces";

describe("ประกาศสหกิจ: สถานะและเกณฑ์", () => {
  test("ปิดรับด้วยปุ่มของเจ้าหน้าที่ หรือเลยวันรับสมัครถึง (SCRUM-177)", () => {
    assert.equal(coopPostingStatus({ isClosed: true }), "CLOSED");
    assert.equal(coopPostingStatus({ isClosed: false }), "OPEN");
    const today = "2027-01-28";
    // สมัครได้ถึงสิ้นวันปิดรับ
    assert.equal(coopPostingStatus({ isClosed: false, applyUntil: "2027-01-28" }, today), "OPEN");
    assert.equal(coopPostingStatus({ isClosed: false, applyUntil: "2027-01-27" }, today), "CLOSED");
    assert.equal(coopPostingStatus({ isClosed: false, applyUntil: new Date("2027-01-27T00:00:00Z") }, today), "CLOSED");
    assert.equal(coopPostingStatus({ isClosed: false, applyUntil: null }, today), "OPEN");
    assert.equal(coopPostingStatusLabel({ isClosed: false, applyUntil: "2027-01-27" }, today), "ปิดรับแล้ว (หมดเขต)");
    assert.equal(coopPostingStatusLabel({ isClosed: true, applyUntil: "2027-01-27" }, today), "ปิดรับแล้ว");
    assert.equal(coopPostingStatusLabel({ isClosed: false, applyUntil: "2027-01-31" }, today), "เปิดรับสมัคร");
  });

  test("ใกล้ปิดรับ = เหลือ 0–3 วัน", () => {
    const today = "2027-01-28";
    assert.deepEqual(coopDeadlineInfo("2027-01-31", today), { applyUntil: "2027-01-31", expired: false, daysLeft: 3, closingSoon: true });
    assert.equal(coopDeadlineInfo("2027-02-01", today).closingSoon, false);
    assert.deepEqual(coopDeadlineInfo("2027-01-28", today), { applyUntil: "2027-01-28", expired: false, daysLeft: 0, closingSoon: true });
    assert.deepEqual(coopDeadlineInfo("2027-01-27", today), { applyUntil: "2027-01-27", expired: true, daysLeft: -1, closingSoon: false });
    assert.deepEqual(coopDeadlineInfo(null, today), { applyUntil: "", expired: false, daysLeft: null, closingSoon: false });
  });

  test("วันนี้ตามเวลาไทย (หลังเที่ยงคืนไทย = วันใหม่แล้ว)", () => {
    assert.equal(bangkokYmd(new Date("2027-01-27T16:59:00Z")), "2027-01-27");
    assert.equal(bangkokYmd(new Date("2027-01-27T17:00:00Z")), "2027-01-28");
  });

  test("อ่านวันรับสมัครถึงได้หลายรูปแบบ (พ.ศ./ค.ศ./เลขวันที่ Excel)", () => {
    assert.equal(parseApplyUntil("2027-01-31"), "2027-01-31");
    assert.equal(parseApplyUntil("31/01/2570"), "2027-01-31");
    assert.equal(parseApplyUntil("31/1/2027"), "2027-01-31");
    assert.equal(parseApplyUntil("31-01-70"), "2027-01-31");
    assert.equal(parseApplyUntil("1.2.2570"), "2027-02-01");
    assert.equal(parseApplyUntil(46418), "2027-01-31");
    assert.equal(parseApplyUntil(""), null);
    assert.equal(parseApplyUntil(undefined), null);
    assert.equal(parseApplyUntil("31/02/2570"), "INVALID");
    assert.equal(parseApplyUntil("ภายในเดือนมกรา"), "INVALID");
  });

  test("ฟอร์มประกาศ: วันรับสมัครถึงไม่บังคับ แต่ถ้ากรอกต้องถูกรูปแบบ", () => {
    const base = { companyName: "บริษัท ก จำกัด", positions: [{ title: "Dev" }] };
    assert.equal(validateCoopPostingInput(base).data?.applyUntil, null);
    assert.equal(validateCoopPostingInput({ ...base, applyUntil: "2027-01-31" }).data?.applyUntil, "2027-01-31");
    assert.match(String(validateCoopPostingInput({ ...base, applyUntil: "32/01/2570" }).error), /วันรับสมัครถึง/);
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

  test("คอลัมน์ที่เลิกใช้ (รอบเทอม / สาขา / GPAX / วันเริ่ม–สิ้นสุดการฝึก) ไม่ถูกนำเข้า", () => {
    for (const h of ["รอบเทอมที่ออกฝึก", "สาขาที่รับ", "GPAX ขั้นต่ำ", "วันเริ่มฝึก", "วันสิ้นสุดการฝึก"]) {
      assert.equal(detectCoopField(h), null, h);
    }
  });

  test("คอลัมน์วันปิดรับของบริษัทกลับมานำเข้าได้ (SCRUM-177)", () => {
    for (const h of ["วันปิดรับสมัคร", "รับสมัครถึง", "หมดเขตรับสมัคร", "Deadline"]) {
      assert.equal(detectCoopField(h), "applyUntil", h);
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
    assert.equal(first.data.applyUntil, "2027-01-31"); // ไฟล์ตัวอย่างใส่ 31/01/2570 ไว้แถวแรก
    assert.equal(plan.groups[1].data.applyUntil, null);
  });

  test("วันรับสมัครถึงใน Excel: ใช้ค่าแรกที่ไม่ว่างของบริษัท · รูปแบบผิด = ข้ามแถว", () => {
    const rows = [
      { rowNumber: 2, cells: { companyName: "บริษัท ก จำกัด", positionTitle: "Dev" } },
      { rowNumber: 3, cells: { companyName: "บริษัท ก จำกัด", positionTitle: "QA", applyUntil: "15/02/2570" } },
      { rowNumber: 4, cells: { companyName: "บริษัท ข จำกัด", positionTitle: "Dev", applyUntil: "ไม่ทราบ" } },
    ];
    const plan = buildCoopImportPlan(rows, []);
    assert.equal(plan.groups.length, 1);
    assert.equal(plan.groups[0].data.applyUntil, "2027-02-15");
    assert.deepEqual(plan.errors.map((e) => e.rowNumber), [4]);
  });

  test("CSV: วันที่แบบ วว/ดด/ปปปป ไม่ถูกอ่านสลับเป็นเดือน/วัน และเบอร์โทรไม่เสียเลข 0", () => {
    const csv = "ชื่อบริษัท,ตำแหน่ง,รับสมัครถึง,เบอร์โทร HR\nบริษัท ก จำกัด,Dev,01/02/2570,0812345678\n";
    const rows = parseCoopPostingSheet(Buffer.from(csv, "utf8"));
    const plan = buildCoopImportPlan(rows, []);
    assert.equal(plan.groups[0].data.applyUntil, "2027-02-01");
    assert.equal(plan.groups[0].data.hrPhone, "0812345678");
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

describe("บริษัทชื่อเดียวกันคนละจังหวัด = คนละประกาศ", () => {
  const branches = [
    { id: 1, companyName: "บริษัท ก จำกัด", province: "พะเยา", positions: [{ id: 10, title: "Dev" }] },
    { id: 2, companyName: "บริษัท ก จำกัด", province: "เชียงใหม่", positions: [{ id: 20, title: "Dev" }] },
  ];
  const row = (rowNumber: number, positionTitle: string, province = "") => ({ rowNumber, cells: { companyName: "บริษัท  ก จำกัด", positionTitle, province } });

  test("ประกาศซ้ำ: ชื่อ + จังหวัดตรงกัน หรือฝั่งใดไม่ระบุจังหวัด", () => {
    assert.equal(findDuplicateCoopPosting(branches, "บริษัทก จำกัด", "เชียงใหม่")?.id, 2);
    assert.equal(findDuplicateCoopPosting(branches, "บริษัท ก จำกัด", "ลำปาง"), null);
    assert.equal(findDuplicateCoopPosting(branches, "บริษัท ก จำกัด", null)?.id, 1);
    assert.equal(findDuplicateCoopPosting(branches, "บริษัท ก จำกัด", "พะเยา", 1), null); // แก้ประกาศตัวเอง
    assert.equal(findDuplicateCoopPosting(branches, "บริษัท ข จำกัด", "พะเยา"), null);
  });

  test("Excel: จังหวัดใหม่ = ประกาศใหม่ · จังหวัดเดิม = อัปเดตประกาศนั้น · แถวว่างต่อจากแถวก่อนหน้า", () => {
    const plan = buildCoopImportPlan([row(2, "Dev", "เชียงใหม่"), row(3, "Tester"), row(4, "Dev", "ลำปาง")], branches);
    assert.deepEqual(plan.errors, []);
    assert.deepEqual(plan.groups.map((g) => [g.action, g.existingId, g.data.province, g.positions.map((p) => p.existingPositionId)]), [
      ["UPDATE", 2, "เชียงใหม่", [20, undefined]],
      ["CREATE", undefined, "ลำปาง", [undefined]],
    ]);
  });

  test("Excel: ไม่ระบุจังหวัดและมีหลายประกาศ = แจ้งข้อผิดพลาด ไม่เดา", () => {
    const plan = buildCoopImportPlan([row(2, "Dev")], branches);
    assert.equal(plan.groups.length, 0);
    assert.match(plan.errors[0].message, /ระบุจังหวัด/);
    assert.equal(buildCoopImportPlan([row(2, "Dev")], branches.slice(0, 1)).groups[0].existingId, 1);
  });

  test("ผู้ติดต่อของประกาศ: หลายเบอร์ = เบอร์หลัก + สำรอง · ว่างได้", () => {
    assert.deepEqual(coopPostingContact({ hrContactName: " คุณ ก ", hrPhone: "02-123-4567, 081-234-5678", hrEmail: "hr@a.co" }), {
      contactName: "คุณ ก", phone1: "02-123-4567", phone2: "081-234-5678", email: "hr@a.co",
    });
    assert.deepEqual(coopPostingContact({ hrPhone: "02-123-4567 ต่อ 12" }), { contactName: "", phone1: "02-123-4567 ต่อ 12", phone2: "", email: "" });
  });

  test("ข้อมูลที่ล็อกตามประกาศ: เฉพาะช่องที่ประกาศมีข้อมูล ( - = ว่าง )", () => {
    assert.deepEqual(coopLockedInfo({ address: "1 ถนน ก", province: "พะเยา", hrContactName: "-", hrPhone: "02-1", hrEmail: null }), {
      companyAddress: "1 ถนน ก", province: "พะเยา", companyPhone1: "02-1",
    });
    assert.deepEqual(coopLockedInfo({ address: " ", province: null }), {});
  });

  test("ตำแหน่งต้องอยู่ในประกาศ (คืนชื่อตามประกาศ)", () => {
    const positions = [{ title: "Game Developer (Unity)" }, { title: "3D Artist" }];
    assert.equal(matchCoopPosition(positions, " game developer  (unity) "), "Game Developer (Unity)");
    assert.equal(matchCoopPosition(positions, "Backend Developer"), null);
    assert.equal(matchCoopPosition(positions, ""), null);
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
