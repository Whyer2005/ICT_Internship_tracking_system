import { useState } from "react";
import type { GlobalReport } from "../../api/globalDashboard";
import { ICT_MAJORS } from "../../utils/majors";
import { HEX_CELLS, HEX_POINTS, MAP_HEIGHT, MAP_WIDTH, provinceAnchor } from "./thaiHexMap";
import { Lane, Ring, Schedule, Tile, date, daysFrom, fmt, percent } from "./shared";
import styles from "./dashboard.module.css";

type Report = GlobalReport["reports"][number];
type Major = Report["majors"][number];

const PHASES = ["PREP", "READY", "INTERNING", "DONE"] as const;
const LABELS = ["เตรียมความพร้อม", "พร้อมฝึกงาน", "กำลังฝึกงาน", "ฝึกงานเสร็จแล้ว"];
const ICONS = ["pending_actions", "verified", "business_center", "school"];
const TONES = [2, 0, 1, 3];
// สีผูกกับสาขา ไม่ใช่ลำดับในรายการ เปลี่ยนภาคเรียนแล้วสีเดิม
const color = (name: string) => {
  const i = ICT_MAJORS.findIndex((m) => m.name === name);
  return i < 0 ? "var(--none)" : `var(--c${i})`;
};
const order = (name: string) => (ICT_MAJORS.findIndex((m) => m.name === name) + 99) % 99;
const sizeOf = (m: Major) => PHASES.reduce((n, k) => n + m.counts[k], 0);

export function Overview({ report, today }: { report: Report; today: string }) {
  const [picked, pick] = useState("");
  const [index, change] = useState(0);
  const majors = report.majors.filter((m) => sizeOf(m)).sort((a, b) => order(a.name) - order(b.name));
  const total = majors.reduce((n, m) => n + sizeOf(m), 0);
  const chosen = majors.find((m) => m.name === picked);
  const count = chosen ? sizeOf(chosen) : total;
  const phase = PHASES.map((k) => (chosen ? chosen.counts[k] : majors.reduce((n, m) => n + m.counts[k], 0)));
  const ready = count - phase[0];
  const allReady = total - majors.reduce((n, m) => n + m.counts.PREP, 0);
  const placed = report.provinces.reduce((n, [, v]) => n + v, 0);
  const toggle = (name: string) => pick(picked === name ? "" : name);
  const schedule = report.schedules[index];

  const lanes: Lane[] = schedule ? schedule.steps.map((s, i) => {
    const extended = i === 0 && schedule.extended;
    const past = !!s.end && s.end < today;
    const before = i > 0 && i < 4 ? schedule.steps.slice(0, i).reverse().find((v) => v.end)?.end || "" : "";
    const start = s.start || (s.end && before <= s.end ? before : "");
    const open = !past && !!start && start <= today;
    return { label: s.label, start, end: s.end, derived: !s.start && !!start, extended,
      state: extended || open ? "active" as const : past ? "done" as const : "plan" as const,
      text: extended ? "เปิดต่อพิเศษ" : past ? "ผ่านกำหนด" : open && s.end ? `เหลือ ${daysFrom(today, s.end)} วัน` : "ตามแผน" };
  }) : [];

  return <>
    <div className={`${styles.board} ${styles.overview}`}>
      <div className={styles.summary} aria-live="polite">
        <small>{chosen ? `สาขา${chosen.name}` : "นิสิตทั้งหมด"} · {report.term}</small>
        <div className={styles.total}>{fmt(count)}<span>คน</span></div>
        {PHASES.map((k, i) => <Tile key={k} icon={ICONS[i]} tone={TONES[i]} label={LABELS[i]} value={`${fmt(phase[i])} คน`} note={percent(phase[i], count)} />)}
        <div className={styles.rings}>
          <Ring tone="blue" value={ready} max={count} label="พร้อมฝึกขึ้นไป" note={`${fmt(ready)} คน`} />
          <Ring tone="green" value={placed} max={allReady} label="ระบุจังหวัดแล้ว" note={`${fmt(placed)} คน`} />
        </div>
      </div>
      <ProvinceMap provinces={report.provinces} />
      <div className={styles.majors}>
        <h2>สัดส่วนตามสาขา</h2>
        {total ? <Donut majors={majors} total={total} picked={picked} toggle={toggle} /> : <p className={styles.empty}>ยังไม่มีนิสิตในภาคเรียนนี้</p>}
        {majors.map((m) => <button type="button" key={m.name} aria-pressed={picked === m.name} onClick={() => toggle(m.name)}>
          <i style={{ background: color(m.name) }} /><span>{m.name}</span><b>{fmt(sizeOf(m))}</b><small>{percent(sizeOf(m), total)}</small>
        </button>)}
        {total > 0 && <p>กดสาขาเพื่อดูสถานะของสาขานั้น</p>}
      </div>
    </div>

    {total > 0 && <section className={styles.strip}>
      <header><h2>จากสาขาสู่สถานะ</h2><small className={styles.wide}>ความหนาของเส้น = จำนวนนิสิต</small></header>
      <Flow majors={majors} picked={picked} toggle={toggle} />
    </section>}

    <section className={styles.strip}>
      <header><h2>กำหนดการของรอบ</h2>
        {report.schedules.length > 0 && <select aria-label="รอบฝึกงาน" value={index} onChange={(e) => change(+e.target.value)}>
          {report.schedules.map((w, i) => <option key={w.id} value={i}>{w.name}{w.personal ? " · ของฉัน" : ""}</option>)}
        </select>}
      </header>
      {!schedule ? <p className={styles.empty}>ยังไม่มีกำหนดการสำหรับภาคเรียนนี้</p> : <>
        {schedule.extended && <aside>เปิดรับ Checklist ต่อจาก {date(schedule.steps[0].end)} โดยไม่ระบุวันปิดใหม่ · กำหนดขอหนังสือและส่งแบบตอบรับยังคงเดิม เวลาเตรียมเอกสารจึงเหลือน้อยลง</aside>}
        <Schedule lanes={lanes} today={today} caption={`${schedule.status} · วันนี้ ${date(today)} · แถบเส้นประนับต่อจากกำหนดของขั้นก่อนหน้า · วันสัมภาษณ์ขึ้นกับสถานประกอบการ`} />
      </>}
    </section>
    <p className={styles.foot}>นับตามรอบออกฝึกหรือภาคเรียนในประวัติ ไม่รวมผู้ถอนตัวและผู้ที่ยังไม่ออกฝึกรอบนี้</p>
  </>;
}

function Donut({ majors, total, picked, toggle }: { majors: Major[]; total: number; picked: string; toggle: (name: string) => void }) {
  const chosen = majors.find((m) => m.name === picked);
  let from = 0;
  return <svg className={styles.donut} viewBox="0 0 200 200" role="img" aria-label="กราฟวงกลมสัดส่วนนิสิตแยกตามสาขา">
    {majors.map((m) => {
      const share = (100 * sizeOf(m)) / total;
      const offset = from;
      from += share;
      const gap = majors.length > 1 ? Math.min(0.7, share / 3) : 0;
      return <circle key={m.name} cx="100" cy="100" r="78" pathLength="100" stroke={color(m.name)} strokeWidth={picked === m.name ? 30 : 22}
        strokeDasharray={`${share - gap} 100`} strokeDashoffset={-offset} transform="rotate(-90 100 100)" opacity={chosen && chosen !== m ? 0.3 : 1}
        onClick={() => toggle(m.name)}><title>{`${m.name} · ${fmt(sizeOf(m))} คน (${percent(sizeOf(m), total)})`}</title></circle>;
    })}
    <text x="100" y="104" textAnchor="middle">{chosen ? percent(sizeOf(chosen), total) : majors.length}</text>
    <text x="100" y="122" textAnchor="middle">{chosen ? "ของทั้งหมด" : "สาขา"}</text>
  </svg>;
}

function ProvinceMap({ provinces }: { provinces: Report["provinces"] }) {
  const [picked, pick] = useState("");
  const counts = new Map(provinces);
  const max = provinces[0]?.[1] || 1;
  const names = provinces.slice(0, 6).map(([name]) => name);
  if (picked && !names.includes(picked)) names.push(picked);
  const pins = names.flatMap((name) => {
    const a = provinceAnchor(name);
    return a ? [{ name, ...a, cx: 0, cy: a.y }] : [];
  }).sort((a, b) => a.x - b.x);
  // ป้ายอยู่ข้างแผนที่ ซ้าย/ขวาข้างละครึ่ง แล้วดันลงไม่ให้ทับกัน
  const half = Math.floor(pins.length / 2);
  [pins.slice(0, half), pins.slice(half)].forEach((side, right) => {
    side.sort((a, b) => a.y - b.y).forEach((p, i) => {
      p.cx = right ? MAP_WIDTH - 78 : 78;
      p.cy = Math.max(p.y, 40, i ? side[i - 1].cy + 82 : 0);
    });
    const over = side.length ? side[side.length - 1].cy - (MAP_HEIGHT - 40) : 0;
    if (over > 0) side.forEach((p) => { p.cy -= over; });
  });
  return <div className={styles.map}>
    <div>
      <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} role="img" aria-label="แผนที่จังหวัดที่ออกฝึกงาน">
        {HEX_CELLS.map((c) => {
          const n = counts.get(c.province) || 0;
          return <polygon key={`${c.x},${c.y}`} points={HEX_POINTS} transform={`translate(${c.x} ${c.y})`}
            data-on={n > 0 || undefined} data-picked={(n > 0 && picked === c.province) || undefined}
            style={n ? { fillOpacity: 0.4 + (0.6 * n) / max } : undefined}
            onClick={n ? () => pick(picked === c.province ? "" : c.province) : undefined}><title>{`${c.province} · ${fmt(n)} คน`}</title></polygon>;
        })}
        {pins.map((p) => {
          const edge = p.cx < MAP_WIDTH / 2 ? p.cx + 70 : p.cx - 70;
          return <g key={p.name} className={styles.leader}>
            <path d={`M${p.x} ${p.y}C${(p.x + edge) / 2} ${p.y} ${(p.x + edge) / 2} ${p.cy} ${edge} ${p.cy}`} /><circle cx={p.x} cy={p.y} r="4.5" />
          </g>;
        })}
      </svg>
      {pins.map((p) => <button type="button" key={p.name} className={styles.pin} aria-pressed={picked === p.name} onClick={() => pick(picked === p.name ? "" : p.name)}
        style={{ left: (100 * p.cx) / MAP_WIDTH + "%", top: (100 * p.cy) / MAP_HEIGHT + "%" }}>
        <span className="material-icons" aria-hidden="true">location_city</span><span><small>{p.name}</small><b>{fmt(counts.get(p.name) || 0)} คน</b></span>
      </button>)}
    </div>
    <h2>จังหวัดที่ออกฝึกงาน</h2>
    {provinces.length ? <ul>{provinces.map(([name, n]) => <li key={name} data-picked={picked === name || undefined}>
      <button type="button" onClick={() => pick(picked === name ? "" : name)}>{name}<b>{fmt(n)}</b></button></li>)}</ul>
      : <p>ยังไม่มีข้อมูลจังหวัดในภาคเรียนนี้</p>}
    <p>ทุกสาขา · เฉพาะผู้พร้อมฝึกขึ้นไปที่มีข้อมูลจังหวัด · แผนที่เป็นภาพโดยประมาณ</p>
  </div>;
}

/** เส้นไหลจากสาขาไปยังสถานะ (จอเล็กแสดงเป็นตารางแทน) */
function Flow({ majors, picked, toggle }: { majors: Major[]; picked: string; toggle: (name: string) => void }) {
  // จอเล็กไม่มีเส้นไหล จึงเปิดตารางไว้เลย
  const [table] = useState(() => matchMedia("(max-width:760px)").matches);
  const W = 1000, GAP = 12, MIN = 44;
  const sums = PHASES.map((k) => majors.reduce((n, m) => n + m.counts[k], 0));
  const total = sums.reduce((a, b) => a + b, 0);
  const unit = 200 / total;
  const stack = (sizes: number[], height: number) => {
    const boxes = sizes.map((n) => Math.max(MIN, n * unit));
    let y = (height - boxes.reduce((a, b) => a + b, 0) - GAP * (boxes.length - 1)) / 2;
    return boxes.map((h) => { const box = { y, h }; y += h + GAP; return box; });
  };
  const tall = (sizes: number[]) => sizes.reduce((n, v) => n + Math.max(MIN, v * unit) + GAP, -GAP);
  const sizes = majors.map(sizeOf);
  const H = Math.max(tall(sizes), tall(sums));
  const from = stack(sizes, H), to = stack(sums, H);
  const outAt = from.map((b, i) => b.y + (b.h - sizes[i] * unit) / 2);
  const inAt = to.map((b, i) => b.y + (b.h - sums[i] * unit) / 2);
  const links = majors.flatMap((m, i) => PHASES.flatMap((k, j) => {
    const n = m.counts[k];
    if (!n) return [];
    const w = n * unit, a = outAt[i] + w / 2, b = inAt[j] + w / 2;
    outAt[i] += w; inAt[j] += w;
    return [{ m, j, n, w, d: `M290 ${a}C500 ${a} 500 ${b} 710 ${b}` }];
  }));
  return <div className={styles.flow}>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="จำนวนนิสิตจากแต่ละสาขาไปยังแต่ละสถานะ">
      <defs>{links.map((l, i) => <linearGradient key={i} id={`flow${i}`} gradientUnits="userSpaceOnUse" x1="290" x2="710" y1="0" y2="0">
        <stop stopColor={color(l.m.name)} /><stop offset="1" stopColor={`var(--c${TONES[l.j]})`} />
      </linearGradient>)}</defs>
      {links.map((l, i) => <path key={i} d={l.d} stroke={`url(#flow${i})`} strokeWidth={Math.max(1.5, l.w)} opacity={picked && picked !== l.m.name ? 0.08 : 0.55}>
        <title>{`${l.m.name} → ${LABELS[l.j]} · ${fmt(l.n)} คน`}</title></path>)}
      {majors.map((m, i) => <g key={m.name} className={styles.from} data-dim={(picked && picked !== m.name) || undefined} onClick={() => toggle(m.name)}>
        <rect y={from[i].y} width="290" height={from[i].h} rx="8" /><rect y={from[i].y} x="285" width="5" height={from[i].h} fill={color(m.name)} />
        <text x="16" y={from[i].y + from[i].h / 2 + 5}>{m.name}</text><text x="270" y={from[i].y + from[i].h / 2 + 5} textAnchor="end">{fmt(sizes[i])}</text>
      </g>)}
      {PHASES.map((k, j) => <g key={k} className={styles.to}>
        <rect x="710" y={to[j].y} width="290" height={to[j].h} rx="8" style={{ fill: `var(--p${j})` }} />
        <text x="728" y={to[j].y + to[j].h / 2 + 5}>{LABELS[j]}</text><text x="982" y={to[j].y + to[j].h / 2 + 5} textAnchor="end">{fmt(sums[j])} คน</text>
      </g>)}
    </svg>
    <details open={table}><summary>ดูเป็นตาราง</summary><div><table>
      <thead><tr><th>สาขา</th>{LABELS.map((l) => <th key={l}>{l}</th>)}<th>รวม</th></tr></thead>
      <tbody>{majors.map((m, i) => <tr key={m.name}><th>{m.name}</th>{PHASES.map((k) => <td key={k}>{fmt(m.counts[k])}</td>)}<td>{fmt(sizes[i])}</td></tr>)}</tbody>
    </table></div></details>
  </div>;
}
