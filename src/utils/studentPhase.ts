// =====================================================================
// ชั้นปีปัจจุบัน + ช่วงการฝึกของนิสิต (SCRUM-169 · ประชุม 15 ธ.ค. 2569 [P125–126])
// ปัญหา: สาขาเดียวกันมี 2 รุ่นซ้อนกัน (เช่น 68 กำลังเตรียม · 67 กำลังฝึก) อาจารย์แยกไม่ออก
// - ชั้นปี = คำนวณจากรุ่น (รหัสนิสิต 2 หลักแรก) + ปีการศึกษาปัจจุบันตามปฏิทิน ม.พะเยา (เปิดเทอม 1 ราว 10–15 มิ.ย.)
//   ขึ้นปีเองทุกปี ไม่ต้องรอนำเข้า REG ใหม่
// - ช่วงการฝึก 4 ช่วง: กำลังเตรียม → พร้อมออกฝึก → กำลังฝึก → ฝึกเสร็จแล้ว
//   "พร้อม" = ฝึกงาน: ออกหนังสือส่งตัวแล้ว · สหกิจ: พี่จอมกดผ่านการคัดเลือกแล้ว (หนังสือของสหกิจพี่จอมทำนอกระบบ)
//   แล้วใช้วันเริ่ม / สิ้นสุดฝึกของรอบออกฝึกตัดสิน "กำลังฝึก" / "ฝึกเสร็จแล้ว"
// ฟังก์ชันคำนวณล้วน (ไม่แตะฐานข้อมูล)
// =====================================================================
import { academicYearOf, classYearOfCohort, cohortCodeOf, termSortKey, todayYmdBangkok, ymd } from "./internshipWindowRules";
import { findMajor } from "./majors";

/** เดือนเริ่มภาคเรียน (ปฏิทิน ม.พะเยา โดยประมาณ — แก้ที่นี่ที่เดียวถ้าปฏิทินเลื่อน) */
export const SEMESTER_START_MONTH = { first: 6, second: 11, summer: 4 } as const;

/** ภาคเรียนปัจจุบัน: มิ.ย.–ต.ค. = 1 · พ.ย.–มี.ค. = 2 · เม.ย.–พ.ค. = 3 (ฤดูร้อน) */
export function semesterOf(date: Date = new Date()): 1 | 2 | 3 {
  const m = Number(todayYmdBangkok(date).slice(5, 7));
  if (m >= SEMESTER_START_MONTH.first && m < SEMESTER_START_MONTH.second) return 1;
  if (m >= SEMESTER_START_MONTH.summer && m < SEMESTER_START_MONTH.first) return 3;
  return 2;
}

export interface AcademicTerm {
  year: number; // พ.ศ.
  semester: 1 | 2 | 3;
  label: string; // "2/2569" · ฤดูร้อน = "ฤดูร้อน/2569"
}

export function currentAcademicTerm(date: Date = new Date()): AcademicTerm {
  const year = academicYearOf(date);
  const semester = semesterOf(date);
  return { year, semester, label: `${semester === 3 ? "ฤดูร้อน" : semester}/${year}` };
}

/** ชั้นปีปัจจุบันของนิสิต (1–8) — คำนวณไม่ได้ = null */
export function studentClassYear(studentCode: string | null | undefined, academicYear: number): number | null {
  const code = cohortCodeOf(String(studentCode || ""));
  if (!code) return null;
  const y = classYearOfCohort(code, academicYear);
  return y !== null && y >= 1 && y <= 8 ? y : null;
}

/** ป้ายชั้นปี เช่น "ปี 3 · เทอม 2" / "ปี 4 · ฤดูร้อน" */
export function classYearLabel(classYear: number | null, term: AcademicTerm): string {
  if (!classYear) return "";
  return `ปี ${classYear} · ${term.semester === 3 ? "ฤดูร้อน" : `เทอม ${term.semester}`}`;
}

export type InternshipPhaseKey = "PREP" | "READY" | "INTERNING" | "DONE";

export const INTERNSHIP_PHASE_KEYS: InternshipPhaseKey[] = ["PREP", "READY", "INTERNING", "DONE"];

export const INTERNSHIP_PHASE_LABEL: Record<InternshipPhaseKey, string> = {
  PREP: "กำลังเตรียม",
  READY: "พร้อมออกฝึก",
  INTERNING: "กำลังฝึก",
  DONE: "ฝึกเสร็จแล้ว",
};

export function isInternshipPhaseKey(v: unknown): v is InternshipPhaseKey {
  return INTERNSHIP_PHASE_KEYS.includes(v as InternshipPhaseKey);
}

export interface PhaseWindow {
  id: number;
  term: string;
  majorCode?: string | null;
  internStartDate?: Date | null;
  internEndDate?: Date | null;
  isCompleted?: boolean | null;
  cohort?: { code: string } | null;
}

/** รอบออกฝึกที่นิสิตยังไม่ผูก: รอบแรกที่ยังไม่จบของรุ่น + สาขาของนิสิต (ใช้บอก "ออกฝึกเทอมไหน") */
export function targetWindowOf(
  windows: PhaseWindow[],
  studentCode: string | null | undefined,
  majorCode: string | null | undefined
): PhaseWindow | null {
  const code = cohortCodeOf(String(studentCode || ""));
  if (!code || !majorCode) return null;
  const list = windows
    .filter((w) => w.cohort?.code === code && w.majorCode === majorCode && !w.isCompleted)
    .sort((a, b) => termSortKey(a.term) - termSortKey(b.term));
  return list[0] || null;
}

export interface InternshipPhase {
  key: InternshipPhaseKey;
  label: string;
  term: string;
  text: string; // ข้อความบนป้าย เช่น "กำลังเตรียม · ออกฝึก 1/2570"
}

/**
 * ช่วงการฝึก
 * @param ready ฝึกงาน = ออกหนังสือส่งตัวแล้ว · สหกิจ = ผ่านการคัดเลือกแล้ว
 * @param window รอบออกฝึกที่นิสิตผูกไว้ (หรือรอบของใบสมัครสหกิจ)
 * @param targetWindow รอบเป้าหมายเมื่อยังไม่ผูก (targetWindowOf)
 */
export function studentInternshipPhase(input: {
  ready: boolean;
  window?: PhaseWindow | null;
  targetWindow?: PhaseWindow | null;
  today?: string;
}): InternshipPhase {
  const today = input.today || todayYmdBangkok();
  const w = input.window || null;
  const start = ymd(w?.internStartDate);
  const end = ymd(w?.internEndDate);
  let key: InternshipPhaseKey = "PREP";
  if (input.ready) {
    if (w?.isCompleted || (end && today > end)) key = "DONE";
    else if (start && today >= start) key = "INTERNING";
    else key = "READY";
  }
  const term = (w || input.targetWindow)?.term || "";
  const label = INTERNSHIP_PHASE_LABEL[key];
  const text = key === "PREP" ? (term ? `${label} · ออกฝึก ${term}` : label) : term ? `${label} · ${term}` : label;
  return { key, label, term, text };
}

/**
 * ช่วงการฝึกจากข้อมูลนิสิต (ใช้ร่วมกันในรายชื่อนิสิตของอาจารย์ประจำวิชา / เจ้าหน้าที่ และอาจารย์ที่ปรึกษา)
 * - ฝึกงาน: พร้อม = ออกหนังสือส่งตัวแล้ว (ข้อมูลเก่าที่ไม่มี workflow = สถานที่ฝึกอนุมัติแล้ว — เหมือนคิวเอกสาร)
 * - สหกิจ: พร้อม = ใบสมัครล่าสุดที่ "ผ่านการคัดเลือก" · ใช้รอบออกฝึกของใบสมัครนั้น
 */
export function phaseOfStudent(
  s: {
    studentCode: string;
    major?: string | null;
    internshipWindowId?: number | null;
    placement?: { status?: string | null } | null;
    coopApplications?: Array<{ status: string; windowId?: number | null; createdAt?: Date | string | null }> | null;
  },
  wf: { dispatchLetterIssued?: boolean | null } | null | undefined,
  windows: PhaseWindow[],
  today?: string
): InternshipPhase {
  const coopAccepted = (s.coopApplications || [])
    .filter((a) => a.status === "ACCEPTED")
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))[0];
  const internshipReady = wf ? Boolean(wf.dispatchLetterIssued) : s.placement?.status === "APPROVED";
  const ready = internshipReady || Boolean(coopAccepted);
  const windowId = coopAccepted?.windowId ?? s.internshipWindowId ?? null;
  const window = windowId !== null && windowId !== undefined ? windows.find((w) => w.id === windowId) || null : null;
  const targetWindow = window ? null : targetWindowOf(windows, s.studentCode, findMajor(s.major)?.code || null);
  return studentInternshipPhase({ ready, window, targetWindow, today });
}
