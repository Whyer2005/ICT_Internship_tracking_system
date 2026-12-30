// อีเมลแจ้งเตือน — ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล / ไม่ส่งเมลเอง)
// 1) นิสิตส่งเรื่องใหม่รอตรวจ → อาจารย์ที่ปรึกษา / อาจารย์รายวิชาตามสาขา (+ สรุปงานรอตรวจทุกวันศุกร์)
// 2) ผลตรวจ ผ่าน / ไม่ผ่าน → นิสิต
import { NotificationInput, safeInternalLink } from "./notificationRules";

/** ประเภทแจ้งเตือน "รอคุณตรวจ" ที่ส่งอีเมลให้อาจารย์ */
export const EMAIL_NOTIFICATION_TYPES: ReadonlySet<string> = new Set([
  "CHECKLIST_SUBMITTED", // ยื่น Checklist บริษัทใหม่ → อาจารย์ที่ปรึกษา
  "ACCEPTANCE_FORM_SUBMITTED", // ส่งแบบตอบรับ → อาจารย์ที่ปรึกษา
  "WEEKLY_REVIEW_REMINDER", // สรุปทุกวันศุกร์: ชั่วโมงอบรมรอตรวจ (อาจารย์รายวิชา) / CV รอคอมเมนต์ (อาจารย์ที่ปรึกษา)
  // ชั่วโมงอบรม / CV ไม่แจ้งทันทีแล้ว (14 ธ.ค. 2569) — รวมไว้ในสรุปทุกวันศุกร์แทน
]);

/** ประเภทแจ้งเตือน "ผลผ่าน / ไม่ผ่าน" ที่ส่งอีเมลให้นิสิต */
export const STUDENT_RESULT_EMAIL_TYPES: ReadonlySet<string> = new Set([
  "CHECKLIST_APPROVED", "CHECKLIST_REJECTED", // อาจารย์ที่ปรึกษาตรวจ Checklist บริษัท
  "TRAINING_APPROVED", "TRAINING_REJECTED", // อาจารย์รายวิชาตรวจชั่วโมงอบรม
  "PLACEMENT_APPROVED", "PLACEMENT_REJECTED", // อนุมัติสถานที่ฝึกงาน
  "ACCEPTANCE_ADVISOR_APPROVED", "ACCEPTANCE_ADVISOR_REJECTED", // อาจารย์ที่ปรึกษาตรวจแบบตอบรับ
  "COMPANY_ACCEPTED", "COMPANY_REJECTED", // บริษัทตอบรับ / ปฏิเสธ (เจ้าหน้าที่บันทึกผล)
]);

const STAFF_AUDIENCES = new Set(["ADVISOR", "COURSE_ADMIN"]);

export function shouldEmailNotification(input: Pick<NotificationInput, "type" | "audience">): boolean {
  if (input.audience === "STUDENT") return STUDENT_RESULT_EMAIL_TYPES.has(input.type);
  return EMAIL_NOTIFICATION_TYPES.has(input.type) && STAFF_AUDIENCES.has(input.audience);
}

/** ผลของแจ้งเตือน: ผ่าน / ไม่ผ่าน / null (= เรื่องรอตรวจ) */
export function emailResult(type?: string | null): "pass" | "fail" | null {
  if (!type || !STUDENT_RESULT_EMAIL_TYPES.has(type)) return null;
  return /_REJECTED$/.test(type) ? "fail" : "pass";
}

/** URL หลักของระบบ: APP_BASE_URL → origin ของ MS_REDIRECT_URI → null (ส่งลิงก์ไม่ได้) */
export function appBaseUrl(env: Record<string, string | undefined> = process.env): string | null {
  const raw = (env.APP_BASE_URL || "").trim();
  if (raw) return raw.replace(/\/+$/, "");
  try {
    return env.MS_REDIRECT_URI ? new URL(env.MS_REDIRECT_URI).origin : null;
  } catch {
    return null;
  }
}

/** ลิงก์เต็มสำหรับใส่ในอีเมล (รับเฉพาะลิงก์ภายในระบบ) */
export function absoluteLink(base: string | null, link?: string | null): string | null {
  const path = safeInternalLink(link);
  if (!base || !path) return null;
  return base + path;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export interface NotificationEmail {
  subject: string;
  text: string;
  html: string;
}

/** ป้ายหมวดบนหัวการ์ดอีเมล (ตามประเภทแจ้งเตือน) */
const EMAIL_TYPE_LABEL: Record<string, string> = {
  CHECKLIST: "Checklist บริษัท",
  ACCEPTANCE: "แบบตอบรับจากบริษัท",
  CV: "CV",
  TRAINING: "ชั่วโมงอบรม",
  PLACEMENT: "สถานที่ฝึกงาน",
  COMPANY: "ผลตอบรับจากบริษัท",
};

/** ป้ายหมวดจากคำนำหน้าของประเภท เช่น TRAINING_APPROVED → "ชั่วโมงอบรม" */
function typeLabel(type?: string | null): string {
  return (type && EMAIL_TYPE_LABEL[type.split("_")[0]]) || "แจ้งเตือน";
}

const RESULT_BADGE = {
  pass: { text: "✓ ผ่าน", bg: "#E7F6EC", color: "#15803D", border: "#86C99A" },
  fail: { text: "✕ ไม่ผ่าน", bg: "#FDECEC", color: "#B91C1C", border: "#F1A5A5" },
} as const;

const FOOTER_TEXT = "อีเมลนี้ส่งอัตโนมัติจากระบบติดตามการเตรียมฝึกงานของนิสิต ICT · กรุณาอย่าตอบกลับอีเมลนี้";

// โทนสีมหาวิทยาลัยพะเยา
const PURPLE = "#5B2C83";
const PURPLE_LIGHT = "#F4EEF9";
const GOLD = "#C9A227";

export interface EmailStudentInfo {
  nameTh: string;
  studentCode: string;
  major?: string | null;
}

export interface NotificationEmailOptions {
  /** ชื่อผู้รับ (คำขึ้นต้น "เรียน ...") */
  recipientName?: string | null;
  /** นิสิตเจ้าของเรื่อง */
  student?: EmailStudentInfo | null;
  /** เวลาที่นิสิตส่ง (แสดงเป็นเวลาไทย) */
  sentAt?: Date | null;
  /** src ของรูปโลโก้ เช่น "cid:ict-logo" หรือ URL สาธารณะ — ไม่มี = ไม่แสดงโลโก้ */
  logoSrc?: string | null;
}

/** วันเวลาแบบไทย เช่น "9 ธันวาคม 2569 เวลา 13:00 น." (เขตเวลา Asia/Bangkok) */
export function formatThaiDateTime(d: Date): string {
  const date = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "long", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return `${date} เวลา ${time} น.`;
}

function infoRow(label: string, value: string): string {
  return `<tr><td style="padding:3px 12px 3px 0;font-size:13px;color:#6B7280;white-space:nowrap;vertical-align:top">${escapeHtml(label)}</td><td style="padding:3px 0;font-size:14px;color:#111827;vertical-align:top">${escapeHtml(value)}</td></tr>`;
}

export function buildNotificationEmail(
  n: { title: string; message?: string | null; link?: string | null; type?: string | null },
  base: string | null,
  opts: NotificationEmailOptions = {}
): NotificationEmail {
  const url = absoluteLink(base, n.link);
  const title = String(n.title || "").trim();
  const message = String(n.message || "").trim();
  const label = typeLabel(n.type);
  const result = emailResult(n.type);
  const buttonText = result ? "ดูรายละเอียด" : "เปิดตรวจรายการนี้";
  const recipient = String(opts.recipientName || "").trim();
  const st = opts.student || null;
  const sentAtText = opts.sentAt ? formatThaiDateTime(opts.sentAt) : "";
  const subject = `[ICT Internship] ${title}`;

  // ข้อความรูปแบบ "a · b · c" → แสดงทีละบรรทัด · มีข้อมูลนิสิตแยกแล้ว → ตัดบรรทัด "รหัส ..." ที่ซ้ำออก
  const details = (message ? message.split(/\s+·\s+/).map((s) => s.trim()).filter(Boolean) : [])
    .filter((d) => !(st && /^รหัส\s/.test(d)));

  const studentLines = st
    ? [`นิสิต: ${st.nameTh}`, `รหัสนิสิต: ${st.studentCode}`, st.major ? `สาขา: ${st.major}` : ""].filter(Boolean)
    : [];
  const text = [
    recipient ? `เรียน ${recipient}` : "",
    title,
    ...studentLines,
    sentAtText ? `ส่งเมื่อ: ${sentAtText}` : "",
    ...details,
    result ? `ผล: ${result === "pass" ? "ผ่าน" : "ไม่ผ่าน"}` : "",
    url ? `${buttonText}: ${url}` : "",
  ].filter(Boolean).join("\n") + `\n\n${FOOTER_TEXT}`;

  const logo = opts.logoSrc
    ? `<tr><td align="center" style="padding:22px 32px 18px;background:#FFFFFF;border-bottom:4px solid ${GOLD}"><img src="${escapeHtml(opts.logoSrc)}" alt="มหาวิทยาลัยพะเยา · คณะเทคโนโลยีสารสนเทศและการสื่อสาร" width="220" style="display:block;width:220px;max-width:100%;height:auto;border:0"></td></tr>`
    : "";
  const band = `<tr><td style="background:${PURPLE};padding:14px 32px;color:#FFFFFF;font-size:15px;font-weight:bold;letter-spacing:.3px">ระบบติดตามการเตรียมฝึกงาน ICT${logo ? "" : ` <span style="color:${GOLD}">·</span> มหาวิทยาลัยพะเยา`}</td></tr>`;

  const greeting = recipient
    ? `<tr><td style="padding:24px 32px 0;font-size:14px;color:#374151">เรียน ${escapeHtml(recipient)}</td></tr>`
    : "";

  const infoRows = [
    st ? infoRow("นิสิต", st.nameTh) : "",
    st ? infoRow("รหัสนิสิต", st.studentCode) : "",
    st?.major ? infoRow("สาขา", st.major) : "",
    sentAtText ? infoRow("ส่งเมื่อ", sentAtText) : "",
  ].filter(Boolean);
  const infoBox = infoRows.length
    ? `<tr><td style="padding:0 32px 12px"><table role="presentation" cellpadding="0" cellspacing="0">${infoRows.join("")}</table></td></tr>`
    : "";

  const detailBox = details.length
    ? `<tr><td style="padding:0 32px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PURPLE_LIGHT};border-left:4px solid ${GOLD};border-radius:6px">
<tr><td style="padding:12px 16px 2px;font-size:12px;font-weight:bold;color:${PURPLE}">รายละเอียด</td></tr>
${details.map((d, i) => `<tr><td style="padding:3px 16px ${i === details.length - 1 ? "14px" : "3px"};font-size:14px;color:#374151;line-height:1.5">${i === 0 ? `<strong style="color:#111827">${escapeHtml(d)}</strong>` : escapeHtml(d)}</td></tr>`).join("\n")}
</table>
</td></tr>`
    : "";
  const button = url
    ? `<tr><td align="center" style="padding:20px 32px 8px">
<a href="${escapeHtml(url)}" style="background:${PURPLE};color:#FFFFFF;font-size:15px;font-weight:bold;padding:12px 32px;border-radius:8px;text-decoration:none;display:inline-block;border-bottom:3px solid ${GOLD}">${buttonText}</a>
</td></tr>
<tr><td align="center" style="padding:8px 32px 0;font-size:12px;color:#6B7280;line-height:1.5">ปุ่มกดไม่ได้? คัดลอกลิงก์นี้ไปเปิดในเบราว์เซอร์<br><a href="${escapeHtml(url)}" style="color:${PURPLE};word-break:break-all">${escapeHtml(url)}</a></td></tr>`
    : "";

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F1EEF5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1EEF5;font-family:Tahoma,'Segoe UI',Arial,sans-serif">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E5E1EB">
${logo}
${band}
${greeting}
<tr><td style="padding:${greeting ? "14px" : "26px"} 32px 0">
${result
  ? `<span style="display:inline-block;background:${PURPLE_LIGHT};color:${PURPLE};font-size:12px;font-weight:bold;padding:4px 10px;border-radius:999px;border:1px solid ${GOLD}">${escapeHtml(label)}</span>
<span style="display:inline-block;margin-left:6px;background:${RESULT_BADGE[result].bg};color:${RESULT_BADGE[result].color};font-size:12px;font-weight:bold;padding:4px 10px;border-radius:999px;border:1px solid ${RESULT_BADGE[result].border}">${RESULT_BADGE[result].text}</span>`
  : `<span style="display:inline-block;background:${PURPLE_LIGHT};color:${PURPLE};font-size:12px;font-weight:bold;padding:4px 10px;border-radius:999px;border:1px solid ${GOLD}">${escapeHtml(label)} · รอคุณตรวจ</span>`}
</td></tr>
<tr><td style="padding:12px 32px 14px;font-size:19px;font-weight:bold;color:#111827;line-height:1.45">${escapeHtml(title)}</td></tr>
${infoBox}
${detailBox}
${button}
<tr><td style="padding:28px 32px 24px"><div style="border-top:1px solid #E5E7EB;padding-top:16px;font-size:12px;color:#9CA3AF;line-height:1.5">${FOOTER_TEXT}</div></td></tr>
</table>
</td></tr>
</table>
</body></html>`;
  return { subject, text, html };
}

/** ค่าในคุกกี้ "หน้าที่จะกลับไปหลัง login" — รับเฉพาะ path ภายในระบบ และไม่ใช่หน้า login/auth */
export function safeReturnTo(raw?: string | null): string | null {
  if (!raw) return null;
  let s: string;
  try {
    s = decodeURIComponent(String(raw));
  } catch {
    return null;
  }
  const path = safeInternalLink(s);
  if (!path) return null;
  if (/^\/(login|auth|api)(\/|\?|$)/i.test(path) || path === "/") return null;
  return path;
}
