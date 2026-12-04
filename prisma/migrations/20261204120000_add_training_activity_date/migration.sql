-- วันที่ลงกิจกรรม/อบรม (นิสิตกรอกตอนเพิ่มชั่วโมง · อาจารย์เห็นตอนตรวจ) — รายการเดิม = ว่าง
ALTER TABLE "TrainingRecord" ADD COLUMN IF NOT EXISTS "activityDate" DATE;
