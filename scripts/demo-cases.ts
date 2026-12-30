/**
 * ข้อมูลสาธิต: นิสิตจำลอง 16 คน ค้างอยู่คนละขั้นตอน ให้อาจารย์ที่ปรึกษา / อาจารย์ประจำวิชา / เจ้าหน้าที่กดต่อได้
 *
 *   npm run demo:seed    สร้าง (รันซ้ำ = ล้างของเดิมแล้วเริ่มใหม่จากจุดตั้งต้น)
 *   npm run demo:clear   ลบข้อมูลสาธิตทั้งหมด คืนบัญชีเป็นสภาพเดิม
 *
 * - แตะเฉพาะนิสิตใน DEMO_STUDENT_CODES และบริษัทที่ชื่อขึ้นต้นด้วย COMPANY_PREFIX
 * - เดินผ่าน API จริง (ยื่น Checklist → อนุมัติ → ออกหนังสือ ...) ข้อมูลจึงตรงกับที่ผู้ใช้กดเอง
 * - ไม่ส่งอีเมล · แจ้งเตือนในระบบส่งถึงเฉพาะอาจารย์ที่ปรึกษา 2 คนที่ใช้สาธิต และนิสิตจำลอง
 * - สถานะหนังสืออยู่ในตาราง AppState ของฐานข้อมูลที่ใช้ร่วมกัน (ทุกเครื่องเห็นเหมือนกัน)
 */
import express from "express";
import { readFileSync } from "fs";
import path from "path";
import prisma from "../src/db";
import adminRouter from "../src/api/adminRoutes";
import advisorRouter from "../src/api/advisorRoutes";
import { changeStudentAdvisors, clearStudentAdvisors } from "../src/utils/studentAdvisorsDb";
import studentRouter from "../src/api/studentRoutes";
import { analyzeAcceptanceForm } from "../src/utils/acceptanceOcr";
import { cloudinary } from "../src/utils/cloudinary";
import { DEMO_STUDENT_CODES } from "../src/utils/demoAccounts";
import { loadSuperAdminState, saveSuperAdminState } from "../src/utils/superAdminStore";

/** Staff.id ที่ใช้สาธิต: ที่ปรึกษาอย่างเดียว / ที่ปรึกษา + อาจารย์ประจำวิชา */
const ADVISOR_ONLY = 3;
const ADVISOR_AND_COURSE = 10;
const COMPANY_PREFIX = "บริษัท เดโม่ ";
const ADDRESS_PREFIX = "ที่อยู่ตัวอย่าง ";
const DEMO_ORGANIZER = "หน่วยงานตัวอย่าง (สาธิต)";
/** ข้อมูลของนิสิตจำลองที่เกิดตั้งแต่เวลานี้ = มาจากการสาธิต (ก่อนหน้านี้เป็นข้อมูลเดิม ห้ามลบ) */
const DEMO_SINCE = new Date("2026-12-24T00:00:00+07:00");
const TERM = "2/2569"; // รอบออกฝึกที่เปิดยื่นอยู่

type Stage =
  | "PREPARE" // ส่ง CV + ชั่วโมงอบรมแล้ว รอตรวจ
  | "UP23_FAILED" // ติดวิชา รอที่ปรึกษาพิจารณา
  | "CHECKLIST" // ยื่น Checklist รอที่ปรึกษา
  | "READY_REQUEST" // Checklist ผ่าน รอเจ้าหน้าที่ออกหนังสือขอความอนุเคราะห์
  | "WAIT_COMPANY" // ออกหนังสือแล้ว รอบริษัทตอบ
  | "ACCEPT_ADVISOR" // ส่งแบบตอบรับแล้ว รอที่ปรึกษา
  | "ACCEPT_STAFF" // ที่ปรึกษาอนุมัติแบบตอบรับ รอเจ้าหน้าที่ยืนยัน
  | "READY_DISPATCH" // บริษัทรับแล้ว รอออกหนังสือส่งตัว
  | "HOURS_SHORT" // บริษัทรับแล้ว แต่ชั่วโมงอบรมไม่ครบ
  | "DISPATCHED"; // ได้หนังสือส่งตัวแล้ว
const ORDER: Stage[] = ["CHECKLIST", "READY_REQUEST", "WAIT_COMPANY", "ACCEPT_ADVISOR", "ACCEPT_STAFF", "READY_DISPATCH", "DISPATCHED"];
const reached = (s: Stage, at: Stage) => ORDER.indexOf(s === "HOURS_SHORT" ? "READY_DISPATCH" : s) >= ORDER.indexOf(at);

interface DemoCase { code: string; advisor: number; stage: Stage; company?: string }
const CASES: DemoCase[] = [
  { code: "68010123", advisor: ADVISOR_ONLY, stage: "PREPARE" },
  { code: "68010245", advisor: ADVISOR_ONLY, stage: "UP23_FAILED" },
  { code: "67901003", advisor: ADVISOR_ONLY, stage: "CHECKLIST", company: "ดิจิทัล จำกัด" },
  { code: "67901007", advisor: ADVISOR_ONLY, stage: "READY_REQUEST", company: "ซอฟต์เทค จำกัด" },
  { code: "65901001", advisor: ADVISOR_ONLY, stage: "WAIT_COMPANY", company: "คลาวด์ จำกัด" },
  { code: "66901002", advisor: ADVISOR_ONLY, stage: "ACCEPT_ADVISOR", company: "คลาวด์ จำกัด" },
  { code: "65901005", advisor: ADVISOR_ONLY, stage: "ACCEPT_STAFF", company: "แอปพลิเคชัน จำกัด" },
  { code: "66901006", advisor: ADVISOR_ONLY, stage: "READY_DISPATCH", company: "เฮลท์เทค จำกัด" },
  { code: "68010318", advisor: ADVISOR_AND_COURSE, stage: "PREPARE" },
  { code: "68010457", advisor: ADVISOR_AND_COURSE, stage: "UP23_FAILED" },
  { code: "67901011", advisor: ADVISOR_AND_COURSE, stage: "CHECKLIST", company: "โลจิสติกส์ จำกัด" },
  { code: "67901015", advisor: ADVISOR_AND_COURSE, stage: "READY_REQUEST", company: "ซอฟต์เทค จำกัด" },
  { code: "65901009", advisor: ADVISOR_AND_COURSE, stage: "ACCEPT_ADVISOR", company: "แอปพลิเคชัน จำกัด" },
  { code: "66901010", advisor: ADVISOR_AND_COURSE, stage: "ACCEPT_STAFF", company: "ดาต้า จำกัด" },
  { code: "65901013", advisor: ADVISOR_AND_COURSE, stage: "HOURS_SHORT", company: "ฟินเทค จำกัด" },
  { code: "66901014", advisor: ADVISOR_AND_COURSE, stage: "DISPATCHED", company: "สตูดิโอ จำกัด" },
];

/** จังหวัด + อยู่ในฐานข้อมูลบริษัทกลางแล้วหรือไม่ (false = บริษัทใหม่ รอที่ปรึกษาตรวจชื่อ) */
const COMPANIES: Record<string, { province: string; inMaster: boolean }> = {
  "ดิจิทัล จำกัด": { province: "พะเยา", inMaster: false },
  "ซอฟต์เทค จำกัด": { province: "เชียงใหม่", inMaster: true },
  "คลาวด์ จำกัด": { province: "กรุงเทพมหานคร", inMaster: true },
  "แอปพลิเคชัน จำกัด": { province: "เชียงใหม่", inMaster: true },
  "เฮลท์เทค จำกัด": { province: "ขอนแก่น", inMaster: true },
  "โลจิสติกส์ จำกัด": { province: "เชียงราย", inMaster: true },
  "ดาต้า จำกัด": { province: "นนทบุรี", inMaster: true },
  "ฟินเทค จำกัด": { province: "กรุงเทพมหานคร", inMaster: true },
  "สตูดิโอ จำกัด": { province: "ลำพูน", inMaster: true },
};

const daysAgo = (n: number) => new Date(Date.now() - n * 86400000);
const ymd = (d: Date) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);

function muteOutgoing(allowedUserIds: Set<number>) {
  for (const k of Object.keys(process.env)) if (/^(SMTP_|MAIL_)/.test(k)) delete process.env[k];
  const noti = prisma.notification as any;
  const original = noti.createMany.bind(noti);
  noti.createMany = (args: any) => {
    const data = (Array.isArray(args.data) ? args.data : [args.data]).filter((n: any) => allowedUserIds.has(n.recipientUserId));
    return data.length ? original({ ...args, data }) : Promise.resolve({ count: 0 });
  };
}

async function loadDemoStudents() {
  const students = await prisma.student.findMany({
    where: { studentCode: { in: [...DEMO_STUDENT_CODES] } },
    include: { user: true, companies: true, trainingRecords: true },
  });
  if (students.length !== DEMO_STUDENT_CODES.length) throw new Error(`พบนิสิตจำลอง ${students.length}/${DEMO_STUDENT_CODES.length} คน`);
  // กันทับข้อมูลที่ไม่ได้มาจากการสาธิต (เช่น มีคนเอาบัญชีไปใช้ทดสอบเรื่องอื่น)
  const foreign = students.filter(
    (s) => ![null, ADVISOR_ONLY, ADVISOR_AND_COURSE].includes(s.advisorId) || s.companies.some((c) => !c.name.startsWith(COMPANY_PREFIX))
  );
  if (foreign.length) throw new Error(`หยุด: บัญชีนี้มีข้อมูลอื่นที่ไม่ใช่ข้อมูลสาธิต — ${foreign.map((s) => s.studentCode).join(", ")}`);
  return students;
}

async function clear() {
  const students = await loadDemoStudents();
  const ids = students.map((s) => s.id);
  const codes = new Set(students.map((s) => s.studentCode));
  const companyIds = students.flatMap((s) => s.companies.map((c) => c.id));

  const state = await loadSuperAdminState() as any;
  for (const key of ["docWorkflowMap", "studentRoundsMap", "companyChoiceByStudent", "profileEditUnlocks", "profileEditHistory"]) {
    for (const id of ids) if (state[key]) delete state[key][String(id)];
  }
  for (const key of ["companyInfoById", "companyInfoEditUnlocks"]) for (const id of companyIds) if (state[key]) delete state[key][String(id)];
  // บริษัทที่ถูกปฏิเสธระหว่างสาธิต: แถวใน DB หายไปแล้ว แต่ข้อมูลผู้ติดต่อยังค้างในไฟล์
  for (const [id, info] of Object.entries<any>(state.companyInfoById || {})) if (String(info?.companyAddress || "").startsWith(ADDRESS_PREFIX)) delete state.companyInfoById[id];
  for (const [id, batch] of Object.entries<any>(state.letterBatches || {})) {
    const rest = (batch.students || []).filter((s: any) => !ids.includes(s.studentId));
    if (rest.length === (batch.students || []).length) continue;
    if (rest.length === 0) delete state.letterBatches[id];
    else batch.students = rest;
  }
  state.archivedApplications = (state.archivedApplications || []).filter((a: any) => !ids.includes(a.studentId));
  state.companyMasterData = state.companyMasterData.filter((c: any) => !c.nameTh.startsWith(COMPANY_PREFIX) && !codes.has(c.submittedByStudentCode || ""));
  state.companyMergeLogs = (state.companyMergeLogs || []).filter((l: any) => !JSON.stringify(l).includes(COMPANY_PREFIX));

  const inIds = { studentId: { in: ids } };
  const inCompanies = { companyId: { in: companyIds } };
  await prisma.$transaction([
    prisma.companyChecklistAnswer.deleteMany({ where: inCompanies }),
    prisma.companySubmission.deleteMany({ where: inCompanies }),
    prisma.internshipPlacement.deleteMany({ where: inIds }),
    prisma.company.deleteMany({ where: { id: { in: companyIds } } }),
    prisma.curriculumCheck.deleteMany({ where: inIds }),
    prisma.cvComment.deleteMany({ where: inIds }),
    prisma.studentCV.deleteMany({ where: inIds }),
    prisma.trainingRecord.deleteMany({ where: { ...inIds, OR: [{ organizer: DEMO_ORGANIZER }, { createdAt: { gte: DEMO_SINCE } }] } }),
    prisma.notification.deleteMany({
      where: {
        createdAt: { gte: DEMO_SINCE },
        OR: [
          { recipientUserId: { in: students.map((s) => s.userId) } },
          { entityType: { in: ["DocWorkflow", "InternshipPlacement", "Student"] }, entityId: { in: ids.map(String) } },
          { entityType: "Company", entityId: { in: companyIds.map(String) } },
          ...ids.map((id) => ({ link: { startsWith: `/advisor-checklist-review?studentId=${id}&` } })),
        ],
      },
    }),
    prisma.studentAdvisor.deleteMany({ where: inIds }),
    prisma.student.updateMany({
      where: { id: { in: ids } },
      data: { advisorId: null, supervisorId: null, internshipWindowId: null, stage: "PENDING_DOCUMENTS", internshipType: "NEW", notInterning: false, notInterningReason: null, notInterningAt: null, notInterningBy: null },
    }),
  ]);
  await saveSuperAdminState(state);
  console.log(`ล้างข้อมูลสาธิตแล้ว (${ids.length} บัญชี · ${companyIds.length} บริษัท)`);
}

/** เซิร์ฟเวอร์ชั่วคราวในโปรเซสนี้ (127.0.0.1 เท่านั้น) — เรียก API จริงในนามผู้ใช้ที่กำหนด */
async function startApi() {
  const app = express();
  let actor: { id: number; role: string; activeRole: string } | null = null;
  app.use(express.json());
  app.use((req: any, _res, next) => { req.session = { user: { ...actor } }; next(); });
  app.use("/api/student", studentRouter);
  app.use("/api/advisor", advisorRouter);
  app.use("/api/admin", adminRouter);
  const server = await new Promise<any>((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const call = async (as: NonNullable<typeof actor>, method: string, url: string, body: unknown) => {
    actor = as;
    const res = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) throw new Error(`${method} ${url} → ${res.status} ${json.message || ""}`);
    return json;
  };
  return { call, close: () => server.close() };
}

/** อัปโหลดไฟล์ตัวอย่าง (ชื่อคงที่ — รันซ้ำทับไฟล์เดิม ไม่เพิ่มไฟล์ใหม่) */
async function uploadSample(kind: string) {
  const file = path.join(__dirname, "demo-files", `demo-${kind}.pdf`);
  const r = await cloudinary.uploader.upload(file, { public_id: `se_internship/demo/demo-${kind}`, resource_type: "image", overwrite: true, format: "pdf" });
  return { file, url: r.secure_url };
}

async function seed() {
  const advisors = await prisma.staff.findMany({ where: { id: { in: [ADVISOR_ONLY, ADVISOR_AND_COURSE] } }, include: { user: true } });
  const advisorById = new Map(advisors.map((a) => [a.id, a]));
  const course = advisorById.get(ADVISOR_AND_COURSE);
  if (!advisorById.get(ADVISOR_ONLY)?.isAdvisor || !course?.isAdvisor || !course.isCourseAdmin) throw new Error("บัญชีอาจารย์ที่ใช้สาธิตมีบทบาทไม่ครบ");
  const staff = await prisma.staff.findFirst({ where: { isStaff: true, user: { role: "STAFF" } }, include: { user: true }, orderBy: { id: "asc" } });
  if (!staff) throw new Error("ไม่พบบัญชีเจ้าหน้าที่");
  const window = await prisma.internshipWindow.findFirst({ where: { majorCode: "SE", term: TERM, cohort: { code: "67" } } });
  if (!window) throw new Error(`ไม่พบรอบ ${TERM} ของ SE รุ่น 67`);

  await clear();
  const students = await loadDemoStudents();
  const byCode = new Map(students.map((s) => [s.studentCode, s]));
  muteOutgoing(new Set([...students.map((s) => s.userId), ...advisors.map((a) => a.userId)]));

  const [cv, up23, cert, acceptance] = await Promise.all(["cv", "up23", "cert", "acceptance"].map(uploadSample));
  const ocr = await analyzeAcceptanceForm(readFileSync(acceptance.file), "แบบตอบรับ_ตัวอย่าง.pdf", "application/pdf", acceptance.url);

  // บริษัทจำลองในฐานข้อมูลบริษัทกลาง
  const state = await loadSuperAdminState();
  Object.entries(COMPANIES).filter(([, c]) => c.inMaster).forEach(([name, c], i) => {
    state.companyMasterData.push({
      id: `COMP-DEMO-${i + 1}`, nameTh: COMPANY_PREFIX + name, nameEn: "-", province: c.province, address: `${ADDRESS_PREFIX}จ.${c.province}`,
      hrContactName: "ฝ่ายบุคคล (ตัวอย่าง)", hrPhone: "-", hrEmail: "hr@example.com", recommendedPositions: "Software Developer",
      status: "VERIFIED", createdAt: daysAgo(30).toISOString(), verifiedAt: daysAgo(30).toISOString(), verifiedByRole: "STAFF", verifiedByName: "ข้อมูลตัวอย่าง",
    });
  });
  await saveSuperAdminState(state);

  // 1) ข้อมูลเตรียมความพร้อม: ที่ปรึกษา · CV · ชั่วโมงอบรม · UP23
  await Promise.all(CASES.map(async (c) => {
    const s = byCode.get(c.code)!;
    const advisor = advisorById.get(c.advisor)!;
    await clearStudentAdvisors(s.id);
    await changeStudentAdvisors({ studentIds: [s.id], add: [c.advisor], remove: [] }, "demo");

    const commented = c.stage !== "PREPARE";
    const uploadedAt = daysAgo(commented ? 20 : 2);
    await prisma.studentCV.create({ data: { studentId: s.id, fileUrl: cv.url, fileName: "CV_ตัวอย่าง.pdf", uploadedAt, lastCommentAt: commented ? daysAgo(18) : null, commentsSeenAt: commented ? daysAgo(17) : null } });
    if (commented) {
      await prisma.cvComment.create({ data: { studentId: s.id, authorUserId: advisor.userId, authorName: advisor.name, authorRole: "ADVISOR", message: "(ตัวอย่าง) เพิ่มลิงก์ผลงานหรือ GitHub ในส่วนโปรเจกต์ด้วย", cvFileName: "CV_ตัวอย่าง.pdf", cvUploadedAt: uploadedAt, createdAt: daysAgo(18) } });
    }

    const softDone = s.trainingRecords.filter((t) => t.skillType === "SOFT" && t.status === "APPROVED").reduce((n, t) => n + t.hours, 0);
    const training = (title: string, skillType: "SOFT" | "HARD" | "FACULTY_HARD", hours: number, status: "APPROVED" | "PENDING" | "REJECTED", ago: number, note?: string) => ({
      studentId: s.id, title, skillType, hours, status, note: note || null, organizer: DEMO_ORGANIZER, source: "STUDENT_UPLOAD",
      certificateFileUrl: cert.url, certificateLink: "https://example.com/", activityDate: new Date(ymd(daysAgo(ago + 5))), createdAt: daysAgo(ago),
      ...(status === "PENDING" ? {} : { reviewedById: course.userId, reviewedAt: daysAgo(ago - 1) }),
    });
    const records =
      c.stage === "PREPARE"
        ? [training("อบรมการพัฒนาเว็บด้วย React", "HARD", 6, "PENDING", 3), training("อบรมการสื่อสารในที่ทำงาน", "SOFT", 6, "PENDING", 1)]
        : c.stage === "UP23_FAILED"
          ? [training("อบรม Git และการทำงานเป็นทีม", "HARD", 6, "APPROVED", 15), training("อบรมบุคลิกภาพ", "SOFT", 6, "REJECTED", 12, "(ตัวอย่าง) เกียรติบัตรไม่ชัด กรุณาแนบไฟล์ใหม่")]
          : c.stage === "CHECKLIST"
            ? [training("อบรม SQL และการออกแบบฐานข้อมูล", "HARD", 12, "PENDING", 2)]
            : [training("อบรมการพัฒนาเว็บด้วย React", "HARD", c.stage === "HOURS_SHORT" ? 6 : 12, "APPROVED", 25), ...(softDone < 12 ? [training("อบรมการสื่อสารในที่ทำงาน", "SOFT", 12 - softDone, "APPROVED", 24)] : [])];
    await prisma.trainingRecord.createMany({ data: records });

    if (c.stage !== "PREPARE") {
      const hasFailed = c.stage === "UP23_FAILED";
      await prisma.curriculumCheck.create({
        data: {
          studentId: s.id, round: 1, hasFailed, fileUrl: up23.url, fileName: "UP23_ตัวอย่าง.pdf", createdAt: daysAgo(hasFailed ? 1 : 16),
          ...(hasFailed ? { failedCourses: [{ code: "000002", name: "วิชาตัวอย่าง 2", grade: "F", term: "1/2568" }] } : {}),
        },
      });
    }
  }));

  // 2) ยื่น Checklist → อนุมัติ → ออกหนังสือ → แบบตอบรับ → ส่งตัว (ผ่าน API จริง · ทำทีละคำขอ เพราะทุกคำขอเขียนไฟล์สถานะเดียวกัน)
  const { call, close } = await startApi();
  const asStaff = { id: staff.userId, role: "STAFF", activeRole: "STAFF" };
  const asAdvisor = (id: number) => ({ id: advisorById.get(id)!.userId, role: "ADVISOR", activeRole: "ADVISOR" });
  const companyIdOf = new Map<string, number>();
  const form = await prisma.checklistVersion.findFirstOrThrow({ where: { status: "ACTIVE", majorCodes: { has: "SE" } }, include: { sections: { include: { items: { where: { isActive: true } } } } } });
  const answers = form.sections.flatMap((x) => x.items).map((it, i) => ({ checklistItemId: it.id, checked: i % 7 !== 5, detail: i % 7 === 5 ? "(ตัวอย่าง) ยังไม่มีข้อมูล" : "(ตัวอย่าง) ตรวจสอบแล้ว" }));

  try {
    for (const c of CASES.filter((x) => x.company)) {
      const s = byCode.get(c.code)!;
      const info = COMPANIES[c.company!];
      const r = await call({ id: s.userId, role: "STUDENT", activeRole: "STUDENT" }, "POST", "/api/student/companies", {
        name: COMPANY_PREFIX + c.company, province: info.province, companyAddress: `${ADDRESS_PREFIX}จ.${info.province}`, position: "Software Developer",
        contactPersonName: "ฝ่ายบุคคล (ตัวอย่าง)", contactPersonPosition: "ผู้จัดการฝ่ายบุคคล", companyPhone1: "-", companyEmail: "hr@example.com",
        internshipWindowId: window.id, answers,
      });
      companyIdOf.set(c.code, r.company.id);
      if (reached(c.stage, "READY_REQUEST")) await call(asAdvisor(c.advisor), "PUT", `/api/advisor/companies/${r.company.id}/checklist-review`, { status: "APPROVED", note: "" });
    }

    // หนังสือขอความอนุเคราะห์: บริษัทเดียวกัน = ฉบับเดียวกัน
    const letterCases = CASES.filter((c) => reached(c.stage, "WAIT_COMPANY") && c.company);
    const letterDates = new Map<string, Date>();
    for (const [i, company] of [...new Set(letterCases.map((c) => c.company!))].entries()) {
      const date = daysAgo(12 - i);
      letterDates.set(company, date);
      await call(asStaff, "POST", "/api/admin/super-admin/documents/issue-request-letter", {
        studentIds: letterCases.filter((c) => c.company === company).map((c) => byCode.get(c.code)!.id), companyName: COMPANY_PREFIX + company, letterDate: ymd(date),
      });
    }

    // แบบตอบรับที่นิสิตอัปโหลด (บันทึกตรงแบบเดียวกับ POST /api/student/acceptance-form แต่ใช้ไฟล์ตัวอย่างร่วมกัน)
    const uploaded = CASES.filter((c) => c.company && reached(c.stage, "ACCEPT_ADVISOR"));
    const s1 = await loadSuperAdminState();
    for (const c of uploaded) {
      const key = String(byCode.get(c.code)!.id);
      s1.docWorkflowMap[key] = {
        ...s1.docWorkflowMap[key], companyResponseStatus: "WAITING_ADVISOR_APPROVAL", companyResponseFileName: "แบบตอบรับ_ตัวอย่าง.pdf", companyResponseFileUrl: acceptance.url,
        companyResponseUploadedAt: daysAgo(5).toISOString(), companyResponseSubmittedByStudent: true, companyResponseOcr: ocr,
        advisorAcceptanceStatus: "PENDING", advisorAcceptanceNote: "", advisorAcceptanceReviewedAt: "",
      };
    }
    await saveSuperAdminState(s1);

    for (const c of uploaded.filter((x) => reached(x.stage, "ACCEPT_STAFF"))) {
      const studentId = byCode.get(c.code)!.id;
      await call(asAdvisor(c.advisor), "POST", "/api/advisor/documents/review-acceptance", { studentId, status: "APPROVED", note: "" });
      if (reached(c.stage, "READY_DISPATCH")) await call(asStaff, "POST", "/api/admin/super-admin/documents/record-company-response", { studentId, responseStatus: "ACCEPTED" });
      if (c.stage === "DISPATCHED") await call(asStaff, "POST", "/api/admin/super-admin/documents/issue-dispatch-letter", { studentIds: [studentId], companyName: COMPANY_PREFIX + c.company, letterDate: ymd(daysAgo(1)) });
    }

    // 3) ย้อนวันที่ให้ดูเหมือนรอมาคนละช่วง + ไม่ใส่ชื่อเจ้าหน้าที่จริงในเอกสารสาธิต
    const s2 = await loadSuperAdminState() as any;
    for (const [i, c] of CASES.entries()) {
      if (!c.company) continue;
      const wf = s2.docWorkflowMap[String(byCode.get(c.code)!.id)];
      if (wf?.advisorAcceptanceStatus === "APPROVED") wf.advisorAcceptanceReviewedAt = daysAgo(4 - (i % 2)).toISOString();
      if (wf?.companyResponseConfirmedAt) { wf.companyResponseConfirmedAt = daysAgo(2).toISOString(); wf.companyResponseConfirmedBy = "ข้อมูลตัวอย่าง"; }
      const letter = letterDates.get(c.company);
      const reviewedAt = letter ? new Date(letter.getTime() - 86400000) : daysAgo(3);
      await prisma.company.update({
        where: { id: companyIdOf.get(c.code)! },
        data: { createdAt: letter ? new Date(letter.getTime() - 3 * 86400000) : daysAgo(c.stage === "CHECKLIST" ? 2 : 6), ...(reached(c.stage, "READY_REQUEST") ? { reviewedAt } : {}) },
      });
    }
    const demoIds = new Set(students.map((s) => s.id));
    for (const b of Object.values<any>(s2.letterBatches)) if ((b.students || []).some((x: any) => demoIds.has(x.studentId))) b.issuedBy = "ข้อมูลตัวอย่าง";
    await saveSuperAdminState(s2);
  } finally {
    close();
  }

  for (const id of [ADVISOR_ONLY, ADVISOR_AND_COURSE]) {
    console.log(`\nที่ปรึกษา staff id ${id}`);
    CASES.filter((c) => c.advisor === id).forEach((c) => console.log(`  ${c.code} ${byCode.get(c.code)!.nameTh} — ${c.stage}${c.company ? ` · ${COMPANY_PREFIX}${c.company}` : ""}`));
  }
}

(async () => {
  const mode = process.argv[2];
  if (mode !== "seed" && mode !== "clear") throw new Error("ใช้: npm run demo:seed หรือ npm run demo:clear");
  await (mode === "seed" ? seed() : clear());
  process.exit(0);
})().catch((err) => {
  console.error("❌", err?.message || err);
  process.exit(1);
});
