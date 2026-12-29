"use client";

import { useEffect, useState } from "react";
import type { GlobalReport } from "../../api/globalDashboard";
import { left, readJourney, type JourneyData } from "./journeyStatus";
import { date, daysFrom } from "./shared";
import css from "./overview.module.css";

/** สรุปบนสุดของหน้าแรกนิสิต: ตอนนี้อยู่ขั้นไหน ต้องทำอะไรต่อ ทำไปแล้วเท่าไร (ข้อมูลชุดเดียวกับหน้า Global Dashboard) */
export function StudentOverview({ name }: { name: string }) {
  const [data, setData] = useState<GlobalReport | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/global-dashboard", { cache: "no-store", signal: controller.signal })
      .then(async (r) => setData(r.ok ? await r.json() : null))
      .catch(() => { if (!controller.signal.aborted) setData(null); });
    return () => controller.abort();
  }, [attempt]);

  return <section className={css.hero} aria-label="สรุปความคืบหน้าการฝึกงาน" aria-busy={data === undefined}>
    <header>
      <h1>สวัสดี {name}</h1>
      {data?.journey && <p>ภาคเรียน {data.journey.term}</p>}
    </header>
    {data?.journey ? <Progress journey={data.journey} today={data.today} />
      : <div className={css.empty} role="status">
        <p>{data === undefined ? "กำลังโหลดความคืบหน้า…" : data ? "ยังไม่มีข้อมูลการฝึกงานที่กำลังดำเนินการ" : "โหลดความคืบหน้าไม่สำเร็จ"}</p>
        {data === null && <button type="button" onClick={() => { setData(undefined); setAttempt(attempt + 1); }}>ลองอีกครั้ง</button>}
      </div>}
  </section>;
}

function Progress({ journey, today }: { journey: JourneyData; today: string }) {
  const { steps } = journey;
  const { current, completed, status, action, isExtended } = readJourney(journey, today);
  const rate = Math.round((100 * completed) / steps.length);
  const step = steps[current];
  const mark = step && status(current);
  return <>
    <div className={css.now}>
      {step ? <>
        <h2>ตอนนี้: {step.label} <em data-status={mark.key}>{mark.text}</em></h2>
        <p>{step.note}</p>
        {step.end && !isExtended(current) && <p>ภายใน {date(step.end)} · {left(daysFrom(today, step.end))}</p>}
        <a href={step.href}>{action(current)}<span className="material-icons" aria-hidden="true">arrow_forward</span></a>
      </> : <><h2>เสร็จครบทุกขั้นตอน</h2><p>คุณทำขั้นตอนของรอบนี้ครบแล้ว</p></>}
    </div>
    <div className={css.progress}>
      <p>ความคืบหน้าทั้งหมด</p>
      <p className={css.rate}>{completed}<span>จาก {steps.length} ขั้นตอน</span></p>
      <div role="progressbar" aria-label="ความคืบหน้าทั้งหมด" aria-valuenow={rate} aria-valuemin={0} aria-valuemax={100}><i style={{ width: rate + "%" }} /></div>
      <a href="/global-dashboard">ดูเส้นทางทั้งหมด</a>
    </div>
  </>;
}
