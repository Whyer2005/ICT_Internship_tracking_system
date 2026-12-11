// ส่งอีเมลผ่าน SMTP (nodemailer) — ตั้งค่าใน .env:
//   SMTP_HOST, SMTP_PORT (ค่าเริ่มต้น 587), SMTP_SECURE ("true" = TLS ตั้งแต่ต้น เช่นพอร์ต 465), SMTP_USER, SMTP_PASS,
//   MAIL_FROM (ค่าเริ่มต้น = SMTP_USER), APP_BASE_URL (เช่น https://xxx.vercel.app สำหรับลิงก์ในอีเมล)
// บัญชีสำรอง (ไม่บังคับ) — ใช้เมื่อบัญชีหลักส่งไม่ผ่าน เช่น Gmail ครบโควตา 500 ฉบับ/วัน:
//   SMTP_BACKUP_USER, SMTP_BACKUP_PASS, MAIL_FROM_BACKUP (ค่าเริ่มต้น = SMTP_BACKUP_USER)
//   SMTP_BACKUP_HOST / SMTP_BACKUP_PORT / SMTP_BACKUP_SECURE (ค่าเริ่มต้น = ค่าเดียวกับบัญชีหลัก)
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

/** ส่ง 1 ฉบับ: ลองบัญชีหลักก่อน ส่งไม่ผ่าน → ลองบัญชีสำรอง (บัญชีที่ครบโควตาจะถูกข้าม 1 ชม.) */
async function sendOne(m: MailMessage, accounts: SmtpAccount[]): Promise<boolean> {
  const now = Date.now();
  const usable = accounts.filter((a) => (cooldownUntil.get(a.name) || 0) <= now);
  const order = usable.length ? usable : accounts; // ทุกบัญชีติด cooldown → ลองใหม่ทั้งหมด
  for (const a of order) {
    try {
      await getTransporter(a).sendMail({ from: a.from, ...m });
      return true;
    } catch (err) {
      const e = err as { message?: string };
      if (isQuotaError(err)) {
        cooldownUntil.set(a.name, Date.now() + QUOTA_COOLDOWN_MS);
        console.error(`sendMail: บัญชี ${a.name} (${a.user}) ครบโควตา/ถูกจำกัด → พัก 1 ชม.:`, e?.message || err);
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
