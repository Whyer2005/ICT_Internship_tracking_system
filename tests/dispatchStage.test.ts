import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  coopDispatchStage,
  internshipDispatchStage,
  isDispatchStageKey,
  pickActiveCoopApplication,
  resolveInternStartDate,
  studentDispatchStage,
  type WindowStartLike,
} from "../src/utils/dispatchStage";

const TODAY = "2026-12-03";
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("internshipDispatchStage (ฝึกงาน)", () => {
  test("ยังไม่ออกหนังสือขอความอนุเคราะห์ = null", () => {
    assert.equal(internshipDispatchStage(null, false, "", TODAY), null);
    assert.equal(internshipDispatchStage({ requestLetterIssued: false, companyResponseStatus: "NOT_SENT" }, false, "", TODAY), null);
  });

  test("ออกหนังสือขอความอนุเคราะห์แล้ว = ขั้น 1", () => {
    const s = internshipDispatchStage({ requestLetterIssued: true, companyResponseStatus: "WAITING_RESPONSE" }, false, "", TODAY);
    assert.equal(s?.key, "request_letter_issued");
    assert.equal(s?.label, "ออกหนังสือขอความอนุเคราะห์แล้ว");
    assert.equal(s?.step, 1);
    assert.equal(s?.total, 4);
  });

  test("นิสิตอัปโหลดแบบตอบรับแล้ว (รออาจารย์ / อาจารย์ผ่าน / เจ้าหน้าที่ยืนยัน) = ขั้น 2", () => {
    for (const companyResponseStatus of ["WAITING_ADVISOR_APPROVAL", "ADVISOR_APPROVED", "ACCEPTED"]) {
      const s = internshipDispatchStage({ requestLetterIssued: true, companyResponseStatus }, false, "", TODAY);
      assert.equal(s?.key, "acceptance_uploaded", companyResponseStatus);
    }
    const byFile = internshipDispatchStage(
      { requestLetterIssued: true, companyResponseStatus: "WAITING_RESPONSE", companyResponseFileUrl: "https://x/y.pdf" },
      false,
      "",
      TODAY
    );
    assert.equal(byFile?.key, "acceptance_uploaded");
  });

  test("บริษัทปฏิเสธ = null (กลับไปยื่น Checklist ใหม่)", () => {
    assert.equal(internshipDispatchStage({ requestLetterIssued: true, companyResponseStatus: "REJECTED" }, false, "", TODAY), null);
  });

  test("ออกหนังสือส่งตัวแล้ว ยังไม่ถึงวันเริ่มฝึก = ขั้น 3", () => {
    const s = internshipDispatchStage({ requestLetterIssued: true, dispatchLetterIssued: true }, false, "2026-12-10", TODAY);
    assert.equal(s?.key, "dispatch_letter_issued");
    assert.equal(s?.step, 3);
  });

  test("ถึงวันเริ่มฝึก (วันเดียวกัน / เลยแล้ว) = ส่งตัวแล้ว", () => {
    const wf = { requestLetterIssued: true, dispatchLetterIssued: true };
    assert.equal(internshipDispatchStage(wf, false, TODAY, TODAY)?.key, "dispatched");
    const s = internshipDispatchStage(wf, false, "2026-11-01", TODAY);
    assert.equal(s?.key, "dispatched");
    assert.equal(s?.label, "ส่งตัวแล้ว");
    assert.equal(s?.step, 4);
  });

  test("ไม่ทราบวันเริ่มฝึก = คงขั้น ออกหนังสือส่งตัวแล้ว", () => {
    assert.equal(internshipDispatchStage({ dispatchLetterIssued: true }, false, "", TODAY)?.key, "dispatch_letter_issued");
  });

  test("ไม่มี docWorkflow แต่สถานที่ฝึกอนุมัติแล้ว = ถือว่าออกหนังสือส่งตัวแล้ว", () => {
    assert.equal(internshipDispatchStage(undefined, true, "2026-12-10", TODAY)?.key, "dispatch_letter_issued");
    assert.equal(internshipDispatchStage(undefined, true, "2026-12-01", TODAY)?.key, "dispatched");
  });
});

describe("coopDispatchStage (สหกิจ)", () => {
  test("ยังไม่เริ่มขั้นเอกสาร / ไม่มีใบสมัครที่ยังไม่จบ = null", () => {
    assert.equal(coopDispatchStage([{ status: "SENT_TO_COMPANY", docStep: "NONE" }], "", TODAY), null);
    assert.equal(coopDispatchStage([{ status: "ACCEPTED", docStep: "NONE" }], "", TODAY), null);
    assert.equal(coopDispatchStage([{ status: "COMPLETED", docStep: "DISPATCH_LETTER" }], "2026-01-01", TODAY), null);
    assert.equal(coopDispatchStage([], "", TODAY), null);
  });

  test("docStep → ขั้นเดียวกับฝึกงาน", () => {
    assert.equal(coopDispatchStage([{ status: "ACCEPTED", docStep: "REQUEST_LETTER" }], "", TODAY)?.key, "request_letter_issued");
    assert.equal(coopDispatchStage([{ status: "ACCEPTED", docStep: "ACCEPTANCE_FORM" }], "", TODAY)?.key, "acceptance_uploaded");
    assert.equal(coopDispatchStage([{ status: "ACCEPTED", docStep: "DISPATCH_LETTER" }], "2026-12-10", TODAY)?.key, "dispatch_letter_issued");
    assert.equal(coopDispatchStage([{ status: "ACCEPTED", docStep: "DISPATCH_LETTER" }], "2026-12-03", TODAY)?.key, "dispatched");
  });
});

describe("resolveInternStartDate", () => {
  const windows: WindowStartLike[] = [
    { id: 1, majorCode: "SE", term: "2/2569", internStartDate: d("2026-11-15"), cohort: { code: "67" } },
    { id: 2, majorCode: "SE", term: "1/2570", internStartDate: d("2027-06-01"), cohort: { code: "67" } },
    { id: 3, majorCode: "CS", term: "1/2570", internStartDate: d("2027-06-15"), cohort: { code: "66" } },
  ];
  const se67 = { studentCode: "67012345", major: "SE" };

  test("ใช้รอบที่ผูกไว้ก่อน ตามลำดับ", () => {
    assert.equal(resolveInternStartDate(se67, [null, 2], windows), "2027-06-01");
    assert.equal(resolveInternStartDate(se67, [3, 2], windows), "2027-06-15");
  });

  test("ไม่ได้ผูกรอบ: หาจากสาขา + รุ่น + เทอมปัจจุบัน", () => {
    assert.equal(resolveInternStartDate(se67, [null], windows, "2/2569"), "2026-11-15");
    assert.equal(resolveInternStartDate(se67, [], windows, "รอบที่ 1 (1/2570)"), "2027-06-01");
  });

  test("มีหลายรอบแต่ไม่รู้เทอม / ไม่มีรอบ = ว่าง", () => {
    assert.equal(resolveInternStartDate(se67, [], windows), "");
    assert.equal(resolveInternStartDate({ studentCode: "68000000", major: "SE" }, [], windows), "");
  });

  test("มีรอบเดียวของสาขา+รุ่น ใช้รอบนั้น", () => {
    assert.equal(resolveInternStartDate({ studentCode: "66000001", major: "CS" }, [], windows), "2027-06-15");
  });
});

describe("studentDispatchStage", () => {
  const windows: WindowStartLike[] = [
    { id: 1, majorCode: "SE", term: "2/2569", internStartDate: d("2026-11-15"), cohort: { code: "67" } },
    { id: 2, majorCode: "SE", term: "1/2570", internStartDate: d("2027-06-01"), cohort: { code: "67" } },
  ];
  const student = { studentCode: "67012345", major: "SE", internshipWindowId: 2 };

  test("ฝึกงาน: ใช้วันเริ่มฝึกของรอบที่ผูกไว้", () => {
    const s = studentDispatchStage({ student, docWorkflow: { dispatchLetterIssued: true }, placementApproved: true }, windows, TODAY);
    assert.equal(s?.key, "dispatch_letter_issued");
    assert.equal(s?.internStartDate, "2027-06-01");
  });

  test("สหกิจ: ใช้รอบของใบสมัครก่อนรอบของนิสิต และไม่สนใจ docWorkflow ฝึกงาน", () => {
    const s = studentDispatchStage(
      {
        student,
        coopApplications: [{ status: "ACCEPTED", docStep: "DISPATCH_LETTER", windowId: 1 }],
        docWorkflow: { requestLetterIssued: true },
        placementApproved: false,
      },
      windows,
      TODAY
    );
    assert.equal(s?.key, "dispatched");
  });
});

describe("studentDispatchStage: มี Checklist รอตรวจ", () => {
  const windows: WindowStartLike[] = [];
  const student = { studentCode: "67012345", major: "SE" };

  test("ยังไม่ออกหนังสือส่งตัว + มี Checklist PENDING = null (แสดง Checklist รอตรวจแทน)", () => {
    const s = studentDispatchStage(
      {
        student,
        docWorkflow: { requestLetterIssued: true, companyResponseStatus: "WAITING_RESPONSE" },
        placementApproved: false,
        companies: [{ checklistStatus: "APPROVED" }, { checklistStatus: "PENDING" }],
      },
      windows,
      TODAY
    );
    assert.equal(s, null);
  });

  test("ออกหนังสือส่งตัวแล้ว = ยังแสดงขั้นเอกสารแม้มี Checklist PENDING", () => {
    const s = studentDispatchStage(
      {
        student,
        docWorkflow: { requestLetterIssued: true, dispatchLetterIssued: true },
        placementApproved: true,
        companies: [{ checklistStatus: "PENDING" }],
      },
      windows,
      TODAY
    );
    assert.equal(s?.key, "dispatch_letter_issued");
  });

  test("ไม่มี Checklist PENDING = แสดงขั้นเอกสารตามปกติ", () => {
    const s = studentDispatchStage(
      {
        student,
        docWorkflow: { requestLetterIssued: true, companyResponseStatus: "WAITING_RESPONSE" },
        placementApproved: false,
        companies: [{ checklistStatus: "APPROVED" }, { checklistStatus: "REJECTED" }],
      },
      windows,
      TODAY
    );
    assert.equal(s?.key, "request_letter_issued");
  });
});

describe("กรณีขอบ (ตรวจโค้ดรอบ 2)", () => {
  test("อัปโหลดแบบตอบรับแล้วแม้ไม่ได้ออกหนังสือขอความอนุเคราะห์ = ขั้น 2", () => {
    const s = internshipDispatchStage(
      { requestLetterIssued: false, companyResponseStatus: "WAITING_ADVISOR_APPROVAL", companyResponseFileUrl: "https://x/y.pdf" },
      false,
      "",
      TODAY
    );
    assert.equal(s?.key, "acceptance_uploaded");
  });

  test("docWorkflow ยังไม่มีเอกสาร + สถานที่ฝึกอนุมัติแล้ว = เหมือนไม่มี docWorkflow", () => {
    const wf = { requestLetterIssued: false, companyResponseStatus: "NOT_SENT", dispatchLetterIssued: false };
    assert.equal(internshipDispatchStage(wf, true, "2026-12-10", TODAY)?.key, "dispatch_letter_issued");
    assert.equal(internshipDispatchStage(wf, false, "2026-12-10", TODAY), null);
  });

  test("สหกิจหลายใบที่ยังไม่จบ: ใช้ใบใหม่สุด", () => {
    const apps = [
      { status: "ACCEPTED", docStep: "REQUEST_LETTER", createdAt: "2026-10-01T00:00:00Z" },
      { status: "ACCEPTED", docStep: "ACCEPTANCE_FORM", createdAt: "2026-11-01T00:00:00Z" },
    ];
    assert.equal(pickActiveCoopApplication(apps)?.docStep, "ACCEPTANCE_FORM");
    assert.equal(coopDispatchStage(apps, "", TODAY)?.key, "acceptance_uploaded");
  });

  test("ภาคฤดูร้อน SUMMER/ปี = รอบเทอม 3/ปี", () => {
    const windows: WindowStartLike[] = [
      { id: 1, majorCode: "SE", term: "2/2569", internStartDate: d("2026-11-15"), cohort: { code: "67" } },
      { id: 2, majorCode: "SE", term: "3/2569", internStartDate: d("2027-04-01"), cohort: { code: "67" } },
    ];
    assert.equal(resolveInternStartDate({ studentCode: "67012345", major: "SE" }, [], windows, "SUMMER/2569"), "2027-04-01");
  });
});

test("isDispatchStageKey", () => {
  assert.equal(isDispatchStageKey("dispatched"), true);
  assert.equal(isDispatchStageKey("DISPATCHED"), false);
});
