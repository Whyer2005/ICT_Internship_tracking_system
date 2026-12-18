import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isQuotaError, isSenderAddress, smtpAccounts } from "../src/utils/mailer";

describe("smtpAccounts", () => {
  test("ไม่มี SMTP_HOST → ไม่มีบัญชี (ปิดการส่ง)", () => {
    assert.deepEqual(smtpAccounts({ SMTP_USER: "a@gmail.com" }), []);
  });
  test("บัญชีหลักอย่างเดียว", () => {
    const a = smtpAccounts({ SMTP_HOST: "smtp.gmail.com", SMTP_USER: "a@gmail.com", SMTP_PASS: "x" });
    assert.equal(a.length, 1);
    assert.equal(a[0].name, "primary");
    assert.equal(a[0].from, "a@gmail.com");
    assert.equal(a[0].port, 587);
    assert.equal(a[0].secure, false);
  });
  test("มีบัญชีสำรอง → ลำดับ หลัก → สำรอง · host/port ใช้ค่าเดียวกับหลัก", () => {
    const a = smtpAccounts({
      SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587", SMTP_USER: "a@gmail.com", SMTP_PASS: "x", MAIL_FROM: "ICT <a@gmail.com>",
      SMTP_BACKUP_USER: "b@gmail.com", SMTP_BACKUP_PASS: "y", MAIL_FROM_BACKUP: "ICT <b@gmail.com>",
    });
    assert.deepEqual(a.map((x) => x.name), ["primary", "backup"]);
    assert.equal(a[1].host, "smtp.gmail.com");
    assert.equal(a[1].port, 587);
    assert.equal(a[1].from, "ICT <b@gmail.com>");
  });
  test("บัญชีสำรองไม่มีรหัสผ่าน → ไม่ใช้", () => {
    const a = smtpAccounts({ SMTP_HOST: "h", SMTP_USER: "a@gmail.com", SMTP_BACKUP_USER: "b@gmail.com" });
    assert.equal(a.length, 1);
  });
});

describe("isSenderAddress — รวมบัญชีสำรอง", () => {
  test("ไม่ส่งหาบัญชีหลักและบัญชีสำรอง", () => {
    const env = { SMTP_USER: "a@gmail.com", SMTP_BACKUP_USER: "b@gmail.com", MAIL_FROM_BACKUP: "ICT <B@gmail.com>" };
    assert.equal(isSenderAddress("a@gmail.com", env), true);
    assert.equal(isSenderAddress("b@gmail.com", env), true);
    assert.equal(isSenderAddress("student@up.ac.th", env), false);
  });
});

describe("isQuotaError", () => {
  test("error ครบโควตา/ถูกจำกัดของ Gmail", () => {
    assert.equal(isQuotaError({ responseCode: 550, response: "550 5.4.5 Daily user sending limit exceeded." }), true);
    assert.equal(isQuotaError({ responseCode: 421, response: "421 4.7.0 Try again later" }), true);
    assert.equal(isQuotaError({ responseCode: 454, response: "454 4.7.0 Too many login attempts" }), true);
  });
  test("error อื่น (อีเมลผู้รับผิด / รหัสผ่านผิด) → ไม่ใช่โควตา", () => {
    assert.equal(isQuotaError({ responseCode: 550, response: "550 5.1.1 The email account does not exist" }), false);
    assert.equal(isQuotaError({ responseCode: 535, response: "535 5.7.8 Username and Password not accepted" }), false);
    assert.equal(isQuotaError(null), false);
  });
});

describe("sendMails — บัญชีหลักครบโควตา → สลับบัญชีสำรอง (จำลอง Gmail)", () => {
  test("ฉบับแรกโดน 550 5.4.5 → ส่งซ้ำผ่านสำรอง · ฉบับถัดไปข้ามบัญชีหลัก (พัก 1 ชม.) ส่งผ่านสำรองเลย", async () => {
    const nodemailer = (await import("nodemailer")).default as any;
    const original = nodemailer.createTransport;
    const calls: string[] = [];
    nodemailer.createTransport = (opts: any) => ({
      sendMail: async (m: any) => {
        const who = opts.auth?.user;
        calls.push(`${who}->${m.to}`);
        if (who === "quota.primary@gmail.com") {
          throw Object.assign(new Error("550 5.4.5 Daily user sending limit exceeded."), { responseCode: 550, response: "550-5.4.5 Daily user sending limit exceeded." });
        }
        return { accepted: [m.to] };
      },
    });
    const saved = { ...process.env };
    Object.assign(process.env, {
      SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587",
      SMTP_USER: "quota.primary@gmail.com", SMTP_PASS: "x", MAIL_FROM: "ICT <quota.primary@gmail.com>",
      SMTP_BACKUP_USER: "quota.backup@gmail.com", SMTP_BACKUP_PASS: "y", MAIL_FROM_BACKUP: "ICT <quota.backup@gmail.com>",
    });
    const origError = console.error;
    console.error = () => {};
    try {
      const { sendMails } = await import("../src/utils/mailer");
      const mail = (to: string) => ({ to, subject: "s", text: "t", html: "h" });

      assert.equal(await sendMails([mail("t1@up.ac.th")]), 1);
      // หลักโดนปฏิเสธ → แจ้งแอดมิน (ค่าเริ่มต้น = อีเมลบัญชีหลัก) ผ่านสำรอง → ส่งฉบับจริงผ่านสำรอง
      assert.deepEqual(calls, [
        "quota.primary@gmail.com->t1@up.ac.th",
        "quota.backup@gmail.com->quota.primary@gmail.com",
        "quota.backup@gmail.com->t1@up.ac.th",
      ]);

      calls.length = 0;
      assert.equal(await sendMails([mail("t2@up.ac.th"), mail("t3@up.ac.th")]), 2);
      assert.deepEqual(calls.sort(), ["quota.backup@gmail.com->t2@up.ac.th", "quota.backup@gmail.com->t3@up.ac.th"]);
    } finally {
      console.error = origError;
      nodemailer.createTransport = original;
      for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
    }
  });
});

describe("sendMails — พักบัญชีหลัก 1 ชม. แล้วกลับมาใช้ (จำลองเวลา)", () => {
  test("ระหว่างพักใช้สำรอง · ครบ 1 ชม. ลองหลักใหม่ (ยังเต็ม → พักต่อ) · โควตาคืน → กลับมาใช้บัญชีหลัก", async () => {
    const nodemailer = (await import("nodemailer")).default as any;
    const originalTransport = nodemailer.createTransport;
    const originalNow = Date.now;
    const calls: string[] = [];
    let primaryFull = true;
    nodemailer.createTransport = (opts: any) => ({
      sendMail: async (m: any) => {
        const who = opts.auth?.user;
        calls.push(`${who}->${m.to}`);
        if (who === "cool.primary@gmail.com" && primaryFull) {
          throw Object.assign(new Error("550 5.4.5 Daily user sending limit exceeded."), { responseCode: 550, response: "550-5.4.5 Daily user sending limit exceeded." });
        }
        return { accepted: [m.to] };
      },
    });
    const saved = { ...process.env };
    Object.assign(process.env, {
      SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587",
      SMTP_USER: "cool.primary@gmail.com", SMTP_PASS: "x", MAIL_FROM: "ICT <cool.primary@gmail.com>",
      SMTP_BACKUP_USER: "cool.backup@gmail.com", SMTP_BACKUP_PASS: "y", MAIL_FROM_BACKUP: "ICT <cool.backup@gmail.com>",
    });
    const MIN = 60 * 1000;
    const t0 = originalNow() + 10 * 60 * MIN; // ไกลจากเวลาพักที่เทสต์ก่อนหน้าตั้งไว้
    let now = t0;
    Date.now = () => now;
    const origError = console.error;
    console.error = () => {};
    try {
      const { sendMails } = await import("../src/utils/mailer");
      const send = async (to: string) => {
        calls.length = 0;
        assert.equal(await sendMails([{ to, subject: "s", text: "t", html: "h" }]), 1, `ส่ง ${to} ไม่สำเร็จ`);
        return calls.filter((c) => !c.endsWith("->cool.primary@gmail.com")); // ไม่นับอีเมลแจ้งแอดมิน
      };
      const P = "cool.primary@gmail.com", B = "cool.backup@gmail.com";

      // 00:00 บัญชีหลักครบโควตา → ส่งซ้ำผ่านสำรอง + เริ่มพัก 1 ชม.
      assert.deepEqual(await send("a@up.ac.th"), [`${P}->a@up.ac.th`, `${B}->a@up.ac.th`]);
      // 00:59 ยังพักอยู่ → ไม่แตะบัญชีหลัก
      now = t0 + 59 * MIN;
      assert.deepEqual(await send("b@up.ac.th"), [`${B}->b@up.ac.th`]);
      // 01:01 ครบ 1 ชม. → ลองบัญชีหลักใหม่ · ยังเต็ม → สำรอง + พักต่ออีก 1 ชม.
      now = t0 + 61 * MIN;
      assert.deepEqual(await send("c@up.ac.th"), [`${P}->c@up.ac.th`, `${B}->c@up.ac.th`]);
      // 02:00 อยู่ในช่วงพักรอบสอง → สำรองอย่างเดียว
      now = t0 + 120 * MIN;
      assert.deepEqual(await send("d@up.ac.th"), [`${B}->d@up.ac.th`]);
      // 02:02 ครบพักรอบสอง + โควตาคืนแล้ว → กลับมาใช้บัญชีหลัก ไม่แตะสำรอง
      primaryFull = false;
      now = t0 + 122 * MIN;
      assert.deepEqual(await send("e@up.ac.th"), [`${P}->e@up.ac.th`]);
      // ฉบับถัดไปก็ใช้บัญชีหลัก
      now = t0 + 123 * MIN;
      assert.deepEqual(await send("f@up.ac.th"), [`${P}->f@up.ac.th`]);
    } finally {
      Date.now = originalNow;
      console.error = origError;
      nodemailer.createTransport = originalTransport;
      for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
    }
  });
});

describe("sendMails — ครบ MAIL_DAILY_LIMIT → ฉบับถัดไปแจ้งแอดมิน แล้วสลับบัญชีที่ 2 ทันที", () => {
  test("limit 3: ฉบับ 1-3 บัญชีหลัก · ฉบับที่ 4 = อีเมลแจ้งแอดมินผ่านบัญชีหลัก · ฉบับที่ 5 เป็นต้นไปผ่านบัญชีที่ 2 · ข้ามวันกลับมาใช้หลัก", async () => {
    const nodemailer = (await import("nodemailer")).default as any;
    const originalTransport = nodemailer.createTransport;
    const originalNow = Date.now;
    const calls: { who: string; to: string; subject: string }[] = [];
    nodemailer.createTransport = (opts: any) => ({
      sendMail: async (m: any) => {
        calls.push({ who: opts.auth?.user, to: m.to, subject: m.subject });
        return { accepted: [m.to] };
      },
    });
    const saved = { ...process.env };
    Object.assign(process.env, {
      SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587",
      SMTP_USER: "limit.primary@gmail.com", SMTP_PASS: "x", MAIL_FROM: "ICT <limit.primary@gmail.com>",
      SMTP_BACKUP_USER: "limit.backup@gmail.com", SMTP_BACKUP_PASS: "y", MAIL_FROM_BACKUP: "ICT <limit.backup@gmail.com>",
      MAIL_DAILY_LIMIT: "3", MAIL_ALERT_TO: "admin@up.ac.th",
    });
    // 2030-01-07 10:00 เวลาไทย
    let now = Date.UTC(2030, 0, 7, 3, 0, 0);
    Date.now = () => now;
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const { sendMails } = await import("../src/utils/mailer");
      const mail = (to: string) => ({ to, subject: "s", text: "t", html: "h" });
      const P = "limit.primary@gmail.com", B = "limit.backup@gmail.com";

      for (const to of ["s1@up.ac.th", "s2@up.ac.th", "s3@up.ac.th"]) assert.equal(await sendMails([mail(to)]), 1);
      assert.deepEqual(calls.map((c) => c.who), [P, P, P]);

      calls.length = 0;
      assert.equal(await sendMails([mail("s4@up.ac.th")]), 1);
      assert.equal(calls.length, 2);
      assert.equal(calls[0].who, P, "ฉบับที่ 4 (= 501) ส่งด้วยบัญชีหลัก");
      assert.equal(calls[0].to, "admin@up.ac.th");
      assert.match(calls[0].subject, /limit\.primary@gmail\.com เต็มแล้ว/);
      assert.deepEqual([calls[1].who, calls[1].to], [B, "s4@up.ac.th"], "ฉบับจริงถัดไป (= 502) ผ่านบัญชีที่ 2");

      calls.length = 0;
      assert.equal(await sendMails([mail("s5@up.ac.th"), mail("s6@up.ac.th")]), 2);
      assert.deepEqual(calls.map((c) => c.who), [B, B], "ไม่แจ้งแอดมินซ้ำ และไม่แตะบัญชีหลัก");

      // ข้ามเที่ยงคืน (เวลาไทย) → นับใหม่ กลับมาใช้บัญชีหลัก
      now = Date.UTC(2030, 0, 7, 17, 1, 0);
      calls.length = 0;
      assert.equal(await sendMails([mail("s7@up.ac.th")]), 1);
      assert.deepEqual(calls.map((c) => c.who), [P]);
    } finally {
      Date.now = originalNow;
      console.warn = origWarn;
      nodemailer.createTransport = originalTransport;
      for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
    }
  });
});
