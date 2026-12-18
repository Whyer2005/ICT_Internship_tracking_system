// อ่าน/เขียนผลตรวจสอบโครงสร้างหลักสูตร (UP23) — กติกาอยู่ที่ curriculumCheck.ts (SCRUM-159 / SCRUM-160)
// ใช้ร่วมกัน: studentRoutes (นิสิตบันทึก + ด่านล็อก CV/ชั่วโมง/Checklist) · coopRoutes (ด่านสมัครสหกิจ)
// advisorRoutes (ป้ายแดง "ติดวิชา") · adminRoutes (หน้ารายละเอียดนิสิตของอาจารย์/เจ้าหน้าที่)
import prisma from "../db";
import { getStudentRoundState, SuperAdminState } from "./superAdminStore";
import { storedFailedCourses, UP23_REQUIRED_MESSAGE } from "./curriculumCheck";

type StudentRef = { id: number; semester?: string | null; academicYear?: string | null };

/** รอบออกฝึกปัจจุบันของนิสิต (studentRoundsMap.currentRound) — ไม่มีข้อมูล = รอบที่ 1 */
export function currentRoundOf(student: StudentRef, state?: SuperAdminState): number {
  const defaultTerm = `${student.semester || "2"}/${student.academicYear || "2568"}`;
  return getStudentRoundState(student.id, defaultTerm, state).currentRound || 1;
}

/** ผล UP23 ของรอบปัจจุบัน (null = ยังไม่ได้ตรวจในรอบนี้) */
export async function findCurrentCurriculumCheck(student: StudentRef, state?: SuperAdminState) {
  const round = currentRoundOf(student, state);
  const check = await prisma.curriculumCheck.findUnique({
    where: { studentId_round: { studentId: student.id, round } },
  });
  return { round, check };
}

/** ด่านล็อก: ยังไม่ตรวจ UP23 ในรอบนี้ = อัปโหลด CV / ยื่นชั่วโมง / ยื่น Checklist / สมัครสหกิจ ไม่ได้ */
export async function curriculumGate(student: StudentRef): Promise<{ done: boolean; message: string }> {
  const { check } = await findCurrentCurriculumCheck(student);
  return check ? { done: true, message: "" } : { done: false, message: UP23_REQUIRED_MESSAGE };
}

type CheckRow = {
  round: number;
  hasFailed: boolean;
  failedCourses: unknown;
  fileUrl: string | null;
  fileName: string | null;
  updatedAt: Date;
};

/** รูปแบบที่ส่งให้หน้าเว็บ */
export function curriculumCheckView(check: CheckRow | null) {
  if (!check) return null;
  return {
    round: check.round,
    hasFailed: check.hasFailed,
    failedCourses: storedFailedCourses(check),
    fileUrl: check.hasFailed ? null : check.fileUrl,
    fileName: check.hasFailed ? null : check.fileName,
    updatedAt: check.updatedAt,
  };
}

/** ผลรอบปัจจุบัน + ประวัติรอบก่อน (หน้ารายละเอียดนิสิตของอาจารย์/เจ้าหน้าที่ — ดูอย่างเดียว) */
export async function curriculumCheckDetail(student: StudentRef, state?: SuperAdminState) {
  const round = currentRoundOf(student, state);
  const rows = await prisma.curriculumCheck.findMany({
    where: { studentId: student.id },
    orderBy: { round: "desc" },
  });
  const current = rows.find((r) => r.round === round) || null;
  return {
    round,
    current: curriculumCheckView(current),
    history: rows.filter((r) => r.round !== round).map((r) => curriculumCheckView(r)),
  };
}
