import { useState } from "react";
import type { GlobalReport } from "../../api/globalDashboard";
import { Lane, Ring, Schedule, Tile, date, daysFrom, range, shortDate } from "./shared";
import styles from "./dashboard.module.css";

type JourneyData = NonNullable<GlobalReport["journey"]>;

const ICONS = ["person", "fact_check", "timer", "description", "checklist", "rate_review", "mail", "forum", "assignment_turned_in", "local_shipping", "business_center", "flag"];
// ความสูงของจุดบนเส้นทาง (%): จุดบนมีป้ายด้านบน จุดล่างมีป้ายด้านล่าง
const HEIGHT = [60, 40, 66, 34, 62, 42, 68, 36, 60, 40, 66, 34];
const x = (i: number) => ((i + 0.5) * 100) / HEIGHT.length;
// 6 ช่วงเดียวกับหน้า Timeline ที่ทุกบทบาทใช้ร่วมกัน
const STAGES = [
  { label: "เตรียมความพร้อม", steps: [0, 1, 2, 3] },
  { label: "ยื่น Checklist", steps: [4, 5] },
  { label: "ขอหนังสือ", steps: [6] },
  { label: "สัมภาษณ์ / แบบตอบรับ", steps: [7, 8] },
  { label: "ฝึกงาน", steps: [9, 10] },
  { label: "จบ", steps: [11] },
];
const CHECKLIST = 4;
const left = (n: number) => (n > 0 ? `เหลือ ${n} วัน` : n === 0 ? "ครบกำหนดวันนี้" : `เลยมาแล้ว ${-n} วัน`);

export function Journey({ journey, today }: { journey: JourneyData; today: string }) {
  const { steps, extended, term, hours } = journey;
  const current = steps.findIndex((s) => !s.complete);
  const [picked, pick] = useState(current < 0 ? steps.length - 1 : current);
  const completed = steps.filter((s) => s.complete).length;

  const isExtended = (i: number) => extended && i === CHECKLIST && !steps[i].complete;
  const isLate = (i: number) => !steps[i].complete && !!steps[i].end && steps[i].end < today && !isExtended(i);
  const status = (i: number) => {
    const s = steps[i];
    if (s.complete) return { key: "done", text: "เสร็จแล้ว" };
    if (isLate(i)) return { key: "late", text: "เกินกำหนด" };
    if (s.fix) return { key: "fix", text: "ต้องแก้ไข" };
    if (isExtended(i)) return { key: "active", text: "เปิดต่อพิเศษ" };
    if (s.waiting) return { key: "active", text: "รอตรวจสอบ" };
    if (i === current) return { key: "active", text: "กำลังทำ" };
    if (i === CHECKLIST && s.start && s.start <= today) return { key: "open", text: "เปิดรับอยู่" };
    return i < CHECKLIST ? { key: "open", text: "ทำได้เลย" } : { key: "plan", text: "ยังไม่ถึง" };
  };
  const when = (i: number) => {
    const s = steps[i];
    if (s.start && s.end) return range(s.start, s.end);
    if (s.end) return `ภายใน ${shortDate(s.end)}`;
    return s.start ? `เริ่ม ${shortDate(s.start)}` : "";
  };

  const pending = steps.map((s, i) => ({ ...s, i })).filter((s) => !s.complete && s.end && !isExtended(s.i))
    .sort((a, b) => a.end.localeCompare(b.end));
  const overdue = pending.filter((s) => s.end < today);
  const next = pending.find((s) => s.end >= today);

  const lane = (i: number, label: string, start = steps[i].start, derived = false): Lane => {
    const { key, text } = status(i);
    const s = steps[i];
    return { label, start: derived && start > s.end ? "" : start, end: s.end, derived, extended: isExtended(i),
      state: key === "done" ? "done" : key === "late" ? "late" : key !== "plan" ? "active" : "plan",
      text: s.complete || !s.end || isExtended(i) ? text : left(daysFrom(today, s.end)) };
  };
  const lanes = [
    lane(2, "สะสมชั่วโมงอบรม"), lane(4, "ยื่น Checklist"),
    lane(6, "ขอหนังสือ", steps[4].end, true), lane(8, "ส่งแบบตอบรับ", steps[6].end, true),
    lane(11, "ออกฝึกงาน"),
  ];

  const s = steps[picked];
  const mark = status(picked);
  const after = steps.slice(picked + 1).map((v, i) => ({ ...v, i: picked + 1 + i })).find((v) => v.end && !v.complete);

  return <>
    <div className={styles.board}>
      <div className={styles.summary}>
        <small>ทำเสร็จแล้ว · ภาคเรียน {term}</small>
        <div className={styles.total}>{completed}<span>/ {steps.length} ขั้นตอน</span></div>
        <Tile icon={current < 0 ? "emoji_events" : ICONS[current]} tone={0} label="ตอนนี้อยู่ขั้น"
          value={current < 0 ? "เสร็จครบทุกขั้นตอน" : steps[current].label} note={current < 0 ? "" : `ขั้นที่ ${current + 1} · ${status(current).text}`} />
        <Tile icon="event" tone={1} label="กำหนดถัดไป" value={next ? date(next.end) : "ไม่มีกำหนดค้าง"}
          note={next && `${next.label} · ${left(daysFrom(today, next.end))}`} />
        <Tile icon={overdue.length ? "warning" : "task_alt"} tone={3} alert={overdue.length > 0} label="เกินกำหนด"
          value={overdue.length ? `${overdue.length} รายการ` : "ไม่มี"} note={overdue.map((v) => v.label).join(", ")} />
        <div className={styles.rings}>
          <Ring tone="blue" value={completed} max={steps.length} label="ความคืบหน้า" note={`${completed}/${steps.length} ขั้น`} />
          <Ring tone="green" value={hours.done} max={hours.need} label="ชั่วโมงอบรม" note={`${hours.done}/${hours.need} ชม.`} />
        </div>
      </div>

      <div className={styles.network}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {steps.slice(2).map((_, i) => <line key={i} className={styles.web} x1={x(i)} y1={HEIGHT[i]} x2={x(i + 2)} y2={HEIGHT[i + 2]} />)}
          {steps.slice(1).map((_, i) => <line key={i} data-done={(steps[i].complete && (steps[i + 1].complete || i + 1 === current)) || undefined} x1={x(i)} y1={HEIGHT[i]} x2={x(i + 1)} y2={HEIGHT[i + 1]} />)}
        </svg>
        <ol>
          {steps.map((v, i) => {
            const st = status(i);
            return <li key={v.label} data-side={HEIGHT[i] < 50 ? "up" : "down"} data-status={st.key} style={{ left: x(i) + "%", top: HEIGHT[i] + "%" }}>
              <button type="button" aria-pressed={picked === i} aria-current={current === i ? "step" : undefined} onClick={() => pick(i)}>
                <span className={styles.node}><span className="material-icons" aria-hidden="true">{v.complete ? "check" : ICONS[i]}</span></span>
                <span className={styles.label}>
                  {current === i && <strong>คุณอยู่ตรงนี้</strong>}
                  <b>{i + 1}. {v.label}</b>
                  <small><span>{st.text}</span>{when(i) && <span>{when(i)}</span>}</small>
                </span>
              </button>
            </li>;
          })}
        </ol>
      </div>
    </div>

    <section className={styles.detail} data-status={mark.key} aria-live="polite">
      <span className="material-icons" aria-hidden="true">{ICONS[picked]}</span>
      <div>
        <small>ขั้นที่ {picked + 1} จาก {steps.length}</small>
        <h2>{s.label} <em>{mark.text}</em></h2>
        <p>{s.note}</p>
      </div>
      <dl>
        <div><dt>เริ่ม</dt><dd>{date(s.start)}</dd></div>
        <div><dt>{isExtended(picked) ? "กำหนดเดิม" : "สิ้นสุด"}</dt><dd>{date(s.end)}{s.end && !s.complete && !isExtended(picked) && <small>{left(daysFrom(today, s.end))}</small>}</dd></div>
        <div><dt>รายการ</dt><dd>{s.count || "—"}</dd></div>
      </dl>
      <a href={s.href}>{s.complete ? "ดูรายละเอียด" : s.waiting ? "ติดตามผล" : "ไปทำขั้นนี้"}<span className="material-icons" aria-hidden="true">arrow_forward</span></a>
      {isExtended(picked) ? <aside>เปิดรับต่อเป็นกรณีพิเศษ ยังไม่ระบุวันปิดใหม่{after && ` · กำหนด “${after.label}” ยังเป็น ${date(after.end)} (${left(daysFrom(today, after.end))}) ยิ่งยื่นช้า เวลาทำขั้นถัดไปยิ่งน้อยลง`}</aside>
        : isLate(picked) && <aside data-late="">เลยกำหนดแล้ว{after && ` · ขั้นที่กระทบต่อ: “${after.label}” ภายใน ${date(after.end)} (${left(daysFrom(today, after.end))})`}</aside>}
    </section>

    <section className={styles.strip}>
      <div className={styles.stages}>
        {STAGES.map((g, i) => {
          const done = g.steps.filter((n) => steps[n].complete).length;
          return <button type="button" key={g.label} aria-pressed={g.steps.includes(picked)} style={{ flexGrow: g.steps.length }}
            onClick={() => pick(g.steps.find((n) => !steps[n].complete) ?? g.steps[0])}>
            <i><u style={{ width: (100 * done) / g.steps.length + "%", background: `var(--c${[0, 6, 1, 4, 3, 2][i]})` }} /></i>
            <b>{g.label}</b><small>{done}/{g.steps.length}</small>
          </button>;
        })}
      </div>
      <header><h2>กำหนดการของฉัน</h2><small>วันนี้ {date(today)}</small></header>
      <Schedule lanes={lanes} today={today} caption="แถบเส้นประ: ระบบเก็บแค่วันสิ้นสุด จึงนับต่อจากกำหนดของขั้นก่อนหน้า · วันสัมภาษณ์ขึ้นกับสถานประกอบการ" />
    </section>
  </>;
}
