-- Hard skill ของคณะ (เกณฑ์ 6 ชม.) — แยกจาก Hard skill ทั่วไป (12 ชม.)
-- แยกไฟล์จากการย้ายข้อมูล: PostgreSQL ใช้ค่า enum ใหม่ได้หลัง commit แล้วเท่านั้น
ALTER TYPE "SkillType" ADD VALUE IF NOT EXISTS 'FACULTY_HARD';
