"use client";
import { useEffect, useState } from "react";
import type { TimelineData } from "../../api/timeline";
import css from "./timeline.module.css";

const stages = [
  ["เตรียมความพร้อม","ตรวจข้อมูลและ UP23 สะสมชั่วโมง แล้วอัปโหลด CV","#5754d8","personal"],
  ["ยื่น Checklist","ยื่นข้อมูลบริษัทและติดตามผลตรวจ","#3577e7","checklist"],
  ["ขอหนังสือ","ขอหนังสืออนุเคราะห์จากคณะ","#038cac","submission"],
  ["สัมภาษณ์ / แบบตอบรับ","สัมภาษณ์และส่งแบบตอบรับ","#a254b3","submission"],
  ["ฝึกงาน","ตรวจหนังสือส่งตัวและเริ่มฝึก","#138976","submission"],
  ["จบ","ตรวจสอบวันสิ้นสุดการฝึกงาน","#397346","submission"]
];
const format = (d:string) => d ? new Date(d+"T00:00:00Z").toLocaleDateString("th-TH",
  {day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Bangkok"}) : "ยังไม่กำหนด";
type Round = TimelineData["rounds"][number];

export function Timeline({compact=false}:{compact?:boolean}) {
  const [data,setData] = useState<TimelineData>();
  const [error,setError] = useState(0);
  const [id,setId] = useState(-1);
  useEffect(()=>{
    const controller = new AbortController();
    fetch("/api/timeline",{cache:"no-store",signal:controller.signal}).then(async r=>{
      if(!r.ok){setError(r.status);return;}
      const payload:TimelineData = await r.json();
      setData(payload);
    }).catch(()=>{if(!controller.signal.aborted)setError(500);});
    return ()=>controller.abort();
  },[]);
  const rounds = data?.rounds || [];
  const current = rounds.find(w=>w.id===id) || rounds.find(w=>w.active && w.rows.length) ||
    rounds.find(w=>w.dates[5]>= (data?.today || "") && w.rows.length) || rounds.find(w=>w.active) || rounds.at(-1);
  return <section className={css.panel}>
    <div className={css.head}>
      <strong>Timeline · ขั้นตอนการฝึกงาน</strong>
      {data && !data.personal && current && !compact && <>
        <select aria-label="สาขา" value={current.major} onChange={e=>{
          const matches=rounds.filter(w=>w.major===e.target.value);
          setId((matches.find(w=>w.active) || matches[0]).id);
        }}>{[...new Set(rounds.map(w=>w.major))].map(m=><option key={m}>{m}</option>)}</select>
        <select aria-label="รอบฝึกงาน" value={current.id} onChange={e=>setId(+e.target.value)}>
          {rounds.filter(w=>w.major===current.major).map(w=><option key={w.id} value={w.id}>{w.label}</option>)}
        </select>
      </>}
      {current && (compact || data?.personal) && <span>{current.major} · {current.label}</span>}
      {compact && <a href="/timeline">เปิด Timeline →</a>}
      <a href="/calendar">ดูปฏิทินคณะ →</a>
    </div>
    {error ? <a href={error===401?"/login":"/timeline"}>{error===401?"เข้าสู่ระบบ":error===403?"ไม่มีสิทธิ์ในบทบาทนี้":"โหลดเส้นเวลาไม่สำเร็จ · ลองอีกครั้ง"}</a>
      : !data ? "กำลังโหลด…" : current ? <Track key={current.id} round={current} today={data.today} personal={data.personal} compact={compact}/>
      : "ยังไม่มีรอบออกฝึกในขอบเขตของคุณ"}
    {!!data?.unassigned && <p>ยังไม่พบรอบที่ตรงกับนิสิต {data.unassigned} คน จึงไม่รวมในยอดรายรอบ</p>}
  </section>;
}

function Track({round,today,personal,compact}:{round:Round;today:string;personal:boolean;compact:boolean}) {
  const [list,show] = useState(-1);
  const {dates,open,rows,extended}=round;
  const range=[...dates,open].filter(Boolean).sort();
  const first=range[0], last=range[range.length-1];
  const pos=first && first!==last ? Math.max(0,Math.min(100,100*(Date.parse(today)-Date.parse(first))/(Date.parse(last)-Date.parse(first)))) : 0;
  const marks=stages.map(([label,note,color,tab],i)=>{
    const pending=rows.filter(r=>!r.done[i]);
    const late=pending.filter(r=>dates[i] && today>dates[i] && !(i===1 && extended) && !(i===0 && r.trained));
    const active=personal && rows[0]?.done.indexOf(false)===i;
    const state=!pending.length?"เสร็จแล้ว":late.length?"เลยกำหนด":active?"กำลังทำ":"รอดำเนินการ";
    return {label,note,tab,pending,late,active,state,color:late.length?"#c02640":color};
  });
  const selected=marks[list];
  return <>
    {!compact && <div className={css.calendar}>
      <span>{format(first)}</span><b>วันนี้ · {format(today)} {today<first?"(ก่อนเริ่ม)":today>last?"(หลังสิ้นสุด)":""}</b><span>{format(last)}</span>
      {first && <div><i style={{width:pos+"%"}}/></div>}
    </div>}
    <div className={css.track}>
      {marks.map((m,i)=><div key={m.label} className={css.stage} style={{color:m.color}}>
        <div className={css.pin} aria-current={m.active?"step":undefined}>{personal && !m.pending.length?"✓":i+1}</div>
        <strong>{m.label}</strong>
        {!compact && <>
          <small>{i===0?"ปิดรับชั่วโมง ":i===1?format(open)+" – ":i===4?"เริ่ม ":""}{format(dates[i])}</small>
          <p>{m.note}</p>
        </>}
        {personal ? <a href={"/status-all?tab="+m.tab}>{m.active && m.late.length?"ปัจจุบัน · ":""}{m.state} ↗</a> :
          <button aria-expanded={list===i} onClick={()=>show(list===i?-1:i)}>ค้าง {m.pending.length} คน · เลยกำหนด {m.late.length} คน</button>}
      </div>)}
    </div>
    {extended && <p>เปิดรับ Checklist ต่อเป็นกรณีพิเศษ ยังไม่ระบุวันปิดใหม่ กำหนดขอหนังสือและส่งแบบตอบรับยังคงเดิม</p>}
    {selected && <div className={css.list}><strong>{selected.label} · รายชื่อผู้ค้าง รวมผู้เลยกำหนด</strong>
      {!selected.pending.length && <p>ไม่มีงานค้าง</p>}
      {selected.pending.map(r=><div key={r.code}>{r.code} · {r.name}
        {selected.late.includes(r) && <b>เลยกำหนด</b>}</div>)}
    </div>}
  </>;
}
