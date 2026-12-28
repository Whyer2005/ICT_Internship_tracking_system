// =====================================================================
// API: ปฏิทินการฝึกงานของคณะ (SCRUM-181) + คู่มือเตรียมฝึกงาน (SCRUM-187) — /api/calendar ใช้ร่วมทุกบทบาท
// ดู = ทุกคนที่ login · แก้ / นำเข้า / อัปโหลด = เจ้าหน้าที่ฝ่ายฝึกงาน ขณะใช้บทบาทเจ้าหน้าที่
// =====================================================================
import express, { NextFunction, Request, Response } from "express";
import multer from "multer";
import prisma from "../db";
import { isStaffUser } from "../auth/requireStaffOnly";
import { uploadToCloudinary } from "../utils/cloudinary";
import {
  buildCalendarSampleFile,
  calendarMismatches,
  calendarMissingSteps,
  defaultCalendarTerm,
  isCalendarWindow,
  mergeCalendar,
  parseCalendarSheet,
  systemCalendarItems,
  validateCalendarInput,
  withLetterRounds,
  type CalendarInput,
  type CalendarKind,
  type CalendarOwner,
  type CalendarViewItem,
} from "../utils/facultyCalendar";
import { isValidTerm, parseYmd, termSortKey, todayYmdBangkok, ymd } from "../utils/internshipWindowRules";
import { findMajor } from "../utils/majors";
import { audienceFromActiveRole } from "../utils/notificationRules";
import { targetWindowOf } from "../utils/studentPhase";
import { roundCalendarRows } from "../utils/letterRounds";
import { loadTermRounds } from "./letterRoundRoutes";

const router = express.Router();
const GUIDE_KEY = "STUDENT_GUIDE";
const MB = 1024 * 1024;

router.use((req: Request, res: Response, next: NextFunction) => {
  if (!req.session?.user) return res.status(401).json({ success: false, message: "กรุณาเข้าสู่ระบบ" });
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

/** สิทธิ์แก้: ตรวจจากฐานข้อมูลทุกครั้ง ไม่เชื่อค่าใน session */
async function canEditCalendar(req: Request): Promise<boolean> {
  const u = req.session.user!;
  if (audienceFromActiveRole(u.activeRole, u.role) !== "STAFF") return false;
  const user = await prisma.user.findUnique({ where: { id: u.id }, select: { role: true, staff: { select: { isStaff: true } } } });
  return Boolean(user && isStaffUser(user.role, user.staff));
}

async function staffOnly(req: Request, res: Response, next: NextFunction) {
  try {
    if (await canEditCalendar(req)) return next();
    res.status(403).json({ success: false, message: "เฉพาะเจ้าหน้าที่ฝ่ายฝึกงาน (Staff) เท่านั้นที่แก้ปฏิทินและคู่มือได้" });
  } catch (err) {
    console.error("calendar staffOnly error:", err);
    res.status(500).json({ success: false, message: "ตรวจสอบสิทธิ์ไม่สำเร็จ" });
  }
}

const uploadOne = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * MB, files: 1 } }).single("file");
const upload = (req: Request, res: Response, next: NextFunction) =>
  uploadOne(req, res, (err: any) => {
    if (!err) return next();
    res.status(400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "ไฟล์ใหญ่เกิน 10 MB" : "อัปโหลดไฟล์ไม่สำเร็จ" });
  });
const actorOf = (req: Request) => String(req.session.user?.username || req.session.user?.email || "Staff");

const viewOf = (x: { id: number; startDate: Date; endDate: Date | null; title: string; owners: string[]; target: string | null; note: string | null; kind: string }): CalendarViewItem => ({
  id: x.id, start: ymd(x.startDate), end: ymd(x.endDate), title: x.title, owners: x.owners as CalendarOwner[],
  target: x.target || "", note: x.note || "", kind: x.kind as CalendarKind, scope: "",
});
const dataOf = (term: string, x: CalendarInput, actor: string) => ({
  term, startDate: parseYmd(x.start)!, endDate: x.end ? parseYmd(x.end) : null, title: x.title,
  owners: x.owners, target: x.target || null, note: x.note || null, kind: x.kind, updatedBy: actor,
});

router.get("/", async (req: Request, res: Response) => {
  try {
    const u = req.session.user!;
    const isStudent = audienceFromActiveRole(u.activeRole, u.role) === "STUDENT";
    const [allWindows, itemTerms, guide, canEdit, student] = await Promise.all([
      prisma.internshipWindow.findMany({ include: { cohort: { select: { code: true, status: true } } } }),
      prisma.calendarItem.groupBy({ by: ["term"], _max: { startDate: true, endDate: true } }),
      prisma.facultyFile.findUnique({ where: { key: GUIDE_KEY } }),
      canEditCalendar(req),
      isStudent
        ? prisma.student.findUnique({
            where: { userId: u.id },
            select: { studentCode: true, major: true, internshipWindowId: true, coopApplications: { where: { status: "ACCEPTED" }, orderBy: { createdAt: "desc" }, take: 1, select: { windowId: true } } },
          })
        : null,
    ]);
    const windows = allWindows.filter(isCalendarWindow);
    // นิสิต: วันจากรอบของตัวเองเท่านั้น (สาขา/รุ่นอื่นวันอาจต่างกัน จะสับสน)
    const ownId = student?.coopApplications[0]?.windowId ?? student?.internshipWindowId;
    const targetId = student ? ownId ?? targetWindowOf(allWindows, student.studentCode, findMajor(student.major)?.code)?.id : null;
    const own = allWindows.find((w) => w.id === targetId) || null;

    const today = todayYmdBangkok();
    const last = new Map<string, { term: string; lastDay: string; hasItems: boolean }>();
    const touch = (term: string, day: string, hasItems: boolean) => {
      const x = last.get(term) || { term, lastDay: "", hasItems: false };
      last.set(term, { term, lastDay: day > x.lastDay ? day : x.lastDay, hasItems: x.hasItems || hasItems });
    };
    for (const w of windows) touch(w.term, ymd(w.internEndDate) || ymd(w.closeDate), false);
    for (const t of itemTerms) touch(t.term, [ymd(t._max.startDate), ymd(t._max.endDate)].sort()[1], true);
    if (own) touch(own.term, "", false);
    const terms = [...last.values()].sort((a, b) => termSortKey(a.term) - termSortKey(b.term));

    const asked = String(req.query.term || "");
    const term = isValidTerm(asked) ? asked : defaultCalendarTerm(terms, own?.term || "", today);
    const items = term ? (await prisma.calendarItem.findMany({ where: { term }, orderBy: [{ startDate: "asc" }, { id: "asc" }] })).map(viewOf) : [];
    const system = isStudent ? systemCalendarItems(own && own.term === term ? [own] : [], true) : systemCalendarItems(windows.filter((w) => w.term === term));
    // รอบส่งหนังสือของเทอม (SCRUM-140) · โหลดไม่ได้ = ปฏิทินยังต้องเปิดได้
    const rounds = await loadTermRounds([term]).catch((err) => (console.error("load letter rounds error:", err), null));
    res.json({
      success: true,
      today,
      term,
      terms: terms.map((t) => t.term),
      ownTerm: own?.term || "",
      items: withLetterRounds(mergeCalendar(items, system), roundCalendarRows(rounds?.get(term))),
      facultyItems: items.length,
      canEdit,
      mismatches: canEdit ? calendarMismatches(items, system) : [],
      missing: canEdit && term
        ? [...calendarMissingSteps(items, system), ...(rounds && !rounds.has(term) ? ["รอบส่งหนังสือ (ตั้งที่เมนูออกหนังสือ & ใบตอบรับ)"] : [])]
        : [],
      guide: guide ? { url: guide.url, fileName: guide.fileName, uploadedAt: guide.uploadedAt } : null,
    });
  } catch (err) {
    console.error("GET /api/calendar error:", err);
    res.status(500).json({ success: false, message: "โหลดปฏิทินไม่สำเร็จ" });
  }
});

// ---------- รายการ (เจ้าหน้าที่) ----------
router.post("/items", staffOnly, async (req: Request, res: Response) => {
  const v = validateCalendarInput(req.body);
  if ("error" in v) return res.status(400).json({ success: false, message: v.error });
  try {
    await prisma.calendarItem.create({ data: dataOf(v.data.term, v.data, actorOf(req)) });
    res.json({ success: true, message: `เพิ่ม "${v.data.title}" แล้ว` });
  } catch (err) {
    console.error("POST /api/calendar/items error:", err);
    res.status(500).json({ success: false, message: "บันทึกไม่สำเร็จ" });
  }
});

router.put("/items/:id", staffOnly, async (req: Request, res: Response) => {
  const v = validateCalendarInput(req.body);
  if ("error" in v) return res.status(400).json({ success: false, message: v.error });
  try {
    const { count } = await prisma.calendarItem.updateMany({ where: { id: Number(req.params.id) || 0 }, data: dataOf(v.data.term, v.data, actorOf(req)) });
    if (!count) return res.status(404).json({ success: false, message: "ไม่พบรายการนี้ อาจถูกลบไปแล้ว" });
    res.json({ success: true, message: `บันทึก "${v.data.title}" แล้ว` });
  } catch (err) {
    console.error("PUT /api/calendar/items error:", err);
    res.status(500).json({ success: false, message: "บันทึกไม่สำเร็จ" });
  }
});

router.delete("/items/:id", staffOnly, async (req: Request, res: Response) => {
  try {
    const { count } = await prisma.calendarItem.deleteMany({ where: { id: Number(req.params.id) || 0 } });
    if (!count) return res.status(404).json({ success: false, message: "ไม่พบรายการนี้ อาจถูกลบไปแล้ว" });
    res.json({ success: true, message: "ลบรายการแล้ว" });
  } catch (err) {
    console.error("DELETE /api/calendar/items error:", err);
    res.status(500).json({ success: false, message: "ลบไม่สำเร็จ" });
  }
});

// ---------- นำเข้า Excel (พรีวิวก่อน แล้วค่อยบันทึก) ----------
router.get("/import-template", staffOnly, (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", 'attachment; filename="calendar_template.xlsx"');
  res.send(buildCalendarSampleFile());
});

const keyOf = (x: { start: string; end: string; title: string }) => `${x.start}|${x.end}|${x.title}`;

/** อ่านไฟล์ + แยกรายการที่มีอยู่แล้วในเทอมนี้ */
async function planImport(req: Request) {
  const term = String(req.body?.term || "");
  if (!isValidTerm(term)) throw new Error("กรุณาเลือกเทอมที่ออกฝึก");
  if (!req.file?.buffer) throw new Error("กรุณาเลือกไฟล์ Excel (.xlsx, .xls) หรือ .csv");
  const { rows, skipped } = parseCalendarSheet(req.file.buffer);
  const existing = (await prisma.calendarItem.findMany({ where: { term } })).map(viewOf);
  const have = new Set(existing.map(keyOf));
  return { term, rows: rows.map((r) => ({ ...r, duplicate: have.has(keyOf(r)) })), skipped, existing: existing.length };
}

router.post("/import-preview", staffOnly, upload, async (req: Request, res: Response) => {
  try {
    res.json({ success: true, ...(await planImport(req)) });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err?.message || "อ่านไฟล์ไม่สำเร็จ" });
  }
});

router.post("/import-confirm", staffOnly, upload, async (req: Request, res: Response) => {
  let plan: Awaited<ReturnType<typeof planImport>>;
  try {
    plan = await planImport(req);
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err?.message || "อ่านไฟล์ไม่สำเร็จ" });
  }
  try {
    const replace = req.body?.replace === "true";
    const rows = replace ? plan.rows : plan.rows.filter((r) => !r.duplicate);
    const actor = actorOf(req);
    // แทนที่ = ลบของเดิมและใส่ใหม่ในครั้งเดียว ถ้าพลาดของเดิมต้องไม่หาย
    await prisma.$transaction([
      ...(replace ? [prisma.calendarItem.deleteMany({ where: { term: plan.term } })] : []),
      prisma.calendarItem.createMany({ data: rows.map((r) => dataOf(plan.term, r, actor)) }),
    ]);
    res.json({
      success: true,
      message: `นำเข้า ${rows.length} รายการแล้ว` + (replace && plan.existing ? ` (แทนที่ของเดิม ${plan.existing} รายการ)` : "") + (!replace && plan.rows.length > rows.length ? ` · ข้ามรายการที่มีอยู่แล้ว ${plan.rows.length - rows.length}` : ""),
    });
  } catch (err) {
    console.error("POST /api/calendar/import-confirm error:", err);
    res.status(500).json({ success: false, message: "นำเข้าไม่สำเร็จ ข้อมูลเดิมยังอยู่ครบ" });
  }
});

// ---------- คู่มือเตรียมฝึกงาน (PDF 1 ไฟล์ ใช้ทุกสาขา · อัปใหม่ = แทนไฟล์เดิม) ----------
router.post("/guide", staffOnly, upload, async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file?.buffer) return res.status(400).json({ success: false, message: "กรุณาเลือกไฟล์ PDF" });
    if (file.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") return res.status(400).json({ success: false, message: "รองรับเฉพาะไฟล์ PDF" });
    // multer อ่านชื่อไฟล์เป็น latin1 → แปลงกลับเป็นภาษาไทย
    const fileName = Buffer.from(file.originalname, "latin1").toString("utf8").slice(0, 200);
    const url = await uploadToCloudinary(file.buffer, "student_guide.pdf", "faculty");
    const data = { url, fileName, uploadedBy: actorOf(req), uploadedAt: new Date() };
    await prisma.facultyFile.upsert({ where: { key: GUIDE_KEY }, create: { key: GUIDE_KEY, ...data }, update: data });
    res.json({ success: true, message: `อัปโหลด "${fileName}" แล้ว นิสิตเปิดดูได้เลย` });
  } catch (err) {
    console.error("POST /api/calendar/guide error:", err);
    res.status(500).json({ success: false, message: "อัปโหลดคู่มือไม่สำเร็จ" });
  }
});

router.delete("/guide", staffOnly, async (_req: Request, res: Response) => {
  try {
    await prisma.facultyFile.deleteMany({ where: { key: GUIDE_KEY } });
    res.json({ success: true, message: "นำคู่มือออกแล้ว นิสิตจะไม่เห็นปุ่มคู่มือ" });
  } catch (err) {
    console.error("DELETE /api/calendar/guide error:", err);
    res.status(500).json({ success: false, message: "นำคู่มือออกไม่สำเร็จ" });
  }
});

export default router;
