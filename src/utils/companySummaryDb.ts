// โหลดข้อมูลหน้าสรุปรายบริษัท (CR-025 · FR-RPT-06) — กฎคำนวณอยู่ที่ companySummary.ts
// ใช้ร่วมกันระหว่าง adminRoutes (เจ้าหน้าที่ / อาจารย์ประจำวิชา) และ advisorRoutes (อาจารย์ที่ปรึกษา) · อ่านอย่างเดียว
import prisma from "../db";
import { studentDispatchStage } from "./dispatchStage";
import { getStudentRoundState, loadSuperAdminState } from "./superAdminStore";
import {
  buildCompanySummary,
  CompanySummaryFilters,
  CompanySummaryInput,
  CompanySummaryResult,
  currentCompanyOf,
} from "./companySummary";

export interface SummaryScopeStudent {
  major: string | null;
  curriculum: string | null;
}

/**
 * @param inScope นิสิตที่ผู้ดูมีสิทธิ์เห็น (เช็กสาขาที่ฝั่ง route)
 */
export async function loadCompanySummary(
  inScope: (s: SummaryScopeStudent) => boolean,
  filters: CompanySummaryFilters
): Promise<CompanySummaryResult> {
  const [students, windows] = await Promise.all([
    prisma.student.findMany({
      where: { isDropped: false },
      select: {
        id: true,
        studentCode: true,
        nameTh: true,
        major: true,
        curriculum: true,
        semester: true,
        academicYear: true,
        internshipWindowId: true,
        notInterning: true,
        companies: { select: { name: true, checklistStatus: true }, orderBy: { updatedAt: "desc" } },
        placement: { select: { status: true, companyNameTh: true, position: true } },
      },
      orderBy: { studentCode: "asc" },
    }),
    prisma.internshipWindow.findMany({
      select: { id: true, majorCode: true, term: true, internStartDate: true, cohort: { select: { code: true } } },
    }),
  ]);
  const state = await loadSuperAdminState();
  const termOf = new Map(windows.map((w) => [w.id, w.term]));

  const inputs: CompanySummaryInput[] = [];
  for (const s of students) {
    if (!inScope(s)) continue;
    const company = currentCompanyOf(s.companies, s.placement);
    if (!company.name) continue;
    const round = getStudentRoundState(s.id, `${s.semester || "2"}/${s.academicYear || "2568"}`, state);
    // ขั้นเอกสารของฝึกงาน (ไม่ส่งใบสมัครสหกิจ — หน้านี้นับบริษัทจาก Checklist เหมือนคิวออกหนังสือ)
    const stage = studentDispatchStage(
      {
        student: s,
        docWorkflow: state.docWorkflowMap[String(s.id)],
        placementApproved: s.placement?.status === "APPROVED",
        currentTerm: round.currentTerm,
        companies: s.companies,
      },
      windows
    );
    inputs.push({
      studentId: s.id,
      studentCode: s.studentCode,
      nameTh: s.nameTh,
      major: s.major || s.curriculum,
      companyName: company.name,
      checklistStatus: company.checklistStatus,
      stageKey: stage?.key ?? null,
      position: s.placement?.position || "",
      windowTerm: s.internshipWindowId ? termOf.get(s.internshipWindowId) || "" : "",
      notInterning: Boolean(s.notInterning),
    });
  }
  return buildCompanySummary(inputs, state.companyMasterData, filters);
}

/** อ่านตัวกรองจาก query string (?majorCode=&cohort=&windowTerm=&status=) */
export function companySummaryFiltersFromQuery(q: Record<string, unknown>): CompanySummaryFilters {
  const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 40) : undefined);
  return {
    majorCode: str(q.majorCode),
    cohortCode: str(q.cohort),
    windowTerm: str(q.windowTerm),
    status: str(q.status),
  };
}
