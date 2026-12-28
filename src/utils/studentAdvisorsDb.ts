// ส่วนที่แตะฐานข้อมูลของที่ปรึกษาหลายคน (SCRUM-149) — กฎล้วนอยู่ที่ studentAdvisors.ts
// ทุกจุดที่เพิ่ม/เอาที่ปรึกษาออกต้องผ่านไฟล์นี้ เพื่อให้ Student.advisorId ตรงกับคนแรกในรายชื่อเสมอ
import prisma from "../db";
import type { AdvisorChange } from "./studentAdvisors";

/** เพิ่ม / เอาที่ปรึกษาออกให้นิสิตหลายคนพร้อมกัน · คืนจำนวนนิสิตที่ไม่มีที่ปรึกษาเหลือ */
export async function changeStudentAdvisors(change: AdvisorChange, by: string): Promise<{ withoutAdvisor: number }> {
  const { studentIds, add, remove } = change;
  return prisma.$transaction(async (tx) => {
    if (remove.length) await tx.studentAdvisor.deleteMany({ where: { studentId: { in: studentIds }, staffId: { in: remove } } });
    if (add.length) {
      await tx.studentAdvisor.createMany({
        data: studentIds.flatMap((studentId) => add.map((staffId) => ({ studentId, staffId, assignedBy: by }))),
        skipDuplicates: true,
      });
    }
    const links = await tx.studentAdvisor.findMany({
      where: { studentId: { in: studentIds } },
      orderBy: [{ createdAt: "asc" }, { staffId: "asc" }],
      select: { studentId: true, staffId: true },
    });
    const first = new Map<number, number>();
    for (const l of links) if (!first.has(l.studentId)) first.set(l.studentId, l.staffId);
    const groups = new Map<number | null, number[]>();
    for (const id of studentIds) {
      const staffId = first.get(id) ?? null;
      groups.set(staffId, [...(groups.get(staffId) || []), id]);
    }
    for (const [advisorId, ids] of groups) await tx.student.updateMany({ where: { id: { in: ids } }, data: { advisorId } });
    return { withoutAdvisor: groups.get(null)?.length || 0 };
  });
}

/** เอาที่ปรึกษาออกทั้งหมด (เริ่มรอบที่ 2 ที่ใหม่ — อาจารย์ประจำวิชาตั้งให้ใหม่) */
export async function clearStudentAdvisors(studentId: number): Promise<void> {
  await prisma.$transaction([
    prisma.studentAdvisor.deleteMany({ where: { studentId } }),
    prisma.student.update({ where: { id: studentId }, data: { advisorId: null } }),
  ]);
}

/** ชื่อผู้ตรวจจาก User.id (Company.reviewedById) */
export async function reviewerNames(userIds: Array<number | null | undefined>): Promise<Map<number, string>> {
  const ids = [...new Set(userIds.filter((id): id is number => Boolean(id)))];
  if (!ids.length) return new Map();
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true, staff: { select: { name: true } } } });
  return new Map(users.map((u) => [u.id, u.staff?.name || u.username]));
}

/** เติม reviewedByName ให้รายการบริษัท — มีที่ปรึกษาหลายคน จึงต้องบอกว่าใครเป็นคนตรวจ */
export async function withReviewerName<T extends { reviewedById?: number | null }>(companies: T[]): Promise<Array<T & { reviewedByName: string }>> {
  const names = await reviewerNames(companies.map((c) => c.reviewedById));
  return companies.map((c) => ({ ...c, reviewedByName: (c.reviewedById && names.get(c.reviewedById)) || "" }));
}
