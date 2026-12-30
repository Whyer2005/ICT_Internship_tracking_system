// @ts-nocheck
// admin_student_detail.js — หน้าดูข้อมูลนิสิตรายบุคคลสำหรับ Admin
// ดึงข้อมูลจาก /api/admin/students/:studentId แล้ว render ทั้ง 7 section

// ชื่อเต็ม "หลักสูตร... สาขาวิชา..." จาก <script id="ict-majors-data"> (ต้นทาง: src/utils/majors.ts)
function ictMajorFullName(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return '-';
  let majors = [];
  try {
    const el = document.getElementById('ict-majors-data');
    majors = el ? JSON.parse(el.textContent || '[]') : [];
  } catch (e) {
    majors = [];
  }
  const found = majors.find((m) => m.code.toLowerCase() === v)
    || majors.find((m) => m.keywords.some((k) => v.includes(k.toLowerCase())));
  return found ? found.fullName : raw;
}

const urlParams = new URLSearchParams(window.location.search);
const studentId = urlParams.get('id');

if (!studentId) {
  const nameEl = document.getElementById('sd-side-name');
  if (nameEl) nameEl.textContent = 'ไม่พบ ID นิสิต';
}

let currentUserRole = null;
let currentActiveRole = null;
let isActingAsCourseAdmin = false;
let isActingAsAdvisor = false;
let isActingAsStaff = false;
let currentUserFlags = { isAdvisor: false, isCourseAdmin: false, isStaff: false, isSupervisor: false };

async function initStudentDetail() {
  if (!studentId) return;

  try {
    const meRes = await fetch('/auth/me');
    const meData = await meRes.json();
    if (meData.authenticated) {
      currentUserRole = meData.user.role;
      currentUserFlags = { isAdvisor: Boolean(meData.user.isAdvisor || meData.user.role === 'ADVISOR'), isCourseAdmin: Boolean(meData.user.isCourseAdmin || meData.user.role === 'ADMIN'), isStaff: Boolean(meData.user.isStaff || meData.user.role === 'STAFF'), isSupervisor: Boolean(meData.user.isSupervisor) };
      
      const activeRole = meData.user.activeRole || meData.user.role;
      const activeRoleMode = meData.user.activeRoleMode || activeRole;
      currentActiveRole = activeRole;

      // ตรวจสอบบทบาทที่กำลังใช้งานอยู่จริง (Active Role Mode) เพื่อไม่ให้สิทธิ์ข้ามกัน
      isActingAsCourseAdmin = Boolean(
        activeRole === 'COURSE_ADMIN' ||
        activeRole === 'ADMIN' ||
        activeRoleMode === 'COURSE_INSTRUCTOR'
      );
      isActingAsAdvisor = Boolean(
        activeRole === 'ADVISOR' ||
        activeRoleMode === 'ADVISOR'
      );
      isActingAsStaff = Boolean(
        activeRole === 'STAFF' ||
        activeRoleMode === 'FACULTY_STAFF'
      );
    }

    const res = await fetch(`/api/admin/students/${studentId}`);
    const data = await res.json();
    if (!data.success) {
      const nameEl = document.getElementById('sd-side-name');
      if (nameEl) nameEl.textContent = 'ไม่พบข้อมูลนิสิต';
      return;
    }

    renderProfile(data.student);
    renderCurriculumCheck(data.curriculumCheck);
    renderProfileEditHistory(data.profileEditHistory);
    renderStaffFill(data.staffFillLogs);
    renderNotInterning(data);
    renderTrainings(data.trainings, data.trainingSummary);
    renderCv(data.cv, data.cvComments, data.canCommentCv);
    renderCompanies(data.companies, data.acceptanceWorkflow);
    renderSubmissions(data.companies, data.acceptanceWorkflow);
    renderPlacement(data.placement, data);
    canRecordAcceptance = Boolean(isActingAsCourseAdmin && data.courseAcceptance?.canRecord);
    renderAcceptanceFormReview(data.acceptanceWorkflow);
    renderDocumentSummary(data);
    renderCoopSummary(data.coop);
    applyStudentPathLayout(data);
    updateDetailNav(data);
    loadCohortInfo(studentId);

    // Multi-round history (SCRUM-73)
    const roundSection = document.getElementById('admin-round-history-section');
    if (roundSection && data.roundInfo) {
      if (data.roundInfo.currentRound >= 2 || (data.roundInfo.historyRounds && data.roundInfo.historyRounds.length > 0)) {
        roundSection.style.display = 'block';
        const r1 = data.roundInfo.historyRounds && data.roundInfo.historyRounds[0];
        if (r1) {
          const badgeEl = document.getElementById('admin-r1-term-badge');
          const compNameEl = document.getElementById('admin-r1-comp-name');
          const compPosEl = document.getElementById('admin-r1-comp-pos');
          const compAddrEl = document.getElementById('admin-r1-comp-addr');
          const compContactEl = document.getElementById('admin-r1-comp-contact');
          const checklistBadgeEl = document.getElementById('admin-r1-checklist-badge');
          const acceptanceInfoEl = document.getElementById('admin-r1-acceptance-info');
          const docsListEl = document.getElementById('admin-r1-docs-list');

          if (badgeEl) badgeEl.textContent = `รอบ 1 (${r1.term || '-'})`;
          if (compNameEl) compNameEl.textContent = r1.companyName || '-';
          if (compPosEl) compPosEl.textContent = r1.position || '-';
          if (compAddrEl) compAddrEl.textContent = `${r1.companyAddress || '-'} ${r1.province && r1.province !== '-' ? '(' + r1.province + ')' : ''}`;
          if (compContactEl) compContactEl.textContent = `${r1.phone || '-'} / ${r1.email || '-'}`;
          // รอบ 1 เป็นสหกิจ (programType = COOP): ไม่มี Checklist — แสดงสถานะสหกิจแทน
          const r1Coop = r1.programType === 'COOP';
          if (checklistBadgeEl) checklistBadgeEl.textContent = r1Coop ? 'สหกิจศึกษา (ไม่ใช้ Checklist)' : r1.checklistStatus === 'APPROVED' ? 'ผ่านครบทุกขั้นตอน' : (r1.checklistStatus || 'ผ่าน');
          if (acceptanceInfoEl) acceptanceInfoEl.textContent = r1Coop ? (r1.coopStatusLabel || 'ผ่านการคัดเลือก') : r1.companyResponseStatus === 'ACCEPTED' ? 'ตอบรับเข้าฝึกงานเรียบร้อย' : (r1.companyResponseStatus || 'ตอบรับแล้ว');

          if (docsListEl) {
            const docs = [];
            if (r1.requestLetterIssued) {
              docs.push(`📄 หนังสือขอความอนุเคราะห์ (${r1.requestLetterDocNo ? 'เลขที่: ' + r1.requestLetterDocNo : 'ออกหนังสือแล้ว'})`);
            }
            if (r1.companyResponseFileUrl) {
              docs.push(`📄 แบบตอบรับ: <a href="${r1.companyResponseFileUrl}" target="_blank" class="text-blue-600 underline font-semibold">${r1.companyResponseFileName || 'เปิดดูแบบตอบรับ'}</a>`);
            }
            if (r1.dispatchLetterIssued) {
              docs.push(`📄 หนังสือส่งตัว (${r1.dispatchLetterDocNo ? 'เลขที่: ' + r1.dispatchLetterDocNo : 'ออกหนังสือแล้ว'})`);
            }
            if (docs.length > 0) {
              docsListEl.innerHTML = docs.map(d => `<div class="text-xs text-gray-700 bg-white p-1.5 rounded border border-gray-200">${d}</div>`).join('');
            } else {
              docsListEl.innerHTML = '<span class="text-gray-400 italic">ไม่มีไฟล์แนบประวัติ</span>';
            }
          }
        }
      } else {
        roundSection.style.display = 'none';
      }
    }

  } catch (err) {
    console.error('Load student detail error:', err);
  }
}

// ==========================================
// 1. ข้อมูลส่วนตัว (อ่านอย่างเดียว)
// ==========================================
// =====================================================================
// รุ่น / รอบออกฝึก / ตกค้าง (RETEST) — พี่จอม (Staff) หรือ Admin ตั้ง RETEST รายคนได้
// =====================================================================
/** "2026-11-02" -> "2 พ.ย. 2569" (ว่าง = "-") */
function fmtWindowDate(ymd) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '-';
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${parseInt(m[3], 10)} ${months[parseInt(m[2], 10) - 1]} ${parseInt(m[1], 10) + 543}`;
}

async function loadCohortInfo(studentId) {
  const section = document.getElementById('internship-cohort-section');
  const body = document.getElementById('internship-cohort-body');
  if (!section || !body) return;
  try {
    const res = await fetch(`/api/admin/super-admin/students/${studentId}/cohort-info`);
    const info = await res.json();
    if (!info.success) return;
    section.style.display = 'block';

    const canEdit = Boolean(isActingAsStaff || isActingAsCourseAdmin);
    const isRetest = info.internshipType === 'RETEST';
    const item = (label, value) => `
      <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; padding:10px 12px;">
        <div style="font-size:11px; font-weight:700; color:#64748B;">${label}</div>
        <div style="font-size:13.5px; font-weight:700; color:#1E1B4B; margin-top:2px;">${value}</div>
      </div>`;

    const cohortText = info.cohortCode
      ? `รหัส ${info.cohortCode}${info.classYear ? ` · ปี ${info.classYear}` : ''}${info.cohortStatus === 'ARCHIVED' ? ` (ปิดรุ่นแล้ว${info.cohortAcademicYear ? ` · ปีการศึกษา ${info.cohortAcademicYear}` : ''})` :(info.cohortStatus ? '' : ' (ยังไม่มีในระบบ)')}`
      : '-';
    const w = info.window;
    // วันเริ่ม/สิ้นสุดฝึกงาน (ตามรอบออกฝึกที่เจ้าหน้าที่กำหนด) → ช่องในการ์ดข้อมูลการฝึกงาน
    const startEl = document.getElementById('d-internship-start');
    const endEl = document.getElementById('d-internship-end');
    if (startEl) startEl.value = w && w.internStartDate ? fmtWindowDate(w.internStartDate) : '';
    if (endEl) endEl.value = w && w.internEndDate ? fmtWindowDate(w.internEndDate) : '';
    // ช่วงเวลาฝึกงานในการ์ดสถานประกอบการ → วาดการ์ดซ้ำเมื่อได้วันที่
    cohortWindowDates = w && w.internStartDate && w.internEndDate ? { start: w.internStartDate, end: w.internEndDate } : null;
    if (lastPlacementArgs) renderPlacement(...lastPlacementArgs);
    const windowText = w
      ? `${w.term}${w.termType === 'SUMMER' ? ' (Summer)' : ''}${w.cohortCode !== info.cohortCode ? ` · รอบของรุ่น ${w.cohortCode}` : ''}
         <span style="font-size:11.5px; font-weight:600; color:#4338CA;"> — ${w.statusLabel}</span>
         ${w.internStartDate || w.internEndDate ? `<div style="font-size:11.5px; font-weight:600; color:#475569; margin-top:2px;">ฝึก ${fmtWindowDate(w.internStartDate)} – ${fmtWindowDate(w.internEndDate)}</div>` : ''}`
      : '<span style="color:#94A3B8; font-weight:600;">ยังไม่ได้ผูกรอบ (ผูกอัตโนมัติตอนยื่น Checklist)</span>';
    const typeText = isRetest
      ? '<span style="color:#B45309;">⚠ ตกค้าง (RETEST)</span>'
      : (info.isStraggler ? '<span style="color:#B45309;">ตกค้าง (รุ่นถูกปิด/ไม่มีในระบบ)</span>' : 'ปกติ (NEW)');

    body.innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:10px;">
        ${item('รุ่น', cohortText)}
        ${item('รอบออกฝึก', windowText)}
        ${item('ประเภทการฝึก', typeText)}
      </div>
      ${canEdit ? `
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-top:12px; padding:10px 12px; background:${isRetest ? '#FFFBEB' : '#F8FAFC'}; border:1px solid ${isRetest ? '#FCD34D' : '#E2E8F0'}; border-radius:10px;">
          <div style="font-size:12px; color:#475569;">
            ${isRetest
              ? 'นิสิตคนนี้ยื่นรอบออกฝึกที่เปิดอยู่ของรุ่นถัดไปได้ (ยังอยู่ในรุ่นเดิม)'
              : 'ตั้งเป็น "ตกค้าง" เพื่อให้นิสิตเลือกยื่นรอบออกฝึกของรุ่นถัดไปได้ (เช่น ฝึกรอบแรกไม่ผ่าน)'}
          </div>
          <button type="button" onclick="window.setStudentInternshipType(${studentId}, '${isRetest ? 'NEW' : 'RETEST'}')"
            style="border:none; border-radius:8px; padding:7px 14px; font-size:12.5px; font-weight:700; cursor:pointer; color:white; background:${isRetest ? '#475569' : '#D97706'};">
            ${isRetest ? '↩ ยกเลิกสถานะตกค้าง' : '⚠ ตั้งเป็นตกค้าง (RETEST)'}
          </button>
        </div>` : ''}
    `;
  } catch (err) {
    console.error('loadCohortInfo error:', err);
  }
}

window.setStudentInternshipType = async function(studentId, internshipType) {
  const msg = internshipType === 'RETEST'
    ? 'ยืนยันตั้งนิสิตคนนี้เป็น "ตกค้าง (RETEST)" หรือไม่?\n\n* นิสิตจะเลือกยื่นรอบออกฝึกที่เปิดอยู่ของรุ่นถัดไปได้'
    : 'ยืนยันยกเลิกสถานะ "ตกค้าง" ของนิสิตคนนี้หรือไม่?';
  if (!confirm(msg)) return;
  try {
    const res = await fetch(`/api/admin/super-admin/students/${studentId}/internship-type`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ internshipType }),
    });
    const data = await res.json();
    alert((data.success ? '✅ ' : 'เกิดข้อผิดพลาด: ') + (data.message || ''));
    if (data.success) loadCohortInfo(studentId);
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// =====================================================================
// สถานะการออกฝึก: "ยังไม่ไปฝึกงาน" รอบนี้ (BR-58 · src/utils/notInterning.ts)
// อาจารย์ประจำวิชา (เฉพาะสาขาตน) ตั้ง/ยกเลิกได้ — อาจารย์ที่ปรึกษา / เจ้าหน้าที่ดูอย่างเดียว
// =====================================================================
let niStudentLabel = '';

// เจ้าหน้าที่กรอกแทนนิสิต (SCRUM-189): ปุ่มเฉพาะบทบาทเจ้าหน้าที่ + ประวัติให้ทุกบทบาทที่เปิดหน้านี้เห็น
function renderStaffFill(logs) {
  const btn = document.getElementById('sd-staff-fill');
  if (btn) btn.style.display = isActingAsStaff ? 'flex' : 'none';
  const box = document.getElementById('sd-staff-fill-log');
  if (!box) return;
  const list = Array.isArray(logs) ? logs : [];
  box.style.display = list.length ? 'block' : 'none';
  if (!list.length) return;
  const label = { CHECKLIST: 'Checklist', ACCEPTANCE: 'แบบตอบรับ' };
  const day = (v) => new Date(v).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  box.innerHTML = `<strong>เจ้าหน้าที่กรอกแทนนิสิต ${list.length} ครั้ง</strong>
    <ul style="margin:4px 0 0; padding-left:20px;">${list.map((l) => `<li>${niEsc(label[l.action] || l.action)}: ${niEsc(l.detail)}
      <div style="font-size:13px;">นิสิตมายื่น ${day(l.effectiveDate)} · บันทึก ${day(l.createdAt)} โดย ${niEsc(l.filledBy)} · เหตุผล: ${niEsc(l.reason)}</div></li>`).join('')}</ul>`;
}

function niEsc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function niDateText(v) {
  const d = v ? new Date(v) : null;
  return d && !isNaN(d.getTime()) ? d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}

function renderNotInterning(data) {
  const ni = data.notInterning || {};
  const s = data.student || {};
  niStudentLabel = [s.studentCode, s.nameTh].filter(Boolean).join(' ');

  const badge = document.getElementById('student-not-interning-badge');
  if (badge) {
    badge.style.display = ni.active ? 'block' : 'none';
    badge.title = ni.active && ni.reason ? `เหตุผล: ${ni.reason}` : '';
  }

  const section = document.getElementById('not-interning-section');
  const body = document.getElementById('not-interning-body');
  if (!section || !body) return;
  // ตั้ง/ยกเลิกได้เมื่อ server อนุญาต (อาจารย์ประจำวิชา + สาขาตรง) และกำลังใช้บทบาทอาจารย์ประจำวิชาอยู่
  const canEdit = Boolean(ni.canEdit && isActingAsCourseAdmin);
  const hasHistory = Boolean(!ni.active && ni.reason);
  if (!ni.active && !canEdit && !hasHistory) {
    section.style.display = 'none';
    return;
  }
  section.style.display = 'block';
  const when = niDateText(ni.at);
  const btnStyle = (bg) => `border:none; border-radius:8px; padding:7px 14px; font-size:12.5px; font-weight:700; cursor:pointer; color:#FFFFFF; background:${bg}; white-space:nowrap;`;

  if (ni.active) {
    body.innerHTML = `
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; padding:12px 14px; background:#FFF7ED; border:1px solid #FED7AA; border-radius:10px;">
        <div style="min-width:0; flex:1;">
          <div style="font-size:14px; font-weight:800; color:#C2410C;">ยังไม่ไปฝึกงานรอบนี้</div>
          <div style="font-size:13px; color:#7C2D12; margin-top:4px;"><b>เหตุผล:</b> ${niEsc(ni.reason || '-')}</div>
          <div style="font-size:11.5px; color:#9A3412; margin-top:2px;">ตั้งโดย ${niEsc(ni.by || 'อาจารย์ประจำวิชา')}${when ? ` · ${when}` : ''}</div>
          <div style="font-size:11.5px; color:#64748B; margin-top:6px;">ระหว่างนี้นิสิตยื่น Checklist และสมัครสหกิจไม่ได้ แต่ยังสะสมชั่วโมงอบรมและแก้ CV ได้ · ปิดรุ่นแล้วระบบตั้งเป็น "ตกค้าง" ให้อัตโนมัติ</div>
        </div>
        ${canEdit ? `<button type="button" onclick="window.clearNotInterning()" style="${btnStyle('#475569')}">↩ ยกเลิก — กลับมาฝึกตามปกติ</button>` : ''}
      </div>`;
    return;
  }

  const notes = [];
  if (hasHistory) notes.push(`<div style="font-size:11.5px; color:#64748B; margin-top:2px;">ประวัติ: เคยตั้งเป็นยังไม่ไปฝึกงาน (${niEsc(ni.reason)})${when ? ` · ${when}` : ''} — ระบบเปลี่ยนเป็นตกค้างตอนปิดรุ่น</div>`);
  if (canEdit && ni.blockedReason) notes.push(`<div style="font-size:11.5px; color:#B45309; margin-top:2px;">${niEsc(ni.blockedReason)}</div>`);
  if (canEdit && !ni.blockedReason) notes.push('<div style="font-size:11.5px; color:#64748B; margin-top:2px;">ถ้านิสิตไม่ออกฝึกรอบนี้ (เช่น ติด F ต้องลงเรียนซ้ำ) ตั้งสถานะพร้อมเหตุผลได้</div>');
  body.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; padding:10px 12px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px;">
      <div style="min-width:0; flex:1; font-size:12.5px; color:#475569;">
        <b style="color:#166534;">ออกฝึกตามปกติ</b>
        ${notes.join('')}
      </div>
      ${canEdit && !ni.blockedReason ? `<button type="button" onclick="window.openNotInterningModal()" style="${btnStyle('#C2410C')}">ตั้งเป็นยังไม่ไปฝึกงาน</button>` : ''}
    </div>`;
}

async function reloadNotInterning() {
  try {
    const res = await fetch(`/api/admin/students/${studentId}`);
    const data = await res.json();
    if (data.success) {
      renderNotInterning(data);
      updateDetailNav(data);
    }
  } catch (err) {
    console.error('reloadNotInterning error:', err);
  }
}

// เลือกเหตุผล "ติด F / ต้องลงเรียนซ้ำ" → เติมรายวิชาที่นิสิตแจ้งใน UP23 (รอบปัจจุบัน) ลงช่องรายละเอียดให้ (แก้ได้)
let niAutoFillText = '';
function sdUp23CoursesText() {
  const cur = sdCurriculumCheck && sdCurriculumCheck.current;
  const courses = cur && cur.hasFailed ? (cur.failedCourses || []) : [];
  if (!courses.length) return '';
  const MAX = 300;
  const parts = [];
  let text = 'จาก UP23: ';
  for (let i = 0; i < courses.length; i++) {
    const c = courses[i];
    const item = `${c.code} ${c.name} (${SD_UP23_GRADE_LABEL[c.grade] || c.grade}, ${c.term})`;
    const rest = courses.length - i - 1;
    const tail = rest > 0 ? ` และอีก ${rest} วิชา` : '';
    const next = text + (parts.length ? ', ' : '') + item;
    if ((next + tail).length > MAX) {
      // วิชาแรกยาวเกินเอง → ตัดชื่อวิชาให้พอดี · ไม่งั้นหยุดที่วิชาก่อนหน้า แล้วบอกจำนวนที่เหลือ
      if (!parts.length) return `${next.slice(0, MAX - tail.length - 1)}…${tail}`;
      return `${text} และอีก ${courses.length - parts.length} วิชา`;
    }
    parts.push(item);
    text = next;
  }
  return text.slice(0, MAX);
}

window.updateNiDetailHint = function() {
  const code = document.getElementById('ni-reason-code')?.value;
  const hint = document.getElementById('ni-detail-hint');
  const detail = document.getElementById('ni-reason-detail');
  let filled = false;
  if (detail) {
    const current = detail.value.trim();
    if (code === 'FAILED_COURSE') {
      const text = sdUp23CoursesText();
      if (text && (!current || current === niAutoFillText)) {
        detail.value = text;
        niAutoFillText = text;
        filled = true;
      }
    } else if (niAutoFillText && current === niAutoFillText) {
      // เปลี่ยนไปเหตุผลอื่น → เอาข้อความที่เติมให้อัตโนมัติออก (ข้อความที่อาจารย์พิมพ์เองไม่แตะ)
      detail.value = '';
    }
  }
  if (hint) {
    hint.textContent = filled ? '· เติมรายวิชาจาก UP23 แล้ว (แก้ไขได้)' : '';
  }
};

function niShowError(text) {
  const el = document.getElementById('ni-modal-error');
  if (!el) return;
  el.textContent = text || '';
  el.style.display = text ? 'block' : 'none';
}

window.openNotInterningModal = function() {
  const modal = document.getElementById('not-interning-modal');
  if (!modal) return;
  const code = document.getElementById('ni-reason-code');
  const detail = document.getElementById('ni-reason-detail');
  if (code) code.value = '';
  if (detail) detail.value = '';
  niAutoFillText = '';
  const who = document.getElementById('ni-modal-student');
  if (who) who.textContent = niStudentLabel;
  niShowError('');
  window.updateNiDetailHint();
  modal.style.display = 'flex';
};

window.closeNotInterningModal = function() {
  const modal = document.getElementById('not-interning-modal');
  if (modal) modal.style.display = 'none';
};

window.saveNotInterning = async function() {
  const reasonCode = document.getElementById('ni-reason-code')?.value || '';
  const reasonDetail = (document.getElementById('ni-reason-detail')?.value || '').trim();
  if (!reasonCode) return niShowError('กรุณาเลือกเหตุผล');
  if (!reasonDetail) return niShowError('กรุณาระบุรายละเอียดเหตุผล');
  const btn = document.getElementById('ni-save-btn');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(`/api/admin/students/${studentId}/not-interning`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notInterning: true, reasonCode, reasonDetail }),
    });
    const data = await res.json();
    if (!data.success) return niShowError(data.message || 'บันทึกไม่สำเร็จ');
    window.closeNotInterningModal();
    alert(`✅ ${data.message}`);
    reloadNotInterning();
  } catch (err) {
    console.error(err);
    niShowError('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.clearNotInterning = async function() {
  if (!confirm('ยืนยันยกเลิกสถานะ "ยังไม่ไปฝึกงาน" หรือไม่?\n\n* นิสิตจะกลับมายื่น Checklist / สมัครสหกิจในรอบนี้ได้ตามปกติ')) return;
  try {
    const res = await fetch(`/api/admin/students/${studentId}/not-interning`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notInterning: false }),
    });
    const data = await res.json();
    alert((data.success ? '✅ ' : 'เกิดข้อผิดพลาด: ') + (data.message || ''));
    if (data.success) reloadNotInterning();
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// ตรวจสอบโครงสร้างหลักสูตร (UP23) ที่นิสิตตรวจเอง (SCRUM-159 / 160)
// ติดวิชา: อาจารย์ที่ปรึกษาของนิสิตอนุญาตให้ทำต่อ / เปิดให้แก้ได้ (cc.canManage) · อาจารย์ประจำวิชา / เจ้าหน้าที่ ดูอย่างเดียว
// cc = { round, current, history, canManage, hasAdvisor, editLocked } จาก curriculumCheckDetail (src/utils/curriculumCheckDb.ts)
const SD_UP23_GRADE_LABEL = { F: 'F', W: 'W', I: 'I', U: 'U', NOT_REGISTERED: 'ยังไม่ได้ลงทะเบียน' };
function sdUp23Esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function sdUp23CheckHtml(c) {
  const file = c.fileUrl
    ? `<a href="${sdUp23Esc(c.fileUrl)}" target="_blank" rel="noopener noreferrer" style="color:#1541D2; font-weight:600;">${sdUp23Esc(c.fileName || 'ไฟล์ UP23')}</a>`
    : '<span style="color:#94A3B8;">ไม่มีไฟล์ (บันทึกก่อนระบบบังคับแนบ)</span>';
  if (!c.hasFailed) {
    return `<div style="color:#166534;">✓ ไม่มีวิชาติด · หลักฐาน: ${file}</div>`;
  }
  // ภาคเรียนเก็บรวมเป็น "1/2568" (3 = ภาคฤดูร้อน) → แสดงแยก 2 คอลัมน์
  const termCells = (term) => {
    const [semester = '', year = ''] = String(term || '').split('/');
    return [semester === '3' ? 'ฤดูร้อน' : semester || '-', year || '-']
      .map((v) => `<td style="padding:5px 8px; color:#475569; white-space:nowrap;">${sdUp23Esc(v)}</td>`).join('');
  };
  const rows = (c.failedCourses || []).map((x) => `<tr style="border-top:1px solid #F1F5F9;">
      <td style="padding:5px 8px; font-weight:600; color:#1E293B; white-space:nowrap;">${sdUp23Esc(x.code)}</td>
      <td style="padding:5px 8px; color:#334155;">${sdUp23Esc(x.name)}</td>
      <td style="padding:5px 8px; color:#B91C1C; font-weight:700; white-space:nowrap;">${sdUp23Esc(SD_UP23_GRADE_LABEL[x.grade] || x.grade)}</td>
      ${termCells(x.term)}
    </tr>`).join('');
  return `<div style="color:#B91C1C; font-weight:700; margin-bottom:4px;">⚠️ ติดวิชา ${(c.failedCourses || []).length} วิชา <span style="font-weight:400; color:#475569;">· หลักฐาน: ${file}</span></div>
    <div style="overflow-x:auto; border:1px solid #FECACA; border-radius:10px;">
      <table style="width:100%; border-collapse:collapse; font-size:12.5px;">
        <thead style="background:#FEF2F2;"><tr>
          <th style="padding:5px 8px; text-align:left; color:#991B1B;">รหัสวิชา</th>
          <th style="padding:5px 8px; text-align:left; color:#991B1B;">ชื่อวิชา</th>
          <th style="padding:5px 8px; text-align:left; color:#991B1B;">เกรด</th>
          <th style="padding:5px 8px; text-align:left; color:#991B1B;">ภาคเรียน</th>
          <th style="padding:5px 8px; text-align:left; color:#991B1B;">ปีการศึกษา</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}
// "แก้ไขข้อมูลที่ล็อกแล้ว x ครั้ง" (SCRUM-166) — บรรทัดสีเทาท้าย card · กดคลี่ดูประวัติ (เก่า → ใหม่)
function renderProfileEditHistory(list) {
  const box = document.getElementById('d-profile-edit');
  if (!box) return;
  const items = Array.isArray(list) ? list : [];
  if (!items.length) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }
  const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
  const rows = items.slice().reverse().map((e, i) => `
    <div style="padding:6px 0; border-top:1px dashed #E2E8F0;">
      <div style="font-weight:700; color:#334155;">ครั้งที่ ${items.length - i} · ${sdUp23Esc(fmt(e.editedAt))}${e.unlockedBy ? ` <span style="font-weight:500; color:#94A3B8;">(เปิดให้แก้โดย ${sdUp23Esc(e.unlockedBy)})</span>` : ''}</div>
      ${(e.changes || []).map((c) => `<div style="color:#475569;">• ${sdUp23Esc(c)}</div>`).join('')}
    </div>`).join('');
  box.style.display = '';
  box.innerHTML = `<details style="font-size:12.5px; color:#64748B;">
      <summary style="cursor:pointer; list-style:none;"><span class="material-icons" style="font-size:15px; vertical-align:-3px;">history</span>
        แก้ไขข้อมูลที่ล็อกแล้ว <b style="color:#334155;">${items.length} ครั้ง</b> · ล่าสุด ${sdUp23Esc(fmt(items[items.length - 1].editedAt))} <span style="color:#94A3B8;">(กดเพื่อดูประวัติ)</span></summary>
      <div style="margin-top:4px;">${rows}</div>
    </details>`;
}

const SD_UP23_ACTION_LABEL = { ALLOW: 'อนุญาตให้ทำต่อ', UNLOCK_EDIT: 'เปิดให้แก้ UP23 (1 ครั้ง)', RELOCK: 'ล็อกใหม่', CHANGED_TO_PASSED: 'แก้เป็น "ไม่ติดวิชา"' };
function sdUp23Date(iso) {
  return iso ? new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';
}

// สถานะการพิจารณา + ปุ่มของอาจารย์ที่ปรึกษา + ประวัติ
function sdUp23ReviewHtml(cc) {
  const c = cc.current;
  if (!c) return '';
  const box = (bg, border, fg, html) => `<div style="margin-top:8px; padding:9px 12px; background:${bg}; border:1px solid ${border}; border-radius:10px; font-size:12.5px; color:${fg}; line-height:1.6;">${html}</div>`;
  let html = '';
  if (c.status === 'WAITING_ADVISOR') {
    const lockText = '🔒 <b>ล็อกตั้งแต่ Checklist เป็นต้นไป</b> — ';
    if (cc.canManage) {
      html += box('#FEF2F2', '#FECACA', '#991B1B', `${lockText}นิสิตยื่น Checklist / สมัครสหกิจไม่ได้จนกว่าคุณจะอนุญาต
        <textarea id="sd-up23-reason" rows="2" maxlength="500" aria-label="เหตุผลที่อนุญาต" placeholder="เหตุผลที่อนุญาต (จำเป็น) เช่น วางแผนลงเรียนซ้ำเทอมหน้าแล้ว" style="display:block; width:100%; box-sizing:border-box; margin-top:8px; padding:8px 10px; border:1px solid #CBD5E1; border-radius:8px; font:inherit; color:#1E293B; background:#fff; resize:vertical;"></textarea>
        <div style="font-size:11.5px; color:#64748B; margin-top:2px;">นิสิตไม่เห็นเหตุผลนี้ · อาจารย์ประจำวิชาและเจ้าหน้าที่เห็น</div>
        <button type="button" id="sd-up23-allow" onclick="sdUp23Review('allow')" class="btn btn-primary btn-sm" style="margin-top:8px; display:inline-flex; align-items:center; gap:4px;"><span class="material-icons" style="font-size:16px;">lock_open</span> อนุญาตให้ทำขั้นตอนต่อไป</button>`);
    } else {
      html += box('#FEF2F2', '#FECACA', '#991B1B', lockText + (cc.hasAdvisor ? 'รออาจารย์ที่ปรึกษาพิจารณา' : 'นิสิตยังไม่มีอาจารย์ที่ปรึกษา ต้องตั้งอาจารย์ที่ปรึกษาก่อนจึงจะพิจารณาได้'));
    }
  } else if (c.status === 'ALLOWED') {
    html += box('#F0FDF4', '#BBF7D0', '#166534', `✓ <b>อาจารย์ที่ปรึกษาอนุญาตให้ทำต่อแล้ว</b> · ${sdUp23Esc(c.allowedBy || '-')} · ${sdUp23Esc(sdUp23Date(c.allowedAt))}<br>เหตุผล: ${sdUp23Esc(c.allowedReason || '-')}`);
  }
  if (c.editUnlockedAt) {
    html += box('#FFFBEB', '#FDE68A', '#92400E', `🔓 เปิดให้นิสิตแก้ UP23 ไว้ 1 ครั้ง · ${sdUp23Esc(c.editUnlockedBy || '-')} · ${sdUp23Esc(sdUp23Date(c.editUnlockedAt))} — รอนิสิตบันทึก`);
  } else if (cc.canManage && cc.editLocked) {
    html += `<div style="margin-top:8px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
      <button type="button" id="sd-up23-unlock" onclick="sdUp23Review('unlock-edit')" class="btn btn-outline btn-sm" style="display:inline-flex; align-items:center; gap:4px;"><span class="material-icons" style="font-size:16px;">edit</span> เปิดให้แก้ UP23</button>
      <span style="font-size:11.5px; color:#64748B;">ใช้เมื่อนิสิตกรอกผิดหรือผลเปลี่ยน · นิสิตแก้ได้ 1 ครั้ง</span>
    </div>`;
  }
  const log = (c.reviewLog || []).slice().reverse();
  if (log.length) {
    html += `<details style="margin-top:8px;"><summary style="cursor:pointer; color:#475569; font-weight:600; font-size:12.5px;">ประวัติการพิจารณา (${log.length})</summary>
      <div style="margin-top:4px; font-size:12.5px; color:#475569;">${log.map((e) => `<div style="padding:5px 0; border-top:1px dashed #E2E8F0;"><b style="color:#334155;">${sdUp23Esc(SD_UP23_ACTION_LABEL[e.action] || e.action)}</b> · ${sdUp23Esc(e.by || '-')} · ${sdUp23Esc(sdUp23Date(e.at))}${e.reason ? `<div>${sdUp23Esc(e.reason)}${e.courses ? ` — ${sdUp23Esc(e.courses)}` : ''}</div>` : ''}</div>`).join('')}</div>
    </details>`;
  }
  return html;
}

window.sdUp23Review = async function(action) {
  const cur = sdCurriculumCheck && sdCurriculumCheck.current;
  if (!cur) return;
  let reason = '';
  if (action === 'allow') {
    const input = document.getElementById('sd-up23-reason');
    reason = ((input && input.value) || '').trim();
    if (!reason) {
      alert('กรุณาใส่เหตุผลที่อนุญาต');
      if (input) input.focus();
      return;
    }
  } else if (!confirm('เปิดให้นิสิตแก้ผล UP23 ได้ 1 ครั้ง?\n• ถ้านิสิตเปลี่ยนเป็น "ไม่ติดวิชา" จะยื่น Checklist ได้ทันที (ระบบแจ้งให้คุณตรวจไฟล์)\n• ถ้านิสิตแก้รายวิชาที่ติด ต้องพิจารณาอนุญาตใหม่')) {
    return;
  }
  const btn = document.getElementById(action === 'allow' ? 'sd-up23-allow' : 'sd-up23-unlock');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(`/api/advisor/students/${studentId}/curriculum-check/${action}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, updatedAt: cur.updatedAt }),
    });
    const data = await res.json();
    alert((data.success ? '✅ ' : '⚠️ ') + (data.message || (data.success ? 'บันทึกแล้ว' : 'บันทึกไม่สำเร็จ')));
    if (data.success || res.status === 409) {
      const fresh = await (await fetch(`/api/admin/students/${studentId}`)).json();
      if (fresh.success) renderCurriculumCheck(fresh.curriculumCheck);
      return;
    }
  } catch (err) {
    console.error('UP23 review error:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
  if (btn) btn.disabled = false;
};

let sdCurriculumCheck = null;
function renderCurriculumCheck(cc) {
  sdCurriculumCheck = cc || null;
  const body = document.getElementById('d-up23-body');
  if (!body) return;
  if (!cc) {
    body.innerHTML = '<span style="color:#94A3B8;">-</span>';
    return;
  }
  const when = (c) => (c.updatedAt ? ` · บันทึกเมื่อ ${new Date(c.updatedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}` : '');
  const current = cc.current
    ? `${sdUp23CheckHtml(cc.current)}<div style="font-size:11.5px; color:#94A3B8; margin-top:4px;">รอบที่ ${sdUp23Esc(cc.round)}${when(cc.current)} · นิสิตตรวจเองใน REG</div>${sdUp23ReviewHtml(cc)}`
    : `<div style="color:#B91C1C; font-weight:600;">ยังไม่ได้ตรวจสอบในรอบที่ ${sdUp23Esc(cc.round)}</div>`;
  const history = (cc.history || []).filter(Boolean);
  const historyHtml = history.length
    ? `<details style="margin-top:8px;"><summary style="cursor:pointer; color:#475569; font-weight:600; font-size:12.5px;">ผลรอบก่อน (${history.length})</summary>
        <div style="display:flex; flex-direction:column; gap:8px; margin-top:6px;">${history.map((h) => `<div><div style="font-size:12px; font-weight:700; color:#334155;">รอบที่ ${sdUp23Esc(h.round)}${when(h)}</div>${sdUp23CheckHtml(h)}</div>`).join('')}</div>
      </details>`
    : '';
  body.innerHTML = current + historyHtml;
}

function renderProfile(s) {
  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
  function setValue(id, value) {
    const el = document.getElementById(id);
    if (el) el.value = value;
  }

  setText('student-header-name', `${s.studentCode} ${s.nameTh}`);

  const dropBadge = document.getElementById('student-dropped-badge');
  if (dropBadge) {
    if (s.isDropped) {
      dropBadge.style.display = 'block';
      dropBadge.title = `เหตุผล: ${s.dropReason || 'ดรอปจากระบบ'}`;
    } else {
      dropBadge.style.display = 'none';
    }
  }

  if (s.profileImageUrl) {
    const img = document.getElementById('student-photo');
    img.src = s.profileImageUrl;
    img.style.display = 'block';
    const ph = document.querySelector('.sd-photo-ph');
    if (ph) ph.style.display = 'none';
  }

  // หัว sidebar: รูป + ชื่อ + รหัส/สาขา
  setText('sd-side-name', s.nameTh || '-');
  setText('sd-side-code', [s.studentCode, s.major ? ictMajorFullName(s.major) : ''].filter(Boolean).join(' · '));
  const sidePhoto = document.getElementById('sd-side-photo');
  const sidePh = document.getElementById('sd-side-photo-ph');
  if (sidePhoto && s.profileImageUrl) {
    sidePhoto.src = s.profileImageUrl;
    sidePhoto.hidden = false;
    if (sidePh) sidePh.hidden = true;
  }
  document.getElementById('student-detail-advisor').value = s.advisorName || '';
  document.getElementById('d-nameTh').value = s.nameTh || '';
  document.getElementById('d-nameEn').value = s.nameEn || '';
  document.getElementById('d-studentCode').value = s.studentCode || '';
  document.getElementById('d-year').value = s.year || '';
  document.getElementById('d-gpa').value = s.gpa ? Number(s.gpa).toFixed(2) : '';
  document.getElementById('d-major').value = s.major ? ictMajorFullName(s.major) : '';
  document.getElementById('student-detail-email').value = s.email || '';
  document.getElementById('d-phone').value = s.phone || '';
  const elLine = document.getElementById('d-lineId'); if (elLine) elLine.value = s.lineId || '';
  const elFb = document.getElementById('d-facebook'); if (elFb) elFb.value = s.facebook || '';

  // ข้อมูลที่เหลือของนิสิต (ช่องว่าง = "-")
  setValue('d-curriculum', s.curriculum || '-');
  setValue('d-faculty', s.faculty || 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร');
  setValue('d-student-status', s.studentStatus || '-');
  const term = s.semester === 'SUMMER' ? 'ภาคฤดูร้อน' : s.semester ? `ภาคเรียนที่ ${s.semester}` : '';
  setValue('d-term', [term, s.academicYear ? `ปีการศึกษา ${s.academicYear}` : ''].filter(Boolean).join(' / ') || '-');
  setValue('d-internship-type', s.internshipType === 'RETEST' ? 'ตกค้าง (RETEST)' : 'ฝึกรอบแรก (NEW)');

  // ข้อมูลผลงาน + ลิงก์ที่พบในข้อความ (textarea กดลิงก์ไม่ได้ → แสดงเป็นลิงก์ใต้ช่อง แบบหน้านิสิต)
  setValue('d-other', s.otherInfo || '');
  const linksBox = document.getElementById('d-other-links');
  if (linksBox) {
    const urls = window.IctText && s.otherInfo ? window.IctText.extractUrls(s.otherInfo) : [];
    linksBox.hidden = urls.length === 0;
    linksBox.innerHTML = urls.length
      ? `<span class="student-profile-links-label"><span class="material-icons" aria-hidden="true">link</span>ลิงก์ในข้อความ:</span>`
        + urls.map((u) => window.IctText.linkify(u)).join('')
      : '';
  }
}

// ==========================================
// 2. ชั่วโมงการอบรม (admin ตรวจได้ — แบบ Figma)
// ==========================================
// ตารางชั่วโมงอบรม: คอลัมน์/หน้าตาเดียวกับหน้านิสิต (src/client/components/training_view.ts)
// - อาจารย์ประจำวิชา: ติ๊กเลือกหลายรายการเพื่ออนุมัติพร้อมกัน + ปุ่ม ผ่าน/ไม่ผ่าน ในหน้าต่างรายละเอียด
// - อาจารย์ที่ปรึกษา / เจ้าหน้าที่: ดูอย่างเดียว (ไม่มี checkbox / ปุ่มตัดสิน)
let currentTrainings = [];

function isFacultyTraining(t) {
  return Boolean(t.source === 'STAFF_IMPORT' || t.source === 'ADMIN_IMPORT' || t.source === 'BASE_IMPORT' || (t.title && /\[Check-in/i.test(t.title)));
}

function renderTrainings(trainings, summary) {
  const tbody = document.getElementById('admin-trainings-tbody');
  const colHeader = document.getElementById('training-status-col-header');
  currentTrainings = Array.isArray(trainings) ? trainings : [];

  renderTrainingHours(summary, currentTrainings);

  // หัวคอลัมน์สถานะ (ไม่มีช่องเลือกทั้งหมด — อาจารย์ติ๊กเลือกทีละรายการ)
  if (colHeader) colHeader.textContent = 'สถานะ';

  if (!currentTrainings.length) {
    tbody.innerHTML = `<tr class="trn-empty-row"><td colspan="7"><div class="trn-empty">
      <span class="material-icons">school</span>
      <div class="trn-empty-title">ยังไม่มีข้อมูลการอบรม</div>
    </div></td></tr>`;
    renderAdminTrainingsPagination(0, 1, 0, 0);
    return;
  }

  // อาจารย์ประจำวิชาตรวจทีละรายการจากปุ่ม "ดู" (ไม่มีอนุมัติหลายรายการ — ต้องดูหลักฐานและปรับชั่วโมงรายการละครั้ง)
  renderAdminTrainingsPage();
}

// ===== ตารางชั่วโมงอบรม: ค้นหา/ตัวกรอง + แบ่งหน้า (แบบเดียวกับหน้านิสิต status_all.ts) =====
const ADMIN_TRAININGS_PAGE_SIZE = 9;
let adminTrainingsPage = 1;

window.onAdminTrainingFilterChange = function() {
  adminTrainingsPage = 1;
  renderAdminTrainingsPage();
};

window.goAdminTrainingsPage = function(page) {
  adminTrainingsPage = page;
  renderAdminTrainingsPage();
};

function renderAdminTrainingsPage() {
  const tbody = document.getElementById('admin-trainings-tbody');
  if (!tbody || !currentTrainings.length) return;
  const val = (id) => (document.getElementById(id)?.value || '').trim();
  const f = { q: val('sd-trn-search').toLowerCase(), type: val('sd-trn-type'), source: val('sd-trn-source'), status: val('sd-trn-status') };

  const rows = currentTrainings
    .map((t, i) => ({ t, v: window.TrainingView.view(t), order: i + 1 }))
    .filter(({ t, v }) =>
      (!f.q || `${v.title} ${v.sub} ${t.title || ''}`.toLowerCase().includes(f.q)) &&
      window.TrainingRules.matchesType(t, f.type) &&
      (!f.source || v.sourceKey === f.source) &&
      (!f.status || v.statusKey === f.status));

  const totalPages = Math.max(1, Math.ceil(rows.length / ADMIN_TRAININGS_PAGE_SIZE));
  adminTrainingsPage = Math.min(Math.max(1, adminTrainingsPage), totalPages);
  const start = (adminTrainingsPage - 1) * ADMIN_TRAININGS_PAGE_SIZE;
  const pageItems = rows.slice(start, start + ADMIN_TRAININGS_PAGE_SIZE);

  tbody.innerHTML = rows.length
    ? pageItems.map(({ t, order }) => {
        return window.TrainingView.rowHtml(t, order, { viewOnclick: `openAdminTrainingDetail(${t.id})` });
      }).join('')
    : `<tr class="trn-empty-row"><td colspan="7"><div class="trn-empty">
        <span class="material-icons">filter_alt_off</span>
        <div class="trn-empty-title">ไม่พบรายการที่ตรงกับตัวกรอง</div>
      </div></td></tr>`;

  renderAdminTrainingsPagination(rows.length, totalPages, start, pageItems.length);
}

function renderAdminTrainingsPagination(total, totalPages, start, shown) {
  const bar = document.getElementById('sd-trainings-pagination');
  if (!bar) return;
  if (total === 0) {
    bar.innerHTML = '';
    bar.style.display = 'none';
    return;
  }
  bar.style.display = '';
  const navBtn = (label, target, disabled, iconFirst) => {
    const icon = `<span class="material-icons">${iconFirst ? 'chevron_left' : 'chevron_right'}</span>`;
    return `<button type="button" class="trn-page-btn trn-page-nav" ${disabled ? 'disabled' : `onclick="goAdminTrainingsPage(${target})"`}>${iconFirst ? icon + label : label + icon}</button>`;
  };
  let pages = '';
  for (let p = 1; p <= totalPages; p++) {
    const active = p === adminTrainingsPage;
    pages += `<button type="button" class="trn-page-btn${active ? ' is-active' : ''}" ${active ? 'aria-current="page"' : `onclick="goAdminTrainingsPage(${p})"`}>${p}</button>`;
  }
  bar.innerHTML = `
    <div class="trn-foot-count">
      <span class="trn-dot trn-dot--green"></span>
      แสดงผล <b>${start + 1}–${start + shown}</b> จากทั้งหมด <b>${total}</b> รายการ
    </div>
    ${totalPages > 1 ? `<div class="trn-pages">
      ${navBtn('ก่อนหน้า', adminTrainingsPage - 1, adminTrainingsPage <= 1, true)}
      ${pages}
      ${navBtn('ถัดไป', adminTrainingsPage + 1, adminTrainingsPage >= totalPages, false)}
    </div>` : ''}
  `;
}

// การ์ดสรุปชั่วโมง (นับเฉพาะที่ "ผ่าน") + จำนวนรายการรอตรวจ
function renderTrainingHours(summary, trainings) {
  const box = document.getElementById('sd-hours');
  if (!box || !summary) return;
  // การ์ดแบบเดียวกับหน้านิสิต (renderTrainingSummary ใน status_all.ts — class .trn-stat)
  // เกณฑ์ชั่วโมง: window.TrainingRules (ค่าจาก src/utils/trainingHours.ts)
  const REQ = window.TrainingRules.REQUIRED;
  const soft = Number(summary.approvedSoft) || 0;
  const hard = Number(summary.approvedHard) || 0;
  const facultyHard = Number(summary.approvedFacultyHard) || 0;
  const pendingHours = (trainings || []).filter((t) => t.status !== 'APPROVED' && t.status !== 'REJECTED')
    .reduce((s, t) => s + (Number(t.hours) || 0), 0);
  const pct = (v, max) => (max > 0 ? Math.min(100, Math.round((v / max) * 100)) : 0);
  const bar = (v, max, tone) => `<div class="trn-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${v}"><span class="trn-bar-fill trn-bar-fill--${tone}" style="width:${pct(v, max)}%"></span></div>`;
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

  box.className = 'trn-summary sd-hours-summary';
  box.innerHTML = `
    ${skillCard('ทักษะด้านอารมณ์และสังคม (Soft Skill)', 'indigo', soft, REQ.SOFT, 'การสื่อสาร การทำงานเป็นทีม เทคนิคการสัมภาษณ์')}
    ${skillCard('ทักษะด้านวิชาชีพและเทคนิค (Hard Skill)', 'sky', hard, REQ.HARD, 'การวิเคราะห์ข้อมูล เครื่องมือเฉพาะทาง ความปลอดภัยไซเบอร์')}
    ${skillCard('ทักษะด้านอารมณ์และสังคมของคณะ (Soft Skill)', 'green', facultyHard, REQ.FACULTY_HARD, 'กิจกรรมที่คณะจัด — อาจารย์ / เจ้าหน้าที่เป็นผู้เพิ่มชั่วโมง')}
  `;
  if (pendingHours > 0) {
    box.insertAdjacentHTML('beforeend', `<div class="trn-stat-hint" style="grid-column:1 / -1;">มีอีก ${pendingHours} ชม. รออาจารย์ประจำวิชาตรวจ (ยังไม่นับรวม)</div>`);
  }
}

function sdToast(message, type) {
  if (window.IctAcceptanceReview && window.IctAcceptanceReview.toast) window.IctAcceptanceReview.toast(message, type);
  else alert(message);
}

// ชั่วโมงสูงสุดต่อ 1 รายการที่อาจารย์ใส่ได้ (ตรงกับ TRAINING_MAX_HOURS ฝั่ง server — adminRoutes.ts)
const TRAINING_MAX_HOURS = 100;

// เพิ่มชั่วโมงให้นิสิต (อาจารย์ประจำวิชา / เจ้าหน้าที่): เลือก Soft ของคณะ หรือ Hard — บันทึกเป็น "ผ่าน" ทันที
// POST /api/admin/students/:id/trainings (source = ADMIN_IMPORT / STAFF_IMPORT)
window.openAdminAddTraining = function() {
  const esc = window.TrainingView.esc;
  const yearNow = new Date().getFullYear() + 543;
  window.TrainingView.show('เพิ่มชั่วโมงอบรม', `
    <div class="trn-field">
      <label for="trn-add-skill">ประเภท</label>
      <select id="trn-add-skill" class="trn-input">
        <option value="FACULTY_HARD">ทักษะด้านอารมณ์และสังคมของคณะ (Soft Skill) — เกณฑ์ ${window.TrainingRules.REQUIRED.FACULTY_HARD} ชม.</option>
        <option value="HARD">ทักษะด้านวิชาชีพและเทคนิค (Hard Skill) — เกณฑ์ ${window.TrainingRules.REQUIRED.HARD} ชม.</option>
      </select>
    </div>
    <div class="trn-field" style="margin-top:12px;">
      <label for="trn-add-title">ชื่อกิจกรรม</label>
      <input type="text" id="trn-add-title" class="trn-input" maxlength="200" placeholder="เช่น ICT Hackathon 2569" />
    </div>
    <div class="trn-field" style="margin-top:12px; display:flex; gap:12px; flex-wrap:wrap;">
      <div style="flex:1; min-width:120px;">
        <label for="trn-add-hours">ชั่วโมง</label>
        <input type="number" id="trn-add-hours" class="trn-input" min="1" max="${TRAINING_MAX_HOURS}" step="1" value="1" />
      </div>
      <div style="flex:1; min-width:120px;">
        <label for="trn-add-year">ปีการศึกษา</label>
        <input type="text" id="trn-add-year" class="trn-input" maxlength="4" inputmode="numeric" value="${esc(yearNow)}" />
      </div>
    </div>
    <div class="trn-field-error" id="trn-add-error"></div>`,
    `<button type="button" class="trn-btn trn-btn--ghost" onclick="TrainingView.close()">ยกเลิก</button>
     <button type="button" class="trn-btn trn-btn--primary" id="trn-add-save" onclick="saveAdminAddTraining()">บันทึก</button>`);
  document.getElementById('trn-add-title')?.focus();
};

window.saveAdminAddTraining = async function() {
  const errEl = document.getElementById('trn-add-error');
  const btn = document.getElementById('trn-add-save');
  const skillType = document.getElementById('trn-add-skill')?.value || 'FACULTY_HARD';
  const title = (document.getElementById('trn-add-title')?.value || '').trim();
  const hours = Number(document.getElementById('trn-add-hours')?.value);
  const academicYear = (document.getElementById('trn-add-year')?.value || '').trim();
  const fail = (msg) => { if (errEl) errEl.textContent = msg; };
  if (!title) return fail('กรุณาระบุชื่อกิจกรรม');
  if (!Number.isInteger(hours) || hours < 1 || hours > TRAINING_MAX_HOURS) return fail(`ชั่วโมงต้องเป็นจำนวนเต็ม 1–${TRAINING_MAX_HOURS} ชม.`);
  if (academicYear && !/^25\d{2}$/.test(academicYear)) return fail('ปีการศึกษาต้องเป็น พ.ศ. 4 หลัก เช่น 2569');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(`/api/admin/students/${studentId}/trainings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skillType, title, hours, academicYear }),
    });
    const data = await res.json().catch(() => ({ success: false }));
    if (!data.success) {
      if (btn) btn.disabled = false;
      return fail(data.message || 'บันทึกไม่สำเร็จ');
    }
    window.TrainingView.close();
    sdToast(`เพิ่ม ${window.TrainingRules.label(skillType)} ${hours} ชม. แล้ว`, 'ok');
    initStudentDetail();
  } catch (err) {
    console.error(err);
    if (btn) btn.disabled = false;
    fail('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
  }
};

// หน้าต่างรายละเอียด (เหมือนฝั่งนิสิต) + อาจารย์ประจำวิชาตัดสิน ผ่าน/ไม่ผ่าน ได้ทันที
window.openAdminTrainingDetail = function(id) {
  const t = currentTrainings.find((x) => x.id === id);
  if (!t) return;
  const canDecide = isActingAsCourseAdmin && !isFacultyTraining(t);
  if (!canDecide) {
    window.TrainingView.openDetail(t);
    return;
  }
  window.TrainingView.openDetail(t, {
    extraBodyHtml: `
      <div class="trn-field" style="margin-top:12px;">
        <label for="trn-review-hours">ชั่วโมงที่อนุมัติจริง <span style="font-weight:400; color:#64748B;">(นิสิตกรอกมา ${Number(t.hours) || 0} ชม. · ปรับลดหรือเพิ่มให้ตรงกับที่เข้าร่วมจริง 1–${TRAINING_MAX_HOURS} ชม.)</span></label>
        <input type="number" id="trn-review-hours" class="trn-input" min="1" max="${TRAINING_MAX_HOURS}" step="1" value="${Number(t.hours) || 1}" style="max-width:140px;" />
      </div>
      <div class="trn-field" style="margin-top:12px;">
        <label for="trn-review-note">คอมเมนต์ / หมายเหตุถึงนิสิต <span class="trn-field-tag">บังคับเมื่อไม่ผ่าน</span></label>
        <textarea id="trn-review-note" class="trn-input trn-textarea" rows="3" maxlength="500" placeholder="เช่น ลิงก์ไม่ตรงกับใบรับรอง / ชั่วโมงไม่ตรงกับที่ผู้จัดประกาศ" oninput="document.getElementById('trn-review-count').textContent = this.value.length">${window.TrainingView.esc(t.note || '')}</textarea>
        <div class="trn-field-foot">
          <div class="trn-field-error" id="trn-review-error"></div>
          <span class="trn-field-count"><span id="trn-review-count">${String(t.note || '').length}</span>/500</span>
        </div>
      </div>`,
    footHtml: `
      <button type="button" class="trn-btn trn-btn--ghost" onclick="TrainingView.close()">ปิด</button>
      <button type="button" class="trn-btn" onclick="decideTraining(${t.id}, 'REJECTED')" style="background:#ffffff; color:#B91C1C; border:1px solid #FCA5A5;">✗ ไม่ผ่าน</button>
      <button type="button" class="trn-btn trn-btn--primary" onclick="decideTraining(${t.id}, 'APPROVED')">✓ ผ่าน</button>`,
  });
};

window.decideTraining = async function(trainingId, status) {
  const noteEl = document.getElementById('trn-review-note');
  const errEl = document.getElementById('trn-review-error');
  const note = noteEl ? noteEl.value.trim() : '';
  if (status === 'REJECTED' && !note) {
    if (errEl) errEl.textContent = 'กรุณาระบุเหตุผลที่ไม่ผ่าน ให้นิสิตรู้ว่าต้องแก้อะไร';
    if (noteEl) noteEl.focus();
    return;
  }
  // ชั่วโมงที่อนุมัติจริง (เฉพาะ "ผ่าน") — จำนวนเต็ม 1–TRAINING_MAX_HOURS (ลดหรือเพิ่มจากที่นิสิตกรอกได้)
  const t = currentTrainings.find((x) => x.id === trainingId);
  const claimed = Number(t?.hours) || 0;
  const hoursEl = document.getElementById('trn-review-hours');
  let approvedHours;
  if (status === 'APPROVED' && hoursEl) {
    approvedHours = Number(hoursEl.value);
    if (!Number.isInteger(approvedHours) || approvedHours < 1 || approvedHours > TRAINING_MAX_HOURS) {
      if (errEl) errEl.textContent = `ชั่วโมงที่อนุมัติต้องเป็นจำนวนเต็ม 1–${TRAINING_MAX_HOURS} ชม. (ถ้าไม่ควรได้ชั่วโมงเลย ให้กด "ไม่ผ่าน")`;
      hoursEl.focus();
      return;
    }
  }
  try {
    const res = await fetch(`/api/admin/students/${studentId}/training/${trainingId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, note, ...(approvedHours !== undefined && approvedHours !== claimed ? { approvedHours } : {}) }),
    });
    const data = await res.json().catch(() => ({ success: false }));
    if (!data.success) {
      if (errEl) errEl.textContent = data.message || 'บันทึกไม่สำเร็จ';
      return;
    }
    window.TrainingView.close();
    initStudentDetail();
  } catch (err) {
    console.error(err);
    if (errEl) errEl.textContent = 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้';
  }
};

// ==========================================
// 3. CV (admin ตรวจได้)
// ==========================================
function renderCv(cv, comments, canComment) {
  const section = document.getElementById('admin-cv-section');
  if (!cv) {
    section.innerHTML = sdEmpty('description', 'นิสิตยังไม่ได้อัปโหลด CV', 'เมื่อนิสิตอัปโหลด Resume จะแสดงตัวอย่างและช่องคอมเมนต์ที่นี่');
    return;
  }
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (v) => (v ? new Date(v).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
  const list = Array.isArray(comments) ? comments : [];

  // CV ไม่มีการอนุมัติแล้ว — อาจารย์คอมเมนต์อย่างเดียว (นิสิตอ่านอย่างเดียว)
  // ป้ายสถานะ: แบบเดียวกับการ์ด CV หน้านิสิต (status_all.ts)
  const statusBadge = cv.state === 'COMMENTED'
    ? '<span class="cv-doc-badge cv-doc-badge--pass"><span class="cv-doc-badge-dot"></span><span class="material-icons">forum</span> อาจารย์คอมเมนต์แล้ว</span>'
    : '<span class="cv-doc-badge cv-doc-badge--wait"><span class="cv-doc-badge-dot"></span><span class="material-icons">check_circle</span> อัปโหลดแล้ว · รอคอมเมนต์</span>';
  const reuploadNote = cv.uploadedAfterComment
    ? sdChip('warn', 'autorenew', 'นิสิตอัปโหลดไฟล์ใหม่หลังคอมเมนต์ล่าสุด')
    : '';

  const displayUrl = getCvDisplayUrl(cv);
  const fileName = cv.fileName || 'CV';
  const ext = ((fileName || cv.fileUrl).split('?')[0].split('.').pop() || '').toUpperCase();
  const uploaded = cv.uploadedAt ? new Date(cv.uploadedAt) : null;
  const docYear = uploaded && !isNaN(uploaded.getTime()) ? uploaded.getFullYear() + 543 : '';
  const docCode = cv.id ? `CV-${docYear ? docYear + '-' : ''}${String(cv.id).padStart(4, '0')}` : '-';
  const downloadUrl = cv.fileUrl.includes('cloudinary.com') && cv.fileUrl.includes('/upload/')
    ? cv.fileUrl.replace('/upload/', '/upload/fl_attachment/')
    : cv.fileUrl;
  const latest = list[0];
  const reviewerText = list.length ? `${list.length} คอมเมนต์ · ล่าสุด ${latest.authorName} (${latest.authorRoleLabel})` : 'ยังไม่มีคอมเมนต์';
  const metaRow = (icon, label, value, extra = '', iconTone = '') => `
    <div class="cv-doc-meta-row">
      <span class="cv-doc-meta-icon${iconTone ? ` cv-doc-meta-icon--${iconTone}` : ''}"><span class="material-icons">${icon}</span></span>
      <div class="cv-doc-meta-text">
        <span class="cv-doc-meta-label">${label}</span>
        <span class="cv-doc-meta-value"${icon === 'storage' ? ' id="admin-cv-size"' : ''}>${value}</span>
      </div>
      ${extra}
    </div>`;

  const commentsHtml = list.length
    ? list.map((c) => `
        <div class="sd-comment${c.forOlderFile ? ' sd-comment--old' : ''}">
          <div class="sd-comment-head">
            <span><strong>${esc(c.authorName)}</strong> (${esc(c.authorRoleLabel)}) · ${esc(fmt(c.createdAt))}
              ${c.forOlderFile ? `<span class="sd-comment-tag" title="${esc(c.cvFileName || '')}">เขียนถึงไฟล์ก่อนหน้า</span>` : ''}
            </span>
            ${c.mine ? `<button type="button" class="sd-link-danger" onclick="deleteCvComment(${c.id})">ลบ</button>` : ''}
          </div>
          <div class="sd-comment-text">${esc(c.message)}</div>
        </div>`).join('')
    : '<div class="sd-muted">ยังไม่มีคอมเมนต์</div>';

  const formHtml = canComment
    ? `<div class="sd-comment-form">
        <label for="cv-comment-input">เพิ่มคอมเมนต์ <small>(นิสิตอ่านได้ ตอบกลับไม่ได้)</small></label>
        <textarea id="cv-comment-input" class="input-field" rows="3" maxlength="2000" placeholder="เช่น ควรเพิ่มผลงาน/โปรเจกต์ที่เกี่ยวกับตำแหน่งที่สมัคร..."></textarea>
      </div>`
    : `<div class="sd-note"><span class="material-icons" aria-hidden="true">info</span><div>คอมเมนต์ CV ได้เฉพาะอาจารย์ที่ปรึกษาของนิสิตคนนี้ หรืออาจารย์ประจำวิชา (ไม่มีการอนุมัติ CV)</div></div>`;

  // ซ้าย: ตัวอย่างหน้าเอกสาร / ขวา: รายละเอียดเอกสาร (โครงและ class เดียวกับหน้า status-all ของนิสิต)
  section.innerHTML = `
    <div class="cv-doc">
      <div class="cv-doc-preview">
        <a class="cv-doc-thumb" href="${esc(cv.fileUrl)}" target="_blank" rel="noopener noreferrer" title="คลิกเพื่อดูเต็มจอ" onclick="return openAdminCvModal(event)">
          <img src="${esc(displayUrl)}" alt="ตัวอย่างหน้าเอกสาร CV" />
          <div class="cv-doc-overlay">
            <span class="material-icons">visibility</span>
            <span>คลิกเพื่อดูเต็มจอ</span>
          </div>
        </a>
        <p class="cv-doc-caption"><span class="material-icons">task</span> แสดงตัวอย่างหน้าเอกสารฉบับทางการ</p>
      </div>

      <div class="cv-doc-info">
        <div class="cv-doc-main">
          <div class="cv-doc-top">
            <div class="sd-chips">${statusBadge}${reuploadNote}</div>
            <span class="cv-doc-code">รหัสเอกสาร: ${esc(docCode)}</span>
          </div>

          <div>
            <h3 class="cv-doc-title">รายละเอียดเอกสาร</h3>
            <div class="cv-doc-title-bar"></div>
          </div>

          <div class="cv-doc-meta">
            ${metaRow('description', 'ชื่อไฟล์', esc(fileName), `<span class="cv-doc-ext">${esc(ext && ext.length <= 5 ? ext : 'FILE')}</span>`, 'rose')}
            ${metaRow('storage', 'ขนาดไฟล์', '-')}
            ${metaRow('calendar_today', 'วันที่อัปโหลด', esc(fmt(cv.uploadedAt)) + ' น.')}
            ${metaRow('contact_page', 'คอมเมนต์จากอาจารย์', esc(reviewerText), '', 'indigo')}
          </div>

          <div class="sd-cv-comments">
            <div class="sd-subtitle">คอมเมนต์ (${list.length})</div>
            <div class="sd-comments">${commentsHtml}</div>
            ${formHtml}
          </div>
        </div>

        <div class="cv-doc-actions">
          <div class="cv-doc-actions-left">
            <a class="cv-btn cv-btn-primary" href="${esc(cv.fileUrl)}" target="_blank" rel="noopener noreferrer" onclick="return openAdminCvModal(event)"><span class="material-icons">visibility</span> ดูไฟล์ CV</a>
            <a class="cv-btn cv-btn-outline" href="${esc(downloadUrl)}" target="_blank" rel="noopener noreferrer" download><span class="material-icons">download</span> ดาวน์โหลด</a>
          </div>
          ${canComment ? '<button type="button" class="sd-btn sd-btn--primary" id="cv-comment-submit" onclick="submitCvComment()"><span class="material-icons">send</span> ส่งคอมเมนต์</button>' : ''}
        </div>
      </div>
    </div>
  `;

  adminCvModalFile = { fileUrl: cv.fileUrl, displayUrl, fileName };

  // ขนาดไฟล์ไม่ได้เก็บใน DB → ถาม Content-Length จาก URL ไฟล์ (ไม่ได้ก็แสดง "-") แบบเดียวกับหน้านิสิต
  fetch(cv.fileUrl, { method: 'HEAD' }).then((res) => {
    const len = Number(res.ok ? res.headers.get('content-length') : 0);
    const el = document.getElementById('admin-cv-size');
    if (!el || !(len > 0)) return;
    el.textContent = len < 1024 ? `${len} B` : len < 1024 * 1024 ? `${Math.round(len / 1024)} KB` : `${(len / (1024 * 1024)).toFixed(1)} MB`;
  }).catch(() => {});
}

// ===== กล่องดูไฟล์ CV เต็มจอ (แบบเดียวกับ openCvModal หน้านิสิต) =====
// รูป / PDF บน Cloudinary (getCvDisplayUrl แปลงเป็น .jpg) → แสดงเป็นรูป · PDF อื่น → iframe
let adminCvModalFile = null;

window.openAdminCvModal = function(event) {
  const modal = document.getElementById('admin-cv-modal');
  const f = adminCvModalFile;
  if (!modal || !f) return true; // ไม่มีกล่อง → ปล่อยลิงก์เปิดแท็บใหม่ตามปกติ
  if (event) event.preventDefault();
  const img = document.getElementById('admin-cv-modal-img');
  const pdf = document.getElementById('admin-cv-modal-pdf');
  const open = document.getElementById('admin-cv-modal-open');
  const isImage = /\.(png|jpe?g|gif|webp)(\?|$)/i.test(f.displayUrl || '');
  if (isImage) {
    img.src = f.displayUrl;
    img.hidden = false;
    pdf.hidden = true;
    pdf.src = '';
  } else {
    pdf.src = `${f.fileUrl}#navpanes=0&view=Fit`;
    pdf.hidden = false;
    img.hidden = true;
  }
  if (open) open.href = f.fileUrl;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  return false;
};

window.closeAdminCvModal = function() {
  const modal = document.getElementById('admin-cv-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.style.overflow = '';
  const pdf = document.getElementById('admin-cv-modal-pdf');
  if (pdf) pdf.src = '';
};

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.closeAdminCvModal(); });

// ===== ตัวช่วยแสดงผล (ป้ายสถานะ / กล่องว่าง) — ใช้ทั้งหน้า =====
function sdEsc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
/** tone: ok | wait | bad | info | warn | muted */
function sdChip(tone, icon, text) {
  return `<span class="sd-chip sd-chip--${tone}">${icon ? `<span class="material-icons" aria-hidden="true">${icon}</span>` : ''}${text}</span>`;
}
function sdEmpty(icon, title, desc) {
  return `<div class="sd-empty"><span class="material-icons" aria-hidden="true">${icon}</span><b>${title}</b>${desc ? `<small>${desc}</small>` : ''}</div>`;
}

window.submitCvComment = async function() {
  const input = document.getElementById('cv-comment-input');
  const btn = document.getElementById('cv-comment-submit');
  const message = input ? input.value.trim() : '';
  if (!message) {
    sdToast('กรุณาพิมพ์คอมเมนต์', 'error');
    input?.focus();
    return;
  }
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(`/api/admin/students/${studentId}/cv-comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
    const data = await res.json().catch(() => ({ success: false, message: `HTTP ${res.status}` }));
    if (!data.success) {
      alert(data.message || 'บันทึกคอมเมนต์ไม่สำเร็จ');
      if (btn) btn.disabled = false;
      return;
    }
    initStudentDetail();
  } catch (err) {
    console.error(err);
    alert('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    if (btn) btn.disabled = false;
  }
};

window.deleteCvComment = async function(commentId) {
  if (!confirm('ลบคอมเมนต์นี้?')) return;
  try {
    const res = await fetch(`/api/admin/students/${studentId}/cv-comments/${commentId}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({ success: false }));
    if (!data.success) alert(data.message || 'ลบไม่สำเร็จ');
    initStudentDetail();
  } catch (err) {
    console.error(err);
  }
};

// ==========================================
// 4. Checklist บริษัท (อ่านอย่างเดียว — แบบ Figma + ดูตัวอย่าง modal)
// ==========================================

// เก็บข้อมูล companies ไว้ใช้ใน modal
let cachedCompanies = [];

function renderCompanies(companies, acceptanceWf) {
  const tbody = document.getElementById('admin-companies-tbody');
  const reviewStatusDiv = document.getElementById('checklist-review-status');
  const reviewBadge = document.getElementById('checklist-review-badge');
  cachedCompanies = companies || [];
  if (!tbody) return; // ตาราง Checklist ถูกเอาออกจากหน้าแล้ว (ใช้การ์ดสถานประกอบการ + ประวัติการยื่นแทน)
  tbody.innerHTML = '';

  if (!companies || companies.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5">${sdEmpty('fact_check', 'ยังไม่มีข้อมูล Checklist', 'นิสิตยังไม่ได้ยื่นแบบสำรวจสถานประกอบการ')}</td></tr>`;
    if (reviewStatusDiv) reviewStatusDiv.style.display = 'none';
    return;
  }

  companies.forEach((c, idx) => {
    const statusChip = c.checklistStatus === 'APPROVED' ? sdChip('ok', 'check_circle', 'ผ่าน')
      : c.checklistStatus === 'REJECTED' ? sdChip('bad', 'cancel', 'ไม่ผ่าน')
      : sdChip('wait', 'hourglass_top', 'รอตรวจ');

    // สถานะแบบตอบรับของบริษัทนี้
    let acceptanceBadge = '<span class="sd-muted">-</span>';
    if (acceptanceWf && acceptanceWf.companyResponseFileUrl) {
      const isTargetComp = (acceptanceWf.companyName && c.name && acceptanceWf.companyName.trim().toLowerCase() === c.name.trim().toLowerCase()) || companies.length === 1;
      if (isTargetComp) acceptanceBadge = acceptanceChip(acceptanceWf.companyResponseStatus, acceptanceWf.courseAcceptance);
    }

    // คอลัมน์การดำเนินการ:
    // ถ้าเป็นอาจารย์ที่ปรึกษา ให้กดเข้าไปหน้า checklist เพื่อตรวจประเมินได้ทันที
    // ถ้าเป็นอาจารย์ประจำวิชา / เจ้าหน้าที่ ให้เปิด modal ดูตัวอย่างแบบอ่านอย่างเดียว
    const actionHtml = isActingAsAdvisor
      ? `<a href="/advisor-checklist-review?studentId=${studentId}&companyId=${c.id}" class="sd-btn sd-btn--primary sd-btn--sm"><span class="material-icons">fact_check</span> ตรวจ Checklist</a>`
      : `<button type="button" class="sd-btn sd-btn--ghost sd-btn--sm" onclick="openChecklistModal(${idx})"><span class="material-icons">visibility</span> ดูตัวอย่าง</button>`;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="sd-num">${idx + 1}</td>
      <td class="sd-strong">${sdEsc(c.name)}</td>
      <td>${statusChip}</td>
      <td>${acceptanceBadge}</td>
      <td class="text-right">${actionHtml}</td>
    `;
    tbody.appendChild(tr);
  });

  // สถานะผลรีวิว
  if (reviewStatusDiv && reviewBadge) {
    const hasApproved = companies.some(c => c.checklistStatus === 'APPROVED');
    const hasRejected = companies.some(c => c.checklistStatus === 'REJECTED');
    const allPending = companies.every(c => !c.checklistStatus || c.checklistStatus === 'PENDING');

    reviewStatusDiv.style.display = 'flex';

    if (hasApproved) {
      reviewBadge.innerHTML = sdChip('ok', 'verified', 'อาจารย์รีวิวแล้ว');
    } else if (hasRejected) {
      reviewBadge.innerHTML = sdChip('bad', 'cancel', 'ไม่ผ่าน / ทำ Checklist เพิ่ม');
    } else if (allPending) {
      reviewBadge.innerHTML = sdChip('wait', 'hourglass_top', 'รอผล');
    }
  }
}

// ป้ายสถานะแบบตอบรับ (companyResponseStatus)
function acceptanceChip(status, course = null) {
  if (status === 'ADVISOR_APPROVED' && course) return sdChip('info', 'pending_actions', `${course.result === 'REJECTED' ? 'ไม่รับ' : 'รับ'} · รอเจ้าหน้าที่ยืนยัน`);
  if (status === 'WAITING_ADVISOR_APPROVAL') return sdChip('wait', 'hourglass_top', 'รอที่ปรึกษาตรวจ');
  if (status === 'ADVISOR_APPROVED') return sdChip('info', 'pending_actions', 'รอตรวจสอบจากแอดมิน');
  if (status === 'ACCEPTED') return sdChip('ok', 'task_alt', 'อนุมัติแล้ว');
  if (status === 'REJECTED') return sdChip('bad', 'cancel', 'ไม่ผ่าน / ปฏิเสธ');
  return '<span class="sd-muted">-</span>';
}

// เปิด Modal ดูตัวอย่าง Checklist ของบริษัท (styling เหมือน checklist.html)
window.openChecklistModal = function(companyIdx) {
  const company = cachedCompanies[companyIdx];
  if (!company) return;

  const modal = document.getElementById('checklist-modal');
  const title = document.getElementById('checklist-modal-title');
  const body = document.getElementById('checklist-modal-body');

  // ซ่อน title ด้านบนเดิม เพราะจะใช้ header สีน้ำเงินแทน
  title.style.display = 'none';

  // จัดกลุ่มคำตอบตาม section
  const answers = company.answers || [];
  if (answers.length === 0) {
    body.innerHTML = `
      <div style="border-radius:12px; overflow:hidden; box-shadow:0 4px 12px rgba(0,0,0,0.08); border:1px solid #d1d5db; background:white;">
        <div style="background:linear-gradient(90deg,#1e3a8a,#2563eb); color:white; padding:12px 20px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="material-icons" style="font-size:24px;">business</span>
            <span style="font-weight:600; font-size:1.1rem;">${company.name}</span>
          </div>
          <button onclick="closeChecklistModal()" style="background:none; border:none; cursor:pointer; color:white; font-size:16px;">ปิด</button>
        </div>
        <p style="color:#94a3b8; text-align:center; padding:40px 20px;">นิสิตยังไม่ได้กรอก Checklist สำหรับบริษัทนี้</p>
      </div>`;
  } else {
    // จัดกลุ่มตาม section
    const sectionMap = {};
    const sectionOrder = [];
    answers.forEach(a => {
      const sectionName = a.checklistItem?.section?.title || 'อื่นๆ';
      if (!sectionMap[sectionName]) {
        sectionMap[sectionName] = [];
        sectionOrder.push(sectionName);
      }
      sectionMap[sectionName].push(a);
    });

    let sectionsHtml = '';
    sectionOrder.forEach(sectionName => {
      const items = sectionMap[sectionName];
      let rowsHtml = '';
      items.forEach(a => {
        const itemLabel = a.checklistItem?.description || a.checklistItem?.label || '-';
        const isChecked = a.checked === true || a.checked === 'true' || a.value === true || a.value === 'true' || a.value === 'PASS';
        const detail = a.detail || a.note || '';

        rowsHtml += `
          <tr>
            <td style="text-align:left; color:#1f2937; width:60%; border:1px solid #e5e7eb; padding:10px 14px;">${itemLabel}</td>
            <td style="text-align:center; width:10%; border:1px solid #e5e7eb; padding:10px 14px;">
              <input type="checkbox" ${isChecked ? 'checked' : ''} disabled style="width:20px; height:20px; accent-color:#2563eb; cursor:default;" />
            </td>
            <td style="width:30%; border:1px solid #e5e7eb; padding:10px 14px; color:#64748b; font-size:13px;">${detail || '-'}</td>
          </tr>`;
      });

      sectionsHtml += `
        <div style="padding:0 24px 8px 24px;">
          <h3 style="font-size:1.25rem; font-weight:600; color:#1d4ed8; margin:24px 0 12px 0; display:flex; align-items:center; gap:8px;">
            <span class="material-icons" style="color:#2563eb;">bookmark</span>
            ${sectionName}
          </h3>
          <table style="width:100%; border-collapse:collapse; margin-bottom:20px; font-size:0.95rem;">
            <thead>
              <tr>
                <th style="background-color:#f9fafb; font-weight:600; text-align:center; color:#374151; border:1px solid #e5e7eb; padding:10px 14px;">รายละเอียดที่ต้องพิจารณา</th>
                <th style="background-color:#f9fafb; font-weight:600; text-align:center; color:#374151; border:1px solid #e5e7eb; padding:10px 14px;">Checklist</th>
                <th style="background-color:#f9fafb; font-weight:600; text-align:center; color:#374151; border:1px solid #e5e7eb; padding:10px 14px;">รายละเอียดเพิ่ม</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>`;
    });

    body.innerHTML = `
      <div style="border-radius:12px; overflow:hidden; box-shadow:0 4px 12px rgba(0,0,0,0.08); border:1px solid #d1d5db; background:white;">
        <div style="background:linear-gradient(90deg,#1e3a8a,#2563eb); color:white; padding:12px 20px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="material-icons" style="font-size:24px;">business</span>
            <span style="font-weight:600; font-size:1.1rem;">${company.name}</span>
          </div>
          <button onclick="closeChecklistModal()" style="background:none; border:none; cursor:pointer; color:white; font-size:16px; font-weight:500;">ปิด</button>
        </div>
        ${sectionsHtml}
      </div>`;
  }

  modal.style.display = 'flex';
};

window.closeChecklistModal = function() {
  const modal = document.getElementById('checklist-modal');
  if (modal) modal.style.display = 'none';
};

// ==========================================
// 5. สถานะการยื่น (อ่านอย่างเดียว)
// ==========================================
// สถานะการยื่น/สัมภาษณ์ — หน้าตาและกติกาเดียวกับแท็บ "สถานะการยื่น" ของนิสิต (status_all.ts) แต่ดูอย่างเดียว
// - สถานะ 4 แบบ + วันนัด มาจาก c.interview (src/utils/interviewStatus.ts)
// - เจ้าหน้าที่ยืนยันใบตอบรับแล้ว (ACCEPTED) → บริษัทที่ออกหนังสือถือว่า "สัมภาษณ์ผ่านแล้ว"
// - หมายเหตุ (เอกสารราชการ/ใบตอบรับ) เป็นข้อมูลระดับนิสิต → แสดงที่แถวบริษัทที่ออกหนังสือ (ไม่พบใช้แถวแรก)
const ADMIN_SUB_STATUS = {
  NONE: { tone: 'gray', label: 'ยังไม่ได้ยื่น' },
};
/** วันนัดสัมภาษณ์ (null = ยังไม่ได้วัน) — server คำนวณให้ใน c.interview (SCRUM-195) */
const admInterviewAt = (c) => admSubDate(c.interview?.at);

function admSubDate(value) {
  const d = value ? new Date(value) : null;
  return d && !isNaN(d.getTime()) ? d : null;
}
function admSubDateText(d) {
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
}
function admSubTimeText(d) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} น.`;
}

/** หมายเหตุเอกสารราชการ/ใบตอบรับ (จาก docWorkflow ของนิสิต) */
function admSubNoteHtml(wf) {
  const note = (tone, icon, text, extra = '') =>
    `<div class="sub-note sub-note--${tone}"><span class="material-icons">${icon}</span><span>${text}${extra}</span></div>`;
  if (!wf || !wf.requestLetterIssued) return note('amber', 'warning_amber', 'รอเจ้าหน้าที่ออกหนังสือขอความอนุเคราะห์');
  if (wf.dispatchLetterIssued) return note('green', 'task_alt', `ออกหนังสือส่งตัวแล้ว${wf.dispatchLetterDocNo ? ` (${sdEsc(wf.dispatchLetterDocNo)})` : ''}`);
  if (wf.companyResponseStatus === 'ACCEPTED') return note('green', 'check_circle', 'เจ้าหน้าที่ยืนยัน: บริษัทตอบรับแล้ว');
  if (wf.companyResponseStatus === 'REJECTED') return note('red', 'cancel', 'บริษัทปฏิเสธ (ปลดล็อกให้ยื่นใหม่แล้ว)');
  if (wf.companyResponseFileUrl || wf.companyResponseSubmittedByStudent) {
    const link = /^https?:\/\//i.test(String(wf.companyResponseFileUrl || ''))
      ? ` <a href="${sdEsc(wf.companyResponseFileUrl)}" target="_blank" rel="noopener noreferrer" class="sub-note-link">ดูไฟล์</a>`
      : '';
    const who = wf.companyResponseStatus === 'WAITING_ADVISOR_APPROVAL' ? 'รออาจารย์ที่ปรึกษาตรวจ'
      : wf.companyResponseStatus === 'ADVISOR_APPROVED' && wf.courseAcceptance ? `อาจารย์ประจำวิชาบันทึก: ${wf.courseAcceptance.result === 'REJECTED' ? 'ไม่รับ' : 'รับ'} · รอเจ้าหน้าที่ยืนยัน`
      : wf.companyResponseStatus === 'ADVISOR_APPROVED' ? 'อาจารย์ตรวจแล้ว · รอเจ้าหน้าที่ยืนยัน'
      : 'รอเจ้าหน้าที่ยืนยัน';
    return note('sky', 'info', `อัปโหลดใบตอบรับแล้ว (${who})`, link);
  }
  return note('sky', 'description', `ออกหนังสือขอความอนุเคราะห์แล้ว (${sdEsc(wf.requestLetterDocNo || '-')})`);
}

function renderSubmissions(companies, wf) {
  const tbody = document.getElementById('admin-submissions-tbody');
  if (!tbody) return;
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  const approved = (companies || []).filter(c => c.checklistStatus === 'APPROVED');

  const rawStatus = (c) => c.interview?.key || 'NONE';
  const activeRaw = approved.filter(c => rawStatus(c) !== 'FAILED');
  const accName = String(wf?.companyName || '').trim();
  const docRow = (accName && activeRaw.find(c => String(c.name || '').trim() === accName)) || activeRaw[0] || null;
  const lockedId = wf?.companyResponseStatus === 'ACCEPTED' && docRow ? docRow.id : null;
  const status = (c) => (c.id === lockedId ? 'PASSED' : rawStatus(c));

  // การ์ดสรุป
  setText('adm-sub-stat-total', String(approved.filter(c => status(c) !== 'NONE').length));
  setText('adm-sub-stat-failed', String(approved.filter(c => status(c) === 'FAILED').length));
  setText('adm-sub-stat-passed', String(approved.filter(c => status(c) === 'PASSED').length));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const next = approved
    .filter(c => status(c) === 'SCHEDULED')
    .map(admInterviewAt)
    .filter(d => d && d.getTime() >= today.getTime())
    .sort((x, y) => x.getTime() - y.getTime())[0];
  const badge = document.getElementById('adm-sub-stat-next-badge');
  if (next) {
    const days = Math.round((new Date(next.getFullYear(), next.getMonth(), next.getDate()).getTime() - today.getTime()) / 86400000);
    setText('adm-sub-stat-next-date', admSubDateText(next));
    setText('adm-sub-stat-next-time', admSubTimeText(next));
    if (badge) { badge.textContent = days === 0 ? 'วันนี้' : days === 1 ? 'พรุ่งนี้' : `อีก ${days} วัน`; badge.hidden = false; }
  } else {
    setText('adm-sub-stat-next-date', '—');
    setText('adm-sub-stat-next-time', 'ยังไม่มีนัด');
    if (badge) badge.hidden = true;
  }

  if (approved.length === 0) {
    setText('adm-sub-count-text', '');
    tbody.innerHTML = `<tr><td colspan="5">${sdEmpty('send', 'ยังไม่มีบริษัทที่ผ่าน Checklist', 'นิสิตจะรายงานผลการยื่น/สัมภาษณ์ได้หลังอาจารย์อนุมัติ Checklist')}</td></tr>`;
    return;
  }

  // กำลังดำเนินการก่อน แล้วตามด้วยที่สัมภาษณ์ไม่ผ่าน
  const failed = approved.filter(c => status(c) === 'FAILED');
  const rows = [...approved.filter(c => status(c) !== 'FAILED'), ...failed];
  setText('adm-sub-count-text', `แสดงผล ${rows.length} บริษัท${failed.length ? ` (ไม่ผ่าน ${failed.length})` : ''}`);
  const noteHtml = admSubNoteHtml(wf);

  tbody.innerHTML = rows.map((c, idx) => {
    const st = status(c);
    const opt = st === 'PASSED' ? { tone: 'green', label: 'ผ่านสัมภาษณ์' } : c.interview || ADMIN_SUB_STATUS.NONE;
    const approvedAt = admSubDate(c.reviewedAt);
    const when = admInterviewAt(c);
    const isFuture = Boolean(when && when.getTime() >= today.getTime());
    const locked = c.id === lockedId;
    // ยืนยันใบตอบรับแล้ว = สีเขียวเหมือนผ่าน + ไอคอนกุญแจ (ฝั่งนิสิตใช้สีเทาเพราะสื่อว่าแก้ไม่ได้)
    const statusHtml = `<span class="sub-status sub-status--${opt.tone}" style="cursor:default; box-shadow:none;"${locked ? ' title="เจ้าหน้าที่ยืนยันใบตอบรับแล้ว"' : ''}>
            <span class="sub-status-dot"></span><span class="sub-status-label">${opt.label}</span>${locked ? '<span class="material-icons sub-status-caret">lock</span>' : ''}
          </span>`;
    const dateHtml = when
      ? `<span class="sub-date" style="cursor:default;" title="${c.interview?.note || 'วันนัดสัมภาษณ์'}"><span class="material-icons">event</span>${admSubDateText(when)} · ${admSubTimeText(when)}</span>`
      : `<span class="sub-date-empty">${st === 'WAIT_SCHEDULE' ? 'ยังไม่ได้วัน' : '—'}</span>`;
    return `
      <tr class="${st === 'WAIT_SCHEDULE' || st === 'SCHEDULED' ? 'sub-row--highlight' : ''}">
        <td class="sub-col-no">${idx + 1}</td>
        <td>
          <div class="sub-company"><div class="sub-company-text">
            <span class="sub-company-name">${sdEsc(c.name)}</span>
            <span class="sub-company-sub">Checklist ผ่านการอนุมัติ${approvedAt ? ` · ${admSubDateText(approvedAt)}` : ''}</span>
          </div></div>
        </td>
        <td>${statusHtml}</td>
        <td>${dateHtml}</td>
        <td>${docRow && c.id === docRow.id ? noteHtml : '<span class="sub-date-empty">—</span>'}</td>
      </tr>`;
  }).join('');
}

// ==========================================
// 6. ข้อมูลสถานประกอบการจาก Checklist (อ่านอย่างเดียว)
// ==========================================
// การ์ดหน้าตาเดียวกับการ์ด "สถานประกอบการ" หน้านิสิต (renderChecklistCurrentCard ใน status_all.ts — class .ckl-*)
// ช่วงเวลาฝึกงานมาจากรอบออกฝึก (loadCohortInfo) ซึ่งโหลดทีหลัง → เก็บอาร์กิวเมนต์ไว้วาดซ้ำ
let lastPlacementArgs = null;
let cohortWindowDates = null;
let sdCklTimelineOpen = false;

function sdThaiDate(v) {
  const d = v ? new Date(v) : null;
  if (!d || isNaN(d.getTime())) return '';
  const m = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${d.getDate()} ${m[d.getMonth()]} ${d.getFullYear() + 543}`;
}
function sdThaiDateTime(v) {
  const d = v ? new Date(v) : null;
  if (!d || isNaN(d.getTime())) return '-';
  return `${sdThaiDate(v)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} น.`;
}
function sdCklInitials(name) {
  const latin = String(name || '').match(/\b[A-Z][A-Z0-9]{1,5}\b/g);
  if (latin && latin.length) return latin[latin.length - 1].slice(0, 6);
  const clean = String(name || '').replace(/บริษัท|จำกัด|\(มหาชน\)|มหาชน|ห้างหุ้นส่วน|สำนักงาน|Co\.,?|Ltd\.?|Company|Limited/gi, ' ').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (!words.length) return '-';
  if (/^[A-Za-z]/.test(words[0])) return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return Array.from(words[0]).slice(0, 2).join('');
}
const sdCklText = (v) => { const s = String(v ?? '').trim(); return s && s !== '-' ? sdEsc(s) : '-'; };
const sdCklField = (label, valueHtml) => `<div class="ckl-field"><span class="ckl-field-label">${label}</span><span class="ckl-field-value">${valueHtml}</span></div>`;

function renderPlacement(placement, data) {
  lastPlacementArgs = [placement, data];
  const section = document.getElementById('admin-placement-section');
  const body = document.getElementById('admin-placement-body');
  if (!section || !body) return;

  // เส้นทางสหกิจ: ซ่อนการ์ด (วาดซ้ำจาก loadCohortInfo / toggle ต้องไม่เปิดกลับมา)
  if (isCoopPath(data)) {
    section.style.display = 'none';
    return;
  }
  section.style.display = 'block';
  const companies = (data && data.companies) || [];
  const advisorName = (data && data.student && data.student.advisorName) || 'อาจารย์ที่ปรึกษา';
  const historyHtml = sdCklHistoryCard(data, advisorName);

  // คำขอปัจจุบัน = บริษัทล่าสุดใน Checklist (แบบเดียวกับหน้านิสิต) · ข้อมูลบริษัท/ผู้ติดต่อมาจาก placement เมื่อชื่อตรงกัน
  const c = companies.length ? companies[companies.length - 1] : null;
  if (!c && !(placement && placement.companyNameTh)) {
    body.innerHTML = `
      <div class="ckl-card">
        <div class="ckl-empty">
          <span class="ckl-empty-icon"><span class="material-icons">fact_check</span></span>
          <p class="ckl-empty-title">นิสิตยังไม่ได้ยื่น Checklist</p>
          <p class="ckl-empty-desc">เมื่อนิสิตยื่น Checklist สถานประกอบการ ข้อมูลจะแสดงที่นี่</p>
        </div>
      </div>
      ${historyHtml}`;
    return;
  }
  const name = c ? c.name : placement.companyNameTh;
  placement = placement && (!placement.companyNameTh || !name || placement.companyNameTh.trim() === name.trim()) ? placement : {};

  const st = c ? c.checklistStatus : placement.status;
  const pill = st === 'APPROVED' ? '<span class="ckl-pill ckl-pill--green"><span class="material-icons" aria-hidden="true">check_circle</span>อนุมัติ</span>'
    : st === 'REJECTED' ? '<span class="ckl-pill ckl-pill--red"><span class="material-icons" aria-hidden="true">cancel</span>ไม่อนุมัติ</span>'
    : '<span class="ckl-pill ckl-pill--amber"><span class="ckl-pill-spinner" aria-hidden="true"></span>รอผลการพิจารณา</span>';

  const meta = [
    `<span>ตำแหน่ง: <strong>${sdCklText(placement.position)}</strong></span>`,
    `<span>จังหวัด: ${sdCklText(placement.province)}</span>`,
    c && c.createdAt ? `<span>วันที่ยื่น: ${sdThaiDate(c.createdAt)}</span>` : '',
  ].filter(Boolean).join('<span class="ckl-dot-sep" aria-hidden="true">·</span>');

  const hr = [placement.contactPersonName, placement.contactPersonPosition ? `(${placement.contactPersonPosition})` : ''].filter(Boolean).join(' ');
  const phones = [placement.companyPhone1, placement.companyPhone2].filter(Boolean).join(', ');
  const site = String(placement.website || '').trim();
  const website = site
    ? `<a class="ckl-link" href="${sdEsc(/^https?:\/\//i.test(site) ? site : `https://${site}`)}" target="_blank" rel="noopener noreferrer">${sdEsc(site)}<span class="material-icons">open_in_new</span></a>`
    : '-';
  const w = cohortWindowDates;
  let period = '-';
  if (w && w.start && w.end) {
    const months = Math.round((new Date(w.end).getTime() - new Date(w.start).getTime()) / 86400000 / 30.44);
    period = `${sdThaiDate(w.start)} – ${sdThaiDate(w.end)}${months > 0 ? ` (${months} เดือน)` : ''}`;
  }

  const note = c && c.checklistNote;
  const avatar = Array.from(String(advisorName).replace(/^((ผศ|รศ|ศ|อ|ดร)\.\s*)+/g, '').trim()).slice(0, 2).join('') || 'อ.';
  const comment = note
    ? `<div class="ckl-advisor">
        <span class="ckl-avatar" aria-hidden="true">${sdEsc(avatar)}</span>
        <div class="ckl-advisor-main">
          <p class="ckl-advisor-name">${sdEsc(advisorName)} <span class="ckl-advisor-role">(อาจารย์ที่ปรึกษา)</span></p>
          <div class="ckl-quote">"${sdEsc(note)}"</div>
        </div>
      </div>`
    : '<p class="ckl-empty-inline">ยังไม่มีความเห็นจากอาจารย์ที่ปรึกษา</p>';

  // ประวัติสถานะ (API ไม่มี log → สร้างจากวันยื่น / วันตรวจ) ใหม่สุดอยู่บน
  const events = [];
  if (c && c.createdAt) events.push({ tone: 'amber', action: 'ยื่นคำขอ Checklist', by: 'นิสิต', time: c.createdAt });
  if (c && c.reviewedAt && c.checklistStatus === 'APPROVED') events.push({ tone: 'green', action: 'อาจารย์ที่ปรึกษาอนุมัติ Checklist', by: c.reviewedByName || advisorName, time: c.reviewedAt, note });
  if (c && c.reviewedAt && c.checklistStatus === 'REJECTED') events.push({ tone: 'red', action: 'อาจารย์ที่ปรึกษาไม่อนุมัติ Checklist', by: c.reviewedByName || advisorName, time: c.reviewedAt, note });
  events.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
  const timeline = events.length
    ? `<ol class="ckl-timeline">${events.map((e) => `
        <li class="ckl-tl-item">
          <span class="ckl-tl-dot ckl-tl-dot--${e.tone}" aria-hidden="true"></span>
          <div class="ckl-tl-body">
            <div class="ckl-tl-head">
              <span class="ckl-tl-action">${sdEsc(e.action)}</span>
              ${e.by ? `<span class="ckl-tl-by">โดย ${sdEsc(e.by)}</span>` : ''}
              <span class="ckl-tl-time">${sdThaiDateTime(e.time)}</span>
            </div>
            ${e.note ? `<p class="ckl-tl-note">${sdEsc(e.note)}</p>` : ''}
          </div>
        </li>`).join('')}</ol>`
    : '<p class="ckl-empty-inline">ยังไม่มีประวัติสถานะ</p>';

  const logo = sdCklInitials(name);
  body.innerHTML = `
    <div class="ckl-card">
      <div class="ckl-head">
        <div class="ckl-logo${logo.length > 4 ? ' ckl-logo--long' : ''}" aria-hidden="true">${sdEsc(logo)}</div>
        <div class="ckl-head-main">
          <div class="ckl-head-tags"><span class="ckl-tag">บริษัทปัจจุบันที่กำลังยื่น</span></div>
          <h3 class="ckl-company">${sdCklText(name)}</h3>
          <p class="ckl-meta">${meta}</p>
        </div>
        <div class="ckl-head-status">
          <span class="ckl-head-status-label">สถานะคำขอ</span>
          ${pill}
        </div>
      </div>

      <div class="ckl-section">
        <p class="ckl-section-title">ข้อมูลสถานประกอบการและผู้ประสานงาน</p>
        <div class="ckl-info-grid">
          <div class="ckl-info-box">
            ${sdCklField('ที่อยู่บริษัท:', sdCklText(placement.companyAddress))}
            ${sdCklField('เว็บไซต์บริษัท:', website)}
            ${sdCklField('ช่วงเวลาฝึกงาน:', period)}
          </div>
          <div class="ckl-info-box">
            ${sdCklField('ผู้ประสานงาน/HR:', sdCklText(hr))}
            ${sdCklField('เบอร์โทรศัพท์:', sdCklText(phones))}
            ${sdCklField('อีเมลติดต่อ:', placement.companyEmail ? `<a class="ckl-link" href="mailto:${sdEsc(placement.companyEmail)}">${sdEsc(placement.companyEmail)}</a>` : '-')}
          </div>
        </div>
      </div>

      <div class="ckl-panel">
        <div class="ckl-panel-head">
          <p class="ckl-panel-title"><span class="ckl-bullet" aria-hidden="true"></span>ความเห็นอาจารย์ที่ปรึกษา</p>
          ${c && c.reviewedAt ? `<span class="ckl-panel-sub">ตรวจล่าสุด: ${sdThaiDateTime(c.reviewedAt)}</span>` : ''}
        </div>
        ${comment}
      </div>

      <div class="ckl-panel ckl-collapse${sdCklTimelineOpen ? ' is-open' : ''}">
        <button type="button" class="ckl-collapse-btn" aria-expanded="${sdCklTimelineOpen}" onclick="toggleDetailCklTimeline()">
          <span class="ckl-panel-title"><span class="material-icons ckl-panel-icon">schedule</span>ประวัติสถานะคำขอนี้</span>
          <span class="ckl-collapse-meta">แสดงประวัติ (${events.length})<span class="material-icons ckl-chevron">expand_more</span></span>
        </button>
        <div class="ckl-collapse-body"${sdCklTimelineOpen ? '' : ' hidden'}>${timeline}</div>
      </div>

      <div class="ckl-foot">
        <p class="ckl-foot-info"><span class="material-icons">info</span>ข้อมูลจากแบบประเมิน Checklist ที่นิสิตยื่น</p>
        <div class="ckl-foot-actions">
          ${sdCklReviewButton(st)}
        </div>
      </div>
    </div>
    ${historyHtml}
  `;
}

// ปุ่มไปหน้าตรวจ Checklist: สี/คำตามผล — รอตรวจ = ม่วง "ตรวจประเมิน", ผ่าน = เขียว, ไม่ผ่าน = แดง
function sdCklReviewButton(status) {
  const href = `/advisor-checklist-review?studentId=${studentId}`;
  if (status === 'APPROVED') {
    return `<a class="sd-ckl-review sd-ckl-review--ok" href="${href}"><span class="material-icons">verified</span>ตรวจแล้ว · ผ่าน<span class="sd-ckl-review-sub">ดูผลการประเมิน</span></a>`;
  }
  if (status === 'REJECTED') {
    return `<a class="sd-ckl-review sd-ckl-review--bad" href="${href}"><span class="material-icons">cancel</span>ตรวจแล้ว · ไม่ผ่าน<span class="sd-ckl-review-sub">ดูผลการประเมิน</span></a>`;
  }
  return isActingAsAdvisor
    ? `<a class="sd-ckl-review sd-ckl-review--todo" href="${href}"><span class="material-icons">fact_check</span>ตรวจประเมิน Checklist</a>`
    : `<a class="sd-ckl-review sd-ckl-review--wait" href="${href}"><span class="material-icons">hourglass_top</span>รออาจารย์ตรวจ<span class="sd-ckl-review-sub">ดูรายละเอียดคำขอ</span></a>`;
}

window.toggleDetailCklTimeline = function() {
  sdCklTimelineOpen = !sdCklTimelineOpen;
  if (lastPlacementArgs) renderPlacement(...lastPlacementArgs);
};

// ===== การ์ด "ประวัติการยื่นบริษัท" (แบบเดียวกับ renderChecklistHistoryCard หน้านิสิต) =====
let sdCklHistoryOpen = false;
const sdCklHistoryRows = new Set();

function sdCklPill(key) {
  const s = {
    REJECTED: ['red', 'cancel', 'ไม่อนุมัติ'],
    COMPANY_REJECTED: ['slate', 'block', 'บริษัทปฏิเสธ'],
    NO_RESPONSE: ['slate', 'hourglass_disabled', 'บริษัทไม่ตอบ'],
    CANCELLED: ['gray', 'do_not_disturb_on', 'ยกเลิกโดยนิสิต'],
  }[key] || ['red', 'cancel', 'ไม่อนุมัติ'];
  return `<span class="ckl-pill ckl-pill--${s[0]}"><span class="material-icons" aria-hidden="true">${s[1]}</span>${s[2]}</span>`;
}

function sdCklRequestNo(id, createdAt) {
  if (!id) return '-';
  const d = createdAt ? new Date(createdAt) : null;
  return `#CKL-${d && !isNaN(d.getTime()) ? d.getFullYear() + 543 : '----'}-${String(id).padStart(4, '0')}`;
}

function sdCklHistoryCard(data, advisorName) {
  const items = (data && data.archivedApplications || []).map((a) => {
    // id รูปแบบ ARCH-xxxxxx-<companyId> (บาง Archive เป็น ARCH-xxxxxx ไม่มี companyId → ไม่มีเลขที่คำขอ)
    const idParts = String(a.id || '').split('-');
    const companyId = idParts.length >= 3 ? idParts[idParts.length - 1] : '';
    const statusKey = ['COMPANY_REJECTED', 'NO_RESPONSE', 'CANCELLED'].includes(a.reason) ? a.reason : 'REJECTED';
    const reviewer = statusKey === 'REJECTED' ? a.reviewedBy || advisorName : statusKey === 'COMPANY_REJECTED' ? 'สถานประกอบการ' : 'นิสิต';
    const submittedAt = a.createdAt || a.submittedAt || '';
    return {
      key: `a-${a.id}`, name: a.companyName, position: a.position,
      requestNo: /^\d+$/.test(companyId) ? sdCklRequestNo(companyId, submittedAt || a.archivedAt) : '-',
      submittedAt, statusKey, reason: a.note, reviewer, closedAt: a.archivedAt,
    };
  });
  // บริษัทเก่าที่ยังอยู่ในรายการ (ไม่ใช่คำขอปัจจุบัน) และไม่อนุมัติแล้ว
  const list = (data && data.companies) || [];
  list.slice(0, -1).filter((c) => c.checklistStatus === 'REJECTED').forEach((c) => {
    items.push({
      key: `c-${c.id}`, name: c.name, position: '', requestNo: sdCklRequestNo(c.id, c.createdAt),
      submittedAt: c.createdAt, statusKey: 'REJECTED', reason: c.checklistNote, reviewer: c.reviewedByName || advisorName, closedAt: c.reviewedAt,
    });
  });
  items.sort((x, y) => new Date(y.closedAt || 0).getTime() - new Date(x.closedAt || 0).getTime());

  const rows = items.length
    ? items.map((it) => {
        const open = sdCklHistoryRows.has(it.key);
        const logo = sdCklInitials(it.name);
        return `
        <div class="ckl-hrow${open ? ' is-open' : ''}">
          <button type="button" class="ckl-hrow-btn" aria-expanded="${open}" data-key="${sdEsc(it.key)}" onclick="toggleDetailCklHistoryRow(this.dataset.key)">
            <div class="ckl-logo ckl-logo--muted${logo.length > 4 ? ' ckl-logo--long' : ''}" aria-hidden="true">${sdEsc(logo)}</div>
            <span class="ckl-hrow-company">
              <span class="ckl-hrow-name">${sdCklText(it.name)}</span>
              <span class="ckl-hrow-pos">ตำแหน่ง: ${sdCklText(it.position)}</span>
            </span>
            <span class="ckl-hrow-cell"><span class="ckl-hrow-label">เลขที่คำขอ</span>${it.requestNo}</span>
            <span class="ckl-hrow-cell"><span class="ckl-hrow-label">วันที่ยื่น</span>${sdThaiDate(it.submittedAt) || '-'}</span>
            <span class="ckl-hrow-status">${sdCklPill(it.statusKey)}</span>
            <span class="material-icons ckl-chevron" aria-hidden="true">expand_more</span>
          </button>
          <div class="ckl-hrow-detail"${open ? '' : ' hidden'}>
            <div class="ckl-hrow-grid">
              ${sdCklField('เหตุผล:', sdCklText(it.reason))}
              ${sdCklField('ผู้พิจารณา:', sdCklText(it.reviewer))}
              ${sdCklField('วันที่ปิดคำขอ:', sdThaiDate(it.closedAt) || '-')}
            </div>
          </div>
        </div>`;
      }).join('')
    : '<p class="ckl-empty-inline ckl-empty-inline--center">ยังไม่มีประวัติการยื่นก่อนหน้า</p>';

  return `
    <div class="ckl-card ckl-history">
      <button type="button" class="ckl-acc-btn" aria-expanded="${sdCklHistoryOpen}" onclick="toggleDetailCklHistory()">
        <span class="ckl-acc-icon" aria-hidden="true"><span class="material-icons">schedule</span></span>
        <span class="ckl-acc-text">
          <span class="ckl-acc-title">ประวัติการยื่นบริษัท</span>
          <span class="ckl-acc-sub">รายการสถานประกอบการที่เคยยื่นและสรุปผลแล้วในภาคการศึกษานี้</span>
        </span>
        <span class="ckl-count">${items.length} รายการ</span>
        <span class="material-icons ckl-chevron" aria-hidden="true">expand_more</span>
      </button>
      <div class="ckl-acc-body"${sdCklHistoryOpen ? '' : ' hidden'}>${rows}</div>
    </div>`;
}

window.toggleDetailCklHistory = function() {
  sdCklHistoryOpen = !sdCklHistoryOpen;
  if (lastPlacementArgs) renderPlacement(...lastPlacementArgs);
};

window.toggleDetailCklHistoryRow = function(key) {
  if (sdCklHistoryRows.has(key)) sdCklHistoryRows.delete(key);
  else sdCklHistoryRows.add(key);
  if (lastPlacementArgs) renderPlacement(...lastPlacementArgs);
};

// ==========================================
// 7. ตรวจสอบเอกสารแบบตอบรับจากสถานประกอบการ (Acceptance Form Review)
// ==========================================
let lastAcceptanceFileUrl = '';
let canRecordAcceptance = false; // อาจารย์ประจำวิชาบันทึกผลแทนนิสิตได้ (SCRUM-194)

/** ปุ่มของอาจารย์ประจำวิชา: บริษัทส่งคำตอบมาที่อาจารย์โดยตรง (components/course_acceptance.ts) */
function recordAcceptanceCallout(again) {
  if (!canRecordAcceptance) return '';
  return `
    <div class="sd-callout sd-callout--info" style="margin-bottom:14px;">
      <span class="material-icons" aria-hidden="true">forward_to_inbox</span>
      <div class="sd-callout-text"><b>${again ? 'ต้องการแก้ผลที่บันทึกไว้?' : 'บริษัทส่งคำตอบมาที่อาจารย์โดยตรง?'}</b>
        <small>${again ? 'บันทึกใหม่ได้จนกว่าเจ้าหน้าที่จะยืนยัน' : 'บันทึกรับ/ไม่รับพร้อมหลักฐาน แล้วส่งให้เจ้าหน้าที่ยืนยัน — นิสิตไม่ต้องอัปโหลดเอง'}</small></div>
      <button type="button" class="sd-btn sd-btn--primary" onclick="window.openCourseAcceptance(${Number(studentId)}, () => initStudentDetail())">
        <span class="material-icons">edit_note</span> ${again ? 'บันทึกผลใหม่' : 'บันทึกผลตอบรับ'}
      </button>
    </div>`;
}

function renderAcceptanceFormReview(wf) {
  const section = document.getElementById('admin-acceptance-section');
  const body = document.getElementById('admin-acceptance-body');
  if (!section || !body) return;

  section.style.display = 'block';

  if (wf && !wf.companyResponseFileUrl && wf.advisorAcceptanceStatus === 'RETURNED' && wf.companyResponseStatus === 'WAITING_RESPONSE') {
    body.innerHTML = recordAcceptanceCallout(false) + sdEmpty('undo', 'ส่งแบบตอบรับกลับให้นิสิตแก้แล้ว — รออัปโหลดฉบับใหม่',
      `เหตุผล: ${sdEsc(wf.advisorAcceptanceNote || '-')}`);
    return;
  }
  if (!wf || !wf.companyResponseFileUrl) {
    body.innerHTML = recordAcceptanceCallout(false) + sdEmpty('hourglass_empty', 'นิสิตยังไม่ได้อัปโหลดแบบตอบรับ',
      'จะปรากฏเมื่อนิสิตนำหนังสือขอความอนุเคราะห์ไปยื่นบริษัทและอัปโหลดแบบตอบรับกลับเข้าระบบ');
    return;
  }

  const status = wf.companyResponseStatus;
  const isPendingAdvisor = status === 'WAITING_ADVISOR_APPROVAL';
  const isAdvisorApproved = status === 'ADVISOR_APPROVED';
  const isAccepted = status === 'ACCEPTED';
  const isRejected = status === 'REJECTED';
  const fmtDT = (v) => (v ? new Date(v).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' น.' : '');

  // ตัวอย่างเอกสาร: PDF บน Cloudinary → รูปหน้าแรก (.jpg) แบบเดียวกับพรีวิว CV
  const url = wf.companyResponseFileUrl;
  lastAcceptanceFileUrl = url;
  const isImage = /\.(png|jpe?g|gif|webp)(\?|$)/i.test(url);
  const thumbUrl = isImage ? url : (/cloudinary\.com/i.test(url) && /\.pdf(\?|$)/i.test(url) ? url.replace(/\.pdf(\?|$)/i, '.jpg$1') : '');

  // ผล AI OCR (ใช้ค่าจริงจาก companyResponseOcr เท่านั้น)
  const ocr = wf.companyResponseOcr;
  let ocrHtml = `<div class="sd-ocr-empty"><b>ยังไม่มีผลวิเคราะห์</b><small>ตรวจจากเอกสารโดยตรง</small></div>`;
  if (ocr && ocr.status === 'DONE') {
    const conf = Number(ocr.confidence);
    const pct = Number.isFinite(conf) ? Math.round(conf * 100) : null;
    const label = ocr.result === 'ACCEPTED' ? 'บริษัทตอบรับ' : ocr.result === 'REJECTED' ? 'บริษัทปฏิเสธ' : 'ไม่แน่ใจ';
    const tone = pct !== null && pct < 60 ? 'warn' : ocr.result === 'ACCEPTED' ? 'ok' : ocr.result === 'REJECTED' ? 'bad' : 'warn';
    ocrHtml = `
      <div class="sd-ocr sd-ocr--${tone}">
        <div class="sd-ocr-row"><b>${label}</b><span>ความมั่นใจ ${pct !== null ? `${pct}%` : '-'}</span></div>
        <div class="sd-ocr-bar"><span style="width:${pct || 0}%"></span></div>
        ${ocr.reasons && ocr.reasons[0] ? `<p class="sd-ocr-reason">${sdEsc(ocr.reasons[0])}</p>` : ''}
      </div>`;
  }

  // ไทม์ไลน์ 3 ขั้น (แนวตั้ง): นิสิตอัปโหลด → อาจารย์ที่ปรึกษาตรวจ → เจ้าหน้าที่ยืนยัน
  const step = (state, icon, title, sub) => `
    <li class="sd-vstep sd-vstep--${state}">
      <span class="sd-vstep-dot"><span class="material-icons" aria-hidden="true">${icon}</span></span>
      <div class="sd-vstep-text"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>
    </li>`;
  // อาจารย์ประจำวิชาบันทึกผล (SCRUM-194) → ไม่มีขั้นที่ปรึกษาตรวจ
  const course = (isAdvisorApproved || isAccepted) && wf.courseAcceptance ? wf.courseAcceptance : null;
  const courseLabel = course ? `${course.result === 'REJECTED' ? 'ไม่รับ' : 'รับเข้าฝึกงาน'} (${{ FORM: 'แบบตอบรับ', EMAIL: 'อีเมล', LINE: 'LINE' }[course.channel] || '-'})` : '';
  const advisorStep = course ? step('done', 'remove', 'อาจารย์ที่ปรึกษา', 'ไม่ต้องตรวจซ้ำ')
    : isPendingAdvisor ? step('now', 'hourglass_top', 'อาจารย์ที่ปรึกษาตรวจ', 'กำลังรอตรวจ')
    : isRejected ? step('bad', 'close', 'อาจารย์ที่ปรึกษาตรวจ', 'ไม่อนุมัติ / บริษัทปฏิเสธ')
    : step('done', 'check', 'อาจารย์ที่ปรึกษาอนุมัติ', sdEsc([wf.advisorAcceptanceReviewedBy, fmtDT(wf.advisorAcceptanceReviewedAt)].filter(Boolean).join(' · ')));
  const staffStep = isAccepted ? step('done', 'check', 'เจ้าหน้าที่ยืนยันแล้ว', sdEsc(fmtDT(wf.companyResponseConfirmedAt)))
    : isAdvisorApproved ? step('now', 'pending_actions', 'เจ้าหน้าที่ยืนยัน', 'รอตรวจสอบจากแอดมิน')
    : step('todo', 'more_horiz', 'เจ้าหน้าที่ยืนยัน', isRejected ? 'ไม่ต้องดำเนินการ' : 'รอขั้นก่อนหน้า');

  // กล่องการดำเนินการ
  let actionHtml = '';
  if (isPendingAdvisor && isActingAsAdvisor) {
    actionHtml = `
      <div class="sd-callout sd-callout--wait">
        <span class="material-icons" aria-hidden="true">rate_review</span>
        <div class="sd-callout-text">
          <b>รอคุณตรวจแบบตอบรับนี้</b>
          <small>เปิดหน้าต่างตรวจเพื่อดูเอกสาร ผล AI OCR และเลือกอนุมัติ / ไม่อนุมัติ ได้ในที่เดียว</small>
        </div>
        <button type="button" class="sd-btn sd-btn--primary" onclick="openDetailAcceptanceReview()">
          <span class="material-icons">fact_check</span> ตรวจและอนุมัติแบบตอบรับ
        </button>
      </div>`;
  } else if (isPendingAdvisor) {
    actionHtml = `<div class="sd-callout sd-callout--wait"><span class="material-icons" aria-hidden="true">hourglass_top</span>
      <div class="sd-callout-text"><b>รออาจารย์ที่ปรึกษาตรวจประเมินแบบตอบรับ</b><small>การตรวจขั้นนี้เป็นหน้าที่ของอาจารย์ที่ปรึกษา (คุณดูได้อย่างเดียว)</small></div></div>`;
  } else if (isAdvisorApproved && course) {
    const prev = course.replaced;
    actionHtml = `<div class="sd-callout sd-callout--${course.result === 'REJECTED' ? 'bad' : 'info'}"><span class="material-icons" aria-hidden="true">pending_actions</span>
      <div class="sd-callout-text"><b>อาจารย์ประจำวิชาบันทึกผล: ${sdEsc(courseLabel)} · รอเจ้าหน้าที่ยืนยัน</b>
      <small>บันทึกโดย ${sdEsc(course.by)} · ${sdEsc(fmtDT(course.at))}${course.note ? ` · หมายเหตุ: "${sdEsc(course.note)}"` : ''}${course.result === 'REJECTED' ? ' · นิสิตยื่นบริษัทใหม่ได้หลังเจ้าหน้าที่ยืนยัน' : ''}${prev && prev.fileUrl ? ` · ใช้แทนไฟล์เดิม <a href="${sdEsc(prev.fileUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;">${sdEsc(prev.fileName || 'ดูไฟล์')}</a>` : ''}</small></div></div>`;
  } else if (isAdvisorApproved) {
    actionHtml = `<div class="sd-callout sd-callout--info"><span class="material-icons" aria-hidden="true">pending_actions</span>
      <div class="sd-callout-text"><b>อาจารย์ที่ปรึกษาอนุมัติแล้ว · รอตรวจสอบจากแอดมิน</b>
      <small>ส่งต่อไปยังเจ้าหน้าที่คณะเพื่อยืนยันและออกหนังสือส่งตัว${wf.advisorAcceptanceNote ? ` · หมายเหตุ: "${sdEsc(wf.advisorAcceptanceNote)}"` : ''}</small></div></div>`;
  } else if (isAccepted) {
    actionHtml = `<div class="sd-callout sd-callout--ok"><span class="material-icons" aria-hidden="true">task_alt</span>
      <div class="sd-callout-text"><b>อนุมัติแล้ว</b><small>บริษัทตอบรับเข้าฝึกงานและเจ้าหน้าที่ยืนยันเรียบร้อยแล้ว</small></div></div>`;
  } else if (isRejected) {
    actionHtml = `<div class="sd-callout sd-callout--bad"><span class="material-icons" aria-hidden="true">highlight_off</span>
      <div class="sd-callout-text"><b>แบบตอบรับไม่ผ่าน / บริษัทปฏิเสธ</b><small>บันทึกประวัติเข้า Archive แล้ว และปลดล็อกให้นิสิตยื่นสถานประกอบการแห่งใหม่</small></div></div>`;
  }

  const downloadUrl = /cloudinary\.com/i.test(url) && url.includes('/upload/') ? url.replace('/upload/', '/upload/fl_attachment/') : url;

  // ซ้าย: ตัวอย่างเอกสาร (พื้นฟ้าอ่อนแบบการ์ด CV) / ขวา: หัวบริษัท → กล่องดำเนินการ → ขั้นตอนการอนุมัติ + ผล AI OCR
  body.innerHTML = `
    <div class="sd-acc">
      <div class="sd-acc-doc">
        ${thumbUrl ? `
          <button type="button" class="sd-acc-thumb" onclick="openDetailAcceptanceReview()" title="ดูเอกสาร">
            <img src="${sdEsc(thumbUrl)}" alt="ตัวอย่างแบบตอบรับ" onerror="this.closest('.sd-acc-thumb').classList.add('is-broken')" />
            <span class="sd-acc-thumb-fallback"><span class="material-icons">picture_as_pdf</span>แบบตอบรับ</span>
            <span class="sd-acc-thumb-overlay"><span class="material-icons">zoom_in</span> ดูเอกสาร</span>
          </button>` : `
          <a class="sd-acc-thumb is-broken" href="${sdEsc(url)}" target="_blank" rel="noopener noreferrer">
            <span class="sd-acc-thumb-fallback"><span class="material-icons">description</span>เปิดไฟล์</span>
          </a>`}
        <div class="sd-acc-doc-btns">
          <a class="cv-btn cv-btn-outline" href="${sdEsc(url)}" target="_blank" rel="noopener noreferrer"><span class="material-icons">open_in_new</span> เปิดไฟล์</a>
          <a class="cv-btn cv-btn-outline" href="${sdEsc(downloadUrl)}" target="_blank" rel="noopener noreferrer" download><span class="material-icons">download</span> ดาวน์โหลด</a>
        </div>
      </div>

      <div class="sd-acc-main">
        <div class="sd-acc-head">
          <div class="sd-acc-head-text">
            <span class="sd-acc-kicker">สถานประกอบการ</span>
            <div class="sd-plc-name">${sdEsc(wf.companyName || 'สถานประกอบการ')}</div>
            <div class="sd-acc-file"><span class="material-icons" aria-hidden="true">picture_as_pdf</span>${sdEsc(wf.companyResponseFileName || 'ไฟล์แบบตอบรับ')}${wf.companyResponseUploadedAt ? ` <span class="sd-dot">·</span> อัปโหลดเมื่อ ${sdEsc(fmtDT(wf.companyResponseUploadedAt))}` : ''}</div>
          </div>
          ${acceptanceChip(status, course)}
        </div>

        ${actionHtml}
        ${recordAcceptanceCallout(Boolean(course))}

        <div class="sd-acc-grid">
          <div class="sd-acc-card">
            <div class="sd-acc-card-title"><span class="material-icons" aria-hidden="true">timeline</span> ขั้นตอนการอนุมัติ</div>
            <ol class="sd-vsteps" aria-label="ขั้นตอนการอนุมัติแบบตอบรับ">
              ${course
                ? step('done', 'edit_note', 'อาจารย์ประจำวิชาบันทึกผล', sdEsc([courseLabel, course.by, fmtDT(course.at)].filter(Boolean).join(' · ')))
                : step('done', 'upload_file', 'นิสิตอัปโหลดแบบตอบรับ', sdEsc(fmtDT(wf.companyResponseUploadedAt)))}
              ${advisorStep}
              ${staffStep}
            </ol>
          </div>
          <div class="sd-acc-card">
            <div class="sd-acc-card-title"><span class="material-icons" aria-hidden="true">smart_toy</span> ผลวิเคราะห์ AI OCR</div>
            ${ocrHtml}
            <p class="sd-acc-card-note">ผล AI เป็นข้อเสนอแนะเบื้องต้น โปรดตรวจเอกสารก่อนยืนยันทุกครั้ง</p>
          </div>
        </div>
      </div>
    </div>
  `;
}

// เปิด Lightbox ตรวจแบบตอบรับ (components/acceptance_review.js) — อาจารย์ที่ปรึกษาอนุมัติ/ไม่อนุมัติได้ในหน้าต่างเดียว
// บทบาทอื่น (อาจารย์ประจำวิชา/เจ้าหน้าที่) → เปิดไฟล์ในแท็บใหม่ (Lightbox ใช้ API ฝั่งอาจารย์ที่ปรึกษา)
window.openDetailAcceptanceReview = function() {
  if (!isActingAsAdvisor || !window.IctAcceptanceReview || !studentId) {
    if (lastAcceptanceFileUrl) window.open(lastAcceptanceFileUrl, '_blank', 'noopener');
    return;
  }
  window.IctAcceptanceReview.open({
    studentId: Number(studentId),
    onDone: () => initStudentDetail(),
  });
};

// ==========================================
// 7. สรุปข้อมูลเอกสาร
// ==========================================
// นิสิตอยู่เส้นทางสหกิจ = มีใบสมัครสหกิจที่ยังไม่จบ และรอบนี้ไม่มีข้อมูล Checklist (2 เส้นทางเลือกได้ทางเดียว)
// ถ้ามีข้อมูล Checklist ค้างอยู่ (กรณีพิเศษ) ยังแสดงส่วน Checklist ตามเดิม
function isCoopPath(data) {
  return Boolean(data?.coop?.active) && !(data?.companies || []).length;
}

// ซ่อน/แสดง 4 ส่วนของเส้นทาง Checklist ตามเส้นทางของนิสิต (เรียกหลัง render ทุกส่วน — render ทุกครั้งที่ข้อมูลอัปเดต)
function applyStudentPathLayout(data) {
  const coop = isCoopPath(data);
  const note = document.getElementById('coop-path-note');
  if (note) note.style.display = coop ? 'flex' : 'none';
  ['admin-checklist-section', 'admin-submissions-section', 'admin-acceptance-section'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = coop ? 'none' : '';
  });
  // ส่วนข้อมูลสถานประกอบการ: renderPlacement เป็นคนตัดสินว่าจะแสดงไหม — ที่นี่ซ่อนเพิ่มเฉพาะเส้นทางสหกิจ
  const placementSection = document.getElementById('admin-placement-section');
  if (placementSection && coop) placementSection.style.display = 'none';
}

function renderDocumentSummary(data) {
  const body = document.getElementById('admin-summary-body');
  const s = data.student;
  const cv = data.cv;
  const ts = data.trainingSummary;
  const companies = data.companies;
  const placement = data.placement;

  // ok = ผ่าน · wait = รอผล/กำลังดำเนินการ · bad = ไม่ผ่าน · muted = ยังไม่ถึงขั้น
  const cvRow = cv ? (cv.state === 'COMMENTED' ? ['ok', 'อัปโหลดแล้ว · อาจารย์คอมเมนต์แล้ว'] : ['ok', 'อัปโหลดแล้ว · รอคอมเมนต์']) : ['muted', 'ยังไม่ได้อัปโหลด'];
  const tsHours = window.TrainingRules.of(ts.approvedSoft, ts.approvedHard, ts.approvedFacultyHard);
  const trainingDone = window.TrainingRules.isComplete(tsHours);
  const trainingRow = trainingDone ? ['ok', 'ครบตามเกณฑ์'] : ['wait', window.TrainingRules.text(tsHours)];
  const checklistApproved = companies.filter(c => c.checklistStatus === 'APPROVED').length;
  const checklistPending = companies.filter(c => !c.checklistStatus || c.checklistStatus === 'PENDING').length;
  const checklistRejected = companies.filter(c => c.checklistStatus === 'REJECTED').length;
  const checklistRow = checklistApproved > 0 ? ['ok', `ผ่าน ${checklistApproved} บริษัท`]
    : checklistPending > 0 ? ['wait', `รออาจารย์ตรวจ ${checklistPending} บริษัท`]
    : checklistRejected > 0 ? ['bad', `ไม่ผ่าน ${checklistRejected} บริษัท`]
    : ['muted', 'ยังไม่ได้ยื่น'];
  const interviewPassed = companies.filter(c => c.interview?.key === 'PASSED').length;
  const interviewRow = interviewPassed > 0 ? ['ok', `ผ่าน ${interviewPassed} บริษัท`] : ['muted', 'ยังไม่มีผล'];
  const wf = data.acceptanceWorkflow;
  const accStatus = wf && wf.companyResponseFileUrl ? wf.companyResponseStatus : '';
  const acceptanceRow = accStatus === 'ACCEPTED' ? ['ok', 'อนุมัติแล้ว']
    : accStatus === 'ADVISOR_APPROVED' ? ['wait', 'รอตรวจสอบจากแอดมิน']
    : accStatus === 'WAITING_ADVISOR_APPROVAL' ? ['wait', 'รอที่ปรึกษาตรวจ']
    : accStatus === 'REJECTED' ? ['bad', 'ไม่ผ่าน / ปฏิเสธ']
    : ['muted', 'ยังไม่ได้อัปโหลด'];

  // เส้นทางสหกิจ: แทนแถวของเส้นทาง Checklist ด้วยสถานะสหกิจ (ผ่านการคัดเลือก + ขั้นเอกสารล่าสุด)
  const coopApp = isCoopPath(data) ? data.coop.active : null;
  const lastDocStep = coopApp ? [...(coopApp.docSteps || [])].reverse().find(d => d.done) : null;
  const rows = [
    ['description', 'Resume (CV)', cvRow, 'cv'],
    ['school', 'ชั่วโมงอบรม (ที่ผ่านแล้ว)', trainingRow, 'training'],
    ...(coopApp
      ? [['handshake', 'สหกิจศึกษา', [coopApp.status === 'ACCEPTED' ? 'ok' : 'wait', `${coopApp.companyName} · ${coopApp.statusLabel}${lastDocStep ? ` · ${lastDocStep.label}` : ''}`], 'coop']]
      : [
          ['fact_check', 'Checklist สถานประกอบการ', checklistRow, 'checklist'],
          ['send', 'สัมภาษณ์ผ่าน', interviewRow, 'submission'],
          ['assignment_turned_in', 'แบบตอบรับ', acceptanceRow, 'acceptance'],
        ]),
  ];
  const doneCount = rows.filter((r) => r[2][0] === 'ok').length;
  const icon = { ok: 'check_circle', wait: 'hourglass_top', bad: 'cancel', muted: 'radio_button_unchecked' };

  body.innerHTML = `
    <div class="sd-ready-head">
      <div>
        <div class="sd-plc-name">${sdEsc(s.nameTh)} <span class="sd-muted">(${sdEsc(s.studentCode)})</span></div>
        <div class="sd-muted">${sdEsc(s.major ? ictMajorFullName(s.major) : '-')} · ชั้นปี ${sdEsc(s.year || '-')} · GPAX ${s.gpa ? Number(s.gpa).toFixed(2) : '-'} · อาจารย์ที่ปรึกษา ${sdEsc(s.advisorName || '-')}</div>
      </div>
      <div class="sd-ready-score"><b>${doneCount}/${rows.length}</b><small>ขั้นตอนที่ผ่าน</small></div>
    </div>
    <div class="sd-ready-bar"><span style="width:${Math.round((doneCount / rows.length) * 100)}%"></span></div>
    <div class="sd-ready-grid">
      ${rows.map(([ic, label, [tone, text], tab]) => `
        <button type="button" class="sd-ready sd-ready--${tone}" data-goto-tab="${tab}">
          <span class="sd-ready-icon"><span class="material-icons" aria-hidden="true">${ic}</span></span>
          <span class="sd-ready-text"><small>${label}</small><b>${sdEsc(text)}</b></span>
          <span class="material-icons sd-ready-state" aria-hidden="true">${icon[tone]}</span>
        </button>`).join('')}
    </div>
  `;
  body.querySelectorAll('[data-goto-tab]').forEach((b) => b.addEventListener('click', () => showDetailTab(b.dataset.gotoTab, true)));
}

// =====================================================================
// Sidebar หมวดหมู่ (โครงเดียวกับหน้า status-all): สลับแผง + badge สถานะของแต่ละหมวด
// =====================================================================
const DETAIL_TABS = ['profile', 'training', 'cv', 'checklist', 'submission', 'acceptance', 'coop', 'summary'];

function showDetailTab(tab, pushUrl) {
  if (!DETAIL_TABS.includes(tab)) tab = 'profile';
  const btn = document.querySelector(`#sd-nav .status-nav-item[data-tab="${tab}"]`);
  if (!btn || btn.hidden) tab = 'profile';
  document.querySelectorAll('#sd-nav .status-nav-item').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  document.querySelectorAll('.status-all-panel[data-panel]').forEach((p) => p.classList.toggle('is-active', p.dataset.panel === tab));
  if (pushUrl) {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState(null, '', url);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  closeDetailDrawer();
}

function setNavBadge(tab, text, tone, reason) {
  const badge = document.querySelector(`[data-nav-badge="${tab}"]`);
  if (badge) { badge.textContent = text; badge.dataset.tone = tone; }
  const r = document.querySelector(`[data-nav-reason="${tab}"]`);
  if (r) { r.textContent = reason || ''; r.hidden = !reason; }
}

function updateDetailNav(data) {
  const ts = data.trainingSummary || {};
  const trainings = data.trainings || [];
  const companies = data.companies || [];
  const coopPath = isCoopPath(data);

  if (data.student?.isDropped) setNavBadge('profile', 'ดรอป', 'fail');
  else if (data.notInterning?.active) setNavBadge('profile', 'ไม่ไปฝึก', 'pending', 'ยังไม่ไปฝึกงานรอบนี้');
  else setNavBadge('profile', 'ดู', 'muted');

  const pendingTrn = trainings.filter((t) => t.status === 'PENDING').length;
  const tsHours = window.TrainingRules.of(ts.approvedSoft, ts.approvedHard, ts.approvedFacultyHard);
  const trainingDone = window.TrainingRules.isComplete(tsHours);
  if (pendingTrn) setNavBadge('training', `รอตรวจ ${pendingTrn}`, 'pending');
  else setNavBadge('training', trainingDone ? 'ครบ' : `${window.TrainingRules.cappedTotal(tsHours)}/${window.TrainingRules.TOTAL}`, trainingDone ? 'done' : 'todo');

  const cv = data.cv;
  setNavBadge('cv', !cv ? 'ยังไม่ส่ง' : cv.state === 'COMMENTED' ? 'คอมเมนต์แล้ว' : 'รอคอมเมนต์', !cv ? 'muted' : cv.state === 'COMMENTED' ? 'done' : 'pending');

  if (coopPath) {
    ['checklist', 'submission', 'acceptance'].forEach((t) => setNavBadge(t, 'สหกิจ', 'muted'));
  } else {
    const ckPending = companies.filter((c) => !c.checklistStatus || c.checklistStatus === 'PENDING').length;
    const ckApproved = companies.filter((c) => c.checklistStatus === 'APPROVED').length;
    if (!companies.length) setNavBadge('checklist', 'ยังไม่ยื่น', 'muted');
    else if (ckPending) setNavBadge('checklist', `รอตรวจ ${ckPending}`, 'pending');
    else if (ckApproved) setNavBadge('checklist', `ผ่าน ${ckApproved}`, 'done');
    else setNavBadge('checklist', 'ไม่ผ่าน', 'fail');

    const passed = companies.filter((c) => c.interview?.key === 'PASSED').length;
    const submitted = companies.filter((c) => c.interview && c.interview.key !== 'NONE').length;
    setNavBadge('submission', passed ? `ผ่าน ${passed}` : submitted ? `ยื่น ${submitted}` : '-', passed ? 'done' : submitted ? 'pending' : 'muted');

    const wf = data.acceptanceWorkflow;
    const st = wf && wf.companyResponseFileUrl ? wf.companyResponseStatus : '';
    const acc = {
      WAITING_ADVISOR_APPROVAL: ['รอตรวจ', 'pending'],
      ADVISOR_APPROVED: ['รอแอดมิน', 'pending'],
      ACCEPTED: ['อนุมัติแล้ว', 'done'],
      REJECTED: ['ไม่ผ่าน', 'fail'],
    }[st] || ['ยังไม่ส่ง', 'muted'];
    setNavBadge('acceptance', acc[0], acc[1]);
  }

  // หมวดสหกิจ: แสดงเมื่อมีข้อมูลสหกิจ
  const coop = data.coop;
  const hasCoop = Boolean(coop && (coop.active || (coop.history || []).length));
  const coopBtn = document.querySelector('#sd-nav .status-nav-item[data-tab="coop"]');
  if (coopBtn) coopBtn.hidden = !hasCoop;
  if (hasCoop) setNavBadge('coop', coop.active ? coop.active.statusLabel || 'มีใบสมัคร' : 'ประวัติ', coop.active?.status === 'ACCEPTED' ? 'done' : coop.active ? 'pending' : 'muted');

  setNavBadge('summary', 'ดู', 'muted');

  // เปิดหมวดตาม ?tab= (ครั้งแรกหลังข้อมูลมาแล้ว เพราะหมวดสหกิจซ่อน/แสดงตามข้อมูล)
  if (!detailTabsResolved) {
    detailTabsResolved = true;
    const want = new URLSearchParams(window.location.search).get('tab');
    if (want) showDetailTab(want, false);
  }
}
let detailTabsResolved = false;

// ลิ้นชักเมนู (จอ ≤ 900px) + ความสูง header สำหรับ sidebar
function closeDetailDrawer() {
  const shell = document.querySelector('.sd-shell');
  if (!shell || !shell.classList.contains('is-drawer-open')) return;
  shell.classList.remove('is-drawer-open');
  document.documentElement.classList.remove('status-drawer-scroll-lock');
  shell.querySelector('.status-drawer-handle')?.setAttribute('aria-expanded', 'false');
}

function initDetailTabs() {
  const shell = document.querySelector('.sd-shell');
  const nav = document.getElementById('sd-nav');
  if (!shell || !nav) return;
  nav.querySelectorAll('.status-nav-item').forEach((b) => b.addEventListener('click', () => showDetailTab(b.dataset.tab, true)));
  const want = new URLSearchParams(window.location.search).get('tab');
  showDetailTab(want && want !== 'coop' ? want : 'profile', false);

  const headerEl = document.getElementById('header-placeholder');
  if (headerEl) {
    const sync = () => shell.style.setProperty('--status-header-height', `${headerEl.offsetHeight || 70}px`);
    sync();
    if (window.ResizeObserver) new ResizeObserver(sync).observe(headerEl);
  }

  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'status-drawer-handle';
  handle.setAttribute('aria-label', 'เปิดเมนูหมวดหมู่');
  handle.setAttribute('aria-controls', 'sd-sidebar');
  handle.setAttribute('aria-expanded', 'false');
  handle.innerHTML = '<span></span><span></span>';
  const backdrop = document.createElement('div');
  backdrop.className = 'status-drawer-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  shell.append(handle, backdrop);
  handle.addEventListener('click', () => {
    shell.classList.add('is-drawer-open');
    document.documentElement.classList.add('status-drawer-scroll-lock');
    handle.setAttribute('aria-expanded', 'true');
    nav.querySelector('.status-nav-item[aria-current="page"]')?.focus({ preventScroll: true });
  });
  backdrop.addEventListener('click', closeDetailDrawer);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDetailDrawer(); });
}
initDetailTabs();

// เริ่มโหลด
initStudentDetail();

// ⚡ เมื่อมีสัญญาณ Real-time จาก Socket.io ให้อัปเดตรายละเอียดนิสิตทันที
window.addEventListener('app:data-updated', () => {
  initStudentDetail();
});

// สหกิจศึกษา: บริษัทที่นิสิตสมัคร + สถานะ + ขั้นเอกสาร (อ่านอย่างเดียว ทุกบทบาท)
function renderCoopSummary(coop) {
  const section = document.getElementById('student-coop-section');
  const body = document.getElementById('student-coop-body');
  if (!section || !body || !coop || (!coop.active && !(coop.history || []).length)) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const thDate = (v) => (v ? new Date(v).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const color = { SUBMITTED: '#92400E', SENT_TO_COMPANY: '#075985', ACCEPTED: '#166534', REJECTED: '#991B1B', CANCELLED: '#475569', COMPLETED: '#3730A3' };
  let html = '';
  const a = coop.active;
  if (a) {
    html += `<div style="padding:12px 14px; border:1px solid #DDD6FE; background:#F5F3FF; border-radius:12px; font-size:13px; color:#1E293B; line-height:1.7;">
      <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
        <div><strong>${esc(a.companyName)}</strong> · ${esc(a.positionTitle)}</div>
        <span style="font-weight:800; color:${color[a.status] || '#334155'};">${esc(a.statusLabel)}</span>
      </div>
      <div style="font-size:12px; color:#64748B;">สมัครเมื่อ ${esc(thDate(a.createdAt))}${a.statusNote ? ` · หมายเหตุ: ${esc(a.statusNote)}` : ''}</div>
      ${a.status === 'ACCEPTED' ? `<div style="display:flex; flex-direction:column; gap:3px; margin-top:8px;">
        ${(a.docSteps || []).map((d) => `<div style="font-size:12.5px; color:${d.done ? '#166534' : '#94A3B8'};">
          ${d.done ? '✓' : '○'} ${esc(d.label)}${d.done && d.at ? ` (${esc(thDate(d.at))})` : ''}
          ${d.url ? ` · <a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer" style="color:#4338CA; font-weight:600;">เปิดไฟล์</a>` : ''}
        </div>`).join('')}
      </div>` : ''}
      <div style="font-size:11.5px; color:#64748B; margin-top:6px;">เจ้าหน้าที่ฝ่ายฝึกงานดำเนินการเอกสารสหกิจ — อาจารย์ที่ปรึกษาไม่ต้องอนุมัติ</div>
    </div>`;
  }
  const history = coop.history || [];
  if (history.length) {
    html += `<details style="margin-top:${a ? 10 : 0}px;" ${a ? '' : 'open'}>
      <summary style="cursor:pointer; font-size:12.5px; font-weight:700; color:#475569;">ประวัติใบสมัครสหกิจ (ไม่ผ่าน / ยกเลิก / จบรอบแล้ว) (${history.length})</summary>
      ${history.map((h) => `<div style="margin-top:6px; padding:8px 12px; border:1px solid #E2E8F0; border-radius:10px; background:#F8FAFC; font-size:12.5px;">
        <strong>${esc(h.companyName)}</strong> · ${esc(h.positionTitle)} · <span style="font-weight:700; color:${color[h.status] || '#334155'};">${esc(h.statusLabel)}</span>
        <span style="color:#94A3B8;">(สมัคร ${esc(thDate(h.createdAt))})</span>
        ${h.statusNote ? `<div style="color:#475569;">เหตุผล: ${esc(h.statusNote)}</div>` : ''}
      </div>`).join('')}
    </details>`;
  }
  body.innerHTML = html;
  section.style.display = 'block';
}

