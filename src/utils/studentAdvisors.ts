// =====================================================================
// อาจารย์ที่ปรึกษาหลายคนต่อนิสิต 1 คน (SCRUM-149 · CR-051 · BR-05.1)
// - ทุกคนสิทธิ์เท่ากัน เห็นนิสิตและตรวจงานได้เหมือนกัน · คนเดียวอนุมัติก็ผ่าน
// - เปลี่ยนผลของกันได้จนกว่าจะถึงขั้นถัดไป แต่ต้องยืนยันก่อน (กันกดทับผลที่อีกคนเพิ่งตรวจ)
// - ข้อมูลอยู่ในตาราง StudentAdvisor · Student.advisorId = คนแรก ใช้ดูว่ามีที่ปรึกษาแล้วหรือยังเท่านั้น
// ตรรกะล้วน ไม่แตะฐานข้อมูล (ส่วนที่บันทึก: studentAdvisorsDb.ts)
// =====================================================================

/** เงื่อนไข Prisma: นิสิตที่อาจารย์คนนี้เป็นที่ปรึกษา (คนใดคนหนึ่ง) */
export const advisedBy = (staffId: number) => ({ advisors: { some: { staffId } } });

/** ใช้ใน include / select ของ Student — เรียงตามลำดับที่ตั้ง (คนแรก = Student.advisorId) */
export const ADVISOR_LINKS = {
  orderBy: [{ createdAt: "asc" }, { staffId: "asc" }],
  select: { staffId: true, staff: { select: { id: true, userId: true, name: true, department: true } } },
} as const satisfies { orderBy: Array<Record<string, "asc" | "desc">>; select: object };

interface AdvisorLinkLike {
  staffId: number;
  staff?: { name: string } | null;
}
type WithAdvisors = { advisors?: AdvisorLinkLike[] | null } | null | undefined;

export function isAdvisorOf(student: WithAdvisors, staffId: number | null | undefined): boolean {
  return Boolean(staffId) && (student?.advisors || []).some((a) => a.staffId === staffId);
}

/** ชื่อที่ปรึกษาทุกคน คั่นด้วย , · ไม่มี = fallback */
export function advisorNames(student: WithAdvisors, fallback = ""): string {
  return (student?.advisors || []).map((a) => a.staff?.name || "").filter(Boolean).join(", ") || fallback;
}

/**
 * ผลที่อาจารย์อีกคนตรวจไว้แล้ว
 * SAME = ผลเดียวกัน ไม่ต้องบันทึกซ้ำ · CHANGE = กำลังเปลี่ยนผลของอีกคน ต้องยืนยันก่อน · null = บันทึกได้เลย
 */
export function otherAdvisorReview(
  current: { decided: boolean; byMe: boolean; status: string; note?: string | null },
  next: { status: string; note?: string | null }
): "SAME" | "CHANGE" | null {
  if (!current.decided || current.byMe) return null;
  const note = String(next.note || "").trim();
  return current.status === next.status && (!note || note === String(current.note || "").trim()) ? "SAME" : "CHANGE";
}

export interface AdvisorChange {
  studentIds: number[];
  add: number[];
  remove: number[];
}

/** ตรวจข้อมูลจากหน้าต่างตั้งที่ปรึกษา (เลขซ้ำตัดทิ้ง · คนที่ทั้งเพิ่มและเอาออก = เพิ่ม) */
export function parseAdvisorChange(body: any): { data: AdvisorChange } | { error: string } {
  const ids = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const studentIds = ids(body?.studentIds);
  const add = ids(body?.add);
  const remove = ids(body?.remove).filter((id) => !add.includes(id));
  if (!studentIds.length) return { error: "กรุณาเลือกนิสิตอย่างน้อย 1 คน" };
  if (!add.length && !remove.length) return { error: "กรุณาเลือกอาจารย์ที่จะเพิ่มหรือเอาออก" };
  return { data: { studentIds, add, remove } };
}
