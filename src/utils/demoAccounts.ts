// บัญชีนิสิตจำลองที่ใช้สาธิต / ทดสอบแต่ละขั้นตอน (scripts/demo-cases.ts)
// อีเมลของบัญชีเหล่านี้เป็นที่อยู่สมมติ (<รหัส>@up.ac.th) ซึ่งอาจตรงกับคนจริง → ห้ามส่งอีเมลออกไป

/** รหัสนิสิตจำลองที่ใช้สาธิต */
export const DEMO_STUDENT_CODES: readonly string[] = [
  "68010123", "68010245", "68010318", "68010457",
  "65901001", "66901002", "67901003", "65901005", "66901006", "67901007",
  "65901009", "66901010", "67901011", "65901013", "66901014", "67901015",
];

const DEMO_EMAILS = new Set(DEMO_STUDENT_CODES.map((c) => `${c}@up.ac.th`));

/** อีเมลของนิสิตจำลองหรือไม่ (ใช้ข้ามการส่งอีเมลแจ้งเตือน) */
export function isDemoStudentEmail(email?: string | null): boolean {
  return DEMO_EMAILS.has(String(email ?? "").trim().toLowerCase());
}
