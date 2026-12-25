-- Deadline แยกรายขั้นตอนของรอบออกฝึก (BR-26 · FR-WIN-06) — ขั้นยื่น Checklist ใช้ closeDate เดิม · รอบเดิม = ว่าง (ไม่กำหนด)
ALTER TABLE "InternshipWindow" ADD COLUMN IF NOT EXISTS "requestLetterDeadline" DATE;
ALTER TABLE "InternshipWindow" ADD COLUMN IF NOT EXISTS "interviewDeadline" DATE;
ALTER TABLE "InternshipWindow" ADD COLUMN IF NOT EXISTS "acceptanceDeadline" DATE;
