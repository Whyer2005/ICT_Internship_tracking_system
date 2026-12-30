-- ชั่วโมง Hard ที่อาจารย์/เจ้าหน้าที่เพิ่มหรือนำเข้าให้ (ทุก source ที่ไม่ใช่นิสิตอัปโหลดเอง: ADMIN_IMPORT, STAFF_IMPORT, BASE_IMPORT, Check-in)
-- = Hard skill ของคณะ · Hard ที่นิสิตอัปโหลดเอง (STUDENT_UPLOAD) คงเป็น Hard ทั่วไป
UPDATE "TrainingRecord"
SET "skillType" = 'FACULTY_HARD'
WHERE "skillType" = 'HARD'
  AND COALESCE("source", 'STUDENT_UPLOAD') <> 'STUDENT_UPLOAD';
