// @ts-nocheck
// status_all.js - หน้าตั้งค่าปรับเปลี่ยน 6 ส่วน (ภาพที่ 6, 7, 8)

// ตัวแปรเก็บข้อมูลจาก API เพื่อใช้คำนวณเงื่อนไขปลดล็อกส่วนที่ 6
let currentCvData = null;
let currentTrainingsData = [];
let currentCompaniesData = [];
let currentSubmissionsData = [];
let currentAcceptanceData = null;
// dropdown การ์ดเอกสารราชการในตาราง "รายการสถานประกอบการที่ยื่นสมัคร" — มีเมื่อออกหนังสือขอความอนุเคราะห์แล้ว (ค่าเริ่มต้น: เปิด)
let acceptanceCardExpanded = true;
// true เมื่อโหลดข้อมูลรอบแรกครบทุกส่วนแล้ว (ใช้โดย sidebar ใน status_all_tabs.js)
let statusAllDataReady = false;

// ===== รายชื่อหลักสูตร/สาขากลาง: อ่านจาก <script id="ict-majors-data"> (ต้นทาง: src/utils/majors.ts) =====
function findIctMajorInfo(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return null;
  let majors = [];
  try {
    const el = document.getElementById('ict-majors-data');
    majors = el ? JSON.parse(el.textContent || '[]') : [];
  } catch (e) {
    majors = [];
  }
  return majors.find((m) => m.code.toLowerCase() === v)
    || majors.find((m) => m.keywords.some((k) => v.includes(k.toLowerCase())))
    || null;
}

// โหลดข้อมูลทั้งหมดเข้าสู่ทั้ง 6 Section
async function initPage() {
  // โหลด 3 ส่วนแรกพร้อมกัน (ไม่ขึ้นต่อกัน) → การ์ด CV แสดงเร็วขึ้นตอนรีเฟรช ไม่ต้องรอ profile/trainings
  await Promise.all([loadProfile(), loadTrainings(), loadCv()]);
  await loadCompanies();
  await loadSubmissions();
  statusAllDataReady = true;
  checkPlacementUnlock();
}

// ลิงก์ในช่อง "ข้อมูลเพิ่มเติม": textarea กดลิงก์ไม่ได้ → แสดง URL ที่พบเป็นลิงก์กดได้ใต้ช่อง (อัปเดตตามที่พิมพ์)
function renderOtherInfoLinks() {
  const input = document.getElementById('prof-other');
  const box = document.getElementById('prof-other-links');
  if (!input || !box) return;
  const urls = window.IctText.extractUrls(input.value); // ใช้กติกาเดียวกับ linkify (text_utils.ts)
  box.hidden = urls.length === 0;
  box.innerHTML = urls.length
    ? `<span class="student-profile-links-label"><span class="material-icons" aria-hidden="true">link</span>ลิงก์ในข้อความ:</span>`
      + urls.map((u) => window.IctText.linkify(u)).join('')
    : '';
}

// ===== admin เปิดให้แก้ ชื่อ-สกุล (ไทย/อังกฤษ) / GPAX ได้ 1 ครั้ง (บันทึกยืนยันแล้วล็อกกลับ) =====
const PROFILE_UNLOCK_FIELDS = ['prof-nameTh', 'prof-nameEn', 'prof-gpa'];
let profileEditUnlocked = false;

// ===== ข้อมูลสำคัญ (รหัส / ชื่อไทย / ชั้นปี) ยังไม่ครบ หรือยังไม่มีแถวนิสิต → นิสิตกรอก/แก้เองได้ (src/utils/profileLock.ts) =====
// ถ้าไม่มีข้อมูลพวกนี้ นิสิตจะไม่ขึ้นในตารางของอาจารย์/เจ้าหน้าที่ที่จะกด "เปิดให้แก้ไข" ให้ได้
const PROFILE_KEY_FIELDS = ['prof-studentCode', 'prof-nameTh', 'prof-nameEn', 'prof-year', 'prof-gpa'];
let profileKeyEditable = false;

function openProfileField(id, title) {
  const el = document.getElementById(id) as HTMLInputElement | null;
  if (!el) return;
  el.readOnly = false;
  el.style.backgroundColor = '#FFFFFF';
  el.style.cursor = '';
  el.title = title;
  if (el.value.trim() === '-') el.value = '';
}

function applyProfileKeyEditable(editable, missing) {
  profileKeyEditable = editable;
  if (!editable) return;
  PROFILE_KEY_FIELDS.forEach((id) => {
    openProfileField(id, 'ข้อมูลสำคัญยังไม่ครบ — กรอก/แก้ไขได้จนกว่าจะครบ');
    const badge = document.querySelector(`label[for="${id}"] .student-profile-reg-badge`) as HTMLElement | null;
    if (badge) {
      badge.textContent = 'กรอกได้';
      badge.style.cssText = 'background:#FFFBEB; color:#92400E; border-color:#FDE68A;';
    }
  });
  const tag = document.querySelector('.srs-reg-lock-tag') as HTMLElement | null;
  if (tag) tag.textContent = 'ข้อมูลสำคัญยังไม่ครบ — กรอกได้';
  const body = document.getElementById('prof-nameTh')?.closest('.card-body');
  if (body && !document.getElementById('profile-key-hint')) {
    const hint = document.createElement('div');
    hint.id = 'profile-key-hint';
    hint.setAttribute('role', 'note');
    hint.style.cssText = 'margin-bottom:16px; padding:10px 14px; border:1px solid #FDE68A; background:#FFFBEB; border-radius:10px; color:#92400E; font-size:14.5px; line-height:1.6;';
    const list = (missing || []).join(', ');
    hint.textContent = `ข้อมูลสำคัญยังไม่ครบ${list ? ` (${list})` : ''} — กรอก/แก้ไขได้จนกว่าจะครบ หลังบันทึกครบแล้วระบบจะล็อกตามข้อมูล REG`;
    body.prepend(hint);
  }
}

function applyProfileEditUnlock(unlocked) {
  profileEditUnlocked = unlocked;
  PROFILE_UNLOCK_FIELDS.forEach((id) => {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (!el) return;
    const badge = document.querySelector(`label[for="${id}"] .student-profile-reg-badge`) as HTMLElement | null;
    if (badge && !badge.dataset.lockedText) badge.dataset.lockedText = badge.textContent || '';
    if (unlocked) {
      el.readOnly = false;
      el.style.backgroundColor = '#FFFFFF';
      el.style.cursor = '';
      el.style.borderColor = '#A78BFA';
      el.title = 'เจ้าหน้าที่เปิดให้แก้ไขได้ 1 ครั้ง';
      if (badge) {
        badge.textContent = 'แก้ได้ 1 ครั้ง';
        badge.style.cssText = 'background:#F5F3FF; color:#6D28D9; border-color:#DDD6FE;';
      }
    } else {
      // ล็อกกลับเสมอ (แม้ค่าว่าง ซึ่งลูปล็อก REG ด้านบนจะข้ามไป)
      el.readOnly = true;
      el.style.borderColor = '';
      el.style.backgroundColor = '#F8FAFC';
      el.style.cursor = 'not-allowed';
      if (badge && badge.dataset.lockedText) {
        badge.textContent = badge.dataset.lockedText;
        badge.style.cssText = '';
      }
    }
  });

  let banner = document.getElementById('profile-edit-unlock-banner');
  if (!unlocked) {
    if (banner) banner.remove();
    return;
  }
  if (!banner) {
    // แทรกเหนือ layout ทั้งก้อน (ถ้าแทรกข้างการ์ด จะไปกินช่องใน grid และดันการ์ดข้อมูลไปอยู่คอลัมน์แคบ)
    const card = document.getElementById('prof-nameTh')?.closest('.student-profile-layout')
      || document.getElementById('prof-nameTh')?.closest('.student-profile-card');
    if (!card || !card.parentNode) return;
    banner = document.createElement('div');
    banner.id = 'profile-edit-unlock-banner';
    banner.setAttribute('role', 'status');
    banner.style.cssText = 'display:flex; gap:10px; align-items:flex-start; margin-bottom:14px; padding:12px 16px; border-radius:12px; background:#F5F3FF; border:1px solid #DDD6FE; color:#4C1D95; font-size:14.5px; line-height:1.6;';
    banner.innerHTML = `<span class="material-icons" style="color:#7C3AED;" aria-hidden="true">edit_note</span>
      <div><b>เจ้าหน้าที่เปิดให้แก้ไขข้อมูลส่วนตัว</b><br>แก้ "ชื่อ-สกุล (ไทย/อังกฤษ)" และ "GPAX" ให้ถูกต้อง แล้วกดบันทึก — <b>บันทึกได้ 1 ครั้ง</b> หลังบันทึกระบบจะล็อกกลับ ถ้าต้องแก้อีกให้แจ้งเจ้าหน้าที่</div>`;
    card.parentNode.insertBefore(banner, card);
  }
}

// ตรวจค่าก่อนบันทึกตอนเปิดแก้ไข → ข้อความผิดพลาด หรือ '' ถ้าผ่าน
function validateUnlockedProfileFields() {
  const nameTh = ((document.getElementById('prof-nameTh') as HTMLInputElement)?.value || '').trim();
  const gpa = ((document.getElementById('prof-gpa') as HTMLInputElement)?.value || '').trim();
  if (!nameTh) return 'กรุณากรอกชื่อ-สกุล (ภาษาไทย)';
  if (nameTh.length > 200) return 'ชื่อ-สกุลยาวเกิน 200 ตัวอักษร';
  const nameEn = ((document.getElementById('prof-nameEn') as HTMLInputElement)?.value || '').trim();
  if (!nameEn) return 'กรุณากรอก Name & Surname (English)';
  if (nameEn.length > 200) return 'ชื่อภาษาอังกฤษยาวเกิน 200 ตัวอักษร';
  if (gpa && (!/^\d(\.\d{1,2})?$/.test(gpa) || Number(gpa) > 4)) return 'GPAX ต้องเป็นตัวเลข 0.00 - 4.00 (ทศนิยมไม่เกิน 2 ตำแหน่ง)';
  return '';
}

// 1. โหลดข้อมูลส่วนตัว
async function loadProfile() {
  try {
    const res = await fetch('/api/student/profile');
    const data = await res.json();
    if (data.success) {
      if (data.user) document.getElementById('prof-email').value = data.user.email || '';
      if (data.student) {
        const s = data.student;
        currentStudentAdvisor = s.advisor || null;
        // "แก้ไขข้อมูลที่ล็อกแล้ว x ครั้ง" (SCRUM-166)
        const editCountEl = document.getElementById('prof-edit-count');
        const editInfo = data.profileEdit || { count: 0, lastAt: null };
        if (editCountEl) {
          editCountEl.style.display = editInfo.count > 0 ? '' : 'none';
          editCountEl.textContent = editInfo.count > 0
            ? `แก้ไขข้อมูลที่ล็อกตาม REG แล้ว ${editInfo.count} ครั้ง${editInfo.lastAt ? ` · ล่าสุด ${new Date(editInfo.lastAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}`
            : '';
        }
        showAssignedAdvisors(s.advisors);

        document.getElementById('prof-nameTh').value = s.nameTh || '';
        document.getElementById('prof-nameEn').value = s.nameEn || '';
        document.getElementById('prof-studentCode').value = s.studentCode || '';
        // ชั้นปี / GPAX แสดงให้เห็น (ล็อกตาม REG) — ไม่มีข้อมูลให้เว้นว่าง ไม่เดาค่าเอง (server ตั้งปี 3 ให้ตอนสร้างโปรไฟล์ใหม่)
        document.getElementById('prof-year').value = s.year ? String(s.year) : '';
        const gpaNum = Number(s.gpa);
        document.getElementById('prof-gpa').value = s.gpa !== null && s.gpa !== undefined && s.gpa !== '' && Number.isFinite(gpaNum) ? gpaNum.toFixed(2) : '';
        // แสดงชื่อ หลักสูตร → สาขาวิชา จากรายชื่อกลาง (ค่าที่บันทึกยังเป็นชื่อสาขาเดิมใน data-value)
        const rawMajor = s.major || 'วิศวกรรมซอฟต์แวร์';
        const majorInfo = findIctMajorInfo(rawMajor);
        const majorEl = document.getElementById('prof-major');
        majorEl.dataset.value = rawMajor;
        majorEl.value = majorInfo ? `สาขาวิชา${majorInfo.name}` : rawMajor;
        document.getElementById('prof-curriculum').value = s.curriculum || (majorInfo ? majorInfo.degreeName : '');
        document.getElementById('prof-faculty').value = s.faculty || 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร';
        document.getElementById('prof-phone').value = s.phone || '';
        document.getElementById('prof-lineId').value = s.lineId || '';
        document.getElementById('prof-facebook').value = s.facebook || '';
        const otherEl = document.getElementById('prof-other');
        if (otherEl) {
          otherEl.value = s.otherInfo || '';
          renderOtherInfoLinks();
          otherEl.oninput = renderOtherInfoLinks;
        }
        // วันเริ่ม/สิ้นสุดฝึกงาน = ตามรอบออกฝึกที่เจ้าหน้าที่กำหนด (ผูกรอบอัตโนมัติตอนยื่น Checklist)
        const win = s.internshipWindow || null;
        const startEl = document.getElementById('prof-internship-start');
        const endEl = document.getElementById('prof-internship-end');
        if (startEl) startEl.value = letterThaiDate(win?.internStartDate);
        if (endEl) endEl.value = letterThaiDate(win?.internEndDate);

        // [REQ-04] ล็อคข้อมูลทางวิชาการที่ดึงจากระบบทะเบียน REG ห้ามนิสิตแก้ไข
        ['prof-studentCode', 'prof-nameTh', 'prof-nameEn', 'prof-year', 'prof-gpa', 'prof-major', 'prof-curriculum', 'prof-faculty', 'prof-email'].forEach(id => {
          const el = document.getElementById(id);
          if (el && el.value) {
            el.readOnly = true;
            el.style.backgroundColor = '#F8FAFC';
            el.style.cursor = 'not-allowed';
            el.title = '[REQ-04] ข้อมูลจากระบบทะเบียน REG ถูกล็อค ไม่สามารถแก้ไขได้';
          }
        });
        applyProfileEditUnlock(Boolean(data.profileEditUnlocked));
        // ยังไม่มีชื่อภาษาอังกฤษ → ให้กรอกครั้งแรกได้ (server รับเมื่อค่าเดิมว่าง/"-") แม้ช่องใน HTML ตั้ง readonly ไว้
        const nameEnEl = document.getElementById('prof-nameEn') as HTMLInputElement | null;
        const nameEnVal = (nameEnEl?.value || '').trim();
        if (nameEnEl && !data.profileEditUnlocked && (!nameEnVal || nameEnVal === '-')) {
          nameEnEl.readOnly = false;
          nameEnEl.style.backgroundColor = '#FFFFFF';
          nameEnEl.style.cursor = '';
          nameEnEl.title = 'ยังไม่มีชื่อภาษาอังกฤษ กรอกได้ 1 ครั้ง';
          if (nameEnVal === '-') nameEnEl.value = '';
        }
        // ยังไม่มี GPAX → กรอกครั้งแรกได้ (server รับเมื่อค่าเดิมว่าง)
        const gpaEl = document.getElementById('prof-gpa') as HTMLInputElement | null;
        if (gpaEl && !data.profileEditUnlocked && !gpaEl.value.trim()) {
          openProfileField('prof-gpa', 'ยังไม่มี GPAX กรอกได้ 1 ครั้ง');
        }

        if (s.profileImageUrl) {
          const preview = document.getElementById('profile-photo-preview');
          preview.src = s.profileImageUrl;
          preview.style.display = 'block';
          document.getElementById('photo-prompt').style.display = 'none';
        }
      } else {
        showAssignedAdvisors([]);
      }
      applyProfileKeyEditable(Boolean(data.profileKeyEditable), data.profileMissingFields);
    }
  } catch (err) {
    console.error('Load profile error:', err);
  }
}

// จัดการอัปโหลดรูปโปรไฟล์ (ใช้ร่วมกัน: เลือกไฟล์เอง / หน้าต่างใส่ชุดนิสิต)
async function uploadProfilePhoto(file: File): Promise<{ ok: boolean; message?: string; url?: string }> {
  const formData = new FormData();
  formData.append('profileImage', file);
  formData.append('nameTh', document.getElementById('prof-nameTh').value || 'นิสิต');
  formData.append('nameEn', document.getElementById('prof-nameEn').value || 'Student');
  formData.append('studentCode', document.getElementById('prof-studentCode').value || '670xxxxx');

  try {
    const res = await fetch('/api/student/profile', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (data.success && data.student.profileImageUrl) {
      const preview = document.getElementById('profile-photo-preview');
      preview.src = data.student.profileImageUrl;
      preview.style.display = 'block';
      document.getElementById('photo-prompt').style.display = 'none';
      return { ok: true, url: data.student.profileImageUrl };
    }
    return { ok: false, message: data.message };
  } catch (err) {
    console.error(err);
    return { ok: false };
  }
}

const photoDropzone = document.getElementById('photo-dropzone');
const photoInput = document.getElementById('profile-photo-input');
if (photoDropzone && photoInput) {
  photoDropzone.addEventListener('click', () => photoInput.click());
  photoInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (file) await uploadProfilePhoto(file);
  });
}

// ใส่ชุดนิสิตให้รูป (CR-089): src/client/components/photo_suit.ts
document.getElementById('photo-suit-btn')?.addEventListener('click', () => {
  const preview = document.getElementById('profile-photo-preview') as HTMLImageElement | null;
  window.PhotoSuit?.open({ currentUrl: preview?.getAttribute('src') || '', onSave: uploadProfilePhoto });
});

// อาจารย์ที่ปรึกษา: แสดงอย่างเดียว (นิสิตเลือกเองไม่ได้แล้ว — เจ้าหน้าที่/อาจารย์ประจำวิชาเป็นผู้กำหนด)
// มีที่ปรึกษาหลายคน (SCRUM-149) → คนละช่อง แถวละ 2 ช่อง · คนเดียว/ยังไม่กำหนด = ช่องเดียวเต็มแถว
function showAssignedAdvisors(advisors) {
  const input = document.getElementById('prof-advisor') as HTMLInputElement | null;
  const first = input?.closest('.student-profile-field');
  if (!input || !first) return;
  document.querySelectorAll('[data-extra-advisor]').forEach((el) => el.remove());

  const names = (advisors || []).map((a) => a.staff?.name || '').filter(Boolean);
  const fields = [first];
  for (let i = 1; i < names.length; i++) {
    const field = first.cloneNode(true) as HTMLElement;
    field.dataset.extraAdvisor = '';
    field.querySelector('input').id = `prof-advisor-${i + 1}`;
    field.querySelector('label').htmlFor = `prof-advisor-${i + 1}`;
    fields[i - 1].after(field);
    fields.push(field);
  }
  fields.forEach((field, i) => {
    field.querySelector('input').value = names[i] || '';
    field.querySelector('label').textContent = names.length > 1 ? `อาจารย์ที่ปรึกษา คนที่ ${i + 1}` : 'อาจารย์ที่ปรึกษา';
    // ช่องสุดท้ายที่ไม่มีคู่ = เต็มแถว
    field.classList.toggle('student-profile-field-full', i === fields.length - 1 && i % 2 === 0);
  });
}

// บันทึกข้อมูลส่วนตัว
const saveProfileBtn = document.getElementById('save-profile-btn');
const profilePhoneInput = document.getElementById('prof-phone');
const internshipEmailInput = document.getElementById('prof-lineId');

if (profilePhoneInput) {
  profilePhoneInput.addEventListener('input', () => {
    profilePhoneInput.value = profilePhoneInput.value.replace(/[^0-9]/g, '').slice(0, 10); // ลบขีด/เว้นวรรคก่อนจำกัด 10 หลัก
  });
}

if (saveProfileBtn) {
  saveProfileBtn.addEventListener('click', async () => {
    if (profilePhoneInput && !profilePhoneInput.checkValidity()) {
      profilePhoneInput.reportValidity();
      return;
    }
    if (internshipEmailInput && !internshipEmailInput.checkValidity()) {
      internshipEmailInput.reportValidity();
      return;
    }

    const wasUnlocked = profileEditUnlocked;
    if (wasUnlocked) {
      const problem = validateUnlockedProfileFields();
      if (problem) {
        alert(problem);
        return;
      }
      if (!confirm('ยืนยันบันทึก "ชื่อ-สกุล (ไทย/อังกฤษ)" และ "GPAX" ?\n\nบันทึกแล้วจะแก้ไม่ได้อีก จนกว่าเจ้าหน้าที่จะเปิดให้แก้ไขใหม่')) return;
    }

    const payload = {
      nameTh: document.getElementById('prof-nameTh').value,
      nameEn: document.getElementById('prof-nameEn').value,
      studentCode: document.getElementById('prof-studentCode').value,
      year: document.getElementById('prof-year').value,
      gpa: document.getElementById('prof-gpa').value,
      major: document.getElementById('prof-major').dataset.value || document.getElementById('prof-major').value,
      phone: document.getElementById('prof-phone').value,
      lineId: document.getElementById('prof-lineId').value,
      facebook: document.getElementById('prof-facebook').value,
      otherInfo: document.getElementById('prof-other')?.value || '',
    };

    try {
      const res = await fetch('/api/student/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        alert(wasUnlocked ? '✅ บันทึกข้อมูลส่วนตัวสำเร็จ ระบบล็อก ชื่อ-สกุล และ GPAX กลับแล้ว' : '✅ บันทึกข้อมูลส่วนตัวสำเร็จ');
        // กรอกข้อมูลสำคัญ (ครั้งแรก/ยังไม่ครบ) → โหลดหน้าใหม่ทั้งหน้า ให้ส่วนอื่นเห็นข้อมูลนิสิตและล็อกตาม REG ถ้าครบแล้ว
        if (profileKeyEditable) { window.location.reload(); return; }
        // เคยเปิดแก้ไข → โหลดใหม่ให้ช่องกลับเป็นล็อกตามค่าที่บันทึก
        if (wasUnlocked) await loadProfile();
      } else {
        alert('เกิดข้อผิดพลาด: ' + (data.message || 'บันทึกไม่สำเร็จ'));
      }
    } catch (err) {
      console.error(err);
      alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
    }
  });
}

// ล็อก CV / ชั่วโมงอบรมระหว่างกำลังฝึกงาน (ออกหนังสือส่งตัว -> จบรอบ)
let isInternshipLocked = false;
// วันปิดรับชั่วโมงอบรมที่นิสิตยื่นเอง (SCRUM-167) — { deadline, locked, daysLeft, message } จาก GET /api/student/trainings
let trainingDeadlineInfo = null;
let isTrainingDeadlineLocked = false;

const TRN_TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function trainingDeadlineThai(ymdText) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymdText || '');
  return m ? `${parseInt(m[3], 10)} ${TRN_TH_MONTHS[parseInt(m[2], 10) - 1]} ${parseInt(m[1], 10) + 543}` : (ymdText || '');
}

/** แถบวันปิดรับชั่วโมงอบรม (บนสุดของการ์ดชั่วโมงการอบรม) · ไม่ได้ตั้งวันปิด = ไม่แสดง */
function applyTrainingDeadline(info) {
  trainingDeadlineInfo = info || null;
  isTrainingDeadlineLocked = Boolean(info && info.locked);
  const addBtn = document.getElementById('trn-add-btn');
  const body = addBtn ? addBtn.closest('section')?.querySelector('.card-body') : null;
  let banner = document.getElementById('trn-deadline-banner');
  if (!info || !info.deadline || !body) {
    if (banner) banner.remove();
    return;
  }
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'trn-deadline-banner';
    body.prepend(banner);
  }
  const dateText = trainingDeadlineThai(info.deadline);
  const left = Number(info.daysLeft);
  let tone, icon, text;
  if (info.locked) {
    tone = ['#FEF2F2', '#FECACA', '#991B1B'];
    icon = 'lock_clock';
    text = `<b>ปิดรับการยื่นชั่วโมงอบรมแล้ว</b> (วันสุดท้าย ${dateText}) — ถ้าต้องการเพิ่มชั่วโมง ติดต่ออาจารย์ประจำวิชา`;
  } else if (left <= 7) {
    tone = ['#FFF7ED', '#FED7AA', '#9A3412'];
    icon = 'alarm';
    text = `<b>ยื่นชั่วโมงอบรมได้ถึง ${dateText}</b> ${left === 0 ? '(วันนี้วันสุดท้าย)' : `(เหลือ ${left} วัน)`} — หลังจากนั้นระบบปิดรับ`;
  } else {
    tone = ['#EFF6FF', '#BFDBFE', '#1E40AF'];
    icon = 'event';
    text = `ยื่นชั่วโมงอบรมได้ถึง <b>${dateText}</b> (อีก ${left} วัน)`;
  }
  banner.setAttribute('style', `display:flex; align-items:center; gap:8px; margin-bottom:12px; padding:9px 14px; border-radius:10px; font-size:14.5px; background:${tone[0]}; border:1px solid ${tone[1]}; color:${tone[2]};`);
  banner.innerHTML = `<span class="material-icons" style="font-size:19px;">${icon}</span><span>${text}</span>`;
}
function applyInternshipLock(lock) {
  isInternshipLocked = Boolean(lock && lock.locked);
  const cvInputEl = document.getElementById('cv-upload-input') as HTMLInputElement | null;
  if (cvInputEl) cvInputEl.disabled = isInternshipLocked;
  const cvChangeBtnEl = document.getElementById('cv-change-btn');
  if (cvChangeBtnEl) cvChangeBtnEl.style.display = isInternshipLocked ? 'none' : '';

  let banner = document.getElementById('internship-lock-banner');
  if (!isInternshipLocked) {
    if (banner) banner.remove();
    return;
  }
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'internship-lock-banner';
    banner.className = 'mb-5 bg-indigo-50 border-l-4 border-indigo-500 p-4 rounded-r-xl shadow-sm';
    const main = document.querySelector('.main-content') || document.body;
    // layout sidebar: section อยู่ใน .status-all-panels → แทรกแบนเนอร์ก่อนกล่อง panel (แสดงทุกแท็บ)
    const anchor = main.querySelector('.status-all-panels') || main.querySelector('section');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(banner, anchor);
    else main.prepend(banner);
  }
  banner.innerHTML = `
    <div class="flex items-start gap-3">
      <span class="material-icons text-indigo-500 text-2xl">lock_clock</span>
      <div>
        <h4 class="text-sm font-bold text-indigo-800">อยู่ระหว่างฝึกงาน — CV และชั่วโมงอบรมเป็นแบบอ่านอย่างเดียว</h4>
        <p class="text-xs text-indigo-700 mt-0.5">${lock.message || ''}</p>
      </div>
    </div>`;
}

// 2. โหลดชั่วโมงการอบรม
async function loadTrainings() {
  try {
    const res = await fetch('/api/student/trainings');
    const data = await res.json();
    if (data.success && data.trainings) {
      currentTrainingsData = data.trainings;
      applyInternshipLock(data.internshipLock);
      applyTrainingDeadline(data.trainingDeadline);
      renderTrainingsPage();
    }
  } catch (err) {
    console.error('Load trainings error:', err);
  } finally {
    checkPlacementUnlock();
  }
}

// เกณฑ์ชั่วโมงอบรม: window.TrainingRules (src/client/components/training_rules.ts · ค่าจาก src/utils/trainingHours.ts)

// แบ่งหน้าตารางชั่วโมงการอบรม (หน้าละ 9 รายการ)
const TRAININGS_PAGE_SIZE = 9;
let trainingsPage = 1;

const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function parseIsoDate(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  const dt = value ? new Date(value) : null;
  if (!dt || isNaN(dt.getTime())) return null;
  return { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() };
}

// ===== วันที่ภาษาไทย ("2 พฤศจิกายน 2569") — ใช้แสดงวันเริ่ม/สิ้นสุดฝึกในโปรไฟล์ (แบบหนังสือใช้ official_letter.ts) =====
const LETTER_THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

/** "2026-11-02" -> "2 พฤศจิกายน 2569" */
function letterThaiDate(ymd) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return `${parseInt(m[3], 10)} ${LETTER_THAI_MONTHS[parseInt(m[2], 10) - 1]} ${parseInt(m[1], 10) + 543}`;
}

// "13 พ.ย. 2569" / ช่วงวัน "7–8 พ.ย. 2569", "30 ต.ค. – 2 พ.ย. 2569"
function formatThaiDateRange(startValue, endValue) {
  const a = parseIsoDate(startValue);
  if (!a) return '';
  const b = parseIsoDate(endValue);
  const fmt = (x, withYear = true) => `${x.d} ${THAI_MONTHS_SHORT[x.m - 1]}${withYear ? ' ' + (x.y + 543) : ''}`;
  if (!b || (a.y === b.y && a.m === b.m && a.d === b.d)) return fmt(a);
  if (a.y === b.y && a.m === b.m) return `${a.d}–${fmt(b)}`;
  if (a.y === b.y) return `${fmt(a, false)} – ${fmt(b)}`;
  return `${fmt(a)} – ${fmt(b)}`;
}

// แยกข้อมูลแสดงผลจาก TrainingRecord — ใช้ตัวกลางร่วมกับหน้าอาจารย์ (src/client/components/training_view.ts)
function getTrainingView(t) {
  return window.TrainingView.view(t);
}

function getTrainingFilters() {
  const val = (id) => (document.getElementById(id)?.value || '').trim();
  return {
    q: val('trn-search').toLowerCase(),
    type: val('trn-filter-type'),
    source: val('trn-filter-source'),
    status: val('trn-filter-status'),
  };
}

window.onTrainingFilterChange = function() {
  trainingsPage = 1;
  renderTrainingsPage();
};

function renderTrainingSummary(list) {
  const box = document.getElementById('trn-summary');
  if (!box) return;
  const sum = (arr) => arr.reduce((s, t) => s + (Number(t.hours) || 0), 0);
  const REQ = window.TrainingRules.REQUIRED;
  const { soft, hard, facultyHard } = window.TrainingRules.sum(list);
  const pendingHours = sum(list.filter((t) => t.status !== 'APPROVED' && t.status !== 'REJECTED'));
  // % เต็มที่ 100 แม้ชั่วโมงเกินเกณฑ์ (ตัวเลขชั่วโมงยังแสดงค่าจริง)
  const pct = (v, max) => (max > 0 ? Math.min(100, Math.round((v / max) * 100)) : 0);
  const bar = (v, max, tone) => `<div class="trn-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${v}"><span class="trn-bar-fill trn-bar-fill--${tone}" style="width:${Math.min(100, pct(v, max))}%"></span></div>`;
  const skillCard = (label, tone, value, max, hint) => `
    <div class="trn-stat trn-stat--${tone}">
      <div class="trn-stat-head">
        <span class="trn-stat-label"><span class="trn-dot trn-dot--${tone}"></span>${label}</span>
        <span class="trn-badge trn-badge--${value >= max ? 'pass' : 'muted'}">${value >= max ? '<span class="material-icons">check</span>ครบเกณฑ์' : `ขาดอีก ${max - value} ชม.`}</span>
      </div>
      <div class="trn-stat-value">${value}<span class="trn-stat-unit">/ เกณฑ์ ${max} ชม.</span></div>
      <div class="trn-stat-row"><span>ความคืบหน้า</span><span class="trn-stat-pct trn-stat-pct--${tone}">${pct(value, max)}%</span></div>
      ${bar(value, max, tone)}
      <div class="trn-stat-hint">${hint}</div>
    </div>`;

  box.innerHTML = `
    ${skillCard('ทักษะด้านอารมณ์และสังคม (Soft Skill)', 'indigo', soft, REQ.SOFT, 'การสื่อสาร การทำงานเป็นทีม เทคนิคการสัมภาษณ์')}
    ${skillCard('ทักษะด้านวิชาชีพและเทคนิค (Hard Skill)', 'sky', hard, REQ.HARD, 'การวิเคราะห์ข้อมูล เครื่องมือเฉพาะทาง ความปลอดภัยไซเบอร์')}
    ${skillCard('ทักษะด้านอารมณ์และสังคมของคณะ (Soft Skill)', 'green', facultyHard, REQ.FACULTY_HARD, 'กิจกรรมที่คณะจัด — อาจารย์ / เจ้าหน้าที่เป็นผู้เพิ่มชั่วโมงให้')}
  `;
  if (pendingHours > 0) {
    box.insertAdjacentHTML('beforeend', `<div class="trn-stat-hint" style="grid-column:1 / -1;">มีอีก ${pendingHours} ชม. รออาจารย์ประจำวิชาตรวจ (ยังไม่นับรวม)</div>`);
  }
}

function renderTrainingsPage() {
  const tbody = document.getElementById('trainings-table-body');
  if (!tbody) return;

  const all = currentTrainingsData || [];
  renderTrainingSummary(all);
  const addBtn = document.getElementById('trn-add-btn');
  if (addBtn) {
    addBtn.disabled = isInternshipLocked || isTrainingDeadlineLocked;
    addBtn.title = isTrainingDeadlineLocked ? 'ปิดรับการยื่นชั่วโมงอบรมแล้ว' : isInternshipLocked ? 'ล็อกระหว่างฝึกงาน เพิ่มข้อมูลไม่ได้' : 'สำหรับคอร์สออนไลน์/ภายนอก พร้อมแนบ Certificate';
  }

  const f = getTrainingFilters();
  const rows = all
    .map((t, i) => ({ t, v: getTrainingView(t), order: i + 1 }))
    .filter(({ t, v }) =>
      (!f.q || `${v.title} ${v.sub} ${t.title || ''}`.toLowerCase().includes(f.q)) &&
      window.TrainingRules.matchesType(t, f.type) &&
      (!f.source || v.sourceKey === f.source) &&
      (!f.status || v.statusKey === f.status));

  const totalPages = Math.max(1, Math.ceil(rows.length / TRAININGS_PAGE_SIZE));
  if (trainingsPage > totalPages) trainingsPage = totalPages;
  if (trainingsPage < 1) trainingsPage = 1;
  const start = (trainingsPage - 1) * TRAININGS_PAGE_SIZE;
  const pageItems = rows.slice(start, start + TRAININGS_PAGE_SIZE);

  if (all.length === 0) {
    tbody.innerHTML = `<tr class="trn-empty-row"><td colspan="7"><div class="trn-empty">
      <span class="material-icons">school</span>
      <div class="trn-empty-title">ยังไม่มีชั่วโมงอบรม</div>
      <div class="trn-empty-sub">ชั่วโมงจาก Check-in หน้างานจะแสดงอัตโนมัติ</div>
    </div></td></tr>`;
  } else if (rows.length === 0) {
    tbody.innerHTML = `<tr class="trn-empty-row"><td colspan="7"><div class="trn-empty">
      <span class="material-icons">filter_alt_off</span>
      <div class="trn-empty-title">ไม่พบรายการที่ตรงกับตัวกรอง</div>
    </div></td></tr>`;
  } else {
    tbody.innerHTML = pageItems.map(({ t, v, order }) => {
      // แก้ไขได้: รายการที่นิสิตอัปโหลดเองและยังไม่ผ่านการตรวจ (รอตรวจ / ไม่ผ่าน) · ลบได้เฉพาะที่ยังรอตรวจ
      const lockReason = isInternshipLocked
        ? 'ล็อกระหว่างฝึกงาน แก้ไขไม่ได้'
        : isTrainingDeadlineLocked && v.isStudentUpload && v.statusKey !== 'APPROVED'
        ? 'ปิดรับการยื่นชั่วโมงอบรมแล้ว แก้ไขไม่ได้'
        : !v.isStudentUpload
        ? 'บันทึกโดยเจ้าหน้าที่ แก้ไขไม่ได้'
        : v.statusKey === 'APPROVED'
        ? 'ตรวจผ่านแล้ว แก้ไขไม่ได้'
        : '';
      const actionsHtml = lockReason
        ? `<span class="trn-icon-btn trn-icon-btn--lock" tabindex="0" title="${lockReason}" aria-label="${lockReason}"><span class="material-icons">lock</span></span>`
        : `<button type="button" class="trn-icon-btn" title="แก้ไขรายการ" aria-label="แก้ไขรายการ" onclick="openTrainingModal(${t.id})"><span class="material-icons">edit</span></button>`
          + (v.statusKey === 'PENDING'
            ? `<button type="button" class="trn-icon-btn trn-icon-btn--danger" title="ลบรายการ" aria-label="ลบรายการ" onclick="deleteTraining(${t.id})"><span class="material-icons">delete_outline</span></button>`
            : '');
      return window.TrainingView.rowHtml(t, order, { viewOnclick: `viewTraining(${t.id})`, actionsHtml });
    }).join('');
  }

  renderTrainingsPagination(rows.length, totalPages, start, pageItems.length);
}

function renderTrainingsPagination(total, totalPages, start, shown) {
  const bar = document.getElementById('trainings-pagination');
  if (!bar) return;
  if (total === 0) {
    bar.innerHTML = '';
    bar.style.display = 'none';
    return;
  }
  bar.style.display = '';

  const navBtn = (label, target, disabled, iconFirst) => {
    const icon = `<span class="material-icons">${iconFirst ? 'chevron_left' : 'chevron_right'}</span>`;
    return `<button type="button" class="trn-page-btn trn-page-nav" ${disabled ? 'disabled' : `onclick="goTrainingsPage(${target})"`}>${iconFirst ? icon + label : label + icon}</button>`;
  };
  let pages = '';
  for (let p = 1; p <= totalPages; p++) {
    const active = p === trainingsPage;
    pages += `<button type="button" class="trn-page-btn${active ? ' is-active' : ''}" ${active ? 'aria-current="page"' : `onclick="goTrainingsPage(${p})"`}>${p}</button>`;
  }

  bar.innerHTML = `
    <div class="trn-foot-count">
      <span class="trn-dot trn-dot--green"></span>
      แสดงผล <b>${start + 1}–${start + shown}</b> จากทั้งหมด <b>${total}</b> รายการ
    </div>
    ${totalPages > 1 ? `<div class="trn-pages">
      ${navBtn('ก่อนหน้า', trainingsPage - 1, trainingsPage <= 1, true)}
      ${pages}
      ${navBtn('ถัดไป', trainingsPage + 1, trainingsPage >= totalPages, false)}
    </div>` : ''}
  `;
}

window.goTrainingsPage = function(page) {
  trainingsPage = page;
  renderTrainingsPage();
};

window.deleteTraining = async function(id) {
  if (confirm('คุณต้องการลบรายการอบรมนี้หรือไม่?')) {
    try {
      const res = await fetch(`/api/student/trainings/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        loadTrainings();
      } else {
        alert('ไม่สามารถลบได้: ' + (data.message || 'เกิดข้อผิดพลาด'));
      }
    } catch (err) {
      console.error(err);
    }
  }
};

// ---- หน้าต่างกลาง / lightbox / รายละเอียด: ใช้ตัวกลางร่วมกับหน้าอาจารย์ (src/client/components/training_view.ts) ----
function closeTrainingModal() {
  window.TrainingView.close();
}
window.closeTrainingModal = closeTrainingModal;

function showTrainingModal(title, bodyHtml, footHtml) {
  window.TrainingView.show(title, bodyHtml, footHtml);
}

function getCertificateImageUrl(url) {
  return window.TrainingView.certImageUrl(url);
}

function closeCertificateLightbox() {
  window.TrainingView.closeLightbox();
}

// ปิดหน้าต่าง (ปุ่มปิด / Esc / คลิกพื้นหลัง) -> คืนหน่วยความจำของตัวอย่างไฟล์ที่เลือก
window.TrainingView.onClose(() => releaseTrainingPreviewUrl());

// ดูรายละเอียดรายการ (หน้าต่างเดียวกับหน้าอาจารย์)
window.viewTraining = function(id) {
  const t = (currentTrainingsData || []).find((x) => x.id === id);
  if (!t) return;
  window.TrainingView.openDetail(t);
};

// ---- Modal "เพิ่มข้อมูลการอบรม" (ใช้ POST /api/student/trainings เดิม: title, skillType, hours, certificate) ----
const TRAINING_CERT_EXTS = ['.pdf', '.jpg', '.jpeg', '.png'];
const TRAINING_CERT_MAX = 10 * 1024 * 1024;
let trainingModalFile = null;
const trainingModalTouched = new Set();
// โหมดแก้ไข: id ของรายการที่แก้ (null = เพิ่มใหม่) — แก้แล้วไม่ต้องแนบไฟล์ใหม่ (ใช้ไฟล์เดิมได้)
let trainingModalEditId = null;

window.openTrainingModal = function(editId) {
  if (isInternshipLocked) return;
  if (isTrainingDeadlineLocked) {
    alert(trainingDeadlineInfo?.message || 'ปิดรับการยื่นชั่วโมงอบรมแล้ว — ติดต่ออาจารย์ประจำวิชา');
    return;
  }
  const editing = editId ? (currentTrainingsData || []).find((x) => x.id === editId) : null;
  if (editId && !editing) return;
  trainingModalEditId = editing ? editing.id : null;
  trainingModalFile = null;
  trainingModalTouched.clear();
  showTrainingModal(editing ? 'แก้ไขข้อมูลการอบรม' : 'เพิ่มข้อมูลการอบรม', `
    <p class="trn-modal-intro">${editing
      ? 'แก้ไขแล้วรายการจะกลับเป็น "รอตรวจ" ให้อาจารย์ตรวจใหม่ · ต้องกรอกหน่วยงานผู้จัดและลิงก์ให้ครบ · ไม่แนบไฟล์ใหม่ = ใช้ไฟล์ Certificate เดิม'
      : 'สำหรับคอร์สออนไลน์/ภายนอก ชั่วโมงจาก Check-in หน้างานไม่ต้องเพิ่มเอง รายการใหม่จะมีสถานะ "รอตรวจ" จนกว่าอาจารย์จะอนุมัติ'}</p>
    <div class="trn-field">
      <label for="trn-f-title">ชื่อคอร์ส / กิจกรรม <span class="trn-req">*</span></label>
      <input id="trn-f-title" class="trn-input" type="text" maxlength="200" placeholder="เช่น Google Cybersecurity Professional Certificate" data-field="title" />
      <div class="trn-field-error" data-error="title"></div>
    </div>
    <div class="trn-field">
      <label for="trn-f-date">วันที่ลงกิจกรรม <span class="trn-req">*</span></label>
      <input id="trn-f-date" class="trn-input" type="date" max="${todayYmdBangkokClient()}" data-field="date" />
      <div class="trn-field-error" data-error="date"></div>
    </div>
    <div class="trn-field-grid">
      <div class="trn-field">
        <label for="trn-f-type">ประเภท <span class="trn-req">*</span></label>
        <select id="trn-f-type" class="trn-input" data-field="type">
          <option value="">เลือกประเภท</option>
          <option value="soft">Soft skill</option>
          <option value="hard">Hard skill</option>
        </select>
        <div class="trn-field-error" data-error="type"></div>
      </div>
      <div class="trn-field">
        <label for="trn-f-hours">จำนวนชั่วโมง <span class="trn-req">*</span></label>
        <input id="trn-f-hours" class="trn-input" type="number" min="1" step="1" inputmode="numeric" placeholder="เช่น 6" data-field="hours" />
        <div class="trn-field-error" data-error="hours"></div>
      </div>
    </div>
    <div class="trn-field">
      <label for="trn-f-org">หน่วยงานผู้จัด <span class="trn-req">*</span></label>
      <input id="trn-f-org" class="trn-input" type="text" maxlength="200" placeholder="เช่น Google Developer Group, คณะ ICT ม.พะเยา" data-field="org" />
      <div class="trn-field-error" data-error="org"></div>
    </div>
    <div class="trn-field">
      <label for="trn-f-link">ลิงก์ประชาสัมพันธ์ / ลงทะเบียน <span class="trn-req">*</span></label>
      <input id="trn-f-link" class="trn-input" type="url" maxlength="1000" inputmode="url" placeholder="หน้าประชาสัมพันธ์/ลงทะเบียนของผู้จัด หรือลิงก์ตรวจสอบใบรับรอง https://..." data-field="link" />
      <div class="trn-field-error" data-error="link"></div>
    </div>
    <div class="trn-field">
      <label>แนบ Certificate ${editing ? '<span style="font-weight:400; color:#64748B;">(ไม่บังคับ — ไม่แนบ = ใช้ไฟล์เดิม)</span>' : '<span class="trn-req">*</span>'}</label>
      <input id="trn-f-file" type="file" accept=".pdf,.jpg,.jpeg,.png" hidden />
      <div class="trn-drop" id="trn-f-drop" tabindex="0" role="button" aria-label="เลือกไฟล์ Certificate">
        <span class="material-icons">cloud_upload</span>
        <span class="trn-drop-text" id="trn-f-file-name">ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์</span>
        <span class="trn-drop-help">PDF, JPG, PNG • ไม่เกิน 10MB</span>
      </div>
      <div class="trn-field-error" data-error="file"></div>
      <!-- ตัวอย่างไฟล์ที่เลือก (รูป = แสดงรูป · PDF = ตัวดู PDF) ก่อนกดบันทึก -->
      <div class="trn-pick-preview" id="trn-f-preview" hidden></div>
    </div>
  `, `
    <button type="button" class="trn-btn trn-btn--ghost" onclick="closeTrainingModal()">ยกเลิก</button>
    <button type="button" class="trn-btn trn-btn--primary" id="trn-f-submit" disabled onclick="submitTrainingModal()">บันทึก</button>
  `);

  if (editing) {
    (document.getElementById('trn-f-title') as HTMLInputElement).value = editing.title || '';
    (document.getElementById('trn-f-type') as HTMLSelectElement).value = editing.skillType === 'HARD' ? 'hard' : 'soft';
    (document.getElementById('trn-f-hours') as HTMLInputElement).value = String(editing.hours || '');
    (document.getElementById('trn-f-date') as HTMLInputElement).value = editing.activityDate ? String(editing.activityDate).slice(0, 10) : '';
    (document.getElementById('trn-f-org') as HTMLInputElement).value = editing.organizer || '';
    (document.getElementById('trn-f-link') as HTMLInputElement).value = editing.certificateLink || '';
    // รายการเก่าที่ยังไม่มีผู้จัด/ลิงก์ -> โชว์ข้อความให้กรอกทันที
    ['org', 'link', 'date'].forEach((k) => trainingModalTouched.add(k));
  }

  const root = document.getElementById('trn-modal-root');
  root.querySelectorAll('[data-field]').forEach((el) => {
    const mark = () => { trainingModalTouched.add(el.getAttribute('data-field')); validateTrainingModal(); };
    el.addEventListener('input', mark);
    el.addEventListener('change', mark);
    el.addEventListener('blur', mark);
  });
  const fileInput = document.getElementById('trn-f-file') as HTMLInputElement;
  const drop = document.getElementById('trn-f-drop');
  const pick = (file) => {
    trainingModalFile = file || null;
    trainingModalTouched.add('file');
    const nameEl = document.getElementById('trn-f-file-name');
    if (nameEl) nameEl.textContent = file ? `${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)` : 'ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์';
    drop.classList.toggle('has-file', Boolean(file));
    renderTrainingFilePreview(file, editing);
    validateTrainingModal();
  };
  drop.addEventListener('click', () => fileInput.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
  fileInput.addEventListener('change', () => pick(fileInput.files?.[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); pick(e.dataTransfer?.files?.[0]); });
  if (editing) {
    const nameEl = document.getElementById('trn-f-file-name');
    if (nameEl && editing.certificateFileUrl) nameEl.textContent = 'ใช้ไฟล์เดิม — คลิกเพื่อเปลี่ยนไฟล์';
    renderTrainingFilePreview(null, editing);
    validateTrainingModal();
  }
  (document.getElementById(editing && !editing.organizer ? 'trn-f-org' : 'trn-f-title') as HTMLInputElement)?.focus();
};

// ---- ตัวอย่างไฟล์ Certificate ในหน้าต่างเพิ่ม/แก้ไข (ให้นิสิตเห็นไฟล์ก่อนกดบันทึก) ----
let trainingPreviewUrl = null;
let trainingPreviewToken = 0; // เลือกไฟล์ใหม่ระหว่างกำลังวาด PDF → ทิ้งผลของไฟล์เก่า
let trainingPreviewPdf: ArrayBuffer | null = null; // PDF ที่เลือกอยู่ (ไว้วาดใหม่ขนาดใหญ่ตอนกดดูภาพใหญ่)

// ===== ตัวอย่าง PDF แบบรูป (ไม่มีแถบเครื่องมือ/กรอบดำของตัวดู PDF ใน browser) =====
// pdf.js จาก cdnjs (เวอร์ชันตายตัว) — โหลดเฉพาะตอนเลือกไฟล์ PDF · ไฟล์อยู่ในเครื่องนิสิต ไม่ได้ส่งไปไหน
const PDFJS_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.9.124';
const PDF_PREVIEW_MAX_PAGES = 5;
let pdfjsLoading: Promise<any> | null = null;

function loadPdfJs(): Promise<any> {
  if (!pdfjsLoading) {
    pdfjsLoading = import(/* webpackIgnore: true */ `${PDFJS_BASE}/pdf.min.mjs`)
      .then((lib) => {
        lib.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}/pdf.worker.min.mjs`;
        return lib;
      })
      .catch((err) => { pdfjsLoading = null; throw err; });
  }
  return pdfjsLoading;
}

/** วาด PDF (ไม่เกิน 5 หน้า) เป็นรูปเต็มความกว้าง — สำเร็จคืน element ที่มีรูป, ไม่สำเร็จคืน null (ให้ใช้ตัวดู PDF แทน) */
async function renderPdfPagesAsImages(data: Uint8Array, width: number): Promise<HTMLElement | null> {
  try {
    const lib = await loadPdfJs();
    const pdf = await lib.getDocument({ data, isEvalSupported: false }).promise;
    const wrap = document.createElement('div');
    const pages = Math.min(pdf.numPages, PDF_PREVIEW_MAX_PAGES);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (let i = 1; i <= pages; i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (width / base.width) * dpr });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `หน้า ${i} ของ PDF ที่เลือก`);
      canvas.style.cssText = `display:block; width:100%; height:auto; background:#ffffff;${i > 1 ? ' border-top:1px solid #e2e8f0;' : ''}`;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      wrap.appendChild(canvas);
    }
    if (pdf.numPages > pages) {
      wrap.insertAdjacentHTML('beforeend', `<div style="padding:6px 10px; font-size:14px; color:#64748B; text-align:center;">แสดง ${pages} จาก ${pdf.numPages} หน้า</div>`);
    }
    pdf.destroy();
    return wrap;
  } catch (err) {
    console.warn('PDF preview (pdf.js) failed, fallback to browser viewer:', err);
    return null;
  }
}

/** กดตัวอย่าง PDF → วาดใหม่เต็มจอแล้วเปิดใน lightbox (หลายหน้าเลื่อนดูได้) */
async function openTrainingPdfLightbox() {
  if (!trainingPreviewPdf) return;
  document.body.style.cursor = 'progress';
  try {
    const width = Math.min(1100, Math.round(window.innerWidth * 0.94));
    const pages = await renderPdfPagesAsImages(new Uint8Array(trainingPreviewPdf.slice(0)), width);
    const urls = pages ? [...pages.querySelectorAll('canvas')].map((c) => (c as HTMLCanvasElement).toDataURL('image/jpeg', 0.92)) : [];
    if (urls.length) window.TrainingView.openLightbox(urls);
  } finally {
    document.body.style.cursor = '';
  }
}
window.openTrainingPdfLightbox = openTrainingPdfLightbox;

function releaseTrainingPreviewUrl() {
  trainingPreviewPdf = null;
  if (trainingPreviewUrl) {
    URL.revokeObjectURL(trainingPreviewUrl);
    trainingPreviewUrl = null;
  }
}

/**
 * file = ไฟล์ที่เพิ่งเลือก (แสดงจากเครื่องนิสิต ยังไม่อัปโหลด)
 * ไม่มีไฟล์ใหม่ + โหมดแก้ไข = แสดงไฟล์เดิมที่อัปโหลดไว้
 */
function renderTrainingFilePreview(file, editing) {
  const box = document.getElementById('trn-f-preview');
  if (!box) return;
  releaseTrainingPreviewUrl();
  box.innerHTML = '';
  const name = String(file?.name || '').toLowerCase();
  const isPdf = file ? (file.type === 'application/pdf' || name.endsWith('.pdf')) : false;
  const isImage = file ? (/^image\/(png|jpe?g)$/.test(file.type) || /\.(png|jpe?g)$/.test(name)) : false;

  let label = '';
  const token = ++trainingPreviewToken;
  if (file && (isPdf || isImage) && file.size <= TRAINING_CERT_MAX) {
    trainingPreviewUrl = URL.createObjectURL(file);
    label = 'ตัวอย่างไฟล์ที่เลือก (ยังไม่อัปโหลด)';
    if (isImage) {
      box.innerHTML = `<img src="${trainingPreviewUrl}" alt="ตัวอย่าง Certificate ที่เลือก" title="คลิกเพื่อดูภาพใหญ่" style="cursor:zoom-in;" onclick="TrainingView.openLightbox(this.src)" />`;
    } else {
      // PDF: วาดเป็นรูปเต็ม ๆ (เลื่อนดูได้) — วาดไม่ได้ (เช่น ออฟไลน์) ใช้ตัวดู PDF ของ browser แบบซ่อนแถบเครื่องมือ
      box.innerHTML = `<div class="trn-pdf-pages" style="max-height:420px; overflow-y:auto; background:#ffffff;">
        <div style="padding:24px 12px; text-align:center; font-size:14px; color:#64748B;">กำลังแสดงตัวอย่าง PDF…</div>
      </div>`;
      const pagesEl = box.querySelector('.trn-pdf-pages') as HTMLElement | null;
      const pdfUrl = trainingPreviewUrl;
      file.arrayBuffer()
        .then((buf) => {
          if (token === trainingPreviewToken) trainingPreviewPdf = buf;
          // ส่งสำเนาให้ pdf.js (buffer ที่ส่งเข้า worker จะใช้ซ้ำไม่ได้)
          return renderPdfPagesAsImages(new Uint8Array(buf.slice(0)), (pagesEl?.clientWidth || 480));
        })
        .then((images) => {
          if (token !== trainingPreviewToken || !pagesEl) return;
          pagesEl.innerHTML = '';
          if (images) {
            pagesEl.appendChild(images);
            // กดที่ภาพ → ดูภาพใหญ่เต็มจอ
            pagesEl.style.cursor = 'zoom-in';
            pagesEl.title = 'คลิกเพื่อดูภาพใหญ่';
            pagesEl.setAttribute('role', 'button');
            pagesEl.tabIndex = 0;
            pagesEl.onclick = () => openTrainingPdfLightbox();
            pagesEl.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTrainingPdfLightbox(); } };
          } else pagesEl.innerHTML = `<iframe src="${pdfUrl}#toolbar=0&navpanes=0&view=FitH" title="ตัวอย่าง PDF ที่เลือก" style="display:block; width:100%; height:420px; border:0;"></iframe>`;
        });
    }
  } else if (!file && editing && editing.certificateFileUrl) {
    const url = escapeStudentHtml(editing.certificateFileUrl);
    const img = getCertificateImageUrl(editing.certificateFileUrl);
    label = 'ไฟล์เดิม (ไม่แนบไฟล์ใหม่ = ใช้ไฟล์นี้)';
    box.innerHTML = img
      ? `<img src="${escapeStudentHtml(img)}" alt="Certificate ไฟล์เดิม" title="คลิกเพื่อดูภาพใหญ่" style="cursor:zoom-in;" onclick="TrainingView.openLightbox(this.src)" />`
      : `<iframe src="${url}" title="Certificate ไฟล์เดิม"></iframe>`;
  }
  if (!box.innerHTML) {
    box.hidden = true;
    return;
  }
  const zoomHint = (isImage || isPdf || box.querySelector('img')) ? ' · คลิกที่ภาพเพื่อดูขนาดใหญ่' : '';
  box.insertAdjacentHTML('afterbegin', `<div class="trn-pick-preview-label">${label}${zoomHint}</div>`);
  box.hidden = false;
}

// ชื่อไฟล์ PDF ของหนังสือราชการ (browser ใช้ <title> เป็นชื่อไฟล์เริ่มต้นตอน "บันทึกเป็น PDF")
// ตัดอักขระที่ใช้ในชื่อไฟล์ Windows ไม่ได้ — รูปแบบเดียวกับฝั่งเจ้าหน้าที่ (admin_dashboard.ts → letterFileTitle)
function letterFileTitle(type, companyName) {
  const comp = String(companyName || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'สถานประกอบการ';
  return type === 'DISPATCH'
    ? `หนังสือส่งตัวมหาวิทยาลัยพะเยา (${comp})`
    : `ขอความอนุเคราะห์รับนิสิตฝึกงาน มหาวิทยาลัยพะเยา (${comp})`;
}

// ลิงก์ที่กดได้อย่างปลอดภัย (http/https เท่านั้น)
function isHttpLink(value) {
  try {
    const u = new URL(String(value || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function validateTrainingModal() {
  const title = (document.getElementById('trn-f-title') as HTMLInputElement)?.value.trim() || '';
  const type = (document.getElementById('trn-f-type') as HTMLSelectElement)?.value || '';
  const hoursRaw = (document.getElementById('trn-f-hours') as HTMLInputElement)?.value.trim() || '';
  const hours = Number(hoursRaw);
  const link = (document.getElementById('trn-f-link') as HTMLInputElement)?.value.trim() || '';
  const org = (document.getElementById('trn-f-org') as HTMLInputElement)?.value.trim() || '';
  const activityDate = (document.getElementById('trn-f-date') as HTMLInputElement)?.value || '';
  const errors = { title: '', date: '', type: '', hours: '', org: '', link: '', file: '' };
  if (!title) errors.title = 'กรุณากรอกชื่อคอร์ส';
  if (!activityDate) errors.date = 'กรุณาระบุวันที่ลงกิจกรรม';
  else if (activityDate > todayYmdBangkokClient()) errors.date = 'วันที่ลงกิจกรรมต้องไม่เป็นวันในอนาคต';
  // T-03: บังคับหน่วยงานผู้จัด + ลิงก์ (http/https) — API ตรวจซ้ำ
  if (!org) errors.org = 'กรุณากรอกหน่วยงานผู้จัด';
  if (!link) errors.link = 'กรุณากรอกลิงก์ประชาสัมพันธ์ / ลงทะเบียน';
  else if (!isHttpLink(link)) errors.link = 'ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://';
  if (!type) errors.type = 'กรุณาเลือกประเภท';
  if (!hoursRaw) errors.hours = 'กรุณากรอกจำนวนชั่วโมง';
  else if (!Number.isInteger(hours) || hours <= 0) errors.hours = 'จำนวนชั่วโมงต้องเป็นจำนวนเต็มมากกว่า 0';
  if (!trainingModalFile) {
    // แก้ไข: ไม่แนบไฟล์ใหม่ได้ (ใช้ไฟล์เดิม)
    if (!trainingModalEditId) errors.file = 'กรุณาแนบไฟล์ Certificate';
  } else {
    const name = trainingModalFile.name.toLowerCase();
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
    if (!TRAINING_CERT_EXTS.includes(ext)) errors.file = 'รองรับเฉพาะไฟล์ PDF, JPG หรือ PNG';
    else if (trainingModalFile.size > TRAINING_CERT_MAX) errors.file = 'ไฟล์มีขนาดเกิน 10MB';
  }
  const root = document.getElementById('trn-modal-root');
  Object.entries(errors).forEach(([key, msg]) => {
    const show = trainingModalTouched.has(key) ? msg : '';
    const el = root?.querySelector(`[data-error="${key}"]`);
    if (el) el.textContent = show;
    const input = key === 'file' ? document.getElementById('trn-f-drop') : root?.querySelector(`[data-field="${key}"]`);
    if (input) input.classList.toggle('is-invalid', Boolean(show));
  });
  const ok = Object.values(errors).every((m) => !m);
  const submit = document.getElementById('trn-f-submit') as HTMLButtonElement;
  if (submit && !submit.dataset.busy) submit.disabled = !ok;
  return ok;
}

window.submitTrainingModal = async function() {
  ['title', 'date', 'type', 'hours', 'org', 'link', 'file'].forEach((k) => trainingModalTouched.add(k));
  if (!validateTrainingModal()) return;
  const submit = document.getElementById('trn-f-submit') as HTMLButtonElement;
  submit.dataset.busy = '1';
  submit.disabled = true;
  submit.textContent = 'กำลังบันทึก...';
  try {
    const formData = new FormData();
    formData.append('hours', (document.getElementById('trn-f-hours') as HTMLInputElement).value.trim());
    formData.append('skillType', (document.getElementById('trn-f-type') as HTMLSelectElement).value);
    formData.append('title', (document.getElementById('trn-f-title') as HTMLInputElement).value.trim());
    formData.append('activityDate', (document.getElementById('trn-f-date') as HTMLInputElement).value);
    formData.append('organizer', (document.getElementById('trn-f-org') as HTMLInputElement).value.trim());
    formData.append('certificateLink', (document.getElementById('trn-f-link') as HTMLInputElement).value.trim());
    if (trainingModalFile) formData.append('certificate', trainingModalFile);
    const res = trainingModalEditId
      ? await fetch(`/api/student/trainings/${trainingModalEditId}`, { method: 'PUT', body: formData })
      : await fetch('/api/student/trainings', { method: 'POST', body: formData });
    const data = await res.json().catch(() => null);
    if (data && data.success) {
      closeTrainingModal();
      await loadTrainings();
    } else {
      alert('บันทึกไม่สำเร็จ: ' + ((data && data.message) || 'เกิดข้อผิดพลาด'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  } finally {
    if (document.body.contains(submit)) {
      delete submit.dataset.busy;
      submit.textContent = 'บันทึก';
      validateTrainingModal();
    }
  }
};

// 3. จัดการ CV
async function loadCv() {
  try {
    const res = await fetch('/api/student/cv');
    const data = await res.json();
    if (data.success) applyInternshipLock(data.internshipLock);
    if (data.success && data.cv) {
      currentCvData = data.cv;
      currentCvComments = Array.isArray(data.comments) ? data.comments : [];
      if (data.cv.fileUrl) {
        renderCvPreview(data.cv.fileUrl, data.cv.fileName, data.cv.state, null);
        markCvCommentsSeenIfVisible();
      } else {
        showCvUploadZone();
      }
    } else {
      currentCvData = null;
      showCvUploadZone();
    }
  } catch (err) {
    console.error('Load CV error:', err);
    // โหลดไม่ได้และยังไม่เคยแสดง CV → ให้กลับไปที่ช่องอัปโหลด
    if (!currentCvUrl) showCvUploadZone();
  } finally {
    const loadingEl = document.getElementById('cv-loading');
    if (loadingEl) loadingEl.style.display = 'none';
    checkPlacementUnlock();
  }
}

// คอมเมนต์ CV จากอาจารย์ (อาจารย์ไม่อนุมัติ CV แล้ว — นิสิตอ่านอย่างเดียว)
var currentCvComments: any[] = []; // var: loadCv อาจถูกเรียกก่อนบรรทัดนี้

function escapeCvText(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// เปิดแท็บ CV แล้ว = อ่านคอมเมนต์แล้ว -> ลบป้าย "มีคอมเมนต์ใหม่"
async function markCvCommentsSeenIfVisible() {
  if (!currentCvData || !(currentCvData.unseenComments > 0)) return;
  const panel = document.querySelector('.status-all-panel[data-panel="cv"]');
  if (!panel || !panel.classList.contains('is-active')) return;
  try {
    await fetch('/api/student/cv/comments/seen', { method: 'POST' });
    currentCvData.unseenComments = 0;
    checkPlacementUnlock();
  } catch {
    // ไม่เป็นไร — ครั้งหน้าที่เปิดแท็บจะลองใหม่
  }
}

window.addEventListener('status-all:tab-shown', (e) => {
  if ((e as CustomEvent).detail?.tab === 'cv') {
    // แสดงป้าย "ใหม่" ในรอบนี้ไว้ก่อน แล้วค่อยบันทึกว่าอ่านแล้ว
    setTimeout(markCvCommentsSeenIfVisible, 1500);
  }
});

// แสดงช่องอัปโหลด (ยังไม่มี CV)
function showCvUploadZone() {
  const zone = document.getElementById('cv-upload-zone');
  const content = document.getElementById('cv-upload-content');
  const preview = document.getElementById('cv-preview-container');
  if (zone) zone.style.display = 'flex';
  if (content) content.style.display = 'flex';
  if (preview) preview.style.display = 'none';
}

const cvInput = document.getElementById('cv-upload-input');
const cvUploadContent = document.getElementById('cv-upload-content');
const cvPreviewContainer = document.getElementById('cv-preview-container');
const cvPreviewImg = document.getElementById('cv-preview-img');
const cvPreviewPdf = document.getElementById('cv-preview-pdf');
const cvPdfName = document.getElementById('cv-pdf-name');
const cvStatusBadge = document.getElementById('cv-status-badge');
let currentCvUrl = null;

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatThaiDateTime(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '-';
  const date = d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${date} ${time} น.`;
}

// ลิงก์ดาวน์โหลด: Cloudinary ใส่ fl_attachment ให้เบราว์เซอร์ดาวน์โหลดแทนการเปิดดู
function getCvDownloadUrl(fileUrl) {
  if (fileUrl.includes('cloudinary.com') && fileUrl.includes('/upload/')) {
    return fileUrl.replace('/upload/', '/upload/fl_attachment/');
  }
  return fileUrl;
}

// ขนาดไฟล์ไม่ได้เก็บใน DB → ถาม Content-Length จาก URL ไฟล์ (ถ้าไม่ได้ก็แสดง "-")
async function loadCvFileSize(fileUrl) {
  const sizeEl = document.getElementById('cv-file-size');
  if (!sizeEl) return;
  sizeEl.textContent = '-';
  try {
    const res = await fetch(fileUrl, { method: 'HEAD' });
    if (!res.ok || fileUrl !== currentCvUrl) return;
    const len = Number(res.headers.get('content-length'));
    if (len > 0) sizeEl.textContent = formatFileSize(len);
  } catch {
    // ignore (CORS / network)
  }
}

// ชื่อไฟล์ภาษาไทยที่ถูกบันทึกแบบ latin1 (เช่น "à¹\u0081à¸...") → แปลงกลับเป็น UTF-8
function fixMojibakeName(name) {
  if (!name || !/[À-ÿ]/.test(name)) return name;
  try {
    const bytes = Uint8Array.from(name, (c) => c.charCodeAt(0) & 0xff);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return name;
  }
}

function renderCvDetails(cv, fileUrl, rawFileName, status, note) {
  const fileName = fixMojibakeName(rawFileName);
  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  const ext = ((fileName || fileUrl).split('?')[0].split('.').pop() || '').toUpperCase();
  setText('cv-file-ext', ext && ext.length <= 5 ? ext : 'FILE');
  setText('cv-pdf-name', fileName || 'CV');

  const uploadedAt = cv && cv.uploadedAt ? new Date(cv.uploadedAt) : null;
  if (cv && cv.id) {
    const year = uploadedAt && !isNaN(uploadedAt.getTime()) ? uploadedAt.getFullYear() + 543 : '';
    setText('cv-doc-code', `CV-${year ? year + '-' : ''}${String(cv.id).padStart(4, '0')}`);
  } else {
    setText('cv-doc-code', '-');
  }
  setText('cv-uploaded-at', formatThaiDateTime(cv && cv.uploadedAt));

  // คอมเมนต์จากอาจารย์ (ไม่มีผ่าน/ไม่ผ่าน) — ใหม่สุดอยู่บน · คอมเมนต์ที่เขียนถึงไฟล์เก่าติดป้ายไว้
  const comments = currentCvComments || [];
  const unseen = (cv && cv.unseenComments) || 0;
  if (!comments.length) {
    setText('cv-reviewer', 'ยังไม่มีคอมเมนต์');
  } else {
    const latest = comments[0];
    setText('cv-reviewer', `${comments.length} คอมเมนต์ · ล่าสุด ${latest.authorName} (${latest.authorRoleLabel})`);
  }

  const noteBox = document.getElementById('cv-note-box');
  if (noteBox) {
    noteBox.classList.remove('cv-doc-note--fail');
    if (comments.length) {
      noteBox.style.display = 'flex';
      setText('cv-note-label', 'คอมเมนต์จากอาจารย์ (อ่านอย่างเดียว):');
      const box = document.getElementById('cv-note-text');
      if (box) {
        box.innerHTML = comments.map((c, i) => `
          <div style="padding:${i ? '8px' : '0'} 0 0; margin-top:${i ? '8px' : '0'}; border-top:${i ? '1px solid #E2E8F0' : 'none'};">
            <div style="font-size:14px; color:#64748B; display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
              <strong style="color:#334155;">${escapeCvText(c.authorName)}</strong> (${escapeCvText(c.authorRoleLabel)}) · ${escapeCvText(formatThaiDateTime(c.createdAt))}
              ${i < unseen ? '<span style="background:#4338CA; color:#fff; border-radius:999px; padding:0 7px; font-size:13px; font-weight:600;">ใหม่</span>' : ''}
              ${c.forOlderFile ? `<span style="background:#F1F5F9; color:#475569; border:1px solid #CBD5E1; border-radius:999px; padding:0 7px; font-size:13px;" title="${escapeCvText(c.cvFileName || '')}">เขียนถึงไฟล์ก่อนหน้า</span>` : ''}
            </div>
            <div style="white-space:pre-wrap; color:#1E293B;">${escapeCvText(c.message)}</div>
          </div>`).join('');
      }
    } else {
      noteBox.style.display = 'none';
    }
  }

  const downloadBtn = document.getElementById('cv-download-btn') as HTMLAnchorElement | null;
  if (downloadBtn) {
    downloadBtn.href = getCvDownloadUrl(fileUrl);
    downloadBtn.setAttribute('download', fileName || 'CV');
  }

  loadCvFileSize(fileUrl);
}

function renderCvPreview(fileUrl, fileName, status, note) {
  currentCvUrl = fileUrl;
  cvUploadContent.style.display = 'none';
  const cvUploadZone = document.getElementById('cv-upload-zone');
  if (cvUploadZone) cvUploadZone.style.display = 'none';
  cvPreviewContainer.style.display = 'block';

  // สถานะ CV (ไม่มีการอนุมัติ): อัปโหลดแล้ว รอคอมเมนต์ / อาจารย์คอมเมนต์แล้ว
  if (status === 'COMMENTED') {
    cvStatusBadge.innerHTML = '<span class="cv-doc-badge-dot"></span><span class="material-icons">forum</span> อาจารย์คอมเมนต์แล้ว';
    cvStatusBadge.className = 'cv-doc-badge cv-doc-badge--pass';
  } else {
    cvStatusBadge.innerHTML = '<span class="cv-doc-badge-dot"></span><span class="material-icons">check_circle</span> อัปโหลดแล้ว • รอคอมเมนต์';
    cvStatusBadge.className = 'cv-doc-badge cv-doc-badge--wait';
  }

  renderCvDetails(currentCvData, fileUrl, fileName, status, note);

  const isPdf = fileUrl.toLowerCase().endsWith('.pdf') || (fileName && fileName.toLowerCase().endsWith('.pdf'));

  if (isPdf) {
    const showPdfIcon = () => {
      cvPreviewImg.style.display = 'none';
      cvPreviewPdf.style.display = 'flex';
    };
    if (fileUrl.includes('cloudinary.com')) {
      // Cloudinary แปลงหน้าแรกของ PDF เป็นรูป .jpg ให้ → แสดงเป็นรูป ถ้าโหลดไม่ได้ค่อยกลับไปใช้ไอคอน PDF
      cvPreviewImg.onerror = showPdfIcon;
      cvPreviewImg.src = fileUrl.replace(/\.pdf$/i, '.jpg');
      cvPreviewImg.style.display = 'block';
      cvPreviewPdf.style.display = 'none';
    } else {
      showPdfIcon();
    }
  } else {
    cvPreviewImg.onerror = null;
    cvPreviewImg.src = fileUrl;
    cvPreviewImg.style.display = 'block';
    cvPreviewPdf.style.display = 'none';
  }
}

if (cvInput) {
  cvInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (file) {
      const formData = new FormData();
      formData.append('cv', file);

      try {
        const res = await fetch('/api/student/cv', {
          method: 'POST',
          body: formData
        });
        const data = await res.json();
        if (data.success && data.cv) {
          alert('✅ อัปโหลดไฟล์ CV สำเร็จ');
          // โหลดใหม่ให้ได้สถานะ + คอมเมนต์ (คอมเมนต์เดิมยังอยู่ ติดป้ายว่าเขียนถึงไฟล์ก่อนหน้า)
          await loadCv();
        } else {
          alert('เกิดข้อผิดพลาด: ' + (data.message || 'อัปโหลดไม่สำเร็จ'));
        }
      } catch (err) {
        console.error(err);
        alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
      }
    }
  });
}

window.openCvModal = function() {
  if (!currentCvUrl) return;
  const modal = document.getElementById('cv-modal');
  const modalImg = document.getElementById('cv-modal-img');
  const modalPdf = document.getElementById('cv-modal-pdf');

  modal.style.display = 'flex';
  const openLink = document.getElementById('cv-modal-open') as HTMLAnchorElement | null;
  if (openLink) openLink.href = currentCvUrl;
  const isPdf = currentCvUrl.toLowerCase().endsWith('.pdf') || currentCvUrl.includes('.pdf');

  if (isPdf) {
    // ถ้าเป็น Cloudinary URL แปลงเป็น .jpg เพื่อแสดงผลได้ทันทีไม่ติด 401
    if (currentCvUrl.includes('cloudinary.com')) {
      modalImg.src = currentCvUrl.replace(/\.pdf$/i, '.jpg');
      modalImg.style.display = 'block';
      modalPdf.style.display = 'none';
    } else {
      modalPdf.src = currentCvUrl;
      modalPdf.style.display = 'block';
      modalImg.style.display = 'none';
    }
  } else {
    modalImg.src = currentCvUrl;
    modalImg.style.display = 'block';
    modalPdf.style.display = 'none';
  }
};

window.closeCvModal = function() {
  document.getElementById('cv-modal').style.display = 'none';
};

// กด Esc เพื่อปิด Lightbox
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const modal = document.getElementById('cv-modal');
  if (modal && modal.style.display !== 'none') window.closeCvModal();
});

// 4. โหลด Checklist บริษัท
// ข้อมูลเสริมสำหรับการ์ด Checklist (มาจาก API เดิม: /api/student/companies และ /api/student/profile)
let currentArchivedCompanies = [];
let currentChecklistPlacement = null;
let currentChecklistWindowPeriod = null; // { internStartDate, internEndDate } ของรอบออกฝึกที่ผูกไว้
let currentStudentAdvisor = null;
// ยื่น Checklist ได้หลายบริษัท แต่ยื่นจริงได้ 1 บริษัท (src/utils/multiCompany.ts)
let currentCompanyMeta: any = { needsChoice: false, chosenId: null, pausedIds: [], canChoose: true, chooseBlock: '', canAdd: true, blockReason: '' };
let cklSelectedCompanyId = null; // บริษัทที่เลือกดูใน dropdown (null = ค่าเริ่มต้น)

async function loadCompanies() {
  try {
    const res = await fetch('/api/student/companies');
    const data = await res.json();

    if (data.success && data.companies) {
      currentCompaniesData = data.companies;
      currentArchivedCompanies = Array.isArray(data.archivedCompanies) ? data.archivedCompanies : [];
      currentChecklistPlacement = data.placement || null;
      currentChecklistWindowPeriod = data.windowPeriod || null;
      currentCompanyMeta = {
        needsChoice: Boolean(data.needsCompanyChoice),
        chosenId: data.chosenCompanyId || null,
        // บริษัทฝึกงานที่พักไว้ (เลือกยื่นจริงบริษัทอื่นอยู่ · SCRUM-161)
        pausedIds: Array.isArray(data.pausedCompanyIds) ? data.pausedCompanyIds : [],
        canChoose: data.canChooseCompany !== false,
        chooseBlock: data.chooseCompanyBlockReason || '',
        // บริษัทฝึกงานที่อยู่ในประกาศสหกิจ เลือกยื่นจริงไม่ได้ (BR-74.1) — companyId → เหตุผล
        coopLocks: data.coopLockByCompanyId || {},
        canAdd: data.canAddCompany !== false,
        blockReason: data.addCompanyBlockReason || '',
      };
    }
    renderChecklistCards();
    syncChecklistAddButton();
  } catch (err) {
    console.error('Load companies error:', err);
    renderChecklistCards();
  } finally {
    checkPlacementUnlock();
  }
}

// ---------- helpers การ์ด Checklist ----------
const CKL_STATUS = {
  PENDING: { tone: 'amber', text: 'รอผลการพิจารณา', spinner: true },
  APPROVED: { tone: 'green', text: 'อนุมัติ', icon: 'check_circle' },
  REJECTED: { tone: 'red', text: 'ไม่อนุมัติ', icon: 'cancel' },
  COMPANY_REJECTED: { tone: 'slate', text: 'บริษัทปฏิเสธ', icon: 'block' },
  NO_RESPONSE: { tone: 'slate', text: 'บริษัทไม่ตอบ', icon: 'hourglass_disabled' },
  CANCELLED: { tone: 'gray', text: 'ยกเลิกโดยนิสิต', icon: 'do_not_disturb_on' },
};

function cklStatusPill(key) {
  const s = CKL_STATUS[key] || CKL_STATUS.PENDING;
  const icon = s.spinner
    ? '<span class="ckl-pill-spinner" aria-hidden="true"></span>'
    : `<span class="material-icons" aria-hidden="true">${s.icon}</span>`;
  return `<span class="ckl-pill ckl-pill--${s.tone}">${icon}${s.text}</span>`;
}

function cklText(v) {
  const s = String(v ?? '').trim();
  return s && s !== '-' ? escapeStudentHtml(s) : '-';
}

// "15 พ.ย. 2569"
function cklDate(value) {
  return formatThaiDateRange(value) || '-';
}

// "16 พ.ย. 2569 14:30 น."
function cklDateTime(value) {
  const dt = value ? new Date(value) : null;
  if (!dt || isNaN(dt.getTime())) return '-';
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${cklDate(value)} ${hh}:${mm} น.`;
}

// เลขที่คำขอ (API ไม่มี field นี้ → สร้างจาก id + ปีที่ยื่น)
function cklRequestNo(id, createdAt) {
  if (!id) return '-';
  const d = parseIsoDate(createdAt);
  return `#CKL-${d ? d.y + 543 : '----'}-${String(id).padStart(4, '0')}`;
}

// ตัวย่อบริษัทสำหรับโลโก้ (ใช้ตัวย่อภาษาอังกฤษถ้ามี ไม่งั้นใช้ 2 ตัวอักษรแรก)
function cklInitials(name) {
  const latin = String(name || '').match(/\b[A-Z][A-Z0-9]{1,5}\b/g);
  if (latin && latin.length) return latin[latin.length - 1].slice(0, 6);
  const clean = String(name || '')
    .replace(/บริษัท|จำกัด|\(มหาชน\)|มหาชน|ห้างหุ้นส่วน|สำนักงาน|Co\.,?|Ltd\.?|Company|Limited/gi, ' ')
    .trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (!words.length) return '-';
  if (/^[A-Za-z]/.test(words[0])) return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return Array.from(words[0]).slice(0, 2).join('');
}

function cklLogo(name, muted = false) {
  const text = cklInitials(name);
  const size = text.length > 4 ? ' ckl-logo--long' : '';
  return `<div class="ckl-logo${muted ? ' ckl-logo--muted' : ''}${size}" aria-hidden="true">${escapeStudentHtml(text)}</div>`;
}

function cklField(label, valueHtml) {
  return `<div class="ckl-field"><span class="ckl-field-label">${label}</span><span class="ckl-field-value">${valueHtml}</span></div>`;
}

function cklWebsite(url) {
  const s = String(url || '').trim();
  if (!s) return '-';
  const href = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  return `<a class="ckl-link" href="${escapeStudentHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeStudentHtml(s)}<span class="material-icons">open_in_new</span></a>`;
}

// ช่วงฝึกงาน + จำนวนเดือน (วันเริ่ม/สิ้นสุดตามรอบออกฝึกที่เจ้าหน้าที่กำหนด)
function cklPeriod(start, end) {
  const range = formatThaiDateRange(start, end);
  if (!range || !end) return '-';
  const a = new Date(start);
  const b = new Date(end);
  const months = Math.round((b.getTime() - a.getTime()) / 86400000 / 30.44);
  return months > 0 ? `${range} (${months} เดือน)` : range;
}

// timeline (ใหม่สุดอยู่บน) — tone: green/red/amber/gray/blue
function cklTimeline(events) {
  if (!events.length) return '<p class="ckl-empty-inline">ยังไม่มีประวัติสถานะ</p>';
  return `<ol class="ckl-timeline">${events.map((e) => `
      <li class="ckl-tl-item">
        <span class="ckl-tl-dot ckl-tl-dot--${e.tone}" aria-hidden="true"></span>
        <div class="ckl-tl-body">
          <div class="ckl-tl-head">
            <span class="ckl-tl-action">${escapeStudentHtml(e.action)}</span>
            ${e.by ? `<span class="ckl-tl-by">โดย ${escapeStudentHtml(e.by)}</span>` : ''}
            <span class="ckl-tl-time">${cklDateTime(e.time)}</span>
          </div>
          ${e.change ? `<p class="ckl-tl-change"><span>${escapeStudentHtml(e.change.from)}</span><span class="material-icons">arrow_forward</span><span>${escapeStudentHtml(e.change.to)}</span></p>` : ''}
          ${e.note ? `<p class="ckl-tl-note">${escapeStudentHtml(e.note)}</p>` : ''}
        </div>
      </li>`).join('')}
    </ol>`;
}

function cklSortEvents(events) {
  return events
    .filter((e) => e && e.time)
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
}

// API ไม่มี log ประวัติ → สร้าง timeline จาก createdAt / updatedAt / reviewedAt / checklistNote
function cklCurrentEvents(c, allAdvisors) {
  const advisorName = c.reviewedByName || allAdvisors; // ที่ปรึกษามีหลายคนได้ → บอกคนที่ตรวจจริง (SCRUM-149)
  const events = [{ tone: 'amber', action: 'ยื่นคำขอ Checklist', by: 'นิสิต', time: c.createdAt }];
  const created = new Date(c.createdAt).getTime();
  const updated = new Date(c.updatedAt).getTime();
  const reviewed = c.reviewedAt ? new Date(c.reviewedAt).getTime() : 0;
  // แก้ไขหลังยื่น (ยังไม่ตรวจ) — API ไม่เก็บค่าเก่า จึงแสดงเฉพาะเวลา
  if (c.checklistStatus === 'PENDING' && updated - created > 60000 && (!reviewed || updated - reviewed > 60000)) {
    events.push({ tone: 'gray', action: 'แก้ไขข้อมูลคำขอ', by: 'นิสิต', time: c.updatedAt });
  }
  if (c.reviewedAt && c.checklistStatus === 'APPROVED') {
    events.push({ tone: 'green', action: 'อาจารย์ที่ปรึกษาอนุมัติ Checklist', by: advisorName, time: c.reviewedAt, note: c.checklistNote });
  } else if (c.reviewedAt && c.checklistStatus === 'REJECTED') {
    events.push({ tone: 'red', action: 'อาจารย์ที่ปรึกษาไม่อนุมัติ Checklist', by: advisorName, time: c.reviewedAt, note: c.checklistNote });
  }
  // ความเห็นที่ยังไม่ได้ผูกกับผลการตรวจ (ยังรอผล)
  if (c.checklistNote && c.checklistStatus === 'PENDING') {
    events.push({ tone: 'blue', action: 'อาจารย์ที่ปรึกษาให้ความเห็น', by: advisorName, time: c.reviewedAt || c.updatedAt, note: c.checklistNote });
  }
  return cklSortEvents(events);
}

// อักษรย่อใน avatar อาจารย์ (ตัดคำนำหน้าทางวิชาการ)
function cklAvatarText(name) {
  const clean = String(name || '').replace(/^((ผศ|รศ|ศ|อ|ดร|ผศ\.ดร|รศ\.ดร)\.?\s*)+/g, '').trim();
  return clean ? Array.from(clean).slice(0, 2).join('') : 'อ.';
}

let cklHistoryExpanded = false;
const cklHistoryOpenRows = new Set();
let cklTimelineExpanded = false;

// ---------- การ์ด 1: คำขอปัจจุบัน ----------
function renderChecklistCurrentCard() {
  const box = document.getElementById('ckl-current-card');
  if (!box) return;
  const list = currentCompaniesData || [];
  const c = cklShownCompany();

  if (!c) {
    box.innerHTML = `
      <div class="ckl-empty">
        <span class="ckl-empty-icon"><span class="material-icons">fact_check</span></span>
        <p class="ckl-empty-title">ยังไม่ได้ยื่น Checklist</p>
        <p class="ckl-empty-desc">กดปุ่ม "เพิ่มข้อมูล" ด้านบนเพื่อกรอก Checklist สถานประกอบการ</p>
      </div>`;
    return;
  }

  // ข้อมูลบริษัท/ผู้ติดต่อแยกต่อบริษัท (c.info จาก server) · ข้อมูลเก่า: placement เมื่อชื่อบริษัทตรงกัน
  const p = currentChecklistPlacement;
  const info = c.info || (p && (!p.companyNameTh || p.companyNameTh === c.name) ? p : {});
  const isChosen = currentCompanyMeta.chosenId === c.id;
  const isCoop = c.programType === 'COOP';
  const isPaused = (currentCompanyMeta.pausedIds || []).includes(c.id);
  // เลือก/เปลี่ยนบริษัทฝึกงานที่ยื่นจริง: อนุมัติแล้ว + ยังไม่ออกหนังสือ + ไม่มีใบสมัครสหกิจค้าง (server ส่ง canChoose มา)
  const chooseReady = !isCoop && !isChosen && c.checklistStatus === 'APPROVED' && currentCompanyMeta.canChoose
    && (currentCompanyMeta.needsChoice || isPaused);
  const coopLock = chooseReady ? (currentCompanyMeta.coopLocks || {})[c.id] || '' : '';
  const canChoose = chooseReady && !coopLock;
  const activeCount = list.filter((x) => x.checklistStatus !== 'REJECTED' && x.programType !== 'COOP').length;
  const tagText = isCoop
    ? 'Checklist สหกิจศึกษา'
    : isChosen
    ? 'บริษัทที่เลือกยื่นจริง'
    : isPaused
    ? 'พักไว้ (เลือกยื่นจริงบริษัทอื่นอยู่)'
    : currentCompanyMeta.needsChoice
    ? `ยื่น Checklist ฝึกงาน ${activeCount} บริษัท · รอเลือกบริษัทที่ยื่นจริง`
    : 'บริษัทปัจจุบันที่กำลังยื่น';
  const advisorName = currentStudentAdvisor?.name || '';
  const statusKey = CKL_STATUS[c.checklistStatus] ? c.checklistStatus : 'PENDING';
  const isPending = statusKey === 'PENDING';
  const events = cklCurrentEvents(c, advisorName || 'อาจารย์ที่ปรึกษา');

  const meta = [
    `<span>ตำแหน่ง: <strong>${cklText(info.position)}</strong></span>`,
    `<span>จังหวัด: ${cklText(info.province)}</span>`,
    `<span>วันที่ยื่น: ${cklDate(c.createdAt)}</span>`,
  ].join('<span class="ckl-dot-sep" aria-hidden="true">·</span>');

  const hr = [info.contactPersonName, info.contactPersonPosition ? `(${info.contactPersonPosition})` : ''].filter(Boolean).join(' ');
  const phones = [info.companyPhone1, info.companyPhone2].filter(Boolean).join(', ');

  const comment = c.checklistNote
    ? `
        <div class="ckl-advisor">
          <span class="ckl-avatar" aria-hidden="true">${escapeStudentHtml(cklAvatarText(advisorName))}</span>
          <div class="ckl-advisor-main">
            <p class="ckl-advisor-name">${cklText(advisorName)} <span class="ckl-advisor-role">(อาจารย์ที่ปรึกษา)</span></p>
            <div class="ckl-quote">"${escapeStudentHtml(c.checklistNote)}"</div>
          </div>
        </div>`
    : '<p class="ckl-empty-inline">ยังไม่มีความเห็นจากอาจารย์ที่ปรึกษา</p>';

  box.innerHTML = `
    ${cklCompanyPickerHtml(list, c)}
    ${currentCompanyMeta.needsChoice ? `
    <div class="ckl-choice-note">
      <span class="material-icons" aria-hidden="true">how_to_reg</span>
      <span>คุณยื่น Checklist ฝึกงานไว้ ${activeCount} บริษัท — เมื่ออาจารย์ที่ปรึกษาอนุมัติแล้ว ให้กด <strong>"เลือกบริษัทนี้ยื่นจริง"</strong> 1 แห่งเพื่อไปขั้นขอหนังสือขอความอนุเคราะห์ (บริษัทอื่นจะพักไว้ — ถ้าบริษัทที่ยื่นปฏิเสธ กลับมาเลือกได้)</span>
    </div>` : ''}
    <div class="ckl-head">
      ${cklLogo(c.name)}
      <div class="ckl-head-main">
        <div class="ckl-head-tags">
          <span class="ckl-tag">${tagText}</span>
        </div>
        <h3 class="ckl-company">${cklText(c.name)}</h3>
        <p class="ckl-meta">${meta}</p>
      </div>
      <div class="ckl-head-status">
        <span class="ckl-head-status-label">สถานะคำขอ</span>
        ${cklStatusPill(statusKey)}
      </div>
    </div>

    <div class="ckl-section">
      <p class="ckl-section-title">ข้อมูลสถานประกอบการและผู้ประสานงาน</p>
      <div class="ckl-info-grid">
        <div class="ckl-info-box">
          ${cklField('ที่อยู่บริษัท:', cklText(info.companyAddress))}
          ${cklField('เว็บไซต์บริษัท:', cklWebsite(info.website))}
          ${cklField('ช่วงเวลาฝึกงาน:', cklPeriod(info.startDate || currentChecklistWindowPeriod?.internStartDate, info.endDate || currentChecklistWindowPeriod?.internEndDate))}
        </div>
        <div class="ckl-info-box">
          ${cklField('ผู้ประสานงาน/HR:', cklText(hr))}
          ${cklField('เบอร์โทรศัพท์:', cklText(phones))}
          ${cklField('อีเมลติดต่อ:', info.companyEmail ? `<a class="ckl-link" href="mailto:${escapeStudentHtml(info.companyEmail)}">${escapeStudentHtml(info.companyEmail)}</a>` : '-')}
        </div>
      </div>
    </div>

    <div class="ckl-panel">
      <div class="ckl-panel-head">
        <p class="ckl-panel-title"><span class="ckl-bullet" aria-hidden="true"></span>ความเห็นอาจารย์ที่ปรึกษา</p>
        ${c.reviewedAt ? `<span class="ckl-panel-sub">ตรวจล่าสุด: ${cklDateTime(c.reviewedAt)}</span>` : ''}
      </div>
      ${comment}
    </div>

    <div class="ckl-panel ckl-collapse${cklTimelineExpanded ? ' is-open' : ''}">
      <button type="button" class="ckl-collapse-btn" aria-expanded="${cklTimelineExpanded}" onclick="toggleChecklistTimeline()">
        <span class="ckl-panel-title"><span class="material-icons ckl-panel-icon">schedule</span>ประวัติสถานะคำขอนี้</span>
        <span class="ckl-collapse-meta">แสดงประวัติ (${events.length})<span class="material-icons ckl-chevron">expand_more</span></span>
      </button>
      <div class="ckl-collapse-body"${cklTimelineExpanded ? '' : ' hidden'}>${cklTimeline(events)}</div>
    </div>

    ${coopLock ? `<div role="alert" style="display:flex; align-items:flex-start; gap:8px; margin:12px 0; padding:10px 14px; background:#FEF2F2; border:1px solid #FECACA; border-left:4px solid #DC2626; border-radius:10px; font-size:14px; line-height:1.6; color:#991B1B;"><span class="material-icons" style="font-size:20px; color:#B91C1C;">lock</span><span><b>สหกิจ — ยื่นจริงเป็นฝึกงานไม่ได้</b><br>${escapeStudentHtml(coopLock)}</span></div>` : ''}
    <div class="ckl-foot">
      <p class="ckl-foot-info"><span class="material-icons">info</span>หากต้องการแก้ไขข้อมูล กรุณาดำเนินการก่อนอาจารย์ที่ปรึกษาลงความอนุมัติ</p>
      <div class="ckl-foot-actions">
        <a class="ckl-btn ckl-btn-text" href="/checklist?companyId=${c.id}">ดูรายละเอียดคำขอ</a>
        ${isPending ? `<a class="ckl-btn ckl-btn-outline" href="/checklist?companyId=${c.id}"><span class="material-icons">edit</span>แก้ไขข้อมูล</a>` : ''}
        ${canChoose ? `<button type="button" class="ckl-btn ckl-btn-choose" onclick="chooseChecklistCompany(${c.id})"><span class="material-icons">task_alt</span>${isPaused ? 'เปลี่ยนมายื่นบริษัทนี้แทน' : 'เลือกบริษัทนี้ยื่นจริง'}</button>` : ''}
        ${isCoop && c.checklistStatus === 'APPROVED' ? `<a class="ckl-btn ckl-btn-choose" href="/status-all?tab=coop"><span class="material-icons">school</span>ไปสมัครที่แท็บสหกิจศึกษา</a>` : ''}
      </div>
    </div>`;
}

window.toggleChecklistTimeline = function () {
  cklTimelineExpanded = !cklTimelineExpanded;
  renderChecklistCurrentCard();
};

// ---------- การ์ด 2: ประวัติการยื่นบริษัท ----------
function getChecklistHistoryItems() {
  const advisorName = currentStudentAdvisor?.name || 'อาจารย์ที่ปรึกษา';
  const items = (currentArchivedCompanies || []).map((a) => {
    // id รูปแบบ ARCH-xxxxxx-<companyId>
    const companyId = String(a.id || '').split('-').pop();
    const statusKey = ['COMPANY_REJECTED', 'NO_RESPONSE', 'CANCELLED'].includes(a.reason) ? a.reason : 'REJECTED';
    const reviewer = statusKey === 'REJECTED' ? a.reviewedBy || advisorName : statusKey === 'COMPANY_REJECTED' ? 'สถานประกอบการ' : 'นิสิต';
    const submittedAt = a.createdAt || a.submittedAt || '';
    return {
      key: `a-${a.id}`,
      name: a.companyName,
      position: a.position,
      requestNo: /^\d+$/.test(companyId) ? cklRequestNo(companyId, submittedAt || a.archivedAt) : '-',
      submittedAt,
      statusKey,
      reason: a.note,
      reviewer,
      closedAt: a.archivedAt,
      events: cklSortEvents([
        { tone: 'amber', action: 'ยื่นคำขอ Checklist', by: 'นิสิต', time: submittedAt },
        { tone: statusKey === 'REJECTED' ? 'red' : 'gray', action: `${CKL_STATUS[statusKey].text} · ปิดคำขอ`, by: reviewer, time: a.archivedAt, note: a.note },
      ]),
    };
  });
  // บริษัทที่ไม่อนุมัติแต่ยังอยู่ในรายการ → ดูได้จาก dropdown เลือกบริษัทอยู่แล้ว (แสดงในประวัติเฉพาะตอนมีบริษัทเดียว)
  const list = currentCompaniesData || [];
  (list.length > 1 ? [] : list.slice(0, -1)).filter((c) => c.checklistStatus === 'REJECTED').forEach((c) => {
    items.push({
      key: `c-${c.id}`,
      name: c.name,
      position: '',
      requestNo: cklRequestNo(c.id, c.createdAt),
      submittedAt: c.createdAt,
      statusKey: 'REJECTED',
      reason: c.checklistNote,
      reviewer: c.reviewedByName || advisorName,
      closedAt: c.reviewedAt,
      events: cklCurrentEvents(c, advisorName),
    });
  });
  return items.sort((x, y) => new Date(y.closedAt || 0).getTime() - new Date(x.closedAt || 0).getTime());
}

function renderChecklistHistoryCard() {
  const box = document.getElementById('ckl-history-card');
  if (!box) return;
  const items = getChecklistHistoryItems();

  const rows = items.length
    ? items.map((it) => {
        const open = cklHistoryOpenRows.has(it.key);
        return `
        <div class="ckl-hrow${open ? ' is-open' : ''}">
          <button type="button" class="ckl-hrow-btn" aria-expanded="${open}" data-key="${escapeStudentHtml(it.key)}" onclick="toggleChecklistHistoryRow(this.dataset.key)">
            ${cklLogo(it.name, true)}
            <span class="ckl-hrow-company">
              <span class="ckl-hrow-name">${cklText(it.name)}</span>
              <span class="ckl-hrow-pos">ตำแหน่ง: ${cklText(it.position)}</span>
            </span>
            <span class="ckl-hrow-cell"><span class="ckl-hrow-label">เลขที่คำขอ</span>${it.requestNo}</span>
            <span class="ckl-hrow-cell"><span class="ckl-hrow-label">วันที่ยื่น</span>${cklDate(it.submittedAt)}</span>
            <span class="ckl-hrow-status">${cklStatusPill(it.statusKey)}</span>
            <span class="material-icons ckl-chevron" aria-hidden="true">expand_more</span>
          </button>
          <div class="ckl-hrow-detail"${open ? '' : ' hidden'}>
            <div class="ckl-hrow-grid">
              ${cklField('เหตุผล:', cklText(it.reason))}
              ${cklField('ผู้พิจารณา:', cklText(it.reviewer))}
              ${cklField('วันที่ปิดคำขอ:', cklDate(it.closedAt))}
            </div>
            ${cklTimeline(it.events)}
          </div>
        </div>`;
      }).join('')
    : '<p class="ckl-empty-inline ckl-empty-inline--center">ยังไม่มีประวัติการยื่นก่อนหน้า</p>';

  box.innerHTML = `
    <button type="button" class="ckl-acc-btn" aria-expanded="${cklHistoryExpanded}" onclick="toggleChecklistHistory()">
      <span class="ckl-acc-icon" aria-hidden="true"><span class="material-icons">schedule</span></span>
      <span class="ckl-acc-text">
        <span class="ckl-acc-title">ประวัติการยื่นบริษัท</span>
        <span class="ckl-acc-sub">รายการสถานประกอบการที่เคยยื่นและสรุปผลแล้วในภาคการศึกษานี้</span>
      </span>
      <span class="ckl-count">${items.length} รายการ</span>
      <span class="material-icons ckl-chevron" aria-hidden="true">expand_more</span>
    </button>
    <div class="ckl-acc-body"${cklHistoryExpanded ? '' : ' hidden'}>${rows}</div>`;
}

window.toggleChecklistHistory = function () {
  cklHistoryExpanded = !cklHistoryExpanded;
  renderChecklistHistoryCard();
};

window.toggleChecklistHistoryRow = function (key) {
  if (cklHistoryOpenRows.has(key)) cklHistoryOpenRows.delete(key);
  else cklHistoryOpenRows.add(key);
  renderChecklistHistoryCard();
};

function renderChecklistCards() {
  renderChecklistCurrentCard();
  renderChecklistHistoryCard();
}

// บริษัทที่แสดงในการ์ด: ที่เลือกใน dropdown → บริษัทที่เลือกยื่นจริง → ล่าสุดที่ยังไม่ถูกปฏิเสธ → ล่าสุด
function cklShownCompany() {
  const list = currentCompaniesData || [];
  if (!list.length) return null;
  const active = list.filter((c) => c.checklistStatus !== 'REJECTED');
  return list.find((c) => c.id === cklSelectedCompanyId)
    || list.find((c) => c.id === currentCompanyMeta.chosenId)
    || active[active.length - 1]
    || list[list.length - 1];
}

// dropdown เลือกบริษัทที่ยื่น Checklist (แสดงเมื่อมีมากกว่า 1 บริษัท)
function cklCompanyPickerHtml(list, shown) {
  if (list.length < 2) return '';
  const opts = list.map((c) => {
    const st = CKL_STATUS[c.checklistStatus] || CKL_STATUS.PENDING;
    const mark = (c.programType === 'COOP' ? ' · สหกิจ' : '')
      + (currentCompanyMeta.chosenId === c.id ? ' ★ ยื่นจริง' : '')
      + ((currentCompanyMeta.pausedIds || []).includes(c.id) ? ' · พักไว้' : '');
    return `<option value="${c.id}"${c.id === shown.id ? ' selected' : ''}>${escapeStudentHtml(c.name)} — ${st.text}${mark}</option>`;
  }).join('');
  return `
    <div class="ckl-picker">
      <label class="ckl-picker-label" for="ckl-company-select"><span class="material-icons" aria-hidden="true">apartment</span>บริษัทที่ยื่น Checklist (${list.length} แห่ง)</label>
      <select id="ckl-company-select" class="ckl-picker-select" onchange="selectChecklistCompany(this.value)">${opts}</select>
    </div>`;
}

window.selectChecklistCompany = function (id) {
  cklSelectedCompanyId = Number(id) || null;
  cklTimelineExpanded = false;
  renderChecklistCurrentCard();
};

window.chooseChecklistCompany = async function (id) {
  const comp = (currentCompaniesData || []).find((c) => c.id === id);
  if (!comp) return;
  const others = (currentCompaniesData || []).filter((c) => c.id !== id && c.checklistStatus !== 'REJECTED' && c.programType !== 'COOP');
  const msg = `ยืนยันเลือก "${comp.name}" เป็นบริษัทที่ยื่นจริง?\n\n`
    + (others.length ? `Checklist บริษัทอื่น ${others.length} แห่งจะพักไว้ (ไม่ถูกลบ) — ถ้าบริษัทนี้ปฏิเสธ กลับมาเลือกบริษัทที่พักไว้ได้\n` : '')
    + 'เปลี่ยนบริษัทที่ยื่นจริงได้จนกว่าเจ้าหน้าที่จะออกหนังสือขอความอนุเคราะห์';
  if (!confirm(msg)) return;
  try {
    const res = await fetch(`/api/student/companies/${id}/choose`, { method: 'POST' });
    const data = await res.json();
    if (!data.success) {
      alert('⚠️ ' + (data.message || 'เลือกบริษัทไม่สำเร็จ'));
      return;
    }
    alert('✅ ' + data.message);
    window.location.href = '/status-all?tab=submission'; // เลือกแล้ว = เปิดขั้น "สถานะการยื่น"
  } catch (err) {
    console.error('choose company error:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// ปุ่ม "เพิ่มข้อมูล" ของการ์ดสถานประกอบการ: มีบริษัทแล้ว → ยื่นบริษัทเพิ่ม (/checklist?new=1) หรือแจ้งเหตุผลที่ยื่นเพิ่มไม่ได้
function syncChecklistAddButton() {
  const btn = document.getElementById('ckl-add-btn');
  if (!btn) return;
  const hasCompanies = (currentCompaniesData || []).length > 0;
  btn.setAttribute('href', hasCompanies && currentCompanyMeta.canAdd ? '/checklist?new=1' : '/checklist');
  btn.title = hasCompanies
    ? currentCompanyMeta.canAdd
      ? 'ยื่น Checklist บริษัทเพิ่ม (ไม่จำกัดจำนวน · ยื่นจริงได้ทีละ 1 ที่)'
      : currentCompanyMeta.blockReason
    : '';
  btn.onclick = !currentCompanyMeta.canAdd && (hasCompanies || currentCompanyMeta.blockReason)
    ? (e) => { e.preventDefault(); alert('⚠️ ' + (currentCompanyMeta.blockReason || 'ยังยื่น Checklist บริษัทเพิ่มไม่ได้')); }
    : null;
}

// 5. โหลดสถานะการยื่น (เฉพาะบริษัทที่ผ่านการอนุมัติ Checklist) + อัปโหลดแบบตอบรับจากบริษัท
async function loadSubmissions() {
  try {
    const [res, accRes] = await Promise.all([
      fetch('/api/student/submissions'),
      fetch('/api/student/acceptance-form').catch(() => null),
    ]);
    const data = await res.json();
    const accData = accRes ? await accRes.json().catch(() => null) : null;
    currentAcceptanceData = accData?.success ? accData.acceptance : null;
    // บริษัทเงียบครบ 2 สัปดาห์ ยังไม่ได้เลือก → กางการ์ดให้เห็นตัวเลือกเลย (SCRUM-138)
    const silent = currentAcceptanceData?.silentCompany;
    if (silent?.due && !silent.waitedAt) acceptanceCardExpanded = true;

    if (data.success && data.approvedCompanies) {
      currentSubmissionsData = data.approvedCompanies;
    }
    renderSubmissionTables();
    renderStudentAcceptanceCard();
  } catch (err) {
    console.error('Load submissions error:', err);
  } finally {
    checkPlacementUnlock();
  }
}

// ตัวเลือกสถานะการยื่น + สี (tone) ของ pill
// กติกา: src/utils/interviewStatus.ts — server คำนวณให้ใน comp.interview (SCRUM-195) · นิสิตเลือกได้ 4 สถานะ
const SUBMISSION_STATUS_OPTIONS = [
  { value: 'WAIT_SCHEDULE', label: 'รอนัดสัมภาษณ์', hint: 'ยังไม่ได้วัน', tone: 'amber' },
  { value: 'SCHEDULED', label: 'รอสัมภาษณ์', hint: 'ได้วันแล้ว — เลือกวัน', tone: 'blue' },
  { value: 'PASSED', label: 'ผ่านสัมภาษณ์', hint: '', tone: 'green' },
  { value: 'FAILED', label: 'ไม่ผ่านสัมภาษณ์', hint: '', tone: 'red' },
];
const SUBMISSION_STATUS_AUTO = {
  NONE: { value: 'NONE', label: 'ยังไม่ได้ยื่น', tone: 'gray' },
  RESPONDED: { value: 'RESPONDED', label: 'บริษัทตอบกลับแล้ว', tone: 'gray' },
};
const submissionStatusOption = (value) => SUBMISSION_STATUS_OPTIONS.find((o) => o.value === value) || SUBMISSION_STATUS_AUTO[value] || SUBMISSION_STATUS_AUTO.NONE;

function getRawSubmissionStatus(comp) {
  return comp.interview?.key || 'NONE';
}
/** วันเวลานัดสัมภาษณ์ (null = ยังไม่ได้วัน) */
function getInterviewAt(comp) {
  const d = comp?.interview?.at ? new Date(comp.interview.at) : null;
  return d && !isNaN(d.getTime()) ? d : null;
}

// เจ้าหน้าที่ยืนยันใบตอบรับแล้ว (ACCEPTED) → บริษัทที่ออกหนังสือถือว่า "สัมภาษณ์ผ่านแล้ว" และล็อกสถานะ/วันเวลา
// ผูกกับบริษัทตามชื่อใน acceptance-form (ไม่พบให้ใช้แถวแรกที่ยังดำเนินการ เหมือน dropdown เอกสารราชการ)
function getAcceptanceLockedCompanyId() {
  if (currentAcceptanceData?.status !== 'ACCEPTED') return null;
  const active = (currentSubmissionsData || []).filter((c) => getRawSubmissionStatus(c) !== 'FAILED');
  if (!active.length) return null;
  const accCompany = String(currentAcceptanceData?.companyName || '').trim();
  const match = accCompany ? active.find((c) => String(c.name || '').trim() === accCompany) : null;
  return (match || active[0]).id;
}

function isSubmissionLocked(comp) {
  const id = getAcceptanceLockedCompanyId();
  return id !== null && comp.id === id;
}

function getSubmissionStatus(comp) {
  return isSubmissionLocked(comp) ? 'PASSED' : getRawSubmissionStatus(comp);
}

function getSubmissionTone(status) {
  return submissionStatusOption(status).tone;
}

function formatSubmissionDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
}

// วันนี้ (YYYY-MM-DD) ตามเวลาไทย — ตรงกับที่ API ตรวจ (todayYmdBangkok) ไม่ขึ้นกับเขตเวลาเครื่อง
function todayYmdBangkokClient() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return toDateInputValue(null);
  }
}

// แปลงวันที่เป็น YYYY-MM-DD ตามเวลาเครื่อง (ใช้กับ <input type="date">)
function toDateInputValue(value) {
  const d = value ? new Date(value) : new Date();
  if (isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// pill สถานะ: ปุ่มเปิดเมนูเลือกสถานะแบบกำหนดเอง (แทน <select> ของเบราว์เซอร์)
function renderSubmissionStatusPill(comp) {
  const status = getSubmissionStatus(comp);
  const opt = submissionStatusOption(status);
  if (isSubmissionLocked(comp)) {
    return `
    <span class="sub-status-wrap">
      <button type="button" class="sub-status sub-status--locked" disabled title="เจ้าหน้าที่ยืนยันผลแล้ว ไม่สามารถเปลี่ยนสถานะได้"
        aria-label="สถานะการยื่น ${escapeStudentHtml(comp.name)}: ${opt.label} (ล็อก)">
        <span class="sub-status-dot"></span>
        <span class="sub-status-label">${opt.label}</span>
        <span class="material-icons sub-status-caret">lock</span>
      </button>
    </span>`;
  }
  return `
    <span class="sub-status-wrap">
      <button type="button" class="sub-status sub-status--${opt.tone}" title="คลิกเพื่อเปลี่ยนสถานะ"
        aria-haspopup="listbox" aria-expanded="false"
        aria-label="สถานะการยื่น ${escapeStudentHtml(comp.name)}: ${opt.label}"
        onclick="openSubmissionStatusMenu(${comp.id}, this)">
        <span class="sub-status-dot"></span>
        <span class="sub-status-label">${opt.label}</span>
        <span class="material-icons sub-status-caret">expand_more</span>
      </button>
    </span>`;
}

// ---- เมนูเลือกสถานะ: ลอย (position: fixed) ใต้ pill — ไม่ถูกกรอบการ์ด/ตารางตัด และแถวไม่ขยาย
// หน้านิสิตใช้ CSS zoom (.student-scale) ทำให้หน่วยของ top/left กับ getBoundingClientRect
// อาจไม่ตรงกัน (ต่างกันตามเวอร์ชันเบราว์เซอร์) จึงวัดค่าจริงก่อน แล้วค่อยวางตำแหน่ง ----
// allowFlip = false → วางใต้ปุ่มเสมอ; คืนค่าจำนวน px ที่ล้นขอบล่างจอ (0 = ไม่ล้น)
function positionSubmissionStatusMenu(menu: HTMLElement, btn: HTMLElement, allowFlip = true): number {
  const s = menu.style;
  s.maxHeight = '';
  s.bottom = 'auto';
  s.top = '0px';
  s.left = '0px';
  const r0 = menu.getBoundingClientRect();
  s.top = '100px';
  s.left = '100px';
  const r1 = menu.getBoundingClientRect();
  const sy = (r1.top - r0.top) / 100 || 1;
  const sx = (r1.left - r0.left) / 100 || 1;
  // ขอบล่างของจอในหน่วยเดียวกับ getBoundingClientRect
  s.top = 'auto';
  s.bottom = '0px';
  const viewportBottom = menu.getBoundingClientRect().bottom;
  s.bottom = 'auto';

  const b = btn.getBoundingClientRect();
  const h = r0.height;
  let targetTop = b.bottom + 6;
  // ที่ว่างด้านล่างไม่พอ → เปิดขึ้นด้านบน pill
  if (allowFlip && targetTop + h > viewportBottom - 8 && b.top - 6 - h >= r0.top) {
    targetTop = b.top - 6 - h;
  }
  s.top = `${(targetTop - r0.top) / sy}px`;
  s.left = `${(b.left - r0.left) / sx}px`;
  // วางใต้ปุ่มเสมอแต่ล้นขอบล่างจอ → จำกัดความสูงให้พอดีจอ แล้วเลื่อนดูด้านใน
  const available = viewportBottom - 8 - targetTop;
  if (!allowFlip && h > available) {
    s.maxHeight = `${Math.max(160, available) / sy}px`;
  }
  return Math.max(0, targetTop + h - (viewportBottom - 8));
}
let submissionStatusMenuEl: HTMLElement | null = null;
let submissionStatusMenuAnchor: HTMLElement | null = null;

function closeSubmissionStatusMenu() {
  if (submissionStatusMenuEl) submissionStatusMenuEl.remove();
  if (submissionStatusMenuAnchor) submissionStatusMenuAnchor.setAttribute('aria-expanded', 'false');
  submissionStatusMenuEl = null;
  submissionStatusMenuAnchor = null;
}

window.openSubmissionStatusMenu = function(companyId, btn) {
  const wasOpenHere = submissionStatusMenuAnchor === btn;
  closeSubmissionStatusMenu();
  closeSubmissionDatePicker();
  if (wasOpenHere) return;

  const comp = (currentSubmissionsData || []).find((c) => c.id === companyId);
  const current = comp ? getSubmissionStatus(comp) : 'NONE';

  const menu = document.createElement('div');
  menu.className = 'sub-status-menu';
  menu.setAttribute('role', 'listbox');
  menu.innerHTML = `
    <div class="sub-status-menu-title">เลือกสถานะใหม่</div>
    ${SUBMISSION_STATUS_OPTIONS.map((o) => `
      <button type="button" role="option" class="sub-status-option sub-status-option--${o.tone}${o.value === current ? ' is-current' : ''}"
        aria-selected="${o.value === current}" data-value="${o.value}">
        <span class="sub-status-dot"></span>
        <span>${o.label}${o.hint ? ` <small style="font-weight:400; color:#64748B;">${o.hint}</small>` : ''}</span>
      </button>`).join('')}`;
  menu.addEventListener('click', (e) => {
    const optBtn = (e.target as HTMLElement).closest('.sub-status-option') as HTMLElement | null;
    if (!optBtn) return;
    const value = optBtn.dataset.value;
    closeSubmissionStatusMenu();
    if (value && value !== current) window.onSubmissionStatusChange(companyId, value, btn);
  });
  menu.addEventListener('keydown', (e) => {
    const items = Array.from(menu.querySelectorAll('.sub-status-option')) as HTMLElement[];
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(idx + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeSubmissionStatusMenu(); btn.focus(); }
  });

  btn.parentElement.appendChild(menu);
  submissionStatusMenuEl = menu;
  submissionStatusMenuAnchor = btn;
  btn.setAttribute('aria-expanded', 'true');
  positionSubmissionStatusMenu(menu, btn);
  const currentItem = menu.querySelector('.is-current') as HTMLElement | null;
  (currentItem || (menu.querySelector('.sub-status-option') as HTMLElement | null))?.focus({ preventScroll: true });
};

document.addEventListener('mousedown', (e) => {
  if (!submissionStatusMenuEl) return;
  const t = e.target as Node;
  if (submissionStatusMenuEl.contains(t) || (submissionStatusMenuAnchor && submissionStatusMenuAnchor.contains(t))) return;
  closeSubmissionStatusMenu();
});
// เมนูเป็น position: fixed → เลื่อนหน้า/ย่อขยายจอแล้วปิด เพื่อไม่ให้ค้างผิดที่
window.addEventListener('resize', closeSubmissionStatusMenu);
window.addEventListener('scroll', (e) => {
  if (submissionStatusMenuEl && !submissionStatusMenuEl.contains(e.target as Node)) closeSubmissionStatusMenu();
}, true);

// วันที่ใต้ชื่อบริษัท = วันที่อาจารย์อนุมัติ Checklist
function getCompanySubDate(comp) {
  return comp.reviewedAt || null;
}

function renderSubmissionCompanyCell(comp) {
  return `
    <div class="sub-company">
      <div class="sub-company-text">
        <span class="sub-company-name">${escapeStudentHtml(comp.name)}</span>
        <span class="sub-company-sub">Checklist ผ่านการอนุมัติ${getCompanySubDate(comp) ? ` · ${formatSubmissionDate(getCompanySubDate(comp))}` : ''}</span>
      </div>
    </div>`;
}

// วันสุดท้ายที่ตั้งล่วงหน้าได้: อีก 1 เดือนจากวันนี้ (31 ม.ค. → สิ้นเดือน ก.พ.)
function getMaxScheduleDate() {
  const now = new Date();
  const daysInNextMonth = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
  return toDateInputValue(new Date(now.getFullYear(), now.getMonth() + 1, Math.min(now.getDate(), daysInNextMonth)));
}

function renderSubmissionDateCell(comp) {
  const at = getInterviewAt(comp);
  const status = getSubmissionStatus(comp);
  const text = at ? `${formatSubmissionDate(at)} · ${pad2(at.getHours())}:${pad2(at.getMinutes())} น.` : '';
  // ผ่าน / ไม่ผ่าน / บริษัทตอบกลับแล้ว / ยังไม่ออกหนังสือ → แสดงวันอย่างเดียว
  if (status !== 'WAIT_SCHEDULE' && status !== 'SCHEDULED') {
    return text ? `<span class="sub-date" style="cursor:default;"><span class="material-icons">event</span>${text}</span>` : '<span class="sub-date-empty">—</span>';
  }
  const overdue = comp.interview?.overdue
    ? '<span class="sub-chip sub-chip--muted" style="display:inline-block; margin-top:4px; background:#FEF3C7; color:#92400E;">เลยวันสัมภาษณ์แล้ว — แจ้งผลที่ช่องสถานะ</span>'
    : '';
  // คลิกเพื่อเปิดปฏิทินใส่วันสัมภาษณ์
  return `
    <span class="sub-date-picker">
      <button type="button" class="sub-date" title="คลิกเพื่อใส่วันสัมภาษณ์" aria-haspopup="dialog"
        onclick="openSubmissionDatePicker(${comp.id}, this)">
        <span class="material-icons">event</span>${text || 'ใส่วันสัมภาษณ์'}
        <span class="material-icons sub-date-edit">edit_calendar</span>
      </button>
      ${overdue}
    </span>`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

// ---- ปฏิทินนัดหมายวันสัมภาษณ์ (popover) ----
// หมายเหตุ: รูปแบบ Onsite/Online และลิงก์/สถานที่ ยังเป็นแค่หน้าตา (ยังไม่มีคอลัมน์ในฐานข้อมูล)
// บันทึกจริงเฉพาะวันที่ + เวลา (CompanySubmission.interviewAt)
const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const THAI_WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

let datePickerEl: HTMLElement | null = null;
let datePickerAnchor: HTMLElement | null = null;
let datePickerState: any = null;

function closeSubmissionDatePicker() {
  if (datePickerEl) datePickerEl.remove();
  if (datePickerAnchor) datePickerAnchor.setAttribute('aria-expanded', 'false');
  datePickerEl = null;
  datePickerAnchor = null;
  datePickerState = null;
}

function renderSubmissionDatePicker() {
  const el = datePickerEl;
  const st = datePickerState;
  if (!el || !st) return;
  const minYmd = toDateInputValue(null);
  const maxYmd = getMaxScheduleDate();
  const minMonth = minYmd.slice(0, 7);
  const maxMonth = maxYmd.slice(0, 7);
  const viewKey = `${st.viewYear}-${pad2(st.viewMonth + 1)}`;

  const first = new Date(st.viewYear, st.viewMonth, 1);
  const daysInMonth = new Date(st.viewYear, st.viewMonth + 1, 0).getDate();
  const rows = Math.ceil((first.getDay() + daysInMonth) / 7);
  let cells = '';
  for (let i = 0; i < rows * 7; i++) {
    const day = new Date(st.viewYear, st.viewMonth, 1 - first.getDay() + i);
    const ymd = toDateInputValue(day);
    const outside = day.getMonth() !== st.viewMonth;
    const disabled = ymd < minYmd || ymd > maxYmd;
    const cls = ['sub-cal-day'];
    if (outside) cls.push('is-outside');
    if (ymd === minYmd) cls.push('is-today');
    if (ymd === st.selected) cls.push('is-selected');
    cells += `<button type="button" class="${cls.join(' ')}" data-date="${ymd}"${disabled ? ' disabled' : ''}
      aria-label="${day.getDate()} ${THAI_MONTHS[day.getMonth()]} ${day.getFullYear() + 543}"
      aria-pressed="${ymd === st.selected}">${day.getDate()}</button>`;
  }

  el.innerHTML = `
    <div class="sub-cal-head">
      <span class="material-icons">event</span>
      <h4>นัดหมายวันสัมภาษณ์</h4>
    </div>
    <div class="sub-cal-nav">
      <button type="button" class="sub-cal-nav-btn" data-action="prev" aria-label="เดือนก่อนหน้า"${viewKey <= minMonth ? ' disabled' : ''}><span class="material-icons">chevron_left</span></button>
      <span class="sub-cal-month">${THAI_MONTHS[st.viewMonth]} ${st.viewYear + 543}</span>
      <button type="button" class="sub-cal-nav-btn" data-action="next" aria-label="เดือนถัดไป"${viewKey >= maxMonth ? ' disabled' : ''}><span class="material-icons">chevron_right</span></button>
    </div>
    <div class="sub-cal-grid">
      ${THAI_WEEKDAYS.map((w) => `<span class="sub-cal-weekday">${w}</span>`).join('')}
      ${cells}
    </div>
    <div class="sub-cal-divider"></div>
    <div class="sub-cal-row">
      <span class="sub-cal-label"><span class="material-icons">schedule</span> เวลาสัมภาษณ์:</span>
      <span class="sub-cal-time">
        <input type="text" inputmode="numeric" maxlength="2" class="sub-cal-time-input" data-field="hh" value="${st.hh}" aria-label="ชั่วโมง">
        <span>:</span>
        <input type="text" inputmode="numeric" maxlength="2" class="sub-cal-time-input" data-field="mm" value="${st.mm}" aria-label="นาที">
        <span class="sub-cal-time-unit">น.</span>
      </span>
    </div>
    <div class="sub-cal-row">
      <span class="sub-cal-label">รูปแบบการสัมภาษณ์:</span>
      <span class="sub-cal-toggle" role="group" aria-label="รูปแบบการสัมภาษณ์">
        <button type="button" data-mode="ONSITE" class="${st.mode === 'ONSITE' ? 'is-active' : ''}" aria-pressed="${st.mode === 'ONSITE'}">Onsite</button>
        <button type="button" data-mode="ONLINE" class="${st.mode === 'ONLINE' ? 'is-active' : ''}" aria-pressed="${st.mode === 'ONLINE'}">Online</button>
      </span>
    </div>
    <label class="sub-cal-field">
      <span class="sub-cal-field-label">${st.mode === 'ONLINE' ? 'ลิงก์การประชุม / สถานที่:' : 'สถานที่สัมภาษณ์:'}</span>
      <input type="text" class="sub-cal-location" data-field="location" value="${escapeStudentHtml(st.location)}"
        placeholder="${st.mode === 'ONLINE' ? 'Google Meet: meet.google.com/abc-defg-hij' : 'เช่น ชั้น 5 อาคาร A'}">
    </label>
    <p class="sub-cal-error" role="alert"></p>
    <div class="sub-cal-actions">
      <button type="button" class="sub-cal-cancel" data-action="cancel">ยกเลิก</button>
      <button type="button" class="sub-cal-save" data-action="save"${st.selected ? '' : ' disabled'}>บันทึก</button>
    </div>`;
  // ปฏิทินเปิดใต้ช่องวันที่เสมอ (สูงเกินจอ → จำกัดความสูงพอดีจอ + เลื่อนด้านใน)
  if (datePickerAnchor) positionSubmissionStatusMenu(el, datePickerAnchor, false);
}

window.openSubmissionDatePicker = function(companyId, btn) {
  const wasOpenHere = datePickerAnchor === btn;
  closeSubmissionDatePicker();
  closeSubmissionStatusMenu();
  if (wasOpenHere) return;

  const comp = (currentSubmissionsData || []).find((c) => c.id === companyId);
  const current = getInterviewAt(comp);
  const currentYmd = current && !isNaN(current.getTime()) ? toDateInputValue(current) : '';
  const inRange = currentYmd && currentYmd >= toDateInputValue(null) && currentYmd <= getMaxScheduleDate();
  const view = inRange ? current : new Date();

  datePickerState = {
    companyId,
    viewYear: view.getFullYear(),
    viewMonth: view.getMonth(),
    selected: inRange ? currentYmd : '',
    hh: inRange ? pad2(current.getHours()) : '10',
    mm: inRange ? pad2(current.getMinutes()) : '00',
    mode: 'ONLINE',
    location: '',
  };

  const el = document.createElement('div');
  el.className = 'sub-cal';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'นัดหมายวันสัมภาษณ์');

  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const st = datePickerState;
    if (!st) return;
    const dayBtn = t.closest('.sub-cal-day') as HTMLButtonElement | null;
    const modeBtn = t.closest('[data-mode]') as HTMLElement | null;
    const actionBtn = t.closest('[data-action]') as HTMLButtonElement | null;
    if (dayBtn && !dayBtn.disabled) {
      st.selected = dayBtn.dataset.date;
      const picked = new Date(`${st.selected}T00:00:00`);
      st.viewYear = picked.getFullYear();
      st.viewMonth = picked.getMonth();
      renderSubmissionDatePicker();
    } else if (modeBtn) {
      st.mode = modeBtn.dataset.mode;
      renderSubmissionDatePicker();
    } else if (actionBtn && !actionBtn.disabled) {
      const action = actionBtn.dataset.action;
      if (action === 'prev' || action === 'next') {
        const m = new Date(st.viewYear, st.viewMonth + (action === 'prev' ? -1 : 1), 1);
        st.viewYear = m.getFullYear();
        st.viewMonth = m.getMonth();
        renderSubmissionDatePicker();
      } else if (action === 'cancel') {
        const anchor = datePickerAnchor;
        closeSubmissionDatePicker();
        anchor?.focus();
      } else if (action === 'save') {
        const hh = Number(st.hh);
        const mm = Number(st.mm);
        const errEl = el.querySelector('.sub-cal-error');
        if (!/^\d{1,2}$/.test(st.hh) || !/^\d{1,2}$/.test(st.mm) || hh > 23 || mm > 59) {
          if (errEl) errEl.textContent = 'กรุณากรอกเวลาให้ถูกต้อง (00:00 - 23:59)';
          return;
        }
        const anchor = datePickerAnchor;
        const wrap = anchor && anchor.closest('.sub-date-picker');
        if (wrap) wrap.classList.add('is-saving');
        const { companyId: id, selected } = st;
        closeSubmissionDatePicker();
        window.updateSubmissionStatus(id, 'SCHEDULED', selected, `${pad2(hh)}:${pad2(mm)}`);
      }
    }
  });

  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    const st = datePickerState;
    if (!st || !t.dataset.field) return;
    if (t.dataset.field === 'hh' || t.dataset.field === 'mm') {
      t.value = t.value.replace(/\D/g, '').slice(0, 2);
    }
    st[t.dataset.field] = t.value;
  });

  el.addEventListener('focusout', (e) => {
    const t = e.target as HTMLInputElement;
    const st = datePickerState;
    if (st && (t.dataset.field === 'hh' || t.dataset.field === 'mm') && t.value) {
      t.value = pad2(t.value);
      st[t.dataset.field] = t.value;
    }
  });

  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      const anchor = datePickerAnchor;
      closeSubmissionDatePicker();
      anchor?.focus();
    }
  });

  btn.parentElement.appendChild(el);
  datePickerEl = el;
  datePickerAnchor = btn;
  btn.setAttribute('aria-expanded', 'true');
  renderSubmissionDatePicker();
  (el.querySelector('.is-selected, .sub-cal-day:not([disabled])') as HTMLElement | null)?.focus({ preventScroll: true });
};

document.addEventListener('mousedown', (e) => {
  if (!datePickerEl) return;
  const t = e.target as Node;
  if (datePickerEl.contains(t) || (datePickerAnchor && datePickerAnchor.contains(t))) return;
  closeSubmissionDatePicker();
});
window.addEventListener('resize', closeSubmissionDatePicker);
window.addEventListener('scroll', (e) => {
  if (datePickerEl && !datePickerEl.contains(e.target as Node)) closeSubmissionDatePicker();
}, true);

// การ์ด "สัมภาษณ์ครั้งถัดไป": วันที่ตั้งจากปฏิทินที่ใกล้ที่สุดตั้งแต่วันนี้ (ทุกสถานะยกเว้น "ยังไม่ได้ยื่น")
// (วัน/เวลานัดเก็บใน submission.updatedAt) + นับวันถอยหลัง
function renderNextInterviewStat(companies) {
  const dateEl = document.getElementById('sub-stat-next-date');
  const timeEl = document.getElementById('sub-stat-next-time');
  const badgeEl = document.getElementById('sub-stat-next-badge');
  if (!dateEl || !timeEl || !badgeEl) return;

  const todayYmd = toDateInputValue(null);
  const next = companies
    .filter((c) => getSubmissionStatus(c) === 'SCHEDULED')
    .map(getInterviewAt)
    .filter((d) => d && toDateInputValue(d) >= todayYmd)
    .sort((a, b) => a.getTime() - b.getTime())[0];

  if (!next) {
    dateEl.textContent = '—';
    timeEl.textContent = 'ยังไม่มีนัด';
    badgeEl.hidden = true;
    return;
  }
  dateEl.textContent = formatSubmissionDate(next);
  timeEl.textContent = `${pad2(next.getHours())}:${pad2(next.getMinutes())} น.`;
  const today = new Date();
  const days = Math.round(
    (new Date(next.getFullYear(), next.getMonth(), next.getDate()).getTime() -
      new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000
  );
  badgeEl.textContent = days === 0 ? 'วันนี้' : days === 1 ? 'พรุ่งนี้' : `อีก ${days} วัน`;
  badgeEl.hidden = false;
}

// แสดงตาราง "รายการที่ยื่นสมัคร" + "ประวัติที่สัมภาษณ์ไม่ผ่าน" + การ์ดสรุป จากข้อมูลในแคช
function renderSubmissionTables() {
  const tbody = document.getElementById('submissions-table-body');
  if (!tbody) return;
  const companies = currentSubmissionsData || [];
  const active = companies.filter((c) => getSubmissionStatus(c) !== 'FAILED');
  const failed = companies.filter((c) => getSubmissionStatus(c) === 'FAILED');

  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  const count = (status) => companies.filter((c) => getSubmissionStatus(c) === status).length;
  setText('sub-stat-total', String(companies.filter((c) => getSubmissionStatus(c) !== 'NONE').length));
  setText('sub-stat-failed', String(count('FAILED')));
  setText('sub-stat-passed', String(count('PASSED')));
  renderNextInterviewStat(companies);
  setText('sub-count-text', `แสดงผล ${active.length} จากทั้งหมด ${companies.length} รายการ`);

  if (active.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="sub-empty">${companies.length === 0
      ? currentCompanyMeta.needsChoice
        ? 'ยังไม่ได้เลือกบริษัทที่ยื่นจริง (เลือกได้ในเมนู "สถานประกอบการ" หลังอาจารย์อนุมัติ Checklist)'
        : 'ยังไม่มีบริษัทที่ผ่านการอนุมัติ Checklist (จะแสดงรายชื่อเมื่ออาจารย์ตรวจให้ผ่าน)'
      : 'ไม่มีบริษัทที่กำลังดำเนินการ'}</td></tr>`;
  } else {
    const note = renderStudentAcceptanceCell();
    // การ์ดเอกสารราชการเป็นข้อมูลระดับนิสิต (ไม่ใช่ต่อบริษัท) → ผูก dropdown ไว้กับแถวบริษัทที่ออกหนังสือ (ไม่พบให้ใช้แถวแรก)
    const accCompany = String(currentAcceptanceData?.companyName || '').trim();
    const matchIdx = accCompany ? active.findIndex((c) => String(c.name || '').trim() === accCompany) : -1;
    const toggleIdx = matchIdx >= 0 ? matchIdx : 0;
    // การ์ดเอกสารราชการเปิดเมื่อเจ้าหน้าที่ออกหนังสือขอความอนุเคราะห์แล้วเท่านั้น
    const letterIssued = Boolean(currentAcceptanceData?.requestLetterIssued);
    tbody.innerHTML = active.map((comp, idx) => {
      const hasToggle = letterIssued && idx === toggleIdx;
      const rowClass = [
        ['WAIT_SCHEDULE', 'SCHEDULED'].includes(getSubmissionStatus(comp)) ? 'sub-row--highlight' : '',
        hasToggle && acceptanceCardExpanded ? 'sub-row--expanded' : '',
      ].filter(Boolean).join(' ');
      return `
      <tr class="${rowClass}">
        <td class="sub-col-no">${idx + 1}</td>
        <td>${renderSubmissionCompanyCell(comp)}</td>
        <td>${renderSubmissionStatusPill(comp)}</td>
        <td>${renderSubmissionDateCell(comp)}</td>
        <td>${note}</td>
        <td class="sub-col-toggle">${hasToggle ? `
          <button type="button" class="sub-expand-btn" id="student-acceptance-toggle" onclick="toggleStudentAcceptanceCard()"
            aria-expanded="${acceptanceCardExpanded}" aria-controls="student-acceptance-expand-row"
            title="${acceptanceCardExpanded ? 'ซ่อนเอกสารราชการ' : 'ดูเอกสารราชการและอัปโหลดใบตอบรับ'}">
            <span class="material-icons">expand_more</span>
          </button>` : ''}</td>
      </tr>${hasToggle ? `
      <tr class="sub-expand-row" id="student-acceptance-expand-row"${acceptanceCardExpanded ? '' : ' hidden'}>
        <td colspan="6"><div id="student-acceptance-upload-box"></div></td>
      </tr>` : ''}`;
    }).join('');
  }
  // tbody ถูก render ใหม่ → วาดการ์ดเอกสารราชการลงในแถวที่กางออกอีกครั้ง
  renderStudentAcceptanceCard();

  const failedPanel = document.getElementById('sub-failed-panel');
  const failedBody = document.getElementById('sub-failed-body');
  if (failedPanel && failedBody) {
    failedPanel.style.display = failed.length > 0 ? '' : 'none';
    setText('sub-failed-count', `${failed.length} รายการ`);
    failedBody.innerHTML = failed.map((comp, idx) => `
      <tr>
        <td class="sub-col-no">${idx + 1}</td>
        <td>${renderSubmissionCompanyCell(comp)}</td>
        <td>${renderSubmissionStatusPill(comp)}</td>
        <td>${renderSubmissionDateCell(comp)}</td>
        <td class="sub-col-action"><button type="button" class="sub-link-btn" onclick="goToChecklistTab()">ยื่นเพิ่ม <span class="material-icons">chevron_right</span></button></td>
      </tr>`).join('');
  }
}

window.onSubmissionStatusChange = function(companyId, value, pill) {
  // "รอสัมภาษณ์" ต้องมีวัน → เปิดปฏิทินให้เลือก บันทึกพร้อมกัน
  if (value === 'SCHEDULED') {
    window.openSubmissionDatePicker(companyId, pill);
    return;
  }
  if (pill) {
    pill.className = `sub-status sub-status--${getSubmissionTone(value)} is-saving`;
    const opt = submissionStatusOption(value);
    const label = pill.querySelector('.sub-status-label');
    if (label && opt) label.textContent = opt.label;
  }
  window.updateSubmissionStatus(companyId, value);
};

// ไปแท็บ Checklist บริษัท เพื่อเพิ่มบริษัทใหม่
window.goToChecklistTab = function() {
  const btn = document.querySelector('.status-nav-item[data-tab="checklist"]') as HTMLElement | null;
  if (btn) btn.click();
};

// helper กลาง: src/client/components/text_utils.ts (โหลดก่อนใน StatusAllPage)
function escapeStudentHtml(str) {
  return window.IctText.escapeHtml(str);
}

// หมายเหตุ (สถานะหนังสือขอความอนุเคราะห์ / ใบตอบรับ) แสดงเป็น callout สี
function renderStudentAcceptanceCell() {
  const acc = currentAcceptanceData;
  const callout = (tone, icon, text, extra = '') =>
    `<div class="sub-note sub-note--${tone}"><span class="material-icons">${icon}</span><span>${text}${extra}</span></div>`;

  if (!acc || !acc.requestLetterIssued) {
    // ช่วงวันของรอบส่งหนังสือ (SCRUM-140)
    const round = acc?.letterRoundText
      ? `<span style="display:block; margin-top:2px; font-weight:500;">${escapeStudentHtml(acc.letterRoundText)}</span>` : '';
    // เจ้าหน้าที่ยกเลิกฉบับเดิม (ออกผิด) → รอฉบับใหม่ · ห้ามใช้ฉบับเดิม (BR-45.1)
    const c = acc?.cancelledRequestLetter;
    if (c) {
      const why = c.cancelReason ? ` — ${escapeStudentHtml(c.cancelReason)}` : '';
      return callout('amber', 'warning_amber',
        `หนังสือเลขที่ ${escapeStudentHtml(c.docNo || '-')} ถูกยกเลิก${why} · รอเจ้าหน้าที่ออกฉบับใหม่ (อย่าส่งฉบับเดิมให้บริษัท)`, round);
    }
    return callout('amber', 'warning_amber', 'รอเจ้าหน้าที่ออกหนังสือขอความอนุเคราะห์', round);
  }
  if (acc.status === 'ACCEPTED') {
    return callout('green', 'check_circle', 'เจ้าหน้าที่ยืนยัน: บริษัทตอบรับแล้ว');
  }
  if (acc.status === 'REJECTED') {
    return callout('red', 'cancel', 'บริษัทปฏิเสธ (ปลดล็อกให้ยื่นใหม่แล้ว)');
  }
  // อาจารย์ที่ปรึกษาส่งกลับให้แก้ (BR-41.1) — บริษัทยังเป็นที่เดิม อัปโหลดฉบับที่ถูกต้องได้เลย
  if (isAcceptanceReturned(acc)) {
    return callout('amber', 'undo', `อาจารย์ส่งแบบตอบรับกลับให้แก้: ${escapeStudentHtml(acc.advisorAcceptanceNote || '-')} · อัปโหลดฉบับที่ถูกต้องอีกครั้ง`);
  }
  if (acc.fileUrl || acc.submittedByStudent) {
    const link = acc.fileUrl
      ? ` <a href="${escapeStudentHtml(acc.fileUrl)}" target="_blank" rel="noopener" class="sub-note-link">ดูไฟล์</a>`
      : '';
    // ใครเป็นคนส่งต่อ: อาจารย์ประจำวิชาบันทึกให้ (SCRUM-194) / นิสิตอัปโหลดเอง
    if (acc.courseAcceptance) return callout('sky', 'info', `${escapeStudentHtml(acc.courseAcceptance.text)} · รอเจ้าหน้าที่ยืนยัน`, link);
    return callout('sky', 'info', 'อัปโหลดใบตอบรับแล้ว (รอเจ้าหน้าที่ยืนยัน)', link);
  }
  return callout('sky', 'description', `ออกหนังสือแล้ว (${escapeStudentHtml(acc.requestLetterDocNo || '-')})`);
}

/** อาจารย์ที่ปรึกษาส่งแบบตอบรับกลับให้แก้ และยังไม่อัปโหลดฉบับใหม่ (BR-41.1) */
function isAcceptanceReturned(acc) {
  return Boolean(acc && acc.advisorAcceptanceStatus === 'RETURNED' && acc.status === 'WAITING_RESPONSE' && !acc.fileUrl);
}

const formatAccDate = (v) => new Date(v.length === 10 ? `${v}T00:00:00` : v).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });

/** บริษัทยังไม่ตอบ (SCRUM-138): ก่อนครบ 2 สัปดาห์บอกวันที่เลือกได้ · ครบแล้ว = เลือกหาที่ใหม่หรือรอต่อ */
function silentCompanyHtml(s) {
  if (!s) return '';
  if (!s.due) {
    return `<div style="margin:-6px 0 16px; padding:0 14px; font-size:13px; color:#64748b;">ถ้าบริษัทยังไม่ตอบหรือนัดสัมภาษณ์ เลือกหาที่ใหม่ได้ตั้งแต่ ${formatAccDate(s.dueDate)}</div>`;
  }
  const waited = Boolean(s.waitedAt);
  return `
    <div role="status" style="display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:16px; padding:14px 16px; border-radius:12px; border:1px solid ${waited ? '#E2E8F0' : '#FCD34D'}; background:${waited ? '#F8FAFC' : '#FFFBEB'};">
      <div style="flex:1 1 260px; min-width:0; font-size:13.5px; line-height:1.6; color:#475569;">
        <strong style="display:block; font-size:15px; color:${waited ? '#1E293B' : '#92400E'};">${escapeStudentHtml(s.companyName)} ยังไม่ตอบมา ${s.days} วัน</strong>
        ${waited ? `คุณเลือกรอต่อเมื่อ ${formatAccDate(s.waitedAt)} เปลี่ยนใจหาที่ใหม่ได้ทุกเมื่อ` : 'หาที่ใหม่ได้เลย หรือจะรอบริษัทนี้ต่อก็ได้'}
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        ${waited ? '' : '<button type="button" class="acc-btn-outline" onclick="chooseSilentCompany(\'WAIT\', this)">รอต่อ</button>'}
        <button type="button" class="${waited ? 'acc-btn-outline' : 'acc-btn-primary'}" onclick="chooseSilentCompany('NEW', this)">หาที่ใหม่</button>
      </div>
    </div>`;
}

window.chooseSilentCompany = async function(action, btn) {
  const s = currentAcceptanceData?.silentCompany;
  if (!s) return;
  if (action === 'NEW' && !confirm(
    `หาที่ฝึกใหม่แทน "${s.companyName}"?\n\n` +
    `• บริษัทนี้จะเก็บเข้าประวัติ และกลับมาใช้หนังสือฉบับเดิมไม่ได้\n` +
    `• ${s.afterText}\n` +
    `• บริษัทใหม่ต้องรอหนังสือฉบับใหม่`)) return;
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/student/silent-company', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    alert(data.success ? '✅ ' + data.message : 'เกิดข้อผิดพลาด: ' + (data.message || 'บันทึกไม่สำเร็จ'));
    if (data.success) {
      if (action === 'NEW') { window.location.reload(); return; } // บริษัท / Checklist / ประวัติเปลี่ยนหลายส่วน
      await loadSubmissions();
    }
  } catch (err) {
    console.error(err);
    alert('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง');
  } finally {
    if (btn) btn.disabled = false;
  }
};

function renderStudentAcceptanceCard() {
  const section = document.getElementById('submission-section');
  if (!section) return;
  const body = section.querySelector('.card-body');
  if (!body) return;

  // ปกติการ์ดอยู่ในแถว dropdown ใต้แถวบริษัท (สร้างโดย renderSubmissionTables)
  // ถ้าตารางไม่มีแถวบริษัท → แสดงการ์ดต่อท้าย card-body แบบเดิม
  const fallbackId = 'student-acceptance-upload-box-fallback';
  const inRow = document.querySelector('#student-acceptance-expand-row #student-acceptance-upload-box');
  let container = inRow as HTMLElement | null;
  if (container) {
    document.getElementById(fallbackId)?.remove();
  } else {
    container = document.getElementById(fallbackId);
    if (!container) {
      container = document.createElement('div');
      container.id = fallbackId;
      container.style.marginTop = '16px';
      body.appendChild(container);
    }
  }

  const acc = currentAcceptanceData;
  // หนังสือฉบับก่อนหน้า (เช่น บริษัทเดิมที่ปฏิเสธ / รอบที่ 1) — รายชื่อตามที่ออกจริง ดาวน์โหลดย้อนหลังได้
  const pastLetters = Array.isArray(acc?.pastLetters) ? acc.pastLetters : [];
  const pastLettersHtml = pastLetters.length === 0 ? '' : `
    <div class="acc-past"${acc?.requestLetterIssued ? '' : ' style="margin-top:0; padding-top:0; border-top:0;"'}>
      <div class="acc-past-title"><span class="material-icons">history</span>หนังสือฉบับก่อนหน้า</div>
      ${pastLetters.map(b => `
        <div class="acc-past-row">
          <span>${b.type === 'DISPATCH' ? 'หนังสือส่งตัว' : 'หนังสือขอความอนุเคราะห์'} · ${escapeStudentHtml(b.companyName || '-')} · เลขที่ ${escapeStudentHtml(b.docNo || '-')}</span>
          ${b.cancelled ? `
          <span class="acc-past-cancelled" title="${escapeStudentHtml(b.cancelReason || '')}"
            style="display:inline-flex; align-items:center; gap:4px; background:#FEF2F2; color:#B91C1C; border:1px solid #FECACA; padding:2px 8px; border-radius:999px; font-size:14px; font-weight:600; white-space:nowrap;">
            <span class="material-icons" style="font-size:14px;">block</span>ยกเลิกแล้ว · ห้ามใช้
          </span>` : `
          <button type="button" class="acc-btn-outline acc-btn-outline--sm" onclick="downloadStudentOfficialLetter('${b.type}', '${escapeStudentHtml(b.batchId)}')">
            <span class="material-icons">download</span>ดาวน์โหลด
          </button>`}
        </div>
      `).join('')}
    </div>
  `;

  // ยังไม่ออกหนังสือขอความอนุเคราะห์ (ยังไม่เลือกบริษัท / รอเจ้าหน้าที่) → ยังไม่เปิดส่วนเอกสาร
  // เหลือเฉพาะหนังสือฉบับก่อนหน้า (ถ้ามี) · สถานะ "รอเจ้าหน้าที่ออกหนังสือ" แสดงในคอลัมน์หมายเหตุของตารางแล้ว
  if (!acc?.requestLetterIssued) {
    if (pastLettersHtml) container.innerHTML = `<div class="acc-card">${pastLettersHtml}</div>`;
    else container.remove();
    return;
  }

  // ---- สถานะแต่ละขั้น (derive จากข้อมูลจริง) ----
  // ไม่มีข้อมูลการกดดาวน์โหลด → ถือว่าขั้น 1–2 เสร็จเมื่อคณะออกหนังสือแล้ว
  const status = acc.status || 'NOT_SENT';
  const isFinalized = status === 'ACCEPTED';
  const hasFile = Boolean(acc?.fileUrl);
  const step3Done = hasFile && status !== 'REJECTED';
  const stepStates = ['done', 'done', step3Done ? 'done' : 'current'];

  const circle = (n, state) => state === 'done'
    ? `<span class="acc-step-circle acc-step-circle--done"><span class="material-icons">check</span></span>`
    : `<span class="acc-step-circle acc-step-circle--${state}">${n}</span>`;
  const stepLabel = (n, state) =>
    `<span class="acc-step-label acc-step-label--${state}">ขั้นตอนที่ ${n}${state === 'current' ? ' · ปัจจุบัน' : ''}</span>`;
  const link = (prevState) =>
    `<span class="acc-step-link${prevState === 'done' ? ' acc-step-link--done' : ''}" aria-hidden="true"></span>`;

  // ---- Info strip ----
  const infoStrip = `<div class="acc-info acc-info--ready">
        <span class="material-icons acc-info-icon">description</span>
        <span class="acc-info-text">คณะออกหนังสือขอความอนุเคราะห์แล้ว</span>
        <span class="acc-docno">${escapeStudentHtml(acc.requestLetterDocNo || '-')}</span>
        <span class="acc-info-right">
          <span class="acc-chip acc-chip--green"><span class="material-icons">check_circle</span>พร้อมดาวน์โหลด</span>
        </span>
      </div>`;

  // ---- การ์ด 3 ขั้น ----
  // ปุ่มดาวน์โหลดหนังสือส่งตัว (แสดงในขั้นตอนที่ 3 เมื่อคณะออกหนังสือแล้ว)
  const dispatchBtn = acc?.dispatchLetterIssued // acc อาจเป็น null (โหลดข้อมูลใบตอบรับไม่สำเร็จ)
    ? `<button type="button" class="acc-btn-outline acc-dispatch-btn" onclick="downloadStudentOfficialLetter('DISPATCH')">
        <span class="material-icons">download</span><span>หนังสือส่งตัว <span class="acc-dispatch-docno">(${escapeStudentHtml(acc.dispatchLetterDocNo || '-')})</span></span>
      </button>`
    : '';
  const course = acc?.courseAcceptance || null; // อาจารย์ประจำวิชาบันทึกผลให้แล้ว (SCRUM-194)
  const lock = acc?.acceptanceLock || null; // เลยวันสุดท้ายส่งแบบตอบรับ (SCRUM-191)
  const uploadArea = course
    ? `<div class="acc-finalized" style="align-items:flex-start; text-align:left;${course.result === 'REJECTED' ? ' background:#FEF2F2; border-color:#FECACA; color:#991B1B;' : ''}"><span class="material-icons">how_to_reg</span><span>${escapeStudentHtml(course.text)}<br>
        <span style="font-weight:400;">ไม่ต้องอัปโหลดเอง — รอเจ้าหน้าที่ยืนยัน${course.result === 'REJECTED' ? ' แล้วจึงยื่นบริษัทใหม่ได้' : ''}</span></span></div>`
    : isFinalized
    ? `<div class="acc-finalized"><span class="material-icons">verified</span>เจ้าหน้าที่ยืนยันผลแล้ว ไม่สามารถเปลี่ยนไฟล์ได้</div>`
    : lock?.locked
    ? `<div class="acc-finalized" style="align-items:flex-start; text-align:left; background:#FEF2F2; color:#991B1B;"><span class="material-icons">lock_clock</span><span>${escapeStudentHtml(lock.message)}</span></div>`
    : `
      <input type="file" id="student-acceptance-file-input" accept=".pdf,image/jpeg,image/png,image/webp" style="display:none;" onchange="studentAcceptancePickFile(this)" />
      <div class="acc-dropzone" id="student-acceptance-dropzone"
        onclick="if (event.target.tagName !== 'BUTTON') document.getElementById('student-acceptance-file-input').click()"
        ondragover="studentAcceptanceDragOver(event)" ondragleave="studentAcceptanceDragLeave(event)" ondrop="studentAcceptanceDrop(event)">
        <span class="acc-dropzone-icon"><span class="material-icons">cloud_upload</span></span>
        <span class="acc-dropzone-text">${step3Done
          ? 'อัปโหลดใบตอบรับแล้ว' /* มีไฟล์แล้ว ยังไม่ยืนยัน (ยืนยันแล้วจะเป็น acc-finalized แทน) */
          : 'ลากไฟล์มาวางที่นี่ หรือ'}</span>
        <button type="button" id="student-acceptance-upload-btn" class="acc-btn-primary"
          onclick="document.getElementById('student-acceptance-file-input').click()">เลือกไฟล์</button>
      </div>
      <div class="acc-dropzone-error" id="student-acceptance-error" role="alert" style="display:none;"></div>
      ${!hasFile && (currentSubmissionsData || []).some((c) => getSubmissionStatus(c) === 'FAILED')
        ? '<div style="margin-top:8px; padding:9px 12px; border-radius:10px; background:#FEF2F2; border:1px solid #FECACA; color:#991B1B; font-size:14.5px; line-height:1.6;">ไม่ผ่านสัมภาษณ์: แนบหลักฐานที่บริษัทแจ้ง (แบบตอบรับ อีเมล หรือ LINE) ให้อาจารย์ตรวจ แล้วจึงยื่นบริษัทใหม่ได้</div>' : ''}
      ${lock?.deadline ? `<div class="acc-dropzone-help" style="font-weight:700; color:#92400E;">ส่งได้ถึง ${formatAccDate(lock.deadline)} เลยแล้วส่งเองไม่ได้</div>` : ''}
      <div class="acc-dropzone-help">PDF, JPG, PNG • ไม่เกิน 10MB<br>บริษัทไม่ส่งแบบตอบรับกลับมา ใช้ภาพอีเมลหรือ LINE ที่บริษัทแจ้งผล (รับ/ไม่รับ) แทนได้</div>
    `;

  const stepsHtml = `
    <div class="acc-steps">
      <div class="acc-step acc-step--${stepStates[0]}">
        <div class="acc-step-head">${circle(1, stepStates[0])}${stepLabel(1, stepStates[0])}</div>
        <div class="acc-step-main">
          <span class="acc-step-icon acc-step-icon--indigo"><span class="material-icons">article</span></span>
          <div>
            <div class="acc-step-title">หนังสือขอความอนุเคราะห์</div>
            <div class="acc-step-caption">PDF • ลงนามโดยคณะเรียบร้อยแล้ว</div>
          </div>
        </div>
        <button type="button" class="acc-btn-outline" onclick="downloadStudentOfficialLetter('REQUEST')">
          <span class="material-icons">download</span>ดาวน์โหลด PDF
        </button>
      </div>
      <div class="acc-step acc-step--${stepStates[1]}">
        ${link(stepStates[0])}
        <div class="acc-step-head">${circle(2, stepStates[1])}${stepLabel(2, stepStates[1])}</div>
        <div class="acc-step-main">
          <span class="acc-step-icon acc-step-icon--emerald"><span class="material-icons">edit_note</span></span>
          <div>
            <div class="acc-step-title">แบบตอบรับเปล่า</div>
            <div class="acc-step-caption">ให้บริษัทกรอกรายละเอียดและลงนาม</div>
          </div>
        </div>
        <a class="acc-btn-outline" href="/api/student/acceptance-form/blank.pdf" download="แบบตอบรับนิสิตฝึกงาน.pdf" target="_blank" rel="noopener">
          <span class="material-icons">download</span>ดาวน์โหลด PDF
        </a>
      </div>
      <div class="acc-step acc-step--${stepStates[2]}">
        ${link(stepStates[1])}
        <div class="acc-step-head">${circle(3, stepStates[2])}${stepLabel(3, stepStates[2])}</div>
        <div class="acc-step-title acc-step-title--solo">อัปโหลดใบตอบรับจากบริษัท</div>
        ${isAcceptanceReturned(acc) ? `
        <div role="alert" style="display:flex; gap:8px; align-items:flex-start; margin:8px 0; padding:10px 12px; border-radius:10px; background:#FFFBEB; border:1px solid #FCD34D; color:#92400E; font-size:14.5px;">
          <span class="material-icons" style="font-size:18px;">undo</span>
          <span><b>อาจารย์ที่ปรึกษาส่งแบบตอบรับกลับให้แก้</b><br>${escapeStudentHtml(acc.advisorAcceptanceNote || '-')}<br>
          <span style="color:#B45309;">บริษัทยังเป็นที่เดิม ไม่ต้องยื่น Checklist ใหม่ — แก้ตามที่อาจารย์บอกแล้วอัปโหลดฉบับที่ถูกต้องอีกครั้ง</span></span>
        </div>` : ''}
        ${uploadArea}
        ${dispatchBtn}
      </div>
    </div>
  `;

  // ---- เอกสารที่อัปโหลดแล้ว ----
  const reviewStatus = status === 'ACCEPTED'
    ? { tone: 'green', text: `เจ้าหน้าที่ยืนยัน: บริษัทตอบรับแล้ว ${acc.dispatchLetterIssued ? `(ออกหนังสือส่งตัวเลขที่ ${escapeStudentHtml(acc.dispatchLetterDocNo || '-')} แล้ว)` : acc.dispatchHoursShortfall ? `(รอชั่วโมงอบรมครบ — ${escapeStudentHtml(acc.dispatchHoursShortfall)} · ครบแล้วเจ้าหน้าที่จึงออกหนังสือส่งตัวได้)` : '(รอออกหนังสือส่งตัว)'}${!acc.dispatchLetterIssued && acc.letterRoundText ? ` • ${escapeStudentHtml(acc.letterRoundText)}` : ''}` }
    : course
    ? { tone: course.result === 'REJECTED' ? 'red' : 'blue', text: `${escapeStudentHtml(course.text)} • รอเจ้าหน้าที่ยืนยัน` }
    : status === 'ADVISOR_APPROVED'
    ? { tone: 'blue', text: 'อาจารย์ที่ปรึกษาอนุมัติแล้ว • รอเจ้าหน้าที่คณะยืนยันผล' }
    : status === 'REJECTED'
    ? { tone: 'red', text: `บริษัทปฏิเสธ (${escapeStudentHtml(acc.note || '-')}) • อัปโหลดใบตอบรับใหม่ได้เมื่อได้รับหนังสือฉบับใหม่` }
    : status === 'WAITING_ADVISOR_APPROVAL'
    ? { tone: 'amber', text: `รออาจารย์ตรวจสอบ (${escapeStudentHtml(acc.advisorName || 'ที่ปรึกษา')})` }
    : { tone: 'amber', text: 'กำลังส่งให้อาจารย์ที่ปรึกษาตรวจสอบ' };
  const fileName = acc?.fileName || 'ใบตอบรับ';
  const isPdf = /\.pdf$/i.test(fileName);
  // หมายเหตุ: API ยังไม่ส่งขนาดไฟล์ และยังไม่มี endpoint ลบไฟล์ → ไม่แสดงขนาด/ปุ่มลบ
  const uploadedHtml = !hasFile ? '' : `
    <div class="acc-uploaded">
      <div class="acc-uploaded-head">
        <span class="acc-uploaded-title"><span class="material-icons">task_alt</span>เอกสารที่อัปโหลดแล้ว</span>
        ${acc.uploadedAt ? `<span class="acc-uploaded-time">อัปเดตล่าสุด: ${formatThaiDateTime(acc.uploadedAt)}</span>` : ''}
      </div>
      <div class="acc-file">
        <span class="acc-file-icon acc-file-icon--${isPdf ? 'pdf' : 'img'}"><span class="material-icons">${isPdf ? 'picture_as_pdf' : 'image'}</span></span>
        <div class="acc-file-info">
          <div class="acc-file-name-row">
            <span class="acc-file-name" title="${escapeStudentHtml(fileName)}">${escapeStudentHtml(fileName)}</span>
            <span class="acc-chip acc-chip--green"><span class="material-icons">check</span>อัปโหลดแล้ว</span>
          </div>
          <div class="acc-file-meta"><span class="acc-dot acc-dot--${reviewStatus.tone}"></span>${reviewStatus.text}</div>
        </div>
        <div class="acc-file-actions">
          <a class="acc-icon-btn" href="${escapeStudentHtml(acc.fileUrl)}" target="_blank" rel="noopener" title="ดูไฟล์" aria-label="ดูไฟล์"><span class="material-icons">visibility</span></a>
          ${!isFinalized && !course && !lock?.locked ? `<button type="button" class="acc-icon-btn" title="เปลี่ยนไฟล์" aria-label="เปลี่ยนไฟล์" onclick="document.getElementById('student-acceptance-file-input').click()"><span class="material-icons">sync</span></button>` : ''}
        </div>
      </div>
    </div>
  `;

  // ได้หนังสือส่งตัวแล้ว → บอกวิชาที่ต้องลงทะเบียนใน REG (SCRUM-179 · ประชุม 24 ธ.ค. 2569: มีคนลงผิดวิชาแล้วไม่จบ)
  const registerHint = acc?.dispatchLetterIssued
    ? `<div style="margin:12px 0; padding:9px 12px; border-radius:10px; background:#EEF2FF; border:1px solid #C7D2FE; font-size:14.5px; color:#312E81; display:flex; gap:8px; align-items:flex-start;">
        <span class="material-icons" style="font-size:18px;">school</span>
        <span>ลงทะเบียนใน REG ให้ตรงวิชา: <strong>วิชาฝึกงาน</strong> (ไม่ใช่วิชาสหกิจศึกษา) ลงผิดวิชาอาจไม่จบ</span>
      </div>`
    : '';

  container.innerHTML = `
    <div class="acc-card">
      <div class="acc-header">
        <div class="acc-header-text">
          <div class="acc-title">เอกสารราชการ &amp; อัปโหลดแบบตอบรับ/ปฏิเสธ การรับนิสิตฝึกงาน</div>
          <div class="acc-subtitle">ดาวน์โหลดหนังสือขอความอนุเคราะห์และแบบตอบรับเปล่าไปยื่นสถานประกอบการ และอัปโหลดใบตอบรับที่บริษัทกรอกกลับมา (PDF, JPG, PNG ไม่เกิน 10MB)</div>
        </div>
        <span class="acc-step-pill"><span class="acc-step-pill-dot"></span>ขั้นตอนที่ 3 จาก 3</span>
      </div>
      ${infoStrip}
      ${silentCompanyHtml(acc?.silentCompany)}
      ${stepsHtml}
      ${registerHint}
      ${uploadedHtml}
      ${pastLettersHtml}
    </div>
  `;
}

// เปิด/ปิด dropdown การ์ดเอกสารราชการใต้แถวบริษัท (ไม่ render ตารางใหม่)
window.toggleStudentAcceptanceCard = function() {
  acceptanceCardExpanded = !acceptanceCardExpanded;
  const row = document.getElementById('student-acceptance-expand-row');
  const btn = document.getElementById('student-acceptance-toggle');
  if (row) row.hidden = !acceptanceCardExpanded;
  if (btn) {
    btn.setAttribute('aria-expanded', String(acceptanceCardExpanded));
    btn.title = acceptanceCardExpanded ? 'ซ่อนเอกสารราชการ' : 'ดูเอกสารราชการและอัปโหลดใบตอบรับ';
    btn.closest('tr')?.classList.toggle('sub-row--expanded', acceptanceCardExpanded);
  }
};

// ตรวจไฟล์ฝั่ง client ให้ตรงกับกติกาเดิมของ server (multer: .pdf/.jpg/.jpeg/.png/.webp, ไม่เกิน 10MB)
function validateStudentAcceptanceFile(file) {
  const allowedExts = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
  const name = String(file?.name || '').toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  if (!allowedExts.includes(ext)) return 'รองรับเฉพาะไฟล์ PDF หรือรูปภาพ (JPG, PNG, WebP) เท่านั้น';
  if (file.size > 10 * 1024 * 1024) return 'ไฟล์มีขนาดเกิน 10MB กรุณาเลือกไฟล์ที่เล็กลง';
  return '';
}

function showStudentAcceptanceError(message) {
  const el = document.getElementById('student-acceptance-error');
  const zone = document.getElementById('student-acceptance-dropzone');
  if (zone) zone.classList.toggle('acc-dropzone--error', Boolean(message));
  if (!el) return;
  el.innerHTML = message ? `<span class="material-icons">error_outline</span>${escapeStudentHtml(message)}` : '';
  el.style.display = message ? 'flex' : 'none';
}

window.studentAcceptancePickFile = function(inputEl) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  const error = validateStudentAcceptanceFile(file);
  if (error) {
    showStudentAcceptanceError(error);
    inputEl.value = '';
    return;
  }
  showStudentAcceptanceError('');
  return window.uploadStudentAcceptanceForm(inputEl);
};

window.studentAcceptanceDragOver = function(e) {
  e.preventDefault();
  e.currentTarget.classList.add('acc-dropzone--over');
};

window.studentAcceptanceDragLeave = function(e) {
  if (e.currentTarget.contains(e.relatedTarget)) return;
  e.currentTarget.classList.remove('acc-dropzone--over');
};

window.studentAcceptanceDrop = function(e) {
  e.preventDefault();
  e.currentTarget.classList.remove('acc-dropzone--over');
  const files = e.dataTransfer?.files;
  const input = document.getElementById('student-acceptance-file-input');
  if (!files || files.length === 0 || !input) return;
  const dt = new DataTransfer();
  dt.items.add(files[0]);
  input.files = dt.files;
  window.studentAcceptancePickFile(input);
};

// batchId: ดาวน์โหลด "ฉบับก่อนหน้า" (เช่น หนังสือของบริษัทเดิมที่ปฏิเสธ) จากรายชื่อ ณ วันที่ออก
window.downloadStudentOfficialLetter = function(type, batchId) {
  const acc = currentAcceptanceData;
  const past = batchId ? (acc?.pastLetters || []).find(b => b.batchId === batchId) : null;
  if (batchId && past) {
    type = past.type;
  } else if (!acc || !acc.requestLetterIssued) {
    alert('ยังไม่มีการออกหนังสือขอความอนุเคราะห์จากเจ้าหน้าที่คณะ');
    return;
  }

  // หนังสือส่งตัวใช้รายชื่อของฉบับส่งตัว (นิสิตที่บริษัทตอบรับ) ไม่ใช่รายชื่อของหนังสือขอความอนุเคราะห์
  const listFromServer = past
    ? past.students
    : type === 'DISPATCH' && Array.isArray(acc.dispatchLetterStudents) && acc.dispatchLetterStudents.length > 0
    ? acc.dispatchLetterStudents
    : acc.letterStudents;
  const students = Array.isArray(listFromServer) && listFromServer.length > 0
    ? listFromServer
    : [{
        studentCode: document.getElementById('prof-studentCode')?.value || '-',
        nameTh: document.getElementById('prof-nameTh')?.value || '-',
        major: document.getElementById('prof-major')?.dataset.value || document.getElementById('prof-major')?.value || 'วิศวกรรมซอฟต์แวร์',
        position: document.getElementById('plc-position')?.value || 'นิสิตฝึกงาน',
        phone: document.getElementById('prof-phone')?.value || '-',
      }];

  const cfg = acc.academicConfig || {};
  const docNo = past
    ? past.docNo
    : type === 'DISPATCH'
    ? (acc.dispatchLetterDocNo || '')
    : (acc.requestLetterDocNo || '');
  const letterDate = past ? past.letterDate : type === 'DISPATCH' ? acc.dispatchLetterDate : acc.requestLetterDate;
  const signatureDataUrl = past
    ? (past.signatureSnapshot || '')
    : type === 'DISPATCH'
    ? (acc.dispatchLetterSignatureSnapshot || '')
    : (acc.requestLetterSignatureSnapshot || '');
  const targetCompName = past?.companyName || acc.companyName || (currentSubmissionsData[0]?.name) || 'สถานประกอบการ';
  // เรียน / ผู้ประสานงาน / ผู้ลงนาม (เซิร์ฟเวอร์ส่งค่า ณ วันที่ออกหนังสือมาให้)
  const header = (past ? past.header : type === 'DISPATCH' ? acc.dispatchLetterHeader : acc.requestLetterHeader) || {};
  // ชั้นปีของตัวเอง (ฉบับเก่าที่ไม่ได้เก็บชั้นปีไว้)
  const myCode = document.getElementById('prof-studentCode')?.value || '';
  const myYear = document.getElementById('prof-year')?.value || '';

  if (typeof window.buildOfficialLetterHtml !== 'function') {
    alert('โหลดแบบหนังสือไม่สำเร็จ กรุณารีเฟรชหน้า (Ctrl+F5) แล้วลองใหม่');
    return;
  }
  // แบบหนังสือกลาง: src/client/components/official_letter.ts (ฝั่งเจ้าหน้าที่ใช้แบบเดียวกัน)
  const letterHtml = window.buildOfficialLetterHtml({
    type,
    academicYear: cfg.currentAcademicYear || '', // หนังสือส่งตัว: "ประจำปีการศึกษา ..."
    docNo,
    letterDate: letterDate || '',
    companyName: targetCompName,
    recipientName: header.recipientName || '',
    recipientPosition: header.recipientPosition || '',
    instructors: header.instructors || [],
    signatoryName: cfg.deanSignatory || header.signatoryName || '',
    signatoryPosition: cfg.deanPosition || header.signatoryPosition || '',
    signatureDataUrl,
    officePhone: cfg.officePhone || '',
    students: students.map(s => ({ ...s, year: s.year || (s.studentCode === myCode ? myYear : '') })),
    // หน้า 2 "ปรับปรุงรายชื่อ ณ วันที่ ..." เมื่อเจ้าหน้าที่เพิ่มชื่อเข้าฉบับเดิม (SCRUM-171)
    revisedAt: past ? (past.revisedAt || '') : type === 'DISPATCH' ? (acc.dispatchLetterRevisedAt || '') : (acc.requestLetterRevisedAt || ''),
  });

  const win = window.open('', '_blank', 'width=920,height=800');
  if (!win) {
    alert('กรุณาอนุญาตให้เปิดหน้าต่างป๊อปอัป (Pop-up) เพื่อดาวน์โหลด/พิมพ์เอกสาร PDF');
    return;
  }

  win.document.write(`
    <!DOCTYPE html>
    <html lang="th">
      <head>
        <meta charset="utf-8" />
        <title>${escapeStudentHtml(letterFileTitle(type, targetCompName))}</title>
        <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;600;700;800&display=swap" rel="stylesheet" />
        <style>
          @page { size: A4 portrait; margin: 0; } /* ระยะขอบตามระเบียบสารบรรณอยู่ในแบบหนังสือแล้ว (แผ่น A4 เต็มแผ่น — official_letter.ts) */
          * { box-sizing: border-box; }
          body { font-family: 'Sarabun', sans-serif; padding: 24px 16px; color: #000; background: #F1F5F9; margin: 0; }
          .print-toolbar {
            max-width: 760px; margin: 0 auto 16px auto; background: #1E293B; color: white;
            padding: 10px 18px; border-radius: 10px; display: flex; justify-content: space-between; align-items: center; gap: 12px;
          }
          .print-sheet { width: 210mm; margin: 0 auto; }
          @media print {
            body { padding: 0; background: white; }
            .print-toolbar, .letter-preview-sep { display: none !important; }
            .official-letter-sheet { box-shadow: none !important; }
          }
        </style>
      </head>
      <body>
        <div class="print-toolbar">
          <div style="font-size:13.5px; font-weight:700;">
            ${type === 'DISPATCH' ? 'หนังสือส่งตัวนิสิตเข้าฝึกงาน' : 'หนังสือขอความอนุเคราะห์ฝึกงาน'} — เลขที่ ${escapeStudentHtml(docNo || '-')}
          </div>
          <button onclick="window.print()" style="background:#4F46E5; color:white; border:none; padding:7px 16px; border-radius:8px; font-family:inherit; font-size:13px; font-weight:700; cursor:pointer;">
            พิมพ์ / บันทึกเป็น PDF (Save as PDF)
          </button>
        </div>
        <div class="print-sheet">${letterHtml}</div>
      </body>
    </html>
  `);
  win.document.close();
};

window.uploadStudentAcceptanceForm = async function(inputEl) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  const btn = document.getElementById('student-acceptance-upload-btn');
  const prevText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'กำลังอัปโหลดและตรวจสอบ...';
  }
  try {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/api/student/acceptance-form', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (data.success) {
      alert('✅ ' + (data.message || 'อัปโหลดแบบตอบรับสำเร็จ'));
      await loadSubmissions();
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'อัปโหลดไม่สำเร็จ'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = prevText;
    }
    if (inputEl) inputEl.value = '';
  }
};

// status = WAIT_SCHEDULE / SCHEDULED (ต้องมี date YYYY-MM-DD) / PASSED / FAILED
window.updateSubmissionStatus = async function(companyId, status, date, time) {
  try {
    const res = await fetch(`/api/student/submissions/${companyId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interview: status, date, time })
    });
    const data = await res.json();
    if (data.success) {
      // อัปเดตข้อมูลในแคชแล้วเช็คเงื่อนไขปลดล็อกทันที
      const target = currentSubmissionsData.find(c => c.id === companyId);
      if (target) {
        target.submission = data.submission || target.submission;
        target.interview = data.interview || target.interview;
      }
      checkPlacementUnlock();
    } else {
      alert('อัปเดตสถานะไม่สำเร็จ: ' + (data.message || 'เกิดข้อผิดพลาด'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  } finally {
    // วาดตารางใหม่ (สำเร็จ = ย้ายแถว/อัปเดตสรุป, ไม่สำเร็จ = คืนค่าเดิม)
    renderSubmissionTables();
  }
};

// =========================================================================
// 🎯 ฟังก์ชันตรวจสอบเงื่อนไขเพื่อซ่อน/ปลดล็อก
// 1. ปลดล็อกส่วนที่ 4 & 5 (Checklist และ สถานะการยื่น) เมื่อ ชั่วโมงอบรมครบ & CV ผ่าน
// =========================================================================
function checkPlacementUnlock() {
  const checklistSection = document.getElementById('checklist-section');
  const submissionSection = document.getElementById('submission-section');
  const checklistLockedCard = document.getElementById('checklist-locked-card');

  // 1. เงื่อนไข CV: อัปโหลดแล้ว (อาจารย์คอมเมนต์อย่างเดียว ไม่อนุมัติ)
  // CV: อัปโหลดแล้วพอ (อาจารย์คอมเมนต์อย่างเดียว ไม่อนุมัติ) — ชื่อตัวแปรเดิมคงไว้
  const isCvApproved = Boolean(currentCvData && currentCvData.fileUrl);

  // 2. เงื่อนไข ชั่วโมงอบรม: ที่ผ่านแล้ว Soft 12 · Hard 12 · Soft ของคณะ 6 (รวม 30 ชม.)
  const REQ = window.TrainingRules.REQUIRED;
  const approvedHours = window.TrainingRules.sum(currentTrainingsData);
  const approvedSoftHours = approvedHours.soft;
  const approvedHardHours = approvedHours.hard;
  const approvedFacultyHardHours = approvedHours.facultyHard;

  const isTrainingComplete = window.TrainingRules.isComplete(approvedHours);

  // -----------------------------------------------------------------------
  // 🔒 1. ตรวจสอบการปลดล็อก ส่วนที่ 4 (Checklist) และ ส่วนที่ 5 (สถานะการยื่น)
  // -----------------------------------------------------------------------
  // CV และชั่วโมงอบรมไม่ล็อก Checklist แล้ว (CV: ผู้ใช้ 22 ธ.ค. 2569 · ชั่วโมง: มติ 2 ธ.ค. 2569) — แสดงสถานะอย่างเดียว
  // ด่านที่เหลือ = UP23 (ล็อก Checklist ใบแรก — status_all_tabs.ts)
  const isChecklistUnlocked = true;

  // สถานะ Checklist / การยื่น (ส่งต่อให้ sidebar)
  // ยื่นหลายบริษัทแต่ยังไม่เลือกบริษัทที่ยื่นจริง → ยังไม่เข้าขั้นถัดไป
  // นับเฉพาะ Checklist ฝึกงาน (Checklist สหกิจเดินต่อในแท็บสหกิจ · SCRUM-173)
  const isChecklistApproved = currentCompaniesData.some(c => c.checklistStatus === 'APPROVED' && c.programType !== 'COOP') && !currentCompanyMeta.needsChoice;
  // แท็บ "สถานะการยื่น" เปิดเมื่อนิสิตเลือกบริษัทที่ยื่นจริงแล้ว (ยื่นบริษัทเดียว = เปิดเมื่ออาจารย์อนุมัติ Checklist)
  // currentSubmissionsData = บริษัทที่ยื่นจริงและอนุมัติแล้วจาก GET /submissions · ออกหนังสือแล้ว = ไม่ล็อกย้อนหลัง
  // isChecklistApproved = เงื่อนไขเดียวกันจาก GET /companies → โหลดสถานะการยื่นไม่สำเร็จก็ไม่ล็อกผิด
  const submissionLockReason = isChecklistApproved || currentSubmissionsData.length > 0 || currentAcceptanceData?.requestLetterIssued
    ? ''
    : currentCompanyMeta.needsChoice && currentCompaniesData.some(c => c.checklistStatus === 'APPROVED' && c.programType !== 'COOP')
      ? 'ยังไม่ได้เลือกบริษัทที่ยื่นจริง'
      : 'Checklist ฝึกงานยังไม่ผ่านการอนุมัติ';
  const isInterviewPassed = currentSubmissionsData.some(
    comp => getSubmissionStatus(comp) === 'PASSED'
  );
  const isAcceptanceFinalized = currentAcceptanceData?.status === 'ACCEPTED';

  // อัปเดต UI ใน Card ปลดล็อกส่วนที่ 4 & 5 (checklist-locked-card)
  updateRequirementCard(
    'step-req-training',
    isTrainingComplete,
    '1. ชั่วโมงการอบรม',
    window.TrainingRules.text(approvedHours) + (isTrainingComplete ? ' (ผ่านครบ)' : '')
  );

  const cvStatusDesc = !isCvApproved
    ? 'ยังไม่ได้อัปโหลด CV'
    : `✓ อัปโหลดแล้ว (${currentCvData.stateLabel || 'รอคอมเมนต์'})`;
  updateRequirementCard('step-req-cv', isCvApproved, '2. Resume (CV)', cvStatusDesc);

  if (isChecklistUnlocked) {
    // ปลดล็อกให้แสดงส่วนที่ 4 & 5
    if (checklistLockedCard) checklistLockedCard.style.display = 'none';
    if (checklistSection) checklistSection.style.display = 'block';
    if (submissionSection) submissionSection.style.display = 'block';

  } else {
    // ถ้ายังไม่ผ่านชั่วโมงการอบรม หรือยังไม่อัปโหลด CV -> ซ่อนส่วนที่ 4, 5
    if (checklistLockedCard) checklistLockedCard.style.display = 'block';
    if (checklistSection) checklistSection.style.display = 'none';
    if (submissionSection) submissionSection.style.display = 'none';

  }

  // ส่งสถานะเงื่อนไขชุดเดียวกันนี้ให้ sidebar (status_all_tabs.js) ใช้แสดงเมนู/badge
  // ไม่มีการคำนวณเงื่อนไขปลดล็อกซ้ำในฝั่ง sidebar
  window.dispatchEvent(new CustomEvent('status-all:unlock-state', {
    detail: {
      ready: statusAllDataReady,
      cvHasFile: Boolean(currentCvData && currentCvData.fileUrl),
      cvStatus: currentCvData ? currentCvData.state || null : null,
      isCvApproved: Boolean(isCvApproved),
      cvUnseenComments: currentCvData ? currentCvData.unseenComments || 0 : 0,
      approvedSoftHours,
      approvedHardHours,
      approvedFacultyHardHours,
      requiredSoftHours: REQ.SOFT,
      requiredHardHours: REQ.HARD,
      requiredFacultyHardHours: REQ.FACULTY_HARD,
      pendingTrainingCount: currentTrainingsData.filter(t => t.status !== 'APPROVED' && t.status !== 'REJECTED').length,
      isTrainingComplete,
      isChecklistUnlocked: Boolean(isChecklistUnlocked),
      companyCount: currentCompaniesData.length,
      isChecklistApproved,
      hasPendingChecklist: currentCompaniesData.some(c => c.checklistStatus !== 'APPROVED' && c.checklistStatus !== 'REJECTED'),
      submissionCount: currentSubmissionsData.length,
      submissionLockReason,
      isInterviewPassed,
      isAcceptanceFinalized,
    },
  }));
}

// Helper อัปเดตสถานะและไอคอนในกล่อง Requirements Card
function updateRequirementCard(containerId, isDone, title, desc) {
  const container = document.getElementById(containerId);
  const icon = document.getElementById(`${containerId}-icon`);
  const descEl = document.getElementById(`${containerId}-desc`);

  if (!container) return;

  if (isDone) {
    container.style.borderColor = '#86efac';
    container.style.backgroundColor = '#f0fdf4';
    if (icon) {
      icon.textContent = 'check_circle';
      icon.style.color = '#16a34a';
    }
    if (descEl) {
      descEl.textContent = desc;
      descEl.style.color = '#15803d';
      descEl.style.fontWeight = '500';
    }
  } else {
    container.style.borderColor = '#e2e8f0';
    container.style.backgroundColor = '#ffffff';
    if (icon) {
      icon.textContent = 'hourglass_empty';
      icon.style.color = '#94a3b8';
    }
    if (descEl) {
      descEl.textContent = desc;
      descEl.style.color = '#64748b';
      descEl.style.fontWeight = 'normal';
    }
  }
}

// ดึงอาจารย์ที่ปรึกษาล่าสุด (เจ้าหน้าที่อาจเพิ่งกำหนดให้) มาแสดง
async function reloadAdvisorOnly() {
  try {
    const res = await fetch('/api/student/profile');
    const data = await res.json();
    if (data.success && data.student) {
      const s = data.student;
      currentStudentAdvisor = s.advisor || null;
      showAssignedAdvisors(s.advisors);
    }
  } catch (err) {
    console.error('Reload advisor error:', err);
  }
}

// เริ่มโหลดข้อมูลเมื่อเข้าหน้าเว็บ
initPage();

// ⚡ เมื่อมีสัญญาณ Real-time จาก Socket.io ให้อัปเดตตาราง, สถานะ และอาจารย์ที่ปรึกษาทันที
window.addEventListener('app:data-updated', () => {
  reloadAdvisorOnly();
  loadTrainings();
  loadCv();
  loadCompanies();
  loadSubmissions();
});
