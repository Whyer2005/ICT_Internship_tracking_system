// Deadline รายขั้นตอนของนิสิต 1 คน (BR-26 · FR-WIN-06) — ดึงรอบออกฝึก + ความคืบหน้าจากฐานข้อมูล แล้วคำนวณด้วย stepDeadlines.ts
// ใช้ทั้ง Dashboard นิสิต และการแจ้งเตือนก่อนครบกำหนด
import prisma from "../db";
import { getStudentWindowEligibility, windowDisplayLabel } from "./internshipWindows";
import { loadSuperAdminState } from "./superAdminStore";
import { computeStepDeadlines, StepDeadline } from "./stepDeadlines";
import { CONTACT_STAFF_TEXT } from "./staffFill";

export interface StudentStepDeadlines {
  window: { id: number; label: string } | null;
  steps: Array<StepDeadline & { contactText?: string }>;
}

/** รอบที่ใช้ตัดสิน Deadline: รอบที่ผูกไว้ → ถ้ายังไม่ผูก ใช้รอบแรกที่เปิดยื่นอยู่ของสาขา/รุ่นตัวเอง */
async function resolveDeadlineWindow(student: {
  studentCode: string;
  major: string | null;
  internshipType?: string | null;
  internshipWindowId?: number | null;
}) {
  if (student.internshipWindowId) {
    const w = await prisma.internshipWindow.findUnique({
      where: { id: student.internshipWindowId },
      include: { cohort: true },
    });
    if (w) return w;
  }
  // วันสุดท้ายส่งแบบตอบรับอยู่หลังวันปิดยื่นเสมอ → ใช้รอบที่ยังไม่จบ (ไม่ใช่เฉพาะรอบที่เปิดยื่นอยู่)
  // ไม่งั้นนิสิตที่ยังไม่ผูกรอบจะไม่เห็น Deadline ทันทีที่ปิดยื่น
  const { openWindows, windows } = await getStudentWindowEligibility(student);
  return openWindows[0] || windows.find((w) => w.status !== "COMPLETED") || null;
}

export async function getStudentStepDeadlines(studentId: number): Promise<StudentStepDeadlines> {
  const none: StudentStepDeadlines = { window: null, steps: [] };
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      studentCode: true,
      major: true,
      internshipType: true,
      internshipWindowId: true,
      isDropped: true,
      notInterning: true,
      companies: { select: { checklistStatus: true, submission: { select: { status: true } } } },
      placement: { select: { status: true } },
      coopApplications: { select: { status: true, docStep: true, createdAt: true } },
    },
  });
  // ถอนตัว / ยังไม่ไปฝึกงานรอบนี้ → ไม่ต้องแสดง/เตือน Deadline
  if (!student || student.isDropped || student.notInterning) return none;

  const w = await resolveDeadlineWindow(student);
  if (!w) return none;

  const docWorkflow = (await loadSuperAdminState()).docWorkflowMap?.[String(student.id)] || null;
  const steps = computeStepDeadlines(w, {
    companies: student.companies,
    docWorkflow,
    placementApproved: student.placement?.status === "APPROVED",
    coopApplications: student.coopApplications,
  });
  // เลยกำหนด → หน้านิสิตบอกให้ไปหาเจ้าหน้าที่ (SCRUM-189)
  // ยังส่งเองได้: รอบที่เจ้าหน้าที่เปิดต่ออยู่ (Checklist) · แบบตอบรับที่อาจารย์ส่งกลับให้แก้ (acceptanceDeadline.ts)
  const canStillSend = (key: string) => (key === "checklist" ? w.extendedOpen : docWorkflow?.advisorAcceptanceStatus === "RETURNED");
  return {
    window: { id: w.id, label: windowDisplayLabel(w) },
    steps: steps.map((s) => ({ ...s, contactText: s.overdue && !canStillSend(s.key) ? CONTACT_STAFF_TEXT : "" })),
  };
}
