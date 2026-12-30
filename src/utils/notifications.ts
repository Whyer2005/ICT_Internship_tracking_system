import { Prisma } from "@prisma/client";
import prisma from "../db";
import { ADVISOR_LINKS } from "./studentAdvisors";
import { ICT_MAJORS } from "./majors";
import {
  NotificationAudience,
  NotificationCategory,
  NotificationInput,
  NotificationPayload,
  NotificationReadFilter,
  normalizeNotification,
} from "./notificationRules";
import fs from "fs";
import path from "path";
import { appBaseUrl, buildNotificationEmail, EmailStudentInfo, shouldEmailNotification } from "./notificationEmail";
import { isMailConfigured, MailAttachment, MailMessage, sendMails } from "./mailer";
import { isDemoStudentEmail } from "./demoAccounts";

// =====================================================================
// ระบบแจ้งเตือน — สร้าง/อ่าน/อ่านแล้ว
// ทุกฟังก์ชันสร้างแจ้งเตือน "ไม่ throw": ถ้าบันทึกไม่สำเร็จแค่ log ไว้ เพื่อไม่ให้ action หลัก (อนุมัติ, ออกหนังสือ ฯลฯ) ล้มตาม
// =====================================================================

type StudentLite = { id: number; studentCode: string; nameTh: string };

/** บันทึกแจ้งเตือนหลายรายการ (ข้ามรายการที่ dedupeKey ซ้ำ) — คืนจำนวนที่บันทึกได้ */
export async function createNotifications(inputs: NotificationInput[]): Promise<number> {
  const rows = inputs.map(normalizeNotification).filter((r): r is NonNullable<typeof r> => r !== null);
  if (rows.length === 0) return 0;
  try {
    const result = await prisma.notification.createMany({ data: rows, skipDuplicates: true });
    return result.count;
  } catch (err) {
    console.error("createNotifications error:", err);
    return 0;
  }
}

/**
 * ส่งอีเมลให้แจ้งเตือนประเภท "นิสิตส่งเรื่องใหม่รอตรวจ" (ดู EMAIL_NOTIFICATION_TYPES) ไปยังอีเมลของผู้รับ
 * รอให้ส่งเสร็จก่อนตอบกลับ (บน Vercel งานค้างหลังตอบกลับอาจถูกตัด) · ไม่ throw
 */
const LOGO_FILE = path.join(process.cwd(), "public", "img", "logo_login.png");
const LOGO_CID = "ict-logo";

/** โลโก้ มพ. + ICT: แนบในอีเมล (cid) ถ้าอ่านไฟล์ได้ · ไม่งั้นใช้ URL สาธารณะของระบบ (ใช้ไม่ได้กับ localhost) */
function emailLogo(base: string | null): { src: string | null; attachment: MailAttachment | null } {
  if (fs.existsSync(LOGO_FILE)) {
    return { src: `cid:${LOGO_CID}`, attachment: { filename: "logo.png", path: LOGO_FILE, cid: LOGO_CID } };
  }
  if (base && !/\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base)) return { src: `${base}/img/logo_login.png`, attachment: null };
  return { src: null, attachment: null };
}

export async function emailNotifications(
  inputs: NotificationInput[],
  /** นิสิตเจ้าของเรื่องของแต่ละ input (index ตรงกับ inputs) */
  students: (EmailStudentInfo | null | undefined)[] = []
): Promise<number> {
  try {
    if (!isMailConfigured()) return 0;
    const targets = inputs
      .map((input, i) => ({ input, student: students[i] || null }))
      .filter((t) => shouldEmailNotification(t.input));
    if (targets.length === 0) return 0;
    const users = await prisma.user.findMany({
      where: { id: { in: [...new Set(targets.map((t) => t.input.userId))] } },
      select: { id: true, email: true, username: true, staff: { select: { name: true } }, student: { select: { nameTh: true } } },
    });
    const userOf = new Map(users.map((u) => [u.id, u]));
    const base = appBaseUrl();
    const logo = emailLogo(base);
    const sentAt = new Date();
    const seen = new Set<string>();
    const messages: MailMessage[] = [];
    for (const { input, student } of targets) {
      const n = normalizeNotification(input);
      const user = userOf.get(input.userId);
      const to = user?.email;
      if (!n || !to || !to.includes("@")) continue;
      if (isDemoStudentEmail(to)) continue; // นิสิตจำลองสำหรับสาธิต — อีเมลสมมติ ห้ามส่งออกไป
      const key = `${to}|${n.type}|${n.entityType}|${n.entityId}`; // คนเดียวได้รับซ้ำจากหลายโรล → ส่งฉบับเดียว
      if (seen.has(key)) continue;
      seen.add(key);
      const mail = buildNotificationEmail(n, base, {
        recipientName: user?.staff?.name || user?.student?.nameTh || user?.username || null,
        student,
        sentAt,
        logoSrc: logo.src,
      });
      messages.push({ to, ...mail, ...(logo.attachment ? { attachments: [logo.attachment] } : {}) });
    }
    const sent = await sendMails(messages);
    console.log(`[email] ${messages.map((m) => `${m.to} (${m.subject.slice(0, 60)})`).join(", ")} → ส่งสำเร็จ ${sent}/${messages.length}`);
    return sent;
  } catch (err) {
    console.error("emailNotifications error:", err);
    return 0;
  }
}

export async function notify(input: NotificationInput): Promise<number> {
  return createNotifications([input]);
}

async function studentsLite(studentIds: number[]) {
  const ids = [...new Set(studentIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (ids.length === 0) return [];
  return prisma.student.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      userId: true,
      studentCode: true,
      nameTh: true,
      major: true,
      curriculum: true,
      advisors: ADVISOR_LINKS,
    },
  });
}

type Builder = NotificationPayload | ((s: StudentLite) => NotificationPayload | null);
// ใส่สาขาของนิสิตให้อัตโนมัติ (payload ระบุ major เองได้)
const build = (b: Builder, s: StudentLite & { major?: string | null; curriculum?: string | null }): NotificationPayload | null => {
  const p = typeof b === "function" ? b(s) : b;
  return p ? { major: s.major || s.curriculum || null, ...p } : null;
};

/** แจ้งนิสิต (ตาม Student.id) */
export async function notifyStudents(studentIds: number[], payload: Builder): Promise<number> {
  try {
    const students = await studentsLite(studentIds);
    const inputs: NotificationInput[] = [];
    for (const s of students) {
      const p = build(payload, s);
      if (p) inputs.push({ ...p, userId: s.userId, audience: "STUDENT" });
    }
    const count = await createNotifications(inputs);
    await emailNotifications(inputs); // ผลผ่าน / ไม่ผ่าน → อีเมลนิสิต (ประเภทอื่นถูกกรองออกใน shouldEmailNotification)
    return count;
  } catch (err) {
    console.error("notifyStudents error:", err);
    return 0;
  }
}

const emailStudent = (s: StudentLite & { major?: string | null; curriculum?: string | null }): EmailStudentInfo => ({
  nameTh: s.nameTh,
  studentCode: s.studentCode,
  major: s.major || s.curriculum || null,
});

/** แจ้งอาจารย์ที่ปรึกษาทุกคนของนิสิตแต่ละคน (ใครก็ตรวจได้ · SCRUM-149) */
export async function notifyAdvisorsOfStudents(studentIds: number[], payload: Builder): Promise<number> {
  try {
    const students = await studentsLite(studentIds);
    const inputs: NotificationInput[] = [];
    const owners: EmailStudentInfo[] = [];
    for (const s of students) {
      if (!s.advisors.length) continue;
      const p = build(payload, s);
      if (!p) continue;
      for (const a of s.advisors) {
        inputs.push({ ...p, userId: a.staff.userId, audience: "ADVISOR" });
        owners.push(emailStudent(s));
      }
    }
    const count = await createNotifications(inputs);
    await emailNotifications(inputs, owners);
    return count;
  } catch (err) {
    console.error("notifyAdvisorsOfStudents error:", err);
    return 0;
  }
}

/** แจ้งอาจารย์ที่ปรึกษาโดยตรง (ตาม Staff.id) */
export async function notifyAdvisorStaff(staffId: number, payload: NotificationPayload): Promise<number> {
  try {
    const staff = await prisma.staff.findUnique({ where: { id: staffId }, select: { userId: true } });
    if (!staff) return 0;
    return createNotifications([{ ...payload, userId: staff.userId, audience: "ADVISOR" }]);
  } catch (err) {
    console.error("notifyAdvisorStaff error:", err);
    return 0;
  }
}

/** userId ของทุกคนที่มีโรลนี้ (อาจารย์รายวิชา / เจ้าหน้าที่) พร้อมสาขาที่ดูแล */
async function roleHolders(audience: "COURSE_ADMIN" | "STAFF") {
  const users = await prisma.user.findMany({
    where:
      audience === "COURSE_ADMIN"
        ? { OR: [{ role: "ADMIN" }, { staff: { isCourseAdmin: true } }] }
        : { OR: [{ role: "STAFF" }, { staff: { isStaff: true } }] },
    select: { id: true, staff: { select: { department: true } } },
  });
  return users.map((u) => ({ userId: u.id, department: u.staff?.department?.trim() || null }));
}

/** แจ้งเจ้าหน้าที่คณะทุกคน */
export async function notifyStaffUsers(payload: NotificationPayload, aboutStudentId?: number): Promise<number> {
  try {
    // เรื่องของนิสิตคนเดียว → เก็บสาขาไว้กรองในหน้าการแจ้งเตือน
    const [holders, about] = await Promise.all([
      roleHolders("STAFF"),
      aboutStudentId ? prisma.student.findUnique({ where: { id: aboutStudentId }, select: { major: true, curriculum: true } }) : null,
    ]);
    const p: NotificationPayload = { major: about?.major || about?.curriculum || null, ...payload };
    return createNotifications(holders.map((h) => ({ ...p, userId: h.userId, audience: "STAFF" })));
  } catch (err) {
    console.error("notifyStaffUsers error:", err);
    return 0;
  }
}

/**
 * แจ้งอาจารย์รายวิชาที่ดูแลนิสิตคนนี้
 * - อาจารย์ที่ไม่ได้ระบุสาขา = ดูแลทั้งคณะ → ได้รับทุกเรื่อง
 * - อาจารย์ที่ระบุสาขา → ได้รับเฉพาะนิสิตที่ major/curriculum มีชื่อสาขานั้น (กติกาเดียวกับ filterStudentsByScope)
 */
export async function notifyCourseAdminsForStudents(studentIds: number[], payload: Builder): Promise<number> {
  try {
    const [students, holders] = await Promise.all([studentsLite(studentIds), roleHolders("COURSE_ADMIN")]);
    const inputs: NotificationInput[] = [];
    const owners: EmailStudentInfo[] = [];
    for (const s of students) {
      const p = build(payload, s);
      if (!p) continue;
      const majorText = `${s.major || ""} ${s.curriculum || ""}`.toLowerCase();
      for (const h of holders) {
        if (h.department && !majorText.includes(h.department.toLowerCase())) continue;
        inputs.push({ ...p, userId: h.userId, audience: "COURSE_ADMIN" });
        owners.push(emailStudent(s));
      }
    }
    const count = await createNotifications(inputs);
    await emailNotifications(inputs, owners);
    return count;
  } catch (err) {
    console.error("notifyCourseAdminsForStudents error:", err);
    return 0;
  }
}

// ---------------------------------------------------------------------
// อ่านแจ้งเตือนของผู้ใช้ (กรองด้วย userId + audience จาก session เท่านั้น)
// ---------------------------------------------------------------------

export interface ListOptions {
  status?: NotificationReadFilter;
  category?: NotificationCategory | null;
  search?: string | null;
  major?: string | null;
  page?: number;
  pageSize?: number;
}

export async function listNotifications(userId: number, audience: NotificationAudience, opts: ListOptions = {}) {
  const pageSize = Math.min(Math.max(Number(opts.pageSize) || 20, 1), 50);
  const page = Math.max(Number(opts.page) || 1, 1);
  // ตัวกรองหมวด + คำค้น (ใช้นับยอดในแท็บด้วย) → แล้วค่อยกรองสถานะการอ่าน
  const filtered: Prisma.NotificationWhereInput = {
    recipientUserId: userId,
    audience,
    ...(opts.category ? { category: opts.category } : {}),
    ...(opts.major ? { major: opts.major } : {}),
    ...(opts.search
      ? {
          OR: [
            { title: { contains: opts.search, mode: "insensitive" } },
            { message: { contains: opts.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const readWhere = { all: {}, unread: { readAt: null }, read: { readAt: { not: null } } }[opts.status || "all"];
  const where = { ...filtered, ...readWhere };
  const [items, total, filteredAll, filteredUnread, unread, byCategory] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        type: true,
        category: true,
        priority: true,
        title: true,
        message: true,
        link: true,
        readAt: true,
        createdAt: true,
      },
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: filtered }),
    prisma.notification.count({ where: { ...filtered, readAt: null } }),
    prisma.notification.count({ where: { recipientUserId: userId, audience, readAt: null } }),
    prisma.notification.groupBy({
      by: ["category"],
      where: { recipientUserId: userId, audience },
      _count: { _all: true },
    }),
  ]);
  const categoryCounts: Record<string, number> = {};
  for (const row of byCategory) categoryCounts[row.category] = row._count._all;
  // tabCounts = ยอดตามตัวกรองหมวด/คำค้นปัจจุบัน (โชว์บนแท็บ) · unread = ยอดยังไม่อ่านทั้งหมดของโรล (โชว์บนกระดิ่ง)
  const tabCounts = { all: filteredAll, unread: filteredUnread, read: filteredAll - filteredUnread };
  return { items, total, unread, tabCounts, page, pageSize, hasMore: page * pageSize < total, categoryCounts };
}

/** สาขาที่มีในแจ้งเตือนของผู้ใช้ (ตัวเลือก "ทุกสาขา") เรียงตามลำดับสาขาของคณะ */
export async function listNotificationMajors(userId: number, audience: NotificationAudience) {
  const rows = await prisma.notification.groupBy({
    by: ["major"],
    where: { recipientUserId: userId, audience, major: { not: null } },
    _count: { _all: true },
  });
  const order = (name: string) => {
    const i = ICT_MAJORS.findIndex((m) => m.name === name);
    return i < 0 ? ICT_MAJORS.length : i;
  };
  return rows
    .map((r) => ({ name: r.major as string, count: r._count._all }))
    .sort((a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name, "th"));
}

export async function countUnread(userId: number, audience: NotificationAudience): Promise<number> {
  return prisma.notification.count({ where: { recipientUserId: userId, audience, readAt: null } });
}

/** ยอดยังไม่อ่านของทุกโรล (โชว์จุดแดงบนปุ่มสลับโรล) */
export async function countUnreadByAudience(userId: number): Promise<Record<string, number>> {
  const rows = await prisma.notification.groupBy({
    by: ["audience"],
    where: { recipientUserId: userId, readAt: null },
    _count: { _all: true },
  });
  const out: Record<string, number> = {};
  for (const r of rows) out[r.audience] = r._count._all;
  return out;
}

export async function markRead(userId: number, audience: NotificationAudience, id: number): Promise<boolean> {
  const result = await prisma.notification.updateMany({
    where: { id, recipientUserId: userId, audience, readAt: null },
    data: { readAt: new Date() },
  });
  return result.count > 0;
}

export async function markAllRead(userId: number, audience: NotificationAudience): Promise<number> {
  const result = await prisma.notification.updateMany({
    where: { recipientUserId: userId, audience, readAt: null },
    data: { readAt: new Date() },
  });
  return result.count;
}

// ---------------------------------------------------------------------
// เตือนกำหนดการของนิสิต (สร้างตอนนิสิตเปิดดูแจ้งเตือน เพราะระบบไม่มี cron)
// - รอบยื่นบริษัทเปิดแล้ว (ครั้งเดียวต่อรอบ)
// - ใกล้ปิดรอบ: เหลือ ≤7 / ≤3 / ≤1 วัน (ครั้งเดียวต่อช่วง)
// ตรวจไม่เกินทุก 10 นาทีต่อคน (เก็บในหน่วยความจำของ instance)
// ---------------------------------------------------------------------

const DEADLINE_CHECK_INTERVAL_MS = 10 * 60 * 1000;
const lastDeadlineCheck = new Map<number, number>();

async function silentCompanyOfStudent(studentId: number) {
  const [{ loadSuperAdminState }, { silentCompanyOf }, { chosenCompanyId, focusInternshipCompany }, { todayYmdBangkok }] = await Promise.all([
    import("./superAdminStore"),
    import("./silentCompany"),
    import("./multiCompany"),
    import("./internshipWindowRules"),
  ]);
  const state = await loadSuperAdminState();
  const wf = state.docWorkflowMap[String(studentId)];
  if (!wf?.requestLetterIssued || wf.dispatchLetterIssued) return null;
  const companies = await prisma.company.findMany({ where: { studentId }, include: { submission: { select: { status: true, interviewAt: true } } } });
  return silentCompanyOf(focusInternshipCompany(companies, chosenCompanyId(state.companyChoiceByStudent, studentId, companies)), wf, todayYmdBangkok());
}

export async function ensureStudentDeadlineReminders(userId: number): Promise<void> {
  const now = Date.now();
  if (now - (lastDeadlineCheck.get(userId) || 0) < DEADLINE_CHECK_INTERVAL_MS) return;
  // ล้างรายการที่หมดอายุแล้ว กัน Map โตไม่จำกัดบน instance ที่รันนาน
  if (lastDeadlineCheck.size > 5000) {
    for (const [k, t] of lastDeadlineCheck) if (now - t >= DEADLINE_CHECK_INTERVAL_MS) lastDeadlineCheck.delete(k);
  }
  lastDeadlineCheck.set(userId, now);
  try {
    const student = await prisma.student.findUnique({
      where: { userId },
      select: { id: true, studentCode: true, major: true, internshipType: true, stage: true, isDropped: true, placement: { select: { id: true } } },
    });
    if (!student || student.isDropped) return;

    const { getStudentWindowEligibility, windowDisplayLabel } = await import("./internshipWindows");
    const { daysUntil, deadlineReminderBucket } = await import("./notificationRules");
    const inputs: NotificationInput[] = [];

    // วันสุดท้ายส่งแบบตอบรับ (BR-26) — ขั้นยื่น Checklist เตือนด้วยการปิดรอบด้านล่าง
    // เตือน 7/3/1 วันก่อนครบกำหนด + เตือนครั้งเดียวเมื่อเลยกำหนด · ขั้นที่ทำเสร็จแล้วไม่เตือน
    const { getStudentStepDeadlines } = await import("./studentStepDeadlines");
    // ล้มเหลว → ข้ามเฉพาะ Deadline รายขั้นตอน ยังเตือนเรื่องรอบยื่นด้านล่างได้ตามเดิม
    const sd = await getStudentStepDeadlines(student.id).catch((e) => {
      console.error("getStudentStepDeadlines error:", e);
      return { window: null, steps: [] as Awaited<ReturnType<typeof getStudentStepDeadlines>>["steps"] };
    });
    for (const st of sd.steps) {
      if (st.key === "checklist" || st.done || !sd.window) continue;
      const dateText = new Date(`${st.date}T00:00:00Z`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
      const base = {
        userId,
        audience: "STUDENT" as const,
        category: "deadline" as const,
        link: "/status-all",
        entityType: "InternshipWindow",
        entityId: sd.window.id,
      };
      if (st.overdue) {
        inputs.push({
          ...base,
          type: "STEP_OVERDUE",
          priority: "HIGH",
          title: `เลยกำหนด${st.label}แล้ว`,
          message: `กำหนด${st.label}ของรอบ ${sd.window.label} คือ ${dateText} — ${st.contactText ? `ส่งเองไม่ได้แล้ว ${st.contactText}` : "กรุณาแก้และส่งใหม่โดยเร็ว"}`,
          dedupeKey: `step-overdue:${sd.window.id}:${st.key}:${st.date}`,
        });
        continue;
      }
      // วันครบกำหนดแยก bucket จาก 1 วันก่อน — ไม่งั้นข้อความ "วันนี้วันสุดท้าย" ถูก dedupe ทิ้ง
      const bucket = st.daysLeft === 0 ? "0d" : deadlineReminderBucket(st.daysLeft);
      if (!bucket) continue;
      inputs.push({
        ...base,
        type: "STEP_DEADLINE",
        priority: st.daysLeft <= 3 ? "HIGH" : "NORMAL",
        title: st.daysLeft === 0 ? `วันนี้วันสุดท้ายของการ${st.label}` : `อีก ${st.daysLeft} วันครบกำหนด${st.label}`,
        message: `กำหนด${st.label}ของรอบ ${sd.window.label}: ภายใน ${dateText}`,
        dedupeKey: `step-deadline:${sd.window.id}:${st.key}:${st.date}:${bucket}`,
      });
    }

    // บริษัทเงียบครบ 2 สัปดาห์ → บอกว่าเลือกหาที่ใหม่หรือรอต่อได้ (SCRUM-138 · ครั้งเดียวต่อหนังสือ)
    const silent = await silentCompanyOfStudent(student.id).catch((e) => (console.error("silentCompanyOfStudent error:", e), null));
    if (silent?.due && !silent.waitedAt) {
      inputs.push({
        userId,
        audience: "STUDENT",
        type: "COMPANY_SILENT",
        category: "document",
        priority: "HIGH",
        title: `${silent.companyName} ยังไม่ตอบมา ${silent.days} วัน`,
        message: "เลือกได้ว่าจะหาที่ใหม่หรือรอต่อ ในการ์ดเอกสารราชการ หน้าสถานะการยื่น",
        link: "/status-all?tab=submission",
        entityType: "DocWorkflow",
        entityId: student.id,
        dedupeKey: `company-silent:${student.id}:${silent.since}`,
      });
    }

    // พร้อมฝึกงานแล้ว / ยื่นสถานที่ฝึกงานแล้ว → ไม่ต้องเตือนเรื่องรอบยื่น
    const openWindows =
      student.stage === "READY" || student.placement ? [] : (await getStudentWindowEligibility(student)).openWindows;
    for (const w of openWindows) {
      const label = windowDisplayLabel(w);
      const closeText = w.closeDate
        ? w.closeDate.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
        : null;
      inputs.push({
        userId,
        audience: "STUDENT",
        type: "WINDOW_OPEN",
        category: "deadline",
        title: `เปิดรอบยื่นสถานประกอบการ ${label} แล้ว`,
        message: closeText ? `ยื่นข้อมูลบริษัทและ Checklist ได้ถึง ${closeText}` : "ยื่นข้อมูลบริษัทและ Checklist ได้แล้ว",
        link: "/status-all",
        entityType: "InternshipWindow",
        entityId: w.id,
        dedupeKey: `window-open:${w.id}`,
      });
      if (!w.closeDate) continue;
      const left = daysUntil(w.closeDate, new Date());
      const bucket = deadlineReminderBucket(left);
      if (!bucket) continue;
      inputs.push({
        userId,
        audience: "STUDENT",
        type: "WINDOW_CLOSING",
        category: "deadline",
        priority: left <= 3 ? "HIGH" : "NORMAL",
        title: left === 0 ? `วันนี้วันสุดท้ายของรอบ ${label}` : `อีก ${left} วันจะปิดรอบยื่น ${label}`,
        message: `ปิดรับ ${closeText} — ยื่นข้อมูลบริษัทและ Checklist ให้เรียบร้อยก่อนปิดรอบ`,
        link: "/status-all",
        entityType: "InternshipWindow",
        entityId: w.id,
        dedupeKey: `window-closing:${w.id}:${bucket}`,
      });
    }
    await createNotifications(inputs);
  } catch (err) {
    console.error("ensureStudentDeadlineReminders error:", err);
    // ล้มเหลว → ให้ลองใหม่ได้ในคำขอถัดไป (ไม่ต้องรอ 10 นาที)
    lastDeadlineCheck.delete(userId);
  }
}

// ---------------------------------------------------------------------
// สรุปงานรอตรวจประจำสัปดาห์ — ทุกวันศุกร์ (แจ้งในระบบ + อีเมล)
// - อาจารย์รายวิชา: ชั่วโมงอบรมที่ยังรอตรวจ (เฉพาะสาขาที่ดูแล · ไม่ระบุสาขา = ทั้งคณะ)
// - อาจารย์ที่ปรึกษา: CV ของนิสิตในความดูแลที่ยังไม่มีคอมเมนต์หลังไฟล์ล่าสุด
// - ไม่มีงานค้าง = ไม่แจ้ง · คนละสัปดาห์ = คนละ dedupeKey → ได้ 1 ครั้ง/คน/หมวด/สัปดาห์
// ตัวเรียก: Vercel Cron (GET /api/notifications/cron/weekly-review · vercel.json)
//          + สำรองตอนอาจารย์เปิดดูแจ้งเตือนในวันศุกร์ (ensureWeeklyReviewReminders)
// ---------------------------------------------------------------------

export async function sendWeeklyReviewReminders(now: Date = new Date()): Promise<{ day: string | null; created: number; emailed: number }> {
  const { weeklyReviewDay, weeklyReviewPayload } = await import("./notificationRules");
  const { cvState } = await import("./cvReview");
  const day = weeklyReviewDay(now);
  if (!day) return { day: null, created: 0, emailed: 0 };

  const inputs: NotificationInput[] = [];

  // 1) อาจารย์รายวิชา — ชั่วโมงอบรมรอตรวจ
  const [pendingTrainings, holders] = await Promise.all([
    prisma.trainingRecord.findMany({
      where: { status: "PENDING", student: { isDropped: false } },
      select: { studentId: true, student: { select: { major: true, curriculum: true } } },
    }),
    roleHolders("COURSE_ADMIN"),
  ]);
  for (const h of holders) {
    const dept = h.department?.toLowerCase() || null;
    const mine = pendingTrainings.filter(
      (t) => !dept || `${t.student.major || ""} ${t.student.curriculum || ""}`.toLowerCase().includes(dept)
    );
    if (mine.length === 0) continue;
    const students = new Set(mine.map((t) => t.studentId)).size;
    inputs.push({ ...weeklyReviewPayload("training", mine.length, students, day), userId: h.userId, audience: "COURSE_ADMIN" });
  }

  // 2) อาจารย์ที่ปรึกษา — CV รอคอมเมนต์
  const withCv = await prisma.student.findMany({
    where: { isDropped: false, advisorId: { not: null }, cv: { isNot: null } },
    select: {
      advisors: ADVISOR_LINKS,
      cv: { select: { fileUrl: true, uploadedAt: true, lastCommentAt: true } },
    },
  });
  const waitingByAdvisor = new Map<number, number>();
  for (const s of withCv) {
    if (cvState(s.cv) !== "WAITING") continue;
    for (const a of s.advisors) waitingByAdvisor.set(a.staff.userId, (waitingByAdvisor.get(a.staff.userId) || 0) + 1);
  }
  for (const [userId, count] of waitingByAdvisor) {
    inputs.push({ ...weeklyReviewPayload("cv", count, count, day), userId, audience: "ADVISOR" });
  }

  // บันทึกทีละรายการ: แถวที่ dedupeKey ชนแล้ว (ส่งไปแล้วสัปดาห์นี้) ข้าม · ส่งอีเมลเฉพาะที่บันทึกใหม่ได้ กันอีเมลซ้ำ
  const fresh: NotificationInput[] = [];
  for (const input of inputs) {
    const row = normalizeNotification(input);
    if (!row) continue;
    try {
      await prisma.notification.create({ data: row });
      fresh.push(input);
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) {
        console.error("sendWeeklyReviewReminders create error:", err);
      }
    }
  }
  const emailed = fresh.length > 0 ? await emailNotifications(fresh) : 0;
  if (fresh.length > 0) console.log(`[weekly-review] ${day}: แจ้งใหม่ ${fresh.length} รายการ · อีเมล ${emailed}`);
  return { day, created: fresh.length, emailed };
}

const WEEKLY_CHECK_INTERVAL_MS = 10 * 60 * 1000;
let lastWeeklyCheck = 0;

/** สำรองกรณี Cron ไม่ทำงาน: เรียกตอนอาจารย์เปิดดูแจ้งเตือน — ทำงานเฉพาะวันศุกร์ · ไม่เกินทุก 10 นาที/instance · ไม่ throw */
export async function ensureWeeklyReviewReminders(): Promise<void> {
  const now = Date.now();
  if (now - lastWeeklyCheck < WEEKLY_CHECK_INTERVAL_MS) return;
  lastWeeklyCheck = now;
  try {
    await sendWeeklyReviewReminders(new Date(now));
  } catch (err) {
    console.error("ensureWeeklyReviewReminders error:", err);
  }
}
