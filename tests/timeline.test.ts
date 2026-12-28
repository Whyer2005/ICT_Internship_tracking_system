import assert from "node:assert/strict";
import { test } from "node:test";
import prisma from "../src/db";
import { timeline } from "../src/api/timeline";

test("Timeline restricts student lists by authenticated role", async t => {
  const staff = {id:12,department:"SE",isAdvisor:true,isCourseAdmin:true,isSupervisor:true,isStaff:false};
  let role = "ADVISOR";
  const windows = ["SE","IT"].map((majorCode,i)=>({
    id:i+1,majorCode,term:"2/2569",cohort:{code:"67"},isUnlocked:true,extendedOpen:true,
    closeDate:new Date("2020-01-01")
  }));
  const students = windows.map(w=>({
    id:-w.id,userId:w.id,studentCode:"6700000"+w.id,nameTh:"Test "+w.id,major:w.majorCode,
    internshipWindowId:w.id,advisors:(w.id===1?[12,14]:[13]).map(staffId=>({staffId})),supervisorId:w.id===2?12:13,
    coopApplications:[],companies:[],trainingRecords:[],curriculumChecks:[],isDropped:false,notInterning:false
  }));
  function stub(model:any,key:string,fn:Function) {
    const original=model[key];
    model[key]=fn;
    t.after(()=>{model[key]=original;});
  }
  stub(prisma.user,"findUnique",async()=>({role,staff}));
  stub(prisma.internshipWindow,"findMany",async()=>windows);
  stub(prisma.internshipWindow,"findUnique",async()=>windows[0]);
  stub(prisma.student,"findMany",async({where}:any)=>students.filter(s=>
    Object.entries(where).every(([k,v]:[string,any])=>k==="advisors"
      ? s.advisors.some(a=>a.staffId===v.some.staffId) : s[k as keyof typeof s]===v)));
  stub(prisma.letterRound,"findMany",async()=>[]);
  async function run(activeRole:string) {
    let result:any;
    const save=(value:unknown)=>{result=value;};
    await timeline({session:{user:{id:1,activeRole}}} as any,{set(){},sendStatus:save,json:save} as any);
    return result;
  }
  assert.equal(await run("STAFF"),403);
  assert.deepEqual((await run("ADVISOR")).rounds.map((r:any)=>r.major),["SE"]);
  staff.id=14; // ที่ปรึกษาคนที่ 2 เห็นนิสิตคนเดียวกัน
  assert.deepEqual((await run("ADVISOR")).rounds.map((r:any)=>r.major),["SE"]);
  staff.id=15; // ไม่ใช่ที่ปรึกษาของใคร
  assert.deepEqual((await run("ADVISOR")).rounds,[]);
  staff.id=12;
  assert.deepEqual((await run("SUPERVISOR")).rounds.map((r:any)=>r.major),["IT"]);
  assert.deepEqual((await run("COURSE_ADMIN")).rounds.map((r:any)=>r.major),["SE"]);
  role="STAFF";
  assert.equal((await run("STAFF")).rounds.length,2);
  role="STUDENT";
  const mine=await run("STUDENT");
  assert.equal(mine.rounds.length,1);
  assert.equal(mine.rounds[0].extended,true);
  assert.equal(mine.rounds[0].rows[0].name,"");
  assert.equal(mine.rounds[0].rows[0].done.length,6);
});

