// @ts-nocheck
// ===== รายชื่อสาขากลาง: อ่านจาก <script id="ict-majors-data"> ที่หน้าเพจฝังมา (ต้นทาง: src/utils/majors.ts) =====
let ictMajorsCache = null;
function getIctMajors() {
  if (ictMajorsCache) return ictMajorsCache;
  try {
    const el = document.getElementById('ict-majors-data');
    ictMajorsCache = el ? JSON.parse(el.textContent || '[]') : [];
  } catch (e) {
    ictMajorsCache = [];
  }
  return ictMajorsCache;
}

function findIctMajor(raw?: string | null) {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return null;
  const majors = getIctMajors();
  return majors.find(m => m.code.toLowerCase() === v)
    || majors.find(m => m.keywords.some(k => v.includes(k.toLowerCase())))
    || null;
}

function formatMajorName(major?: string | null): string {
  if (!major) return '-';
  const found = findIctMajor(major);
  if (found) return `${found.name} (${found.code})`;
  return major.replace(/^(สาขาวิชา|สาขา)/, '').trim() || major;
}

function fullMajorName(major?: string | null): string {
  const found = findIctMajor(major);
  return found ? found.fullName : (major || '-');
}

let currentFilter = null;
let currentPage = 1;
const pageLimit = 12;
let selectedStudentIds = new Set();
let openDropdownStudentId = null;
let totalAdvisorStudents = 0;
let currentFilteredCount = 0;
// จำนวนนิสิต "ยังไม่ไปฝึกงาน" ในผลลัพธ์ปัจจุบัน (BR-58) — แสดงต่อท้ายบรรทัดจำนวนรายการ
let currentNotInterningCount = 0;
let currentRoleMode = new URLSearchParams(window.location.search).get('roleMode') === 'SUPERVISOR' ? 'SUPERVISOR' : 'ADVISOR';

function updateAdvisorModeButtonsUI() {
  const btnAdv = document.getElementById('btn-mode-advisor');
  const btnSup = document.getElementById('btn-mode-supervisor');
  const mainTitle = document.getElementById('advisor-dashboard-main-title');
  const tableTitle = document.getElementById('advisor-table-title');

  if (currentRoleMode === 'SUPERVISOR') {
    if (btnAdv) {
      btnAdv.style.background = 'transparent';
      btnAdv.style.color = '#FFFFFF';
    }
    if (btnSup) {
      btnSup.style.background = '#FFFFFF';
      btnSup.style.color = '#1E1B4B';
    }
    if (mainTitle) mainTitle.textContent = 'ระบบติดตามดูแลนิสิตฝึกงาน (ในฐานะอาจารย์นิเทศก์)';
    if (tableTitle) tableTitle.textContent = 'รายชื่อนิสิตในการนิเทศ';
  } else {
    if (btnAdv) {
      btnAdv.style.background = '#FFFFFF';
      btnAdv.style.color = '#1E1B4B';
    }
    if (btnSup) {
      btnSup.style.background = 'transparent';
      btnSup.style.color = '#FFFFFF';
    }
    if (mainTitle) mainTitle.textContent = 'ระบบติดตามดูแลนิสิตฝึกงาน (เฉพาะนิสิตในความรับผิดชอบ)';
    if (tableTitle) tableTitle.textContent = 'รายชื่อนิสิตในที่ปรึกษา';
  }
  updateAdvisorSidebarMode();
}

window.switchAdvisorViewMode = async function(mode) {
  currentRoleMode = mode === 'SUPERVISOR' ? 'SUPERVISOR' : 'ADVISOR';
  try {
    await fetch('/auth/switch-role', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roleMode: currentRoleMode })
    });
  } catch (_) {}
  const url = new URL(window.location.href);
  url.searchParams.set('roleMode', currentRoleMode);
  window.history.replaceState({}, '', url.toString());
  updateAdvisorModeButtonsUI();
  currentPage = 1;
  await loadDashboardSummary();
  await loadStudents();
};

window.filterByAdvisorNotification = function(filterType) {
  const statusEl = document.getElementById('status-filter');
  if (filterType === 'checklist_pending' && statusEl) {
    statusEl.value = 'checklist_pending';
    currentFilter = null;
    currentPage = 1;
    updateFilterUI();
    loadStudents();
  } else if (filterType === 'placement_pending') {
    currentFilter = null;
    if (statusEl) statusEl.value = '';
    currentPage = 1;
    updateFilterUI();
    loadStudents();
  }
};

// ==========================================
// เริ่มต้นโหลดข้อมูล
// ==========================================
async function initAdvisorDashboard() {
  try {
    const meRes = await fetch('/auth/me');
    const meData = await meRes.json();
    if (meData.authenticated && meData.user) {
      const switcher = document.getElementById('advisor-mode-switcher');
      if (switcher && meData.user.isSupervisor) {
        switcher.style.display = 'inline-flex';
      }
      if (!new URLSearchParams(window.location.search).get('roleMode') && meData.user.activeRoleMode === 'SUPERVISOR') {
        currentRoleMode = 'SUPERVISOR';
      }
      updateAdvisorModeButtonsUI();
    }
  } catch (_) {}
  await loadDashboardSummary();
  // เติม dropdown ชั้นปีก่อน เพื่อให้ค่า default (นิสิตปี 3 ปัจจุบัน) มีผลตั้งแต่โหลดตารางครั้งแรก
  await populateYearFilter('/api/advisor/students');
  updateFilterUI();
  // ลิงก์ /advisor-dashboard?ws=companies|checklist|acceptance|cv|up23 → เปิดหน้านั้นทันที (เช่น ปุ่มกลับจากหน้าตรวจ Checklist)
  const wsParam = new URLSearchParams(window.location.search).get('ws') || '';
  if (['companies', 'companysummary', 'up23', ...ADV_QUEUE_KINDS].includes(wsParam) && currentRoleMode !== 'SUPERVISOR') {
    window.advSidebarGo(wsParam);
  }
  await loadStudents();
}

// ==========================================
// 1. โหลดข้อมูลสรุป (กราฟ 2 วง) — เรียกครั้งแรกตอนโหลดหน้า (ยังไม่มี filter)
// ==========================================
async function loadDashboardSummary() {
  try {
    const res = await fetch(`/api/advisor/dashboard-summary?roleMode=${currentRoleMode}`);
    const data = await res.json();
    if (!data.success) return;
    totalAdvisorStudents = data.totalStudents ?? 0;
    const totalEl = document.getElementById('notif-total-advisees');
    const pendChkEl = document.getElementById('notif-pending-checklist');
    const pendPlcEl = document.getElementById('notif-pending-placement');
    const mismatchEl = document.getElementById('notif-mismatch-placement');
    if (totalEl) totalEl.textContent = data.totalStudents ?? 0;
    if (pendChkEl) pendChkEl.textContent = data.pendingChecklistCount ?? 0;
    if (pendPlcEl) pendPlcEl.textContent = data.pendingPlacementCount ?? 0;
    if (mismatchEl) mismatchEl.textContent = data.mismatchedPlacementCount ?? 0;
    // ตัวเลขงานค้างบนแถบเมนูด้านซ้าย (CR-041 / CR-042)
    setAdvBadge('adv-badge-checklist', data.pendingChecklistCount);
    setAdvBadge('adv-badge-acceptance', data.pendingAcceptanceCount);
    setAdvBadge('adv-badge-cv', data.cvWaitingCount);
    setAdvBadge('adv-badge-up23', data.up23WaitingCount);
    setAdvBadge('adv-badge-companies', data.pendingCompanyCount);
    renderDashboardCharts(data.checklistStats, data.readinessStats, data.totalStudents);
  } catch (err) {
    console.error('Load advisor dashboard summary error:', err);
  }
}

// วาดกราฟ 2 วงจากสถิติที่ได้รับมา (ใช้ทั้งตอนโหลดครั้งแรก และทุกครั้งที่ loadStudents คืนค่า chartStats ที่ผ่าน filter แล้ว)
function renderDashboardCharts(checklistStats, readinessStats, totalStudents) {
  const c = checklistStats;
  const checklistTotal = c.reviewed + c.pending + c.failed;
  renderPieChart('chart-checklist', 'checklist', [
    { key: 'reviewed', label: 'อาจารย์รีวิวแล้ว', value: c.reviewed, color: '#FF3EA5' },
    { key: 'pending', label: 'รอผล', value: c.pending, color: '#FFD233' },
    { key: 'failed', label: 'ไม่ผ่าน /ทำchecklist เพิ่ม', value: c.failed, color: '#EF4444' },
  ], 'สถานะ Checklist', 'checklist-legend-table', checklistTotal || totalStudents);

  const r = readinessStats;
  renderPieChart('chart-readiness', 'readiness', [
    { key: 'registered', label: 'ยื่นสมัครสำเร็จ', value: r.registered, color: '#00C3D0' },
    { key: 'cvUploaded', label: 'มี CV แล้ว', value: r.cvUploaded || 0, color: '#8B5CF6' },
    { key: 'noData', label: 'ยังไม่มีข้อมูล', value: r.noData, color: '#FF3EA5' },
    { key: 'hoursIncomplete', label: 'ชั่วโมงอบรมยังไม่ครบ', value: r.hoursIncomplete, color: '#FFD233' },
    { key: 'trainingComplete', label: 'ตรวจชม.อบรมครบ', value: r.trainingComplete, color: '#10B981' },
  ], 'สถานะความพร้อม', 'readiness-legend-table', totalStudents);
}

// ==========================================
// สร้างกราฟวงกลม SVG + ตารางสถานะ
// ==========================================
function renderPieChart(containerId, chartType, segments, headerLabel, tableId, total) {
  const container = document.getElementById(containerId);
  if (!container) return;

  let cumulativeOffset = 0;
  const circumference = 2 * Math.PI * 14; // r=14

  let svgCircles = '';
  segments.forEach((seg) => {
    const pct = total > 0 ? (seg.value / total) * 100 : 0;
    const dashLen = (pct / 100) * circumference;
    const dashGap = circumference - dashLen;
    const offset = -(cumulativeOffset / 100) * circumference;

    if (pct > 0) {
      svgCircles += `<circle cx="18" cy="18" r="14" fill="none" stroke="${seg.color}" stroke-width="4"
        stroke-dasharray="${dashLen} ${dashGap}" stroke-dashoffset="${offset}" />`;
    }
    cumulativeOffset += pct;
  });

  if (total === 0 || cumulativeOffset === 0) {
    svgCircles = `<circle cx="18" cy="18" r="14" fill="none" stroke="#e5e7eb" stroke-width="4" />`;
  }

  container.innerHTML = `
    <h4 class="text-xs font-bold text-blue-700 mb-2 text-center">${headerLabel}</h4>
    <div class="flex flex-col sm:flex-row items-center gap-6 flex-1">
      <div class="relative w-[120px] h-[120px] flex-shrink-0">
        <svg viewBox="0 0 36 36" class="w-full h-full -rotate-90">
          ${svgCircles}
        </svg>
        <div class="absolute inset-0 flex flex-col items-center justify-center">
          <span class="text-[10px] text-gray-400">Total Value</span>
          <span class="text-xl font-bold text-gray-800">${total}</span>
        </div>
      </div>
      <table class="text-[11px] border-collapse flex-1" id="${tableId}">
        <thead>
          <tr>
            <th class="text-left pr-4 pb-1 font-medium text-gray-600">${headerLabel}</th>
            <th class="text-right pr-4 pb-1 font-medium text-gray-600">จำนวน</th>
            <th class="text-right pb-1 font-medium text-gray-600">%</th>
          </tr>
        </thead>
        <tbody>
          ${segments.map((seg) => {
            const pct = total > 0 ? ((seg.value / total) * 100).toFixed(1) : '0.0';
            return `<tr class="chart-status-row cursor-pointer hover:bg-purple-50 transition-colors" data-chart="${chartType}" data-key="${seg.key}" data-label="${seg.label}">
              <td class="pr-4 py-1">
                <span class="inline-block w-2 h-2 rounded-full mr-1.5" style="background:${seg.color}"></span>${seg.label}
              </td>
              <td class="text-right pr-4">${seg.value}</td>
              <td class="text-right">${pct}%</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;

  // คงไฮไลต์แถวที่กำลังกรองอยู่ (ถ้ามี) แม้กราฟจะถูก re-render ใหม่ทุกครั้งที่ filter เปลี่ยน
  if (currentFilter && currentFilter.chartType === chartType) {
    const activeRow = container.querySelector(`.chart-status-row[data-key="${currentFilter.chartKey}"]`);
    if (activeRow) activeRow.classList.add('bg-purple-100', 'font-bold');
  }

  // Event: คลิกแถวในตารางเพื่อกรองนิสิต
  container.querySelectorAll('.chart-status-row').forEach(row => {
    row.addEventListener('click', () => {
      const isAlreadyActive = row.classList.contains('bg-purple-100');
      document.querySelectorAll('.chart-status-row').forEach(r => r.classList.remove('bg-purple-100', 'font-bold'));

      if (isAlreadyActive) {
        currentFilter = null;
      } else {
        row.classList.add('bg-purple-100', 'font-bold');
        currentFilter = {
          chartType: row.dataset.chart,
          chartKey: row.dataset.key,
          label: row.dataset.label,
        };
        clearSearchBox();
      }
      currentPage = 1;
      updateFilterUI();
      loadStudents();
    });
  });
}

// ==========================================
// 2. โหลดรายชื่อนิสิต
// ==========================================
async function loadStudents() {
  try {
    const searchInput = document.getElementById('student-search');
    const searchVal = searchInput ? searchInput.value.trim() : '';

    let url = `/api/advisor/students?page=${currentPage}&limit=${pageLimit}&roleMode=${currentRoleMode}`;
    if (searchVal) url += `&search=${encodeURIComponent(searchVal)}`;
    if (currentFilter) {
      url += `&chartType=${encodeURIComponent(currentFilter.chartType)}&chartKey=${encodeURIComponent(currentFilter.chartKey)}`;
    }
    const yearFilter = document.getElementById('year-filter') as HTMLSelectElement | null;
    const selectedYear = yearFilter ? yearFilter.value : '';
    if (selectedYear) url += `&yearPrefix=${encodeURIComponent(selectedYear)}`;

    const semesterFilter = document.getElementById('semester-filter') as HTMLSelectElement | null;
    const selectedSemester = semesterFilter ? semesterFilter.value : '';
    if (selectedSemester) url += `&semester=${encodeURIComponent(selectedSemester)}`;
    // ช่วงการฝึก (SCRUM-169)
    const phaseSel = (document.getElementById('phase-filter') as HTMLSelectElement | null)?.value || '';
    if (phaseSel) url += `&phase=${encodeURIComponent(phaseSel)}`;

    // Dropdown filters ใหม่
    const statusFilter = document.getElementById('status-filter');
    const skillFilter = document.getElementById('skill-filter');
    if (statusFilter && statusFilter.value) url += `&statusFilter=${encodeURIComponent(statusFilter.value)}`;
    if (skillFilter && skillFilter.value) url += `&skillFilter=${encodeURIComponent(skillFilter.value)}`;
    const programVal = (document.getElementById('program-filter') as HTMLSelectElement | null)?.value || '';
    if (programVal) url += `&programPath=${encodeURIComponent(programVal)}`;
    const sortBy = (document.getElementById('sort-by') as HTMLSelectElement | null)?.value || 'critical';
    url += `&sortBy=${encodeURIComponent(sortBy)}`;

    const res = await fetch(url);
    const data = await res.json();
    if (!data.success) return;

    if (data.chartStats) {
      renderDashboardCharts(data.chartStats.checklistStats, data.chartStats.readinessStats, data.chartStats.totalStudents);
    }

    let studentsToRender = data.students || [];
    let totalToRender = data.total;
    // Fallback: กรองฝั่ง client-side
    if (selectedYear) {
      studentsToRender = studentsToRender.filter(s => s.studentCode && s.studentCode.startsWith(selectedYear));
      totalToRender = studentsToRender.length;
    }
    if (selectedSemester) {
      studentsToRender = studentsToRender.filter(s => (s.semester || '2') === selectedSemester);
      totalToRender = studentsToRender.length;
    }
    currentFilteredCount = totalToRender;
    currentNotInterningCount = (selectedYear || selectedSemester)
      ? studentsToRender.filter(s => s.notInterning).length
      : (data.notInterningCount || 0);
    if (!totalAdvisorStudents && data.chartStats) {
      totalAdvisorStudents = data.chartStats.totalStudents;
    }

    renderStudentTable(studentsToRender, totalToRender, data.page, Math.max(1, Math.ceil(totalToRender / pageLimit)));
  } catch (err) {
    console.error('Load students error:', err);
  }
}

// ==========================================
// 3. แสดงตารางรายชื่อนิสิต
// ==========================================
// ข้อมูลตารางชุดล่าสุด (ใช้วาดแถวใหม่หลังตรวจแบบตอบรับใน Lightbox โดยไม่ต้องโหลดทั้งหน้า)
let lastStudentTableArgs = null;

// เปิด Lightbox ตรวจแบบตอบรับ (components/acceptance_review.js) ถ้าโหลดคอมโพเนนต์ไม่ได้ → ไปหน้า Checklist Review ตามลิงก์เดิม
window.openAcceptanceLightbox = function(event, studentId) {
  const reviewer = window.IctAcceptanceReview;
  if (!reviewer || typeof reviewer.open !== 'function') return true;
  if (event) { event.preventDefault(); event.stopPropagation(); }
  closeActionMenus();
  reviewer.open({
    studentId,
    onDone: (status) => {
      applyAcceptanceResultToRow(studentId, status);
      loadDashboardSummary();
    },
  });
  return false;
};

// อัปเดตแถวของนิสิตตามผลที่บันทึก (ตรงกับที่ server เปลี่ยนใน /documents/review-acceptance)
function applyAcceptanceResultToRow(studentId, status) {
  if (!lastStudentTableArgs) return;
  const s = lastStudentTableArgs[0].find((x) => x.id === studentId);
  if (!s) return;
  s.hasPendingAcceptance = false;
  if (status === 'APPROVED') {
    s.acceptanceStatus = 'ADVISOR_APPROVED';
  } else if (status === 'RETURNED') {
    s.acceptanceStatus = 'RETURNED'; // ส่งกลับให้แก้ — บริษัทและที่ฝึกงานคงเดิม
  } else {
    // ไม่อนุมัติ → server ย้ายเข้า Archive, ล้างข้อมูลบริษัท และตั้งที่ฝึกงานเป็น REJECTED
    s.acceptanceStatus = 'REJECTED';
    if (s.placementStatus !== 'NONE') s.placementStatus = 'REJECTED';
  }
  renderStudentTable(...lastStudentTableArgs);
}

// ป้ายเตือนงานค้างใต้ป้ายขั้นเอกสาร (ป้ายขั้นเอกสารแสดงแทนสถานะเดิม จึงต้องบอกงานที่ยังรอคนทำ)
function advisorDispatchPendingTagsHtml(s) {
  const tags = [];
  const tag = (cls, text) => `<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md ${cls}">${text}</span>`;
  if (s.acceptanceStatus === 'WAITING_ADVISOR_APPROVAL') tags.push(tag('bg-indigo-50 text-indigo-700 border border-indigo-200', '📄 แบบตอบรับรออาจารย์ที่ปรึกษาตรวจ'));
  else if (s.acceptanceStatus === 'ADVISOR_APPROVED') tags.push(tag('bg-indigo-50 text-indigo-700 border border-indigo-200', '📄 แบบตอบรับรอเจ้าหน้าที่ยืนยัน'));
  else if (s.acceptanceStatus === 'RETURNED') tags.push(tag('bg-amber-50 text-amber-800 border border-amber-200', '↩ ส่งแบบตอบรับกลับให้นิสิตแก้'));
  if (s.placementStatus === 'PENDING') tags.push(tag('bg-amber-50 text-amber-800 border border-amber-200', '🏢 ที่ฝึกจริงรออนุมัติ'));
  else if (s.placementStatus === 'REJECTED') tags.push(tag('bg-rose-50 text-rose-700 border border-rose-200', '🏢 ที่ฝึกจริงไม่อนุมัติ'));
  return tags;
}

function renderStudentTable(students, total, page, totalPages) {
  lastStudentTableArgs = [students, total, page, totalPages];
  const tbody = document.getElementById('students-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  // เมนู ⋮ ที่เคยย้ายไปไว้ใต้ body (positionActionMenu) ลบทิ้งก่อน กัน id ซ้ำกับแถวชุดใหม่
  document.querySelectorAll('.action-dropdown[data-portal]').forEach((d) => d.remove());

  if (students.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center py-8 text-gray-400">ไม่พบข้อมูลนิสิต</td></tr>';
    renderPagination(1, 1, 0);
    return;
  }

  students.forEach((s) => {
    const isChecked = selectedStudentIds.has(s.id);
    let badgeColor = 'bg-yellow-100 text-yellow-700';
    let badgeText = s.checklistStatusLabel;
    let badgeStyle = '';

    if (s.checklistStatusCode === 'APPROVED') {
      badgeColor = 'bg-green-100 text-green-700';
    } else if (s.checklistStatusCode === 'REJECTED') {
      badgeColor = 'bg-red-100 text-red-600';
    }
    // นิสิตสหกิจ: แสดงขั้นของสหกิจแทนสถานะ Checklist (ป้าย "สหกิจ" อยู่ข้างชื่อแล้ว)
    if (s.coopProgress) {
      badgeText = s.coopProgress.label;
      badgeColor = '';
      badgeStyle = ADVISOR_COOP_TONE_STYLE[s.coopProgress.tone] || '';
    }
    // ขั้นเอกสารหลัง Checklist (ฝึกงาน + สหกิจ): ออกหนังสือขอความอนุเคราะห์แล้ว → … → ส่งตัวแล้ว
    // ยกเว้นตอนกรองจากกราฟ (ต้องเห็นสถานะของหมวดนั้น — แบบเดียวกับหน้าเจ้าหน้าที่)
    const showStage = Boolean(s.dispatchStage && !currentFilter);
    if (showStage) {
      badgeText = `${s.dispatchStage.label} (${s.dispatchStage.step}/${s.dispatchStage.total})`;
      badgeColor = '';
      badgeStyle = ADVISOR_DISPATCH_STAGE_STYLE[s.dispatchStage.key] || '';
    }
    // ยังไม่ไปฝึกงานรอบนี้ (BR-58 · อาจารย์ประจำวิชาตั้ง): แสดงแทนสถานะอื่นทั้งหมด และแสดงเหตุผลใต้ป้าย
    if (s.notInterning) {
      badgeText = 'ยังไม่ไปฝึกงาน';
      badgeColor = '';
      badgeStyle = 'background:#FFEDD5; color:#9A3412;';
    }

    // สร้างป้ายเตือนเฉพาะจุด (Alert / Context tag) เมื่อมีประเด็นเรื่องชั่วโมงหรือเมื่อใช้ฟิลเตอร์
    const alertTags = showStage ? advisorDispatchPendingTagsHtml(s) : [];
    // เกณฑ์ชั่วโมง: window.TrainingRules (ค่าจาก src/utils/trainingHours.ts)
    const TR = window.TrainingRules;
    const hours = TR.of(s.trainingApprovedSoft, s.trainingApprovedHard, s.trainingApprovedFacultyHard);
    const softHours = hours.soft;
    const softReq = TR.REQUIRED.SOFT;
    const softLack = TR.softLacking(hours);
    const hardLack = TR.hardLacking(hours);
    const hardText = TR.hardText(hours);
    const softText = TR.softText(hours);

    const currentSkillFilter = document.getElementById('skill-filter')?.value;
    if (currentSkillFilter === 'lack_soft' && softLack) {
      alertTags.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-amber-50 text-amber-800 border border-amber-200">
        <span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> ขาด ${softText} ชม.
      </span>`);
    } else if (currentSkillFilter === 'lack_hard' && hardLack) {
      alertTags.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-amber-50 text-amber-800 border border-amber-200">
        <span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> ขาด ${hardText} ชม.
      </span>`);
    } else if (currentSkillFilter === 'lack_both' && (softLack || hardLack)) {
      alertTags.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-amber-50 text-amber-800 border border-amber-200">
        <span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> ขาด ${softText} · ${hardText}
      </span>`);
    } else if (!s.isTrainingComplete && (s.checklistStatusCode === 'APPROVED' || s.hasCv || s.placementStatus === 'APPROVED')) {
      if (softLack && hardLack) {
        alertTags.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-rose-50 text-rose-700 border border-rose-200" title="${softText} · ${hardText} ชม.">
          ⚠️ ตกเกณฑ์อบรม (${softText} · ${hardText})
        </span>`);
      } else if (softLack) {
        alertTags.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-amber-50 text-amber-800 border border-amber-200" title="${softText} ชม.">
          ⚠️ ขาด ${softText} ชม.
        </span>`);
      } else if (hardLack) {
        alertTags.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-amber-50 text-amber-800 border border-amber-200" title="${hardText} ชม.">
          ⚠️ ขาด ${hardText} ชม.
        </span>`);
      }
    }

    const tr = document.createElement('tr');
    if (isChecked) tr.classList.add('adv-row--selected');
    tr.innerHTML = `
      <td class="adv-col-check">
        <input type="checkbox" class="student-checkbox" data-id="${s.id}" ${isChecked ? 'checked' : ''} aria-label="เลือก ${s.nameTh || s.studentCode}" />
      </td>
      <td>
        <div class="adv-stu-meta">
          <span class="adv-stu-code">${s.studentCode}</span>
          <span class="adv-tag adv-tag--term" title="รอบฝึกงาน: ${s.semester === 'SUMMER' ? 'Summer' : 'เทอม ' + (s.semester || '2')}">${(s.studentCode ? s.studentCode.substring(0, 2) : '67') + '/' + (s.semester || '2')}</span>
          ${s.roundInfo && s.roundInfo.currentRound >= 2 ? `<span class="adv-tag adv-tag--round" title="รอบที่ 2 (${s.roundInfo.currentTerm || ''})">รอบ 2</span>` : ''}
        </div>
      </td>
      <td><a class="adv-stu-name" href="/admin-student-detail?id=${s.id}">${s.nameTh || '-'}</a>${advisorProgramTagHtml(s.programPath)}${advisorUp23TagHtml(s.curriculum)}${advisorClassPhaseTagsHtml(s)}</td>
      <td><span class="adv-major" title="${fullMajorName(s.major)}">${formatMajorName(s.major)}</span></td>
      <td>
        <div class="flex flex-col items-start gap-1 py-0.5">
          <span class="inline-block px-3 py-1 text-[13px] font-semibold rounded-full ${badgeColor}" style="${badgeStyle}">
            ${badgeText}
          </span>
          ${s.notInterning ? advisorNotInterningReasonTagHtml(s.notInterningReason) : compactAlertTagsHtml(alertTags)}
        </div>
      </td>
      <td>
        <div class="adv-plc">
          ${advisorPlacementCell(s)}
          ${s.coop ? `
            <span class="adv-plc-chip adv-plc-chip--coop"
              title="สหกิจศึกษา (เจ้าหน้าที่ดำเนินการ — อาจารย์ไม่ต้องอนุมัติ): ${advisorCoopEsc(s.coop.companyName)} · ${advisorCoopEsc(s.coop.positionTitle)}">
              <span class="material-icons" aria-hidden="true">school</span>
              สหกิจ: ${advisorCoopEsc(s.coop.companyName)} · ${advisorCoopEsc(s.coop.status === 'ACCEPTED' ? s.coop.docStepLabel : s.coop.statusLabel)}
            </span>
          ` : ''}
        </div>
      </td>
      <td class="adv-col-act">
        <div style="display: flex; align-items: center; justify-content: flex-end; gap: 2px; position: relative;">
          ${window.IctStudentOverview ? window.IctStudentOverview.buttonHtml(s.id, s.nameTh) : ''}
          <button type="button" class="btn-detail-dots adv-dots" title="เมนูจัดการ" aria-label="เมนูจัดการ" onclick="toggleActionMenu(event, ${s.id})">
            <span class="material-icons">more_vert</span>
          </button>

          <!-- Dropdown เมนู (Profile / Check list / ตรวจแบบตอบรับ) -->
          <div id="dropdown-${s.id}" class="action-dropdown hidden absolute right-0 top-8 bg-white border border-gray-200 rounded-xl shadow-lg z-30 py-1 w-44 text-left">
            <a href="/admin-student-detail?id=${s.id}" class="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600 no-underline transition-colors">
              <span class="material-icons text-base">person</span> Profile นิสิต
            </a>
            <div class="border-t border-gray-100 my-1"></div>
            <a href="/advisor-checklist-review?studentId=${s.id}" class="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600 no-underline transition-colors font-medium">
              <span class="material-icons text-base">fact_check</span> ตรวจ Checklist
            </a>
            ${s.hasPendingAcceptance ? `
              <div class="border-t border-gray-100 my-1"></div>
              <a href="/advisor-checklist-review?studentId=${s.id}" onclick="return window.openAcceptanceLightbox(event, ${s.id})" class="flex items-center gap-2 px-3 py-2 text-sm text-indigo-700 bg-indigo-50 hover:bg-indigo-100 no-underline transition-colors font-bold">
                <span class="material-icons text-base text-indigo-600">assignment_turned_in</span> ตรวจแบบตอบรับ
              </a>
            ` : ''}
          </div>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  // Checkbox change events
  tbody.querySelectorAll('.student-checkbox').forEach((cb) => {
    cb.addEventListener('change', (e) => {
      const id = parseInt(e.target.dataset.id);
      if (e.target.checked) {
        selectedStudentIds.add(id);
      } else {
        selectedStudentIds.delete(id);
      }
      e.target.closest('tr')?.classList.toggle('adv-row--selected', e.target.checked);
      updateSelectAllCheckbox();
    });
  });

  const selectAllCheckbox = document.getElementById('select-all-students');
  if (selectAllCheckbox) {
    selectAllCheckbox.addEventListener('change', (e) => {
      tbody.querySelectorAll('.student-checkbox').forEach(cb => {
        cb.checked = e.target.checked;
        cb.closest('tr')?.classList.toggle('adv-row--selected', e.target.checked);
        const id = parseInt(cb.dataset.id);
        if (e.target.checked) {
          selectedStudentIds.add(id);
        } else {
          selectedStudentIds.delete(id);
        }
      });
      updateSelectAllCheckbox();
    });
    updateSelectAllCheckbox();
  }

  renderPagination(page, totalPages, total);
}

function updateSelectAllCheckbox() {
  const selectAllCheckbox = document.getElementById('select-all-students');
  const visibleCheckboxes = document.querySelectorAll('#students-tbody .student-checkbox');
  if (!selectAllCheckbox || visibleCheckboxes.length === 0) {
    if (selectAllCheckbox) {
      selectAllCheckbox.checked = false;
      selectAllCheckbox.indeterminate = false;
    }
    return;
  }

  const selectedCount = [...visibleCheckboxes].filter(cb => cb.checked).length;
  selectAllCheckbox.checked = selectedCount === visibleCheckboxes.length;
  selectAllCheckbox.indeterminate = selectedCount > 0 && selectedCount < visibleCheckboxes.length;
}

// ==========================================
// ควบคุม Dropdown Menu (3 จุด)
// ==========================================
window.toggleActionMenu = function(event, studentId) {
  event.stopPropagation();
  const dropdown = document.getElementById(`dropdown-${studentId}`);
  if (!dropdown) return;

  const isAlreadyOpen = !dropdown.classList.contains('hidden');

  // ปิดทุก dropdown ก่อน
  document.querySelectorAll('.action-dropdown').forEach(d => d.classList.add('hidden'));

  if (!isAlreadyOpen) {
    dropdown.classList.remove('hidden');
    positionActionMenu(dropdown, event.currentTarget);
    openDropdownStudentId = studentId;
  } else {
    openDropdownStudentId = null;
  }
};

// วางเมนูแบบ fixed อิงตำแหน่งปุ่ม ⋮ (การ์ดมี overflow:hidden เมนูแบบ absolute จะโดนตัด)
// ที่ด้านล่างไม่พอ → พลิกขึ้นไปเปิดด้านบนปุ่ม
function positionActionMenu(dropdown, anchor) {
  if (!anchor || !anchor.getBoundingClientRect) return;
  // ย้ายไปไว้ใต้ body: ถ้ามีกล่องแม่ใช้ transform/filter อยู่ fixed จะอิงกล่องนั้นแทนหน้าจอ (เมนูไปโผล่ผิดที่)
  if (dropdown.parentElement !== document.body) {
    dropdown.dataset.portal = '1';
    document.body.appendChild(dropdown);
  }
  const r = anchor.getBoundingClientRect();
  dropdown.style.position = 'fixed';
  dropdown.style.zIndex = '960';
  dropdown.style.right = 'auto';
  dropdown.style.top = '0px';
  dropdown.style.left = '0px';
  // หน้าเว็บถูก CSS zoom (html { zoom: 0.8 } ใน modern-ict.css): ค่า top/left ที่ตั้งจะถูกคูณ zoom
  // แต่ getBoundingClientRect ให้พิกัดหลังซูม → วัดอัตราซูมจริงด้วยการขยับเมนู 100px แล้วดูว่าไปจริงกี่ px
  const origin = dropdown.getBoundingClientRect();
  dropdown.style.left = '100px';
  const scale = (dropdown.getBoundingClientRect().left - origin.left) / 100 || 1;
  const menuW = origin.width;
  const menuH = origin.height;
  const gap = 6;
  // คำนวณในพิกัดหน้าจอ (หลังซูม) แล้วหารด้วย scale ตอนตั้งค่า
  const left = Math.max(8, Math.min(r.right - menuW, window.innerWidth - menuW - 8));
  const fitsBelow = r.bottom + gap + menuH <= window.innerHeight - 8;
  const top = fitsBelow ? r.bottom + gap : Math.max(8, r.top - gap - menuH);
  dropdown.style.left = `${(left - origin.left) / scale}px`;
  dropdown.style.top = `${(top - origin.top) / scale}px`;
}

function closeActionMenus() {
  document.querySelectorAll('.action-dropdown').forEach(d => d.classList.add('hidden'));
  openDropdownStudentId = null;
}

// ปิด dropdown เมื่อคลิกที่อื่น / เลื่อนหน้า / ย่อขยายจอ (เมนูเป็น fixed จะไม่เลื่อนตามแถว)
document.addEventListener('click', closeActionMenus);
window.addEventListener('scroll', closeActionMenus, true);
window.addEventListener('resize', closeActionMenus);

// ==========================================
// Pagination
// ==========================================
function renderPagination(page, totalPages, total) {
  const paginationEl = document.getElementById('pagination-controls');
  const infoEl = document.getElementById('pagination-info');
  if (!paginationEl) return;

  const start = total === 0 ? 0 : (page - 1) * pageLimit + 1;
  const end = Math.min(page * pageLimit, total);
  if (infoEl) {
    infoEl.innerHTML = total === 0 ? 'ไม่มีข้อมูล' : `แสดง <b>${start}–${end}</b> จาก <b>${total}</b> คน` +
      (currentNotInterningCount > 0
        ? ` · ไปฝึก <b>${Math.max(0, total - currentNotInterningCount)}</b> · ยังไม่ไปฝึกงาน <b>${currentNotInterningCount}</b> คน`
        : '');
  }

  // จำนวนนิสิตบนหัวการ์ด
  const countEl = document.getElementById('adv-student-count');
  if (countEl) {
    countEl.textContent = `${total} คน`;
    countEl.style.display = '';
  }

  paginationEl.innerHTML = '';
  const goTo = (p) => { currentPage = p; loadStudents(); };
  const navBtn = (icon, label, target, disabled) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'adv-page adv-page--nav';
    btn.innerHTML = `<span class="material-icons" aria-hidden="true">${icon}</span>`;
    btn.setAttribute('aria-label', label);
    btn.disabled = disabled;
    if (!disabled) btn.onclick = () => goTo(target);
    return btn;
  };

  paginationEl.appendChild(navBtn('chevron_left', 'หน้าก่อนหน้า', page - 1, page <= 1));
  for (let i = 1; i <= Math.min(totalPages, 5); i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = i;
    btn.className = i === page ? 'adv-page adv-page--on' : 'adv-page';
    if (i === page) btn.setAttribute('aria-current', 'page');
    btn.onclick = () => goTo(i);
    paginationEl.appendChild(btn);
  }
  paginationEl.appendChild(navBtn('chevron_right', 'หน้าถัดไป', page + 1, page >= totalPages));
}

// คอลัมน์ "สถานที่ฝึกงาน": สถานะแบบตอบรับ (ช่องเดียว ไม่แสดงชื่อบริษัท)
//   อาจารย์ยังไม่ตรวจ (WAITING_ADVISOR_APPROVAL) → ปุ่ม "รอตรวจแบบตอบรับ!" เปิด Lightbox
//   อาจารย์อนุมัติแล้ว (ADVISOR_APPROVED)       → "รอตรวจสอบจากแอดมิน"
//   แอดมินยืนยันแล้ว (ACCEPTED)                 → "อนุมัติแล้ว"
//   ไม่อนุมัติ (REJECTED)                       → "แบบตอบรับไม่อนุมัติ"
// สถานะการยื่น/สัมภาษณ์ (4 สถานะ · src/utils/interviewStatus.ts · SCRUM-195) — ยังไม่ได้ยื่น = ไม่แสดง
function advisorInterviewChip(s) {
  const st = s.interviewStatus;
  if (!st || st.key === 'NONE' || st.key === 'RESPONDED') return '';
  const at = st.at && st.key === 'SCHEDULED'
    ? new Date(st.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '';
  const title = [st.label, at && `วันสัมภาษณ์ ${at} น.`, st.note].filter(Boolean).join(' · ');
  return `<span class="adv-iv adv-iv--${st.overdue ? 'amber' : st.tone}" title="${advEsc(title)}"><span class="adv-iv-dot" aria-hidden="true"></span>${advEsc(st.overdue ? 'รอแจ้งผลสัมภาษณ์' : st.label)}${at ? ` ${advEsc(at)}` : ''}</span>`;
}

function advisorPlacementCell(s) {
  const interview = advisorInterviewChip(s);
  let chip = '';
  if (s.hasPendingAcceptance || s.acceptanceStatus === 'WAITING_ADVISOR_APPROVAL') {
    chip = `
      <a href="/advisor-checklist-review?studentId=${s.id}" onclick="return window.openAcceptanceLightbox(event, ${s.id})"
         class="adv-plc-chip adv-plc-chip--action" title="นิสิตอัปโหลดแบบตอบรับแล้ว คลิกเพื่อตรวจและอนุมัติ">
        <span class="material-icons" aria-hidden="true">assignment_turned_in</span>รอตรวจแบบตอบรับ!
      </a>`;
  } else if (s.acceptanceStatus === 'ADVISOR_APPROVED') {
    chip = '<span class="adv-plc-chip adv-plc-chip--wait"><span class="material-icons" aria-hidden="true">hourglass_top</span>รอตรวจสอบจากแอดมิน</span>';
  } else if (s.acceptanceStatus === 'RETURNED') {
    chip = '<span class="adv-plc-chip adv-plc-chip--wait" title="ส่งแบบตอบรับกลับให้แก้แล้ว รอนิสิตอัปโหลดใหม่"><span class="material-icons" aria-hidden="true">undo</span>รอนิสิตแก้แบบตอบรับ</span>';
  } else if (s.acceptanceStatus === 'ACCEPTED') {
    chip = '<span class="adv-plc-chip adv-plc-chip--ok"><span class="material-icons" aria-hidden="true">check_circle</span>อนุมัติแล้ว</span>';
  } else if (s.acceptanceStatus === 'REJECTED') {
    chip = '<span class="adv-plc-chip adv-plc-chip--bad"><span class="material-icons" aria-hidden="true">cancel</span>แบบตอบรับไม่อนุมัติ</span>';
  }
  // ไม่มีสถานะใดเลยและไม่มีสหกิจ → ขีด
  return (interview + chip) || (s.coop ? '' : '<span class="adv-plc-empty">-</span>');
}

// ==========================================
// Export Excel / CSV ด้วย Export Modal Dialog
// ==========================================
window.openExportModal = function() {
  const modal = document.getElementById('export-modal');
  if (!modal) return;

  const totalSelected = selectedStudentIds.size;
  const totalFiltered = currentFilteredCount;
  const totalAll = totalAdvisorStudents || totalFiltered;

  // ตั้งค่าตัวเลขจำนวน
  const countFilteredEl = document.getElementById('export-count-filtered');
  const countSelectedEl = document.getElementById('export-count-selected');
  const countAllEl = document.getElementById('export-count-all');
  if (countFilteredEl) countFilteredEl.textContent = `${totalFiltered} รายการ`;
  if (countSelectedEl) countSelectedEl.textContent = `${totalSelected} รายการ`;
  if (countAllEl) countAllEl.textContent = `${totalAll} รายการ`;

  const radioSelected = document.getElementById('export-scope-selected');
  const radioFiltered = document.getElementById('export-scope-filtered');
  const optSelectedLabel = document.getElementById('export-opt-selected-label');
  const selectedDesc = document.getElementById('export-selected-desc');

  if (totalSelected > 0) {
    if (radioSelected) {
      radioSelected.disabled = false;
      radioSelected.checked = true;
    }
    if (optSelectedLabel) {
      optSelectedLabel.style.opacity = '1';
      optSelectedLabel.style.cursor = 'pointer';
    }
    if (selectedDesc) selectedDesc.textContent = `ส่งออกเฉพาะนิสิต ${totalSelected} คนที่ติ๊กเลือกไว้`;
  } else {
    if (radioSelected) {
      radioSelected.disabled = true;
      radioSelected.checked = false;
    }
    if (optSelectedLabel) {
      optSelectedLabel.style.opacity = '0.5';
      optSelectedLabel.style.cursor = 'not-allowed';
    }
    if (selectedDesc) selectedDesc.textContent = 'ยังไม่ได้ติ๊กเลือกนิสิตในตาราง';
    if (radioFiltered) radioFiltered.checked = true;
  }

  updateExportSummary();
  modal.style.display = 'flex';
};

window.closeExportModal = function() {
  const modal = document.getElementById('export-modal');
  if (modal) modal.style.display = 'none';
};

window.updateExportSummary = function() {
  const selectedRadio = document.querySelector('input[name="export-scope"]:checked');
  const scope = selectedRadio ? selectedRadio.value : 'filtered';
  const totalSelected = selectedStudentIds.size;
  const totalFiltered = currentFilteredCount;
  const totalAll = totalAdvisorStudents || totalFiltered;

  ['filtered', 'selected', 'all'].forEach(s => {
    const label = document.getElementById(`export-opt-${s}-label`);
    if (label) {
      if (s === scope) {
        label.style.borderColor = '#1541D2';
        label.style.backgroundColor = '#F0F5FF';
      } else {
        label.style.borderColor = '#E2E8F0';
        label.style.backgroundColor = '#FFFFFF';
      }
    }
  });

  const summaryText = document.getElementById('export-summary-text');
  if (!summaryText) return;

  if (scope === 'selected') {
    summaryText.textContent = `เตรียมส่งออกข้อมูลนิสิต ${totalSelected} รายการ (เฉพาะที่ติ๊กเลือก)`;
  } else if (scope === 'filtered') {
    summaryText.textContent = `เตรียมส่งออกข้อมูลนิสิต ${totalFiltered} รายการ (ตามตัวกรอง / การค้นหา)`;
  } else {
    summaryText.textContent = `เตรียมส่งออกข้อมูลนิสิต ${totalAll} รายการ (ทั้งหมดในความดูแล)`;
  }
};

window.confirmExport = async function() {
  const btn = document.getElementById('btn-confirm-export');
  const originalBtnHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="material-icons text-sm" style="animation: spin 1s linear infinite;">autorenew</span> กำลังสร้างไฟล์...`;
  }

  try {
    const selectedRadio = document.querySelector('input[name="export-scope"]:checked');
    const scope = selectedRadio ? selectedRadio.value : 'filtered';

    let url = '/api/advisor/export?';
    if (scope === 'selected') {
      if (selectedStudentIds.size === 0) {
        alert('กรุณาเลือกนิสิตในตารางก่อนทำการส่งออก');
        return;
      }
      url += `ids=${Array.from(selectedStudentIds).join(',')}`;
    } else if (scope === 'filtered') {
      const searchInput = document.getElementById('student-search');
      const searchVal = searchInput ? searchInput.value.trim() : '';
      const yearFilter = document.getElementById('year-filter');
      const selectedYear = yearFilter ? yearFilter.value : '';
      const statusFilter = document.getElementById('status-filter');
      const skillFilter = document.getElementById('skill-filter');

      const params = new URLSearchParams();
      if (searchVal) params.set('search', searchVal);
      if (selectedYear) params.set('yearPrefix', selectedYear);
      if (selectedSemester) params.set('semester', selectedSemester);
      if (statusFilter && statusFilter.value) params.set('statusFilter', statusFilter.value);
      if (skillFilter && skillFilter.value) params.set('skillFilter', skillFilter.value);
      const exportProgram = (document.getElementById('program-filter') as HTMLSelectElement | null)?.value || '';
      if (exportProgram) params.set('programPath', exportProgram);
      if (currentFilter) {
        params.set('chartType', currentFilter.chartType);
        params.set('chartKey', currentFilter.chartKey);
      }
      url += params.toString();
    } else {
      url += `all=true`;
    }

    const res = await fetch(url);
    const data = await res.json();
    if (!data.success) {
      alert('Export ไม่สำเร็จ: ' + (data.message || ''));
      return;
    }

    let exportList = data.data || [];

    // Fallback กรองฝั่ง client-side หากต้องการ
    if (scope === 'selected' && selectedStudentIds.size > 0 && exportList.length > selectedStudentIds.size) {
      exportList = exportList.filter(s => selectedStudentIds.has(s.id));
    }

    if (exportList.length === 0) {
      alert('ไม่พบข้อมูลนิสิตสำหรับ export ตามเงื่อนไขที่เลือก');
      return;
    }

    const headers = [
      'รหัสนิสิต',
      'ชื่อ - นามสกุล',
      'เบอร์โทรนิสิต',
      'อาจารย์ที่ปรึกษา',
      'ชั่วโมงอบรม (Soft/Hard/รวม)',
      'สถานะ CV',
      'สถานะ Checklist',
      'ผลการสมัคร/สัมภาษณ์',
      'ชื่อสถานประกอบการ / บริษัท',
      'ตำแหน่งที่ฝึก',
      'ชื่อบุคคลที่ให้ทำหนังสือ (เรียน...)',
      'ตำแหน่งบุคคลที่ให้ทำหนังสือ',
      'ที่อยู่บริษัท',
      'จังหวัด',
      'เบอร์โทรศัพท์บริษัท',
      'อีเมลติดต่อบริษัท',
      'สถานะอนุมัติที่ฝึกงาน',
      'สถานะในระบบ',
    ];

    const rows = exportList.map(s => [
      s.studentCode,
      s.nameTh,
      s.phone,
      s.advisorName,
      s.trainingProgress,
      s.cvStatus,
      s.checklistStatus,
      s.interviewStatus,
      s.companyNameTh,
      s.position,
      s.contactPersonName,
      s.contactPersonPosition,
      s.companyAddress,
      s.province,
      s.companyPhone,
      s.companyEmail,
      s.placementStatus,
      s.dropStatus,
    ].map(v => `"${(v ?? '').toString().replace(/"/g, '""')}"`).join(','));

    const csvContent = '\uFEFF' + [headers.map(h => `"${h}"`).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    const dateStr = new Date().toISOString().slice(0, 10);
    a.download = `รายชื่อและข้อมูลนิสิตฝึกงาน_${scope}_${dateStr}.csv`;
    a.click();
    URL.revokeObjectURL(blobUrl);

    closeExportModal();
  } catch (err) {
    console.error('Export error:', err);
    alert('เกิดข้อผิดพลาดในการ Export');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalBtnHtml;
    }
  }
};

window.exportStudents = function() {
  window.openExportModal();
};

// ปิด Export Modal เมื่อคลิกพื้นหลัง หรือกดปุ่ม Escape
window.addEventListener('click', (e) => {
  const exportModal = document.getElementById('export-modal');
  if (e.target === exportModal) {
    closeExportModal();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeExportModal();
  }
});

// ==========================================
// Filter UI & Clear Filter
// ==========================================
// ล้างช่องค้นหาทุกครั้งที่มีการใช้ filter อื่น (dropdown/กราฟ) เพื่อไม่ให้เงื่อนไขค้นหา+filter ขัดแย้งกัน
function clearSearchBox() {
  const searchEl = document.getElementById('student-search');
  if (searchEl) searchEl.value = '';
}

function updateFilterUI() {
  const badge = document.getElementById('active-filter-badge');
  const btn = document.getElementById('btn-clear-filter');

  const statusVal = document.getElementById('status-filter')?.value;
  const skillVal = document.getElementById('skill-filter')?.value;
  const yearVal = document.getElementById('year-filter')?.value;
  const programVal = document.getElementById('program-filter')?.value;
  const phaseVal = document.getElementById('phase-filter')?.value;
  const searchVal = document.getElementById('student-search')?.value?.trim();

  const hasAnyFilter = currentFilter || statusVal || skillVal || yearVal || programVal || phaseVal || searchVal;

  if (currentFilter || statusVal || skillVal || yearVal || programVal || phaseVal) {
    const parts = [];
    if (currentFilter) parts.push(`กราฟ: ${currentFilter.label}`);
    if (yearVal) parts.push(cohortClassYearLabel(yearVal));
    if (statusVal) parts.push(document.getElementById('status-filter').selectedOptions[0]?.text);
    if (skillVal) parts.push(document.getElementById('skill-filter').selectedOptions[0]?.text);
    if (programVal) parts.push(document.getElementById('program-filter').selectedOptions[0]?.text);
    if (phaseVal) parts.push(document.getElementById('phase-filter').selectedOptions[0]?.text);
    if (badge) {
      badge.textContent = `กรอง: ${parts.join(', ')}`;
      badge.style.display = 'inline-block';
    }
  } else {
    if (badge) badge.style.display = 'none';
  }

  if (btn) {
    btn.style.display = hasAnyFilter ? 'inline-flex' : 'none';
  }
  syncAdvisorSidebar();
}

// Clear filter (จากกราฟ)
window.clearFilter = function() {
  currentFilter = null;
  currentPage = 1;
  document.querySelectorAll('.chart-status-row').forEach(r => r.classList.remove('bg-purple-100', 'font-bold'));
  updateFilterUI();
  loadStudents();
};

// Clear ALL filters (ทุก dropdown + กราฟ + ค้นหา)
window.clearAllFilters = function() {
  currentFilter = null;
  currentPage = 1;
  saveYearFilter(null);
  document.querySelectorAll('.chart-status-row').forEach(r => r.classList.remove('bg-purple-100', 'font-bold'));
  ['status-filter', 'skill-filter', 'program-filter', 'year-filter', 'semester-filter', 'phase-filter'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const sortEl = document.getElementById('sort-by') as HTMLSelectElement | null;
  if (sortEl) sortEl.value = 'critical';
  const searchEl = document.getElementById('student-search');
  if (searchEl) searchEl.value = '';
  updateFilterUI();
  loadStudents();
};

// Dropdown filter events (สถานะ, Skill)
['status-filter', 'skill-filter', 'program-filter', 'phase-filter', 'sort-by'].forEach(id => {
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener('change', () => {
      // เมื่อผู้ใช้เลือก dropdown สถานะ ให้ปลดไฮไลต์กราฟออก เพื่อไม่ให้เงื่อนไขขัดแย้งกัน
      if (currentFilter) {
        currentFilter = null;
        document.querySelectorAll('.chart-status-row').forEach(r => r.classList.remove('bg-purple-100', 'font-bold'));
      }
      clearSearchBox();
      currentPage = 1;
      updateFilterUI();
      loadStudents();
    });
  }
});

// Search event
const searchInput = document.getElementById('student-search');
if (searchInput) {
  let searchTimeout;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      currentPage = 1;
      updateFilterUI();
      loadStudents();
    }, 300);
  });
}

// Year filter event
// จำตัวกรองชั้นปีที่เลือกล่าสุดไว้ในเบราว์เซอร์ (อาจารย์ที่ดูรุ่นฝึกงานไม่ต้องเลือกใหม่ทุกครั้ง · ประชุม 15 ธ.ค. 2569)
const YEAR_FILTER_STORAGE_KEY = 'ict.yearFilter.advisor';
function savedYearFilter(): string | null {
  try { return localStorage.getItem(YEAR_FILTER_STORAGE_KEY); } catch { return null; }
}
function saveYearFilter(value: string | null) {
  try {
    if (value === null) localStorage.removeItem(YEAR_FILTER_STORAGE_KEY);
    else localStorage.setItem(YEAR_FILTER_STORAGE_KEY, value);
  } catch { /* เบราว์เซอร์ปิด localStorage — ใช้ค่าเริ่มต้นตามเดิม */ }
}

window.onYearFilterChange = function() {
  saveYearFilter((document.getElementById('year-filter') as HTMLSelectElement | null)?.value ?? '');
  clearSearchBox();
  currentPage = 1;
  updateFilterUI();
  loadStudents();
};

const yearFilterEl = document.getElementById('year-filter');
if (yearFilterEl) {
  yearFilterEl.addEventListener('change', window.onYearFilterChange);
}

// รหัสปีของนิสิตชั้นปี 3 ในปีการศึกษาปัจจุบัน (ตัดรอบปีการศึกษาที่เดือน มิ.ย. เหมือน studentImportParser)
// เช่น ต.ค. 2569 → ปีการศึกษา 2569 → ปี 3 = รหัส 67 | ม.ค. 2570 → ยังเป็นปีการศึกษา 2569 → รหัส 67
/** ป้ายตัวเลือกตัวกรองชั้นปี: "ปี 3 (รุ่น 67)" — ชั้นปีคำนวณจากรุ่น + ปีการศึกษาปัจจุบัน (ตัดรอบ มิ.ย. · SCRUM-169) */
function cohortClassYearLabel(prefix: string, date = new Date()) {
  const beYear = date.getFullYear() + 543;
  const academicYear = date.getMonth() + 1 < 6 ? beYear - 1 : beYear;
  const n = academicYear - (2500 + Number(prefix)) + 1;
  return n >= 1 && n <= 8 ? `ปี ${n} (รุ่น ${prefix})` : `รุ่น ${prefix}`;
}

/** ป้ายชั้นปี + ช่วงการฝึกข้างชื่อนิสิต (SCRUM-169) — ค่าจาก server: classYearLabel / phase */
const ADV_PHASE_TAG_STYLE = {
  PREP: 'background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE;',
  READY: 'background:#F5F3FF; color:#6D28D9; border:1px solid #DDD6FE;',
  INTERNING: 'background:#ECFDF5; color:#047857; border:1px solid #A7F3D0;',
  DONE: 'background:#F1F5F9; color:#475569; border:1px solid #CBD5E1;',
};
function advisorClassPhaseTagsHtml(s) {
  const pill = (style, text, title) => `<span title="${advisorCoopEsc(title)}" style="display:inline-flex; align-items:center; margin:2px 4px 0 0; padding:1px 7px; border-radius:999px; font-size:10.5px; font-weight:700; white-space:nowrap; ${style}">${advisorCoopEsc(text)}</span>`;
  const parts = [];
  if (s.classYearLabel) parts.push(pill('background:#F8FAFC; color:#334155; border:1px solid #E2E8F0;', s.classYearLabel, 'ชั้นปีปัจจุบัน (คำนวณจากรุ่นในรหัสนิสิต + ปีการศึกษาปัจจุบัน)'));
  if (s.phase && s.phase.text) parts.push(pill(ADV_PHASE_TAG_STYLE[s.phase.key] || ADV_PHASE_TAG_STYLE.PREP, s.phase.text, 'ช่วงการฝึก'));
  return parts.length ? `<div style="line-height:1.2;">${parts.join('')}</div>` : '';
}

function getDefaultYearPrefix(date = new Date()) {
  const beYear = date.getFullYear() + 543;
  const academicYear = date.getMonth() + 1 < 6 ? beYear - 1 : beYear;
  return String((academicYear - 2) % 100).padStart(2, '0');
}

let yearFilterInitialized = false;

// ดึงรายปีจากรหัสนิสิตทั้งหมดมาใส่ Dropdown
async function populateYearFilter(apiUrl) {
  try {
    const select = document.getElementById('year-filter');
    if (!select) return;
    let currentVal = select.value;
    const res = await fetch(`${apiUrl}?page=1&limit=9999`);
    const data = await res.json();
    if (!data.success || !Array.isArray(data.students)) return;
    const years = [...new Set(
      data.students
        .filter(s => s.studentCode && s.studentCode.length >= 2)
        .map(s => s.studentCode.substring(0, 2))
    )].sort((a, b) => Number(b) - Number(a));
    // โหลดหน้าครั้งแรก: default เป็นนิสิตปี 3 ปัจจุบัน (ถ้ามีนิสิตรุ่นนั้นในความดูแล ไม่งั้นแสดงทุกชั้นปี)
    // ครั้งถัดไป (เช่น realtime refresh) คงค่าที่ผู้ใช้เลือกไว้
    if (!yearFilterInitialized) {
      yearFilterInitialized = true;
      // ค่าที่เลือกล่าสุด (ยังมีในรายการ) > ปี 3 ปัจจุบัน
      const saved = savedYearFilter();
      const defaultPrefix = getDefaultYearPrefix();
      if (saved !== null && (saved === '' || years.includes(saved))) currentVal = saved;
      else if (years.includes(defaultPrefix)) currentVal = defaultPrefix;
    }
    select.innerHTML = '';
    const allYearsOption = document.createElement('option');
    allYearsOption.value = '';
    allYearsOption.textContent = 'ทุกชั้นปี';
    allYearsOption.selected = !years.includes(currentVal);
    select.appendChild(allYearsOption);
    years.forEach(y => {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = cohortClassYearLabel(y);
      if (y === currentVal) opt.selected = true;
      select.appendChild(opt);
    });
  } catch (err) {
    console.error('Populate year filter error:', err);
  }
}

// ==========================================
// 4. Modal: ตั้งสถานะนิสิต (Batch Update)
// ==========================================
window.onBatchTypeChange = function() {
  const type = document.getElementById('batch-status-type')?.value;
  const select = document.getElementById('batch-status-select');
  if (!select) return;

  if (type === 'checklist') {
    select.innerHTML = `
      <option value="APPROVED">✓ อาจารย์รีวิวแล้ว (ผ่าน)</option>
      <option value="PENDING">☐ รอผล</option>
      <option value="REJECTED">✗ ไม่ผ่าน / ทำ checklist เพิ่ม</option>
    `;
  } else if (type === 'placement') {
    select.innerHTML = `
      <option value="APPROVED">✓ อนุมัติที่ฝึกงาน</option>
      <option value="PENDING">☐ รอผล</option>
      <option value="REJECTED">✗ ไม่อนุมัติที่ฝึกงาน / เปลี่ยนที่ฝึกงาน</option>
    `;
  } else {
    select.innerHTML = `<option value="">-- กรุณาเลือกประเภทสถานะก่อน --</option>`;
  }
};

window.openSetStatusModal = function() {
  if (selectedStudentIds.size === 0) {
    alert('กรุณาเลือกนิสิตอย่างน้อย 1 คนโดยการติ๊กถูกที่ช่องสี่เหลี่ยมด้านหน้า');
    return;
  }
  document.getElementById('modal-selected-count').textContent = selectedStudentIds.size;

  const typeSelect = document.getElementById('batch-status-type');
  if (typeSelect) {
    typeSelect.value = 'checklist';
    onBatchTypeChange();
  }
  const noteInput = document.getElementById('batch-status-note');
  if (noteInput) noteInput.value = '';

  document.getElementById('modal-set-status').classList.remove('hidden');
};

window.closeSetStatusModal = function() {
  document.getElementById('modal-set-status')?.classList.add('hidden');
  const batchModal = document.getElementById('batch-status-modal');
  if (batchModal) batchModal.style.display = 'none';
};

// ปุ่ม "ตั้งสถานะนิสิต" ในหน้า Advisor Dashboard ใช้ modal #batch-status-modal
window.openBatchStatusModal = function() {
  if (selectedStudentIds.size === 0) {
    alert('กรุณาเลือกนิสิตอย่างน้อย 1 คนโดยการติ๊กถูกที่ช่องสี่เหลี่ยมด้านหน้า');
    return;
  }
  const typeSelect = document.getElementById('batch-status-type');
  if (typeSelect) {
    typeSelect.value = 'checklist';
    onBatchTypeChange();
  }
  const noteInput = document.getElementById('batch-status-note');
  if (noteInput) noteInput.value = '';

  const modal = document.getElementById('batch-status-modal');
  if (modal) modal.style.display = 'flex';
};

window.closeBatchStatusModal = function() {
  window.closeSetStatusModal();
};

window.submitAdvisorBatchStatus = function() {
  return window.submitBatchStatus();
};

window.submitBatchStatus = async function() {
  const statusType = document.getElementById('batch-status-type')?.value;
  const status = document.getElementById('batch-status-select')?.value;
  const note = document.getElementById('batch-status-note')?.value || '';

  if (!statusType) {
    alert('กรุณาเลือกประเภทสถานะ (Checklist หรือ ข้อมูลบริษัทที่เข้าฝึกงาน)');
    return;
  }
  if (!status) {
    alert('กรุณาเลือกสถานะ');
    return;
  }

  try {
    const res = await fetch('/api/advisor/batch-status', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentIds: Array.from(selectedStudentIds),
        statusType,
        status,
        note,
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert(data.message);
      closeSetStatusModal();
      selectedStudentIds.clear();
      await loadStudents();
    } else {
      alert('เกิดข้อผิดพลาด: ' + data.message);
    }
  } catch (err) {
    console.error('Batch status update error:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อ');
  }
};

// ==========================================
// แถบเมนูด้านซ้าย (CR-041) + บริษัทใหม่รอตรวจ (CR-042)
// เมนูงานค้าง (Checklist / แบบตอบรับ / CV) = หน้าคิวตรวจ (CR-044 · advisor_review_queue.js)
// ==========================================
let currentAdvisorWorkspace = 'overview'; // 'overview' | 'companies' | 'companysummary' | 'up23' | 'queue'
let currentAdvisorQueueKind = '';
const ADV_QUEUE_KINDS = ['checklist', 'acceptance', 'cv'];

function advEsc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function setAdvBadge(id, count) {
  const el = document.getElementById(id);
  if (!el) return;
  const n = Number(count) || 0;
  el.textContent = String(n);
  el.classList.toggle('has-work', n > 0);
}

function showAdvisorWorkspace(ws) {
  currentAdvisorWorkspace = ['companies', 'companysummary', 'up23', 'queue'].includes(ws) ? ws : 'overview';
  ['overview', 'companies', 'companysummary', 'up23', 'queue'].forEach((k) => {
    const panel = document.getElementById(`advisor-workspace-${k}`);
    if (panel) panel.style.display = currentAdvisorWorkspace === k ? 'block' : 'none';
  });
}

// ไฮไลต์เมนูตามหน้าที่เปิด
function syncAdvisorSidebar() {
  let active = 'overview';
  if (['companies', 'companysummary', 'up23'].includes(currentAdvisorWorkspace)) active = currentAdvisorWorkspace;
  else if (currentAdvisorWorkspace === 'queue') active = currentAdvisorQueueKind;
  ['overview', 'checklist', 'acceptance', 'cv', 'up23', 'companies', 'companysummary'].forEach((k) => {
    const btn = document.getElementById(`adv-nav-${k}`);
    if (btn) btn.setAttribute('aria-current', k === active ? 'page' : 'false');
  });
}

function updateAdvisorSidebarMode() {
  const root = document.getElementById('advisor-dashboard');
  const isSupervisor = currentRoleMode === 'SUPERVISOR';
  if (root) root.classList.toggle('is-supervisor-mode', isSupervisor);
  const subtitle = document.getElementById('adv-side-subtitle');
  if (subtitle) subtitle.textContent = isSupervisor ? 'อาจารย์นิเทศก์ · ICT UP' : 'อาจารย์ที่ปรึกษา · ICT UP';
  const note = document.getElementById('adv-side-note');
  if (note) {
    note.innerHTML = isSupervisor
      ? '<strong>นิสิตในการนิเทศ</strong>ดูติดตามสถานะได้อย่างเดียว'
      : '<strong>นิสิตในที่ปรึกษา</strong>ตัวเลขบนเมนูคืองานที่รออาจารย์ดำเนินการ';
  }
  if (isSupervisor && currentAdvisorWorkspace !== 'overview') showAdvisorWorkspace('overview');
  syncAdvisorSidebar();
}

window.advSidebarGo = function(key) {
  if (key === 'companies') {
    showAdvisorWorkspace('companies');
    syncAdvisorSidebar();
    loadAdvisorCompanyReview();
    return;
  }
  if (key === 'companysummary') {
    // สรุปรายบริษัท (components/company_summary.js · CR-025) — ดูอย่างเดียว
    showAdvisorWorkspace('companysummary');
    syncAdvisorSidebar();
    if (window.CompanySummary) window.CompanySummary.load('adv-company-summary-root', '/api/advisor/company-summary');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (key === 'up23') {
    // ตรวจสอบโครงสร้างหลักสูตร (UP23) ของนิสิตในที่ปรึกษา (advisor_up23.js)
    showAdvisorWorkspace('up23');
    syncAdvisorSidebar();
    if (typeof window.loadAdvisorUp23 === 'function') window.loadAdvisorUp23();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (ADV_QUEUE_KINDS.includes(key)) {
    // งานค้าง: หน้าคิวตรวจ (รายชื่อนิสิต กดเปิดแล้วตรวจได้ทันที)
    currentAdvisorQueueKind = key;
    showAdvisorWorkspace('queue');
    syncAdvisorSidebar();
    if (typeof window.openAdvisorQueue === 'function') window.openAdvisorQueue(key);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  showAdvisorWorkspace('overview');
  syncAdvisorSidebar();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

// ---------- บริษัทใหม่รอตรวจ ----------
let advCompanyItems = [];
let advCompanyTargets = [];

function showAdvCompanyToast(message, isError) {
  const el = document.getElementById('adv-co-toast');
  if (!el) return;
  el.textContent = message;
  el.className = `adv-co-toast ${isError ? 'is-error' : 'is-ok'}`;
}

const ADV_CHECKLIST_TAG = {
  PENDING: '<span class="adv-co-tag adv-co-tag--wait">Checklist รอตรวจ</span>',
  APPROVED: '<span class="adv-co-tag adv-co-tag--ok">Checklist ผ่าน</span>',
};

// บริษัทเดิมแต่จังหวัดใหม่ (SCRUM-193): ชื่อตรวจแล้ว → มีแค่ "ยืนยันสาขานี้" กับ "จังหวัดผิด ให้นิสิตแก้"
function renderAdvBranchItem(item, i, meta, students, locked) {
  const askedAt = item.provinceFixAskedAt ? new Date(item.provinceFixAskedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  return `
      <article class="adv-co-item">
        <div class="adv-co-head">
          <div style="min-width:0;">
            <div class="adv-co-name">${advEsc(item.name)} <span class="adv-co-tag adv-co-tag--wait" style="margin-left:6px;">บริษัทเดิม · จังหวัดใหม่</span></div>
            <div class="adv-co-meta">${advEsc(meta || item.province)}</div>
          </div>
          <span class="adv-co-count">นิสิต ${item.students.length} คน</span>
        </div>
        <div style="margin-top:10px; padding:10px 14px; border-radius:10px; background:#F8FAFC; border:1px solid #E2E8F0; font-size:13px; line-height:1.7; color:#334155;">
          นิสิตกรอก <b>${advEsc(item.province)}</b> · ในระบบมีบริษัทนี้ที่ <b>${advEsc(item.otherBranches.join(', '))}</b>
        </div>
        <ul class="adv-co-students">${students}</ul>
        ${askedAt ? `<div style="font-size:12.5px; color:#92400E; margin-top:4px;">แจ้งนิสิตให้แก้จังหวัดแล้วเมื่อ ${advEsc(askedAt)} — นิสิตแก้แล้วรายการนี้จะหายเอง</div>` : ''}
        <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:12px;">
          <button type="button" class="adv-co-btn adv-co-btn--confirm" onclick="advConfirmBranch(${i})">
            <span class="material-icons" style="font-size:16px;" aria-hidden="true">check_circle</span> ยืนยันสาขานี้
          </button>
          <button type="button" class="adv-co-btn adv-co-btn--undo" onclick="advWrongProvince(${i})" ${locked ? 'disabled title="ออกหนังสือขอความอนุเคราะห์แล้ว ติดต่อเจ้าหน้าที่"' : ''}>
            <span class="material-icons" style="font-size:16px;" aria-hidden="true">wrong_location</span> จังหวัดผิด ให้นิสิตแก้
          </button>
        </div>
      </article>`;
}

window.advConfirmBranch = function(index) {
  const item = advCompanyItems[index];
  if (!item) return;
  if (!window.confirm(`ยืนยันว่า "${item.name}" มีสาขาที่ ${item.province} จริง?\nยืนยันแล้วเจ้าหน้าที่ไม่ต้องตรวจซ้ำ`)) return;
  postAdvCompanyAction('/api/advisor/company-review/confirm', { key: item.key });
};

window.advWrongProvince = function(index) {
  const item = advCompanyItems[index];
  if (!item) return;
  if (!window.confirm(`แจ้งนิสิต ${item.editableCount} คนให้แก้จังหวัดของ "${item.name}"?\nสถานะ Checklist ไม่เปลี่ยน`)) return;
  postAdvCompanyAction('/api/advisor/company-review/wrong-province', { key: item.key });
};

function renderAdvCompanyItems() {
  const listEl = document.getElementById('adv-co-list');
  if (!listEl) return;
  if (advCompanyItems.length === 0) {
    listEl.innerHTML = '<div class="adv-co-empty">ไม่มีบริษัทใหม่รอตรวจ — บริษัทของนิสิตในที่ปรึกษาอยู่ในฐานข้อมูลกลางครบแล้ว</div>';
    return;
  }
  listEl.innerHTML = advCompanyItems.map((item, i) => {
    const meta = [item.province, item.address].filter((v) => v && v !== '-' && !/^รอ/.test(v)).join(' · ');
    const students = item.students.map((r) => `
      <li>${advEsc(r.studentCode)} ${advEsc(r.nameTh)}${ADV_CHECKLIST_TAG[r.checklistStatus] || ''}${r.letterIssued ? '<span class="adv-co-tag adv-co-tag--lock">ออกหนังสือแล้ว · ไม่เปลี่ยนชื่อ</span>' : ''}</li>`).join('');
    const locked = item.editableCount === 0;
    if (item.isBranch) return renderAdvBranchItem(item, i, meta, students, locked);
    return `
      <article class="adv-co-item">
        <div class="adv-co-head">
          <div style="min-width:0;">
            <div class="adv-co-name">${advEsc(item.name)}</div>
            <div class="adv-co-meta">${meta ? advEsc(meta) : 'นิสิตยังไม่ได้ระบุที่อยู่'}</div>
          </div>
          <span class="adv-co-count">นิสิต ${item.students.length} คน</span>
        </div>
        <ul class="adv-co-students">${students}</ul>
        <div class="adv-co-actions">
          <div class="adv-co-action">
            <label for="adv-co-name-${i}">ยืนยันชื่อบริษัท (แก้ตัวสะกดได้)</label>
            <div class="adv-co-row">
              <input type="text" class="input-field" id="adv-co-name-${i}" value="${advEsc(item.name)}" maxlength="200" ${locked ? 'disabled' : ''}>
              <button type="button" class="adv-co-btn adv-co-btn--confirm" onclick="advConfirmCompany(${i})" ${locked ? 'disabled' : ''}>
                <span class="material-icons" style="font-size:16px;" aria-hidden="true">check_circle</span> ยืนยันชื่อ
              </button>
            </div>
          </div>
          <div class="adv-co-action">
            <label for="adv-co-target-${i}">หรือยุบรวมกับบริษัทที่มีอยู่แล้ว</label>
            <div class="adv-co-row">
              <input type="text" class="input-field" id="adv-co-target-${i}" list="adv-co-targets" placeholder="พิมพ์ค้นหาชื่อบริษัทในฐานข้อมูลกลาง" ${locked ? 'disabled' : ''}>
              <button type="button" class="adv-co-btn adv-co-btn--merge" onclick="advMergeCompany(${i})" ${locked ? 'disabled' : ''}>
                <span class="material-icons" style="font-size:16px;" aria-hidden="true">merge_type</span> ยุบรวม
              </button>
            </div>
          </div>
        </div>
        ${locked ? '<div class="adv-co-locked-note">นิสิตทุกคนที่ใช้ชื่อนี้ออกหนังสือขอความอนุเคราะห์แล้ว — ถ้าต้องแก้ชื่อ ติดต่อเจ้าหน้าที่</div>' : ''}
      </article>`;
  }).join('');
}

function renderAdvCompanyLogs(logs) {
  const el = document.getElementById('adv-co-logs');
  if (!el) return;
  if (!logs || logs.length === 0) {
    el.innerHTML = '<div class="adv-co-empty">ยังไม่มีประวัติการยุบรวม</div>';
    return;
  }
  const fmt = (iso) => {
    try { return new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }); } catch (_) { return iso; }
  };
  el.innerHTML = `
    <div style="overflow-x:auto;">
      <table class="data-table" style="width:100%;">
        <thead><tr><th style="width:20%;">วันที่</th><th>ชื่อเดิม → บริษัทในฐานข้อมูลกลาง</th><th style="width:12%;" class="text-center">นิสิต</th><th style="width:24%;" class="text-center">ย้อนกลับ</th></tr></thead>
        <tbody>
          ${logs.map((l) => {
            let action;
            if (l.undoneAt) action = `<span style="color:#64748B; font-size:12.5px;">ย้อนกลับแล้ว (${advEsc(fmt(l.undoneAt))})</span>`;
            else if (l.undoBlockReason) action = `<span style="color:#92400E; font-size:12.5px;">${advEsc(l.undoBlockReason)}</span>`;
            else action = `<button type="button" class="adv-co-btn adv-co-btn--undo" onclick="advUndoMerge('${advEsc(l.id)}')"><span class="material-icons" style="font-size:16px;" aria-hidden="true">undo</span> ย้อนกลับ</button>`;
            return `<tr>
              <td style="font-size:12.5px; color:#475569;">${advEsc(fmt(l.mergedAt))}</td>
              <td style="font-size:13px;"><span style="color:#64748B;">${advEsc(l.fromName)}</span> → <strong>${advEsc(l.targetName)}</strong></td>
              <td class="text-center">${Number(l.studentCount) || 0} คน</td>
              <td class="text-center">${action}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
}

async function loadAdvisorCompanyReview() {
  const listEl = document.getElementById('adv-co-list');
  try {
    const res = await fetch('/api/advisor/company-review');
    const data = await res.json();
    if (!data.success) {
      if (listEl) listEl.innerHTML = `<div class="adv-co-empty">${advEsc(data.message || 'โหลดรายการไม่สำเร็จ')}</div>`;
      return;
    }
    advCompanyItems = data.items || [];
    advCompanyTargets = data.targets || [];
    const dl = document.getElementById('adv-co-targets');
    if (dl) {
      dl.innerHTML = advCompanyTargets.map((t) =>
        `<option value="${advEsc(t.nameTh)}">${advEsc([t.nameEn, t.province].filter(Boolean).join(' · '))}</option>`
      ).join('');
    }
    renderAdvCompanyItems();
    renderAdvCompanyLogs(data.logs || []);
    setAdvBadge('adv-badge-companies', advCompanyItems.length);
  } catch (err) {
    console.error('Load advisor company review error:', err);
    if (listEl) listEl.innerHTML = '<div class="adv-co-empty">โหลดรายการไม่สำเร็จ กรุณาลองใหม่</div>';
  }
}

async function postAdvCompanyAction(url, body) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    const data = await res.json();
    showAdvCompanyToast(data.message || (data.success ? 'บันทึกแล้ว' : 'บันทึกไม่สำเร็จ'), !data.success);
    if (data.success) {
      await loadAdvisorCompanyReview();
      loadDashboardSummary();
    }
  } catch (err) {
    console.error('Advisor company action error:', err);
    showAdvCompanyToast('เกิดข้อผิดพลาดในการเชื่อมต่อ', true);
  }
}

window.advConfirmCompany = function(index) {
  const item = advCompanyItems[index];
  const input = document.getElementById(`adv-co-name-${index}`);
  if (!item || !input) return;
  const nameTh = input.value.replace(/\s+/g, ' ').trim();
  if (!nameTh) {
    showAdvCompanyToast('กรุณาระบุชื่อบริษัท', true);
    input.focus();
    return;
  }
  const renamedNote = nameTh !== item.name ? `\nชื่อบริษัทใน Checklist ของนิสิตจะเปลี่ยนจาก "${item.name}" เป็น "${nameTh}"` : '';
  const branchNote = item.provinceKey ? ` (${item.province})` : '';
  if (!window.confirm(`ยืนยันเพิ่ม "${nameTh}"${branchNote} เข้าฐานข้อมูลบริษัทกลาง?${renamedNote}`)) return;
  postAdvCompanyAction('/api/advisor/company-review/confirm', { key: item.key, nameTh });
};

window.advMergeCompany = function(index) {
  const item = advCompanyItems[index];
  const input = document.getElementById(`adv-co-target-${index}`);
  if (!item || !input) return;
  const typed = input.value.replace(/\s+/g, '').toLowerCase();
  const sameName = advCompanyTargets.filter((t) => String(t.nameTh).replace(/\s+/g, '').toLowerCase() === typed);
  if (sameName.length === 0) {
    showAdvCompanyToast('กรุณาเลือกบริษัทปลายทางจากรายการที่ระบบแนะนำ', true);
    input.focus();
    return;
  }
  // ชื่อเดียวกันมีได้หลายจังหวัด → ใช้สาขาจังหวัดเดียวกับที่นิสิตกรอก (หรือสาขาที่ยังไม่ระบุจังหวัด)
  const target = sameName.find((t) => t.provinceKey === item.provinceKey)
    || sameName.find((t) => !t.provinceKey || !item.provinceKey);
  if (!target) {
    showAdvCompanyToast(`"${sameName[0].nameTh}" ในฐานข้อมูลกลางอยู่ที่${sameName.map((t) => t.province).join(', ')} แต่นิสิตกรอก${item.province} — ถ้าเป็นคนละสาขา ให้แก้ชื่อให้ตรงแล้วกด "ยืนยันชื่อ" แทน`, true);
    input.focus();
    return;
  }
  const count = item.editableCount;
  if (!window.confirm(`ยุบรวม "${item.name}" เข้ากับ "${target.nameTh}"?\nชื่อบริษัทใน Checklist ของนิสิต ${count} คนจะเปลี่ยนเป็น "${target.nameTh}" (ย้อนกลับได้ในประวัติการยุบรวม)`)) return;
  postAdvCompanyAction('/api/advisor/company-review/merge', { key: item.key, targetCompanyId: target.id });
};

window.advUndoMerge = function(logId) {
  if (!window.confirm('ย้อนกลับการยุบรวมนี้? ชื่อบริษัทของนิสิตจะกลับเป็นชื่อเดิม และกลับไปอยู่ในรายการรอตรวจ')) return;
  postAdvCompanyAction(`/api/advisor/company-merges/${encodeURIComponent(logId)}/undo`, {});
};

// เริ่มโหลด
initAdvisorDashboard();

// ⚡ เมื่อมีสัญญาณ Real-time / Polling ให้อัปเดตเฉพาะข้อมูลสรุปและตารางนิสิต (ไม่ต้องโหลด /auth/me และ dropdown limit=9999 ซ้ำ)
window.addEventListener('app:data-updated', () => {
  loadDashboardSummary();
  loadStudents();
});
// สีป้ายสถานะสหกิจ (coopProgress.tone จาก server) — inline style เพราะ class Tailwind ที่ไม่เคยใช้จะไม่ถูก build
const ADVISOR_COOP_TONE_STYLE = {
  wait: 'background:#FEF3C7; color:#92400E;',
  progress: 'background:#DBEAFE; color:#1E40AF;',
  done: 'background:#DCFCE7; color:#166534;',
};
// สีป้ายขั้นเอกสาร (dispatchStage.key จาก server: src/utils/dispatchStage.ts)
const ADVISOR_DISPATCH_STAGE_STYLE = {
  request_letter_issued: 'background:#E0F2FE; color:#075985;',
  acceptance_uploaded: 'background:#DBEAFE; color:#1E40AF;',
  dispatch_letter_issued: 'background:#DCFCE7; color:#166534;',
  dispatched: 'background:#166534; color:#FFFFFF;',
};

/** เหตุผลที่ยังไม่ไปฝึกงาน (BR-58 — อาจารย์ประจำวิชาพิมพ์เอง → escape ก่อนใส่ HTML) */
function advisorNotInterningReasonTagHtml(reason) {
  const text = String(reason || '-').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md" style="background:#FFF7ED; color:#9A3412; border:1px solid #FED7AA; max-width:260px; white-space:normal;" title="เหตุผลที่ยังไม่ไปฝึกงาน">เหตุผล: ${text}</span>`;
}

/** ป้ายเส้นทางข้างชื่อนิสิต (programPath จาก server: studentProgramPath ใน src/utils/coopPostings.ts) — ยังไม่เลือก = ไม่มีป้าย */
function advisorProgramTagHtml(path) {
  if (path === 'COOP') return ' <span class="prog-tag prog-tag--coop" title="สหกิจศึกษา (มีใบสมัครสหกิจที่ยังไม่จบ)">สหกิจ</span>';
  if (path === 'INTERNSHIP') return ' <span class="prog-tag prog-tag--intern" title="ฝึกงาน (ยื่นสถานประกอบการแล้ว)">ฝึกงาน</span>';
  return '';
}

/** ป้ายแดง "ติดวิชา N" ข้างชื่อนิสิต (SCRUM-160) — นิสิตตรวจสอบโครงสร้างหลักสูตร (UP23) แล้วแจ้งว่ามีวิชาที่ตก/ไม่ผ่านตามแผน
 *  curriculum จาก server: curriculumSummary ใน src/utils/curriculumCheck.ts (รอบปัจจุบัน) · ดูรายวิชาได้ในหน้ารายละเอียดนิสิต */
function advisorUp23TagHtml(c) {
  if (!c || !c.hasFailed) return '';
  const n = Number(c.failedCount) || 0;
  // แดง = รอคุณพิจารณา (ล็อกตั้งแต่ Checklist) · ส้ม = อนุญาตแล้ว
  const allowed = c.status === 'ALLOWED';
  const tone = allowed ? 'background:#FFEDD5; color:#C2410C; border:1px solid #FED7AA;' : 'background:#FEE2E2; color:#B91C1C; border:1px solid #FECACA;';
  const title = `นิสิตแจ้งว่ามีวิชาที่ได้ F, I หรือ U (UP23) — ${allowed ? 'อนุญาตให้ทำต่อแล้ว' : 'ยื่น Checklist ไม่ได้จนกว่าอาจารย์ที่ปรึกษาจะอนุญาต'} · ดูรายวิชาในหน้ารายละเอียดนิสิต`;
  return ` <span title="${title}" style="display:inline-flex; align-items:center; gap:2px; margin-left:4px; padding:1px 8px; border-radius:999px; ${tone} font-size:11px; font-weight:700; white-space:nowrap; vertical-align:middle;"><span class="material-icons" style="font-size:13px;">${allowed ? 'check_circle' : 'lock'}</span>ติดวิชา${n ? ` ${n}` : ''} · ${allowed ? 'อนุญาตแล้ว' : 'รอพิจารณา'}</span>`;
}

/** escape ข้อความในป้ายสหกิจ (ชื่อบริษัทมาจากประกาศ/นิสิต) */
function advisorCoopEsc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ป้ายเตือนใต้ป้ายสถานะแบบกระชับ: แสดงป้ายที่สำคัญสุด 1 ป้าย ที่เหลือพับไว้ในปุ่ม "+N" (กดเพื่อดู)
// กันแถวนิสิตสูงขึ้นเรื่อย ๆ เมื่อมีสถานะค้างหลายอย่าง · ลำดับความสำคัญ: แดง (rose) > เหลือง (amber) > อื่น ๆ
function compactAlertTagsHtml(tags) {
  if (!tags || tags.length === 0) return '';
  const rank = (t) => (t.includes('bg-rose-50') ? 0 : t.includes('bg-amber-50') ? 1 : 2);
  const sorted = tags.map((t, i) => ({ t, i })).sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i).map((x) => x.t);
  if (sorted.length === 1) return sorted[0];
  const rest = sorted.slice(1);
  return `<details class="st-more">
    <summary class="st-more-head">${sorted[0]}<span class="st-more-btn" title="ดูสถานะอื่นอีก ${rest.length} รายการ">+${rest.length}</span></summary>
    <div class="st-more-body">${rest.join('')}</div>
  </details>`;
}
