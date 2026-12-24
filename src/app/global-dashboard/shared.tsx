import styles from "./dashboard.module.css";

export const fmt = (n: number) => n.toLocaleString("th-TH");
export const percent = (n: number, total: number) => (total ? ((100 * n) / total).toFixed(1) + "%" : "—");
export const daysFrom = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

const thai = (v: string, options: Intl.DateTimeFormatOptions) =>
  new Date(v + "T00:00:00+07:00").toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", ...options });
export const date = (v: string) => (v ? thai(v, { day: "numeric", month: "short", year: "numeric" }) : "ไม่ระบุ");
export const shortDate = (v: string) => (v ? thai(v, { day: "numeric", month: "short", year: "2-digit" }) : "");

/** ช่วงวัน: ปีเดียวกันบอกปีครั้งเดียว เช่น "2 พ.ย. – 29 ธ.ค. 69" */
export const range = (a: string, b: string) =>
  `${a.slice(0, 4) === b.slice(0, 4) ? thai(a, { day: "numeric", month: "short" }) : shortDate(a)} – ${shortDate(b)}`;

export function Ring({ value, max, label, note, tone }: { value: number; max: number; label: string; note: string; tone: "blue" | "green" }) {
  const rate = max ? Math.min(100, Math.round((100 * value) / max)) : 0;
  return (
    <div className={styles.ring} data-tone={tone}>
      <svg viewBox="0 0 64 64" role="img" aria-label={`${label} ${max ? rate + "%" : "ไม่มีข้อมูล"}`}>
        <circle cx="32" cy="32" r="28" />
        <circle cx="32" cy="32" r="28" pathLength="100" strokeDasharray={`${rate} 100`} transform="rotate(-90 32 32)" opacity={rate ? 1 : 0} />
        <text x="32" y="36.5" textAnchor="middle">{max ? rate + "%" : "—"}</text>
      </svg>
      <div><b>{note}</b><small>{label}</small></div>
    </div>
  );
}

export function Tile({ icon, tone, label, value, note, alert }: { icon: string; tone: number; label: string; value: string; note?: string; alert?: boolean }) {
  return (
    <div className={styles.tile} data-alert={alert || undefined}>
      <span className="material-icons" aria-hidden="true" style={{ background: alert ? "var(--late)" : `var(--c${tone})` }}>{icon}</span>
      <div><small>{label}</small><b>{value}</b>{note && <small>{note}</small>}</div>
    </div>
  );
}

export interface Lane {
  label: string;
  start: string;
  end: string;
  /** ระบบไม่ได้เก็บวันเริ่ม: นับต่อจากกำหนดของขั้นก่อนหน้า */
  derived?: boolean;
  state: "done" | "late" | "active" | "plan";
  extended?: boolean;
  text: string;
}

/** แถบกำหนดการตามปฏิทินจริง: หนึ่งแถวต่อหนึ่งกิจกรรม มีเส้นวันนี้ */
export function Schedule({ lanes, today, caption }: { lanes: Lane[]; today: string; caption: string }) {
  const dated = lanes.filter((l) => l.end || l.start);
  const all = dated.flatMap((l) => [l.start, l.end]).filter(Boolean).sort();
  if (!all.length) return <p className={styles.empty}>เจ้าหน้าที่ยังไม่กำหนดวันของรอบนี้</p>;
  const first = Date.parse(all[0].slice(0, 8) + "01");
  const endDay = new Date(all[all.length - 1]);
  const last = Date.UTC(endDay.getUTCFullYear(), endDay.getUTCMonth() + 1, 1);
  const at = (v: string) => Math.max(0, Math.min(100, (100 * (Date.parse(v) - first)) / (last - first)));
  const months: string[] = [];
  for (let d = new Date(first); d.getTime() < last; d.setUTCMonth(d.getUTCMonth() + 1)) months.push(d.toISOString().slice(0, 10));
  const every = Math.ceil(months.length / 12);
  const nowVisible = Date.parse(today) >= first && Date.parse(today) <= last;
  const now = at(today);
  return (
    <div className={styles.schedule}>
      <div className={styles.months} aria-hidden="true">
        {months.map((m, i) => i % every === 0 && (
          <span key={m} data-minor={(i / every) % 2 === 1 || undefined} style={{ left: at(m) + "%" }}>
            {thai(m, { month: "short", year: "2-digit" })}
          </span>
        ))}
        {nowVisible && <b style={{ left: `clamp(38px, ${now}%, calc(100% - 38px))` }}>วันนี้</b>}
      </div>
      {dated.map((l) => {
        const from = l.start ? at(l.start) : at(l.end);
        const to = l.end ? at(l.end) : from;
        return (
          <div className={styles.lane} key={l.label} data-state={l.state}>
            <div>
              <b>{l.label}</b>
              <small>{l.start && l.end ? `${l.derived ? "ต่อจาก " : ""}${range(l.start, l.end)}` : l.end ? `ภายใน ${shortDate(l.end)}` : `เริ่ม ${shortDate(l.start)}`}</small>
            </div>
            <div className={styles.rail}>
              {nowVisible && <u style={{ left: now + "%" }} />}
              {l.start && l.end ? <i data-derived={l.derived || undefined} style={{ left: from + "%", width: Math.max(0.8, to - from) + "%" }} />
                : <i data-point="" style={{ left: to + "%" }} />}
              {l.extended && now > to && <i data-extended="" style={{ left: to + "%", width: now - to + "%" }} />}
            </div>
            <em>{l.text}</em>
          </div>
        );
      })}
      <p>{caption}</p>
    </div>
  );
}
