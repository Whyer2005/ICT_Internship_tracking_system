// โหลดวันปิดรับชั่วโมงอบรมของนิสิต (SCRUM-167) — กติกาอยู่ที่ trainingDeadline.ts
import prisma from "../db";
import { getStudentWindowEligibility } from "./internshipWindows";
import { resolveTrainingDeadline, trainingDeadlineLockedMessage, TrainingDeadlineInfo } from "./trainingDeadline";

/** ผูกรอบออกฝึกแล้ว = รอบนั้น · ยังไม่ผูก = รอบของรุ่น/สาขาที่ยังไม่จบ (วันที่ช้าที่สุด) */
export async function studentTrainingDeadline(student: {
  studentCode: string;
  major: string | null;
  internshipType?: string | null;
  internshipWindowId?: number | null;
}): Promise<TrainingDeadlineInfo & { message: string }> {
  let info: TrainingDeadlineInfo | null = null;
  if (student.internshipWindowId) {
    const w = await prisma.internshipWindow.findUnique({
      where: { id: student.internshipWindowId },
      select: { id: true, trainingDeadline: true, isCompleted: true },
    });
    if (w) info = resolveTrainingDeadline({ boundWindow: w });
  }
  if (!info) {
    const elig = await getStudentWindowEligibility(student);
    info = resolveTrainingDeadline({ candidateWindows: elig.windows });
  }
  return { ...info, message: info.locked && info.deadline ? trainingDeadlineLockedMessage(info.deadline) : "" };
}
