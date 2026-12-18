// @ts-nocheck
// ===== เกณฑ์ชั่วโมงอบรม (ฝั่งหน้าเว็บ) — ใช้ร่วมกันทุกหน้า =====
// ค่าเกณฑ์มาจาก server: <script id="training-rules-data"> ที่หน้าเพจฝังมา (ต้นทาง: src/utils/trainingHours.ts)
// หน้าเว็บไม่เขียนตัวเลขเกณฑ์เอง — เรียกผ่าน window.TrainingRules เท่านั้น
// โหลดไฟล์นี้ก่อนสคริปต์อื่นของหน้า (PAGE_SCRIPTS) · ไม่ประกาศ const/let ระดับบนสุด กันโหลดซ้ำแบบ SPA แล้ว error
(function () {
  function readData() {
    try {
      const el = document.getElementById('training-rules-data');
      return el ? JSON.parse(el.textContent || '{}') : {};
    } catch {
      return {};
    }
  }
  const data = readData();
  // ค่าสำรองเมื่อหน้าไม่ได้ฝังข้อมูล (ตรงกับ src/utils/trainingHours.ts)
  const REQUIRED = Object.assign({ SOFT: 12, HARD: 12, FACULTY_HARD: 6 }, data.required || {});
  const LABEL = Object.assign({ SOFT: 'Soft skill', HARD: 'Hard skill', FACULTY_HARD: 'Soft skill ของคณะ' }, data.labels || {});
  const TOTAL = REQUIRED.SOFT + REQUIRED.HARD + REQUIRED.FACULTY_HARD;

  /** รวมชั่วโมงตามหมวด → { soft, hard, facultyHard } (onlyApproved = นับเฉพาะที่ผ่าน · ค่าเริ่มต้น) */
  function sum(trainings, onlyApproved = true) {
    const s = { soft: 0, hard: 0, facultyHard: 0 };
    (trainings || []).forEach((t) => {
      if (onlyApproved && t.status !== 'APPROVED') return;
      const h = Number(t.hours) || 0;
      if (t.skillType === 'HARD') s.hard += h;
      else if (t.skillType === 'FACULTY_HARD') s.facultyHard += h;
      else s.soft += h;
    });
    return s;
  }

  /** จากตัวเลขแยกช่อง (เช่น แถวรายชื่อ trainingApproved*) */
  function of(soft, hard, facultyHard) {
    return { soft: Number(soft) || 0, hard: Number(hard) || 0, facultyHard: Number(facultyHard) || 0 };
  }

  /** Soft ยังไม่ครบ = Soft ทั่วไป หรือ Soft ของคณะ (skillType FACULTY_HARD) ข้อใดข้อหนึ่งยังไม่ถึงเกณฑ์ */
  const softLacking = (s) => s.soft < REQUIRED.SOFT || s.facultyHard < REQUIRED.FACULTY_HARD;
  const hardLacking = (s) => s.hard < REQUIRED.HARD;
  const isComplete = (s) => !softLacking(s) && !hardLacking(s);

  /** รวมโดยนับแต่ละหมวดไม่เกินเกณฑ์ของหมวดนั้น (ส่วนเกินไม่นับข้ามหมวด) */
  const cappedTotal = (s) =>
    Math.min(s.soft, REQUIRED.SOFT) + Math.min(s.hard, REQUIRED.HARD) + Math.min(s.facultyHard, REQUIRED.FACULTY_HARD);

  /** "Soft 12/12 · Soft คณะ 6/6 · Hard 8/12" */
  const text = (s) => `Soft ${s.soft}/${REQUIRED.SOFT} · Soft คณะ ${s.facultyHard}/${REQUIRED.FACULTY_HARD} · Hard ${s.hard}/${REQUIRED.HARD}`;
  /** เฉพาะส่วน Soft: "Soft 4/12 · คณะ 6/6" */
  const softText = (s) => `Soft ${s.soft}/${REQUIRED.SOFT} · คณะ ${s.facultyHard}/${REQUIRED.FACULTY_HARD}`;
  /** เฉพาะส่วน Hard: "Hard 8/12" */
  const hardText = (s) => `Hard ${s.hard}/${REQUIRED.HARD}`;

  const label = (type) => LABEL[type] || LABEL.SOFT;

  /** ตัวกรองประเภทในตาราง: SOFT = Soft ทั่วไป (รายการเก่าไม่มีประเภท = Soft) · FACULTY_HARD = Soft ของคณะ */
  const matchesType = (t, type) =>
    !type || (type === 'SOFT' ? t.skillType !== 'HARD' && t.skillType !== 'FACULTY_HARD' : t.skillType === type);

  window.TrainingRules = { REQUIRED, LABEL, TOTAL, sum, of, softLacking, hardLacking, isComplete, cappedTotal, text, softText, hardText, label, matchesType };
})();
