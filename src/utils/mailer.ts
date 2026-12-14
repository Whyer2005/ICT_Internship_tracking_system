// ส่งอีเมลผ่าน SMTP (nodemailer) — ตั้งค่าใน .env:
//   SMTP_HOST, SMTP_PORT (ค่าเริ่มต้น 587), SMTP_SECURE ("true" = TLS ตั้งแต่ต้น เช่นพอร์ต 465), SMTP_USER, SMTP_PASS,
//   MAIL_FROM (ค่าเริ่มต้น = SMTP_USER), APP_BASE_URL (เช่น https://xxx.vercel.app สำหรับลิงก์ในอีเมล)
// บัญชีสำรอง (ไม่บังคับ) — ใช้เมื่อบัญชีหลักส่งไม่ผ่าน เช่น Gmail ครบโควตา 500 ฉบับ/วัน:
//   SMTP_BACKUP_USER, SMTP_BACKUP_PASS, MAIL_FROM_BACKUP (ค่าเริ่มต้น = SMTP_BACKUP_USER)
//   SMTP_BACKUP_HOST / SMTP_BACKUP_PORT / SMTP_BACKUP_SECURE (ค่าเริ่มต้น = ค่าเดียวกับบัญชีหลัก)
// โควตารายวัน: MAIL_DAILY_LIMIT (ค่าเริ่มต้น 500) · บัญชีหลักส่งครบ → ฉบับถัดไป (เช่นฉบับที่ 501) เป็นอีเมลแจ้งแอดมิน
//   ไปที่ MAIL_ALERT_TO (ค่าเริ่มต้น = อีเมลบัญชีหลัก) แล้วสลับไปใช้บัญชีสำรองทันทีจนถึงเที่ยงคืน (เวลาไทย)
// ยังไม่ตั้ง SMTP_HOST = ปิดการส่งอีเมล (ข้ามเงียบ ๆ) · ไม่ throw เพื่อไม่ให้ action หลักล้มตาม
import nodemailer, { Transporter } from "nodemailer";

interface SmtpAccount {
  name: "primary" | "backup";
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
}

type Env = Record<string, string | undefined>;

/** บัญชีที่ครบโควตาแล้ว → ข้ามไปใช้บัญชีถัดไปจนถึงเวลานี้ (ms) */
const QUOTA_COOLDOWN_MS = 60 * 60 * 1000;
const cooldownUntil = new Map<string, number>();
const transporters = new Map<string, Transporter>();

const BKK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** จำนวนที่ส่งวันนี้ต่อบัญชี (key = อีเมลบัญชี) — นับในหน่วยความจำของ instance */
const sentToday = new Map<string, { day: string; count: number }>();
/** วันที่แจ้งแอดมินเรื่องโควตาเต็มไปแล้ว (แจ้งวันละครั้งต่อบัญชี) */
const alertedDay = new Map<string, string>();

function bangkokDay(now: number): string {
  return new Date(now + BKK_OFFSET_MS).toISOString().slice(0, 10);
}

function nextBangkokMidnight(now: number): number {
  return Math.floor((now + BKK_OFFSET_MS) / DAY_MS) * DAY_MS + DAY_MS - BKK_OFFSET_MS;
}

/** จำนวนอีเมลสูงสุดต่อวันต่อบัญชี ก่อนสลับไปบัญชีถัดไป (Gmail ฟรี = 500) */
export function mailDailyLimit(env: Env = process.env): number {
  const n = Math.floor(Number(env.MAIL_DAILY_LIMIT));
  return n > 0 ? n : 500;
}

function accountKey(a: SmtpAccount): string {
  return bareAddress(a.user) || bareAddress(a.from) || a.name;
}

function usedToday(a: SmtpAccount, now: number): number {
  const r = sentToday.get(accountKey(a));
  return r && r.day === bangkokDay(now) ? r.count : 0;
}

function countSent(a: SmtpAccount, now: number): void {
  const key = accountKey(a);
  const day = bangkokDay(now);
  const r = sentToday.get(key);
  if (r && r.day === day) r.count += 1;
  else sentToday.set(key, { day, count: 1 });
}

function portOf(raw: string | undefined): number {
  return Number(raw) || 587;
}

function secureOf(raw: string | undefined, port: number): boolean {
  return raw ? raw === "true" : port === 465;
}

/** บัญชี SMTP ตามลำดับที่จะลองส่ง: หลัก → สำรอง */
export function smtpAccounts(env: Env = process.env): SmtpAccount[] {
  const accounts: SmtpAccount[] = [];
  const host = env.SMTP_HOST;
  const from = env.MAIL_FROM || env.SMTP_USER;
  if (!host || !from) return accounts;
  const port = portOf(env.SMTP_PORT);
  accounts.push({ name: "primary", host, port, secure: secureOf(env.SMTP_SECURE, port), user: env.SMTP_USER, pass: env.SMTP_PASS, from });

  const bUser = env.SMTP_BACKUP_USER;
  const bFrom = env.MAIL_FROM_BACKUP || bUser;
  if (bUser && env.SMTP_BACKUP_PASS && bFrom) {
    const bPort = env.SMTP_BACKUP_PORT ? portOf(env.SMTP_BACKUP_PORT) : port;
    accounts.push({
      name: "backup",
      host: env.SMTP_BACKUP_HOST || host,
      port: bPort,
      secure: env.SMTP_BACKUP_SECURE || env.SMTP_BACKUP_PORT ? secureOf(env.SMTP_BACKUP_SECURE, bPort) : secureOf(env.SMTP_SECURE, bPort),
      user: bUser,
      pass: env.SMTP_BACKUP_PASS,
      from: bFrom,
    });
  }
  return accounts;
}

export function isMailConfigured(): boolean {
  return smtpAccounts().length > 0;
}

/** อีเมลในรูป "ชื่อ <a@b.com>" หรือ "a@b.com" → "a@b.com" (ตัวพิมพ์เล็ก) */
function bareAddress(raw: string | undefined): string | null {
  const s = String(raw || "");
  const m = s.match(/<([^>]+)>/);
  const addr = (m ? m[1] : s).trim().toLowerCase();
  return addr.includes("@") ? addr : null;
}

/** อีเมลผู้ส่งของระบบ (บัญชีหลัก + สำรอง: SMTP_USER / MAIL_FROM / SMTP_BACKUP_USER / MAIL_FROM_BACKUP) */
export function senderAddresses(env: Env = process.env): Set<string> {
  const out = new Set<string>();
  for (const raw of [env.SMTP_USER, env.MAIL_FROM, env.SMTP_BACKUP_USER, env.MAIL_FROM_BACKUP]) {
    const a = bareAddress(raw);
    if (a) out.add(a);
  }
  return out;
}

/** ไม่ส่งอีเมลหาบัญชีผู้ส่งเอง (ประหยัดโควตาส่งต่อวัน) */
export function isSenderAddress(to: string, env: Env = process.env): boolean {
  return senderAddresses(env).has(String(to || "").trim().toLowerCase());
}

function getTransporter(a: SmtpAccount): Transporter {
  const key = `${a.host}|${a.port}|${a.user}`;
  let t = transporters.get(key);
  if (!t) {
    t = nodemailer.createTransport({
      host: a.host,
      port: a.port,
      secure: a.secure,
      auth: a.user ? { user: a.user, pass: a.pass } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    transporters.set(key, t);
  }
  return t;
}

/** error แบบ "ครบโควตา/ถูกจำกัดการส่ง" ของ Gmail (550 5.4.5, 421 4.7.x, 454 4.7.0 ฯลฯ) */
export function isQuotaError(err: unknown): boolean {
  const e = err as { responseCode?: number; response?: string; message?: string } | null;
  const text = `${e?.response || ""} ${e?.message || ""}`;
  return /5\.4\.5|4\.7\.0|4\.7\.28|sending limit|rate limit|quota|too many/i.test(text) ||
    e?.responseCode === 421 || e?.responseCode === 454;
}

export interface MailAttachment {
  filename: string;
  path: string;
  /** อ้างในอีเมลด้วย src="cid:<cid>" */
  cid?: string;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: MailAttachment[];
}

/** อีเมลแจ้งแอดมินว่าบัญชีส่งครบโควตาแล้ว และระบบสลับไปใช้บัญชีถัดไป */
export function quotaAlertMessage(full: SmtpAccount, next: SmtpAccount, sent: number, limit: number, env: Env = process.env): MailMessage {
  const fullAddr = bareAddress(full.user) || bareAddress(full.from) || full.name;
  const nextAddr = bareAddress(next.user) || bareAddress(next.from) || next.name;
  const to = bareAddress(env.MAIL_ALERT_TO) || fullAddr;
  const reason = sent >= limit
    ? `ส่งอีเมลครบ ${limit} ฉบับของวันนี้แล้ว`
    : `ถูก Gmail ปฏิเสธเพราะครบโควตา/ถูกจำกัดการส่ง (ระบบนับได้ ${sent} ฉบับ)`;
  const lines = [
    `บัญชีอีเมลแรก ${fullAddr} ${reason}`,
    `ระบบสลับไปส่งอีเมลด้วยบัญชีที่ 2 ${nextAddr} ตั้งแต่ฉบับถัดไปทันที`,
    `บัญชีแรกจะกลับมาใช้งานหลังเที่ยงคืน (เวลาประเทศไทย)`,
  ];
  return {
    to,
    subject: `[แจ้งเตือนระบบ] โควตาอีเมล ${fullAddr} เต็มแล้ว — สลับไปใช้ ${nextAddr}`,
    text: `${lines.join("\n")}\n\n(อีเมลอัตโนมัติจากระบบ ไม่ต้องตอบกลับ)`,
    html: `<div style="font-family:sans-serif;font-size:15px;line-height:1.7">${lines.map((l) => `<p style="margin:0 0 6px">${l}</p>`).join("")}<p style="margin-top:14px;color:#64748b;font-size:13px">(อีเมลอัตโนมัติจากระบบ ไม่ต้องตอบกลับ)</p></div>`,
  };
}

/**
 * แจ้งแอดมินว่าบัญชี full เต็มแล้ว (วันละครั้งต่อบัญชี)
 * viaFullFirst = ส่งด้วยบัญชีที่เต็มก่อน (ฉบับที่ limit+1 เช่น 501) ส่งไม่ผ่าน → ส่งด้วยบัญชีถัดไป
 */
async function sendQuotaAlert(full: SmtpAccount, next: SmtpAccount, viaFullFirst: boolean, now: number): Promise<void> {
  const day = bangkokDay(now);
  const key = accountKey(full);
  if (alertedDay.get(key) === day) return;
  alertedDay.set(key, day);
  const limit = mailDailyLimit();
  const msg = quotaAlertMessage(full, next, usedToday(full, now), limit);
  for (const a of viaFullFirst ? [full, next] : [next]) {
    try {
      countSent(a, now);
      await getTransporter(a).sendMail({ from: a.from, ...msg });
      console.warn(`sendMail: แจ้งแอดมิน (${msg.to}) ว่าบัญชี ${key} เต็มแล้ว ผ่านบัญชี ${accountKey(a)}`);
      return;
    } catch (err) {
      console.error(`sendMail: ส่งอีเมลแจ้งโควตาเต็มผ่าน ${accountKey(a)} ไม่สำเร็จ:`, (err as { message?: string })?.message || err);
    }
  }
}

/**
 * ส่ง 1 ฉบับ: ลองบัญชีหลักก่อน ส่งไม่ผ่าน → ลองบัญชีสำรอง (บัญชีที่ครบโควตาจะถูกข้าม 1 ชม.)
 * บัญชีที่ส่งครบ MAIL_DAILY_LIMIT ของวันนี้ (และมีบัญชีถัดไป) → ฉบับถัดไปเป็นอีเมลแจ้งแอดมิน แล้วข้ามบัญชีนี้ถึงเที่ยงคืน
 */
async function sendOne(m: MailMessage, accounts: SmtpAccount[]): Promise<boolean> {
  const now = Date.now();
  const limit = mailDailyLimit();
  const usable = accounts.filter((a) => (cooldownUntil.get(a.name) || 0) <= now);
  const order = usable.length ? usable : accounts; // ทุกบัญชีติด cooldown → ลองใหม่ทั้งหมด
  for (let i = 0; i < order.length; i++) {
    const a = order[i];
    const next = order[i + 1]; // บัญชีสุดท้าย → ไม่จำกัด (ให้ Gmail เป็นผู้ปฏิเสธเอง)
    if (next && usedToday(a, now) >= limit) {
      // ครบโควตาวันนี้: ตั้งพักก่อน await เพื่อให้ฉบับที่ส่งพร้อมกันข้ามบัญชีนี้ทันที
      cooldownUntil.set(a.name, nextBangkokMidnight(now));
      await sendQuotaAlert(a, next, true, now);
      continue;
    }
    try {
      countSent(a, now);
      await getTransporter(a).sendMail({ from: a.from, ...m });
      return true;
    } catch (err) {
      const e = err as { message?: string };
      if (isQuotaError(err)) {
        cooldownUntil.set(a.name, Date.now() + QUOTA_COOLDOWN_MS);
        console.error(`sendMail: บัญชี ${a.name} (${a.user}) ครบโควตา/ถูกจำกัด → พัก 1 ชม.:`, e?.message || err);
        if (next) await sendQuotaAlert(a, next, false, now);
      } else {
        console.error(`sendMail error via ${a.name} (to ${m.to}):`, e?.message || err);
      }
    }
  }
  return false;
}

/** ส่งหลายฉบับพร้อมกัน (ข้ามผู้รับที่เป็นบัญชีผู้ส่งเอง) — คืนจำนวนที่ส่งสำเร็จ */
export async function sendMails(messages: MailMessage[]): Promise<number> {
  const accounts = smtpAccounts();
  if (messages.length === 0 || accounts.length === 0) return 0;
  const targets = messages.filter((m) => !isSenderAddress(m.to));
  if (targets.length === 0) return 0;
  const results = await Promise.all(targets.map((m) => sendOne(m, accounts)));
  return results.filter(Boolean).length;
}
