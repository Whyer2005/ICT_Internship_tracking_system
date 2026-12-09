// ส่งอีเมลผ่าน SMTP (nodemailer) — ตั้งค่าใน .env:
//   SMTP_HOST, SMTP_PORT (ค่าเริ่มต้น 587), SMTP_SECURE ("true" = TLS ตั้งแต่ต้น เช่นพอร์ต 465), SMTP_USER, SMTP_PASS,
//   MAIL_FROM (ค่าเริ่มต้น = SMTP_USER), APP_BASE_URL (เช่น https://xxx.vercel.app สำหรับลิงก์ในอีเมล)
// ยังไม่ตั้ง SMTP_HOST = ปิดการส่งอีเมล (ข้ามเงียบ ๆ) · ไม่ throw เพื่อไม่ให้ action หลักล้มตาม
import nodemailer, { Transporter } from "nodemailer";

let transporter: Transporter | null = null;

export function isMailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && (process.env.MAIL_FROM || process.env.SMTP_USER));
}

function getTransporter(): Transporter {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transporter;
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

/** ส่งหลายฉบับพร้อมกัน — คืนจำนวนที่ส่งสำเร็จ */
export async function sendMails(messages: MailMessage[]): Promise<number> {
  if (messages.length === 0 || !isMailConfigured()) return 0;
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  const t = getTransporter();
  const results = await Promise.allSettled(messages.map((m) => t.sendMail({ from, ...m })));
  let sent = 0;
  results.forEach((r, i) => {
    if (r.status === "fulfilled") sent++;
    else console.error(`sendMail error (to ${messages[i].to}):`, r.reason?.message || r.reason);
  });
  return sent;
}
