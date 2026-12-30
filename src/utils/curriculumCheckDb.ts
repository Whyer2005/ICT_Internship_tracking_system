// อ่าน/เขียนผลตรวจสอบโครงสร้างหลักสูตร (UP23) — กติกาอยู่ที่ curriculumCheck.ts (SCRUM-159 / SCRUM-160)
// ใช้ร่วมกัน: studentRoutes (นิสิตบันทึก + ด่านล็อก CV/ชั่วโมง/Checklist) · coopRoutes (ด่านสมัครสหกิจ)
// advisorRoutes (ป้ายแดง "ติดวิชา") · adminRoutes (หน้ารายละเอียดนิสิตของอาจารย์/เจ้าหน้าที่)
import prisma from "../db";
import { getStudentRoundState, loadSuperAdminState } from "./superAdminStore";
import type { SuperAdminState } from "./superAdminStore";
import { isUp23Blocked, storedFailedCourses, UP23_REQUIRED_MESSAGE, up23BlockedMessage, up23ReviewLog, up23Status } from "./curriculumCheck";

type StudentRef = { id: number; semester?: string | null; academicYear?: string | null; advisorId?: number | null };

/** รอบออกฝึกปัจจุบันของนิสิต (studentRoundsMap.currentRound) — ไม่มีข้อมูล = รอบที่ 1 */
export function currentRoundOf(student: StudentRef, state: SuperAdminState): number {
  const defaultTerm = `${student.semester || "2"}/${student.academicYear || "2568"}`;
  return getStudentRoundState(student.id, defaultTerm, state).currentRound || 1;
}

/** ผล UP23 ของรอบปัจจุบัน (null = ยังไม่ได้ตรวจในรอบนี้) */
export async function findCurrentCurriculumCheck(student: StudentRef, state?: SuperAdminState) {
  const round = currentRoundOf(student, state ?? (await loadSuperAdminState()));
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

/**
 * ด่านตั้งแต่ Checklist (ยื่นใหม่ / เลือกยื่นจริง / สมัครสหกิจ): ต้องตรวจ UP23 แล้ว และถ้าติดวิชาต้องได้รับอนุญาตจากอาจารย์ที่ปรึกษา
 * message = "" → ผ่าน
 */
export async function up23ChecklistGate(student: StudentRef & { advisorId: number | null }): Promise<{ done: boolean; blocked: boolean; message: string }> {
  const { check } = await findCurrentCurriculumCheck(student);
  if (!check) return { done: false, blocked: false, message: UP23_REQUIRED_MESSAGE };
  const blocked = isUp23Blocked(check);
  return { done: true, blocked, message: blocked ? up23BlockedMessage(Boolean(student.advisorId)) : "" };
}

/**
 * นิสิตที่เจ้าหน้าที่ยังออกหนังสือให้ไม่ได้เพราะ UP23 → Map<studentId, เหตุผล>
 * - ติดวิชาและที่ปรึกษายังไม่อนุญาต
 * - รอบที่ 2 ขึ้นไปยังไม่ได้ตรวจ UP23 ของรอบนั้น (ฝึกที่เดิมเริ่มที่ขั้นหนังสือเลย จึงไม่ผ่านด่าน Checklist)
 *   รอบที่ 1 ที่ยังไม่ตรวจ = นิสิตที่เดินขั้นตอนมาก่อนมีระบบ UP23 → ไม่กัน
 */
export async function up23LetterBlocks(students: StudentRef[], state: SuperAdminState): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (!students.length) return out;
  const checks = await prisma.curriculumCheck.findMany({
    where: { studentId: { in: students.map((s) => s.id) } },
    select: { studentId: true, round: true, hasFailed: true, allowedAt: true },
  });
  const byKey = new Map(checks.map((c) => [`${c.studentId}:${c.round}`, c]));
  for (const s of students) {
    const round = currentRoundOf(s, state);
    const check = byKey.get(`${s.id}:${round}`) || null;
    if (isUp23Blocked(check)) out.set(s.id, "ติดวิชา (UP23) · รออาจารย์ที่ปรึกษาพิจารณา");
    else if (!check && round > 1) out.set(s.id, `ยังไม่ได้ตรวจสอบ UP23 ของรอบที่ ${round}`);
  }
  return out;
}

type CheckRow = {
  round: number;
  hasFailed: boolean;
  failedCourses: unknown;
  fileUrl: string | null;
  fileName: string | null;
  updatedAt: Date;
  allowedAt: Date | null;
  allowedBy: string | null;
  allowedReason: string | null;
  editUnlockedAt: Date | null;
  editUnlockedBy: string | null;
  reviewLog: unknown;
};

/** รูปแบบที่ส่งให้หน้าเว็บของนิสิต (ไม่ส่งเหตุผลและประวัติการพิจารณาของอาจารย์) */
export function curriculumCheckView(check: CheckRow | null) {
  if (!check) return null;
  return {
    round: check.round,
    hasFailed: check.hasFailed,
    failedCourses: storedFailedCourses(check),
    // แนบไฟล์ทุกกรณี (SCRUM-184) · ผลติดวิชาที่บันทึกก่อนหน้านั้นไม่มีไฟล์ = null
    fileUrl: check.fileUrl,
    fileName: check.fileName,
    updatedAt: check.updatedAt,
    status: up23Status(check),
    allowedAt: check.allowedAt,
    allowedBy: check.allowedBy,
    editUnlockedAt: check.editUnlockedAt,
  };
}

/** เพิ่มเหตุผลและประวัติการพิจารณา — เฉพาะหน้าของอาจารย์ / เจ้าหน้าที่ */
export function curriculumCheckStaffView(check: CheckRow | null) {
  const view = curriculumCheckView(check);
  return view && check
    ? { ...view, allowedReason: check.allowedReason, editUnlockedBy: check.editUnlockedBy, reviewLog: up23ReviewLog(check.reviewLog) }
    : null;
}

/** ผลรอบปัจจุบัน + ประวัติรอบก่อน (หน้ารายละเอียดนิสิตของอาจารย์/เจ้าหน้าที่ — ดูอย่างเดียว) */
export async function curriculumCheckDetail(student: StudentRef, state: SuperAdminState) {
  const round = currentRoundOf(student, state);
  const rows = await prisma.curriculumCheck.findMany({
    where: { studentId: student.id },
    orderBy: { round: "desc" },
  });
  const current = rows.find((r) => r.round === round) || null;
  return {
    round,
    current: curriculumCheckStaffView(current),
    history: rows.filter((r) => r.round !== round).map((r) => curriculumCheckStaffView(r)),
  };
}
