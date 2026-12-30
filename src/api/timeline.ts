import type { Request, Response } from "express";
import prisma from "../db";
import { currentRoundOf } from "../utils/curriculumCheckDb";
import { missingProfileKeyFields } from "../utils/profileLock";
import { sumTrainingHours, isTrainingComplete } from "../utils/trainingHours";
import { completedSteps } from "../utils/stepDeadlines";
import { advisedBy } from "../utils/studentAdvisors";
import { requestRangeFor } from "../utils/letterRounds";
import { loadTermRounds } from "./letterRoundRoutes";
import { findMajor } from "../utils/majors";
import { phaseOfStudent, targetWindowOf } from "../utils/studentPhase";
import { loadSuperAdminState } from "../utils/superAdminStore";
import { computeWindowStatus, todayYmdBangkok, ymd, termSortKey } from "../utils/internshipWindowRules";
import { studentTrainingDeadline } from "../utils/trainingDeadlineDb";

async function readTimeline(userId:number, mode?:string) {
  const user = await prisma.user.findUnique({where:{id:userId},select:{role:true,staff:true}});
  if (!user) return null;
  const {staff,role} = user;
  const personal = role === "STUDENT";
  const central = !!staff && (mode==="STAFF" && (staff.isStaff || role==="STAFF") ||
    role==="ADMIN" && !staff.department && (mode==="ADMIN" || mode==="COURSE_ADMIN"));
  const department = mode==="COURSE_ADMIN" && (staff?.isCourseAdmin || role==="ADMIN")
    ? findMajor(staff?.department)?.code : undefined;
  const scope = personal ? {userId} : central || department ? {} :
    mode==="ADVISOR" && staff && (staff.isAdvisor || role==="ADVISOR") ? advisedBy(staff.id) :
    mode==="SUPERVISOR" && staff?.isSupervisor ? {supervisorId:staff.id} : null;
  if (!scope) return null;
  const [windows, students] = await Promise.all([
    prisma.internshipWindow.findMany({include:{cohort:{select:{code:true}}}}),
    prisma.student.findMany({where:{...scope,isDropped:false,notInterning:false},select:{
      id:true, studentCode:true, nameTh:true, year:true, major:true, semester:true, academicYear:true,
      internshipWindowId:true, internshipType:true, placement:{select:{status:true}},
      cv:{select:{fileUrl:true}}, curriculumChecks:{select:{round:true}},
      trainingRecords:{select:{skillType:true,hours:true,status:true}},
      companies:{select:{checklistStatus:true,submission:{select:{status:true}}}},
      coopApplications:{orderBy:{createdAt:"desc"},select:{status:true,windowId:true,createdAt:true,docStep:true}}
    }})
  ]);
  const today = todayYmdBangkok();
  const state = await loadSuperAdminState();
  const rows = students.flatMap(s=>{
    const major = findMajor(s.major)?.code;
    if (department && major!==department) return [];
    const coop = s.coopApplications.find(a=>a.status==="ACCEPTED");
    const id = coop?.windowId ?? s.internshipWindowId ?? targetWindowOf(windows,s.studentCode,major)?.id;
    const wf = state.docWorkflowMap?.[s.id];
    const phase = phaseOfStudent(s,wf,windows,today).key;
    const docs = completedSteps({...s,docWorkflow:wf,placementApproved:s.placement?.status==="APPROVED"});
    const trained = isTrainingComplete(sumTrainingHours(s.trainingRecords));
    const prepared = trained && !!s.cv?.fileUrl && !missingProfileKeyFields(s).length &&
      s.curriculumChecks.some(c=>c.round===currentRoundOf(s,state));
    return [{id,trained,done:[prepared,docs.checklist,docs.request_letter,docs.acceptance,
      phase==="INTERNING" || phase==="DONE",phase==="DONE"],
      name:personal?"":s.nameTh,code:personal?"":s.studentCode}];
  });
  // วันออกหนังสือ = รอบส่งหนังสือของเทอม (SCRUM-140)
  const letterRounds = await loadTermRounds(windows.map(w=>w.term));
  const training = personal && students.length ? await studentTrainingDeadline(students[0]) : null;
  const rounds = windows.filter(w=>central || (department && w.majorCode===department) || rows.some(r=>r.id===w.id))
    .sort((a,b)=>termSortKey(a.term)-termSortKey(b.term)).map(w=>{
      const status = computeWindowStatus(w,today);
      return {id:w.id,major:w.majorCode,label:w.term+" · รุ่น "+w.cohort.code,
        active:status==="OPEN" || status==="EXTENDED",extended:status==="EXTENDED",
        dates:[training ? training.deadline || "" : ymd(w.trainingDeadline),ymd(w.closeDate),
          requestRangeFor(letterRounds.get(w.term),today)?.end || "",ymd(w.acceptanceDeadline),ymd(w.internStartDate),ymd(w.internEndDate)],
        open:ymd(w.openDate),rows:rows.filter(r=>r.id===w.id)};
    });
  if (personal && !rounds.length && rows.length) rounds.push({id:0,major:findMajor(students[0].major)?.code || "–",
    label:"ยังไม่ผูกรอบ",active:false,extended:false,dates:[training?.deadline || "","","","","",""],open:"",rows});
  return {personal,today,rounds,unassigned:personal?0:rows.filter(r=>!r.id).length};
}

export type TimelineData = NonNullable<Awaited<ReturnType<typeof readTimeline>>>;
export async function timeline(req:Request,res:Response) {
  res.set("Cache-Control","private, no-store");
  const user = req.session.user;
  if (!user) { res.sendStatus(401); return; }
  try {
    const data = await readTimeline(user.id,user.activeRole);
    if (!data) { res.sendStatus(403); return; }
    res.json(data);
  } catch (error) {
    console.error("Timeline",error);
    res.sendStatus(500);
  }
}
