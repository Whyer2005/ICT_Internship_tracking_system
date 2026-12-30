import type { GlobalReport } from "../../api/globalDashboard";

export type JourneyData = NonNullable<GlobalReport["journey"]>;

/** ลำดับขั้น "ยื่น Checklist" (0–11) ซึ่งมีวันเปิดรับและการเปิดต่อพิเศษ */
export const CHECKLIST = 4;
export const left = (n: number) => (n > 0 ? `เหลือ ${n} วัน` : n === 0 ? "ครบกำหนดวันนี้" : `เลยมาแล้ว ${-n} วัน`);

/** อ่านสถานะของแต่ละขั้น (ใช้ร่วมกันระหว่างหน้า Global Dashboard ของนิสิตและสรุปบนหน้าแรกนิสิต) */
export function readJourney({ steps, extended }: JourneyData, today: string) {
  const current = steps.findIndex((s) => !s.complete);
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
  const action = (i: number) => (steps[i].complete ? "ดูรายละเอียด" : steps[i].waiting ? "ติดตามผล" : "ไปทำขั้นนี้");
  return { current, completed, isExtended, isLate, status, action };
}
