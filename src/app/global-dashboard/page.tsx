"use client";

import { useEffect, useState } from "react";
import type { GlobalReport } from "../../api/globalDashboard";
import { Journey } from "./Journey";
import { Overview } from "./Overview";
import styles from "./dashboard.module.css";

const THEME_KEY = "global-dashboard-theme";

export default function Dashboard() {
  const [data, setData] = useState<GlobalReport>();
  const [stats, setStats] = useState(false);
  const [error, setError] = useState(0);
  const [term, setTerm] = useState("");
  const [dark, setDark] = useState(false);
  useEffect(() => {
    try { setDark(localStorage.getItem(THEME_KEY) === "dark"); } catch { /* เบราว์เซอร์ปิดการเก็บข้อมูล: ใช้ธีมสว่าง */ }
    const controller = new AbortController();
    fetch("/api/global-dashboard", { signal: controller.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) { setError(r.status); return; }
        const result: GlobalReport = await r.json();
        setTerm(result.preferred || result.reports[0]?.term || "");
        setStats(!result.student);
        setData(result);
      }).catch(() => { if (!controller.signal.aborted) setError(500); });
    return () => controller.abort();
  }, []);
  const switchTheme = () => {
    setDark(!dark);
    try { localStorage.setItem(THEME_KEY, dark ? "light" : "dark"); } catch { /* จำธีมไม่ได้ แต่ยังสลับได้ */ }
  };
  const report = data?.reports.find((r) => r.term === term);
  return <main className={styles.page} data-theme={dark ? "dark" : "light"}>
    <nav className={styles.topbar}>
      <strong><i aria-hidden="true" /> ICT <span>Global Dashboard</span></strong>
      {data?.student && <>
        <button type="button" aria-pressed={!stats} onClick={() => setStats(false)}>เส้นทางของฉัน</button>
        <button type="button" aria-pressed={stats} onClick={() => setStats(true)}>สถิติภาพรวม</button>
        <a href="/student-dashboard">หน้าหลัก</a>
      </>}
      <button type="button" className={styles.theme} aria-label={dark ? "ใช้ธีมสว่าง" : "ใช้ธีมมืด"} onClick={switchTheme}>
        <span className="material-icons" aria-hidden="true">{dark ? "light_mode" : "dark_mode"}</span>
      </button>
    </nav>
    <div className={styles.content}>
      <header className={styles.heading}>
        <h1>{stats ? "ภาพรวมการฝึกงาน" : "เส้นทางการฝึกงานของฉัน"}</h1>
        {stats && report && <label>ภาคเรียน / ปีการศึกษา
          <select value={term} onChange={(e) => setTerm(e.target.value)}>
            {data?.reports.map((r) => <option key={r.term}>{r.term}</option>)}
          </select></label>}
      </header>
      {error ? <section className={styles.strip} role="alert">{error === 401 || error === 403
        ? <a href="/login">กรุณาเข้าสู่ระบบเพื่อดูรายงาน</a>
        : <button type="button" onClick={() => location.reload()}>โหลดข้อมูลไม่สำเร็จ · ลองอีกครั้ง</button>}</section>
        : !data ? <section className={styles.strip} role="status">กำลังโหลดข้อมูล…</section>
        : !stats ? data.journey ? <Journey journey={data.journey} today={data.today} />
          : <section className={styles.strip}>ยังไม่มีข้อมูลการฝึกงานที่กำลังดำเนินการ <a href="/student-dashboard">ตรวจสอบสถานะนิสิต</a></section>
        : report ? <Overview key={term} report={report} today={data.today} />
        : <section className={styles.strip}>ยังไม่มีข้อมูลรอบฝึกงาน</section>}
    </div>
  </main>;
}
