import type { Request, Response } from "express";
import prisma from "../db";
import { curriculumGate } from "../utils/curriculumCheckDb";
import { studentTrainingDeadline } from "../utils/trainingDeadlineDb";
import { isTrainingComplete, sumTrainingHours, trainingHoursText, TRAINING_REQUIRED_HOURS, TRAINING_TOTAL_REQUIRED_HOURS } from "../utils/trainingHours";
import { missingProfileKeyFields } from "../utils/profileLock";
import { isActiveCoopApplication } from "../utils/coopPostings";
import { findMajor } from "../utils/majors";
import { normalizeProvince } from "../utils/thaiProvinces";
import { phaseOfStudent, targetWindowOf } from "../utils/studentPhase";
import { completedSteps, STEP_DEADLINE_LABEL, StepDeadlineKey } from "../utils/stepDeadlines";
import { requestRangeFor } from "../utils/letterRounds";
import { loadTermRounds } from "./letterRoundRoutes";
import { loadSuperAdminState } from "../utils/superAdminStore";
import { computeWindowStatus, WINDOW_STATUS_LABEL, todayYmdBangkok, ymd, termSortKey } from "../utils/internshipWindowRules";

type Counts = { PREP: number; READY: number; INTERNING: number; DONE: number };
function group() {
  return { majors: new Map<string, Counts>(), provinces: new Map<string, number>() };
}

async function report(userId: number, student: boolean) {
  const [windows, students] = await Promise.all([
    prisma.internshipWindow.findMany({ select: {
      id: true, term: true, majorCode: true, cohort: { select: { code: true } },
      openDate: true, closeDate: true, acceptanceDeadline: true,
      internStartDate: true, internEndDate: true, extendedOpen: true, isCompleted: true, isUnlocked: true
    }}),
    prisma.student.findMany({
      where: { isDropped: false, notInterning: false },
      select: {
        id: true, userId: true, studentCode: true, major: true, academicYear: true, semester: true,
        internshipWindowId: true, placement: { select: { status: true, province: true } },
        coopApplications: { orderBy: { createdAt: "desc" }, select: {
          status: true, windowId: true, createdAt: true, docStep: true, posting: { select: { province: true } }
        }}
      }
    })
  ]);
  const today = todayYmdBangkok();
  // วันออกหนังสือ = รอบส่งหนังสือของเทอม (SCRUM-140)
  const letterRounds = await loadTermRounds(windows.map(w => w.term));
  const letterRange = (term = "") => requestRangeFor(letterRounds.get(term), today);
  const workflows = (await loadSuperAdminState()).docWorkflowMap;
  const groups = new Map<string, ReturnType<typeof group>>();
  const byId = new Map(windows.map(w => [w.id, w]));
  const me = student ? students.find(s => s.userId === userId) : undefined;
  let mine: number | undefined;
  let preferred = "";
  for (const s of students) {
    const major = findMajor(s.major);
    const coop = s.coopApplications.find(a => a.status === "ACCEPTED");
    const id = coop?.windowId ?? s.internshipWindowId ?? targetWindowOf(windows, s.studentCode, major?.code)?.id;
    const sem = s.semester === "SUMMER" ? "3" : s.semester;
    const term = byId.get(id ?? -1)?.term || ((sem || "–") + "/" + (s.academicYear || "ไม่ระบุ"));
    if (s === me) { mine = id; preferred = term; }
    const data = groups.get(term) ?? group();
    groups.set(term, data);
    const name = major?.name || "ไม่ระบุสาขา";
    const counts = data.majors.get(name) ?? { PREP: 0, READY: 0, INTERNING: 0, DONE: 0 };
    const phase = phaseOfStudent(s, workflows?.[s.id], windows, today).key;
    counts[phase]++;
    data.majors.set(name, counts);
    const province = normalizeProvince(coop ? coop.posting.province : s.placement?.province);
    if (province && phase !== "PREP") data.provinces.set(province, (data.provinces.get(province) || 0) + 1);
  }
  const personalInfo = me ? await prisma.student.findUnique({
    where: { id: me.id }, select: {
      nameTh: true, year: true, internshipType: true, cv: { select: { fileUrl: true } },
      trainingRecords: { select: { skillType: true, hours: true, status: true } },
      companies: { select: { checklistStatus: true, submission: { select: { status: true } } } }
    }
  }) : null;
  let journey: {
    term: string; extended: boolean; hours: { done:number; need:number };
    steps: Array<{ label:string; complete:boolean; href:string; note:string; end:string; start:string; waiting:boolean; count:string; fix:boolean }>;
  } | null = null;
  if (me && personalInfo) {
    const [gate, training] = await Promise.all([
      curriculumGate(me), studentTrainingDeadline({ ...me, internshipType: personalInfo.internshipType })
    ]);
    const wf = workflows?.[me.id];
    const phase = phaseOfStudent(me, wf, windows, today).key;
    const coop = me.coopApplications.find(a => isActiveCoopApplication(a.status));
    const hours = sumTrainingHours(personalInfo.trainingRecords);
    const companies = personalInfo.companies;
    const done = completedSteps({ companies, docWorkflow: wf, coopApplications: me.coopApplications,
      placementApproved: me.placement?.status === "APPROVED" });
    const approved = companies.some(c => c.checklistStatus === "APPROVED");
    const w = byId.get(mine ?? -1);
    const extended = !!w && computeWindowStatus(w,today) === "EXTENDED";
    const docs = coop ? "coop" : "submission";
    const item = (label:string, complete:boolean, tab:string, note:string, end="", start="", waiting=false, count="", fix=false) =>
      ({label, complete, href:"/status-all?tab="+tab, note, end, start, waiting, count, fix});
    // ชั่วโมงส่วนเกินของแต่ละหมวดไม่นับข้ามหมวด
    const counted = Math.min(hours.soft, TRAINING_REQUIRED_HOURS.SOFT) + Math.min(hours.hard, TRAINING_REQUIRED_HOURS.HARD) +
      Math.min(hours.facultyHard, TRAINING_REQUIRED_HOURS.FACULTY_HARD);
    const pendingHours = personalInfo.trainingRecords.filter(t => t.status === "PENDING").length;
    const reviewed = (status:string) => companies.filter(c => c.checklistStatus === status).length;
    const rejected = reviewed("REJECTED");
    const companyCount = companies.length ? companies.length+" บริษัท" : "";
    journey = { term: preferred, extended, hours: { done: counted, need: TRAINING_TOTAL_REQUIRED_HOURS }, steps: [
      item("ข้อมูลส่วนตัว", !missingProfileKeyFields({...personalInfo,studentCode:me.studentCode}).length,
        "personal","ตรวจรหัสนิสิต ชื่อภาษาไทย และชั้นปี"),
      item("ตรวจหลักสูตร UP23",gate.done,"personal","ตรวจโครงสร้างหลักสูตรสำหรับรอบนี้"),
      item("สะสมชั่วโมงอบรม",isTrainingComplete(hours),"training","ชั่วโมงที่อนุมัติแล้ว · "+trainingHoursText(hours),training.deadline || "","",false,
        counted+"/"+TRAINING_TOTAL_REQUIRED_HOURS+" ชม."+(pendingHours?" · รอตรวจ "+pendingHours+" รายการ":"")),
      item("อัปโหลด CV",!!personalInfo.cv?.fileUrl,"cv","ตรวจไฟล์ประวัติและความคิดเห็นจากอาจารย์"),
      item("ยื่น Checklist",done.checklist,"checklist","ตรวจสถานประกอบการและเอกสารก่อนยื่น",ymd(w?.closeDate),ymd(w?.openDate),false,
        companyCount,!done.checklist && rejected>0),
      item("อาจารย์ตรวจ Checklist",approved || done.request_letter,"checklist","ติดตามผลตรวจและข้อเสนอแนะ", "", "", done.checklist,
        companyCount && "ผ่าน "+reviewed("APPROVED")+" · รอตรวจ "+reviewed("PENDING")+" · ไม่ผ่าน "+rejected),
      item("ขอหนังสือขอความอนุเคราะห์",done.request_letter,docs,"ติดตามเอกสารจากคณะ",letterRange(w?.term)?.end,letterRange(w?.term)?.start),
      item(coop?"ผลคัดเลือกสหกิจ":"สถานะ",done.interview,docs,"ติดตามผลจากสถานประกอบการ"),
      item("ส่งแบบตอบรับ",done.acceptance,docs,"ตรวจแบบตอบรับของสถานประกอบการ",ymd(w?.acceptanceDeadline)),
      item(coop?"พร้อมออกสหกิจ":"หนังสือส่งตัว",phase!=="PREP",docs,"ติดตามการยืนยันความพร้อมจากคณะ","","",done.acceptance),
      item("เริ่มฝึกงาน",phase==="INTERNING" || phase==="DONE",docs,"ตรวจวันเริ่มฝึกและสถานประกอบการ","",ymd(w?.internStartDate)),
      item("สิ้นสุดการฝึกงาน",phase==="DONE",docs,"ตรวจช่วงฝึกงานของรอบนี้",ymd(w?.internEndDate),ymd(w?.internStartDate))
    ] };
  }
  const schedules = windows.map(w => {
    const status = computeWindowStatus(w, today);
    const personal = mine === w.id;
    const step = (key: StepDeadlineKey, end?: Date | null, start?: Date | null) => ({
      label: STEP_DEADLINE_LABEL[key], start: ymd(start), end: ymd(end)
    });
    return {
      id: w.id, term: w.term, personal, name: w.majorCode + " · รุ่น " + w.cohort.code,
      status: WINDOW_STATUS_LABEL[status], extended: status === "EXTENDED",
      steps: [
        step("checklist", w.closeDate, w.openDate), { label: STEP_DEADLINE_LABEL.request_letter, start: letterRange(w.term)?.start || "", end: letterRange(w.term)?.end || "" },
        step("interview"), step("acceptance", w.acceptanceDeadline),
        { label: "ออกฝึกงาน", start: ymd(w.internStartDate), end: ymd(w.internEndDate) }
      ]
    };
  });
  const terms = [...new Set([...groups.keys(), ...windows.map(w => w.term)])]
    .sort((a,b) => termSortKey(b) - termSortKey(a));
  return { today, student, journey, preferred: preferred || schedules.find(w => w.extended)?.term ||
    windows.find(w => computeWindowStatus(w, today) === "OPEN")?.term || terms.find(t => groups.has(t)),
    reports: terms.map(term => {
      const data = groups.get(term) ?? group();
      return { term, majors: [...data.majors].map(([name, counts]) => ({ name, counts })),
        provinces: [...data.provinces].sort((a,b) => b[1]-a[1]),
        schedules: schedules.filter(w => w.term === term).sort((a,b) => Number(b.personal)-Number(a.personal)) };
    })
  };
}

export type GlobalReport = Awaited<ReturnType<typeof report>>;
export async function globalDashboard(req: Request, res: Response) {
  res.set("Cache-Control", "private, no-store");
  const user = req.session.user;
  if (!user) { res.sendStatus(401); return; }
  try {
    const account = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true } });
    if (!account) { res.sendStatus(403); return; }
    res.json(await report(user.id, account.role === "STUDENT"));
  } catch (error) {
    console.error("Global dashboard", error);
    res.sendStatus(500);
  }
}


