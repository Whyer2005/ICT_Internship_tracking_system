// @ts-nocheck
// advisor_checklist_review.js — หน้าตรวจ Checklist นิสิตสำหรับอาจารย์ที่ปรึกษา (Figma ภาพที่ 4 & 5)

const params = new URLSearchParams(window.location.search);
const studentId = params.get('studentId');

document.addEventListener('DOMContentLoaded', () => {
  if (!studentId) {
    alert('ไม่พบรหัสนิสิตที่ต้องการตรวจสอบ');
    window.location.href = '/advisor-dashboard';
    return;
  }
  loadStudentChecklistData();
});

let isActingAsAdvisor = true;
let isActingAsCourseAdmin = false;
let courseAdminHome = '/course-dashboard';
// บริษัทที่อาจารย์อนุญาตให้นิสิตแก้ไขข้อมูลบริษัท/ผู้ติดต่อ (หลังอนุมัติ Checklist)
let editUnlockedCompanyIds: number[] = [];
// ข้อมูลบริษัท/ผู้ติดต่อที่นิสิตกรอกใน Checklist (เก็บใน InternshipPlacement)
let currentPlacement = null;

async function loadStudentChecklistData() {
  const container = document.getElementById('companies-checklist-container');
  const subtitle = document.getElementById('student-info-subtitle');

  try {
    try {
      const meRes = await fetch('/auth/me');
      const meData = await meRes.json();
      if (meData.authenticated) {
        const activeRole = meData.user.activeRole || meData.user.role;
        const activeRoleMode = meData.user.activeRoleMode || activeRole;
        isActingAsAdvisor = Boolean(activeRole === 'ADVISOR' || activeRoleMode === 'ADVISOR');
        isActingAsCourseAdmin = Boolean(activeRole === 'COURSE_ADMIN' || activeRole === 'ADMIN' || activeRoleMode === 'COURSE_INSTRUCTOR');
        // บทบาท ADMIN (ไม่ใช่โหมดอาจารย์ประจำวิชา) กลับหน้าแอดมิน · นอกนั้นกลับหน้าอาจารย์ประจำวิชา
        courseAdminHome = activeRole === 'ADMIN' && activeRoleMode !== 'COURSE_INSTRUCTOR' ? '/admin-dashboard' : '/course-dashboard';

        const backBtn = document.getElementById('checklist-review-back-btn') || document.querySelector('a[href*="dashboard"]');
        const backText = document.getElementById('checklist-review-back-text');
        if (backBtn) {
          if (isActingAsCourseAdmin) {
            backBtn.href = courseAdminHome;
            if (backText) backText.textContent = 'กลับไปหน้า Dashboard ภาพรวม';
          } else {
            // เปิดมาจากคิว "Checklist รอตรวจ" (CR-044) → กลับไปที่คิวเดิม
            const fromQueue = new URLSearchParams(window.location.search).get('from') === 'queue';
            backBtn.href = fromQueue ? '/advisor-dashboard?ws=checklist' : '/advisor-dashboard';
            if (backText) backText.textContent = fromQueue ? 'กลับไปคิว Checklist รอตรวจ' : 'กลับไปหน้า Dashboard ที่ปรึกษา';
          }
        }
      }
    } catch (_) {}

    const res = await fetch(`/api/advisor/students/${studentId}/checklist`);
    const data = await res.json();

    if (!data.success) {
      const targetDashboard = isActingAsCourseAdmin ? courseAdminHome : '/advisor-dashboard';
      container.innerHTML = `
        <div class="bg-white rounded-2xl p-12 text-center shadow-sm border border-gray-200">
          <span class="material-icons text-5xl text-red-500 mb-3">error_outline</span>
          <p class="text-gray-700 text-lg font-medium">${data.message || 'ไม่สามารถโหลดข้อมูลได้'}</p>
          <a href="${targetDashboard}" class="inline-block mt-4 px-6 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium no-underline">
            กลับหน้า Dashboard
          </a>
        </div>
      `;
      return;
    }

    const { student, sections, companies, canReview, acceptanceWorkflow, archivedApplications } = data;
    const effectiveCanReview = Boolean(canReview && isActingAsAdvisor);

    // อัปเดตข้อมูลหัวเว็บ
    if (subtitle) {
      subtitle.textContent = `รหัสนิสิต: ${student.studentCode} | ชื่อ: ${student.nameTh} (${student.nameEn}) | ชั้นปี: ${student.year || '-'} | อีเมล: ${student.email}`;
    }

    container.innerHTML = '';

    // ถ้าไม่มีสิทธิ์ประเมิน (เช่น เปิดดูในบทบาท Course Admin หรืออาจารย์ท่านอื่นที่ไม่ใช่ที่ปรึกษาของนิสิตคนนี้) ให้แสดง Banner โหมดดูข้อมูลเท่านั้น
    if (!effectiveCanReview) {
      const banner = document.createElement('div');
      banner.className = 'mb-6 p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-3 text-amber-800 shadow-sm';
      banner.innerHTML = `
        <span class="material-icons text-amber-600 text-2xl">visibility</span>
        <div>
          <p class="font-bold text-sm">โหมดดูข้อมูลเท่านั้น (Read-Only)</p>
          <p class="text-xs text-amber-700">
            ${isActingAsCourseAdmin
              ? 'คุณกำลังเปิดดูในบทบาท "อาจารย์ประจำวิชา" — การประเมินผล Checklist และตรวจแบบตอบรับเป็นหน้าที่ของอาจารย์ที่ปรึกษา'
              : 'คุณไม่ได้เป็นอาจารย์ที่ปรึกษาของนิสิตคนนี้ จึงไม่สามารถประเมินหรือเปลี่ยนสถานะ Checklist ได้'
            }
          </p>
        </div>
      `;
      container.appendChild(banner);
    }

    // บริษัทที่นิสิตพิมพ์เพิ่มเองและยังไม่อยู่ในฐานข้อมูลกลาง → ชวนไปยืนยันชื่อ / ยุบรวม (CR-042) — โหลดแยก ไม่ให้หน้าช้า
    if (effectiveCanReview && companies && companies.length > 0) {
      const newCompanyBanner = document.createElement('div');
      container.appendChild(newCompanyBanner);
      showNewCompanyHint(newCompanyBanner, companies.map((c) => c.id));
    }

    // 1. ถ้ามีใบตอบรับที่นิสิตอัปโหลดส่งมา ให้อาจารย์ที่ปรึกษาตรวจอนุมัติก่อนส่งให้ Super Admin
    if (acceptanceWorkflow && acceptanceWorkflow.companyResponseFileUrl) {
      const acceptanceCard = renderAcceptanceReviewCard(acceptanceWorkflow, effectiveCanReview);
      if (acceptanceCard) container.appendChild(acceptanceCard);
    }

    // 2. ถ้าไม่มีบริษัทรอบปัจจุบัน (เช่น เพิ่งถูกปฏิเสธและยังไม่ยื่นบริษัทใหม่)
    if (!companies || companies.length === 0) {
      const emptyCard = document.createElement('div');
      emptyCard.className = 'bg-white rounded-2xl p-8 text-center shadow-sm border border-gray-200 mb-6';
      if (archivedApplications && archivedApplications.length > 0) {
        emptyCard.innerHTML = `
          <span class="material-icons text-5xl text-amber-500 mb-2">pending_actions</span>
          <h4 class="text-gray-800 text-lg font-bold">นิสิตอยู่ระหว่างรอกรอก Checklist สถานประกอบการแห่งใหม่ (รอบที่ ${archivedApplications.length + 1})</h4>
          <p class="text-gray-500 text-sm mt-1">รอบก่อนหน้าได้รับการบันทึกผลและปลดล็อกเรียบร้อยแล้ว อาจารย์สามารถดูประวัติรอบก่อนหน้าได้ที่ด้านล่าง</p>
        `;
      } else {
        emptyCard.innerHTML = `
          <span class="material-icons text-5xl text-gray-400 mb-3">info</span>
          <p class="text-gray-600 text-lg font-medium">นิสิตยังไม่ได้เพิ่มข้อมูลบริษัทหรือกรอก Checklist</p>
        `;
      }
      container.appendChild(emptyCard);
    } else {
      // นิสิตยื่น Checklist หลายบริษัท → แถบเลือกบริษัท แสดง/ประเมินทีละบริษัท (สลับในหน้าเดิม)
      const multiTabs = companies.length > 1 ? renderAdvisorCompanyTabs(companies, data.needsCompanyChoice) : null;
      if (multiTabs) container.appendChild(multiTabs);

      // Render บริษัทรอบปัจจุบัน
      companies.forEach((comp, idx) => {
        editUnlockedCompanyIds = Array.isArray(data.editUnlockedCompanyIds) ? data.editUnlockedCompanyIds : [];
        currentPlacement = data.placement || null;
        // ออกหนังสือขอความอนุเคราะห์แล้ว → เปลี่ยนผล Checklist ไม่ได้ (BR-45.1) จนกว่าเจ้าหน้าที่จะยกเลิกหนังสือ
        const letterLock = comp.checklistStatus === 'APPROVED' && acceptanceWorkflow && acceptanceWorkflow.requestLetterIssued
          ? `ออกหนังสือขอความอนุเคราะห์แล้ว (เลขที่ ${acceptanceWorkflow.requestLetterDocNo || '-'}) จึงเปลี่ยนผล Checklist ไม่ได้ — ถ้าต้องแก้ ติดต่อเจ้าหน้าที่ให้ยกเลิกหนังสือก่อน`
          : '';
        const card = renderCompanyReviewCard(comp, sections, idx, effectiveCanReview, letterLock);
        container.appendChild(card);
      });
    }

    // 3. แสดงประวัติรอบก่อนหน้า (Archive) แบบ Accordion (ตามข้อกำหนด SCRUM-73)
    if (archivedApplications && archivedApplications.length > 0) {
      const archiveSection = renderArchivedApplicationsSection(archivedApplications);
      if (archiveSection) container.appendChild(archiveSection);
    }

    // ถ้ามี companyId ส่งมาเจาะจง ให้เลื่อนจอไปยังการ์ดของบริษัทนั้นทันที
    const targetCompId = params.get('companyId');
    if (companies && companies.length > 1) {
      // หลายบริษัท: แสดงบริษัทที่ระบุ / ไม่ระบุ → บริษัทแรกที่รอตรวจ
      const firstPending = companies.find((c) => c.checklistStatus === 'PENDING') || companies[0];
      const wanted = companies.find((c) => String(c.id) === String(targetCompId)) || firstPending;
      window.showAdvisorCompany(wanted.id, false);
    } else if (targetCompId) {
      setTimeout(() => {
        const targetEl = document.getElementById(`company-card-${targetCompId}`);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 150);
    }

  } catch (err) {
    console.error('Error loading student checklist data:', err);
    container.innerHTML = `
      <div class="bg-white rounded-2xl p-12 text-center shadow-sm border border-gray-200">
        <p class="text-red-500 font-medium">เกิดข้อผิดพลาดในการเชื่อมต่อกับเซิร์ฟเวอร์</p>
      </div>
    `;
  }
}

// ข้อมูลสถานประกอบการที่นิสิตกรอกใน Checklist (แสดงแบบอ่านอย่างเดียว ให้ตรงกับหน้าของนิสิต)
function renderCompanyInfoBlock(comp) {
  // นิสิตยื่น Checklist ได้หลายบริษัท → ข้อมูลบริษัท/ผู้ติดต่อแยกต่อบริษัท (comp.info จาก server)
  // ข้อมูลเก่าที่ไม่มี info: ใช้ placement เฉพาะเมื่อชื่อบริษัทตรงกัน
  const plc = currentPlacement;
  const p = comp.info || (plc && (!plc.companyNameTh || (comp.name && plc.companyNameTh.trim() === comp.name.trim())) ? plc : null);
  if (!p) {
    return `
      <div class="px-6 py-3">
        <div style="padding:12px 16px; background:#F8FAFC; border:1px dashed #CBD5E1; border-radius:10px; font-size:13px; color:#64748B;">
          ยังไม่มีข้อมูลสถานประกอบการ/ผู้ติดต่อสำหรับบริษัทนี้
        </div>
      </div>`;
  }
  const field = (label, value, full = false) => `
    <div${full ? ' style="grid-column: 1 / -1;"' : ''}>
      <div style="font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">${label}</div>
      <div style="padding:8px 12px; font-size:13px; color:#0F172A; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:8px; min-height:36px; word-break:break-word;">
        ${p[value] && String(p[value]).trim() ? escapeHtmlText(p[value]) : '<span style="color:#94A3B8;">-</span>'}
      </div>
    </div>`;
  // ที่อยู่ + ปุ่ม "ดูแผนที่" (มีหมุดที่นิสิตปัก → เปิดที่พิกัด / ไม่มี → ค้นหาด้วยชื่อบริษัท + ที่อยู่)
  const mapHelper = window.IctCompanyMap;
  const mapUrl = mapHelper
    ? mapHelper.mapUrl(p.companyAddress, p.latitude, p.longitude, mapHelper.coords(p.latitude, p.longitude) ? '' : (p.companyNameTh || comp.name))
    : '';
  const hasPin = Boolean(mapHelper && mapHelper.coords(p.latitude, p.longitude));
  // มีหมุด → เปิดหน้าต่างแผนที่ในหน้า (ดูอย่างเดียว แก้ไม่ได้) / ไม่มีหมุด → ค้นหาใน Google Maps แท็บใหม่
  const mapBtn = hasPin && mapHelper.openViewerFromBtn
    ? `<button type="button" onclick="window.IctCompanyMap.openViewerFromBtn(this)" title="ดูตำแหน่งที่นิสิตปักหมุดไว้"
          data-lat="${escapeHtmlText(p.latitude)}" data-lng="${escapeHtmlText(p.longitude)}"
          data-name="${escapeHtmlText(p.companyNameTh || comp.name || '')}"
          data-address="${escapeHtmlText(p.companyAddress || '')}" data-province="${escapeHtmlText(p.province || '')}"
          style="display:inline-flex; align-items:center; gap:4px; flex:0 0 auto; padding:8px 14px; background:#1D4ED8; color:#FFFFFF; border:0; border-radius:8px; font-family:inherit; font-size:13px; font-weight:700; white-space:nowrap; cursor:pointer;">
          <span class="material-icons" style="font-size:18px;" aria-hidden="true">location_on</span>ดูแผนที่
        </button>`
    : mapUrl
    ? `<a href="${escapeHtmlText(mapUrl)}" target="_blank" rel="noopener noreferrer" title="เปิดแผนที่ในแท็บใหม่"
          style="display:inline-flex; align-items:center; gap:4px; flex:0 0 auto; padding:8px 14px; background:#1D4ED8; color:#FFFFFF; border-radius:8px; font-size:13px; font-weight:700; text-decoration:none; white-space:nowrap;">
          <span class="material-icons" style="font-size:18px;" aria-hidden="true">location_on</span>ดูแผนที่
        </a>`
    : `<span title="ยังไม่มีที่อยู่" style="display:inline-flex; align-items:center; gap:4px; flex:0 0 auto; padding:8px 14px; background:#E2E8F0; color:#94A3B8; border-radius:8px; font-size:13px; font-weight:700; white-space:nowrap;">
          <span class="material-icons" style="font-size:18px;" aria-hidden="true">location_off</span>ดูแผนที่
        </span>`;
  const addressField = `
    <div style="grid-column: 1 / -1;">
      <div style="font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">ที่อยู่สถานประกอบการ / แหล่งฝึกงาน</div>
      <div style="display:flex; align-items:stretch; gap:8px;">
        <div style="flex:1 1 auto; min-width:0; padding:8px 12px; font-size:13px; color:#0F172A; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:8px; min-height:36px; word-break:break-word;">
          ${p.companyAddress && String(p.companyAddress).trim() ? escapeHtmlText(p.companyAddress) : '<span style="color:#94A3B8;">-</span>'}
        </div>
        ${mapBtn}
      </div>
      ${hasPin ? `<div style="margin-top:4px; font-size:11.5px; color:#047857; display:flex; align-items:center; gap:4px;">
          <span class="material-icons" style="font-size:14px;" aria-hidden="true">push_pin</span>นิสิตปักหมุดตำแหน่งไว้แล้ว
        </div>` : ''}
    </div>`;
  return `
      <div class="px-6 py-3">
        <div style="padding:16px 18px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:12px;">
          <div style="display:flex; align-items:center; gap:8px; margin-bottom:12px;">
            <span class="material-icons" style="color:#4338CA; font-size:22px;">apartment</span>
            <h4 style="font-size:14px; font-weight:800; color:#1E1B4B; margin:0;">
              ข้อมูลสถานประกอบการและตำแหน่งงานสำหรับออกหนังสือขอความอนุเคราะห์ (+แบบตอบรับ)
            </h4>
          </div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px;">
            ${field('ตำแหน่งที่เข้าฝึกงาน', 'position')}
            ${field('จังหวัดที่ตั้งสถานประกอบการ', 'province')}
            ${field('ชื่อบุคคลที่ให้ทำหนังสือขอความอนุเคราะห์ (เรียน...)', 'contactPersonName')}
            ${field('ตำแหน่งบุคคลที่ให้ทำหนังสือขอความอนุเคราะห์', 'contactPersonPosition')}
            ${addressField}
            ${field('เบอร์โทรติดต่อสถานประกอบการ', 'companyPhone1')}
            ${field('เบอร์โทรติดต่อ (สำรอง)', 'companyPhone2')}
            ${field('Email สถานประกอบการ', 'companyEmail')}
          </div>
        </div>
      </div>`;
}

function renderCompanyReviewCard(comp, sections, index, canReview = true, letterLock = '') {
  const card = document.createElement('div');
  card.className = 'company-card';
  card.id = `company-card-${comp.id}`;

  // Map คำตอบของบริษัทนี้
  const answersMap = {};
  if (comp.answers && Array.isArray(comp.answers)) {
    comp.answers.forEach(a => {
      answersMap[a.checklistItemId] = a;
    });
  }

  // สร้างตาราง 5 Sections
  let sectionsHtml = '';
  sections.forEach(sec => {
    let rowsHtml = '';
    sec.items.forEach(item => {
      const ans = answersMap[item.id] || { checked: false, detail: '' };
      const isChecked = ans.checked === true || ans.checked === 'true';

      rowsHtml += `
        <tr>
          <td class="desc-col">${item.description}</td>
          <td class="check-col">
            <input type="checkbox" class="custom-checkbox" ${isChecked ? 'checked' : ''} disabled />
          </td>
          <td class="detail-col">
            <input type="text" class="detail-input" value="${ans.detail || '-'}" readonly />
          </td>
        </tr>
      `;
    });

    sectionsHtml += `
      <div class="px-6 py-2">
        <h3 class="section-title">
          <span class="material-icons text-blue-600">bookmark</span>
          ${sec.title}
        </h3>
        <table class="checklist-table">
          <thead>
            <tr>
              <th>รายละเอียดที่ต้องพิจารณา</th>
              <th>Checklist</th>
              <th>รายละเอียดเพิ่ม</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;
  });

  // สถานะปัจจุบัน Badge
  let badgeBg = 'bg-yellow-400 text-gray-900';
  let badgeText = '☐ รอผล';
  if (comp.checklistStatus === 'APPROVED') {
    badgeBg = 'bg-green-500 text-white';
    badgeText = '✓ อาจารย์รีวิวแล้ว';
  } else if (comp.checklistStatus === 'REJECTED') {
    badgeBg = 'bg-red-500 text-white';
    badgeText = '✗ ไม่ผ่าน';
  }

  card.innerHTML = `
    <!-- Accordion Header -->
    <div class="company-header" onclick="toggleCompanyAccordion(${comp.id})">
      <div class="flex items-center gap-3 flex-1">
        <span class="material-icons text-2xl">business</span>
        <span class="text-lg font-bold tracking-wide">${comp.name || 'บริษัท...'}</span>
        <span id="badge-company-${comp.id}" class="text-xs px-3 py-1 rounded-full font-semibold ml-2 ${badgeBg}">
          ${badgeText}
        </span>
      </div>
      <div class="flex items-center gap-2">
        <span id="chevron-${comp.id}" class="material-icons text-3xl transition-transform duration-200">expand_less</span>
      </div>
    </div>

    <!-- Accordion Body -->
    <div id="body-${comp.id}" class="company-body p-4 bg-white" style="display: block;">
      ${renderCompanyInfoBlock(comp)}
      ${sectionsHtml}

      <!-- ส่วนผลการประเมินด้านล่าง -->
      <div class="border-t border-gray-200 mt-8 pt-8 px-6 pb-6 bg-gray-50/50 rounded-2xl">
        <div class="max-w-xl mx-auto space-y-6">

          ${canReview && !letterLock ? `
          <!-- Dropdown สถานะผลรีวิว -->
          <div>
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
              <label class="block text-base font-bold text-gray-800" for="review-status-${comp.id}">สถานะผลรีวิว</label>
              <button type="button" onclick="window.openCompanyAdvisories()" style="display:inline-flex; align-items:center; gap:6px; padding:7px 14px; border:1px solid #C7D2FE; border-radius:10px; background:#fff; color:#3730A3; font-size:14px; font-weight:700; cursor:pointer;">
                <span class="material-icons" style="font-size:18px;" aria-hidden="true">fact_check</span>ดูบริษัทที่ควรพิจารณา
              </button>
            </div>
            <div class="relative">
              <select id="review-status-${comp.id}" class="w-full text-base font-semibold py-3 px-4 rounded-xl border border-gray-300 shadow-sm focus:outline-none focus:border-blue-500 cursor-pointer ${
                comp.checklistStatus === 'APPROVED' ? 'bg-green-100 text-green-800' :
                comp.checklistStatus === 'REJECTED' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'
              }" onchange="updateSelectColor(this)">
                <option value="PENDING" ${comp.checklistStatus === 'PENDING' ? 'selected' : ''} class="bg-white text-gray-800">
                  รอผล
                </option>
                <option value="APPROVED" ${comp.checklistStatus === 'APPROVED' ? 'selected' : ''} class="bg-white text-gray-800">
                  อาจารย์รีวิวแล้ว
                </option>
                <option value="REJECTED" ${comp.checklistStatus === 'REJECTED' ? 'selected' : ''} class="bg-white text-gray-800">
                  ไม่ผ่าน/ทำ check list เพิ่ม
                </option>
              </select>
            </div>
          </div>

          <!-- ช่องคอมเมนต์ /หมายเหตุปัญหา -->
          <div>
            <label class="block text-base font-bold text-gray-800 mb-2">
              คอมเมนต์ /หมายเหตุปัญหา
            </label>
            <textarea id="review-note-${comp.id}" rows="3" class="w-full p-3.5 bg-gray-100 border border-gray-300 rounded-xl text-gray-800 text-sm focus:bg-white focus:outline-none focus:border-blue-500 transition" placeholder="หมายเหตุ">${comp.checklistNote || ''}</textarea>
          </div>

          ${comp.checklistStatus === 'APPROVED' ? renderInfoEditUnlockBox(comp.id, editUnlockedCompanyIds.includes(comp.id)) : ''}

          <!-- ปุ่มยืนยันและบันทึก (ภาพที่ 5: ปุ่มสีเขียวขนาดใหญ่) -->
          <div class="flex justify-center pt-4">
            <button type="button" onclick="saveCompanyChecklistReview(${comp.id})" class="w-full sm:w-auto px-12 py-3.5 bg-[#00C853] hover:bg-[#00B248] text-white text-lg font-bold rounded-2xl shadow-md hover:shadow-lg transition cursor-pointer border-none flex items-center justify-center gap-2">
              <span class="material-icons text-2xl">check_circle</span>
              <span>ยืนยันและบันทึก</span>
            </button>
          </div>
          ` : `
          <!-- แสดงผลสถานะแบบ Read-Only สำหรับผู้ที่ไม่มีสิทธิ์ประเมิน เช่น Admin หรืออาจารย์ท่านอื่น / หรือออกหนังสือแล้ว -->
          <div class="space-y-4">
            ${letterLock ? `
            <div class="p-3.5 rounded-xl text-sm flex items-start gap-2" style="background:#FFFBEB; border:1px solid #FCD34D; color:#92400E;">
              <span class="material-icons" style="font-size:18px;">lock</span>
              <span>${letterLock}</span>
            </div>` : ''}
            <div>
              <span class="block text-sm font-semibold text-gray-600 mb-2">สถานะผลการตรวจ Checklist ปัจจุบัน:</span>
              <span class="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold ${
                comp.checklistStatus === 'APPROVED' ? 'bg-green-100 text-green-800 border border-green-200' :
                comp.checklistStatus === 'REJECTED' ? 'bg-red-100 text-red-800 border border-red-200' : 'bg-yellow-100 text-yellow-800 border border-yellow-200'
              }">
                <span class="material-icons text-base">${comp.checklistStatus === 'APPROVED' ? 'check_circle' : comp.checklistStatus === 'REJECTED' ? 'cancel' : 'hourglass_empty'}</span>
                <span>${comp.checklistStatus === 'APPROVED' ? 'อาจารย์รีวิวแล้ว (ผ่าน)' : comp.checklistStatus === 'REJECTED' ? 'ไม่ผ่าน/ทำ check list เพิ่ม' : 'รอผลการตรวจ'}</span>
              </span>
            </div>
            <div>
              <span class="block text-sm font-semibold text-gray-600 mb-1.5">คอมเมนต์ / หมายเหตุปัญหา:</span>
              <div class="p-3.5 bg-gray-100 border border-gray-200 rounded-xl text-gray-700 text-sm min-h-[44px]">
                ${comp.checklistNote ? comp.checklistNote : '<span class="text-gray-400 italic">ไม่มีหมายเหตุ</span>'}
              </div>
            </div>
            ${canReview && letterLock && comp.checklistStatus === 'APPROVED' ? renderInfoEditUnlockBox(comp.id, editUnlockedCompanyIds.includes(comp.id)) : ''}
          </div>
          `}

        </div>
      </div>
    </div>
  `;

  return card;
}

// กล่องอนุญาตให้นิสิตแก้ไขข้อมูลบริษัท/ผู้ติดต่อ หลัง Checklist อนุมัติแล้ว (สถานะยังคงอนุมัติ)
function renderInfoEditUnlockBox(companyId, isUnlocked) {
  return `
          <div id="info-edit-box-${companyId}" style="padding:14px 16px; border-radius:12px; border:1px solid ${isUnlocked ? '#FCD34D' : '#E2E8F0'}; background:${isUnlocked ? '#FFFBEB' : '#FFFFFF'};">
            <div style="font-size:14px; font-weight:700; color:#1E293B; display:flex; align-items:center; gap:6px;">
              <span class="material-icons" style="font-size:18px; color:${isUnlocked ? '#D97706' : '#64748B'};">${isUnlocked ? 'lock_open' : 'lock'}</span>
              ${isUnlocked ? 'นิสิตแก้ไขข้อมูลบริษัท/ผู้ติดต่อได้อยู่' : 'ข้อมูลบริษัท/ผู้ติดต่อถูกล็อก (อนุมัติแล้ว)'}
            </div>
            <div style="font-size:12px; color:#64748B; margin:4px 0 10px;">
              ใช้เมื่อนิสิตต้องแก้ไข เช่น ชื่อผู้รับหนังสือ เบอร์โทร ที่อยู่ — ชื่อบริษัทและคำตอบ Checklist แก้ไม่ได้ และสถานะยังคงอนุมัติ (นิสิตบันทึกได้ 1 ครั้งแล้วล็อกอัตโนมัติ)
            </div>
            <button type="button" onclick="window.toggleInfoEditUnlock(${companyId}, ${isUnlocked ? 'false' : 'true'})"
              style="background:${isUnlocked ? '#FFFFFF' : '#F59E0B'}; color:${isUnlocked ? '#B45309' : '#FFFFFF'}; border:1px solid #F59E0B; padding:7px 14px; border-radius:8px; font-size:12.5px; font-weight:700; cursor:pointer;">
              ${isUnlocked ? 'ยกเลิกการอนุญาตแก้ไข' : 'อนุญาตให้นิสิตแก้ไขข้อมูลบริษัท/ผู้ติดต่อ'}
            </button>
          </div>`;
}

window.toggleInfoEditUnlock = async function(companyId, allow) {
  if (allow && !confirm('อนุญาตให้นิสิตแก้ไขข้อมูลบริษัท/ผู้ติดต่อใช่หรือไม่? (สถานะ Checklist ยังคงอนุมัติ)')) return;
  try {
    const res = await fetch(`/api/advisor/companies/${companyId}/allow-info-edit`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allow }),
    });
    const data = await res.json();
    if (!data.success) {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'บันทึกไม่สำเร็จ'));
      return;
    }
    editUnlockedCompanyIds = allow
      ? [...editUnlockedCompanyIds.filter(id => id !== companyId), companyId]
      : editUnlockedCompanyIds.filter(id => id !== companyId);
    const box = document.getElementById(`info-edit-box-${companyId}`);
    if (box) box.outerHTML = renderInfoEditUnlockBox(companyId, allow);
    alert('✅ ' + data.message);
  } catch (err) {
    console.error('Error toggling info edit unlock:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อกับเซิร์ฟเวอร์');
  }
};

// Toggle Accordion
window.toggleCompanyAccordion = function(companyId) {
  const body = document.getElementById(`body-${companyId}`);
  const chevron = document.getElementById(`chevron-${companyId}`);
  if (!body) return;

  if (body.style.display === 'none') {
    body.style.display = 'block';
    if (chevron) chevron.style.transform = 'rotate(0deg)';
  } else {
    body.style.display = 'none';
    if (chevron) chevron.style.transform = 'rotate(-180deg)';
  }
};

// เปลี่ยนสี Dropdown ตามสถานะที่เลือก
window.updateSelectColor = function(selectEl) {
  selectEl.classList.remove('bg-green-100', 'text-green-800', 'bg-red-100', 'text-red-800', 'bg-yellow-100', 'text-yellow-800');
  if (selectEl.value === 'APPROVED') {
    selectEl.classList.add('bg-green-100', 'text-green-800');
  } else if (selectEl.value === 'REJECTED') {
    selectEl.classList.add('bg-red-100', 'text-red-800');
  } else {
    selectEl.classList.add('bg-yellow-100', 'text-yellow-800');
  }
};

// บันทึกผลการตรวจ Checklist ของบริษัท
window.saveCompanyChecklistReview = async function(companyId) {
  const selectEl = document.getElementById(`review-status-${companyId}`);
  const noteEl = document.getElementById(`review-note-${companyId}`);
  if (!selectEl) {
    alert('คุณไม่มีสิทธิ์ประเมิน Checklist สำหรับบริษัทนี้ (สิทธิ์นี้เป็นของอาจารย์ที่ปรึกษาเท่านั้น)');
    return;
  }
  const status = selectEl.value;
  const note = noteEl ? noteEl.value.trim() : '';

  try {
    const res = await fetch(`/api/advisor/companies/${companyId}/checklist-review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, note }),
    });
    const data = await res.json();

    if (data.success) {
      alert('✅ บันทึกผลการตรวจ Checklist เรียบร้อยแล้ว');
      
      // อัปเดตสถานะในแถบเลือกบริษัท (กรณีนิสิตยื่นหลายบริษัท)
      const tabPill = document.getElementById(`adv-ctab-status-${companyId}`);
      if (tabPill) {
        const st = ADV_CTAB_STATUS[status] || ADV_CTAB_STATUS.PENDING;
        tabPill.textContent = st.text;
        tabPill.style.background = st.bg;
        tabPill.style.color = st.fg;
      }

      // อัปเดต badge บนหัว Accordion
      const badge = document.getElementById(`badge-company-${companyId}`);
      if (badge) {
        badge.className = 'text-xs px-3 py-1 rounded-full font-semibold ml-2';
        if (status === 'APPROVED') {
          badge.className += ' bg-green-500 text-white';
          badge.textContent = '✓ อาจารย์รีวิวแล้ว';
        } else if (status === 'REJECTED') {
          badge.className += ' bg-red-500 text-white';
          badge.textContent = '✗ ไม่ผ่าน';
        } else {
          badge.className += ' bg-yellow-400 text-gray-900';
          badge.textContent = '☐ รอผล';
        }
      }
    } else {
      alert('เกิดข้อผิดพลาด: ' + data.message);
    }
  } catch (err) {
    console.error('Error saving checklist review:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อกับเซิร์ฟเวอร์');
  }
};

function escapeHtmlText(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// แถบแจ้ง "บริษัทใหม่ ยังไม่อยู่ในฐานข้อมูลกลาง" ของ Checklist นี้ (CR-042) — กดไปหน้าบริษัทใหม่รอตรวจของอาจารย์ที่ปรึกษา
async function showNewCompanyHint(el, companyIds) {
  try {
    const res = await fetch('/api/advisor/company-review');
    const data = await res.json();
    if (!data.success) return;
    const ids = new Set(companyIds);
    const items = (data.items || [])
      .filter((item) => (item.students || []).some((r) => (r.companyIds || []).some((id) => ids.has(id))));
    if (items.length === 0) return;
    const names = items.map((item) => item.name);
    // บริษัทเดิมแต่จังหวัดใหม่ (SCRUM-193) → ชื่อตรวจแล้ว เหลือยืนยันสาขา
    const branch = items.every((item) => item.isBranch);
    el.setAttribute('style', 'margin-bottom:24px; padding:14px 18px; border:1px solid #BFDBFE; border-radius:16px; background:#EFF6FF; color:#1E3A8A; display:flex; align-items:center; gap:12px; flex-wrap:wrap;');
    el.innerHTML = `
      <span class="material-icons" style="color:#2563EB;" aria-hidden="true">domain_add</span>
      <div style="flex:1; min-width:220px; font-size:13.5px; line-height:1.6;">
        ${branch
          ? `<strong>บริษัทเดิม แต่จังหวัดใหม่:</strong> ${items.map((i) => `"${escapeHtmlText(i.name)}" ที่ ${escapeHtmlText(i.province)} (ในระบบมีที่ ${escapeHtmlText((i.otherBranches || []).join(', '))})`).join(', ')}<br>
        ยืนยันสาขานี้ หรือให้นิสิตแก้จังหวัด ได้ที่เมนู "บริษัทใหม่รอตรวจ"`
          : `<strong>บริษัทใหม่ ยังไม่อยู่ในฐานข้อมูลกลาง:</strong> ${names.map((n) => `"${escapeHtmlText(n)}"`).join(', ')}<br>
        ยืนยันชื่อ (แก้ตัวสะกดได้) หรือยุบรวมกับบริษัทที่มีอยู่แล้ว ได้ที่เมนู "บริษัทใหม่รอตรวจ"`}
      </div>
      <a href="/advisor-dashboard?ws=companies" style="padding:8px 14px; border-radius:10px; background:#4338CA; color:#FFFFFF; font-size:13px; font-weight:700; text-decoration:none; white-space:nowrap;">${branch ? 'ไปยืนยันสาขา' : 'ไปตรวจบริษัทใหม่'}</a>`;
  } catch (err) {
    console.error('Load new company hint error:', err);
  }
}

function renderAcceptanceReviewCard(wf, canReview) {
  // ส่งกลับให้แก้แล้ว รอนิสิตอัปโหลดใหม่ (BR-41.1)
  if (wf && !wf.companyResponseFileUrl && wf.advisorAcceptanceStatus === 'RETURNED' && wf.companyResponseStatus === 'WAITING_RESPONSE') {
    const box = document.createElement('div');
    box.className = 'mb-6 p-4 rounded-2xl';
    box.style.cssText = 'background:#FFFBEB; border:1px solid #FCD34D; color:#92400E; font-size:13px;';
    box.innerHTML = `<b>↩ ส่งแบบตอบรับกลับให้นิสิตแก้แล้ว</b> (${escapeHtmlText(wf.companyName || 'บริษัท')}) — ${escapeHtmlText(wf.advisorAcceptanceNote || '-')}<br><span style="color:#B45309;">รอนิสิตอัปโหลดฉบับใหม่ แล้วจะกลับมาอยู่ในคิวตรวจ</span>`;
    return box;
  }
  if (!wf || !wf.companyResponseFileUrl) return null;
  const card = document.createElement('div');
  card.className = 'mb-6 p-6 bg-white rounded-2xl shadow-sm border border-indigo-200';
  
  const ocr = wf.companyResponseOcr;
  let ocrBoxHtml = '';
  if (ocr && ocr.status === 'DONE') {
    const isAccepted = ocr.result === 'ACCEPTED';
    const confPct = Math.round((Number(ocr.confidence) || 0.85) * 100);
    ocrBoxHtml = `
      <div style="background:${isAccepted ? '#ECFDF5' : '#FEF2F2'}; border:1px solid ${isAccepted ? '#6EE7B7' : '#FCA5A5'}; border-radius:10px; padding:10px 14px; margin:12px 0;">
        <div style="font-size:13px; font-weight:800; color:${isAccepted ? '#065F46' : '#991B1B'};">
          🤖 OCR ตรวจพบ: คาดว่า "${isAccepted ? 'บริษัทตอบรับเข้าฝึกงาน' : 'บริษัทปฏิเสธ'}" (${confPct}%)
        </div>
        <div style="font-size:12px; color:${isAccepted ? '#047857' : '#B91C1C'}; margin-top:2px;">
          ${(ocr.reasons && ocr.reasons[0]) || ''}
        </div>
      </div>
    `;
  }

  const isApprovedByAdvisor = wf.companyResponseStatus === 'ADVISOR_APPROVED' || wf.companyResponseStatus === 'ACCEPTED';
  // อาจารย์ประจำวิชาบันทึกผลให้แล้ว (SCRUM-194) → ที่ปรึกษาไม่ต้องตรวจ
  const course = isApprovedByAdvisor ? wf.courseAcceptance : null;

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
      <div style="display:flex; align-items:center; gap:8px;">
        <span class="material-icons text-indigo-600" style="font-size:26px;">assignment_turned_in</span>
        <div>
          <h3 style="font-size:16px; font-weight:800; color:#1E1B4B; margin:0;">
            ตรวจสอบแบบตอบรับจากสถานประกอบการ (${escapeHtmlText(wf.companyName || 'บริษัท')})
          </h3>
          <p style="font-size:12.5px; color:#64748B; margin:2px 0 0 0;">
            ${course ? `อาจารย์ประจำวิชาบันทึกผลจากบริษัทให้แล้ว ไม่ต้องตรวจซ้ำ (โดย ${escapeHtmlText(course.by)})` : 'นิสิตได้อัปโหลดเอกสารแบบตอบรับกลับมาแล้ว กรุณาเปิดตรวจสอบความถูกต้องและกดยืนยันผล'}
          </p>
        </div>
      </div>
      <div>
        <a href="${wf.companyResponseFileUrl}" target="_blank" rel="noopener" style="background:#EEF2FF; color:#312E81; border:1px solid #C7D2FE; padding:7px 14px; border-radius:8px; font-size:12.5px; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:5px;">
          👁️ ${course ? 'เปิดดูหลักฐานจากบริษัท' : 'เปิดดูใบตอบรับที่นิสิตแนบ'} (PDF / รูปภาพ)
        </a>
      </div>
    </div>
    ${ocrBoxHtml}
    <div style="margin-top:14px; padding-top:12px; border-top:1px solid #E2E8F0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
      <div>
        ${isApprovedByAdvisor ? `
          <span style="background:#DCFCE7; color:#166534; font-weight:700; padding:5px 12px; border-radius:999px; font-size:12.5px;">
            ${course ? `อาจารย์ประจำวิชาบันทึก: ${course.result === 'REJECTED' ? 'ไม่รับ' : 'รับเข้าฝึกงาน'} (ส่งต่อเจ้าหน้าที่แล้ว)` : '✓ อาจารย์ที่ปรึกษาอนุมัติแบบตอบรับแล้ว (ส่งต่อไปยังคิวของ Super Admin แล้ว)'}
          </span>
        ` : `
          <span style="background:#FEF3C7; color:#92400E; font-weight:700; padding:5px 12px; border-radius:999px; font-size:12.5px;">
            ⏳ รออาจารย์ที่ปรึกษาตรวจและอนุมัติแบบตอบรับ
          </span>
        `}
      </div>
      ${canReview && !isApprovedByAdvisor ? `
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <input type="text" id="advisor-acceptance-note" placeholder="หมายเหตุ (จำเป็นเมื่อส่งกลับ/ไม่รับ)..." class="input-field" style="padding:6px 10px; font-size:12px; border:1px solid #CBD5E1; border-radius:8px; width:200px;" />
          <button type="button" onclick="window.advisorReviewAcceptance('APPROVED')" style="background:#10B981; color:white; border:none; padding:7px 14px; border-radius:8px; font-size:12.5px; font-weight:700; cursor:pointer;">
            ✓ อนุมัติแบบตอบรับ
          </button>
          <button type="button" onclick="window.advisorReviewAcceptance('RETURNED')" title="บริษัทรับแล้ว แต่ไฟล์หรือข้อมูลผิด — นิสิตอัปโหลดใหม่ บริษัทและ Checklist คงเดิม" style="background:#D97706; color:white; border:none; padding:7px 14px; border-radius:8px; font-size:12.5px; font-weight:700; cursor:pointer;">
            ↩ ส่งกลับให้แก้
          </button>
          <button type="button" onclick="window.advisorReviewAcceptance('REJECTED')" style="background:#EF4444; color:white; border:none; padding:7px 14px; border-radius:8px; font-size:12.5px; font-weight:700; cursor:pointer;">
            ✗ บริษัทไม่รับ
          </button>
        </div>
      ` : ''}
    </div>
  `;
  return card;
}

window.advisorReviewAcceptance = async function(status) {
  const note = document.getElementById('advisor-acceptance-note')?.value?.trim() || '';
  // ส่งกลับ / บริษัทไม่รับ ต้องบอกเหตุผลให้นิสิต (BR-41.1)
  if ((status === 'RETURNED' || status === 'REJECTED') && !note) {
    alert('กรุณาระบุเหตุผลในช่องหมายเหตุก่อน เพื่อให้นิสิตรู้ว่าต้องทำอะไรต่อ');
    document.getElementById('advisor-acceptance-note')?.focus();
    return;
  }
  if (status === 'REJECTED' && !confirm('ยืนยันว่าบริษัทไม่รับใช่หรือไม่? ระบบจะบันทึกประวัติเข้า Archive และปลดล็อกให้นิสิตยื่นบริษัทใหม่ (ถ้าแค่ไฟล์ผิด ให้กด "ส่งกลับให้แก้")')) {
    return;
  }
  // ใช้ helper กลาง (components/acceptance_review.js) ตัวเดียวกับ Lightbox ในหน้า Advisor Dashboard
  const result = await window.IctAcceptanceReview.submit(studentId, status, note);
  if (result.ok) {
    alert('✅ ' + result.message);
    window.location.reload();
  } else {
    alert('เกิดข้อผิดพลาด: ' + result.message);
  }
};

function renderArchivedApplicationsSection(archives) {
  if (!archives || archives.length === 0) return null;
  const section = document.createElement('div');
  section.className = 'mt-8 bg-slate-50 border border-slate-200 rounded-2xl p-6';
  section.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px; flex-wrap:wrap; gap:8px;">
      <div style="display:flex; align-items:center; gap:8px;">
        <span class="material-icons text-slate-500">inventory_2</span>
        <h3 style="font-size:15px; font-weight:800; color:#1E293B; margin:0;">
          📜 ประวัติการยื่น Checklist รอบก่อนหน้า (Archive - ${archives.length} รายการ)
        </h3>
      </div>
      <span style="font-size:12px; color:#64748B;">ตามข้อกำหนด SCRUM-73 (พับเก็บและกางดูข้อมูลเดิมได้)</span>
    </div>
    <div style="display:flex; flex-direction:column; gap:10px;">
      ${archives.map((a, idx) => `
        <div style="background:white; border:1px solid #E2E8F0; border-radius:12px; padding:12px 16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div>
              <span style="font-weight:800; color:#1E1B4B; font-size:14px;">รอบที่ ${idx + 1}: ${escapeHtmlText(a.companyName)}</span>
              <span style="font-size:12.5px; color:#475569; margin-left:8px;">ตำแหน่ง: ${escapeHtmlText(a.position || 'นิสิตฝึกงาน')}</span>
              <span style="background:#FEE2E2; color:#991B1B; font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; margin-left:8px;">
                ${a.reason === 'COMPANY_REJECTED' ? '✗ สถานประกอบการปฏิเสธ' : a.reason === 'NO_RESPONSE' ? 'บริษัทไม่ตอบ' : a.reason === 'CANCELLED' ? '✗ นิสิตปิดคำขอ (เลือกยื่นบริษัทอื่น)' : '✗ อาจารย์ที่ปรึกษาไม่อนุมัติ'}
              </span>
              <div style="font-size:12px; color:#64748B; margin-top:3px;">
                หมายเหตุ: ${escapeHtmlText(a.note || '-')}
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:11.5px; color:#94A3B8;">${new Date(a.archivedAt).toLocaleDateString('th-TH')}</span>
              ${a.fileUrl ? `
                <a href="${a.fileUrl}" target="_blank" rel="noopener" style="background:#F1F5F9; color:#334155; border:1px solid #CBD5E1; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:600; text-decoration:none;">
                  📎 ไฟล์เดิม
                </a>
              ` : ''}
              ${Array.isArray(a.answers) && a.answers.length > 0 ? `
                <button type="button" onclick="window.toggleArchivedChecklistAnswers(${idx})" style="background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE; padding:3px 9px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer;">
                  👁️ ดูคำตอบ Checklist เดิม (${a.answers.length} ข้อ)
                </button>
              ` : ''}
            </div>
          </div>
          ${Array.isArray(a.answers) && a.answers.length > 0 ? `
            <div id="advisor-archived-answers-${idx}" style="display:none; margin-top:10px; border-top:1px dashed #CBD5E1; padding-top:10px; font-size:12px;">
              <div style="font-weight:700; color:#334155; margin-bottom:6px;">รายการ Checklist ที่นิสิตเคยตอบไว้:</div>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:6px;">
                ${a.answers.map(ans => `
                  <div style="display:flex; align-items:flex-start; gap:6px; color:#334155; background:#F8FAFC; padding:5px 8px; border-radius:6px;">
                    <span>${ans.checked ? '☑️' : '⬜'}</span>
                    <span style="flex:1;">${escapeHtmlText(ans.description)} ${ans.detail ? `<span style="color:#2563EB;">(${escapeHtmlText(ans.detail)})</span>` : ''}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      `).join('')}
    </div>
  `;
  return section;
}

window.toggleArchivedChecklistAnswers = function(idx) {
  const el = document.getElementById(`advisor-archived-answers-${idx}`);
  if (el) {
    el.style.display = el.style.display === 'none' ? 'block' : 'none';
  }
};


// =====================================================================
// นิสิตยื่น Checklist ได้หลายบริษัท (src/utils/multiCompany.ts) — แถบเลือกบริษัท ประเมินแยกทีละบริษัท
// =====================================================================
const ADV_CTAB_STATUS = {
  APPROVED: { text: 'ผ่าน', bg: '#DCFCE7', fg: '#166534' },
  REJECTED: { text: 'ไม่ผ่าน', bg: '#FEE2E2', fg: '#991B1B' },
  PENDING: { text: 'รอตรวจ', bg: '#FEF3C7', fg: '#92400E' },
};

function renderAdvisorCompanyTabs(companies, needsChoice) {
  const box = document.createElement('div');
  box.id = 'adv-company-tabs';
  box.style.cssText = 'background:#FFFFFF; border:1px solid #E2E8F0; border-radius:16px; padding:14px 18px; margin-bottom:16px;';
  const tabs = companies.map((c) => {
    const st = ADV_CTAB_STATUS[c.checklistStatus] || ADV_CTAB_STATUS.PENDING;
    return `
      <button type="button" data-company-id="${c.id}" onclick="window.showAdvisorCompany(${c.id}, true)"
        class="adv-ctab" style="display:inline-flex; align-items:center; gap:8px; padding:8px 12px; border-radius:10px; border:1.5px solid #E2E8F0; background:#FFFFFF; color:#1E1B4B; font-family:inherit; font-size:13px; font-weight:600; cursor:pointer;">
        <span class="material-icons" style="font-size:18px; color:#94A3B8;">business</span>
        <span style="max-width:280px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtmlText(c.name)}</span>
        ${c.programType === 'COOP' ? '<span style="background:#EDE9FE; color:#5B21B6; font-size:10.5px; font-weight:700; padding:1px 7px; border-radius:999px;">สหกิจ</span>' : ''}
        <span id="adv-ctab-status-${c.id}" style="background:${st.bg}; color:${st.fg}; font-size:10.5px; font-weight:700; padding:1px 7px; border-radius:999px;">${st.text}</span>
      </button>`;
  }).join('');
  box.innerHTML = `
    <div style="display:flex; align-items:center; gap:8px; margin-bottom:10px;">
      <span class="material-icons" style="color:#4338CA; font-size:20px;">apartment</span>
      <span style="font-size:14px; font-weight:800; color:#1E1B4B;">นิสิตยื่น Checklist ${companies.length} บริษัท</span>
    </div>
    <div style="display:flex; flex-wrap:wrap; gap:8px;">${tabs}</div>
    <p style="margin:10px 0 0; font-size:12px; color:#64748B; display:flex; gap:6px; align-items:flex-start;">
      <span class="material-icons" style="font-size:16px;">info</span>
      <span>ประเมินแยกทีละบริษัท — ${needsChoice ? 'นิสิตจะเลือกยื่นจริง 1 แห่งจากบริษัทที่ผ่าน (บริษัทอื่นพักไว้ ใช้ได้ถ้าบริษัทที่ยื่นปฏิเสธ)' : 'Checklist สหกิจ (ป้ายม่วง) อนุมัติแล้วนิสิตสมัครประกาศนั้นในแท็บสหกิจ'}</span>
    </p>`;
  return box;
}

// แสดงการ์ดบริษัทเดียว (ซ่อนบริษัทอื่น) + อัปเดต URL โดยไม่โหลดหน้าใหม่
window.showAdvisorCompany = function(companyId, scroll) {
  document.querySelectorAll('.company-card[id^="company-card-"]').forEach((el) => {
    (el as HTMLElement).style.display = el.id === `company-card-${companyId}` ? '' : 'none';
  });
  document.querySelectorAll('#adv-company-tabs .adv-ctab').forEach((btn) => {
    const b = btn as HTMLElement;
    const active = b.dataset.companyId === String(companyId);
    b.style.borderColor = active ? '#4338CA' : '#E2E8F0';
    b.style.background = active ? '#EEF2FF' : '#FFFFFF';
    b.style.fontWeight = active ? '800' : '600';
    b.setAttribute('aria-current', active ? 'true' : 'false');
  });
  const url = new URL(window.location.href);
  url.searchParams.set('companyId', String(companyId));
  history.replaceState(null, '', url.toString());
  if (scroll) document.getElementById('adv-company-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};
