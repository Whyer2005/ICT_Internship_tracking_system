import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isSenderAddress } from "../src/utils/mailer";
import {
  absoluteLink,
  appBaseUrl,
  buildNotificationEmail,
  safeReturnTo,
  shouldEmailNotification,
} from "../src/utils/notificationEmail";

describe("shouldEmailNotification", () => {
  test("เรื่องใหม่รอตรวจ → ส่งให้อาจารย์ที่ปรึกษา / อาจารย์รายวิชา", () => {
    assert.equal(shouldEmailNotification({ type: "CHECKLIST_SUBMITTED", audience: "ADVISOR" }), true);
    assert.equal(shouldEmailNotification({ type: "ACCEPTANCE_FORM_SUBMITTED", audience: "ADVISOR" }), true);
    // ชั่วโมงอบรม / CV ไม่แจ้งทันทีแล้ว — ส่งเป็นสรุปทุกวันศุกร์แทน
    assert.equal(shouldEmailNotification({ type: "CV_REUPLOADED", audience: "ADVISOR" }), false);
    assert.equal(shouldEmailNotification({ type: "TRAINING_SUBMITTED", audience: "COURSE_ADMIN" }), false);
    assert.equal(shouldEmailNotification({ type: "WEEKLY_REVIEW_REMINDER", audience: "COURSE_ADMIN" }), true);
    assert.equal(shouldEmailNotification({ type: "WEEKLY_REVIEW_REMINDER", audience: "ADVISOR" }), true);
  });
  test("ประเภทอื่น / ผู้รับอื่น → ไม่ส่ง", () => {
    assert.equal(shouldEmailNotification({ type: "PLACEMENT_SUBMITTED", audience: "COURSE_ADMIN" }), false);
    assert.equal(shouldEmailNotification({ type: "STEP_DEADLINE", audience: "STUDENT" }), false);
    assert.equal(shouldEmailNotification({ type: "CHECKLIST_SUBMITTED", audience: "STUDENT" }), false);
  });
});

describe("appBaseUrl / absoluteLink", () => {
  test("ใช้ APP_BASE_URL ก่อน (ตัด / ท้าย)", () => {
    assert.equal(appBaseUrl({ APP_BASE_URL: "https://ict.example.com/", MS_REDIRECT_URI: "https://other/auth/redirect" }), "https://ict.example.com");
  });
  test("ไม่มี APP_BASE_URL → origin ของ MS_REDIRECT_URI", () => {
    assert.equal(appBaseUrl({ MS_REDIRECT_URI: "https://ict.example.com/auth/redirect" }), "https://ict.example.com");
  });
  test("ไม่มีทั้งคู่ → null", () => {
    assert.equal(appBaseUrl({}), null);
  });
  test("ลิงก์ภายในเท่านั้น", () => {
    assert.equal(absoluteLink("https://a.com", "/advisor-checklist-review?studentId=1&companyId=2"), "https://a.com/advisor-checklist-review?studentId=1&companyId=2");
    assert.equal(absoluteLink("https://a.com", "https://evil.com"), null);
    assert.equal(absoluteLink("https://a.com", "//evil.com"), null);
    assert.equal(absoluteLink(null, "/x"), null);
  });
});

describe("buildNotificationEmail", () => {
  test("หัวเรื่อง + ลิงก์ + escape HTML", () => {
    const m = buildNotificationEmail(
      { title: "สมชาย <b>ส่งแบบตอบรับ</b>", message: "ไฟล์ a&b.pdf", link: "/advisor-dashboard?ws=acceptance" },
      "https://ict.example.com"
    );
    assert.equal(m.subject, "[ICT Internship] สมชาย <b>ส่งแบบตอบรับ</b>");
    assert.ok(m.text.includes("https://ict.example.com/advisor-dashboard?ws=acceptance"));
    assert.ok(m.html.includes("สมชาย &lt;b&gt;ส่งแบบตอบรับ&lt;/b&gt;"));
    assert.ok(m.html.includes("a&amp;b.pdf"));
    assert.ok(m.html.includes('href="https://ict.example.com/advisor-dashboard?ws=acceptance"'));
  });
  test("ไม่มี base URL → ไม่มีปุ่ม/ลิงก์", () => {
    const m = buildNotificationEmail({ title: "x", link: "/advisor-dashboard" }, null);
    assert.ok(!m.html.includes("<a "));
    assert.ok(!m.text.includes("http"));
  });
});

describe("safeReturnTo", () => {
  test("path ภายใน (encode มาจากคุกกี้) → คืน path", () => {
    assert.equal(safeReturnTo(encodeURIComponent("/advisor-dashboard?ws=checklist")), "/advisor-dashboard?ws=checklist");
  });
  test("ลิงก์ภายนอก / หน้า login / auth / api / root / ว่าง → null", () => {
    assert.equal(safeReturnTo("https://evil.com"), null);
    assert.equal(safeReturnTo(encodeURIComponent("//evil.com")), null);
    assert.equal(safeReturnTo("/login"), null);
    assert.equal(safeReturnTo("/auth/redirect"), null);
    assert.equal(safeReturnTo("/api/x"), null);
    assert.equal(safeReturnTo("/"), null);
    assert.equal(safeReturnTo(null), null);
    assert.equal(safeReturnTo("%E0%A4%A"), null);
  });
});

describe("buildNotificationEmail — ข้อมูลเสริม", () => {
  const m = buildNotificationEmail(
    { type: "TRAINING_SUBMITTED", title: "สมชาย ใจดี เพิ่มชั่วโมงอบรม รอคุณตรวจ", message: "รหัส 67023110 · test · Hard skill 4 ชม.", link: "/x" },
    "https://a.com",
    {
      recipientName: "อ.สมศรี",
      student: { nameTh: "สมชาย ใจดี", studentCode: "67023110", major: "วิศวกรรมซอฟต์แวร์" },
      sentAt: new Date("2026-12-09T06:00:00Z"),
      logoSrc: "cid:ict-logo",
    }
  );
  test("ชื่อผู้รับ + ข้อมูลนิสิต + สาขา + เวลาไทย + โลโก้ + ป้ายหมวด", () => {
    assert.ok(m.html.includes("เรียน อ.สมศรี"));
    assert.ok(m.html.includes("67023110"));
    assert.ok(m.html.includes("วิศวกรรมซอฟต์แวร์"));
    assert.ok(m.html.includes("13:00 น."));
    assert.ok(m.html.includes('src="cid:ict-logo"'));
    assert.ok(m.html.includes("ชั่วโมงอบรม · รอคุณตรวจ"));
    assert.ok(m.text.includes("เรียน อ.สมศรี"));
  });
  test("มีข้อมูลนิสิตแล้ว → ไม่แสดงบรรทัด 'รหัส ...' ซ้ำในรายละเอียด", () => {
    assert.ok(!m.html.includes("รหัส 67023110"));
  });
  test("ไม่มีโลโก้ → ไม่มี <img", () => {
    assert.ok(!buildNotificationEmail({ title: "x" }, null).html.includes("<img"));
  });
});

describe("อีเมลผลผ่าน / ไม่ผ่าน → นิสิต", () => {
  test("ประเภทผลตรวจ → ส่งให้นิสิต · ไม่ส่งให้อาจารย์", () => {
    for (const t of ["CHECKLIST_APPROVED", "CHECKLIST_REJECTED", "TRAINING_APPROVED", "TRAINING_REJECTED", "PLACEMENT_APPROVED", "PLACEMENT_REJECTED", "ACCEPTANCE_ADVISOR_APPROVED", "ACCEPTANCE_ADVISOR_REJECTED", "COMPANY_ACCEPTED", "COMPANY_REJECTED"]) {
      assert.equal(shouldEmailNotification({ type: t, audience: "STUDENT" }), true, t);
      assert.equal(shouldEmailNotification({ type: t, audience: "ADVISOR" }), false, t);
    }
  });
  test("แจ้งเตือนนิสิตประเภทอื่น → ไม่ส่งอีเมล", () => {
    assert.equal(shouldEmailNotification({ type: "CV_COMMENT", audience: "STUDENT" }), false);
    assert.equal(shouldEmailNotification({ type: "DISPATCH_LETTER_ISSUED", audience: "STUDENT" }), false);
  });
  test("ผ่าน → ป้ายเขียว ✓ ผ่าน + ปุ่ม ดูรายละเอียด", () => {
    const m = buildNotificationEmail({ type: "TRAINING_APPROVED", title: "ชั่วโมงอบรม \"x\" ผ่านการอนุมัติ", message: "Hard skill 4 ชม.", link: "/certificate" }, "https://a.com", { recipientName: "สมชาย" });
    assert.ok(m.html.includes("✓ ผ่าน"));
    assert.ok(m.html.includes("ชั่วโมงอบรม"));
    assert.ok(m.html.includes(">ดูรายละเอียด</a>"));
    assert.ok(!m.html.includes("รอคุณตรวจ"));
    assert.ok(m.text.includes("ผล: ผ่าน"));
  });
  test("ไม่ผ่าน → ป้ายแดง ✕ ไม่ผ่าน + หมายเหตุ", () => {
    const m = buildNotificationEmail({ type: "CHECKLIST_REJECTED", title: "อาจารย์ที่ปรึกษาไม่อนุมัติ Checklist", message: "กรุณาแก้ไข · หมายเหตุ: ข้อมูลไม่ครบ", link: "/status-all" }, "https://a.com");
    assert.ok(m.html.includes("✕ ไม่ผ่าน"));
    assert.ok(m.html.includes("หมายเหตุ: ข้อมูลไม่ครบ"));
    assert.ok(m.text.includes("ผล: ไม่ผ่าน"));
  });
});

describe("ไม่ส่งอีเมลหาบัญชีผู้ส่งเอง", () => {
  const env = { SMTP_USER: "pre.coop.ict@gmail.com", MAIL_FROM: "ICT Internship <pre.coop.ict@gmail.com>" };
  test("อีเมลผู้ส่ง (ตัวพิมพ์ใหญ่/เว้นวรรค) → ข้าม", () => {
    assert.equal(isSenderAddress("pre.coop.ict@gmail.com", env), true);
    assert.equal(isSenderAddress(" Pre.Coop.ICT@gmail.com ", env), true);
  });
  test("อีเมลคนอื่น → ส่งตามปกติ", () => {
    assert.equal(isSenderAddress("kumamonkira239@gmail.com", env), false);
    assert.equal(isSenderAddress("67023110@up.ac.th", env), false);
  });
  test("MAIL_FROM ต่างจาก SMTP_USER → ข้ามทั้งสองอีเมล", () => {
    const e = { SMTP_USER: "a@gmail.com", MAIL_FROM: "ICT <b@gmail.com>" };
    assert.equal(isSenderAddress("a@gmail.com", e), true);
    assert.equal(isSenderAddress("b@gmail.com", e), true);
  });
});
