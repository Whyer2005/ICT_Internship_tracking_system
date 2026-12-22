// ส่วนที่แตะฐานข้อมูลของกฎ "Checklist หลายบริษัท · ยื่นจริงได้ที่เดียว" (กฎล้วนอยู่ใน src/utils/multiCompany.ts)
import prisma from "../db";
import type { loadSuperAdminState } from "./superAdminStore";
import { activeInternshipCompanies } from "./multiCompany";

type State = ReturnType<typeof loadSuperAdminState>;

/**
 * หลังบริษัทฝึกงานที่ยื่นจริงถูกเอาออก (บริษัทปฏิเสธ / อาจารย์ไม่อนุมัติแบบตอบรับ) — SCRUM-161 "พักไว้แทนการปิดทิ้ง"
 * - เหลือบริษัทฝึกงานที่พักไว้แห่งเดียว → ย้าย Placement + คิวเอกสารไปบริษัทนั้น (เริ่มขั้นขอหนังสือใหม่)
 * - เหลือหลายแห่ง → ล้างตัวเลือกเดิม รอนิสิตกด "เลือกบริษัทนี้ยื่นจริง"
 * คืน { next: ชื่อบริษัทที่ย้ายไป | null, pausedCount: จำนวนบริษัทฝึกงานที่เหลือ }
 * เรียกหลังลบบริษัทเดิมออกจากตาราง Company แล้ว (ผู้เรียกบันทึก state เอง)
 */
export async function refocusAfterInternshipCompanyRemoved(
  state: State,
  student: { id: number; studentCode: string },
  placementId: number | null | undefined
): Promise<{ next: string | null; pausedCount: number }> {
  const key = String(student.id);
  if (state.companyChoiceByStudent) delete state.companyChoiceByStudent[key];

  const remaining = activeInternshipCompanies(
    await prisma.company.findMany({ where: { studentId: student.id }, orderBy: { createdAt: "asc" } })
  );
  if (remaining.length !== 1) return { next: null, pausedCount: remaining.length };

  const next = remaining[0];
  const info = state.companyInfoById?.[String(next.id)];
  if (placementId && info) {
    await prisma.internshipPlacement.update({
      where: { id: placementId },
      data: {
        ...info,
        companyId: next.id,
        companyNameTh: next.name,
        status: "PENDING",
        note: null,
        reviewedById: null,
        reviewedAt: null,
      },
    });
  }
  state.docWorkflowMap[key] = {
    studentId: student.id,
    studentCode: student.studentCode,
    companyName: next.name,
    interviewDate: "",
    requestLetterIssued: false,
    requestLetterDocNo: "",
    requestLetterDate: "",
    companyResponseStatus: "NOT_SENT",
    companyResponseFileName: "",
    companyResponseFileUrl: "",
    companyResponseUploadedAt: "",
    companyResponseSubmittedByStudent: false,
    companyResponseOcr: undefined,
    advisorAcceptanceStatus: "NONE",
    dispatchLetterIssued: false,
    isLocked: false,
  };
  return { next: next.name, pausedCount: 1 };
}
