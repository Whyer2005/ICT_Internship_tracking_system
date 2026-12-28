// @ts-nocheck
// ===== รายชื่อสาขากลาง: อ่านจาก <script id="ict-majors-data"> ที่หน้าเพจฝังมา (ต้นทาง: src/utils/majors.ts) =====
let ictMajorsCache: Array<{ code: string; name: string; fullName: string; degreeCode: string; degreeName: string; keywords: string[] }> | null = null;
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

function normalizeMajorName(raw?: string | null): string {
  const found = findIctMajor(raw);
  if (found) return found.name;
  return String(raw || '').trim().replace(/^\d+\s*/, '').replace(/^(สาขาวิชา|สาขา)\s*/, '').trim();
}

function ictMajorOptionsHtml(): string {
  return getIctMajors().map(m => `<option value="${m.name}">${m.fullName}</option>`).join('');
}

// ชื่อเต็ม "หลักสูตร... สาขาวิชา..." (จับคู่ไม่ได้ → คืนค่าเดิม)
function fullMajorName(major?: string | null): string {
  const found = findIctMajor(major);
  return found ? found.fullName : (major || '-');
}

function formatMajorName(major?: string | null): string {
  if (!major) return '-';
  const found = findIctMajor(major);
  if (found) return `${found.name} (${found.code})`;
  return normalizeMajorName(major) || major;
}

let allStudents = [];
let currentPage = 1;
const pageLimit = 12;
let selectedStudentIds = new Set();
let currentUserRole = null; // เก็บ role ของ user ที่ login อยู่
let currentTab = 'active'; // 'active' (ไปฝึก) | 'dropped' | 'not_interning' (BR-58)
let totalActiveStudents = 0;
let totalDroppedStudents = 0;
let totalNotInterningStudents = 0;
let currentFilteredCount = 0;

// ==========================================
// โหลดข้อมูลสรุปและรายชื่อนิสิต
// ==========================================
async function initAdminDashboard() {
  // ดึง role ของ user ที่ login อยู่
  try {
    const meRes = await fetch('/auth/me');
    const meData = await meRes.json();
    if (meData.authenticated) {
      currentUserRole = meData.user.role;
      const user = meData.user;
      const isCourseAdminOrStaff = Boolean(user.isCourseAdmin || user.isStaff || user.role === 'STAFF' || user.role === 'ADMIN');

      // ถ้า user เป็น advisor/supervisor อย่างเดียวแต่หลุดมาหน้านี้ ให้พาไป dashboard ที่ปรึกษา
      if (!isCourseAdminOrStaff && (user.isAdvisor || user.role === 'ADVISOR' || user.isSupervisor)) {
        window.location.replace('/advisor-dashboard');
        return;
      }

      const majorSelect = document.getElementById('major-filter') as HTMLSelectElement | null;
      const isCentral = Boolean(user.role === 'ADMIN' || user.role === 'STAFF' || user.isStaff || !user.department);

      const urlParams = new URLSearchParams(window.location.search);
      const urlRoleMode = urlParams.get('roleMode');
      const activeRoleMode = urlRoleMode || user.activeRoleMode;

      // หน้าอาจารย์ประจำวิชา = /course-dashboard · หน้าเจ้าหน้าที่/แอดมิน = /admin-dashboard (แยกกัน ไม่สลับมุมมองในหน้าเดียว)
      const onCoursePage = /^\/course-dashboard/i.test(window.location.pathname);
      // มีสิทธิ์อาจารย์ประจำวิชา: ตั้งค่า isCourseAdmin หรือบุคลากรสาขาที่ไม่ใช่เจ้าหน้าที่ (ตรงกับเงื่อนไขเดิมของมุมมองนี้)
      const canCourseInstructor = Boolean(user.isCourseAdmin || (user.department && !user.isStaff && user.role !== 'STAFF'));
      const canStaff = Boolean(user.isStaff || user.role === 'STAFF' || (user.role === 'ADMIN' && !user.department));
      const wantsCourse = activeRoleMode === 'COURSE_INSTRUCTOR' || (!user.isStaff && user.role !== 'STAFF' && Boolean(user.department));
      if (onCoursePage && !canCourseInstructor) {
        window.location.replace('/admin-dashboard' + window.location.search);
        return;
      }
      if (!onCoursePage && wantsCourse && !(canStaff && activeRoleMode === 'FACULTY_STAFF')) {
        window.location.replace('/course-dashboard' + window.location.search);
        return;
      }
      // เปิดหน้าอาจารย์ประจำวิชาตรง ๆ (เช่นจากการแจ้งเตือน) ขณะบทบาทในระบบเป็นอย่างอื่น → สลับบทบาทให้ตรงกับหน้า
      if (onCoursePage && user.isCourseAdmin && user.activeRoleMode !== 'COURSE_INSTRUCTOR') {
        try {
          await fetch('/auth/switch-role', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ roleMode: 'COURSE_INSTRUCTOR' }),
          });
        } catch (_) {}
      }

      // ตรวจสอบว่าเป็นบทบาทอาจารย์ประจำวิชา (Course Instructor) หรือไม่ — ตามหน้าที่เปิด
      const isCourseInstructor = onCoursePage;

      const adminSidebar = document.getElementById('admin-sidebar');
      const adminLayout = document.getElementById('admin-layout');
      const btnSetSupervisor = document.getElementById('btn-set-supervisor');
      const btnManageStaffRoles = document.getElementById('btn-manage-staff-roles');
      const btnSetAdvisor = document.getElementById('btn-set-advisor');
      const btnSetStatus = document.getElementById('btn-set-status');
      const btnImportStudent = document.getElementById('btn-import-student');

      if (isCourseInstructor) {
        // === มุมมองอาจารย์ประจำวิชา (Course Instructor) ประจำสาขา ===
        if (majorSelect && user.department) {
          majorSelect.value = user.department;
          majorSelect.disabled = true;
          majorSelect.title = `คุณดูแลเฉพาะสาขาวิชา${user.department}`;
        }

        // 1. แถบเมนูด้านซ้ายแบบอาจารย์ประจำวิชา (CR-041): ภาพรวม · ชั่วโมงอบรมรออนุมัติ · ฐานข้อมูลบริษัท (ดูอย่างเดียว)
        //    เมนู/ปุ่มงานเจ้าหน้าที่ (class staff-only) ซ่อนด้วย CSS ของ .is-course-admin — API ฝั่งเขียนก็กันไว้ที่ requireCompanyStaff
        document.getElementById('admin-dashboard')?.classList.add('is-course-admin');
        if (adminSidebar) adminSidebar.style.display = 'flex';
        if (adminLayout) adminLayout.classList.remove('no-sidebar');
        const brandSubtitle = document.getElementById('admin-brand-subtitle');
        if (brandSubtitle) brandSubtitle.textContent = `อาจารย์ประจำวิชา · ${user.department || 'ICT UP'}`;
        const sidebarNote = document.getElementById('admin-sidebar-note');
        if (sidebarNote) {
          sidebarNote.innerHTML = '<strong></strong>อนุมัติชั่วโมงอบรม บันทึกผลตอบรับ และดูฐานข้อมูลบริษัท (แก้ไขได้เฉพาะเจ้าหน้าที่)';
          const strong = sidebarNote.querySelector('strong');
          if (strong) strong.textContent = `สาขา ${user.department || ''}`.trim();
        }
        const wsParamCi = urlParams.get('ws');
        if (['companies', 'companysummary', 'training', 'acceptance'].includes(wsParamCi) && typeof window.switchAdminWorkspace === 'function') {
          window.switchAdminWorkspace(wsParamCi);
        }

        // 2. ซ่อนปุ่มเฉพาะงานส่วนกลางของ Super Admin / เจ้าหน้าที่คณะ (พี่จอม)
        if (btnSetSupervisor) btnSetSupervisor.style.display = 'none';
        if (btnManageStaffRoles) btnManageStaffRoles.style.display = 'none';

        // 3. แสดงปุ่มหน้าที่หลักของอาจารย์ประจำวิชา
        if (btnSetAdvisor) btnSetAdvisor.style.display = 'inline-flex';
        if (btnSetStatus) btnSetStatus.style.display = 'inline-flex';
        // นำเข้ารายชื่อ (Excel): ซ่อนไว้ก่อนสำหรับอาจารย์ประจำวิชา (ผู้ใช้ขอ 2 ธ.ค. 2569) — เจ้าหน้าที่ยังนำเข้าได้
        if (btnImportStudent) btnImportStudent.style.display = 'none';
      } else {
        // === มุมมอง Super Admin / เจ้าหน้าที่ส่วนกลางทั้งคณะ (พี่จอม) ===
        if (adminSidebar) adminSidebar.style.display = 'flex';
        if (adminLayout) adminLayout.classList.remove('no-sidebar');

        if (btnSetSupervisor) btnSetSupervisor.style.display = 'inline-flex';
        if (btnManageStaffRoles) btnManageStaffRoles.style.display = 'inline-flex';
        // ดรอป / กู้คืนนิสิต: ปุ่มมี class course-admin-only (เจ้าหน้าที่ไม่เห็น — API ก็ไม่ให้สิทธิ์)
        // ตั้งอาจารย์ที่ปรึกษา / ตั้งสถานะนิสิต เป็นงานของอาจารย์ประจำวิชา — เจ้าหน้าที่ไม่ใช้ (ผู้ใช้ขอเอาออก 1 ธ.ค. 2569)
        if (btnSetAdvisor) btnSetAdvisor.style.display = 'none';
        if (btnSetStatus) btnSetStatus.style.display = 'none';
        if (btnImportStudent) btnImportStudent.style.display = 'inline-flex';

        // ลิงก์จากการแจ้งเตือน เช่น /admin-dashboard?ws=issues → เปิดแท็บงานนั้นทันที
        const wsParam = urlParams.get('ws');
        // สรุปรายบริษัท (companysummary) เฉพาะอาจารย์ประจำวิชา — เจ้าหน้าที่ใช้คิวออกหนังสือ แยกตามบริษัท
        const validWs = ['overview', 'unlock', 'events', 'companies', 'coopjobs', 'documents', 'regcheck', 'coop', 'checklist', 'issues'];
        if (wsParam && validWs.includes(wsParam) && typeof window.switchAdminWorkspace === 'function') {
          window.switchAdminWorkspace(wsParam);
        }
      }
    }
  } catch (err) {
    console.error('Failed to fetch user role:', err);
  }

  updateTableHeader();

  await loadDashboardSummary();
  // เติม dropdown ชั้นปีก่อน เพื่อให้ค่า default (นิสิตปี 3 ปัจจุบัน) มีผลตั้งแต่โหลดตารางครั้งแรก
  await populateYearFilter('/api/admin/students');
  await loadStudents();
  await populateAdvisorFilter();
}

// ==========================================
// 1. โหลดข้อมูลสรุปและตารางอาจารย์
// ==========================================
async function loadDashboardSummary() {
  const errorEl = document.getElementById('admin-summary-error');
  const showSummaryError = (message) => {
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    }
    console.error(`Dashboard summary unavailable: ${message}`);
  };

  try {
    const majorFilter = document.getElementById('major-filter') as HTMLSelectElement | null;
    const selectedMajor = majorFilter ? majorFilter.value : 'ALL';
    const semesterFilter = document.getElementById('semester-filter') as HTMLSelectElement | null;
    const selectedSemester = semesterFilter ? semesterFilter.value : '';

    const summaryParams = new URLSearchParams();
    if (selectedMajor && selectedMajor !== 'ALL') summaryParams.set('major', selectedMajor);
    Object.entries(yearFilterQueryParams()).forEach(([k, v]) => summaryParams.set(k, v));
    if (selectedSemester) summaryParams.set('semester', selectedSemester);
    const windowTermVal = (document.getElementById('window-term-filter') as HTMLSelectElement | null)?.value || '';
    if (windowTermVal) summaryParams.set('windowTerm', windowTermVal);

    const summaryQuery = summaryParams.toString();
    const summaryUrl = summaryQuery ? `/api/admin/dashboard-summary?${summaryQuery}` : '/api/admin/dashboard-summary';
    const res = await fetch(summaryUrl);
    if (res.redirected || !res.headers.get('content-type')?.includes('application/json')) {
      showSummaryError('โหลดข้อมูลสรุปไม่ได้ กรุณาเข้าสู่ระบบใหม่และตรวจสอบสิทธิ์การใช้งาน');
      return;
    }

    const data = await res.json();
    if (!res.ok || !data.success) {
      showSummaryError(data.message || 'โหลดข้อมูลสรุปไม่ได้ กรุณาลองใหม่อีกครั้ง');
      return;
    }

    const placementStats = data.placementStats || {};
    const summaryValues = {
      'kpi-total-students': data.totalStudents ?? 0,
      'kpi-placement-approved': placementStats.approved ?? 0,
      'kpi-placement-pending': placementStats.pending ?? 0,
      'kpi-students-without-advisor': data.studentsWithoutAdvisor ?? 0,
    };
    Object.entries(summaryValues).forEach(([id, value]) => {
      const element = document.getElementById(id);
      if (element) element.textContent = String(value);
    });
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }

    // --- ตารางอาจารย์ที่ปรึกษา ---
    renderAdvisorTable(data.advisorSummary);

    // --- สรุปจำนวนนิสิต ---
    const totalEl = document.getElementById('summary-total');
    const withEl = document.getElementById('summary-with-advisor');
    const withoutEl = document.getElementById('summary-without-advisor');
    if (totalEl) totalEl.textContent = data.totalStudents;
    if (withEl) withEl.textContent = data.studentsWithAdvisor;
    if (withoutEl) withoutEl.textContent = data.studentsWithoutAdvisor;
    // แถบสัดส่วนนิสิตที่มีอาจารย์ที่ปรึกษาแล้ว
    const total = Number(data.totalStudents) || 0;
    const withPct = total > 0 ? Math.round(((Number(data.studentsWithAdvisor) || 0) / total) * 100) : 0;
    const pctEl = document.getElementById('summary-with-pct');
    const barEl = document.getElementById('summary-bar-with');
    if (pctEl) pctEl.textContent = `${withPct}%`;
    if (barEl) barEl.style.width = `${withPct}%`;

    // --- Badge บนแท็บ (Active vs Dropped) ---
    totalNotInterningStudents = data.totalNotInterning ?? 0;
    totalActiveStudents = Math.max(0, (data.totalStudents ?? 0) - totalNotInterningStudents);
    totalDroppedStudents = data.totalDropped ?? 0;
    const tabActiveBadge = document.getElementById('tab-badge-active');
    const tabDroppedBadge = document.getElementById('tab-badge-dropped');
    const tabNiBadge = document.getElementById('tab-badge-not-interning');
    if (tabActiveBadge) tabActiveBadge.textContent = totalActiveStudents;
    if (tabDroppedBadge) tabDroppedBadge.textContent = totalDroppedStudents;
    if (tabNiBadge) tabNiBadge.textContent = totalNotInterningStudents;
    const trainingPendingBadge = document.getElementById('badge-training-pending');
    if (trainingPendingBadge) {
      const n = Number(data.pendingTrainingCount) || 0;
      trainingPendingBadge.textContent = `${n} คน`;
      trainingPendingBadge.classList.toggle('has-work', n > 0);
    }
  } catch (err) {
    showSummaryError('เชื่อมต่อเพื่อโหลดข้อมูลสรุปไม่ได้ กรุณาลองใหม่อีกครั้ง');
    console.error('Load dashboard summary error:', err);
  }
}

// ==========================================
// สลับแท็บ นิสิตไปฝึก (Active) / ดรอป (Dropped) / ยังไม่ไปฝึกงาน (Not interning)
// ==========================================
window.switchStudentTab = function(tab) {
  if (currentTab === tab) return;
  currentTab = tab;
  selectedStudentIds.clear();
  currentPage = 1;

  const TAB_INACTIVE = 'tab-pill px-3 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 text-gray-500 hover:text-gray-800 cursor-pointer border border-transparent bg-transparent';
  const TAB_ACTIVE_BASE = 'tab-pill px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 bg-white shadow-sm cursor-pointer border';
  const tabs = [
    { key: 'active', id: 'tab-active', cls: 'text-blue-700 border-blue-100', style: '' },
    { key: 'dropped', id: 'tab-dropped', cls: 'text-red-700 border-red-200', style: '' },
    // สีส้ม = สีเดียวกับป้าย "ยังไม่ไปฝึกงาน" (ใช้ inline เพราะ class สีส้มอาจไม่อยู่ใน CSS ที่ build แล้ว)
    { key: 'not_interning', id: 'tab-not-interning', cls: '', style: 'color:#9A3412; border-color:#FDBA74;' },
  ];
  tabs.forEach(t => {
    const btn = document.getElementById(t.id);
    if (!btn) return;
    const on = t.key === tab;
    btn.className = on ? `${TAB_ACTIVE_BASE} ${t.cls}` : TAB_INACTIVE;
    btn.setAttribute('style', on ? t.style : '');
  });

  // แท็บ "ยังไม่ไปฝึกงาน" ใช้ปุ่มชุดเดียวกับแท็บหลัก (ตั้งสถานะนิสิต → ยกเลิกสถานะได้)
  const activeActions = document.getElementById('active-action-buttons');
  const droppedActions = document.getElementById('dropped-action-buttons');
  if (activeActions) activeActions.style.display = tab === 'dropped' ? 'none' : 'flex';
  if (droppedActions) droppedActions.style.display = tab === 'dropped' ? 'flex' : 'none';

  updateTableHeader();
  loadStudents();
};

function updateTableHeader() {
  const thead = document.getElementById('students-thead');
  if (!thead) return;

  if (currentTab === 'dropped') {
    thead.innerHTML = `
      <tr>
        <th style="width: 13%;">Student ID</th>
        <th style="width: 18%;">ชื่อ-นามสกุล</th>
        <th style="width: 16%;">สาขาวิชา</th>
        <th style="width: 16%;">อาจารย์ที่ปรึกษา</th>
        <th style="width: 17%;">เหตุผลที่ดรอป</th>
        <th style="width: 12%;">วันที่ดรอป</th>
        <th style="width: 8%; min-width: 90px;" class="text-center">
          <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap;" title="เลือกนักศึกษาทั้งหมดในหน้านี้">
            <span style="font-size:12px;">เลือกทั้งหมด</span>
            <input type="checkbox" id="select-all-students" style="width:16px;height:16px;cursor:pointer;" />
          </label>
        </th>
      </tr>
    `;
  } else {
    thead.innerHTML = `
      <tr>
        <th style="width: 14%;">Student ID</th>
        <th style="width: 20%;">ชื่อ-นามสกุล</th>
        <th style="width: 17%;">สาขาวิชา</th>
        <th style="width: 17%;">อาจารย์ที่ปรึกษา</th>
        <th style="width: 24%;">สถานะ</th>
        <th style="width: 8%; min-width: 90px;" class="text-center">
          <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap;" title="เลือกนักศึกษาทั้งหมดในหน้านี้">
            <span style="font-size:12px;">เลือกทั้งหมด</span>
            <input type="checkbox" id="select-all-students" style="width:16px;height:16px;cursor:pointer;" />
          </label>
        </th>
      </tr>
    `;
  }
}

// ==========================================
// 2. โหลดรายชื่อนิสิต
// ==========================================
async function loadStudents() {
  syncFilterChips(); // ค่าตัวกรองอาจถูกตั้งจากโค้ด (ค่าเริ่มต้นชั้นปี, กราฟ, ล้างตัวกรอง) → ไฮไลต์การ์ดให้ตรงทุกครั้ง
  try {
    const searchInput = document.getElementById('student-search');
    const searchVal = searchInput ? searchInput.value.trim() : '';

    let url = `/api/admin/students?page=${currentPage}&limit=${pageLimit}&viewDropped=${currentTab === 'dropped'}&viewNotInterning=${currentTab === 'not_interning'}`;
    if (searchVal) url += `&search=${encodeURIComponent(searchVal)}`;
    Object.entries(yearFilterQueryParams()).forEach(([k, v]) => { url += `&${k}=${encodeURIComponent(v)}`; });

    const semesterFilter = document.getElementById('semester-filter') as HTMLSelectElement | null;
    const selectedSemester = semesterFilter ? semesterFilter.value : '';
    if (selectedSemester) url += `&semester=${encodeURIComponent(selectedSemester)}`;
    const windowTermSel = (document.getElementById('window-term-filter') as HTMLSelectElement | null)?.value || '';
    if (windowTermSel) url += `&windowTerm=${encodeURIComponent(windowTermSel)}`;
    // ช่วงการฝึก (SCRUM-169)
    const phaseSel = (document.getElementById('phase-filter') as HTMLSelectElement | null)?.value || '';
    if (phaseSel) url += `&phase=${encodeURIComponent(phaseSel)}`;

    // Dropdown filters ใหม่
    const statusFilter = document.getElementById('status-filter');
    const advisorFilter = document.getElementById('advisor-filter');
    const skillFilter = document.getElementById('skill-filter');
    if (statusFilter && statusFilter.value) url += `&statusFilter=${encodeURIComponent(statusFilter.value)}`;
    if (advisorFilter && advisorFilter.value) url += `&advisorFilter=${encodeURIComponent(advisorFilter.value)}`;
    if (skillFilter && skillFilter.value) url += `&skillFilter=${encodeURIComponent(skillFilter.value)}`;
    const programVal = (document.getElementById('program-filter') as HTMLSelectElement | null)?.value || '';
    if (programVal) url += `&programPath=${encodeURIComponent(programVal)}`;
    const majorFilter = document.getElementById('major-filter');
    if (majorFilter && majorFilter.value && majorFilter.value !== 'ALL') url += `&major=${encodeURIComponent(majorFilter.value)}`;
    const sortBy = (document.getElementById('sort-by') as HTMLSelectElement | null)?.value || 'critical';
    url += `&sortBy=${encodeURIComponent(sortBy)}`;

    const res = await fetch(url);
    const data = await res.json();
    if (!data.success) return;

    const studentsToRender = data.students || [];
    currentFilteredCount = data.total;

    renderStudentTable(studentsToRender, data.total, data.page, Math.max(1, Math.ceil(data.total / pageLimit)));
  } catch (err) {
    console.error('Load students error:', err);
  }
}

// ==========================================
// Render ตารางรายชื่อนิสิต
// ==========================================
function renderStudentTable(students, total, page, totalPages) {
  const tbody = document.getElementById('students-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const colCount = currentTab === 'dropped' ? 7 : 6;
  const emptyText = currentTab === 'dropped' ? 'ไม่พบนิสิตที่ดรอป'
    : currentTab === 'not_interning' ? 'ไม่มีนิสิตที่ตั้งสถานะยังไม่ไปฝึกงาน' : 'ไม่พบข้อมูลนิสิต';

  if (students.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${colCount}" class="text-center py-8 text-gray-400">${emptyText}</td></tr>`;
    renderPagination(1, 1, 0);
    return;
  }

  students.forEach((s) => {
    const isChecked = selectedStudentIds.has(s.id);
    const tr = document.createElement('tr');

    if (currentTab === 'dropped') {
      const dropDateFormatted = s.droppedAt
        ? new Date(s.droppedAt).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
        : '-';

      tr.innerHTML = `
        <td>
          <div style="display:flex; align-items:center; gap:6px;">
            <span>${s.studentCode}</span>
            <span class="inline-block px-1.5 py-0.2 text-[10.5px] font-semibold rounded bg-indigo-50 text-indigo-700 border border-indigo-200" title="รอบฝึกงาน: ${s.semester === 'SUMMER' ? 'Summer' : 'เทอม ' + (s.semester || '2')}">${(s.studentCode ? s.studentCode.substring(0, 2) : '67') + '/' + (s.semester || '2')}</span>
          </div>
        </td>
        <td>${s.nameTh}${programPathTagHtml(s.programPath)}</td>
        <td><span class="text-xs font-medium text-slate-700" title="${fullMajorName(s.major)}">${formatMajorName(s.major)}</span></td>
        <td>${s.advisorName || '<span class="text-gray-400">-</span>'}</td>
        <td>
          <span class="inline-block px-2.5 py-0.5 text-xs font-semibold rounded-full bg-red-100 text-red-700">
            ${s.dropReason || 'ดรอปจากระบบ'}
          </span>
        </td>
        <td class="text-gray-500 text-xs">${dropDateFormatted}</td>
        <td class="text-center">
          <div style="display: flex; align-items: center; gap: 8px; justify-content: center;">
            ${window.IctStudentOverview ? window.IctStudentOverview.buttonHtml(s.id, s.nameTh) : ''}
            <button class="btn-detail-dots" title="ดูรายละเอียด" onclick="window.location.href='/admin-student-detail?id=${s.id}'" style="background:none;border:none;cursor:pointer;padding:4px;">
              <span class="material-icons text-gray-500 hover:text-blue-600" style="font-size:18px;">more_vert</span>
            </button>
            <input type="checkbox" class="student-checkbox" data-id="${s.id}" ${isChecked ? 'checked' : ''} style="width:16px;height:16px;cursor:pointer;" />
          </div>
        </td>
      `;
    } else {
      // นิสิตสหกิจ: คอลัมน์สถานะแสดงขั้นของสหกิจแทนขั้นฝึกงาน (ยกเว้นตอนกรองจากกราฟ ที่ต้องเห็นสถานะของหมวดนั้น)
      const isDefaultStatusView = !s.activeStatus || s.activeStatus === s.overallStatus;
      const coopBadge = s.coopProgress && isDefaultStatusView ? s.coopProgress : null;
      // ขั้นเอกสารหลัง Checklist (ฝึกงาน + สหกิจ) แสดงแทนสถานะเดิม — ยกเว้นตอนกรองจากกราฟ / dropdown สถานะ
      const statusFilterActive = Boolean((document.getElementById('status-filter') as HTMLInputElement | null)?.value);
      const stageBadge = s.dispatchStage && isDefaultStatusView && !statusFilterActive ? s.dispatchStage : null;
      let displayStatus = coopBadge ? coopBadge.label : (s.activeStatus || s.overallStatus);
      let statusColor = coopBadge ? '' : getStatusBadgeColor(s.statusCategory, displayStatus);
      let statusStyle = coopBadge ? (COOP_TONE_STYLE[coopBadge.tone] || '') : '';
      if (stageBadge) {
        displayStatus = dispatchStageText(stageBadge);
        statusColor = '';
        statusStyle = DISPATCH_STAGE_STYLE[stageBadge.key] || '';
      }
      // ยังไม่ไปฝึกงานรอบนี้ (BR-58): แสดงแทนสถานะอื่นทั้งหมด และแสดงเหตุผลใต้ป้าย
      if (s.notInterning) {
        displayStatus = 'ยังไม่ไปฝึกงาน';
        statusColor = '';
        statusStyle = NOT_INTERNING_BADGE_STYLE;
      }

      // สร้างป้ายเตือนเฉพาะจุด (Alert / Context tag) เมื่อมีประเด็นเรื่องชั่วโมงหรือเมื่อใช้ฟิลเตอร์ (ตอบโจทย์ข้อ 1, 2 และ 3)
      const alertTags = stageBadge ? dispatchPendingTagsHtml(s) : [];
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
        alertTags.push(statusTagHtml('amber', 'schedule', `ขาด ${softText} ชม.`));
      } else if (currentSkillFilter === 'lack_hard' && hardLack) {
        alertTags.push(statusTagHtml('amber', 'schedule', `ขาด ${hardText} ชม.`));
      } else if (currentSkillFilter === 'lack_both' && (softLack || hardLack)) {
        alertTags.push(statusTagHtml('amber', 'schedule', `ขาด ${softText} · ${hardText} ชม.`));
      } else if (!s.isTrainingComplete && (s.statusCategory === 'placement_approved' || s.statusCategory === 'ready' || s.hasChecklistApproved || s.hasCv)) {
        // ประเด็นข้อ 3: ขั้นตอนอื่นผ่านแล้วแต่ชั่วโมงอบรมตกเกณฑ์ / ขาด
        if (softLack && hardLack) {
          alertTags.push(statusTagHtml('rose', 'error_outline', `ตกเกณฑ์อบรม · ${softText} · ${hardText} ชม.`, `ชั่วโมงอบรมยังไม่ถึงเกณฑ์ทั้ง Soft และ Hard Skill`));
        } else if (softLack) {
          alertTags.push(statusTagHtml('amber', 'schedule', `ขาด ${softText} ชม.`, 'ชั่วโมงอบรม Soft Skill (รวมของคณะ) ยังไม่ครบ'));
        } else if (hardLack) {
          alertTags.push(statusTagHtml('amber', 'schedule', `ขาด ${hardText} ชม.`, 'ชั่วโมงอบรม Hard Skill ยังไม่ครบ'));
        }
      }

      tr.innerHTML = `
        <td>
          <div style="display:flex; align-items:center; gap:6px;">
            <span>${s.studentCode}</span>
            ${s.roundInfo && s.roundInfo.currentRound >= 2 ? `
              <span class="inline-flex items-center px-1.5 py-0.5 text-[10px] font-bold rounded bg-purple-100 text-purple-800 border border-purple-200" title="รอบที่ 2 (${s.roundInfo.currentTerm || ''})">
                รอบ 2
              </span>
            ` : ''}
          </div>
        </td>
        <td>${s.nameTh}${programPathTagHtml(s.programPath)}${up23TagHtml(s.curriculum)}${classPhaseTagsHtml(s)}${s.profileEditUnlocked ? `
          <div><span class="inline-flex items-center gap-1 px-1.5 py-0.5 mt-0.5 text-[10.5px] font-bold rounded bg-violet-50 text-violet-700 border border-violet-200" title="นิสิตแก้ ชื่อ-สกุล / GPAX ได้ 1 ครั้ง (ล็อกกลับเมื่อบันทึก)">✏️ เปิดแก้ข้อมูลอยู่ (ครั้งที่ ${(s.profileEditCount || 0) + 1})</span></div>` : ''}</td>
        <td><span class="text-xs font-medium text-slate-700" title="${fullMajorName(s.major)}">${formatMajorName(s.major)}</span></td>
        <td>${s.advisorName || '<span class="text-gray-400">-</span>'}</td>
        <td>
          <div class="flex flex-col items-start gap-1 py-0.5">
            <span class="st-badge ${statusColor}" style="${statusStyle}">${stageBadge?.key === 'dispatched' ? '<span class="material-icons" aria-hidden="true">check_circle</span>' : ''}${displayStatus}</span>
            ${s.notInterning ? notInterningReasonTagHtml(s.notInterningReason) : compactAlertTagsHtml(alertTags)}
          </div>
        </td>
        <td class="text-center">
          <div style="display: flex; align-items: center; gap: 8px; justify-content: center;">
            ${window.IctStudentOverview ? window.IctStudentOverview.buttonHtml(s.id, s.nameTh) : ''}
            <button class="btn-detail-dots" title="ดูรายละเอียด" onclick="window.location.href='/admin-student-detail?id=${s.id}'" style="background:none;border:none;cursor:pointer;padding:4px;">
              <span class="material-icons text-gray-500 hover:text-blue-600" style="font-size:18px;">more_vert</span>
            </button>
            <input type="checkbox" class="student-checkbox" data-id="${s.id}" ${isChecked ? 'checked' : ''} style="width:16px;height:16px;cursor:pointer;" />
          </div>
        </td>
      `;
    }
    tbody.appendChild(tr);
  });

  // Checkbox events
  tbody.querySelectorAll('.student-checkbox').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const id = parseInt(e.target.dataset.id);
      if (e.target.checked) {
        selectedStudentIds.add(id);
      } else {
        selectedStudentIds.delete(id);
      }
      updateSelectAllCheckbox();
    });
  });

  const selectAllCheckbox = document.getElementById('select-all-students');
  if (selectAllCheckbox) {
    selectAllCheckbox.addEventListener('change', (e) => {
      tbody.querySelectorAll('.student-checkbox').forEach(cb => {
        cb.checked = e.target.checked;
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

  // Pagination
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

function getStatusBadgeColor(category, displayStatus) {
  if (displayStatus === 'อัปโหลดแล้ว รอคอมเมนต์' || displayStatus === 'รอผล' || displayStatus === 'ชม.ครบ ยังไม่ตรวจ' || displayStatus === 'รออนุมัติที่ฝึกงาน') {
    return 'bg-yellow-100 text-yellow-700';
  }
  if (displayStatus === 'ไม่ผ่าน CV' || displayStatus === 'ไม่อนุมัติที่ฝึกงาน' || displayStatus === 'ตรวจแล้ว ยังไม่ผ่าน' || displayStatus === 'ชั่วโมงยังไม่ครบ' || displayStatus === 'ยังไม่อัปโหลด CV' || displayStatus === 'ชั่วโมงอบรมไม่ผ่าน') {
    return 'bg-red-100 text-red-600';
  }
  if (displayStatus === 'อาจารย์คอมเมนต์แล้ว' || displayStatus === 'อนุมัติที่ฝึกงานแล้ว' || displayStatus === 'ผ่านการตรวจชม.ครบ' || displayStatus === 'มี CV แล้ว' || displayStatus === 'สัมภาษณ์ผ่านแล้ว' || displayStatus === 'มี CV + ชม.ครบ') {
    return 'bg-green-100 text-green-700';
  }
  const colors = {
    placement_approved: 'bg-green-100 text-green-700',
    placement_rejected: 'bg-red-100 text-red-600',
    placement_pending: 'bg-yellow-100 text-yellow-700',
    interview_passed: 'bg-green-100 text-green-700',
    ready: 'bg-green-100 text-green-700',
    cv_uploaded: 'bg-blue-100 text-blue-700', // มี CV แล้ว (อาจารย์คอมเมนต์อย่างเดียว ไม่อนุมัติ)
    training_complete: 'bg-green-100 text-green-700',
    training_rejected: 'bg-red-100 text-red-600',
    training_incomplete: 'bg-yellow-100 text-yellow-700',
    none: 'bg-red-100 text-red-600',
  };
  return colors[category] || 'bg-gray-100 text-gray-600';
}

function renderPagination(page, totalPages, total) {
  const paginationEl = document.getElementById('pagination-controls');
  const infoEl = document.getElementById('pagination-info');
  if (!paginationEl) return;

  const start = total > 0 ? (page - 1) * pageLimit + 1 : 0;
  const end = Math.min(page * pageLimit, total);
  if (infoEl) infoEl.textContent = `แสดง ${start}-${end} จาก ${total} รายการ`;

  paginationEl.innerHTML = totalPages > 1 ? `
    <button type="button" data-page-direction="previous" ${page <= 1 ? 'disabled' : ''}
      style="border:1px solid #CBD5E1; border-radius:6px; background:#FFFFFF; color:#334155; padding:5px 10px; cursor:${page <= 1 ? 'not-allowed' : 'pointer'}; opacity:${page <= 1 ? '.5' : '1'};">ก่อนหน้า</button>
    <button type="button" data-page-direction="next" ${page >= totalPages ? 'disabled' : ''}
      style="border:1px solid #CBD5E1; border-radius:6px; background:#FFFFFF; color:#334155; padding:5px 10px; cursor:${page >= totalPages ? 'not-allowed' : 'pointer'}; opacity:${page >= totalPages ? '.5' : '1'};">ถัดไป</button>
  ` : '';
  paginationEl.querySelectorAll<HTMLButtonElement>('[data-page-direction]').forEach(button => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      currentPage += button.dataset.pageDirection === 'next' ? 1 : -1;
      loadStudents();
    });
  });
}

// ==========================================
// ตารางอาจารย์ที่ปรึกษา (จัดกลุ่มแยกตามสาขาวิชา + รองรับ Filter)
// ==========================================
function getDepartmentGroupTitle(department?: string | null): string {
  if (!department || department === '-' || department === 'OTHER') {
    return 'สาขาวิชาอื่นๆ / ยังไม่ระบุสาขา';
  }
  const found = findIctMajor(department);
  if (found) return found.fullName;
  const formatted = formatMajorName(department);
  if (formatted === '-') return 'สาขาวิชาอื่นๆ / ยังไม่ระบุสาขา';
  if (formatted.startsWith('สาขา')) return formatted;
  return `สาขาวิชา${formatted}`;
}

function renderAdvisorTable(advisors) {
  const tbody = document.getElementById('advisor-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (!advisors || advisors.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-center py-6 text-gray-400 font-medium">ไม่พบข้อมูลอาจารย์ที่ปรึกษาตามเงื่อนไขที่เลือก</td></tr>';
    return;
  }

  // 1. Group advisors by department
  const groups: Record<string, any[]> = {};
  advisors.forEach((a) => {
    const title = getDepartmentGroupTitle(a.department);
    if (!groups[title]) {
      groups[title] = [];
    }
    groups[title].push(a);
  });

  const MAJOR_ORDER = getIctMajors().map(m => m.keywords[0]);

  const sortedGroups = Object.keys(groups).sort((a, b) => {
    const idxA = MAJOR_ORDER.findIndex((m) => a.includes(m));
    const idxB = MAJOR_ORDER.findIndex((m) => b.includes(m));
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b, 'th');
  });

  sortedGroups.forEach((deptTitle) => {
    const deptAdvisors = groups[deptTitle];
    // Sort advisors alphabetically
    deptAdvisors.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'th'));

    const totalAdvisedInDept = deptAdvisors.reduce((sum, a) => sum + (Number(a.totalAdvised) || 0), 0);
    const totalPendingInDept = deptAdvisors.reduce((sum, a) => sum + (Number(a.checklistNotReviewed) || 0), 0);

    // Group Header Row (คลิกเพื่อย่อ/ขยายพร้อมลูกศร)
    const headerTr = document.createElement('tr');
    headerTr.className = 'advisor-dept-header-row';
    headerTr.style.cursor = 'pointer';
    headerTr.title = 'คลิกเพื่อย่อ/ขยายรายชื่ออาจารย์ในสาขานี้';
    headerTr.innerHTML = `
      <td colspan="4" style="background: #F1F5F9; border-top: 2px solid #E2E8F0; border-bottom: 1px solid #CBD5E1; padding: 9px 14px; user-select: none;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
          <div style="display: flex; align-items: center; gap: 7px; font-weight: 700; color: #1E3A8A; font-size: 13.5px;">
            <span class="material-icons dept-arrow" style="font-size: 20px; color: #2563EB; transition: transform 0.2s ease; display: inline-flex; align-items: center; justify-content: center;">keyboard_arrow_down</span>
            <span class="material-icons" style="font-size: 18px; color: #3B82F6;">school</span>
            <span>${deptTitle}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 6px; font-size: 11.5px;">
            <span style="background: #FFFFFF; color: #334155; padding: 2px 8px; border-radius: 9999px; font-weight: 600; border: 1px solid #CBD5E1;">
              อาจารย์ ${deptAdvisors.length} ท่าน
            </span>
            <span style="background: #EFF6FF; color: #1D4ED8; padding: 2px 8px; border-radius: 9999px; font-weight: 600; border: 1px solid #BFDBFE;">
              นิสิตในสังกัด ${totalAdvisedInDept} คน
            </span>
            ${
              totalPendingInDept > 0
                ? `<span style="background: #FEF2F2; color: #DC2626; padding: 2px 8px; border-radius: 9999px; font-weight: 600; border: 1px solid #FECACA;">
                    รอตรวจ ${totalPendingInDept} รายการ
                  </span>`
                : ''
            }
          </div>
        </div>
      </td>
    `;
    tbody.appendChild(headerTr);

    // Hover effect on header row
    headerTr.addEventListener('mouseenter', () => {
      const td = headerTr.querySelector('td');
      if (td) td.style.background = '#E2E8F0';
    });
    headerTr.addEventListener('mouseleave', () => {
      const td = headerTr.querySelector('td');
      if (td) td.style.background = '#F1F5F9';
    });

    const advisorRows: HTMLTableRowElement[] = [];
    let isExpanded = true;

    headerTr.addEventListener('click', () => {
      isExpanded = !isExpanded;
      const arrow = headerTr.querySelector('.dept-arrow') as HTMLElement | null;
      if (arrow) {
        arrow.style.transform = isExpanded ? 'rotate(0deg)' : 'rotate(-90deg)';
      }
      advisorRows.forEach((row) => {
        row.style.display = isExpanded ? '' : 'none';
      });
    });

    // Advisor Rows in this department
    deptAdvisors.forEach((a) => {
      const notCheckedColor =
        a.checklistNotReviewed > 5
          ? 'bg-red-100 text-red-600'
          : a.checklistNotReviewed > 0
          ? 'bg-amber-100 text-amber-700'
          : 'bg-green-100 text-green-700';

      const tr = document.createElement('tr');
      tr.style.transition = 'background-color 0.15s ease';
      tr.innerHTML = `
        <td style="padding-left: 22px;">
          <div style="display: flex; align-items: center; gap: 7px;">
            <span class="material-icons" style="font-size: 16px; color: #94A3B8;">person_outline</span>
            <span style="font-weight: 500; color: #1E293B; font-size: 13px;">${a.name}</span>
          </div>
        </td>
        <td style="font-weight: 600; color: #334155; font-size: 13px;">${a.totalAdvised}</td>
        <td style="color: #059669; font-weight: 600; font-size: 13px;">${a.checklistReviewed}</td>
        <td>
          <span class="inline-block px-2.5 py-0.5 text-xs font-semibold rounded-full ${notCheckedColor}">
            ${a.checklistNotReviewed}
          </span>
        </td>
      `;
      tbody.appendChild(tr);
      advisorRows.push(tr);
    });
  });
}

// ==========================================
// เปิด/ปิดให้นิสิตแก้ข้อมูลส่วนตัว (ชื่อ-สกุล / GPAX) — นิสิตบันทึกยืนยัน 1 ครั้งแล้วล็อกกลับอัตโนมัติ
// เลือกแต่คนที่เปิดอยู่แล้วทั้งหมด → ถามว่าจะล็อกกลับไหม / มีคนที่ยังล็อก → ถามว่าจะเปิดให้แก้ไหม
// ==========================================
window.toggleProfileEditUnlock = async function() {
  if (selectedStudentIds.size === 0) {
    alert('กรุณาเลือก checkbox นิสิตอย่างน้อย 1 คน');
    return;
  }
  const ids = Array.from(selectedStudentIds);
  const selected = allStudents.filter((s: any) => selectedStudentIds.has(s.id));
  const allUnlocked = selected.length === ids.length && selected.every((s: any) => s.profileEditUnlocked);
  const unlock = !allUnlocked;
  // เคยแก้ข้อมูลที่ล็อกมาแล้ว (SCRUM-166) — เตือนก่อนเปิดให้แก้อีก
  const editedBefore = unlock ? selected.filter((s: any) => (s.profileEditCount || 0) > 0) : [];
  const editedNote = editedBefore.length
    ? `\n\n⚠️ เคยแก้แล้ว:\n${editedBefore.slice(0, 10).map((s: any) => `• ${s.nameTh} — ${s.profileEditCount} ครั้ง${s.profileEditLastAt ? ` (ล่าสุด ${new Date(s.profileEditLastAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })})` : ''}`).join('\n')}${editedBefore.length > 10 ? `\n… และอีก ${editedBefore.length - 10} คน` : ''}`
    : '';
  const question = unlock
    ? `เปิดให้นิสิต ${ids.length} คนแก้ไข "ชื่อ-สกุล (ไทย/อังกฤษ)" และ "GPAX" ได้ 1 ครั้ง?\n\nเมื่อนิสิตกดบันทึกยืนยันแล้ว ระบบจะล็อกกลับอัตโนมัติ จนกว่าจะเปิดให้อีกครั้ง`
    : `นิสิต ${ids.length} คนที่เลือกเปิดแก้ไขอยู่แล้ว ต้องการล็อกกลับ (ยกเลิกสิทธิ์แก้ไข) ใช่ไหม?`;
  if (!confirm(question + editedNote)) return;
  try {
    const res = await fetch('/api/admin/students/profile-edit-unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentIds: ids, unlock }),
    });
    const data = await res.json();
    if (!data.success) {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'บันทึกไม่สำเร็จ'));
      return;
    }
    alert('✅ ' + data.message);
    selectedStudentIds.clear();
    loadStudents();
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// ==========================================
// Modal: ตั้งสถานะนิสิต
// ==========================================
window.openSetStatusModal = function() {
  if (selectedStudentIds.size === 0) {
    alert('กรุณาเลือก checkbox นิสิตอย่างน้อย 1 คน');
    return;
  }
  // ล้างช่องของประเภท "การออกฝึกรอบนี้" ทุกครั้งที่เปิด
  const niReason = document.getElementById('batch-ni-reason') as HTMLSelectElement | null;
  const niDetail = document.getElementById('batch-ni-detail') as HTMLInputElement | null;
  const niAction = document.getElementById('batch-ni-action') as HTMLSelectElement | null;
  if (niReason) niReason.value = '';
  if (niDetail) niDetail.value = '';
  if (niAction) niAction.value = 'set';
  window.updateBatchNiFields();
  const modal = document.getElementById('status-modal');
  if (modal) modal.style.display = 'flex';
};

window.closeSetStatusModal = function() {
  const modal = document.getElementById('status-modal');
  if (modal) modal.style.display = 'none';
};

// ประเภท "การออกฝึกรอบนี้" (BR-58): ซ่อนช่องค่าสถานะ/หมายเหตุเดิม แล้วแสดงช่องเหตุผลแทน
window.updateBatchNiFields = function() {
  const isNi = (document.getElementById('batch-status-type') as HTMLSelectElement | null)?.value === 'not_interning';
  const isSet = (document.getElementById('batch-ni-action') as HTMLSelectElement | null)?.value !== 'clear';
  const show = (id, on) => {
    const el = document.getElementById(id);
    if (el) el.style.display = on ? '' : 'none';
  };
  show('batch-status-value-wrap', !isNi);
  show('batch-status-note-wrap', !isNi);
  show('batch-ni-fields', isNi);
  show('batch-ni-reason-wrap', isNi && isSet);
};

// ตั้ง / ยกเลิก "ยังไม่ไปฝึกงาน" ให้นิสิตที่เลือกทั้งหมด — server ข้ามคนที่ตั้งไม่ได้แล้วสรุปจำนวนกลับมา
async function submitBatchNotInterning() {
  const enable = (document.getElementById('batch-ni-action') as HTMLSelectElement | null)?.value !== 'clear';
  const reasonCode = (document.getElementById('batch-ni-reason') as HTMLSelectElement | null)?.value || '';
  const reasonDetail = ((document.getElementById('batch-ni-detail') as HTMLInputElement | null)?.value || '').trim();
  if (enable && !reasonCode) {
    alert('กรุณาเลือกเหตุผลที่ยังไม่ไปฝึกงาน');
    return;
  }
  if (enable && !reasonDetail) {
    alert('กรุณาระบุรายละเอียดเหตุผล');
    return;
  }
  const count = selectedStudentIds.size;
  const question = enable
    ? `ยืนยันตั้งนิสิต ${count} คน เป็น "ยังไม่ไปฝึกงาน" หรือไม่?\n\n* ระหว่างนี้นิสิตยื่น Checklist / สมัครสหกิจไม่ได้`
    : `ยืนยันยกเลิกสถานะ "ยังไม่ไปฝึกงาน" ของนิสิต ${count} คน หรือไม่?`;
  if (!confirm(question)) return;
  try {
    const res = await fetch('/api/admin/students/batch-not-interning', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentIds: Array.from(selectedStudentIds),
        notInterning: enable,
        reasonCode,
        reasonDetail,
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert(`✅ ${data.message}`);
      selectedStudentIds.clear();
      closeSetStatusModal();
      loadDashboardSummary();
      loadStudents();
    } else {
      alert('เกิดข้อผิดพลาด: ' + data.message);
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
}

window.submitBatchStatus = async function() {
  if ((document.getElementById('batch-status-type') as HTMLSelectElement | null)?.value === 'not_interning') {
    await submitBatchNotInterning();
    return;
  }
  const statusType = document.getElementById('batch-status-type').value;
  const statusValue = document.getElementById('batch-status-value').value;
  const note = document.getElementById('batch-status-note').value;

  if (!statusType || !statusValue) {
    alert('กรุณาเลือกประเภทสถานะและค่าสถานะ');
    return;
  }

  try {
    const res = await fetch('/api/admin/students/batch-status', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentIds: Array.from(selectedStudentIds),
        statusType,
        statusValue,
        note,
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert(`✅ ตั้งสถานะสำเร็จ (${data.updatedCount} รายการ)`);
      selectedStudentIds.clear();
      closeSetStatusModal();
      loadDashboardSummary();
      loadStudents();
    } else {
      alert('เกิดข้อผิดพลาด: ' + data.message);
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// ==========================================
// Modal: ตั้งอาจารย์ที่ปรึกษา
// ==========================================
window.openSetAdvisorModal = async function() {
  if (selectedStudentIds.size === 0) {
    alert('กรุณาเลือก checkbox นิสิตอย่างน้อย 1 คน');
    return;
  }

  // โหลดรายชื่ออาจารย์ (สัมพันธ์กับสาขาที่เลือก)
  try {
    const majorFilter = document.getElementById('major-filter') as HTMLSelectElement | null;
    const selectedMajor = majorFilter ? majorFilter.value : 'ALL';
    const advisorUrl = selectedMajor && selectedMajor !== 'ALL'
      ? `/api/admin/advisors?major=${encodeURIComponent(selectedMajor)}`
      : '/api/admin/advisors';
    const res = await fetch(advisorUrl);
    const data = await res.json();
    const select = document.getElementById('advisor-select') as HTMLSelectElement | null;
    if (select && data.success && Array.isArray(data.advisors)) {
      select.innerHTML = '<option value="">-- เลือกอาจารย์ที่ปรึกษา --</option>';
      data.advisors.forEach(a => {
        select.innerHTML += `<option value="${a.id}">${a.name} (ดูแล ${a.studentCount} คน)</option>`;
      });
    }
  } catch (err) {
    console.error(err);
  }

  const modal = document.getElementById('advisor-modal');
  if (modal) modal.style.display = 'flex';
};

window.closeSetAdvisorModal = function() {
  const modal = document.getElementById('advisor-modal');
  if (modal) modal.style.display = 'none';
};

window.submitBatchAdvisor = async function() {
  const advisorId = document.getElementById('advisor-select').value;
  if (!advisorId) {
    alert('กรุณาเลือกอาจารย์ที่ปรึกษา');
    return;
  }

  try {
    const res = await fetch('/api/admin/students/batch-advisor', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentIds: Array.from(selectedStudentIds),
        advisorId: parseInt(advisorId),
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert(`✅ ตั้งอาจารย์ที่ปรึกษาสำเร็จ (${data.updatedCount} คน)`);
      selectedStudentIds.clear();
      closeSetAdvisorModal();
      loadDashboardSummary();
      loadStudents();
    } else {
      alert('เกิดข้อผิดพลาด: ' + data.message);
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// สลับการเปิด/ปิดช่องกรอกหมายเหตุตามเหตุผลที่เลือก
window.toggleDropReasonNote = function() {
  const presetEl = document.getElementById('drop-reason-preset');
  const noteEl = document.getElementById('drop-reason-note');
  if (!presetEl || !noteEl) return;

  const isCustom = presetEl.value === 'custom';
  noteEl.disabled = !isCustom;
  if (isCustom) {
    noteEl.style.backgroundColor = '#ffffff';
    noteEl.style.cursor = 'text';
    noteEl.placeholder = 'ระบุเหตุผลการดรอป...';
    noteEl.focus();
  } else {
    noteEl.value = '';
    noteEl.style.backgroundColor = '#f1f5f9';
    noteEl.style.cursor = 'not-allowed';
    noteEl.placeholder = "เปิดให้กรอกเมื่อเลือก 'อื่นๆ (ระบุในหมายเหตุ)'";
  }
};

// ==========================================
// Modal: ดรอปนิสิต (Drop Student)
// ==========================================
window.openDropStudentModal = function() {
  if (selectedStudentIds.size === 0) {
    alert('กรุณาเลือก checkbox นิสิตอย่างน้อย 1 คน');
    return;
  }
  const countEl = document.getElementById('drop-selected-count');
  if (countEl) countEl.textContent = selectedStudentIds.size;
  const presetEl = document.getElementById('drop-reason-preset');
  if (presetEl) presetEl.selectedIndex = 0;
  const noteEl = document.getElementById('drop-reason-note');
  if (noteEl) noteEl.value = '';
  toggleDropReasonNote();

  const modal = document.getElementById('drop-modal');
  if (modal) modal.style.display = 'flex';
};

window.closeDropStudentModal = function() {
  const modal = document.getElementById('drop-modal');
  if (modal) modal.style.display = 'none';
};

window.submitDropStudents = async function() {
  if (selectedStudentIds.size === 0) return;
  const preset = document.getElementById('drop-reason-preset')?.value || '';
  const note = document.getElementById('drop-reason-note')?.value.trim() || '';
  let reason = preset;
  if (preset === 'custom') {
    if (!note) {
      alert('กรุณาระบุเหตุผลการดรอปในช่องหมายเหตุ');
      document.getElementById('drop-reason-note')?.focus();
      return;
    }
    reason = note;
  }

  try {
    const res = await fetch('/api/admin/students/drop', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentIds: Array.from(selectedStudentIds),
        reason,
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert(`✅ ${data.message}`);
      selectedStudentIds.clear();
      closeDropStudentModal();
      await loadDashboardSummary();
      await loadStudents();
    } else {
      alert('เกิดข้อผิดพลาด: ' + data.message);
    }
  } catch (err) {
    console.error('Drop students error:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// ==========================================
// Modal: กู้คืนสถานะนิสิต (Restore Student)
// ==========================================
window.openRestoreStudentModal = function() {
  if (selectedStudentIds.size === 0) {
    alert('กรุณาเลือก checkbox นิสิตที่ต้องการกู้คืนอย่างน้อย 1 คน');
    return;
  }
  const countEl = document.getElementById('restore-selected-count');
  if (countEl) countEl.textContent = selectedStudentIds.size;

  const modal = document.getElementById('restore-modal');
  if (modal) modal.style.display = 'flex';
};

window.closeRestoreStudentModal = function() {
  const modal = document.getElementById('restore-modal');
  if (modal) modal.style.display = 'none';
};

window.submitRestoreStudents = async function() {
  if (selectedStudentIds.size === 0) return;
  try {
    const res = await fetch('/api/admin/students/restore', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentIds: Array.from(selectedStudentIds),
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert(`✅ ${data.message}`);
      selectedStudentIds.clear();
      closeRestoreStudentModal();
      await loadDashboardSummary();
      await loadStudents();
    } else {
      alert('เกิดข้อผิดพลาด: ' + data.message);
    }
  } catch (err) {
    console.error('Restore students error:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// ==========================================
// Export Excel / CSV ด้วย Export Modal Dialog
// ==========================================
function tabTotalStudents() {
  if (currentTab === 'dropped') return totalDroppedStudents;
  if (currentTab === 'not_interning') return totalNotInterningStudents;
  return totalActiveStudents;
}

window.openExportModal = function() {
  const modal = document.getElementById('export-modal');
  if (!modal) return;

  const totalSelected = selectedStudentIds.size;
  const totalFiltered = currentFilteredCount;
  const totalAll = tabTotalStudents() || totalFiltered;

  // ตั้งค่าตัวเลขจำนวน
  const countFilteredEl = document.getElementById('export-count-filtered');
  const countSelectedEl = document.getElementById('export-count-selected');
  const countAllEl = document.getElementById('export-count-all');
  if (countFilteredEl) countFilteredEl.textContent = `${totalFiltered} รายการ`;
  if (countSelectedEl) countSelectedEl.textContent = `${totalSelected} รายการ`;
  if (countAllEl) countAllEl.textContent = `${totalAll} รายการ`;

  const allTitleEl = document.getElementById('export-all-title');
  if (allTitleEl) {
    allTitleEl.textContent = currentTab === 'dropped' ? 'นิสิตที่ดรอปทั้งหมดในระบบ'
      : currentTab === 'not_interning' ? 'นิสิตยังไม่ไปฝึกงานทั้งหมดในระบบ' : 'นิสิตปกติทั้งหมดในระบบ';
  }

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
  const totalAll = tabTotalStudents() || totalFiltered;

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
    summaryText.textContent = `เตรียมส่งออกข้อมูลนิสิต ${totalAll} รายการ (ทั้งหมดในระบบ)`;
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

    let url = '/api/admin/export?';
    if (scope === 'selected') {
      if (selectedStudentIds.size === 0) {
        alert('กรุณาเลือกนิสิตในตารางก่อนทำการส่งออก');
        return;
      }
      url += `ids=${Array.from(selectedStudentIds).join(',')}`;
    } else if (scope === 'filtered') {
      const searchInput = document.getElementById('student-search');
      const searchVal = searchInput ? searchInput.value.trim() : '';
      const statusFilter = document.getElementById('status-filter');
      const advisorFilter = document.getElementById('advisor-filter');
      const skillFilter = document.getElementById('skill-filter');
      const majorFilter = document.getElementById('major-filter') as HTMLSelectElement | null;

      const params = new URLSearchParams();
      params.set('viewDropped', String(currentTab === 'dropped'));
      params.set('viewNotInterning', String(currentTab === 'not_interning'));
      if (searchVal) params.set('search', searchVal);
      Object.entries(yearFilterQueryParams()).forEach(([k, v]) => params.set(k, v));
      if (selectedSemester) params.set('semester', selectedSemester);
      const exportWindowTerm = (document.getElementById('window-term-filter') as HTMLSelectElement | null)?.value || '';
      if (exportWindowTerm) params.set('windowTerm', exportWindowTerm);
      if (statusFilter && (statusFilter as HTMLSelectElement).value) params.set('statusFilter', (statusFilter as HTMLSelectElement).value);
      if (advisorFilter && (advisorFilter as HTMLSelectElement).value) params.set('advisorFilter', (advisorFilter as HTMLSelectElement).value);
      if (skillFilter && (skillFilter as HTMLSelectElement).value) params.set('skillFilter', (skillFilter as HTMLSelectElement).value);
      const exportProgram = (document.getElementById('program-filter') as HTMLSelectElement | null)?.value || '';
      if (exportProgram) params.set('programPath', exportProgram);
      if (majorFilter && majorFilter.value && majorFilter.value !== 'ALL') params.set('major', majorFilter.value);
      url += params.toString();
    } else {
      url += `viewDropped=${currentTab === 'dropped'}&viewNotInterning=${currentTab === 'not_interning'}&all=true`;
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
    const tabSuffix = currentTab === 'dropped' ? '_dropped' : currentTab === 'not_interning' ? '_not_interning' : '';
    a.download = `รายชื่อและข้อมูลนิสิตฝึกงาน_${scope}${tabSuffix}_${dateStr}.csv`;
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

// Search event
const searchInput = document.getElementById('student-search');
if (searchInput) {
  let searchTimeout;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      currentPage = 1;
      loadStudents();
    }, 300);
  });
}

// Year filter event
// จำตัวกรองชั้นปีที่เลือกล่าสุดไว้ในเบราว์เซอร์ (อาจารย์ที่ดูรุ่นฝึกงานไม่ต้องเลือกใหม่ทุกครั้ง · ประชุม 15 ธ.ค. 2569)
const YEAR_FILTER_STORAGE_KEY = 'ict.yearFilter.admin';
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
  loadStudents();
};

const yearFilterEl = document.getElementById('year-filter');
if (yearFilterEl) {
  yearFilterEl.addEventListener('change', () => {
    (window as any).onYearFilterChange();
    loadDashboardSummary();
  });
}

// ตัวกรอง "รอบออกฝึก" ในหน้าภาพรวม: ตัวเลือกมาจากรอบออกฝึกของทุกรุ่น (ตาราง InternshipWindow)
const windowTermFilterEl = document.getElementById('window-term-filter') as HTMLSelectElement | null;
if (windowTermFilterEl) {
  fetch('/api/admin/super-admin/cohorts')
    .then(r => r.json())
    .then(data => {
      if (!data.success) return;
      const terms = new Set<string>();
      (data.cohorts || []).forEach(c => (c.majors || []).forEach(m => (m.windows || []).forEach(w => terms.add(w.term))));
      const sorted = Array.from(terms).sort((a, b) => windowTermKey(b) - windowTermKey(a));
      windowTermFilterEl.innerHTML = '<option value="">ทั้งหมด</option>' +
        sorted.map(t => `<option value="${t}">${windowTermLabel(t)}</option>`).join('') +
        '<option value="NONE">ยังไม่ผูกรอบ</option>';
    })
    .catch(err => console.error('load window terms error:', err));

  windowTermFilterEl.addEventListener('change', () => {
    clearSearchBox();
    currentPage = 1;
    updateFilterUI();
    loadStudents();
    loadDashboardSummary();
  });
}

// ตัวกรอง "ช่วงการฝึก" (SCRUM-169)
const phaseFilterEl = document.getElementById('phase-filter');
if (phaseFilterEl) {
  phaseFilterEl.addEventListener('change', () => {
    clearSearchBox();
    currentPage = 1;
    updateFilterUI();
    loadStudents();
  });
}

const semesterFilterEl = document.getElementById('semester-filter');
if (semesterFilterEl) {
  semesterFilterEl.addEventListener('change', () => {
    clearSearchBox();
    currentPage = 1;
    updateFilterUI();
    loadStudents();
    loadDashboardSummary();
  });
}

// Dropdown filter events (สถานะ, อาจารย์, Skill, ประเภท ฝึกงาน/สหกิจ)
['status-filter', 'advisor-filter', 'skill-filter', 'program-filter', 'sort-by'].forEach(id => {
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener('change', () => {
      clearSearchBox();
      currentPage = 1;
      updateFilterUI();
      loadStudents();
    });
  }
});

// Dropdown filter สาขาวิชา (สัมพันธ์กับตัวกรองอาจารย์ และ Dashboard Summary)
const majorFilterEl = document.getElementById('major-filter');
if (majorFilterEl) {
  majorFilterEl.addEventListener('change', async () => {
    clearSearchBox();
    currentPage = 1;
    await populateAdvisorFilter();
    updateFilterUI();
    loadStudents();
    loadDashboardSummary();
  });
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
const PHASE_TAG_STYLE = {
  PREP: 'background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE;',
  READY: 'background:#F5F3FF; color:#6D28D9; border:1px solid #DDD6FE;',
  INTERNING: 'background:#ECFDF5; color:#047857; border:1px solid #A7F3D0;',
  DONE: 'background:#F1F5F9; color:#475569; border:1px solid #CBD5E1;',
};
function classPhaseTagsHtml(s) {
  const pill = (style, text, title) => `<span title="${escapeHtmlText(title)}" style="display:inline-flex; align-items:center; margin:2px 4px 0 0; padding:1px 7px; border-radius:999px; font-size:10.5px; font-weight:700; white-space:nowrap; ${style}">${escapeHtmlText(text)}</span>`;
  const parts = [];
  if (s.classYearLabel) parts.push(pill('background:#F8FAFC; color:#334155; border:1px solid #E2E8F0;', s.classYearLabel, 'ชั้นปีปัจจุบัน (คำนวณจากรุ่นในรหัสนิสิต + ปีการศึกษาปัจจุบัน)'));
  if (s.phase && s.phase.text) parts.push(pill(PHASE_TAG_STYLE[s.phase.key] || PHASE_TAG_STYLE.PREP, s.phase.text, 'ช่วงการฝึก'));
  return parts.length ? `<div style="line-height:1.2;">${parts.join('')}</div>` : '';
}

function getDefaultYearPrefix(date = new Date()) {
  const beYear = date.getFullYear() + 543;
  const academicYear = date.getMonth() + 1 < 6 ? beYear - 1 : beYear;
  return String((academicYear - 2) % 100).padStart(2, '0');
}

let yearFilterInitialized = false;

// ตัวกรอง "ชั้นปี" มี 2 แบบ: "67" = รุ่น (yearPrefix) | "AY:2569" = ปีการศึกษาที่ปิดรุ่น (academicYear ใช้ออกรายงาน)
function yearFilterQueryParams(): Record<string, string> {
  const v = (document.getElementById('year-filter') as HTMLSelectElement | null)?.value || '';
  if (!v) return {};
  return v.startsWith('AY:') ? { academicYear: v.slice(3) } : { yearPrefix: v };
}

// ปีการศึกษาที่มีรุ่นปิดแล้ว เช่น [{ year: "2569", codes: ["67"] }] (ใหม่ไปเก่า)
async function loadClosedAcademicYears(): Promise<{ year: string; codes: string[] }[]> {
  try {
    const res = await fetch('/api/admin/super-admin/cohorts');
    const data = await res.json();
    if (!data.success) return [];
    const map = new Map<string, string[]>();
    (data.cohorts || []).forEach((c: any) => {
      if (c.status !== 'ARCHIVED' || !c.archivedAcademicYear) return;
      const key = String(c.archivedAcademicYear);
      map.set(key, [...(map.get(key) || []), String(c.code)]);
    });
    return Array.from(map.entries())
      .map(([year, codes]) => ({ year, codes: codes.sort((a, b) => Number(a) - Number(b)) }))
      .sort((a, b) => Number(b.year) - Number(a.year));
  } catch {
    return [];
  }
}

// ดึงรายปีจากรหัสนิสิตทั้งหมดมาใส่ Dropdown (+ ปีการศึกษาที่ปิดรุ่นแล้ว)
async function populateYearFilter(apiUrl) {
  try {
    const select = document.getElementById('year-filter');
    if (!select) return;
    let currentVal = select.value;
    const [res, closedYears] = await Promise.all([fetch(`${apiUrl}?page=1&limit=9999`), loadClosedAcademicYears()]);
    const data = await res.json();
    if (!data.success || !Array.isArray(data.students)) return;
    const years = [...new Set(
      data.students
        .filter(s => s.studentCode && s.studentCode.length >= 2)
        .map(s => s.studentCode.substring(0, 2))
    )].sort((a, b) => Number(b) - Number(a));
    // โหลดหน้าครั้งแรก: default เป็นนิสิตปี 3 ปัจจุบัน (ถ้ามีนิสิตรุ่นนั้นในระบบ ไม่งั้นแสดงทุกชั้นปี)
    // ครั้งถัดไป (เช่น realtime refresh) คงค่าที่ผู้ใช้เลือกไว้
    if (!yearFilterInitialized) {
      yearFilterInitialized = true;
      // ค่าที่เลือกล่าสุด (ยังมีในรายการ) > ปี 3 ปัจจุบัน
      const saved = savedYearFilter();
      const selectable = [...years, ...closedYears.map(g => `AY:${g.year}`)];
      const defaultPrefix = getDefaultYearPrefix();
      if (saved !== null && (saved === '' || selectable.includes(saved))) currentVal = saved;
      else if (years.includes(defaultPrefix)) currentVal = defaultPrefix;
    }
    const validValues = [...years, ...closedYears.map(g => `AY:${g.year}`)];
    select.innerHTML = '';
    const allYearsOption = document.createElement('option');
    allYearsOption.value = '';
    allYearsOption.textContent = 'ทั้งหมด';
    allYearsOption.selected = !validValues.includes(currentVal);
    select.appendChild(allYearsOption);
    // มีรุ่นที่ปิดแล้ว -> แยกเป็น 2 กลุ่มให้เห็นชัดว่าตัวเลือกไหนกรองตามรุ่น ตัวไหนกรองตามปีการศึกษา
    const cohortParent: HTMLElement = closedYears.length ? document.createElement('optgroup') : select;
    if (closedYears.length) {
      (cohortParent as HTMLOptGroupElement).label = 'ชั้นปี (รหัสนิสิต)';
      select.appendChild(cohortParent);
    }
    years.forEach(y => {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = cohortClassYearLabel(y);
      if (y === currentVal) opt.selected = true;
      cohortParent.appendChild(opt);
    });
    if (closedYears.length) {
      const group = document.createElement('optgroup');
      group.label = 'ปีการศึกษาที่จบกระบวนการ (ปิดรุ่นแล้ว)';
      closedYears.forEach(g => {
        const opt = document.createElement('option');
        opt.value = `AY:${g.year}`;
        opt.textContent = `ปีการศึกษา ${g.year} · รุ่น ${g.codes.join(', ')}`;
        if (opt.value === currentVal) opt.selected = true;
        group.appendChild(opt);
      });
      select.appendChild(group);
    }
    syncFilterChips();
  } catch (err) {
    console.error('Populate year filter error:', err);
  }
}

// เรียกหลังปิดรุ่น / เปิดรุ่นใหม่ / แก้ปีการศึกษา ให้ตัวเลือกในหน้าภาพรวมตรงกับข้อมูลล่าสุด
async function refreshYearFilterOptions() {
  const select = document.getElementById('year-filter') as HTMLSelectElement | null;
  if (!select) return;
  const before = select.value;
  await populateYearFilter('/api/admin/students');
  // ค่าที่เลือกไว้หายไป (เช่น เปิดรุ่นกลับมาใช้งาน) -> โหลดข้อมูลใหม่ตามค่า "ทั้งหมด"
  if (select.value !== before) {
    loadStudents();
    loadDashboardSummary();
  }
}

// ดึงรายชื่ออาจารย์มาใส่ Dropdown ฟิลเตอร์ (สัมพันธ์กับสาขาที่เลือก)
async function populateAdvisorFilter(targetMajor?: string) {
  try {
    const select = document.getElementById('advisor-filter') as HTMLSelectElement | null;
    if (!select) return;

    const majorSelect = document.getElementById('major-filter') as HTMLSelectElement | null;
    const major = targetMajor ?? (majorSelect ? majorSelect.value : 'ALL');

    const currentAdvisor = select.value;

    const url = major && major !== 'ALL'
      ? `/api/admin/advisors?major=${encodeURIComponent(major)}`
      : '/api/admin/advisors';

    const res = await fetch(url);
    const data = await res.json();
    if (!data.success || !Array.isArray(data.advisors)) return;

    select.innerHTML = '<option value="">ทั้งหมด</option>';
    let advisorFound = false;

    data.advisors.forEach((a: any) => {
      const opt = document.createElement('option');
      opt.value = a.name;
      opt.textContent = `${a.name} (${a.studentCount} คน)`;
      if (currentAdvisor && a.name === currentAdvisor) {
        opt.selected = true;
        advisorFound = true;
      }
      select.appendChild(opt);
    });

    // หากอาจารย์ที่เคยเลือกไว้ ไม่ได้อยู่ในสาขานี้แล้ว ให้รีเซ็ตค่าเป็นทุกอาจารย์
    if (currentAdvisor && !advisorFound) {
      select.value = '';
    }
  } catch (err) {
    console.error('Populate advisor filter error:', err);
  }
}

// ล้างช่องค้นหาทุกครั้งที่มีการใช้ filter อื่น (dropdown/กราฟ) เพื่อไม่ให้เงื่อนไขค้นหา+filter ขัดแย้งกัน
function clearSearchBox() {
  const searchEl = document.getElementById('student-search');
  if (searchEl) searchEl.value = '';
}

// Custom Dropdown: สถานะนิสิต
window.toggleStatusDropdown = function() {
  const menu = document.getElementById('status-dropdown-menu');
  const arrow = document.getElementById('status-arrow-icon');
  if (menu) {
    const isHidden = menu.style.display === 'none' || !menu.style.display;
    menu.style.display = isHidden ? 'block' : 'none';
    if (arrow) {
      arrow.textContent = isHidden ? 'keyboard_arrow_up' : 'keyboard_arrow_down';
    }
  }
};

window.selectStatusFilter = function(value: string, label: string) {
  const hiddenInput = document.getElementById('status-filter') as HTMLInputElement | null;
  const labelEl = document.getElementById('status-filter-label');
  const menu = document.getElementById('status-dropdown-menu');
  const arrow = document.getElementById('status-arrow-icon');

  if (hiddenInput) {
    hiddenInput.value = value;
    hiddenInput.dataset.label = label;
  }
  if (labelEl) {
    labelEl.textContent = label;
  }
  if (menu) {
    menu.style.display = 'none';
    const items = menu.querySelectorAll('.status-option');
    items.forEach(it => {
      if ((it.getAttribute('data-val') || '') === value) {
        it.classList.add('selected');
      } else {
        it.classList.remove('selected');
      }
    });
  }
  if (arrow) arrow.textContent = 'keyboard_arrow_down';

  clearSearchBox();
  currentPage = 1;
  updateFilterUI();
  loadStudents();
};

// สีป้ายสถานะสหกิจ (coopProgress.tone จาก server) — inline style เพราะ class Tailwind ที่ไม่เคยใช้จะไม่ถูก build
const COOP_TONE_STYLE = {
  wait: 'background:#FEF3C7; color:#92400E;',
  progress: 'background:#DBEAFE; color:#1E40AF;',
  done: 'background:#DCFCE7; color:#166534;',
};

// สีป้ายขั้นเอกสาร (dispatchStage.key จาก server: src/utils/dispatchStage.ts) — inline style เหตุผลเดียวกับ COOP_TONE_STYLE
const DISPATCH_STAGE_STYLE = {
  request_letter_issued: 'background:#E0F2FE; color:#075985;',
  acceptance_uploaded: 'background:#DBEAFE; color:#1E40AF;',
  dispatch_letter_issued: 'background:#ECFDF5; color:#047857;',
  dispatched: 'background:#DCFCE7; color:#14532D; box-shadow:inset 0 0 0 1px #86EFAC;',
};

// ป้าย "ยังไม่ไปฝึกงาน" (BR-58 · src/utils/notInterning.ts) — inline style เหตุผลเดียวกับ COOP_TONE_STYLE
const NOT_INTERNING_BADGE_STYLE = 'background:#FFEDD5; color:#9A3412;';

// เหตุผลที่ยังไม่ไปฝึกงาน (อาจารย์ประจำวิชาพิมพ์เอง → escape ก่อนใส่ HTML)
function notInterningReasonTagHtml(reason) {
  const text = String(reason || '-').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return `<span class="st-tag st-tag--orange" style="max-width:260px; white-space:normal;" title="เหตุผลที่ยังไม่ไปฝึกงาน"><span class="material-icons" aria-hidden="true">info</span><span>เหตุผล: ${text}</span></span>`;
}

// ป้ายเตือนเล็กใต้ป้ายสถานะ (CSS .st-tag ใน AdminDashboardPage.tsx)
// tone: rose = ตก/ไม่ผ่าน · amber = ขาด/รอ · indigo = ข้อมูล — คง class bg-rose-50 / bg-amber-50 ไว้ให้ compactAlertTagsHtml จัดลำดับความสำคัญ
function statusTagHtml(tone: 'rose' | 'amber' | 'indigo', icon: string, text: string, title = '') {
  const toneClass = tone === 'rose' ? 'bg-rose-50' : tone === 'amber' ? 'bg-amber-50' : 'bg-indigo-50';
  const titleAttr = title ? ` title="${title}"` : '';
  return `<span class="st-tag st-tag--${tone} ${toneClass}"${titleAttr}><span class="material-icons" aria-hidden="true">${icon}</span><span>${text}</span></span>`;
}

// ข้อความป้ายขั้นเอกสาร เช่น "ส่งตัวแล้ว (4/4)"
function dispatchStageText(stage) {
  return `${stage.label} (${stage.step}/${stage.total})`;
}

// ป้ายเตือนงานค้างใต้ป้ายขั้นเอกสาร (ป้ายขั้นเอกสารแสดงแทนสถานะเดิม จึงต้องบอกงานที่ยังรอคนทำ)
function dispatchPendingTagsHtml(s) {
  const tags = [];
  if (s.acceptanceStatus === 'WAITING_ADVISOR_APPROVAL') tags.push(statusTagHtml('indigo', 'description', 'แบบตอบรับรออาจารย์ที่ปรึกษาตรวจ'));
  else if (s.acceptanceStatus === 'ADVISOR_APPROVED') tags.push(statusTagHtml('indigo', 'description', 'แบบตอบรับรอเจ้าหน้าที่ยืนยัน'));
  if (s.placementStatus === 'PENDING') tags.push(statusTagHtml('amber', 'business', 'ที่ฝึกจริงรออนุมัติ'));
  else if (s.placementStatus === 'REJECTED') tags.push(statusTagHtml('rose', 'business', 'ที่ฝึกจริงไม่อนุมัติ'));
  return tags;
}

// ป้ายเส้นทางข้างชื่อนิสิต (programPath จาก server: studentProgramPath ใน src/utils/coopPostings.ts) — ยังไม่เลือก = ไม่มีป้าย
/** ป้ายแดง "ติดวิชา N" (ตรวจสอบโครงสร้างหลักสูตร UP23 รอบปัจจุบัน — curriculumSummary ใน src/utils/curriculumCheck.ts)
 *  ให้อาจารย์ประจำวิชาเห็นว่าใครควรพิจารณาตั้ง "ยังไม่ไปฝึกงาน" · รายวิชาดูในหน้ารายละเอียดนิสิต */
function up23TagHtml(c) {
  if (!c || !c.hasFailed) return '';
  const n = Number(c.failedCount) || 0;
  // แดง = รออาจารย์ที่ปรึกษาพิจารณา (ล็อกตั้งแต่ Checklist) · ส้ม = อนุญาตแล้ว
  const allowed = c.status === 'ALLOWED';
  const tone = allowed ? 'background:#FFEDD5; color:#C2410C; border:1px solid #FED7AA;' : 'background:#FEE2E2; color:#B91C1C; border:1px solid #FECACA;';
  const title = `นิสิตแจ้งว่ามีวิชาที่ได้ F, I หรือ U (UP23) — ${allowed ? 'อาจารย์ที่ปรึกษาอนุญาตให้ทำต่อแล้ว' : 'ยื่น Checklist ไม่ได้จนกว่าอาจารย์ที่ปรึกษาจะอนุญาต'} · ดูรายวิชาในหน้ารายละเอียดนิสิต`;
  return ` <span title="${title}" style="display:inline-flex; align-items:center; gap:2px; margin-left:4px; padding:1px 8px; border-radius:999px; ${tone} font-size:11px; font-weight:700; white-space:nowrap; vertical-align:middle;"><span class="material-icons" style="font-size:13px;">${allowed ? 'check_circle' : 'lock'}</span>ติดวิชา${n ? ` ${n}` : ''} · ${allowed ? 'ที่ปรึกษาอนุญาตแล้ว' : 'รอที่ปรึกษา'}</span>`;
}

function programPathTagHtml(path) {
  if (path === 'COOP') return ' <span class="prog-tag prog-tag--coop" title="สหกิจศึกษา (มีใบสมัครสหกิจที่ยังไม่จบ)">สหกิจ</span>';
  if (path === 'INTERNSHIP') return ' <span class="prog-tag prog-tag--intern" title="ฝึกงาน (ยื่นสถานประกอบการแล้ว)">ฝึกงาน</span>';
  return '';
}

// ===== การ์ดตัวกรอง: ตัวที่ใช้งานอยู่ (ไม่ใช่ "ทั้งหมด") เป็นสีฟ้า + มีปุ่ม × =====
function syncFilterChips() {
  document.querySelectorAll<HTMLElement>('#admin-dashboard .adm-filter-field[data-filter]').forEach(field => {
    const id = field.dataset.filter || '';
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    const defaultVal = field.dataset.default ?? '';
    field.classList.toggle('is-active', Boolean(el && el.value && el.value !== defaultVal));
  });
}

// ล้างตัวกรองเฉพาะการ์ด (ส่ง change event ให้ listener เดิมโหลดข้อมูลใหม่เหมือนผู้ใช้เลือกเอง)
window.clearOneFilter = function(id: string) {
  if (id === 'status-filter') {
    window.selectStatusFilter('', 'ทั้งหมด');
    return;
  }
  const el = document.getElementById(id) as HTMLSelectElement | null;
  if (!el) return;
  const field = el.closest<HTMLElement>('.adm-filter-field');
  el.value = field?.dataset.default ?? '';
  el.dispatchEvent(new Event('change'));
  syncFilterChips();
};

// กด "/" เพื่อโฟกัสช่องค้นหา (ยกเว้นตอนพิมพ์อยู่ในช่องอื่น) — ผูกครั้งเดียว กันซ้ำเมื่อสคริปต์ถูกโหลดใหม่แบบ SPA
if (!(window as any).__adminSearchSlashBound) {
  (window as any).__adminSearchSlashBound = true;
  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    const search = document.getElementById('student-search') as HTMLInputElement | null;
    if (!search || search.offsetParent === null) return; // ไม่ได้อยู่หน้าภาพรวม
    e.preventDefault();
    search.focus();
  });
}

function updateFilterUI() {
  syncFilterChips();
  const badge = document.getElementById('active-filter-badge');
  const btn = document.getElementById('btn-clear-filter');

  // เช็คว่ามี filter ไหนที่เลือกอยู่บ้าง
  const statusEl = document.getElementById('status-filter') as HTMLInputElement | HTMLSelectElement | null;
  const statusVal = statusEl?.value;
  const advisorVal = (document.getElementById('advisor-filter') as HTMLSelectElement | null)?.value;
  const skillVal = (document.getElementById('skill-filter') as HTMLSelectElement | null)?.value;
  const programEl = document.getElementById('program-filter') as HTMLSelectElement | null;
  const programVal = programEl?.value;
  const hasDropdownFilter = Boolean(statusVal || advisorVal || skillVal || programVal);

  if (hasDropdownFilter) {
    const parts = [];
    if (statusVal) {
      const statusLabel = statusEl?.dataset?.label || (statusEl as HTMLSelectElement).selectedOptions?.[0]?.text || statusVal;
      parts.push(statusLabel);
    }
    if (advisorVal) parts.push(advisorVal);
    if (skillVal) parts.push((document.getElementById('skill-filter') as HTMLSelectElement).selectedOptions?.[0]?.text);
    if (programVal) parts.push(programEl?.selectedOptions?.[0]?.text);
    if (badge) {
      badge.textContent = `กรอง: ${parts.join(', ')}`;
      badge.style.display = 'inline-block';
    }
    if (btn) btn.style.display = 'inline-flex';
  } else {
    if (badge) badge.style.display = 'none';
    if (btn) btn.style.display = 'none';
  }
}

// Clear ALL filters
window.clearAllFilters = function() {
  currentPage = 1;
  saveYearFilter(null);
  ['status-filter', 'advisor-filter', 'skill-filter', 'program-filter', 'year-filter', 'phase-filter'].forEach(id => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    if (el) {
      el.value = '';
      if ('dataset' in el && el.dataset) el.dataset.label = 'ทั้งหมด';
    }
  });
  const sortEl = document.getElementById('sort-by') as HTMLSelectElement | null;
  if (sortEl) sortEl.value = 'critical';
  const statusLabelEl = document.getElementById('status-filter-label');
  if (statusLabelEl) statusLabelEl.textContent = 'ทั้งหมด';
  const statusMenu = document.getElementById('status-dropdown-menu');
  if (statusMenu) {
    statusMenu.querySelectorAll('.status-option').forEach(it => {
      if ((it.getAttribute('data-val') || '') === '') {
        it.classList.add('selected');
      } else {
        it.classList.remove('selected');
      }
    });
  }
  const searchEl = document.getElementById('student-search');
  if (searchEl) (searchEl as HTMLInputElement).value = '';
  updateFilterUI();
  loadStudents();
};

// เริ่มโหลด
initAdminDashboard();

// ⚡ เมื่อมีสัญญาณ Real-time / Polling ให้อัปเดตเฉพาะข้อมูลสรุปและตารางนิสิต (ไม่ต้องโหลด /auth/me และ dropdown limit=9999 ซ้ำ)
window.addEventListener('app:data-updated', () => {
  loadDashboardSummary();
  loadStudents();
});

// =========================================================================
// นำเข้ารายชื่อนิสิตจากระบบ REG (Excel / CSV)
// =========================================================================
let currentImportStudents = [];
let selectedImportFile = null;
/** ผลจาก import-preview (รวม rowInfo ชั่วโมงเดิม → ใหม่ · columns · suggestedMode) */
let currentImportPreview = null;
/** 'full' = เพิ่ม/อัปเดตข้อมูลนิสิตทั้งหมด · 'hoursOnly' = อัปเดตเฉพาะชั่วโมงของนิสิตที่มีในระบบ (CR-052 · SCRUM-146) */
let currentImportMode = 'full';
let importChangedOnly = false;
const IMPORT_HOUR_COLS = [
  { key: 'baseSoft', label: 'Soft ม.' },
  { key: 'baseFaculty', label: 'Soft คณะ' },
  { key: 'coopSoft', label: 'Soft (Co-op)' },
  { key: 'coopHard', label: 'Hard (Co-op)' },
];
const IMPORT_PREVIEW_LIMIT = 200;

window.openImportModal = function() {
  const modal = document.getElementById('import-modal');
  if (modal) {
    modal.style.display = 'flex';
    resetImportFile();
  }
};

window.closeImportModal = function() {
  const modal = document.getElementById('import-modal');
  if (modal) modal.style.display = 'none';
  resetImportFile();
};

window.resetImportFile = function() {
  currentImportStudents = [];
  selectedImportFile = null;
  currentImportPreview = null;
  currentImportMode = 'full';
  importChangedOnly = false;
  const fileInput = document.getElementById('import-file-input');
  if (fileInput) fileInput.value = '';
  const changedOnlyInput = document.getElementById('import-changed-only');
  if (changedOnlyInput) changedOnlyInput.checked = false;

  const uploadZone = document.getElementById('import-upload-zone');
  const fileWrap = document.getElementById('import-selected-file-wrap');
  const previewWrap = document.getElementById('import-preview-wrap');
  const loading = document.getElementById('import-loading');
  const btnConfirm = document.getElementById('btn-confirm-import');

  if (uploadZone) uploadZone.style.display = 'block';
  if (fileWrap) fileWrap.style.display = 'none';
  if (previewWrap) previewWrap.style.display = 'none';
  if (loading) loading.style.display = 'none';
  if (btnConfirm) btnConfirm.style.display = 'none';
};

window.handleImportDrop = function(e) {
  e.preventDefault();
  const uploadZone = document.getElementById('import-upload-zone');
  if (uploadZone) {
    uploadZone.style.borderColor = '#CBD5E1';
    uploadZone.style.background = '#FAFAFA';
  }
  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
    processImportFile(e.dataTransfer.files[0]);
  }
};

window.handleImportFileSelect = function(e) {
  if (e.target.files && e.target.files.length > 0) {
    processImportFile(e.target.files[0]);
  }
};

async function processImportFile(file) {
  if (!file) return;

  const validExts = ['.xlsx', '.xls', '.csv'];
  const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
  if (!validExts.includes(ext)) {
    alert('กรุณาเลือกไฟล์ Excel (.xlsx, .xls) หรือ .csv เท่านั้น');
    return;
  }

  selectedImportFile = file;

  const uploadZone = document.getElementById('import-upload-zone');
  const fileWrap = document.getElementById('import-selected-file-wrap');
  const fileNameEl = document.getElementById('import-selected-file-name');
  const loading = document.getElementById('import-loading');
  const previewWrap = document.getElementById('import-preview-wrap');
  const btnConfirm = document.getElementById('btn-confirm-import');

  if (uploadZone) uploadZone.style.display = 'none';
  if (fileWrap) fileWrap.style.display = 'flex';
  if (fileNameEl) fileNameEl.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
  if (loading) loading.style.display = 'block';
  if (previewWrap) previewWrap.style.display = 'none';
  if (btnConfirm) btnConfirm.style.display = 'none';

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch('/api/admin/students/import-preview', {
      method: 'POST',
      body: formData
    });

    const data = await res.json();
    if (loading) loading.style.display = 'none';

    if (!data.success) {
      alert(data.message || 'ไม่สามารถอ่านไฟล์ได้');
      resetImportFile();
      return;
    }

    currentImportStudents = data.matchedStudents || [];
    currentImportPreview = data;
    // ระบบเลือกโหมดให้: ไฟล์มีคอลัมน์ชั่วโมง → อัปเดตเฉพาะชั่วโมง (เจ้าหน้าที่เปลี่ยนเองได้)
    currentImportMode = data.suggestedMode === 'hoursOnly' ? 'hoursOnly' : 'full';
    importChangedOnly = false;
    const changedOnlyInput = document.getElementById('import-changed-only');
    if (changedOnlyInput) changedOnlyInput.checked = false;

    renderImportPreview();
    if (previewWrap) previewWrap.style.display = 'block';
  } catch (err) {
    console.error('Import preview error:', err);
    if (loading) loading.style.display = 'none';
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
    resetImportFile();
  }
}

window.setImportMode = function(mode) {
  if (!currentImportPreview) return;
  const hasHours = IMPORT_HOUR_COLS.some(c => (currentImportPreview.columns || {})[c.key]);
  if (mode === 'hoursOnly' && !hasHours) return;
  currentImportMode = mode === 'hoursOnly' ? 'hoursOnly' : 'full';
  renderImportPreview();
};

window.toggleImportChangedOnly = function(checked) {
  importChangedOnly = Boolean(checked);
  renderImportPreview();
};

function importStatCard(label, value, tone) {
  const tones = {
    slate: ['#F8FAFC', '#E2E8F0', '#64748B', '#334155'],
    green: ['#F0FDF4', '#BBF7D0', '#166534', '#15803D'],
    blue: ['#EFF6FF', '#BFDBFE', '#1E40AF', '#1D4ED8'],
    amber: ['#FFFBEB', '#FDE68A', '#92400E', '#B45309'],
    indigo: ['#EEF2FF', '#C7D2FE', '#3730A3', '#4338CA'],
    gray: ['#F8FAFC', '#E2E8F0', '#64748B', '#94A3B8'],
  };
  const [bg, border, labelColor, valueColor] = tones[tone] || tones.slate;
  return `<div style="padding:10px 12px; background:${bg}; border:1px solid ${border}; border-radius:12px; text-align:center;">
    <div style="font-size:11px; color:${labelColor};">${label}</div>
    <div style="font-size:18px; font-weight:800; color:${valueColor};">${value}</div>
  </div>`;
}

function importModeButton(mode, title, sub, suggested, disabled) {
  const active = currentImportMode === mode;
  const border = active ? '#10B981' : '#E2E8F0';
  const bg = active ? '#ECFDF5' : '#FFFFFF';
  const icon = active ? 'radio_button_checked' : 'radio_button_unchecked';
  return `<button type="button" ${disabled ? 'disabled' : ''} onclick="setImportMode('${mode}')"
      style="flex:1; display:flex; align-items:flex-start; gap:8px; text-align:left; padding:10px 12px; border:2px solid ${border}; background:${bg}; border-radius:12px; cursor:${disabled ? 'not-allowed' : 'pointer'}; opacity:${disabled ? '0.5' : '1'};">
    <span class="material-icons" style="font-size:18px; color:${active ? '#059669' : '#94A3B8'};">${icon}</span>
    <span style="display:flex; flex-direction:column; gap:2px;">
      <span style="font-size:12.5px; font-weight:700; color:#1E293B;">${title}${suggested ? ' <span style="font-size:10.5px; font-weight:700; color:#047857; background:#D1FAE5; padding:1px 7px; border-radius:9999px; margin-left:4px;">ระบบแนะนำ</span>' : ''}</span>
      <span style="font-size:11px; color:#64748B;">${sub}</span>
    </span>
  </button>`;
}

function importHourCell(info, key, hoursOnly) {
  const d = info && info.hours ? info.hours[key] : null;
  if (!d) return '<span style="color:#CBD5E1;">-</span>';
  if (!info.exists) {
    return hoursOnly
      ? `<span style="color:#CBD5E1;">${d.to}</span>`
      : `<span style="color:#15803D; font-weight:600;">${d.to}</span>`;
  }
  if (d.changed) {
    return `<span style="background:#FEF3C7; color:#92400E; padding:1px 7px; border-radius:6px; font-weight:700; white-space:nowrap;">${d.from} → ${d.to}</span>`;
  }
  return `<span style="color:#64748B;">${d.to}</span>`;
}

function importStatusCell(info, hoursOnly) {
  const exists = Boolean(info && info.exists);
  if (hoursOnly) {
    if (!exists) return '<span style="color:#94A3B8;">⏭ ไม่พบในระบบ (ข้าม)</span>';
    if (info.hoursChanged) return '<span style="color:#D97706;">🔄 อัปเดตชั่วโมง</span>';
    return '<span style="color:#64748B; font-weight:500;">— ชั่วโมงเท่าเดิม</span>';
  }
  if (!exists) return '✨ นิสิตใหม่';
  if (info.profileChanged || info.hoursChanged) return '<span style="color:#D97706;">🔄 อัปเดตข้อมูลเดิม</span>';
  return '<span style="color:#64748B; font-weight:500;">— คงเดิม</span>';
}

/** อันดับการแสดง: คนที่มีการเปลี่ยนแปลงขึ้นก่อน → ไม่เปลี่ยน → (โหมดชั่วโมง) ไม่พบในระบบ */
function importRowRank(info, hoursOnly) {
  if (!info || !info.exists) return hoursOnly ? 3 : 1;
  if (hoursOnly) return info.hoursChanged ? 0 : 2;
  return info.profileChanged || info.hoursChanged ? 0 : 2;
}

function setImportConfirmButton() {
  const btnConfirm = document.getElementById('btn-confirm-import');
  if (!btnConfirm || !currentImportPreview) return;
  const summary = currentImportPreview.summary || {};
  let text;
  let enabled;
  if (currentImportMode === 'hoursOnly') {
    const n = summary.hoursUpdateCount || 0;
    enabled = n > 0;
    text = enabled ? `อัปเดตชั่วโมง (${n} คน)` : 'ไม่มีชั่วโมงที่ต้องอัปเดต';
  } else {
    enabled = currentImportStudents.length > 0;
    text = `ยืนยันนำเข้าข้อมูล (${currentImportStudents.length} คน)`;
  }
  btnConfirm.disabled = !enabled;
  btnConfirm.style.opacity = enabled ? '1' : '0.6';
  btnConfirm.style.cursor = enabled ? 'pointer' : 'not-allowed';
  btnConfirm.innerHTML = `<span class="material-icons" style="font-size:16px;">${currentImportMode === 'hoursOnly' ? 'schedule' : 'check_circle'}</span> <span id="btn-confirm-import-text">${text}</span>`;
  btnConfirm.style.display = currentImportStudents.length > 0 ? 'inline-flex' : 'none';
}

function renderImportPreview() {
  const data = currentImportPreview;
  if (!data) return;
  const summary = data.summary || {};
  const cols = data.columns || {};
  const rowInfo = data.rowInfo || {};
  const hourCols = IMPORT_HOUR_COLS.filter(c => cols[c.key]);
  const hasHours = hourCols.length > 0;
  const hoursOnly = currentImportMode === 'hoursOnly';

  // 1. โหมดนำเข้า
  const modeWrap = document.getElementById('import-mode-wrap');
  if (modeWrap) {
    modeWrap.innerHTML = `<div style="display:flex; gap:10px; flex-wrap:wrap;">
      ${importModeButton('hoursOnly', 'อัปเดตเฉพาะชั่วโมง', hasHours ? 'เฉพาะนิสิตที่มีในระบบแล้ว · ไม่เพิ่มนิสิตใหม่ · ไม่แก้ชื่อ/สาขา/ชั้นปี/GPAX' : 'ไฟล์นี้ไม่มีคอลัมน์ชั่วโมง', data.suggestedMode === 'hoursOnly', !hasHours)}
      ${importModeButton('full', 'นำเข้า / อัปเดตข้อมูลนิสิตทั้งหมด', 'เพิ่มนิสิตใหม่ + อัปเดตชื่อ สาขา ชั้นปี GPAX และชั่วโมงของนิสิตเดิม', data.suggestedMode === 'full', false)}
    </div>`;
  }

  // 2. การ์ดสรุป
  const statGrid = document.getElementById('import-stat-grid');
  if (statGrid) {
    statGrid.innerHTML = hoursOnly
      ? [
          importStatCard('อ่านพบในไฟล์', summary.totalRows || 0, 'slate'),
          importStatCard('🔄 ชั่วโมงเปลี่ยน', summary.hoursUpdateCount || 0, 'amber'),
          importStatCard('ชั่วโมงเท่าเดิม', summary.hoursUnchangedCount || 0, 'indigo'),
          importStatCard('⏭ ไม่พบในระบบ (ข้าม)', summary.notFoundCount || 0, 'gray'),
        ].join('')
      : [
          importStatCard('อ่านพบในไฟล์', summary.totalRows || 0, 'slate'),
          importStatCard('✨ นิสิตใหม่', summary.newCount ?? currentImportStudents.length, 'green'),
          importStatCard('🔄 อัปเดตข้อมูลเดิม', summary.updateCount || 0, 'blue'),
          importStatCard(`คงเดิม / ปีการศึกษา ${summary.academicYear || '-'}`, summary.unchangedCount || 0, 'indigo'),
        ].join('');
  }

  // 3. [REQ-03] Update Detection — โหมดชั่วโมงแสดงเฉพาะการเปลี่ยนชั่วโมง
  const updateBox = document.getElementById('import-update-detection-box');
  const updateListEl = document.getElementById('import-update-detection-list');
  const updateList = (data.updatePreview || [])
    .map(u => ({ ...u, shown: hoursOnly ? (u.hourChanges || []) : (u.changes || []) }))
    .filter(u => u.shown.length > 0);
  if (updateBox && updateListEl) {
    if (updateList.length > 0) {
      updateBox.style.display = 'block';
      updateListEl.innerHTML = updateList.slice(0, 50).map(u => `
        <div style="display:flex; justify-content:space-between; gap:8px; padding:3px 0; border-bottom:1px dashed #FDE68A;">
          <span><strong>${escapeHtmlText(u.studentCode)}</strong> ${escapeHtmlText(u.nameTh || '')}</span>
          <span style="color:#B45309; font-weight:600; text-align:right;">${u.shown.map(escapeHtmlText).join(', ')}</span>
        </div>
      `).join('');
    } else {
      updateBox.style.display = 'none';
      updateListEl.innerHTML = '';
    }
  }

  // 4. ตาราง
  const changedOnlyWrap = document.getElementById('import-changed-only-wrap');
  if (changedOnlyWrap) changedOnlyWrap.style.display = hasHours ? 'flex' : 'none';
  const showChangedOnly = hasHours && importChangedOnly;
  const note = document.getElementById('import-preview-note');
  if (note) {
    note.textContent = hoursOnly
      ? '* อัปเดตเฉพาะชั่วโมง ไม่แก้ข้อมูลอื่นของนิสิต'
      : '* ไม่ลบข้อมูลติดต่อและเอกสารเดิมของนิสิต';
  }

  const head = document.getElementById('import-preview-head');
  if (head) {
    const th = (label, align) => `<th style="padding:8px 10px; text-align:${align}; color:#475569; white-space:nowrap;">${label}</th>`;
    head.innerHTML = [
      th('รหัสนิสิต', 'left'),
      th('ชื่อ - นามสกุล', 'left'),
      th('สาขาวิชา', 'left'),
      th(cols.gpa ? 'ชั้นปี / GPAX' : 'ชั้นปี', 'center'),
      ...hourCols.map(c => th(c.label, 'center')),
      th('สถานะการนำเข้า', 'left'),
    ].join('');
  }

  const rows = currentImportStudents
    .map((s, idx) => ({ s, idx, info: rowInfo[s.studentCode] }))
    .filter(r => !showChangedOnly || (r.info && r.info.exists && r.info.hoursChanged))
    .sort((a, b) => importRowRank(a.info, hoursOnly) - importRowRank(b.info, hoursOnly) || a.idx - b.idx);

  const previewCountEl = document.getElementById('import-preview-count');
  if (previewCountEl) previewCountEl.textContent = rows.length;

  const tbody = document.getElementById('import-preview-tbody');
  if (tbody) {
    const colCount = 5 + hourCols.length;
    if (currentImportStudents.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colCount}" style="padding:20px; text-align:center; color:#E11D48;">ไม่พบรายชื่อนิสิตที่ตรงสาขาในไฟล์นี้ (ข้าม ${summary.skippedCount || 0} แถว)</td></tr>`;
    } else if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colCount}" style="padding:20px; text-align:center; color:#64748B;">ไม่มีนิสิตที่ชั่วโมงเปลี่ยน</td></tr>`;
    } else {
      const shown = rows.slice(0, IMPORT_PREVIEW_LIMIT);
      tbody.innerHTML = shown.map(({ s, info }) => {
        const skipped = hoursOnly && !(info && info.exists);
        const gpaText = cols.gpa ? ` • ${typeof s.gpa === 'number' ? s.gpa.toFixed(2) : '-'}` : '';
        return `
        <tr style="border-bottom:1px solid #F1F5F9;${skipped ? ' opacity:0.55;' : ''}">
          <td style="padding:6px 10px; font-weight:600; color:#1E293B;">${escapeHtmlText(s.studentCode)}</td>
          <td style="padding:6px 10px; color:#334155;">${escapeHtmlText(s.nameTh || '-')}</td>
          <td style="padding:6px 10px; color:#4338CA; font-weight:600;">${escapeHtmlText(s.major || '-')}</td>
          <td style="padding:6px 10px; text-align:center; white-space:nowrap;"><span style="background:#E0E7FF; color:#3730A3; padding:2px 8px; border-radius:9999px; font-size:11px; font-weight:600;">ปี ${escapeHtmlText(s.year)}</span>${gpaText}</td>
          ${hourCols.map(c => `<td style="padding:6px 10px; text-align:center;">${importHourCell(info, c.key, hoursOnly)}</td>`).join('')}
          <td style="padding:6px 10px; color:#059669; font-weight:600; white-space:nowrap;">${importStatusCell(info, hoursOnly)}</td>
        </tr>`;
      }).join('') + (rows.length > shown.length
        ? `<tr><td colspan="${colCount}" style="padding:8px 10px; text-align:center; color:#64748B; font-size:11.5px;">แสดง ${shown.length} จาก ${rows.length} คน (คนที่มีการเปลี่ยนแปลงแสดงก่อน)</td></tr>`
        : '');
    }
  }

  setImportConfirmButton();
}

window.confirmImport = async function() {
  if (!selectedImportFile || !currentImportPreview) {
    alert('กรุณาเลือกไฟล์ก่อน');
    return;
  }
  const hoursOnly = currentImportMode === 'hoursOnly';
  if (hoursOnly ? !((currentImportPreview.summary || {}).hoursUpdateCount > 0) : currentImportStudents.length === 0) {
    alert(hoursOnly ? 'ไม่มีชั่วโมงที่ต้องอัปเดต' : 'ไม่มีข้อมูลนิสิตที่ต้องนำเข้า');
    return;
  }

  const btnConfirm = document.getElementById('btn-confirm-import');
  if (btnConfirm) {
    btnConfirm.disabled = true;
    btnConfirm.style.opacity = '0.7';
    btnConfirm.innerHTML = '<span class="inline-block animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></span> กำลังบันทึก...';
  }

  // ส่งไฟล์เดิมซ้ำ (multipart) — express.json() จำกัด 100kb ไฟล์หลายร้อยแถวส่งเป็น JSON ไม่ผ่าน
  const formData = new FormData();
  formData.append('file', selectedImportFile);
  formData.append('mode', currentImportMode);

  try {
    const res = await fetch('/api/admin/students/import-confirm', {
      method: 'POST',
      body: formData
    });

    const data = await res.json();
    if (data.success) {
      const failedMsg = data.failedCount > 0 ? `\n⚠️ ไม่สำเร็จ ${data.failedCount} คน` : '';
      if (hoursOnly) {
        alert(`✅ อัปเดตชั่วโมงสำเร็จ ${data.updatedCount || 0} คน\nชั่วโมงเท่าเดิม ${data.unchangedCount || 0} คน · ไม่พบในระบบ (ข้าม) ${data.notFoundCount || 0} คน` + failedMsg);
      } else {
        alert(`✅ นำเข้ารายชื่อนิสิตสำเร็จ ${data.importedCount} คน\nนิสิตใหม่ ${data.createdCount || 0} คน · อัปเดตข้อมูลเดิม ${data.updatedCount || 0} คน · คงเดิม ${data.unchangedCount || 0} คน` + failedMsg);
      }
      closeImportModal();
      loadStudents();
      initAdminDashboard();
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'บันทึกไม่สำเร็จ'));
      setImportConfirmButton();
    }
  } catch (err) {
    console.error('Import confirm error:', err);
    alert('เกิดข้อผิดพลาดในการบันทึกข้อมูล');
    setImportConfirmButton();
  }
};


// =========================================================================
// Modal: ตั้งอาจารย์นิเทศก์ (Batch Supervisor Assignment)
// =========================================================================
window.openSetSupervisorModal = async function() {
  if (selectedStudentIds.size === 0) {
    alert('กรุณาเลือก checkbox นิสิตอย่างน้อย 1 คน');
    return;
  }

  try {
    const res = await fetch('/api/admin/staff');
    const data = await res.json();
    const select = document.getElementById('supervisor-select');
    if (select && data.success) {
      select.innerHTML = '<option value="">-- เลือกอาจารย์นิเทศก์ --</option>';
      (data.staff || [])
        .filter(st => st.isSupervisor || st.isAdvisor)
        .forEach(st => {
          select.innerHTML += `<option value="${st.id}">${st.name} (${st.department ? `สาขา${st.department}` : 'คณะ ICT'} • นิเทศ ${st.supervisedCount || 0} คน)</option>`;
        });
    }
  } catch (err) {
    console.error('Load supervisors error:', err);
  }

  const modal = document.getElementById('supervisor-modal');
  if (modal) modal.style.display = 'flex';
};

window.closeSetSupervisorModal = function() {
  const modal = document.getElementById('supervisor-modal');
  if (modal) modal.style.display = 'none';
};

window.submitBatchSupervisor = async function() {
  const supervisorId = document.getElementById('supervisor-select')?.value;
  if (!supervisorId) {
    alert('กรุณาเลือกอาจารย์นิเทศก์');
    return;
  }

  try {
    const res = await fetch('/api/admin/students/batch-supervisor', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentIds: Array.from(selectedStudentIds),
        supervisorId: parseInt(supervisorId, 10),
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert(`✅ ตั้งอาจารย์นิเทศก์สำเร็จ (${data.updatedCount} คน)`);
      selectedStudentIds.clear();
      closeSetSupervisorModal();
      loadDashboardSummary();
      loadStudents();
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'ไม่สามารถบันทึกได้'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// =========================================================================
// Modal: จัดการสิทธิ์อาจารย์และบุคลากรคณะ (Multi-Role Staff Management)
// =========================================================================
// รายชื่อสาขาใช้ getIctMajors() (แหล่งข้อมูลกลาง)

interface StaffRoleRecord {
  id: number;
  userId?: number;
  name: string;
  email: string;
  department: string | null;
  isCourseAdmin: boolean;
  isAdvisor: boolean;
  isSupervisor: boolean;
  isStaff: boolean;
}

let staffRolesCache: StaffRoleRecord[] = [];

// ซิงค์ค่าจาก DOM กลับเข้าไปเก็บใน staffRolesCache ของบุคลากรแต่ละคน
(window as any).syncStaffInputToMemory = function(staffId: number) {
  const item = staffRolesCache.find(s => s.id === staffId);
  if (!item) return;

  const deptEl = document.getElementById(`staff-dept-${staffId}`) as HTMLSelectElement | null;
  if (deptEl) item.department = deptEl.value ? deptEl.value.trim() : null;

  const advEl = document.getElementById(`staff-adv-${staffId}`) as HTMLInputElement | null;
  if (advEl) item.isAdvisor = advEl.checked;

  const supEl = document.getElementById(`staff-sup-${staffId}`) as HTMLInputElement | null;
  if (supEl) item.isSupervisor = supEl.checked;

  const courseEl = document.getElementById(`staff-course-${staffId}`) as HTMLInputElement | null;
  if (courseEl) item.isCourseAdmin = courseEl.checked;

  const facEl = document.getElementById(`staff-fac-${staffId}`) as HTMLInputElement | null;
  if (facEl) item.isStaff = facEl.checked;
};

// ซิงค์ทุกแถวที่กำลังแสดงใน DOM กลับเข้าแคช เพื่อไม่ให้ข้อมูลที่ผู้ใช้ติ๊กไว้หายไปเวลาพิมพ์ค้นหาหรือกรอง
function syncCurrentDomRowsToMemory() {
  const tbody = document.getElementById('staff-roles-tbody');
  if (!tbody) return;
  const rows = tbody.querySelectorAll('tr[id^="staff-row-"]');
  rows.forEach((row) => {
    const id = parseInt(row.id.replace('staff-row-', ''), 10);
    if (!isNaN(id)) (window as any).syncStaffInputToMemory(id);
  });
}

function renderStaffRolesRows(list: StaffRoleRecord[]) {
  const tbody = document.getElementById('staff-roles-tbody');
  if (!tbody) return;

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center py-10" style="color:#64748B;">
          <div style="display:flex; flex-direction:column; align-items:center; gap:8px;">
            <span class="material-icons" style="font-size:36px; color:#94A3B8;">search_off</span>
            <div style="font-size:14px; font-weight:600; color:#334155;">ไม่พบบุคลากรที่ตรงกับเงื่อนไขการค้นหา</div>
            <div style="font-size:12px; color:#94A3B8;">ลองเปลี่ยนคำค้นหา หรือเลือกตัวกรองสาขา/บทบาทเป็น "ทั้งหมด"</div>
            <button type="button" class="btn btn-outline btn-sm" onclick="clearStaffRolesFilters()" style="margin-top:4px; font-size:12px; border-radius:8px;">
              ล้างตัวกรองทั้งหมด
            </button>
          </div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list.map(st => {
    const deptOptions = `<option value="">ส่วนกลางทั้งคณะ ICT (8 สาขา)</option>` +
      getIctMajors().map(m => `<option value="${m.name}" ${st.department === m.name ? 'selected' : ''}>${m.fullName}</option>`).join('');

    return `
      <tr id="staff-row-${st.id}">
        <td>
          <div style="font-weight:700; color:#0F172A; font-size:13px;">${st.name}</div>
          <div style="font-size:11.5px; color:#64748B;">${st.email}</div>
        </td>
        <td>
          <select id="staff-dept-${st.id}" class="input-field" onchange="syncStaffInputToMemory(${st.id})" style="font-size:12px; padding:6px 34px 6px 10px !important; min-width:170px;">
            ${deptOptions}
          </select>
        </td>
        <td class="text-center">
          <input type="checkbox" id="staff-adv-${st.id}" ${st.isAdvisor ? 'checked' : ''} onchange="syncStaffInputToMemory(${st.id})" style="width:17px; height:17px; accent-color:#2563EB; cursor:pointer;" />
        </td>
        <td class="text-center">
          <input type="checkbox" id="staff-sup-${st.id}" ${st.isSupervisor ? 'checked' : ''} onchange="syncStaffInputToMemory(${st.id})" style="width:17px; height:17px; accent-color:#0284C7; cursor:pointer;" />
        </td>
        <td class="text-center">
          <input type="checkbox" id="staff-course-${st.id}" ${st.isCourseAdmin ? 'checked' : ''} onchange="syncStaffInputToMemory(${st.id})" style="width:17px; height:17px; accent-color:#7C3AED; cursor:pointer;" />
        </td>
        <td class="text-center">
          <input type="checkbox" id="staff-fac-${st.id}" ${st.isStaff ? 'checked' : ''} onchange="syncStaffInputToMemory(${st.id})" style="width:17px; height:17px; accent-color:#D97706; cursor:pointer;" />
        </td>
        <td class="text-center">
          <button type="button" class="btn btn-primary btn-sm" onclick="saveStaffRoleRow(${st.id})" style="font-size:12px; padding:5px 12px; border-radius:8px;">
            บันทึก
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

(window as any).filterStaffRolesTable = function() {
  syncCurrentDomRowsToMemory();

  const searchInput = document.getElementById('staff-search-input') as HTMLInputElement | null;
  const deptFilter = document.getElementById('staff-dept-filter') as HTMLSelectElement | null;
  const roleFilter = document.getElementById('staff-role-filter') as HTMLSelectElement | null;
  const clearBtn = document.getElementById('staff-search-clear-btn') as HTMLElement | null;
  const countEl = document.getElementById('staff-filtered-count') as HTMLElement | null;

  const q = (searchInput?.value || '').trim().toLowerCase();
  const selectedDept = deptFilter?.value || 'ALL';
  const selectedRole = roleFilter?.value || 'ALL';

  if (clearBtn) {
    clearBtn.style.display = q ? 'block' : 'none';
  }

  const filtered = staffRolesCache.filter(st => {
    // 1. Text search: Name or Email
    if (q) {
      const matchName = (st.name || '').toLowerCase().includes(q);
      const matchEmail = (st.email || '').toLowerCase().includes(q);
      if (!matchName && !matchEmail) return false;
    }

    // 2. Department filter
    if (selectedDept !== 'ALL') {
      if (selectedDept === '__FACULTY__') {
        if (st.department && st.department.trim() !== '') return false;
      } else {
        if (st.department !== selectedDept) return false;
      }
    }

    // 3. Role filter
    if (selectedRole !== 'ALL') {
      if (selectedRole === 'ADVISOR' && !st.isAdvisor) return false;
      if (selectedRole === 'SUPERVISOR' && !st.isSupervisor) return false;
      if (selectedRole === 'COURSE_ADMIN' && !st.isCourseAdmin) return false;
      if (selectedRole === 'STAFF' && !st.isStaff) return false;
      if (selectedRole === 'NONE' && (st.isAdvisor || st.isSupervisor || st.isCourseAdmin || st.isStaff)) return false;
    }

    return true;
  });

  if (countEl) {
    countEl.textContent = `แสดง ${filtered.length} จากทั้งหมด ${staffRolesCache.length} ท่าน`;
  }

  renderStaffRolesRows(filtered);
};

(window as any).clearStaffSearchInput = function() {
  const searchInput = document.getElementById('staff-search-input') as HTMLInputElement | null;
  if (searchInput) {
    searchInput.value = '';
    (window as any).filterStaffRolesTable();
    searchInput.focus();
  }
};

(window as any).clearStaffRolesFilters = function() {
  const searchInput = document.getElementById('staff-search-input') as HTMLInputElement | null;
  const deptFilter = document.getElementById('staff-dept-filter') as HTMLSelectElement | null;
  const roleFilter = document.getElementById('staff-role-filter') as HTMLSelectElement | null;

  if (searchInput) searchInput.value = '';
  if (deptFilter) deptFilter.value = 'ALL';
  if (roleFilter) roleFilter.value = 'ALL';

  (window as any).filterStaffRolesTable();
};

window.openStaffRolesModal = async function() {
  const modal = document.getElementById('staff-roles-modal');
  const tbody = document.getElementById('staff-roles-tbody');
  const countEl = document.getElementById('staff-filtered-count');
  if (!modal || !tbody) return;

  modal.style.display = 'flex';
  tbody.innerHTML = '<tr><td colspan="7" class="text-center py-6 text-gray-400">กำลังโหลดข้อมูลบุคลากร...</td></tr>';
  if (countEl) countEl.textContent = 'กำลังโหลด...';

  // Reset filters
  const searchInput = document.getElementById('staff-search-input') as HTMLInputElement | null;
  const deptFilter = document.getElementById('staff-dept-filter') as HTMLSelectElement | null;
  const roleFilter = document.getElementById('staff-role-filter') as HTMLSelectElement | null;
  const clearBtn = document.getElementById('staff-search-clear-btn') as HTMLElement | null;
  if (searchInput) searchInput.value = '';
  if (deptFilter) deptFilter.value = 'ALL';
  if (roleFilter) roleFilter.value = 'ALL';
  if (clearBtn) clearBtn.style.display = 'none';

  try {
    const res = await fetch('/api/admin/staff');
    const data = await res.json();
    if (!data.success || !Array.isArray(data.staff)) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center py-6 text-red-500">ไม่สามารถโหลดข้อมูลบุคลากรได้</td></tr>';
      if (countEl) countEl.textContent = 'เกิดข้อผิดพลาด';
      return;
    }

    if (data.staff.length === 0) {
      staffRolesCache = [];
      tbody.innerHTML = '<tr><td colspan="7" class="text-center py-6 text-gray-400">ยังไม่มีข้อมูลอาจารย์/บุคลากรในระบบ</td></tr>';
      if (countEl) countEl.textContent = '0 ท่าน';
      return;
    }

    staffRolesCache = data.staff.map((st: any) => ({
      id: Number(st.id),
      userId: st.userId,
      name: String(st.name || ''),
      email: String(st.email || ''),
      department: st.department ? String(st.department).trim() : null,
      isCourseAdmin: Boolean(st.isCourseAdmin),
      isAdvisor: Boolean(st.isAdvisor),
      isSupervisor: Boolean(st.isSupervisor),
      isStaff: Boolean(st.isStaff),
    }));

    (window as any).filterStaffRolesTable();
  } catch (err) {
    console.error('Load staff roles error:', err);
    tbody.innerHTML = '<tr><td colspan="7" class="text-center py-6 text-red-500">เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์</td></tr>';
    if (countEl) countEl.textContent = 'เกิดข้อผิดพลาด';
  }
};

window.closeStaffRolesModal = function() {
  const modal = document.getElementById('staff-roles-modal');
  if (modal) modal.style.display = 'none';
};

window.saveStaffRoleRow = async function(staffId: number) {
  (window as any).syncStaffInputToMemory(staffId);
  const cached = staffRolesCache.find(s => s.id === staffId);
  if (!cached) return;

  try {
    const res = await fetch(`/api/admin/staff/${staffId}/roles`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        department: cached.department,
        isAdvisor: cached.isAdvisor,
        isSupervisor: cached.isSupervisor,
        isCourseAdmin: cached.isCourseAdmin,
        isStaff: cached.isStaff,
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert(`✅ บันทึกสิทธิ์ของ ${data.staff?.name || cached.name || 'บุคลากร'} เรียบร้อยแล้ว`);
      await populateAdvisorFilter();
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'ไม่สามารถบันทึกได้'));
    }
  } catch (err) {
    console.error('Save staff role error:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

(window as any).saveAllStaffRoles = async function() {
  syncCurrentDomRowsToMemory();

  if (staffRolesCache.length === 0) {
    alert('ไม่มีข้อมูลบุคลากรให้บันทึก');
    return;
  }

  const saveBtns = document.querySelectorAll('#btn-save-all-staff, #btn-save-all-staff-footer');
  saveBtns.forEach(b => {
    (b as HTMLButtonElement).disabled = true;
    b.innerHTML = '<span class="material-icons" style="font-size:16px;">sync</span> กำลังบันทึก...';
  });

  try {
    const updates = staffRolesCache.map(st => ({
      id: st.id,
      department: st.department || null,
      isAdvisor: Boolean(st.isAdvisor),
      isSupervisor: Boolean(st.isSupervisor),
      isCourseAdmin: Boolean(st.isCourseAdmin),
      isStaff: Boolean(st.isStaff),
    }));

    const res = await fetch('/api/admin/staff/batch-roles', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    });

    const data = await res.json();
    if (data.success) {
      alert(`✅ ${data.message || 'บันทึกสิทธิ์บุคลากรทั้งหมดเรียบร้อยแล้ว'}`);
      await populateAdvisorFilter();
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'ไม่สามารถบันทึกข้อมูลได้'));
    }
  } catch (err) {
    console.error('Batch save staff roles error:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  } finally {
    saveBtns.forEach(b => {
      (b as HTMLButtonElement).disabled = false;
      b.innerHTML = '<span class="material-icons" style="font-size:16px;">save</span> <span>บันทึกทั้งหมด</span>';
    });
  }
};

// SUPER ADMIN (พี่จอม - เจ้าหน้าที่คณะ) COMMAND CENTER — 6 WORKSPACE MODULES
// =========================================================================
let superAdminData = {
  academicConfig: {
    currentAcademicYear: '2568',
    currentSemester: '2',
    defaultDocPrefix: 'อว 7316/',
    deanSignatory: 'ผู้ช่วยศาสตราจารย์ ดร.พรเทพ โรจนวสุ',
    deanPosition: 'คณบดีคณะเทคโนโลยีสารสนเทศและการสื่อสาร',
    signatureDataUrl: '',
  },
  trainingEvents: [],
  companyMasterData: [],
  pendingMasterCompaniesCount: 0,
  documentQueue: [],
  coopExportRows: [] as any[], // นิสิตสหกิจ (ใบสมัครที่ยังไม่จบ) สำหรับ Export Co-op 01
  companyGroups: [],
  archivedApplications: [],
  letterBatches: [] as any[],
};

type AdminWorkspace = 'overview' | 'training' | 'acceptance' | 'unlock' | 'events' | 'companies' | 'companysummary' | 'coopjobs' | 'documents' | 'regcheck' | 'coop' | 'checklist' | 'issues';

let currentWorkspace: AdminWorkspace = 'overview';

function renderAcademicSignaturePreview(signatureDataUrl) {
  const preview = document.getElementById('cfg-signature-preview') as HTMLImageElement | null;
  const emptyLabel = document.getElementById('cfg-signature-empty');
  const uploadButton = document.getElementById('cfg-signature-upload-button');
  const changeButton = document.getElementById('cfg-signature-change-button');
  const deleteButton = document.getElementById('cfg-signature-delete-button');
  if (!preview || !emptyLabel || !uploadButton || !changeButton || !deleteButton) return;

  const hasSignature = Boolean(signatureDataUrl);
  preview.src = hasSignature ? signatureDataUrl : '';
  preview.style.display = hasSignature ? 'block' : 'none';
  emptyLabel.style.display = hasSignature ? 'none' : 'inline';
  uploadButton.style.display = hasSignature ? 'none' : 'inline-flex';
  changeButton.style.display = hasSignature ? 'inline-flex' : 'none';
  deleteButton.style.display = hasSignature ? 'inline-flex' : 'none';
}

window.switchAdminWorkspace = function(wsKey: AdminWorkspace) {
  if (currentWorkspace === 'checklist' && wsKey !== 'checklist' && typeof (window as any).hasUnsavedChecklistChanges === 'function' && (window as any).hasUnsavedChecklistChanges()) {
    if (!window.confirm('คุณมีการแก้ไขเกณฑ์ Checklist ที่ยังไม่ได้กดบันทึก\nหากเปลี่ยนหน้า การแก้ไขที่ทำค้างไว้จะถูกยกเลิก ต้องการเปลี่ยนหน้าหรือไม่?')) {
      return;
    }
    if (typeof (window as any).discardChecklistDraftChanges === 'function') {
      (window as any).discardChecklistDraftChanges(true);
    }
  }
  currentWorkspace = wsKey;
  const workspaces: AdminWorkspace[] = ['overview', 'training', 'acceptance', 'unlock', 'events', 'companies', 'companysummary', 'coopjobs', 'documents', 'regcheck', 'coop', 'checklist', 'issues'];
  workspaces.forEach(k => {
    const panel = document.getElementById(`workspace-${k}`);
    const tabBtn = document.getElementById(`ws-tab-${k}`);
    if (panel) {
      panel.style.display = k === wsKey ? 'block' : 'none';
    }
    if (tabBtn) {
      tabBtn.setAttribute('aria-current', k === wsKey ? 'page' : 'false');
    }
  });
  if (wsKey === 'companies') {
    renderPendingCompaniesTable();
    renderCompanyMergeLogs();
  }
  // คิวตรวจชั่วโมงอบรมของอาจารย์ประจำวิชา (admin_training_queue.js · CR-043)
  if (wsKey === 'training' && window.loadTrainingQueue) window.loadTrainingQueue();
  // ผลตอบรับจากบริษัท (admin_course_acceptance.js · SCRUM-194)
  if (wsKey === 'acceptance' && window.loadCourseAcceptance) window.loadCourseAcceptance();
  // สรุปรายบริษัท (components/company_summary.js · CR-025) — อาจารย์ประจำวิชาเห็นเฉพาะสาขาตน (กรองที่ server)
  if (wsKey === 'companysummary' && (window as any).CompanySummary) {
    (window as any).CompanySummary.load('company-summary-root', '/api/admin/company-summary');
  }
  // โหลดข้อมูลรุ่นแยกจาก overview (ถ้า overview ล้ม หน้านี้ยังทำงาน/แสดง error ได้)
  if (wsKey === 'unlock' && window.loadCohorts) window.loadCohorts();
  // ประกาศสหกิจศึกษา (admin_coop_postings.js)
  if (wsKey === 'coopjobs' && window.loadCoopPostings) window.loadCoopPostings();
  // เรื่องที่นิสิตแจ้งปัญหา (admin_issue_reports.js)
  if (wsKey === 'issues' && window.loadIssueReports) window.loadIssueReports();
  if (wsKey === 'checklist') {
    if (typeof (window as any).hasUnsavedChecklistChanges === 'function' && (window as any).hasUnsavedChecklistChanges()) {
      return;
    }
    if (window.loadChecklistSettings) {
      window.loadChecklistSettings();
    }
  }
};

window.loadSuperAdminOverview = async function() {
  try {
    const res = await fetch('/api/admin/super-admin/overview');
    const data = await res.json();
    if (!data.success) return;

    superAdminData = data;

    // Update top tab badges
    const unlockedCount = data.internshipOverview?.openMajors ?? 0;
    const totalMajors = data.internshipOverview?.totalMajors ?? 8;
    const badgeUnlocked = document.getElementById('badge-unlocked-majors');
    if (badgeUnlocked) badgeUnlocked.textContent = `${unlockedCount}/${totalMajors} เปิด`;

    const badgeEvents = document.getElementById('badge-events-count');
    if (badgeEvents) badgeEvents.textContent = `${(data.trainingEvents || []).length} กิจกรรม`;

    const badgePendingComp = document.getElementById('badge-pending-companies');
    if (badgePendingComp) {
      const cnt = data.pendingMasterCompaniesCount || 0;
      badgePendingComp.textContent = `${cnt} รอยืนยัน`;
      badgePendingComp.style.background = cnt > 0 ? '#FEF3C7' : '#E2E8F0';
      badgePendingComp.style.color = cnt > 0 ? '#B45309' : '#475569';
      badgePendingComp.classList.toggle('has-work', cnt > 0); // แถบเมนูแบบย่อ: จุดสีเมื่อมีงานค้าง
    }
    if (currentWorkspace === 'companies') renderCompanyMergeLogs();

    // คิวงาน = บริษัทที่เจ้าหน้าที่ต้องทำตอนนี้ (ตรงกับปุ่ม "ต้องทำตอนนี้") — ไม่นับที่รอที่ปรึกษา / รอบริษัท / ติด UP23
    const docQueueCount = groupDocQueue(data.documentQueue || []).filter(g => window.DocQueueRules.groupInfo(g.items).bucket === 'ACTION').length;
    const badgeDocQueue = document.getElementById('badge-doc-queue');
    if (badgeDocQueue) {
      badgeDocQueue.textContent = `${docQueueCount} คิวงาน`;
      badgeDocQueue.style.background = docQueueCount > 0 ? '#FEF3C7' : '#E2E8F0';
      badgeDocQueue.style.color = docQueueCount > 0 ? '#B45309' : '#475569';
      badgeDocQueue.style.borderColor = docQueueCount > 0 ? '#FDE68A' : '#CBD5E1';
      badgeDocQueue.classList.toggle('has-work', docQueueCount > 0);
    }

    // Populate Academic Config inputs
    if (data.academicConfig) {
      const ayEl = document.getElementById('cfg-academic-year');
      const semEl = document.getElementById('cfg-semester');
      const prefEl = document.getElementById('cfg-doc-prefix');
      const deanEl = document.getElementById('cfg-dean-name');
      if (ayEl) ayEl.value = data.academicConfig.currentAcademicYear || '2568';
      if (semEl) semEl.value = data.academicConfig.currentSemester || '2';
      if (prefEl) prefEl.value = data.academicConfig.defaultDocPrefix || 'อว 7316/';
      const nextNoEl = document.getElementById('cfg-next-letter-no') as HTMLInputElement | null;
      if (nextNoEl) nextNoEl.value = nextNoEl.defaultValue = String(data.suggestedLetterNo?.no || '');
      if (deanEl) deanEl.value = data.academicConfig.deanSignatory || '';
      const deanPosEl = document.getElementById('cfg-dean-position') as HTMLTextAreaElement | null;
      if (deanPosEl) deanPosEl.value = data.academicConfig.deanPosition || '';
      const officePhoneEl = document.getElementById('cfg-office-phone') as HTMLInputElement | null;
      if (officePhoneEl) officePhoneEl.value = data.academicConfig.officePhone || '';
      renderCourseInstructorInputs(data.academicConfig.courseInstructors || {});
      renderAcademicSignaturePreview(data.academicConfig.signatureDataUrl || '');
    }

    // Set default date for new event if empty
    const evtDateEl = document.getElementById('evt-date');
    if (evtDateEl && !evtDateEl.value) {
      evtDateEl.value = new Date().toISOString().slice(0, 10);
    }

    window.loadCohorts();
    if (typeof window.initEventSessions === "function") window.initEventSessions();
    renderEventsDropdownAndCheckins();
    renderPendingCompaniesTable();
    renderMasterCompanyTable();
    renderCompanyGroups();
    window.LetterRounds.render(data.letterRounds, data.documentQueue);
    renderDocumentQueueTable();
    renderArchiveHistoryTable();
    renderCoop01PreviewTable();
  } catch (err) {
    console.error('loadSuperAdminOverview error:', err);
  }
};

window.uploadAcademicSignature = async function(event) {
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  const isPng = file.name.toLowerCase().endsWith('.png') && file.type === 'image/png';
  const isJpeg = /\.(jpe?g)$/i.test(file.name) && file.type === 'image/jpeg';
  if (!isPng && !isJpeg) {
    alert('รองรับเฉพาะไฟล์ PNG, JPG หรือ JPEG');
    input.value = '';
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    alert('ไฟล์ลายเซ็นต้องมีขนาดไม่เกิน 2 MB');
    input.value = '';
    return;
  }

  const formData = new FormData();
  formData.append('signature', file);
  try {
    const res = await fetch('/api/admin/super-admin/academic-config/signature', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      alert('อัปโหลดลายเซ็นไม่สำเร็จ: ' + (data.message || 'กรุณาลองใหม่'));
      return;
    }

    superAdminData.academicConfig.signatureDataUrl = data.signatureDataUrl;
    renderAcademicSignaturePreview(data.signatureDataUrl);
    alert('อัปโหลดลายเซ็นเรียบร้อยแล้ว');
  } catch (err) {
    console.error('Failed to upload academic signature:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  } finally {
    input.value = '';
  }
};

window.deleteAcademicSignature = async function(event) {
  event.stopPropagation();
  if (!window.confirm('ยืนยันลบลายเซ็นออกจากระบบหรือไม่?')) return;

  try {
    const res = await fetch('/api/admin/super-admin/academic-config/signature', { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.success) {
      alert('ลบลายเซ็นไม่สำเร็จ: ' + (data.message || 'กรุณาลองใหม่'));
      return;
    }

    superAdminData.academicConfig.signatureDataUrl = '';
    renderAcademicSignaturePreview('');
    alert('ลบลายเซ็นเรียบร้อยแล้ว');
  } catch (err) {
    console.error('Failed to delete academic signature:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// อาจารย์รายวิชาฝึกงานแต่ละสาขา (key = รหัสสาขา เช่น "SE") — ชื่อ/เบอร์ไปอยู่ในหนังสือขอความอนุเคราะห์
// อีเมลไปอยู่ในแบบตอบรับเปล่า ("หรือ ส่งเอกสารมาที่ Email : ...") — src/utils/acceptanceForm.ts
function renderCourseInstructorInputs(map: Record<string, { name?: string; phone?: string; email?: string }>) {
  const box = document.getElementById('cfg-course-instructors');
  if (!box) return;
  // การ์ดต่อสาขา: หัวการ์ด (รหัส + ชื่อสาขา + สถานะกรอก) / ช่องชื่ออาจารย์ / ช่องเบอร์โทร / ช่องอีเมล
  box.innerHTML = getIctMajors().map(m => {
    const v = map[m.code] || {};
    const filled = Boolean((v.name || '').trim());
    return `
      <div class="ci-card${filled ? ' is-filled' : ''}" data-major-code="${escapeHtmlText(m.code)}">
        <div class="ci-head">
          <span class="ci-code">${escapeHtmlText(m.code)}</span>
          <span class="ci-major" title="${escapeHtmlText(m.fullName)}">${escapeHtmlText(m.name)}</span>
          <span class="ci-state" aria-hidden="true"><span class="material-icons">${filled ? 'check_circle' : 'radio_button_unchecked'}</span></span>
        </div>
        <label class="ci-field">
          <span class="material-icons" aria-hidden="true">person</span>
          <input type="text" class="cfg-ci-name" maxlength="200" placeholder="ชื่ออาจารย์รายวิชา" aria-label="ชื่ออาจารย์รายวิชา สาขา${escapeHtmlText(m.name)}" value="${escapeHtmlText(v.name || '')}" />
        </label>
        <label class="ci-field">
          <span class="material-icons" aria-hidden="true">call</span>
          <input type="tel" class="cfg-ci-phone" maxlength="50" placeholder="เบอร์โทร" aria-label="เบอร์โทร สาขา${escapeHtmlText(m.name)}" value="${escapeHtmlText(v.phone || '')}" />
        </label>
        <label class="ci-field" title="พิมพ์ในแบบตอบรับเปล่าของนิสิตสาขานี้">
          <span class="material-icons" aria-hidden="true">mail</span>
          <input type="email" class="cfg-ci-email" maxlength="120" placeholder="อีเมลรับแบบตอบรับ" aria-label="อีเมลรับแบบตอบรับ สาขา${escapeHtmlText(m.name)}" value="${escapeHtmlText(v.email || '')}" />
        </label>
      </div>`;
  }).join('');
  updateCourseInstructorCount();
  // สถานะ "กรอกแล้ว" อัปเดตตามที่พิมพ์
  box.querySelectorAll<HTMLInputElement>('.cfg-ci-name').forEach(input => {
    input.addEventListener('input', () => {
      const card = input.closest('.ci-card');
      const on = Boolean(input.value.trim());
      card?.classList.toggle('is-filled', on);
      const icon = card?.querySelector('.ci-state .material-icons');
      if (icon) icon.textContent = on ? 'check_circle' : 'radio_button_unchecked';
      updateCourseInstructorCount();
    });
  });
}

// "กรอกแล้ว x/y สาขา" ที่หัวส่วนอาจารย์รายวิชา
function updateCourseInstructorCount() {
  const el = document.getElementById('cfg-course-instructors-count');
  if (!el) return;
  const cards = document.querySelectorAll('#cfg-course-instructors .ci-card');
  const filled = document.querySelectorAll('#cfg-course-instructors .ci-card.is-filled').length;
  el.textContent = `กรอกแล้ว ${filled}/${cards.length} สาขา`;
  el.classList.toggle('is-complete', cards.length > 0 && filled === cards.length);
}

function collectCourseInstructorInputs(): Record<string, { name: string; phone: string; email: string }> {
  const out: Record<string, { name: string; phone: string; email: string }> = {};
  document.querySelectorAll<HTMLElement>('#cfg-course-instructors [data-major-code]').forEach(row => {
    const code = row.dataset.majorCode || '';
    const name = (row.querySelector('.cfg-ci-name') as HTMLInputElement | null)?.value.trim() || '';
    const phone = (row.querySelector('.cfg-ci-phone') as HTMLInputElement | null)?.value.trim() || '';
    const email = (row.querySelector('.cfg-ci-email') as HTMLInputElement | null)?.value.trim() || '';
    if (code && (name || phone || email)) out[code] = { name, phone, email };
  });
  return out;
}

// =========================================================================
// WORKSPACE 2: รอบปีการศึกษา & การปลดล็อก (Unlock) แยกตาม 8 สาขาวิชา
// =========================================================================
window.saveAcademicConfig = async function() {
  const currentAcademicYear = document.getElementById('cfg-academic-year')?.value || '2568';
  const currentSemester = document.getElementById('cfg-semester')?.value || '2';
  const defaultDocPrefix = document.getElementById('cfg-doc-prefix')?.value || 'อว 7316/';
  const nextNoEl = document.getElementById('cfg-next-letter-no') as HTMLInputElement | null;
  const deanSignatory = document.getElementById('cfg-dean-name')?.value || '';
  const deanPosition = (document.getElementById('cfg-dean-position') as HTMLTextAreaElement | null)?.value || '';
  const officePhone = (document.getElementById('cfg-office-phone') as HTMLInputElement | null)?.value || '';
  // ช่องอาจารย์รายวิชายังไม่ถูกสร้าง (โหลด overview ไม่สำเร็จ) → ไม่ส่ง กันค่าที่บันทึกไว้ถูกล้าง
  const ciRendered = document.querySelector('#cfg-course-instructors [data-major-code]');
  const courseInstructors = ciRendered ? collectCourseInstructorInputs() : undefined;

  try {
    const res = await fetch('/api/admin/super-admin/academic-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentAcademicYear,
        currentSemester,
        defaultDocPrefix,
        // ส่งเฉพาะเมื่อเจ้าหน้าที่แก้เลขเอง (ไม่งั้นเลขที่ระบบเสนอจะถูกบันทึกทับโดยไม่ตั้งใจ)
        nextLetterNo: nextNoEl && nextNoEl.value.trim() !== nextNoEl.defaultValue ? nextNoEl.value.trim() : undefined,
        deanSignatory,
        deanPosition: ciRendered ? deanPosition : undefined,
        officePhone: ciRendered ? officePhone : undefined,
        courseInstructors,
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert('✅ ' + data.message);
      await window.loadSuperAdminOverview();
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'ไม่สามารถบันทึกได้'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// =========================================================================
// WORKSPACE 2: รุ่น (Cohort) → สาขา → รอบออกฝึก (Internship Window)
// ข้อมูลจาก PostgreSQL ผ่าน /api/admin/super-admin/cohorts
// =========================================================================
let cohortsData: any[] = [];
let selectedCohortId: number | null = null;
let cohortsCurrentAcademicYear = 0; // ปีการศึกษาปัจจุบันตามเวลาไทย (จากเซิร์ฟเวอร์) ใช้เป็นค่าเริ่มต้นตอนปิดรุ่น
const expandedCohortMajors = new Set<string>();
const selectedBatchMajors = new Set<string>();
const dirtyWindowIds = new Set<number>(); // รอบที่แก้ในตารางแล้วยังไม่กดบันทึก

// สีบอกสถานะรอบ (ใช้ทั้งป้ายรอบในแถวสาขา และป้ายสถานะในตารางที่กางออก)
// ล็อก = เทา เพราะเป็นสถานะปกติของรอบที่ยังไม่ถึงคิว (ถ้าเป็นสีแดง ทั้งหน้าจะแดงไปหมด) · เขียว = เปิดยื่น ให้เด่นที่สุด
const WINDOW_STATUS_STYLE: Record<string, { bg: string; color: string; border: string; icon: string; short: string }> = {
  LOCKED: { bg: '#F1F5F9', color: '#475569', border: '#CBD5E1', icon: 'lock', short: 'ล็อก' },
  NOT_YET_OPEN: { bg: '#FEF3C7', color: '#92400E', border: '#FCD34D', icon: 'schedule', short: 'รอเปิด' },
  OPEN: { bg: '#DCFCE7', color: '#166534', border: '#86EFAC', icon: 'lock_open', short: 'เปิดยื่น' },
  EXTENDED: { bg: '#E0F2FE', color: '#075985', border: '#7DD3FC', icon: 'more_time', short: 'เปิดต่อพิเศษ' },
  EXPIRED: { bg: '#FFFFFF', color: '#64748B', border: '#CBD5E1', icon: 'event_busy', short: 'หมดเวลา' },
  COMPLETED: { bg: '#EDE9FE', color: '#5B21B6', border: '#C4B5FD', icon: 'task_alt', short: 'จบรอบ' },
};

/** ป้ายรอบในแถวสาขา เช่น "● 1/2569 จบรอบ" (กว้างพอดีข้อความ) */
function windowStatusChip(w: any) {
  const st = WINDOW_STATUS_STYLE[w.status] || WINDOW_STATUS_STYLE.LOCKED;
  const summer = w.termType === 'SUMMER' ? ' Summer' : '';
  return `<span class="cw-chip" style="background:${st.bg}; color:${st.color}; border-color:${st.border};" title="${escapeHtmlText(`${w.term}${summer}: ${w.statusLabel}`)}">
    <i aria-hidden="true"></i><b>${escapeHtmlText(w.term)}${summer}</b>${st.short}
  </span>`;
}

// ===== เมนู ⋮ แบบลอย (position:fixed) — ไม่โดนการ์ด/ตารางตัดขอบ · ปิดเมื่อคลิกข้างนอก / Esc / เลื่อนหน้า =====
type CwMenuItem = { icon: string; label: string; danger?: boolean; separatorBefore?: boolean; run: () => void };
let cwMenuCleanup: (() => void) | null = null;

function closeCwMenu() {
  const cleanup = cwMenuCleanup;
  cwMenuCleanup = null;
  if (cleanup) cleanup();
}

function openCwMenu(anchor: HTMLElement, items: CwMenuItem[]) {
  const reopenSame = anchor.getAttribute('aria-expanded') === 'true';
  closeCwMenu();
  if (reopenSame || items.length === 0) return; // กดปุ่มเดิมซ้ำ = ปิด

  const menu = document.createElement('div');
  menu.className = 'cw-menu';
  menu.setAttribute('role', 'menu');
  items.forEach(item => {
    if (item.separatorBefore) {
      const sep = document.createElement('div');
      sep.className = 'cw-menu-sep';
      sep.setAttribute('role', 'separator');
      menu.appendChild(sep);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cw-menu-item${item.danger ? ' is-danger' : ''}`;
    btn.setAttribute('role', 'menuitem');
    const icon = document.createElement('span');
    icon.className = 'material-icons';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = item.icon;
    const label = document.createElement('span');
    label.textContent = item.label;
    btn.append(icon, label);
    btn.addEventListener('click', () => {
      closeCwMenu();
      item.run();
    });
    menu.appendChild(btn);
  });
  document.body.appendChild(menu);

  // วางใต้ปุ่ม ชิดขวา · ถ้าล้นจอด้านล่างให้เปิดขึ้นด้านบน
  // หน้าเว็บตั้ง html { zoom: 0.8 } (modern-ict.css) -> ค่า left/top ที่ใส่จะถูกย่อตาม zoom
  // จึงวัดอัตราส่วนจริงก่อน: วางที่ left:100px แล้วดูว่าไปโผล่ที่กี่ px บนจอ
  menu.style.left = '100px';
  menu.style.top = '0px';
  const probe = menu.getBoundingClientRect();
  const scale = probe.left > 0 ? probe.left / 100 : 1;
  const r = anchor.getBoundingClientRect();
  const left = Math.max(8, Math.min(r.right - probe.width, window.innerWidth - probe.width - 8));
  let top = r.bottom + 6;
  if (top + probe.height > window.innerHeight - 8) top = Math.max(8, r.top - probe.height - 6);
  menu.style.left = `${left / scale}px`;
  menu.style.top = `${top / scale}px`;
  anchor.setAttribute('aria-expanded', 'true');

  const buttons = () => Array.from(menu.querySelectorAll<HTMLButtonElement>('.cw-menu-item'));
  const onPointer = (e: Event) => {
    const t = e.target as Node;
    if (!menu.contains(t) && !anchor.contains(t)) closeCwMenu();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeCwMenu();
      anchor.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const list = buttons();
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
      list[next]?.focus();
    }
  };
  const onViewport = () => closeCwMenu();
  document.addEventListener('mousedown', onPointer, true);
  document.addEventListener('keydown', onKey);
  window.addEventListener('scroll', onViewport, true);
  window.addEventListener('resize', onViewport);
  cwMenuCleanup = () => {
    menu.remove();
    anchor.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', onPointer, true);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('scroll', onViewport, true);
    window.removeEventListener('resize', onViewport);
  };
  buttons()[0]?.focus();
}

function windowStatusBadge(w: any) {
  const st = WINDOW_STATUS_STYLE[w.status] || WINDOW_STATUS_STYLE.LOCKED;
  return `<span style="display:inline-flex; align-items:center; gap:4px; background:${st.bg}; color:${st.color}; border:1px solid ${st.border}; padding:3px 9px; border-radius:999px; font-size:11.5px; font-weight:700; white-space:nowrap;">
    <span class="material-icons" style="font-size:14px;">${st.icon}</span>${escapeHtmlText(w.statusLabel)}
  </span>`;
}

function getSelectedCohort() {
  return cohortsData.find(c => c.id === selectedCohortId) || null;
}

async function cohortApi(url: string, method: string, body?: any) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ success: false, message: 'เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง' }));
  if (!data.success) alert('เกิดข้อผิดพลาด: ' + (data.message || 'ทำรายการไม่สำเร็จ'));
  return data;
}

function showCohortLoadError(message: string) {
  const majorsEl = document.getElementById('cohort-majors');
  if (!majorsEl) return;
  majorsEl.innerHTML = `
    <div style="padding:16px; text-align:center; color:#991B1B; background:#FEF2F2; border:1px solid #FECACA; border-radius:12px; font-size:12.5px;">
      โหลดข้อมูลรุ่นไม่สำเร็จ: ${escapeHtmlText(message)}
      <div style="margin-top:8px;">
        <button type="button" onclick="window.loadCohorts()" style="background:#FFFFFF; border:1px solid #FCA5A5; color:#991B1B; border-radius:8px; padding:5px 12px; font-size:12px; font-weight:700; cursor:pointer;">ลองใหม่</button>
      </div>
    </div>`;
}

window.loadCohorts = async function() {
  try {
    const res = await fetch('/api/admin/super-admin/cohorts');
    const data = await res.json().catch(() => ({ success: false, message: `เซิร์ฟเวอร์ตอบกลับ HTTP ${res.status}` }));
    if (!data.success) {
      showCohortLoadError(data.message || `HTTP ${res.status}`);
      return;
    }
    cohortsData = data.cohorts || [];
    cohortsCurrentAcademicYear = Number(data.currentAcademicYear) || 0;
    if (!selectedCohortId || !cohortsData.some(c => c.id === selectedCohortId)) {
      const firstActive = cohortsData.find(c => c.status === 'ACTIVE');
      selectedCohortId = (firstActive || cohortsData[0] || {}).id || null;
    }
    renderCohortWorkspace();
  } catch (err) {
    console.error('loadCohorts error:', err);
    showCohortLoadError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
  }
};

window.selectCohort = function(id) {
  if (!id) return;
  selectedCohortId = Number(id);
  selectedBatchMajors.clear();
  renderCohortWorkspace();
};

function renderCohortWorkspace() {
  const tabsEl = document.getElementById('cohort-tabs');
  const archivedEl = document.getElementById('cohort-archived-select') as HTMLSelectElement | null;
  const actionsEl = document.getElementById('cohort-header-actions');
  const majorsEl = document.getElementById('cohort-majors');
  if (!tabsEl || !majorsEl) return;
  closeCwMenu(); // ปุ่มที่เมนูเกาะอยู่กำลังจะถูกวาดใหม่
  dirtyWindowIds.clear(); // วาดใหม่ทั้งหมดจากข้อมูลล่าสุด -> ไม่มีแถวที่ค้างแก้

  const active = cohortsData.filter(c => c.status === 'ACTIVE');
  // ประวัติ: เรียงปีการศึกษาที่จบกระบวนการล่าสุดก่อน แล้วตามรหัสรุ่น
  const archived = cohortsData
    .filter(c => c.status === 'ARCHIVED')
    .sort((a, b) => (Number(b.archivedAcademicYear) || 0) - (Number(a.archivedAcademicYear) || 0) || Number(b.code) - Number(a.code));
  const cohort = getSelectedCohort();
  const isArchived = cohort?.status === 'ARCHIVED';

  tabsEl.innerHTML = active.map(c => {
    const on = c.id === selectedCohortId;
    const open = cohortOpenMajorCount(c);
    return `<button type="button" class="cw-tab${on ? ' is-active' : ''}" onclick="window.selectCohort(${c.id})" aria-pressed="${on}">
      รหัส ${escapeHtmlText(c.code)}${c.classYear ? ` <span class="cw-tab-meta">· ปี ${c.classYear}</span>` : ''}
      ${open > 0 ? `<span class="cw-tab-open" title="สาขาที่มีรอบเปิดยื่นอยู่ในรุ่นนี้">เปิด ${open} สาขา</span>` : ''}
    </button>`;
  }).join('') || '<span class="cw-empty" style="padding:6px 0;">ยังไม่มีรุ่นที่ใช้งาน</span>';

  if (archivedEl) {
    archivedEl.innerHTML = `<option value="">${archived.length ? `ประวัติรุ่นที่ปิดแล้ว (${archived.length})...` : 'ยังไม่มีรุ่นที่ปิด'}</option>` +
      archived.map(c => `<option value="${c.id}">${escapeHtmlText(cohortHistoryLabel(c))}</option>`).join('');
    archivedEl.value = isArchived ? String(cohort.id) : '';
  }

  if (actionsEl) {
    actionsEl.innerHTML = !cohort ? '' : isArchived
      ? `<button type="button" class="cw-btn cw-hbtn-primary" onclick="window.restoreCohort(${cohort.id})">
          <span class="material-icons" aria-hidden="true">unarchive</span> เปิดใช้งานรุ่นนี้อีกครั้ง
        </button>`
      : `
        <button type="button" class="cw-btn cw-hbtn-primary" onclick="window.bulkCohortWindows('UNLOCK_ALL')">
          <span class="material-icons" aria-hidden="true">lock_open</span> ปลดล็อกทุกรอบ
        </button>
        <button type="button" class="cw-btn cw-hbtn-icon" onclick="window.openCohortHeaderMenu(this)" aria-haspopup="menu" aria-expanded="false" aria-label="คำสั่งอื่นของรุ่นนี้" title="คำสั่งอื่นของรุ่นนี้">
          <span class="material-icons" aria-hidden="true">more_vert</span>
        </button>`;
  }

  // แถวหัวรายการ: รุ่นที่ปิดแล้วไม่มีช่องติ๊ก (อ่านอย่างเดียว)
  const listHead = document.getElementById('cohort-list-head');
  if (listHead) {
    listHead.style.display = cohort ? '' : 'none';
    listHead.classList.toggle('is-readonly', Boolean(isArchived));
  }
  if (isArchived) selectedBatchMajors.clear();
  const archivedNoteEl = document.getElementById('cohort-archived-note');

  if (!cohort) {
    if (archivedNoteEl) archivedNoteEl.innerHTML = '';
    majorsEl.innerHTML = '<div class="cw-empty">ยังไม่มีรุ่นในระบบ — กด "เพิ่มรุ่น" เพื่อเริ่มต้น</div>';
    updateCohortSelectedCount();
    return;
  }

  if (archivedNoteEl) archivedNoteEl.innerHTML = isArchived
    ? `<div class="cw-archived-banner">
        <span class="material-icons" aria-hidden="true">inventory_2</span>
        <span style="flex:1; min-width:220px;">
          <strong>${escapeHtmlText(cohortHistoryLabel(cohort))}</strong>
          — ปิดเมื่อ ${cohort.archivedAt ? new Date(cohort.archivedAt).toLocaleDateString('th-TH') : '-'}${cohort.archivedBy ? ` โดย ${escapeHtmlText(cohort.archivedBy)}` : ''} · แสดงแบบอ่านอย่างเดียว
        </span>
        <button type="button" class="cw-btn cw-btn-outline" onclick="window.openCohortArchiveModal(${cohort.id}, 'EDIT_YEAR')">
          <span class="material-icons" aria-hidden="true">edit_calendar</span> แก้ปีการศึกษา
        </button>
      </div>`
    : '';

  majorsEl.innerHTML = cohort.majors.map(m => renderCohortMajorRow(cohort, m, isArchived)).join('');
  updateCohortSelectedCount();
}

/** จำนวนสาขาในรุ่นที่มีรอบเปิดยื่นอยู่ (เปิดยื่น / เปิดต่อพิเศษ) */
function cohortOpenMajorCount(cohort: any) {
  return (cohort?.majors || []).filter((m: any) =>
    (m.windows || []).some((w: any) => w.status === 'OPEN' || w.status === 'EXTENDED')
  ).length;
}

function renderCohortMajorRow(cohort: any, m: any, readOnly: boolean) {
  const key = `${cohort.id}:${m.code}`;
  const isOpen = expandedCohortMajors.has(key);
  const windows = [...(m.windows || [])].sort((a, b) => cohortTermKey(a.term) - cohortTermKey(b.term));
  const chips = windows.length === 0
    ? '<span class="cw-chip cw-chip--none">ยังไม่มีรอบออกฝึก</span>'
    : windows.map(windowStatusChip).join('');
  const panelId = `cohort-panel-${cohort.id}-${m.code}`;

  return `
    <div id="cohort-major-${cohort.id}-${m.code}" class="cw-major${isOpen ? ' is-open' : ''}">
      <div class="cw-row cw-grid" onclick="window.toggleCohortMajor('${key}')">
        <label class="cw-check-cell" onclick="event.stopPropagation()">${readOnly ? '' : `<input type="checkbox" class="cw-check" data-major="${m.code}" ${selectedBatchMajors.has(m.code) ? 'checked' : ''} onchange="window.toggleBatchMajor('${m.code}', this.checked)" aria-label="เลือกสาขา ${m.code}" />`}</label>
        <button type="button" class="cw-name" aria-expanded="${isOpen}" aria-controls="${panelId}" title="${escapeHtmlText(m.fullName || m.name)}">
          <span class="material-icons cw-caret" aria-hidden="true">chevron_right</span>
          <span class="cw-code">${m.code}</span>
          <span class="cw-major-name">${escapeHtmlText(m.name || m.fullName)}</span>
        </button>
        <span class="cw-count${m.studentCount ? '' : ' is-zero'}"><b>${m.studentCount}</b> คน</span>
        <div class="cw-sched">
          <div><span>เตรียม</span>${escapeHtmlText(m.prepSchedule)}</div>
          <div><span>ออกฝึก</span>${escapeHtmlText(m.internSchedule)}</div>
        </div>
        <span class="cw-chips">${chips}</span>
      </div>
      ${isOpen ? `<div id="${panelId}" class="cw-panel">${renderCohortMajorWindows(cohort, m, readOnly)}</div>` : ''}
    </div>
  `;
}

/** ปุ่มหลักของรอบ (มีได้ปุ่มเดียว) ตามสถานะ — ที่เหลืออยู่ในเมนู ⋮ */
function windowPrimaryAction(w: any) {
  if (w.status === 'COMPLETED') return '';
  if (w.status === 'EXPIRED') {
    return `<button type="button" class="cw-btn cw-btn-outline" onclick="window.patchWindow(${w.id}, { extendedOpen: true })" title="พ้นวันปิดยื่นแล้ว — เปิดให้ยื่นต่อเป็นกรณีพิเศษ">
      <span class="material-icons" aria-hidden="true">more_time</span> เปิดต่อพิเศษ</button>`;
  }
  return w.isUnlocked
    ? `<button type="button" class="cw-btn cw-btn-outline" onclick="window.patchWindow(${w.id}, { isUnlocked: false })">
        <span class="material-icons" aria-hidden="true">lock</span> ล็อก</button>`
    : `<button type="button" class="cw-btn cw-btn-success" onclick="window.patchWindow(${w.id}, { isUnlocked: true })">
        <span class="material-icons" aria-hidden="true">lock_open</span> ปลดล็อก</button>`;
}

// กล่อง "Deadline รายขั้นตอน" พับไว้เป็นค่าเริ่มต้น — จำรอบที่เปิดไว้ ไม่ให้พับเองหลังบันทึก/โหลดตารางใหม่
const openDeadlineWindowIds = new Set<number>();
window.rememberDeadlineToggle = function(id: number, open: boolean) {
  if (open) openDeadlineWindowIds.add(id);
  else openDeadlineWindowIds.delete(id);
};

function renderCohortMajorWindows(cohort: any, m: any, readOnly: boolean) {
  const dis = readOnly ? 'disabled' : '';
  const windows = [...(m.windows || [])].sort((a, b) => cohortTermKey(a.term) - cohortTermKey(b.term));
  const rows = windows.map(w => {
    const p = `win-${w.id}`;
    // แก้ช่องไหนก็ตาม -> แถวเป็นสีเหลือง + ปุ่ม "บันทึก" โผล่
    const onEdit = readOnly ? '' : `oninput="window.markWindowDirty(${w.id})"`;
    // วันสุดท้ายที่นิสิตส่งเองได้: ชั่วโมงอบรม (SCRUM-167) + แบบตอบรับ (SCRUM-191) — เลยแล้วล็อกทั้งคู่
    // วันออกหนังสือตั้งที่การ์ด "รอบส่งหนังสือ" (SCRUM-140) · ไม่มีวันสัมภาษณ์ (บริษัทกำหนดเอง)
    // หัวกล่อง (ตอนพับ): บอกวันที่ตั้งไว้เลย ไม่ต้องกางดู
    const dlChip = (name: string, value: string) => !value ? '' :
      `<span class="cw-dl-lock-chip"><span class="material-icons" aria-hidden="true">lock</span>${name} ${escapeHtmlText(new Date(value + 'T00:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }))}</span>`;
    const lockRow = (key: string, name: string, value: string, hint: string) =>
      `<label class="cw-dl-row cw-dl-row--lock" title="${hint} · ว่าง = ไม่ล็อก"><span class="cw-dl-step cw-dl-step--lock"><span class="material-icons" aria-hidden="true">lock</span></span><span class="cw-dl-name">${name}</span><input type="date" id="${p}-dl-${key}" value="${value || ''}" ${dis} ${onEdit} class="input-field" /></label>`;
    const actions = readOnly ? '' : `
      <div class="cw-actions">
        <span class="cw-dirty-note">ยังไม่บันทึก</span>
        <button type="button" class="cw-btn cw-btn-primary cw-save" onclick="window.saveWindowRow(${w.id})">
          <span class="material-icons" aria-hidden="true">save</span> บันทึก</button>
        ${windowPrimaryAction(w)}
        <button type="button" class="cw-btn cw-btn-icon" onclick="window.openWindowRowMenu(this, ${w.id})" aria-haspopup="menu" aria-expanded="false" aria-label="คำสั่งอื่นของรอบ ${escapeHtmlText(w.term)}" title="คำสั่งอื่น">
          <span class="material-icons" aria-hidden="true">more_vert</span>
        </button>
      </div>`;

    return `
      <tr id="${p}-row">
        <td>
          <input type="text" id="${p}-term" value="${escapeHtmlText(w.term)}" ${dis} ${onEdit} class="input-field" style="width:85px; padding:5px 8px !important; font-size:12px; font-weight:700;" />
        </td>
        <td>
          <div style="display:flex; align-items:center; gap:4px; font-size:11.5px; flex-wrap:wrap;">
            <input type="date" id="${p}-open" value="${w.openDate}" ${dis} ${onEdit} class="input-field" style="width:auto; padding:4px 6px !important; font-size:11.5px;" />
            <span>ถึง</span>
            <input type="date" id="${p}-close" value="${w.closeDate}" ${dis} ${onEdit} class="input-field" style="width:auto; padding:4px 6px !important; font-size:11.5px;" />
          </div>
          <input type="text" id="${p}-note" value="${escapeHtmlText(w.note)}" ${dis} ${onEdit} placeholder="หมายเหตุแจ้งนิสิต..." class="input-field" style="margin-top:4px; width:100%; box-sizing:border-box; padding:4px 8px !important; font-size:11.5px;" />
          <details class="cw-deadlines" ${openDeadlineWindowIds.has(w.id) ? 'open' : ''} ontoggle="window.rememberDeadlineToggle(${w.id}, this.open)"
            title="เลยวันที่ตั้งไว้ นิสิตส่งเองไม่ได้ ระบบบอกให้ติดต่อห้องสำนักงาน (วันสุดท้ายยื่น Checklist = วันปิดยื่น)">
            <summary class="cw-deadlines-title">
              <span class="material-icons" aria-hidden="true">event_note</span><span>วันสุดท้ายที่นิสิตส่งเองได้</span>
              ${dlChip('ชั่วโมง', w.trainingDeadline) + dlChip('แบบตอบรับ', w.acceptanceDeadline) || '<span class="cw-deadlines-count is-empty">ยังไม่ตั้ง</span>'}
              <span class="material-icons cw-deadlines-caret" aria-hidden="true">expand_more</span>
            </summary>
            <div class="cw-dl-body">
              ${lockRow('training', 'ยื่นชั่วโมงอบรม', w.trainingDeadline, 'เลยวันนี้นิสิตยื่นหรือแก้ชั่วโมงเองไม่ได้ เจ้าหน้าที่และอาจารย์ยังเพิ่มให้ได้')}
              ${lockRow('acceptance', 'ส่งแบบตอบรับจากบริษัท', w.acceptanceDeadline, 'เลยวันนี้นิสิตส่งแบบตอบรับเองไม่ได้ เจ้าหน้าที่กรอกแทนได้')}
              <div class="cw-dl-note">วันออกหนังสือขอความอนุเคราะห์และหนังสือส่งตัว ตั้งที่ <a href="/admin-dashboard?ws=documents">รอบส่งหนังสือ</a></div>
            </div>
          </details>
        </td>
        <td>
          <div style="display:flex; align-items:center; gap:4px; font-size:11.5px; flex-wrap:wrap;">
            <input type="date" id="${p}-start" value="${w.internStartDate || ''}" ${dis} ${onEdit} title="วันเริ่มฝึก" class="input-field" style="width:auto; padding:4px 6px !important; font-size:11.5px;" />
            <span>ถึง</span>
            <input type="date" id="${p}-end" value="${w.internEndDate}" ${dis} ${onEdit} title="วันสิ้นสุดการฝึก" class="input-field" style="width:auto; padding:4px 6px !important; font-size:11.5px;" />
          </div>
          <div style="font-size:10.5px; color:#94A3B8; margin-top:3px;">เลือกรอบนี้แล้ว ${w.studentCount} คน</div>
        </td>
        <td>${windowStatusBadge(w)}</td>
        <td>${actions}</td>
      </tr>`;
  }).join('');

  const addRow = readOnly ? '' : `
    <tr>
      <td colspan="5">
        <button type="button" class="cw-btn cw-btn-dashed" onclick="window.addWindowForMajor(${cohort.id}, '${m.code}')">
          <span class="material-icons" aria-hidden="true">add</span> เพิ่มรอบออกฝึกให้สาขานี้
        </button>
      </td>
    </tr>`;

  return `
    <div class="table-responsive">
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:15%;">รอบเทอม / ประเภท</th>
            <th style="width:26%;">ช่วงเปิดยื่นบริษัท</th>
            <th style="width:23%;">ช่วงฝึก (เริ่ม – สิ้นสุด)</th>
            <th style="width:13%;">สถานะ</th>
            <th style="width:23%; text-align:right;">จัดการ</th>
          </tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="5" style="text-align:center; color:#94A3B8; font-size:12px; padding:12px;">ยังไม่มีรอบออกฝึก</td></tr>'}
          ${addRow}
        </tbody>
      </table>
    </div>`;
}

// กาง/พับสาขา: วาดใหม่เฉพาะสาขานั้น — สาขาอื่นที่กำลังแก้อยู่ไม่หาย
window.toggleCohortMajor = function(key: string) {
  const [cohortId, code] = key.split(':');
  const cohort = cohortsData.find(c => String(c.id) === cohortId);
  const major = cohort?.majors?.find((m: any) => m.code === code);
  if (expandedCohortMajors.has(key)) {
    const unsaved = (major?.windows || []).filter((w: any) => dirtyWindowIds.has(w.id));
    if (unsaved.length && !confirm(`รอบ ${unsaved.map((w: any) => w.term).join(', ')} ของสาขา ${code} ยังไม่ได้บันทึก\nถ้าพับสาขานี้ สิ่งที่แก้จะหายไป — ต้องการพับหรือไม่?`)) return;
    unsaved.forEach((w: any) => dirtyWindowIds.delete(w.id));
    expandedCohortMajors.delete(key);
  } else {
    expandedCohortMajors.add(key);
  }
  const el = document.getElementById(`cohort-major-${cohortId}-${code}`);
  if (!cohort || !major || !el) {
    renderCohortWorkspace();
    return;
  }
  closeCwMenu();
  el.outerHTML = renderCohortMajorRow(cohort, major, cohort.status === 'ARCHIVED');
};

window.toggleBatchMajor = function(code: string, checked: boolean) {
  if (checked) selectedBatchMajors.add(code);
  else selectedBatchMajors.delete(code);
  updateCohortSelectedCount();
};

// ติ๊ก/ล้าง ทุกสาขาของรุ่นที่เลือก (ช่องติ๊กบนแถวหัวรายการ / ปุ่ม "ล้างการเลือก")
window.toggleAllBatchMajors = function(checked: boolean) {
  const cohort = getSelectedCohort();
  if (!cohort || cohort.status === 'ARCHIVED') return;
  selectedBatchMajors.clear();
  if (checked) (cohort.majors || []).forEach(m => selectedBatchMajors.add(m.code));
  document.querySelectorAll<HTMLInputElement>('#cohort-majors .cw-check[data-major]').forEach(cb => {
    cb.checked = selectedBatchMajors.has(cb.dataset.major || '');
  });
  updateCohortSelectedCount();
};

/** รหัสสาขาที่ติ๊กไว้ เรียงตามลำดับบนหน้าจอ */
function selectedBatchCodes(cohort: any): string[] {
  return (cohort?.majors || []).map((m: any) => m.code).filter((code: string) => selectedBatchMajors.has(code));
}

// ติ๊กอย่างน้อย 1 สาขา -> แถวหัวรายการกลายเป็นแถบ "เลือกแล้ว N สาขา [ล้าง] [ตั้งรอบให้สาขาที่เลือก]"
function updateCohortSelectedCount() {
  const codes = selectedBatchCodes(getSelectedCohort());
  const n = codes.length;
  const countEl = document.getElementById('cohort-selected-count');
  if (countEl) countEl.textContent = String(n);
  const codesEl = document.getElementById('cohort-selected-codes');
  if (codesEl) codesEl.textContent = n ? `(${codes.join(', ')})` : '';
  document.getElementById('cohort-list-head')?.classList.toggle('has-selection', n > 0);
  // ช่อง "เลือกทั้งหมด": ครบทุกสาขา = ติ๊ก · บางสาขา = ขีด (indeterminate) · ไม่มี = ว่าง
  const all = document.getElementById('cohort-select-all') as HTMLInputElement | null;
  if (all) {
    const total = (getSelectedCohort()?.majors || []).length;
    all.checked = total > 0 && n === total;
    all.indeterminate = n > 0 && n < total;
  }
}

// ===== หน้าต่าง "ตั้งรอบให้สาขาที่เลือก" =====
window.openCohortBatchModal = function() {
  const cohort = getSelectedCohort();
  const codes = selectedBatchCodes(cohort);
  const modal = document.getElementById('cohort-batch-modal');
  if (!cohort || !modal || codes.length === 0) return;
  const sub = document.getElementById('cohort-batch-subtitle');
  if (sub) sub.textContent = `รุ่น ${cohort.code}${cohort.classYear ? ` (ปี ${cohort.classYear})` : ''} · ${codes.length} สาขา: ${codes.join(', ')}`;
  const label = document.getElementById('cohort-batch-confirm-label');
  if (label) label.textContent = `บันทึกให้ ${codes.length} สาขา`;
  modal.style.display = 'flex';
  (document.getElementById('cb-term') as HTMLInputElement | null)?.focus();
};

window.closeCohortBatchModal = function() {
  const modal = document.getElementById('cohort-batch-modal');
  if (modal) modal.style.display = 'none';
};

// ===== แก้ข้อมูลในตารางรอบ: แถวสีเหลือง + ปุ่ม "บันทึก" โผล่เฉพาะแถวที่แก้ =====
window.markWindowDirty = function(id: number) {
  dirtyWindowIds.add(id);
  document.getElementById(`win-${id}-row`)?.classList.add('is-dirty');
};

function findCohortWindow(id: number) {
  for (const c of cohortsData) {
    for (const m of c.majors || []) {
      const w = (m.windows || []).find((x: any) => x.id === id);
      if (w) return w;
    }
  }
  return null;
}

// เมนู ⋮ บนหัวการ์ด: คำสั่งที่ใช้น้อยและกระทบทั้งรุ่น
window.openCohortHeaderMenu = function(btn: HTMLElement) {
  const cohort = getSelectedCohort();
  if (!cohort || cohort.status === 'ARCHIVED') return;
  openCwMenu(btn, [
    { icon: 'lock', label: 'ล็อกทุกรอบ…', run: () => window.bulkCohortWindows('LOCK_ALL') },
    { icon: 'inventory_2', label: 'ปิดรุ่น / เก็บเข้าประวัติ…', danger: true, separatorBefore: true, run: () => window.archiveCohort(cohort.id) },
  ]);
};

// เมนู ⋮ ของแต่ละรอบ: ทุกอย่างที่ไม่ใช่ปุ่มหลัก
window.openWindowRowMenu = function(btn: HTMLElement, id: number) {
  const w = findCohortWindow(id);
  if (!w) return;
  const items: CwMenuItem[] = [];
  if (w.status === 'EXPIRED') items.push({ icon: 'lock', label: 'ล็อก', run: () => window.patchWindow(id, { isUnlocked: false }) });
  if (w.status === 'EXTENDED') items.push({ icon: 'timer_off', label: 'ยกเลิกเปิดต่อพิเศษ', run: () => window.patchWindow(id, { extendedOpen: false }) });
  if (w.isCompleted) items.push({ icon: 'undo', label: 'ยกเลิกจบรอบ', run: () => window.toggleWindowCompleted(id, false) });
  else if (w.status !== 'COMPLETED') items.push({ icon: 'task_alt', label: 'จบรอบ…', run: () => window.toggleWindowCompleted(id, true) });
  items.push({ icon: 'delete', label: 'ลบรอบนี้…', danger: true, separatorBefore: items.length > 0, run: () => window.deleteWindow(id) });
  openCwMenu(btn, items);
};

function readWindowRow(id: number) {
  const v = (s: string) => (document.getElementById(`win-${id}-${s}`) as HTMLInputElement | null);
  return {
    term: v('term')?.value.trim(),
    openDate: v('open')?.value || '',
    closeDate: v('close')?.value || '',
    acceptanceDeadline: v('dl-acceptance')?.value || '',
    trainingDeadline: v('dl-training')?.value || '',
    internStartDate: v('start')?.value || '',
    internEndDate: v('end')?.value || '',
    note: v('note')?.value || '',
  };
}

window.patchWindow = async function(id: number, body: any) {
  const data = await cohortApi(`/api/admin/super-admin/windows/${id}`, 'PATCH', body);
  if (data.success) {
    await window.loadCohorts();
    if (window.loadSuperAdminOverview) window.loadSuperAdminOverview();
  }
};

window.saveWindowRow = async function(id: number) {
  await window.patchWindow(id, readWindowRow(id));
};

window.toggleWindowCompleted = async function(id: number, completed: boolean) {
  const msg = completed
    ? 'ยืนยัน "จบรอบ" นี้หรือไม่?\n\n* ใช้กรณีฝึกเสร็จก่อนกำหนด/ฉุกเฉิน — รอบนี้จะปิดรับยื่นและถือว่าจบการฝึกแล้ว'
    : 'ยกเลิกสถานะ "จบรอบ" หรือไม่?';
  if (!confirm(msg)) return;
  await window.patchWindow(id, { isCompleted: completed });
};

window.deleteWindow = async function(id: number) {
  if (!confirm('ยืนยันลบรอบออกฝึกนี้หรือไม่?')) return;
  const data = await cohortApi(`/api/admin/super-admin/windows/${id}`, 'DELETE');
  if (data.success) await window.loadCohorts();
};

window.addWindowForMajor = async function(cohortId: number, majorCode: string) {
  const term = prompt(`เพิ่มรอบออกฝึกให้สาขา ${majorCode}\nระบุรอบเทอม (เทอม/ปี พ.ศ.) เช่น 1/2570 หรือ 2/2570\n(คณะไม่มีรอบ Summer)`);
  if (!term) return;
  const data = await cohortApi('/api/admin/super-admin/windows', 'POST', {
    cohortId,
    majorCodes: [majorCode],
    term: term.trim(),
  });
  if (data.success) {
    expandedCohortMajors.add(`${cohortId}:${majorCode}`);
    await window.loadCohorts();
  }
};

window.saveBatchWindows = async function() {
  const cohort = getSelectedCohort();
  if (!cohort) return;
  if (selectedBatchMajors.size === 0) {
    alert('กรุณาติ๊กเลือกสาขาที่ต้องการก่อน (ช่องสี่เหลี่ยมหน้าชื่อสาขา)');
    return;
  }
  const val = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value || '';
  const term = val('cb-term').trim();
  if (!term) {
    alert('กรุณาระบุรอบเทอม เช่น 1/2570');
    return;
  }
  // เรียงตามลำดับสาขาบนหน้าจอ แล้วแยกว่าสาขาไหน "อัปเดตรอบเดิม" / "สร้างรอบใหม่" (กันเผลอสร้างรอบให้สาขาที่ไม่ได้ฝึกเทอมนี้)
  const majors = (cohort.majors || []).map(m => m.code).filter(code => selectedBatchMajors.has(code));
  const hasTerm = (code: string) =>
    ((cohort.majors || []).find(m => m.code === code)?.windows || []).some(w => w.term === term);
  const updateCodes = majors.filter(hasTerm);
  const createCodes = majors.filter(code => !hasTerm(code));
  const lines = [`บันทึกรอบ ${term} ของรุ่น ${cohort.code} (${majors.length} สาขา)`, ''];
  if (updateCodes.length) {
    lines.push(`• อัปเดต (มีรอบนี้อยู่แล้ว) ${updateCodes.length} สาขา: ${updateCodes.join(', ')}`);
    lines.push('   แก้เฉพาะช่องที่กรอก ช่องวันที่ที่เว้นว่างคงค่าเดิม');
  }
  if (createCodes.length) {
    lines.push(`• สร้างรอบใหม่ ${createCodes.length} สาขา: ${createCodes.join(', ')}`);
    lines.push('   รอบใหม่จะล็อกไว้ก่อน (กดปลดล็อกทีหลัง)');
  }
  if (!confirm(lines.join('\n'))) return;
  // ส่งเฉพาะวันที่ที่กรอก — กันวันเปิด/ปิดยื่นเดิมถูกล้างเมื่อใช้ฟอร์มนี้เติมแค่วันเริ่ม/สิ้นสุดการฝึก
  const body: any = { cohortId: cohort.id, majorCodes: majors, term };
  const dates: Array<[string, string]> = [
    ['openDate', 'cb-open'], ['closeDate', 'cb-close'],
    ['acceptanceDeadline', 'cb-dl-acceptance'],
    ['trainingDeadline', 'cb-dl-training'],
    ['internStartDate', 'cb-start'], ['internEndDate', 'cb-end'],
  ];
  dates.forEach(([key, id]) => { if (val(id)) body[key] = val(id); });
  const btn = document.getElementById('cohort-batch-confirm') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  const data = await cohortApi('/api/admin/super-admin/windows', 'POST', body);
  if (btn) btn.disabled = false;
  if (data.success) {
    window.closeCohortBatchModal();
    alert('✅ ' + data.message);
    majors.forEach(code => expandedCohortMajors.add(`${cohort.id}:${code}`));
    await window.loadCohorts();
    if (window.loadSuperAdminOverview) window.loadSuperAdminOverview();
  }
};

// ===== ปลดล็อก / ล็อก รอบออกฝึกตามเทอม (หน้าต่างเลือกเทอม + ดูผลก่อนยืนยัน) =====
// ทำกับทุกสาขาของเทอมที่เลือกในรุ่นที่เปิดดูอยู่ (ไม่ขึ้นกับช่องติ๊กสาขาของฟอร์มเพิ่มรอบ)
let cohortBulkAction: 'UNLOCK_ALL' | 'LOCK_ALL' = 'UNLOCK_ALL';
let cohortBulkTerm = ''; // '' = ทุกเทอมของรุ่น

function cohortTermKey(term: string) {
  const m = String(term).match(/^\s*(\d)\s*\/\s*(\d{4})/);
  return m ? parseInt(m[2], 10) * 10 + parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
}

/** รอบทั้งหมดของรุ่น (แบนเป็นรายการ สาขา+รอบ) */
function cohortWindowEntries(cohort: any) {
  return (cohort?.majors || []).flatMap((m: any) => (m.windows || []).map((w: any) => ({ code: m.code, w })));
}

/** เทอมที่รุ่นนี้มีรอบ เรียงตามเวลา */
function cohortTermsOf(cohort: any): string[] {
  return (Array.from(new Set(cohortWindowEntries(cohort).map((e: any) => String(e.w.term)))) as string[])
    .sort((a, b) => cohortTermKey(a) - cohortTermKey(b));
}

/** แยกผลของการกด: จะเปลี่ยน / เป็นสถานะนั้นอยู่แล้ว / ข้ามเพราะจบรอบ */
function cohortBulkPlan(cohort: any, action: 'UNLOCK_ALL' | 'LOCK_ALL', term: string) {
  const entries = cohortWindowEntries(cohort).filter((e: any) => !term || e.w.term === term);
  const unlock = action === 'UNLOCK_ALL';
  const done = entries.filter((e: any) => e.w.status === 'COMPLETED');
  const live = entries.filter((e: any) => e.w.status !== 'COMPLETED');
  const change = live.filter((e: any) => (unlock ? !e.w.isUnlocked : e.w.isUnlocked || e.w.extendedOpen));
  const already = live.filter((e: any) => !change.includes(e));
  return { entries, change, already, done };
}

window.bulkCohortWindows = function(action: 'UNLOCK_ALL' | 'LOCK_ALL') {
  const cohort = getSelectedCohort();
  if (!cohort) return;
  cohortBulkAction = action;
  // ค่าเริ่มต้น = เทอมแรก (เรียงตามเวลา) ที่มีรอบให้ทำจริง · ไม่มีเลย = เทอมแรก (หน้าต่างจะแจ้งว่าครบแล้ว)
  const terms = cohortTermsOf(cohort);
  cohortBulkTerm = terms.find(t => cohortBulkPlan(cohort, action, t).change.length > 0) ?? terms[0] ?? '';
  renderCohortBulkModal();
  const modal = document.getElementById('cohort-bulk-modal');
  if (modal) modal.style.display = 'flex';
};

window.selectCohortBulkTerm = function(term: string) {
  cohortBulkTerm = term;
  renderCohortBulkModal();
};

window.closeCohortBulkModal = function() {
  const modal = document.getElementById('cohort-bulk-modal');
  if (modal) modal.style.display = 'none';
};

function renderCohortBulkModal() {
  const cohort = getSelectedCohort();
  if (!cohort) return;
  const unlock = cohortBulkAction === 'UNLOCK_ALL';
  const verb = unlock ? 'ปลดล็อก' : 'ล็อก';
  const color = unlock ? '#059669' : '#DC2626';
  const termsEl = document.getElementById('cohort-bulk-terms');
  const previewEl = document.getElementById('cohort-bulk-preview');
  const btn = document.getElementById('cohort-bulk-confirm') as HTMLButtonElement | null;
  const icon = document.getElementById('cohort-bulk-icon');
  const title = document.getElementById('cohort-bulk-title');
  const subtitle = document.getElementById('cohort-bulk-subtitle');
  if (icon) { icon.textContent = unlock ? 'lock_open' : 'lock'; icon.style.color = color; }
  if (title) { title.textContent = `${verb}รอบออกฝึก`; title.style.color = unlock ? '#065F46' : '#991B1B'; }
  if (subtitle) subtitle.textContent = `รุ่น ${cohort.code}${cohort.classYear ? ` (ปี ${cohort.classYear})` : ''} · มีผลกับทุกสาขาของเทอมที่เลือก`;

  const entries = cohortWindowEntries(cohort);
  const terms = cohortTermsOf(cohort);
  // เทอมที่ไม่มีรอบให้ทำ (ล็อก/ปลดล็อกครบแล้ว หรือจบรอบหมด) -> แสดงเป็นเทา เลือกไม่ได้ พร้อมบอกเหตุผล
  const doneBadge = (value: string) => {
    const p = cohortBulkPlan(cohort, cohortBulkAction, value);
    if (p.change.length > 0) return '';
    if (p.entries.length > 0 && p.done.length === p.entries.length) return 'จบรอบแล้ว';
    return unlock ? 'ปลดล็อกครบแล้ว' : 'ล็อกครบแล้ว';
  };
  const anyActionable = cohortBulkPlan(cohort, cohortBulkAction, '').change.length > 0;
  const selectedActionable = cohortBulkPlan(cohort, cohortBulkAction, cohortBulkTerm).change.length > 0;

  if (termsEl) {
    const option = (value: string, label: string, meta: string) => {
      const badge = doneBadge(value);
      const enabled = !badge;
      const on = enabled && cohortBulkTerm === value;
      return `
        <label style="display:flex; align-items:center; gap:10px; padding:9px 12px; border:1px solid ${on ? color : '#E2E8F0'}; background:${on ? (unlock ? '#ECFDF5' : '#FEF2F2') : enabled ? '#FFFFFF' : '#F8FAFC'}; border-radius:10px; cursor:${enabled ? 'pointer' : 'not-allowed'}; ${enabled ? '' : 'opacity:.62;'}" ${enabled ? '' : `title="${badge} — ไม่มีรอบให้${verb}ในเทอมนี้"`}>
          <input type="radio" name="cohort-bulk-term" ${on ? 'checked' : ''} ${enabled ? '' : 'disabled'} onchange="window.selectCohortBulkTerm('${escapeHtmlText(value)}')" style="width:16px; height:16px; margin:0; accent-color:${color}; cursor:inherit;" />
          <span style="font-size:13.5px; font-weight:800; color:${enabled ? '#1E1B4B' : '#64748B'}; min-width:96px;">${label}</span>
          <span style="font-size:12px; color:#64748B; flex:1;">${meta}</span>
          ${badge ? `<span style="font-size:11px; font-weight:700; color:#475569; background:#E2E8F0; border-radius:999px; padding:2px 9px; white-space:nowrap;">${badge}</span>` : ''}
        </label>`;
    };
    const metaOf = (list: any[]) => {
      const done = list.filter(e => e.w.status === 'COMPLETED').length;
      const unlocked = list.filter(e => e.w.status !== 'COMPLETED' && e.w.isUnlocked).length;
      const locked = list.length - done - unlocked;
      return [`${list.length} สาขา`, `ปลดล็อกแล้ว ${unlocked}`, `ล็อกอยู่ ${locked}`, done ? `จบรอบ ${done}` : ''].filter(Boolean).join(' · ');
    };
    termsEl.innerHTML = terms.length === 0
      ? '<div style="padding:12px; text-align:center; color:#94A3B8; background:#F8FAFC; border-radius:10px; font-size:12.5px;">รุ่นนี้ยังไม่มีรอบออกฝึก — ติ๊กเลือกสาขา แล้วกด "ตั้งรอบให้สาขาที่เลือก" ก่อน</div>'
      : terms.map(t => {
          const list = entries.filter((e: any) => e.w.term === t);
          const summer = list.some((e: any) => e.w.termType === 'SUMMER') ? ' (Summer)' : '';
          return option(t, `${escapeHtmlText(t)}${summer}`, metaOf(list));
        }).join('') + (terms.length > 1 ? option('', 'ทุกเทอมของรุ่นนี้', metaOf(entries).replace('สาขา', 'รอบ')) : '');
  }

  const plan = cohortBulkPlan(cohort, cohortBulkAction, cohortBulkTerm);
  // ทุกเทอม: แสดง "สาขา เทอม" · เทอมเดียว: แสดงแค่รหัสสาขา
  const names = (list: any[]) => list.map(e => escapeHtmlText(cohortBulkTerm ? e.code : `${e.code} ${e.w.term}`)).join(', ');
  const unit = cohortBulkTerm ? 'สาขา' : 'รอบ';
  if (previewEl) {
    previewEl.innerHTML = terms.length === 0 ? '' : !anyActionable || !selectedActionable ? `
      <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:12px; padding:12px 14px; font-size:12.5px; color:#475569; display:flex; gap:8px; align-items:center;">
        <span class="material-icons" style="font-size:18px; color:#64748B;">task_alt</span>
        ${!anyActionable
          ? `ทุกเทอมของรุ่นนี้${unlock ? 'ปลดล็อก' : 'ล็อก'}ครบแล้ว (หรือจบรอบแล้ว) — ไม่มีรอบให้${verb}`
          : `เลือกเทอมที่ยังมีรอบให้${verb}ด้านบน`}
      </div>` : `
      <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:12px; padding:12px 14px; font-size:12.5px; color:#334155; line-height:1.7;">
        <div><strong style="color:${color};">จะ${verb} ${plan.change.length} ${unit}:</strong> ${plan.change.length ? names(plan.change) : '<span style="color:#94A3B8;">ไม่มี</span>'}</div>
        ${plan.already.length ? `<div><strong>${unlock ? 'ปลดล็อกอยู่แล้ว' : 'ล็อกอยู่แล้ว'}:</strong> ${names(plan.already)}</div>` : ''}
        ${plan.done.length ? `<div><strong>ข้าม (จบรอบแล้ว):</strong> ${names(plan.done)}</div>` : ''}
        ${!unlock && plan.change.some((e: any) => e.w.extendedOpen) ? '<div style="color:#92400E;">* รอบที่ "เปิดต่อพิเศษ" อยู่จะถูกยกเลิกเปิดต่อพิเศษด้วย</div>' : ''}
      </div>`;
  }

  if (btn) {
    const disabled = plan.change.length === 0;
    btn.disabled = disabled;
    btn.style.background = disabled ? '#CBD5E1' : color;
    btn.style.cursor = disabled ? 'not-allowed' : 'pointer';
    btn.innerHTML = `<span class="material-icons" aria-hidden="true" style="font-size:18px; vertical-align:-4px;">${unlock ? 'lock_open' : 'lock'}</span> ${verb} ${cohortBulkTerm ? escapeHtmlText(cohortBulkTerm) : 'ทุกเทอม'}`;
  }
}

window.submitCohortBulk = async function() {
  const cohort = getSelectedCohort();
  if (!cohort) return;
  if (cohortBulkPlan(cohort, cohortBulkAction, cohortBulkTerm).change.length === 0) return;
  const btn = document.getElementById('cohort-bulk-confirm') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  const data = await cohortApi(`/api/admin/super-admin/cohorts/${cohort.id}/bulk`, 'POST', {
    action: cohortBulkAction,
    term: cohortBulkTerm,
  });
  if (btn) btn.disabled = false;
  if (data.success) {
    window.closeCohortBulkModal();
    alert('✅ ' + data.message);
    await window.loadCohorts();
    if (window.loadSuperAdminOverview) window.loadSuperAdminOverview();
  }
};

window.createCohort = async function() {
  const code = prompt('ระบุรหัสรุ่นใหม่ (2 หลักแรกของรหัสนิสิต) เช่น 68:');
  if (!code) return;
  const latest = cohortsData.filter(c => c.status === 'ACTIVE').sort((a, b) => Number(b.code) - Number(a.code))[0];
  let copyFromCohortId = null;
  if (latest && latest.code !== code.trim()) {
    copyFromCohortId = confirm(
      `คัดลอกโครงสร้างรอบออกฝึกจากรุ่น ${latest.code} หรือไม่?\n\n` +
      `* ระบบจะเลื่อนปีของรอบเทอมและวันที่ให้อัตโนมัติ (เช่น 1/2569 → 1/2570) และตั้งเป็น "ล็อก" ทั้งหมด\n` +
      `* กด Cancel = สร้างรุ่นเปล่า`
    ) ? latest.id : null;
  }
  const data = await cohortApi('/api/admin/super-admin/cohorts', 'POST', { code: code.trim(), copyFromCohortId });
  if (data.success) {
    alert('✅ ' + data.message);
    selectedCohortId = data.cohortId;
    await window.loadCohorts();
  }
};

// ===== ปิดรุ่น / เก็บเข้าประวัติ: หน้าต่างเลือก "ปีการศึกษาที่จบกระบวนการ" =====
// ใช้หน้าต่างเดียวกัน 2 แบบ: ARCHIVE = ปิดรุ่น | EDIT_YEAR = แก้ปีการศึกษาของรุ่นที่ปิดแล้ว (กรณีเลือกผิด)
let cohortArchiveTarget: { id: number; mode: 'ARCHIVE' | 'EDIT_YEAR' } | null = null;

/** ชื่อรุ่นในประวัติ เช่น "ปีการศึกษา 2569 · รุ่น 67" */
function cohortHistoryLabel(c: any) {
  return c.archivedAcademicYear ? `ปีการศึกษา ${c.archivedAcademicYear} · รุ่น ${c.code}` : `รุ่น ${c.code} (ปิดแล้ว)`;
}

function cohortCurrentAcademicYear() {
  if (cohortsCurrentAcademicYear) return cohortsCurrentAcademicYear;
  const now = new Date();
  const beYear = now.getFullYear() + 543;
  return now.getMonth() + 1 < 6 ? beYear - 1 : beYear;
}

/** ตัวเลือกปีการศึกษา: ปีการศึกษาถัดไป ย้อนลงไปถึงปีที่รุ่นเข้าศึกษา (ไม่เกิน 5 ปี) — ช่วงเดียวกับที่เซิร์ฟเวอร์ตรวจ */
function cohortAcademicYearChoices(code: string, keep?: string) {
  const current = cohortCurrentAcademicYear();
  const min = Math.max(2500 + Number(code), current - 5);
  const years: string[] = [];
  for (let y = current + 1; y >= min; y--) years.push(String(y));
  if (keep && !years.includes(keep)) years.push(keep);
  return years;
}

window.openCohortArchiveModal = async function(id: number, mode: 'ARCHIVE' | 'EDIT_YEAR' = 'ARCHIVE') {
  const cohort = cohortsData.find(c => c.id === id);
  const modal = document.getElementById('cohort-archive-modal');
  const select = document.getElementById('cohort-archive-year') as HTMLSelectElement | null;
  if (!cohort || !modal || !select) return;
  const isEdit = mode === 'EDIT_YEAR';

  let studentsHtml = '';
  if (!isEdit) {
    const preview = await cohortApi(`/api/admin/super-admin/cohorts/${id}/archive`, 'POST', { dryRun: true });
    if (!preview.success) return;
    const pending = preview.pendingStudents || [];
    studentsHtml = `
      <div style="font-size:12.5px; color:#334155;">นิสิตในรุ่น: <strong>${preview.totalStudents}</strong> คน</div>
      ${preview.pendingCount > 0 ? `
        <div style="margin-top:8px; padding:10px 12px; background:#FFFBEB; border:1px solid #FCD34D; border-radius:10px; font-size:12px; color:#92400E;">
          <div style="font-weight:700;">⚠️ ยังไม่ได้หนังสือส่งตัว ${preview.pendingCount} คน — จะถูกตั้งเป็น "ตกค้าง (RETEST)" อัตโนมัติ</div>
          <div style="margin:2px 0 6px;">(ยื่นรอบออกฝึกของรุ่นถัดไปได้ · ถ้ากด "เปิดใช้งานรุ่นนี้อีกครั้ง" ภายหลัง ระบบคืนสถานะปกติให้)</div>
          <div style="max-height:140px; overflow-y:auto; line-height:1.6;">
            ${pending.slice(0, 10).map(s => `• ${escapeHtmlText(s.studentCode)} ${escapeHtmlText(s.nameTh)}`).join('<br>')}
            ${preview.pendingCount > 10 ? `<br>... และอีก ${preview.pendingCount - 10} คน` : ''}
          </div>
        </div>` : `
        <div style="margin-top:8px; padding:8px 12px; background:#F0FDF4; border:1px solid #86EFAC; border-radius:10px; font-size:12px; color:#166534;">
          ✓ นิสิตทุกคนในรุ่นได้หนังสือส่งตัวแล้ว
        </div>`}`;
  }

  cohortArchiveTarget = { id, mode };
  const titleEl = document.getElementById('cohort-archive-title');
  const subEl = document.getElementById('cohort-archive-subtitle');
  const studentsEl = document.getElementById('cohort-archive-students');
  const btn = document.getElementById('cohort-archive-confirm') as HTMLButtonElement | null;
  if (titleEl) titleEl.textContent = isEdit ? `แก้ปีการศึกษาของรุ่น ${cohort.code}` : `ปิดรุ่น ${cohort.code} / เก็บเข้าประวัติ`;
  if (subEl) {
    subEl.textContent = isEdit
      ? 'ใช้แก้กรณีเลือกปีการศึกษาผิดตอนปิดรุ่น — ไม่กระทบสถานะของนิสิต'
      : 'รุ่นนี้จะย้ายไปอยู่ใน "ประวัติรุ่นที่ปิดแล้ว" (อ่านอย่างเดียว) และใช้ปีการศึกษาด้านล่างในการออกรายงาน / Export';
  }
  const selected = isEdit && cohort.archivedAcademicYear ? String(cohort.archivedAcademicYear) : String(cohortCurrentAcademicYear());
  select.innerHTML = cohortAcademicYearChoices(cohort.code, selected)
    .map(y => `<option value="${y}" ${y === selected ? 'selected' : ''}>${y}${Number(y) === cohortCurrentAcademicYear() ? ' (ปีการศึกษาปัจจุบัน)' : ''}</option>`)
    .join('');
  if (studentsEl) studentsEl.innerHTML = studentsHtml;
  if (btn) {
    btn.disabled = false;
    btn.textContent = isEdit ? 'บันทึก' : 'ยืนยันปิดรุ่น';
  }
  window.updateCohortArchivePreview();
  modal.style.display = 'flex';
};

window.updateCohortArchivePreview = function() {
  const hint = document.getElementById('cohort-archive-year-hint');
  const cohort = cohortArchiveTarget ? cohortsData.find(c => c.id === cohortArchiveTarget!.id) : null;
  const year = (document.getElementById('cohort-archive-year') as HTMLSelectElement | null)?.value || '';
  if (!hint || !cohort) return;
  hint.innerHTML = `จะแสดงในประวัติเป็น: <strong style="color:#1E1B4B;">${escapeHtmlText(cohortHistoryLabel({ code: cohort.code, archivedAcademicYear: year }))}</strong>`;
};

window.closeCohortArchiveModal = function() {
  const modal = document.getElementById('cohort-archive-modal');
  if (modal) modal.style.display = 'none';
  cohortArchiveTarget = null;
};

window.submitCohortArchive = async function() {
  if (!cohortArchiveTarget) return;
  const { id, mode } = cohortArchiveTarget;
  const academicYear = (document.getElementById('cohort-archive-year') as HTMLSelectElement | null)?.value || '';
  const btn = document.getElementById('cohort-archive-confirm') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  const data = mode === 'EDIT_YEAR'
    ? await cohortApi(`/api/admin/super-admin/cohorts/${id}/academic-year`, 'PATCH', { academicYear })
    : await cohortApi(`/api/admin/super-admin/cohorts/${id}/archive`, 'POST', { academicYear });
  if (btn) btn.disabled = false;
  if (!data.success) return;
  window.closeCohortArchiveModal();
  alert('✅ ' + data.message);
  if (mode === 'ARCHIVE') selectedCohortId = null;
  await window.loadCohorts();
  refreshYearFilterOptions();
  if (mode === 'ARCHIVE' && window.loadSuperAdminOverview) window.loadSuperAdminOverview();
};

window.archiveCohort = function(id: number) {
  return window.openCohortArchiveModal(id, 'ARCHIVE');
};

window.restoreCohort = async function(id: number) {
  const cohort = cohortsData.find(c => c.id === id);
  const preview = await cohortApi(`/api/admin/super-admin/cohorts/${id}/restore`, 'POST', { dryRun: true });
  if (!preview.success) return;
  const lines = [`เปิดใช้งานรุ่น ${cohort ? cohort.code : ''} อีกครั้งหรือไม่?`, ''];
  if (preview.revertCount > 0) {
    lines.push(`✓ นิสิต ${preview.revertCount} คนที่ระบบตั้งเป็น "ตกค้าง (RETEST)" ตอนปิดรุ่น จะกลับเป็นสถานะปกติ`);
  } else if (preview.recordedCount === 0) {
    lines.push('• ไม่มีรายชื่อนิสิตที่ระบบตั้งเป็นตกค้างตอนปิดรุ่น (รุ่นที่ปิดก่อนมีระบบจำรายชื่อ ต้องแก้สถานะตกค้างเป็นรายคน)');
  }
  if (preview.movedOnCount > 0) {
    const names = (preview.movedOnStudents || []).slice(0, 10).map(s => `   - ${s.studentCode} ${s.nameTh}`).join('\n');
    lines.push(`• ${preview.movedOnCount} คนยังเป็น "ตกค้าง" ต่อ เพราะยื่นรอบออกฝึกของรุ่นอื่นไปแล้ว:\n${names}`);
  }
  lines.push('• ปีการศึกษาที่จบกระบวนการจะถูกล้าง (เลือกใหม่ตอนปิดรุ่นครั้งถัดไป)');
  lines.push('• รอบออกฝึกและข้อมูลนิสิต (CV / ชั่วโมงอบรม / สถานประกอบการ / หนังสือ) ไม่ได้ถูกแก้ระหว่างปิดรุ่น จึงอยู่ครบเหมือนเดิม');
  if (!confirm(lines.join('\n'))) return;
  const data = await cohortApi(`/api/admin/super-admin/cohorts/${id}/restore`, 'POST', {});
  if (data.success) {
    alert('✅ ' + data.message);
    await window.loadCohorts();
    refreshYearFilterOptions();
    if (window.loadSuperAdminOverview) window.loadSuperAdminOverview();
  }
};

// =========================================================================
// WORKSPACE 3: สร้างกิจกรรมอบรมภายใน (หลายช่วงเวลา / กรอกชั่วโมงเอง) & Check-in รหัสนิสิต (Option 1)
// =========================================================================

window.eventSessions = window.eventSessions || [];

// เริ่มต้นแบบว่าง: ยังไม่มีช่วงเวลา จนกว่าจะกด "+ เพิ่มวัน" (ช่วงแรกที่เพิ่มจะเป็น "ช่วงที่ 1")
window.initEventSessions = function() {
  if (!Array.isArray(window.eventSessions)) window.eventSessions = [];
  window.renderEventSessionsList();
  window.calculateTotalEventHours();
};

window.renderEventSessionsList = function() {
  const listEl = document.getElementById('evt-sessions-list');
  if (!listEl) return;

  if (!Array.isArray(window.eventSessions) || window.eventSessions.length === 0) {
    window.eventSessions = [];
    listEl.innerHTML = `
      <div style="border:1.5px dashed #CBD5E1; border-radius:10px; padding:16px 12px; text-align:center; color:#64748B; font-size:12px; background:#FFFFFF;">
        <span class="material-icons" style="font-size:22px; color:#94A3B8; display:block; margin-bottom:4px;">event</span>
        ยังไม่มีวันและเวลาอบรม — กดปุ่ม <b style="color:#4338CA;">+ เพิ่มวัน</b> เพื่อเพิ่มวันแรก<br>
        <span style="color:#92400E;">อบรม 2 วันขึ้นไป: กด + เพิ่มวัน ซ้ำ 1 ครั้งต่อ 1 วัน</span>
      </div>`;
    return;
  }

  listEl.innerHTML = window.eventSessions.map((s: any, idx: number) => `
    <div style="background:#FFFFFF; border:1px solid #CBD5E1; border-radius:10px; padding:12px; display:flex; flex-direction:column; gap:9px; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
      <!-- แถวที่ 1: ป้ายช่วงเวลา + ช่องชื่อช่วง + ปุ่มลบ -->
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="font-size:11.5px; font-weight:700; background:#EEF2FF; color:#4338CA; border:1px solid #C7D2FE; padding:3px 8px; border-radius:6px; white-space:nowrap;">ช่วงที่ ${idx + 1}</span>
        <input type="text" class="input-field" value="${s.title || ''}" placeholder="ระบุชื่อช่วง เช่น วันที่ ${idx + 1} (บรรยาย)" oninput="window.updateSessionField(${idx}, 'title', this.value)" style="flex:1; padding:4px 8px; font-size:12px; height:30px; margin:0;" />
        <button type="button" onclick="window.removeEventSession(${idx})" title="ลบช่วงเวลานี้" style="background:#FEE2E2; border:1px solid #FECACA; color:#DC2626; border-radius:6px; width:30px; height:30px; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; transition:background 0.15s;" class="hover:bg-red-200">
          <span class="material-icons" style="font-size:17px;">delete</span>
        </button>
      </div>

      <!-- แถวที่ 2: วันที่จัด (เต็มแถว ไม่เบียดกับเวลา) -->
      <div>
        <label style="font-size:11.5px; font-weight:600; color:#475569; display:block; margin-bottom:2px;">
          📅 วันที่จัดกิจกรรม
        </label>
        <input type="date" class="input-field" value="${s.date}" onchange="window.updateSessionField(${idx}, 'date', this.value)" style="width:100%; box-sizing:border-box; padding:4px 8px; font-size:12px; height:32px; margin:0;" />
      </div>

      <!-- แถวที่ 3: เวลาเริ่ม และ เวลาสิ้นสุด (แบ่ง 2 คอลัมน์ชัดเจน ไม่อัดในช่องเดียว) -->
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <div>
          <label style="font-size:11.5px; font-weight:600; color:#475569; display:block; margin-bottom:2px;">
            ⏰ เวลาเริ่ม
          </label>
          <input type="time" class="input-field" value="${s.startTime}" onchange="window.updateSessionField(${idx}, 'startTime', this.value)" style="width:100%; box-sizing:border-box; padding:3px 6px; font-size:12px; height:32px; margin:0;" />
        </div>
        <div>
          <label style="font-size:11.5px; font-weight:600; color:#475569; display:block; margin-bottom:2px;">
            ⏰ เวลาสิ้นสุด
          </label>
          <input type="time" class="input-field" value="${s.endTime}" onchange="window.updateSessionField(${idx}, 'endTime', this.value)" style="width:100%; box-sizing:border-box; padding:3px 6px; font-size:12px; height:32px; margin:0;" />
        </div>
      </div>

      <!-- แถวที่ 4: ชั่วโมงที่ได้รับของช่วงนี้ (กรอกเอง Highlight) -->
      <div style="display:flex; justify-content:space-between; align-items:center; background:#F0FDF4; border:1px solid #BBF7D0; border-radius:8px; padding:6px 10px; margin-top:2px;">
        <span style="font-size:12px; font-weight:700; color:#166534; display:flex; align-items:center; gap:4px;">
          <span class="material-icons" style="font-size:16px; color:#16A34A;">schedule</span>
          <span>ชั่วโมงที่ได้รับช่วงนี้ (กรอกเอง):</span>
        </span>
        <div style="display:flex; align-items:center; gap:4px;">
          <input type="number" min="1" max="24" step="1" class="input-field" value="${s.hours}" oninput="window.updateSessionField(${idx}, 'hours', this.value)" style="padding:2px 6px; font-size:13px; font-weight:800; color:#15803D; height:30px; width:65px; margin:0; text-align:center; background:#FFFFFF; border:1.5px solid #86EFAC; border-radius:6px;" />
          <span style="font-size:12px; font-weight:700; color:#166534;">ชม.</span>
        </div>
      </div>
    </div>
  `).join('') + `
    <button type="button" class="evt-add-next" onclick="window.addEventSession()">
      <span class="material-icons" aria-hidden="true">add_circle_outline</span>
      เพิ่มวันที่ ${window.eventSessions.length + 1} <small>(ถ้าอบรมต่ออีกวัน)</small>
    </button>`;
};

window.updateSessionField = function(idx: number, field: string, value: any) {
  if (window.eventSessions && window.eventSessions[idx]) {
    if (field === 'hours') {
      window.eventSessions[idx].hours = Math.max(1, Math.round(Number(value) || 1));
    } else {
      window.eventSessions[idx][field] = value;
    }
    window.calculateTotalEventHours();
  }
};

window.addEventSession = function() {
  const currentSessions = window.eventSessions || [];
  const nextIdx = currentSessions.length + 1;
  const lastSession = currentSessions.length > 0 ? currentSessions[currentSessions.length - 1] : null;
  let nextDate = getTodayDateStr();

  if (lastSession && lastSession.date) {
    const d = new Date(lastSession.date);
    d.setDate(d.getDate() + 1);
    if (!isNaN(d.getTime())) {
      nextDate = d.toISOString().slice(0, 10);
    }
  }

  // id ไม่ซ้ำแม้เคยลบช่วงกลางออกไป (ใช้เลขมากสุด + 1)
  const maxIdNum = currentSessions.reduce((max: number, s: any) => {
    const num = Number(String(s.id || '').replace('SES-', ''));
    return Number.isFinite(num) && num > max ? num : max;
  }, 0);

  currentSessions.push({
    id: `SES-${maxIdNum + 1}`,
    title: `ช่วงที่ ${nextIdx}`,
    date: nextDate,
    startTime: '09:00',
    endTime: '16:00',
    hours: lastSession ? 3 : 6, // ช่วงแรกตั้งต้น 6 ชม. (09:00–16:00) เหมือนค่าเดิม
  });

  window.eventSessions = currentSessions;
  window.renderEventSessionsList();
  window.calculateTotalEventHours();
};

window.removeEventSession = function(idx: number) {
  if (window.eventSessions && window.eventSessions[idx]) {
    window.eventSessions.splice(idx, 1);
    // ชื่อช่วงที่ยังเป็นค่าตั้งต้น ("ช่วงที่ N") ให้เรียงเลขใหม่ตามลำดับ — ชื่อที่พิมพ์เองไม่แตะ
    window.eventSessions.forEach((s: any, i: number) => {
      if (/^ช่วงที่ \d+$/.test(String(s.title || '').trim())) s.title = `ช่วงที่ ${i + 1}`;
    });
    window.renderEventSessionsList();
    window.calculateTotalEventHours();
  }
};

window.calculateTotalEventHours = function() {
  const sessions = window.eventSessions || [];
  const total = sessions.reduce((sum: number, s: any) => sum + (Number(s.hours) || 0), 0);
  const count = sessions.length;

  const badgeEl = document.getElementById('evt-total-hours-badge');
  const noteEl = document.getElementById('evt-hours-summary-note');

  if (badgeEl) badgeEl.textContent = String(total);
  if (noteEl) {
    noteEl.textContent = count > 0 ? `${count} ช่วงเวลา` : 'ยังไม่มีช่วงเวลา';
  }
};

window.previewEventHours = function() {
  window.calculateTotalEventHours();
};

// ==========================================
// Multi-Select: สาขาวิชาเป้าหมายของกิจกรรมอบรม
// ==========================================
window.toggleMajorDropdown = function() {
  const menu = document.getElementById('evt-major-dropdown-menu');
  const arrow = document.getElementById('evt-major-arrow-icon');
  if (menu) {
    const isHidden = menu.style.display === 'none' || !menu.style.display;
    menu.style.display = isHidden ? 'block' : 'none';
    if (arrow) {
      arrow.textContent = isHidden ? 'arrow_drop_up' : 'arrow_drop_down';
    }
  }
};

window.toggleSelectAllMajors = function(checked) {
  const items = document.querySelectorAll('.evt-major-item') as NodeListOf<HTMLInputElement>;
  items.forEach(cb => { cb.checked = checked; });
  window.updateSelectedMajors();
};

window.updateSelectedMajors = function() {
  const items = Array.from(document.querySelectorAll('.evt-major-item') as NodeListOf<HTMLInputElement>);
  const allCheckbox = document.getElementById('evt-major-all') as HTMLInputElement | null;
  const labelEl = document.getElementById('evt-major-selected-label');
  const countEl = document.getElementById('evt-target-major-count');
  const hiddenInput = document.getElementById('evt-target-major') as HTMLInputElement | null;

  const checkedItems = items.filter(cb => cb.checked);
  const total = items.length;

  if (allCheckbox) {
    allCheckbox.checked = checkedItems.length === total;
  }

  if (checkedItems.length === total || checkedItems.length === 0) {
    if (labelEl) labelEl.textContent = 'ทุกสาขาวิชา (ทั้งคณะ ICT)';
    if (countEl) countEl.textContent = '(เลือก 8 สาขา)';
    if (hiddenInput) hiddenInput.value = 'ALL';
  } else {
    const names = checkedItems.map(cb => cb.value);
    const shortNames = checkedItems.map(cb => cb.dataset.code || findIctMajor(cb.value)?.code || cb.value);

    if (labelEl) labelEl.textContent = shortNames.join(', ');
    if (countEl) countEl.textContent = `(เลือก ${checkedItems.length} สาขา)`;
    if (hiddenInput) hiddenInput.value = names.join(', ');
  }
};

// ==========================================
// Multi-Select: ชั้นปีเป้าหมายของกิจกรรมอบรม
// ==========================================
window.toggleYearDropdown = function() {
  const menu = document.getElementById('evt-year-dropdown-menu');
  const arrow = document.getElementById('evt-year-arrow-icon');
  if (menu) {
    const isHidden = menu.style.display === 'none' || !menu.style.display;
    menu.style.display = isHidden ? 'block' : 'none';
    if (arrow) {
      arrow.textContent = isHidden ? 'arrow_drop_up' : 'arrow_drop_down';
    }
  }
};

window.toggleSelectAllYears = function(checked) {
  const items = document.querySelectorAll('.evt-year-item') as NodeListOf<HTMLInputElement>;
  items.forEach(cb => { cb.checked = checked; });
  window.updateSelectedYears();
};

window.updateSelectedYears = function() {
  const items = Array.from(document.querySelectorAll('.evt-year-item') as NodeListOf<HTMLInputElement>);
  const allCheckbox = document.getElementById('evt-year-all') as HTMLInputElement | null;
  const labelEl = document.getElementById('evt-year-selected-label');
  const countEl = document.getElementById('evt-target-year-count');
  const hiddenInput = document.getElementById('evt-target-year') as HTMLInputElement | null;

  const checkedItems = items.filter(cb => cb.checked);
  const total = items.length;

  if (allCheckbox) {
    allCheckbox.checked = checkedItems.length === total;
  }

  if (checkedItems.length === total || checkedItems.length === 0) {
    if (labelEl) labelEl.textContent = 'ทุกชั้นปี (ทุกรหัสนิสิต)';
    if (countEl) countEl.textContent = '(เลือกทุกชั้นปี)';
    if (hiddenInput) hiddenInput.value = 'ALL';
  } else {
    const years = checkedItems.map(cb => cb.value);
    const yearLabels = checkedItems.map(cb => `ปี ${cb.value}`);

    if (labelEl) labelEl.textContent = yearLabels.join(', ');
    if (countEl) countEl.textContent = `(เลือก ${checkedItems.length} ชั้นปี)`;
    if (hiddenInput) hiddenInput.value = years.join(', ');
  }
};

// ปิด dropdown เมื่อคลิกภายนอก
document.addEventListener('click', (e) => {
  const statusContainer = document.getElementById('status-dropdown-container');
  const statusMenu = document.getElementById('status-dropdown-menu');
  const statusArrow = document.getElementById('status-arrow-icon');
  if (statusContainer && statusMenu && statusMenu.style.display !== 'none' && !statusContainer.contains(e.target as Node)) {
    statusMenu.style.display = 'none';
    if (statusArrow) statusArrow.textContent = 'keyboard_arrow_down';
  }

  const majorContainer = document.getElementById('evt-major-dropdown-container');
  const majorMenu = document.getElementById('evt-major-dropdown-menu');
  const majorArrow = document.getElementById('evt-major-arrow-icon');
  if (majorContainer && majorMenu && majorMenu.style.display !== 'none' && !majorContainer.contains(e.target as Node)) {
    majorMenu.style.display = 'none';
    if (majorArrow) majorArrow.textContent = 'arrow_drop_down';
  }

  const yearContainer = document.getElementById('evt-year-dropdown-container');
  const yearMenu = document.getElementById('evt-year-dropdown-menu');
  const yearArrow = document.getElementById('evt-year-arrow-icon');
  if (yearContainer && yearMenu && yearMenu.style.display !== 'none' && !yearContainer.contains(e.target as Node)) {
    yearMenu.style.display = 'none';
    if (yearArrow) yearArrow.textContent = 'arrow_drop_down';
  }
});

window.createTrainingEvent = async function() {
  const title = document.getElementById('evt-title')?.value?.trim();
  const skillType = document.getElementById('evt-skill-type')?.value || 'SOFT';
  const targetMajor = document.getElementById('evt-target-major')?.value || 'ALL';
  const targetYear = document.getElementById('evt-target-year')?.value || 'ALL';
  const location = document.getElementById('evt-location')?.value || '';

  if (!title) {
    alert('กรุณากรอกชื่อกิจกรรมอบรม');
    return;
  }

  if (!Array.isArray(window.eventSessions) || window.eventSessions.length === 0) {
    alert('กรุณากดปุ่ม "+ เพิ่มวัน" เพื่อระบุวันและเวลาอบรมอย่างน้อย 1 ช่วง');
    return;
  }

  const sessions = (window.eventSessions || []).map((s: any, idx: number) => ({
    id: s.id || `SES-${idx + 1}`,
    title: s.title && String(s.title).trim() ? String(s.title).trim() : `ช่วงที่ ${idx + 1}`,
    date: s.date || getTodayDateStr(),
    startTime: s.startTime || '09:00',
    endTime: s.endTime || '16:00',
    hours: Math.max(1, Math.round(Number(s.hours) || 1)),
  }));

  try {
    const res = await fetch('/api/admin/super-admin/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        skillType,
        sessions,
        targetMajor,
        targetYear,
        location,
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert('✅ ' + data.message);
      const titleEl = document.getElementById('evt-title');
      if (titleEl) titleEl.value = '';
      window.eventSessions = [];
      window.initEventSessions();
      if (typeof window.resetEventFilters === 'function') {
        window.resetEventFilters();
      }
      await window.loadSuperAdminOverview();
      const selectEl = document.getElementById('checkin-event-select');
      if (selectEl && data.event?.id) {
        selectEl.value = data.event.id;
        window.renderSelectedEventCheckins();
      }
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'ไม่สามารถสร้างกิจกรรมได้'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

function getTodayDateStr(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getThisMonthStr(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

window.handleEventDatePresetChange = function() {
  const presetEl = document.getElementById('filter-event-date-preset') as HTMLSelectElement | null;
  const customDateEl = document.getElementById('filter-event-custom-date') as HTMLInputElement | null;
  if (!presetEl || !customDateEl) return;

  if (presetEl.value === 'CUSTOM') {
    customDateEl.style.display = 'inline-block';
    if (!customDateEl.value) {
      customDateEl.value = getTodayDateStr();
    }
  } else {
    customDateEl.style.display = 'none';
  }
  window.applyEventFilters();
};

window.resetEventFilters = function() {
  const keywordEl = document.getElementById('filter-event-keyword') as HTMLInputElement | null;
  const majorEl = document.getElementById('filter-event-major') as HTMLSelectElement | null;
  const yearEl = document.getElementById('filter-event-year') as HTMLSelectElement | null;
  const presetEl = document.getElementById('filter-event-date-preset') as HTMLSelectElement | null;
  const customDateEl = document.getElementById('filter-event-custom-date') as HTMLInputElement | null;

  if (keywordEl) keywordEl.value = '';
  if (majorEl) majorEl.value = 'ALL';
  if (yearEl) yearEl.value = 'ALL';
  if (presetEl) presetEl.value = 'ALL';
  if (customDateEl) {
    customDateEl.value = '';
    customDateEl.style.display = 'none';
  }
  window.applyEventFilters();
};

window.applyEventFilters = function() {
  const selectEl = document.getElementById('checkin-event-select') as HTMLSelectElement | null;
  const countBadge = document.getElementById('filter-event-count-badge');
  const keywordEl = document.getElementById('filter-event-keyword') as HTMLInputElement | null;
  const majorEl = document.getElementById('filter-event-major') as HTMLSelectElement | null;
  const yearEl = document.getElementById('filter-event-year') as HTMLSelectElement | null;
  const presetEl = document.getElementById('filter-event-date-preset') as HTMLSelectElement | null;
  const customDateEl = document.getElementById('filter-event-custom-date') as HTMLInputElement | null;

  if (!selectEl) return;

  const currentVal = selectEl.value;
  const events = superAdminData.trainingEvents || [];
  if (events.length === 0) {
    selectEl.innerHTML = '<option value="">-- ยังไม่มีกิจกรรมอบรม กรุณาสร้างกิจกรรมทางด้านซ้าย --</option>';
    if (countBadge) countBadge.textContent = '';
    window.renderSelectedEventCheckins();
    return;
  }

  const keyword = (keywordEl?.value || '').trim().toLowerCase();
  const selectedMajor = majorEl?.value || 'ALL';
  const selectedYear = yearEl?.value || 'ALL';
  const datePreset = presetEl?.value || 'ALL';
  const customDate = customDateEl?.value || '';

  const todayStr = getTodayDateStr();
  const thisMonthStr = getThisMonthStr();

  const filtered = events.filter((e: any) => {
    // 1. ค้นหาชื่อกิจกรรม
    if (keyword && !e.title.toLowerCase().includes(keyword)) {
      return false;
    }
    // 2. กรองสาขาวิชาเป้าหมาย
    if (selectedMajor !== 'ALL') {
      const tm = e.targetMajor || 'ALL';
      if (tm !== 'ALL' && !tm.includes(selectedMajor)) {
        return false;
      }
    }
    // 2.1 กรองชั้นปีเป้าหมาย
    if (selectedYear !== 'ALL') {
      const ty = e.targetYear || 'ALL';
      if (ty !== 'ALL' && !ty.includes(selectedYear)) {
        return false;
      }
    }
    // 3. กรองวันที่จัดกิจกรรม
    if (datePreset === 'TODAY') {
      if (e.eventDate !== todayStr && !e.eventDate?.includes(todayStr)) return false;
    } else if (datePreset === 'THIS_MONTH') {
      if (!e.eventDate || !e.eventDate.includes(thisMonthStr)) return false;
    } else if (datePreset === 'CUSTOM' && customDate) {
      if (!e.eventDate || !e.eventDate.includes(customDate)) return false;
    }
    return true;
  });

  if (countBadge) {
    countBadge.textContent = filtered.length === events.length
      ? `(ทั้งหมด ${events.length} กิจกรรม)`
      : `(พบ ${filtered.length}/${events.length} กิจกรรม)`;
  }

  if (filtered.length === 0) {
    selectEl.innerHTML = '<option value="">-- ไม่พบกิจกรรมที่ตรงกับตัวกรองค้นหา --</option>';
    selectEl.value = '';
    window.renderSelectedEventCheckins();
    return;
  }

  selectEl.innerHTML = filtered.map((e: any) => `
    <option value="${e.id}">
      ${e.title} — ${e.eventDate} (${(e.checkIns || []).length} คน)
    </option>
  `).join('');

  if (currentVal && filtered.some((e: any) => e.id === currentVal)) {
    selectEl.value = currentVal;
  } else {
    selectEl.value = filtered[0].id;
  }

  window.renderSelectedEventCheckins();
};

function renderEventsDropdownAndCheckins() {
  window.applyEventFilters();
}

window.handleCheckInSessionChange = function() {
  const selectEl = document.getElementById('checkin-event-select') as HTMLSelectElement | null;
  const sessionSelectEl = document.getElementById('checkin-session-select') as HTMLSelectElement | null;
  const badgeEl = document.getElementById('checkin-session-hours-badge');
  const hintEl = document.getElementById('checkin-session-hint');

  if (!selectEl || !sessionSelectEl) return;
  const event = (superAdminData.trainingEvents || []).find((e: any) => e.id === selectEl.value);
  if (!event) return;

  const val = sessionSelectEl.value;
  if (val === 'ALL') {
    if (badgeEl) badgeEl.textContent = `+${event.creditedHours} ชม.`;
    if (hintEl) hintEl.textContent = '';
  } else {
    const ses = (event.sessions || []).find((s: any) => s.id === val);
    if (ses) {
      if (badgeEl) badgeEl.textContent = `+${ses.hours} ชม.`;
      if (hintEl) hintEl.textContent = '';
    }
  }
};

window.renderSelectedEventCheckins = function() {
  const selectEl = document.getElementById('checkin-event-select') as HTMLSelectElement | null;
  const metaEl = document.getElementById('checkin-selected-event-meta');
  const countEl = document.getElementById('checkin-list-count');
  const tbody = document.getElementById('checkin-history-tbody');
  const filterMajorEl = document.getElementById('checkin-filter-major') as HTMLSelectElement | null;
  const filterYearEl = document.getElementById('checkin-filter-year') as HTMLSelectElement | null;
  const filterSessionEl = document.getElementById('checkin-filter-session') as HTMLSelectElement | null;
  const sessionSelectEl = document.getElementById('checkin-session-select') as HTMLSelectElement | null;
  const btnDeleteAll = document.getElementById('btn-delete-all-checkin') as HTMLButtonElement | null;
  const btnDeleteAllText = document.getElementById('btn-delete-all-text');

  if (!selectEl || !tbody) return;

  const eventId = selectEl.value;
  const event = (superAdminData.trainingEvents || []).find((e: any) => e.id === eventId);
  if (!event) {
    if (metaEl) metaEl.textContent = '';
    if (countEl) countEl.textContent = '0';
    if (btnDeleteAll) btnDeleteAll.style.display = 'none';
    tbody.innerHTML = '<tr><td colspan="7" class="text-center py-6 text-gray-400">กรุณาเลือกกิจกรรมอบรม</td></tr>';
    return;
  }

  // Ensure sessions exist
  if (!event.sessions || event.sessions.length === 0) {
    event.sessions = [
      {
        id: 'SES-1',
        title: 'ทั้งกิจกรรม',
        date: event.eventDate,
        startTime: event.startTime,
        endTime: event.endTime,
        hours: event.creditedHours,
      },
    ];
  }

  // Update checkin session select dropdown
  if (sessionSelectEl) {
    const curVal = sessionSelectEl.value;
    if (event.sessions.length > 1) {
      sessionSelectEl.innerHTML = `
        <option value="ALL">ทุกช่วง (+${event.creditedHours} ชม.)</option>
        ${event.sessions.map((s: any, idx: number) => `
          <option value="${s.id}">ช่วงที่ ${idx + 1}${s.title && s.title !== `ช่วงที่ ${idx + 1}` ? ` ${s.title}` : ''} • ${s.date} (+${s.hours} ชม.)</option>
        `).join('')}
      `;
    } else {
      sessionSelectEl.innerHTML = `
        <option value="${event.sessions[0].id}">${event.sessions[0].date} (+${event.sessions[0].hours} ชม.)</option>
        <option value="ALL">ทั้งกิจกรรม (+${event.creditedHours} ชม.)</option>
      `;
    }
    if (curVal && (curVal === 'ALL' || event.sessions.some((s: any) => s.id === curVal))) {
      sessionSelectEl.value = curVal;
    } else {
      sessionSelectEl.value = event.sessions.length > 1 ? event.sessions[0].id : 'ALL';
    }
    window.handleCheckInSessionChange();
    // กิจกรรมที่มีช่วงเดียว ไม่ต้องให้เลือกช่วง (ลดความรก)
    const sessionContainer = document.getElementById('checkin-session-select-container');
    if (sessionContainer) sessionContainer.style.display = event.sessions.length > 1 ? '' : 'none';
  }

  // Update filter session dropdown
  if (filterSessionEl) {
    const curFilterVal = filterSessionEl.value || 'ALL';
    filterSessionEl.innerHTML = `
      <option value="ALL">ทุกช่วง (ทั้งหมด)</option>
      ${event.sessions.map((s: any) => `
        <option value="${s.id}">${s.title || s.id} (${s.date})</option>
      `).join('')}
    `;
    if (event.sessions.some((s: any) => s.id === curFilterVal)) {
      filterSessionEl.value = curFilterVal;
    } else {
      filterSessionEl.value = 'ALL';
    }
  }

  // แสดง Metadata กิจกรรม พร้อมสาขา ชั้นปี และช่วงเวลา
  if (metaEl) {
    const targetMajorLabel = event.targetMajor === 'ALL' || !event.targetMajor
      ? 'ทุกสาขาวิชา (ทั้งคณะ ICT)'
      : event.targetMajor;

    const targetYearLabel = event.targetYear === 'ALL' || !event.targetYear
      ? 'ทุกชั้นปี'
      : event.targetYear.split(',').map((y: string) => `ปี ${y.trim()}`).join(', ');

    const sessionsBadgeList = event.sessions.length > 1
      ? `<span style="background:#EEF2FF; color:#4338CA; padding:2px 8px; border-radius:999px; font-weight:700; font-size:11.5px;">🗓️ มี ${event.sessions.length} ช่วงเวลา</span>`
      : '';

    const isSoft = event.skillType === 'SOFT';
    const infoItem = (icon: string, text: string) => `
      <div style="display:flex; align-items:center; gap:6px; min-width:0;">
        <span class="material-icons" style="font-size:16px; color:#94A3B8;">${icon}</span>
        <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtmlText(text)}">${escapeHtmlText(text)}</span>
      </div>`;

    metaEl.innerHTML = `
      <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
        <span style="background:${isSoft ? '#DBEAFE' : '#FCE7F3'}; color:${isSoft ? '#1E40AF' : '#9D174D'}; padding:2px 10px; border-radius:999px; font-weight:700; font-size:12px;">${escapeHtmlText(window.TrainingRules.label(event.skillType))} +${event.creditedHours} ชม.</span>
        ${sessionsBadgeList}
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:6px 16px; font-size:12.5px; color:#334155;">
        ${infoItem('event', `${event.eventDate} • ${event.startTime}-${event.endTime} น.`)}
        ${infoItem('place', event.location || '-')}
        ${infoItem('groups', `${targetMajorLabel} • ${targetYearLabel}`)}
      </div>
    `;
  }

  const allCheckIns = event.checkIns || [];

  // 1. อัปเดตตัวเลือกสาขาวิชาใน Dropdown กรอง
  if (filterMajorEl) {
    const currentFilterVal = filterMajorEl.value || 'ALL';
    const uniqueMajors = getIctMajors().map(m => m.name);

    filterMajorEl.innerHTML = '<option value="ALL">ทุกสาขา</option>' + ictMajorOptionsHtml();

    if (uniqueMajors.includes(currentFilterVal)) {
      filterMajorEl.value = currentFilterVal;
    } else {
      filterMajorEl.value = 'ALL';
    }
  }

  // 2. อัปเดตตัวเลือกชั้นปีใน Dropdown กรอง
  if (filterYearEl) {
    const currentYearVal = filterYearEl.value || 'ALL';
    const uniqueYears = Array.from(new Set(
      allCheckIns
        .map((c: any) => c.studentCode && c.studentCode.length >= 2 ? c.studentCode.substring(0, 2) : '')
        .filter(Boolean)
    )).sort((a: any, b: any) => Number(b) - Number(a));

    if (uniqueYears.length === 1) {
      filterYearEl.innerHTML = `<option value="${uniqueYears[0]}">ปี ${uniqueYears[0]}</option>`;
      filterYearEl.value = uniqueYears[0];
    } else if (uniqueYears.length > 1) {
      filterYearEl.innerHTML = '<option value="ALL">ทุกชั้นปี (ทั้งหมด)</option>' +
        uniqueYears.map((y: any) => `<option value="${y}">ปี ${y}</option>`).join('');

      if (uniqueYears.includes(currentYearVal)) {
        filterYearEl.value = currentYearVal;
      } else {
        filterYearEl.value = 'ALL';
      }
    } else {
      filterYearEl.innerHTML = '<option value="ALL">ทุกชั้นปี (ทั้งหมด)</option>';
      filterYearEl.value = 'ALL';
    }
  }

  const selectedMajor = filterMajorEl ? filterMajorEl.value : 'ALL';
  const selectedYear = filterYearEl ? filterYearEl.value : 'ALL';
  const selectedSession = filterSessionEl ? filterSessionEl.value : 'ALL';

  const isMajorFiltered = selectedMajor && selectedMajor !== 'ALL';
  const isYearFiltered = selectedYear && selectedYear !== 'ALL';
  const isSessionFiltered = selectedSession && selectedSession !== 'ALL';
  const isFiltered = isMajorFiltered || isYearFiltered || isSessionFiltered;

  const filteredCheckIns = allCheckIns.filter((c: any) => {
    if (isMajorFiltered && normalizeMajorName(c.major) !== selectedMajor) {
      return false;
    }
    if (isYearFiltered) {
      const y = c.studentCode ? c.studentCode.substring(0, 2) : '';
      if (y !== selectedYear) return false;
    }
    if (isSessionFiltered) {
      if (c.sessionId !== selectedSession && c.sessionId !== 'ALL') {
        return false;
      }
    }
    return true;
  });

  // อัปเดตตัวเลขนับจำนวนคน
  if (countEl) {
    if (!isFiltered) {
      countEl.textContent = String(allCheckIns.length);
    } else {
      countEl.textContent = `${filteredCheckIns.length} จาก ${allCheckIns.length}`;
    }
  }

  // อัปเดตปุ่ม "ลบทั้งหมด" / "ลบเฉพาะที่กรอง"
  if (btnDeleteAll) {
    if (filteredCheckIns.length === 0) {
      btnDeleteAll.style.display = 'none';
    } else {
      btnDeleteAll.style.display = 'inline-flex';
      if (btnDeleteAllText) {
        if (!isFiltered) {
          btnDeleteAllText.textContent = `ลบทั้งหมด (${allCheckIns.length})`;
          btnDeleteAll.title = `ลบนิสิตทั้งหมดในกิจกรรม (${allCheckIns.length} คน)`;
        } else {
          const descList: string[] = [];
          if (isSessionFiltered) descList.push(`ช่วง ${selectedSession}`);
          if (isMajorFiltered) descList.push(selectedMajor);
          if (isYearFiltered) descList.push(`ปี ${selectedYear}`);
          btnDeleteAllText.textContent = `ลบเฉพาะ ${descList.join(' ')} (${filteredCheckIns.length})`;
          btnDeleteAll.title = `ลบเฉพาะนิสิต ${descList.join(' ')} (${filteredCheckIns.length} คน)`;
        }
      }
    }
  }

  if (allCheckIns.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center py-6 text-gray-400">ยังไม่มีรายชื่อนิสิตที่ Check-in ในกิจกรรมนี้ — สามารถกรอกหรือวางรหัสนิสิตด้านบนเพื่อบันทึกได้ทันที</td></tr>';
    return;
  }

  if (filteredCheckIns.length === 0) {
    const emptyDesc: string[] = [];
    if (isSessionFiltered) emptyDesc.push(`ช่วง "${selectedSession}"`);
    if (isMajorFiltered) emptyDesc.push(`สาขา "${selectedMajor}"`);
    if (isYearFiltered) emptyDesc.push(`ชั้นปี "${selectedYear}"`);
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-6 text-gray-400">ไม่พบนิสิต ${emptyDesc.join(' และ ')} ในรายการ Check-in กิจกรรมนี้</td></tr>`;
    return;
  }

  tbody.innerHTML = filteredCheckIns.map((c: any) => {
    const sessionLabel = c.sessionTitle || (c.sessionId && c.sessionId !== 'ALL' ? `ช่วง ${c.sessionId}` : 'ทั้งกิจกรรม');
    const hoursEarned = c.creditedHours || event.creditedHours;
    return `
      <tr>
        <td style="font-weight:700; color:#1E1B4B;">${c.studentCode}</td>
        <td>${c.nameTh}</td>
        <td><span style="font-weight:600; color:#334155;">${c.major}</span></td>
        <td>
          <span style="background:#EDE9FE; color:#5B21B6; padding:2px 8px; border-radius:6px; font-size:11.5px; font-weight:700; display:inline-block; max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${sessionLabel}">
            ${sessionLabel}
          </span>
        </td>
        <td class="text-center">
          <span style="background:#DCFCE7; color:#166534; padding:2px 9px; border-radius:999px; font-size:11.5px; font-weight:700;">
            +${hoursEarned} ชม.
          </span>
        </td>
        <td style="font-size:11.5px; color:#64748B;">${new Date(c.checkedInAt).toLocaleString('th-TH')}</td>
        <td class="text-center">
          <button type="button" 
            title="ยกเลิก Check-in และหักชั่วโมงคืน" 
            onclick="window.deleteEventCheckIn('${event.id}', '${c.studentCode}', '${c.nameTh}', ${c.trainingRecordId || 'null'}, '${c.sessionId || ''}')" 
            style="background:#FEE2E2; border:1px solid #FECACA; color:#DC2626; border-radius:8px; padding:5px 8px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; transition:background 0.15s ease;">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              <line x1="10" y1="11" x2="10" y2="17"></line>
              <line x1="14" y1="11" x2="14" y2="17"></line>
            </svg>
          </button>
        </td>
      </tr>
    `;
  }).join('');
};

window.filterCheckInList = function() {
  window.renderSelectedEventCheckins();
};
window.filterCheckInListByMajor = window.filterCheckInList;

window.submitEventCheckIn = async function() {
  const selectEl = document.getElementById('checkin-event-select') as HTMLSelectElement | null;
  const sessionSelectEl = document.getElementById('checkin-session-select') as HTMLSelectElement | null;
  const codesEl = document.getElementById('checkin-student-codes') as HTMLTextAreaElement | null;
  const bannerEl = document.getElementById('checkin-result-banner');

  const eventId = selectEl?.value;
  const sessionId = sessionSelectEl?.value || 'ALL';
  const studentCodesInput = codesEl?.value?.trim();

  if (!eventId) {
    alert('กรุณาเลือกกิจกรรมอบรมก่อน');
    return;
  }
  if (!studentCodesInput) {
    alert('กรุณากรอกหรือวางรหัสนิสิตอย่างน้อย 1 รหัส');
    return;
  }

  try {
    const res = await fetch(`/api/admin/super-admin/events/${encodeURIComponent(eventId)}/checkin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentCodesInput, sessionId }),
    });
    const data = await res.json();
    if (data.success) {
      if (codesEl) codesEl.value = '';
      if (bannerEl) {
        bannerEl.style.display = 'block';
        bannerEl.style.background = '#DCFCE7';
        bannerEl.style.border = '1px solid #86EFAC';
        bannerEl.style.color = '#166534';
        let extra = '';
        if (data.duplicateCount > 0) extra += ` (ซ้ำในรอบนี้ ${data.duplicateCount} คน)`;
        if (data.notFoundCodes && data.notFoundCodes.length > 0) {
          extra += ` | ⚠️ ไม่พบรหัสนิสิตในฐานข้อมูล: ${data.notFoundCodes.join(', ')}`;
        }
        bannerEl.textContent = `✅ ${data.message}${extra}`;
      }
      await window.loadSuperAdminOverview();
      await loadDashboardSummary();
      await loadStudents();
      if (selectEl) {
        selectEl.value = eventId;
        window.renderSelectedEventCheckins();
      }
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'บันทึก Check-in ไม่สำเร็จ'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// =========================================================================
// [SCRUM-63] นำเข้ารายชื่อนิสิตเข้าร่วมกิจกรรมอบรมจากไฟล์ Excel / CSV (Preview & Confirm)
// =========================================================================
let currentCheckInImportReadyCodes: string[] = [];
let currentCheckInImportEventId = '';
let currentCheckInImportSessionId = 'ALL';

window.openCheckInImportModal = function() {
  const selectEl = document.getElementById('checkin-event-select') as HTMLSelectElement | null;
  const sessionSelectEl = document.getElementById('checkin-session-select') as HTMLSelectElement | null;
  const eventId = selectEl?.value;
  if (!eventId) {
    alert('กรุณาเลือกกิจกรรมอบรมที่ต้องการนำเข้ารายชื่อก่อน');
    return;
  }

  const events = (typeof superAdminData !== 'undefined' && superAdminData?.trainingEvents) ? superAdminData.trainingEvents : [];
  const event = events.find((e: any) => e.id === eventId);

  currentCheckInImportEventId = eventId;
  currentCheckInImportSessionId = sessionSelectEl?.value || 'ALL';

  const eventTitleEl = document.getElementById('checkin-import-event-title');
  const sessionTitleEl = document.getElementById('checkin-import-session-title');
  if (eventTitleEl) {
    eventTitleEl.textContent = event
      ? `[${event.skillType} Skill] ${event.title}`
      : (selectEl?.options[selectEl.selectedIndex]?.text || eventId);
  }
  if (sessionTitleEl) {
    const selectedSessionText =
      sessionSelectEl?.options[sessionSelectEl.selectedIndex]?.text ||
      (event ? `ทั้งกิจกรรม (+${event.creditedHours} ชม.)` : 'ทั้งกิจกรรม');
    sessionTitleEl.textContent = selectedSessionText;
  }

  const modal = document.getElementById('checkin-import-modal');
  if (modal) {
    modal.style.display = 'flex';
    window.resetCheckInImportFile();
  }
};

window.closeCheckInImportModal = function() {
  const modal = document.getElementById('checkin-import-modal');
  if (modal) modal.style.display = 'none';
  window.resetCheckInImportFile();
};

window.resetCheckInImportFile = function() {
  currentCheckInImportReadyCodes = [];
  const fileInput = document.getElementById('checkin-import-file-input') as HTMLInputElement | null;
  if (fileInput) fileInput.value = '';

  const uploadZone = document.getElementById('checkin-import-upload-zone');
  const fileWrap = document.getElementById('checkin-import-selected-file-wrap');
  const previewWrap = document.getElementById('checkin-import-preview-wrap');
  const loading = document.getElementById('checkin-import-loading');
  const btnConfirm = document.getElementById('btn-confirm-checkin-import');

  if (uploadZone) uploadZone.style.display = 'block';
  if (fileWrap) fileWrap.style.display = 'none';
  if (previewWrap) previewWrap.style.display = 'none';
  if (loading) loading.style.display = 'none';
  if (btnConfirm) btnConfirm.style.display = 'none';
};

window.handleCheckInImportDrop = function(e: DragEvent) {
  e.preventDefault();
  const uploadZone = document.getElementById('checkin-import-upload-zone');
  if (uploadZone) {
    uploadZone.style.borderColor = '#CBD5E1';
    uploadZone.style.background = '#F8FAFC';
  }
  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
    processCheckInImportFile(e.dataTransfer.files[0]);
  }
};

window.handleCheckInImportFileSelect = function(e: any) {
  if (e.target.files && e.target.files.length > 0) {
    processCheckInImportFile(e.target.files[0]);
  }
};

async function processCheckInImportFile(file: File) {
  if (!file) return;

  const validExts = ['.xlsx', '.xls', '.csv'];
  const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
  if (!validExts.includes(ext)) {
    alert('กรุณาเลือกไฟล์ Excel (.xlsx, .xls) หรือ .csv เท่านั้น');
    return;
  }

  const uploadZone = document.getElementById('checkin-import-upload-zone');
  const fileWrap = document.getElementById('checkin-import-selected-file-wrap');
  const fileNameEl = document.getElementById('checkin-import-selected-file-name');
  const loading = document.getElementById('checkin-import-loading');
  const previewWrap = document.getElementById('checkin-import-preview-wrap');
  const btnConfirm = document.getElementById('btn-confirm-checkin-import');

  if (uploadZone) uploadZone.style.display = 'none';
  if (fileWrap) fileWrap.style.display = 'flex';
  if (fileNameEl) fileNameEl.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
  if (loading) loading.style.display = 'block';
  if (previewWrap) previewWrap.style.display = 'none';
  if (btnConfirm) btnConfirm.style.display = 'none';

  const formData = new FormData();
  formData.append('file', file);
  formData.append('sessionId', currentCheckInImportSessionId);

  try {
    const res = await fetch(
      `/api/admin/super-admin/events/${encodeURIComponent(currentCheckInImportEventId)}/checkin-import-preview`,
      {
        method: 'POST',
        body: formData,
      }
    );
    const data = await res.json();
    if (loading) loading.style.display = 'none';

    if (!data.success) {
      alert(data.message || 'ไม่สามารถอ่านไฟล์ได้');
      window.resetCheckInImportFile();
      return;
    }

    currentCheckInImportReadyCodes = data.readyCodes || [];
    const items = data.items || [];
    const summary = data.summary || {};
    const creditedHours = data.eventInfo?.creditedHours ?? 0;

    const totalEl = document.getElementById('checkin-import-stat-total');
    const readyEl = document.getElementById('checkin-import-stat-ready');
    const dupEl = document.getElementById('checkin-import-stat-duplicate');
    const notFoundEl = document.getElementById('checkin-import-stat-notfound');
    const previewCountEl = document.getElementById('checkin-import-preview-count');
    const tbody = document.getElementById('checkin-import-preview-tbody');

    if (totalEl) totalEl.textContent = String(summary.totalCount ?? items.length);
    if (readyEl) readyEl.textContent = String(summary.readyCount ?? 0);
    if (dupEl) dupEl.textContent = String(summary.duplicateCount ?? 0);
    if (notFoundEl) notFoundEl.textContent = String(summary.notFoundCount ?? 0);
    if (previewCountEl) previewCountEl.textContent = String(items.length);

    if (tbody) {
      if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="padding:20px; text-align:center; color:#E11D48;">ไม่พบรหัสนิสิตในไฟล์นี้</td></tr>`;
      } else {
        tbody.innerHTML = items
          .map((item: any) => {
            let statusHtml = '';
            let rowBg = '';
            if (item.status === 'READY') {
              statusHtml = `<span style="color:#059669; font-weight:700;">✅ พร้อมบันทึก (+${creditedHours} ชม.)</span>`;
            } else if (item.status === 'DUPLICATE') {
              statusHtml = `<span style="color:#D97706; font-weight:600;">🔄 เช็คอินในรอบนี้แล้ว</span>`;
              rowBg = 'background:#FFFBEB;';
            } else {
              statusHtml = `<span style="color:#E11D48; font-weight:600;">⚠️ ไม่พบรหัสนิสิตในระบบ</span>`;
              rowBg = 'background:#FFF1F2;';
            }
            const yearBadge = item.year
              ? `<span style="background:#E0E7FF; color:#3730A3; padding:2px 8px; border-radius:9999px; font-size:11px; font-weight:600;">ปี ${item.year}</span>`
              : '-';

            return `
              <tr style="border-bottom:1px solid #F1F5F9; ${rowBg}">
                <td style="padding:7px 10px; font-weight:700; font-family:monospace; color:#1E293B;">${escapeHtmlText(item.studentCode)}</td>
                <td style="padding:7px 10px; color:#334155;">${escapeHtmlText(item.nameTh || '-')}</td>
                <td style="padding:7px 10px; color:#4338CA; font-weight:600;">${escapeHtmlText(item.major || '-')}</td>
                <td style="padding:7px 10px; text-align:center;">${yearBadge}</td>
                <td style="padding:7px 10px;">${statusHtml}</td>
              </tr>
            `;
          })
          .join('');
      }
    }

    if (previewWrap) previewWrap.style.display = 'block';

    if (currentCheckInImportReadyCodes.length > 0 && btnConfirm) {
      const btnText = document.getElementById('btn-confirm-checkin-import-text');
      if (btnText) {
        btnText.textContent = `ยืนยันบันทึก Check-in (${currentCheckInImportReadyCodes.length} คน)`;
      }
      btnConfirm.style.display = 'inline-flex';
    }
  } catch (err) {
    console.error('Check-in import preview error:', err);
    if (loading) loading.style.display = 'none';
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
    window.resetCheckInImportFile();
  }
}

// ===== นำเข้าสถานประกอบการเข้า Master Data จากไฟล์ (สถานะ "คณะ ICT เป็นผู้เพิ่ม") =====
// เก็บไฟล์ไว้ส่งซ้ำตอนยืนยัน (server อ่านไฟล์ใหม่และตรวจซ้ำกับ Master Data ล่าสุดอีกครั้ง)
let currentCompanyImportFile: File | null = null;

window.openCompanyImportModal = function() {
  const modal = document.getElementById('company-import-modal');
  if (modal) {
    modal.style.display = 'flex';
    window.resetCompanyImportFile();
  }
};

window.closeCompanyImportModal = function() {
  const modal = document.getElementById('company-import-modal');
  if (modal) modal.style.display = 'none';
  window.resetCompanyImportFile();
};

window.resetCompanyImportFile = function() {
  currentCompanyImportFile = null;
  const fileInput = document.getElementById('company-import-file-input') as HTMLInputElement | null;
  if (fileInput) fileInput.value = '';
  const show = (id: string, display: string) => {
    const el = document.getElementById(id);
    if (el) el.style.display = display;
  };
  show('company-import-upload-zone', 'block');
  show('company-import-selected-file-wrap', 'none');
  show('company-import-preview-wrap', 'none');
  show('company-import-loading', 'none');
  show('btn-confirm-company-import', 'none');
};

window.handleCompanyImportDrop = function(e: DragEvent) {
  e.preventDefault();
  const uploadZone = document.getElementById('company-import-upload-zone');
  if (uploadZone) {
    uploadZone.style.borderColor = '#CBD5E1';
    uploadZone.style.background = '#F8FAFC';
  }
  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
    processCompanyImportFile(e.dataTransfer.files[0]);
  }
};

window.handleCompanyImportFileSelect = function(e: any) {
  if (e.target.files && e.target.files.length > 0) {
    processCompanyImportFile(e.target.files[0]);
  }
};

async function processCompanyImportFile(file: File) {
  if (!file) return;
  const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
  if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
    alert('กรุณาเลือกไฟล์ Excel (.xlsx, .xls) หรือ .csv เท่านั้น');
    return;
  }

  const uploadZone = document.getElementById('company-import-upload-zone');
  const fileWrap = document.getElementById('company-import-selected-file-wrap');
  const fileNameEl = document.getElementById('company-import-selected-file-name');
  const loading = document.getElementById('company-import-loading');
  const previewWrap = document.getElementById('company-import-preview-wrap');
  const btnConfirm = document.getElementById('btn-confirm-company-import');
  const btnText = document.getElementById('btn-confirm-company-import-text');

  if (uploadZone) uploadZone.style.display = 'none';
  if (fileWrap) fileWrap.style.display = 'flex';
  if (fileNameEl) fileNameEl.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
  if (loading) loading.style.display = 'block';
  if (previewWrap) previewWrap.style.display = 'none';
  if (btnConfirm) btnConfirm.style.display = 'none';

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch('/api/admin/super-admin/companies/import-preview', { method: 'POST', body: formData });
    const data = await res.json();
    if (loading) loading.style.display = 'none';
    if (!data.success) {
      alert(data.message || 'ไม่สามารถอ่านไฟล์ได้');
      window.resetCompanyImportFile();
      return;
    }

    currentCompanyImportFile = file;
    const items = data.items || [];
    const summary = data.summary || {};
    const setText = (id: string, value: unknown) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(value ?? 0);
    };
    setText('company-import-stat-total', summary.totalCount ?? items.length);
    setText('company-import-stat-ready', summary.readyCount);
    setText('company-import-stat-existing', summary.existingCount);
    setText('company-import-stat-duplicate', summary.duplicateCount);
    setText('company-import-preview-count', items.length);

    const esc = escapePendingCompanyHtml;
    const tbody = document.getElementById('company-import-preview-tbody');
    if (tbody) {
      tbody.innerHTML = items.map((item: any) => {
        let statusHtml = '<span style="color:#059669; font-weight:700;">✅ พร้อมนำเข้า</span>';
        let rowBg = '';
        if (item.status === 'EXISTING') {
          statusHtml = `<span style="color:#D97706; font-weight:600;">🔄 มีแล้ว (${esc(item.existingName)})</span>`;
          rowBg = 'background:#FFFBEB;';
        } else if (item.status === 'DUPLICATE_IN_FILE') {
          statusHtml = '<span style="color:#E11D48; font-weight:600;">⚠️ ชื่อซ้ำกับแถวก่อนหน้าในไฟล์</span>';
          rowBg = 'background:#FFF1F2;';
        }
        const contact = [item.hrContactName, item.hrPhone].filter(Boolean).map(esc).join(' · ') || '-';
        return `
          <tr style="border-top:1px solid #F1F5F9; ${rowBg}">
            <td style="padding:7px 10px; text-align:center; color:#94A3B8;">${esc(item.rowNumber)}</td>
            <td style="padding:7px 10px; font-weight:600; color:#1E293B;">${esc(item.nameTh)}${item.nameEn ? `<div style="font-weight:400; color:#64748B; font-size:11px;">${esc(item.nameEn)}</div>` : ''}</td>
            <td style="padding:7px 10px; color:#475569;">${esc(item.province || '-')}</td>
            <td style="padding:7px 10px; color:#475569;">${contact}</td>
            <td style="padding:7px 10px;">${statusHtml}</td>
          </tr>`;
      }).join('');
    }
    if (previewWrap) previewWrap.style.display = 'block';

    const readyCount = Number(summary.readyCount) || 0;
    if (btnConfirm && readyCount > 0) {
      btnConfirm.style.display = 'inline-flex';
      if (btnText) btnText.textContent = `ยืนยันนำเข้า ${readyCount} บริษัท`;
    }
  } catch (err) {
    console.error('Company import preview error:', err);
    if (loading) loading.style.display = 'none';
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
    window.resetCompanyImportFile();
  }
}

window.confirmCompanyImport = async function() {
  if (!currentCompanyImportFile) return;
  const btnConfirm = document.getElementById('btn-confirm-company-import') as HTMLButtonElement | null;
  const btnText = document.getElementById('btn-confirm-company-import-text');
  const origText = btnText ? btnText.textContent : 'ยืนยันนำเข้า';
  if (btnConfirm) btnConfirm.disabled = true;
  if (btnText) btnText.textContent = 'กำลังนำเข้า...';

  const formData = new FormData();
  formData.append('file', currentCompanyImportFile);
  try {
    const res = await fetch('/api/admin/super-admin/companies/import-confirm', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
      alert('✅ ' + data.message);
      window.closeCompanyImportModal();
      await window.loadSuperAdminOverview();
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'นำเข้าไม่สำเร็จ'));
    }
  } catch (err) {
    console.error('Confirm company import error:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  } finally {
    if (btnConfirm) btnConfirm.disabled = false;
    if (btnText) btnText.textContent = origText;
  }
};

window.confirmCheckInImport = async function() {
  if (!currentCheckInImportEventId || currentCheckInImportReadyCodes.length === 0) return;

  const btnConfirm = document.getElementById('btn-confirm-checkin-import') as HTMLButtonElement | null;
  const btnText = document.getElementById('btn-confirm-checkin-import-text');
  const origText = btnText ? btnText.textContent : 'ยืนยันบันทึก Check-in';

  if (btnConfirm) btnConfirm.disabled = true;
  if (btnText) btnText.textContent = 'กำลังบันทึกชั่วโมง...';

  try {
    const res = await fetch(
      `/api/admin/super-admin/events/${encodeURIComponent(currentCheckInImportEventId)}/checkin`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentCodesInput: currentCheckInImportReadyCodes,
          sessionId: currentCheckInImportSessionId,
        }),
      }
    );
    const data = await res.json();
    if (data.success) {
      const selectEl = document.getElementById('checkin-event-select') as HTMLSelectElement | null;
      const bannerEl = document.getElementById('checkin-result-banner');
      if (bannerEl) {
        bannerEl.style.display = 'block';
        bannerEl.style.background = '#DCFCE7';
        bannerEl.style.border = '1px solid #86EFAC';
        bannerEl.style.color = '#166534';
        bannerEl.textContent = `✅ นำเข้าจากไฟล์สำเร็จ: ${data.message}`;
      }
      window.closeCheckInImportModal();
      await window.loadSuperAdminOverview();
      await loadDashboardSummary();
      await loadStudents();
      if (selectEl) {
        selectEl.value = currentCheckInImportEventId;
        window.renderSelectedEventCheckins();
      }
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'บันทึก Check-in ไม่สำเร็จ'));
    }
  } catch (err) {
    console.error('Confirm check-in import error:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  } finally {
    if (btnConfirm) btnConfirm.disabled = false;
    if (btnText && origText) btnText.textContent = origText;
  }
};

window.deleteEventCheckIn = async function(eventId, studentCode, nameTh, trainingRecordId, sessionId) {
  const confirmMsg = `ยืนยันการยกเลิก Check-in ของ "${nameTh}" (${studentCode}) หรือไม่?\n\n* ระบบจะลบรายการนี้ออกจากกิจกรรม และหักชั่วโมงอบรมออกจากนิสิตทันที`;
  if (!confirm(confirmMsg)) return;

  try {
    let url = `/api/admin/super-admin/events/${encodeURIComponent(eventId)}/checkin/${encodeURIComponent(studentCode)}?`;
    if (trainingRecordId) url += `trainingRecordId=${trainingRecordId}&`;
    if (sessionId) url += `sessionId=${encodeURIComponent(sessionId)}`;

    const res = await fetch(url, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.success) {
      alert(data.message || 'ยกเลิก Check-in สำเร็จ');
      await window.loadSuperAdminOverview();
      await loadDashboardSummary();
      await loadStudents();
      const selectEl = document.getElementById('checkin-event-select') as HTMLSelectElement | null;
      if (selectEl) {
        selectEl.value = eventId;
        window.renderSelectedEventCheckins();
      }
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'ยกเลิก Check-in ไม่สำเร็จ'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

window.deleteAllEventCheckIns = async function() {
  const selectEl = document.getElementById('checkin-event-select') as HTMLSelectElement | null;
  const filterMajorEl = document.getElementById('checkin-filter-major') as HTMLSelectElement | null;
  const filterYearEl = document.getElementById('checkin-filter-year') as HTMLSelectElement | null;
  const filterSessionEl = document.getElementById('checkin-filter-session') as HTMLSelectElement | null;
  const eventId = selectEl?.value;
  if (!eventId) return;

  const event = (superAdminData.trainingEvents || []).find((e: any) => e.id === eventId);
  if (!event) return;

  const selectedMajor = filterMajorEl ? filterMajorEl.value : 'ALL';
  const selectedYear = filterYearEl ? filterYearEl.value : 'ALL';
  const selectedSession = filterSessionEl ? filterSessionEl.value : 'ALL';
  const isMajorFiltered = selectedMajor && selectedMajor !== 'ALL';
  const isYearFiltered = selectedYear && selectedYear !== 'ALL';
  const isSessionFiltered = selectedSession && selectedSession !== 'ALL';
  const isFiltered = isMajorFiltered || isYearFiltered || isSessionFiltered;

  const targetCheckIns = (event.checkIns || []).filter((c: any) => {
    if (isMajorFiltered && normalizeMajorName(c.major) !== selectedMajor) return false;
    if (isYearFiltered) {
      const y = c.studentCode ? c.studentCode.substring(0, 2) : '';
      if (y !== selectedYear) return false;
    }
    if (isSessionFiltered) {
      if (c.sessionId !== selectedSession && c.sessionId !== 'ALL') return false;
    }
    return true;
  });

  if (targetCheckIns.length === 0) {
    alert('ไม่พบนิสิตตามเงื่อนไขที่เลือก');
    return;
  }

  const descList: string[] = [];
  if (isSessionFiltered) descList.push(`ช่วง ${selectedSession}`);
  if (isMajorFiltered) descList.push(selectedMajor);
  if (isYearFiltered) descList.push(`ปี ${selectedYear}`);
  const scopeMsg = isFiltered ? descList.join(' ') : 'ทั้งหมด';

  const confirmMsg = `⚠️ ยืนยันการยกเลิก Check-in นิสิต ${scopeMsg} จำนวน ${targetCheckIns.length} รายการ หรือไม่?\n\n* ระบบจะลบรายการและหักชั่วโมงอบรมคืนให้นิสิตทุกคนในกลุ่มนี้ทันที`;
  if (!confirm(confirmMsg)) return;

  try {
    let url = `/api/admin/super-admin/events/${encodeURIComponent(eventId)}/checkin-all?major=${encodeURIComponent(selectedMajor)}&year=${encodeURIComponent(selectedYear)}&sessionId=${encodeURIComponent(selectedSession)}`;
    const res = await fetch(url, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.success) {
      alert(`✅ ${data.message || 'ยกเลิก Check-in เรียบร้อยแล้ว'}`);
      await window.loadSuperAdminOverview();
      await loadDashboardSummary();
      await loadStudents();
      if (selectEl) {
        selectEl.value = eventId;
        window.renderSelectedEventCheckins();
      }
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'ยกเลิก Check-in ไม่สำเร็จ'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// WORKSPACE 4: ฐานข้อมูลสถานประกอบการกลาง (Company Master Data)
// =========================================================================
const PENDING_COMPANIES_COLLAPSED_PAGE_SIZE = 3;
const PENDING_COMPANIES_EXPANDED_PAGE_SIZE = 10;
let pendingCompaniesPage = 1;
let pendingCompaniesSearch = '';
let pendingCompaniesSearchTimeout: ReturnType<typeof setTimeout> | null = null;
let pendingCompaniesExpanded = true;
const selectedPendingCompanyIds = new Set<string>();
const pendingCompanyMergeTargets = new Map<string, string>();
let pendingCompanyBulkInProgress = false;
let pendingCompanyBulkToastTimeout: ReturnType<typeof setTimeout> | null = null;

function escapePendingCompanyHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, character => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

window.setPendingCompanySearch = function(event) {
  event.stopPropagation();
  const searchInput = event.currentTarget as HTMLInputElement;
  const clearButton = document.getElementById('pending-companies-search-clear');
  pendingCompaniesSearch = searchInput.value.trim().toLowerCase();
  pendingCompaniesPage = 1;
  if (clearButton) clearButton.style.display = searchInput.value ? 'block' : 'none';

  if (pendingCompaniesSearchTimeout) clearTimeout(pendingCompaniesSearchTimeout);
  pendingCompaniesSearchTimeout = setTimeout(() => {
    pendingCompaniesSearchTimeout = null;
    renderPendingCompaniesTable();
  }, 200);
};

window.clearPendingCompanySearch = function(event) {
  event.preventDefault();
  event.stopPropagation();
  const searchInput = document.getElementById('pending-companies-search') as HTMLInputElement | null;
  if (!searchInput) return;
  searchInput.value = '';
  pendingCompaniesSearch = '';
  pendingCompaniesPage = 1;
  const clearButton = document.getElementById('pending-companies-search-clear');
  if (clearButton) clearButton.style.display = 'none';
  if (pendingCompaniesSearchTimeout) {
    clearTimeout(pendingCompaniesSearchTimeout);
    pendingCompaniesSearchTimeout = null;
  }
  renderPendingCompaniesTable();
  searchInput.focus();
};

window.togglePendingCompanies = function(event) {
  event.stopPropagation();
  const toggleButton = document.getElementById('pending-companies-toggle');
  const toggleIcon = document.getElementById('pending-companies-toggle-icon');
  if (!toggleButton) return;

  pendingCompaniesExpanded = !pendingCompaniesExpanded;
  pendingCompaniesPage = 1;
  toggleButton.setAttribute('aria-expanded', String(pendingCompaniesExpanded));
  if (toggleIcon) toggleIcon.style.transform = pendingCompaniesExpanded ? 'rotate(180deg)' : 'rotate(0deg)';
  renderPendingCompaniesTable();
};

function updatePendingCompanySelectionUi() {
  const tbody = document.getElementById('pending-companies-tbody');
  const visibleCheckboxes = tbody?.querySelectorAll<HTMLInputElement>('.pending-company-checkbox') || [];
  const headerCheckbox = document.getElementById('select-all-pending-companies') as HTMLInputElement | null;
  const selectedVisibleCount = [...visibleCheckboxes].filter(checkbox => checkbox.checked).length;
  visibleCheckboxes.forEach(checkbox => {
    checkbox.disabled = pendingCompanyBulkInProgress;
  });
  if (headerCheckbox) {
    headerCheckbox.checked = visibleCheckboxes.length > 0 && selectedVisibleCount === visibleCheckboxes.length;
    headerCheckbox.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < visibleCheckboxes.length;
    headerCheckbox.disabled = pendingCompanyBulkInProgress;
  }

  const bulkActions = document.getElementById('pending-companies-bulk-actions');
  const selectedCount = document.getElementById('pending-companies-selected-count');
  const confirmLabel = document.getElementById('pending-companies-bulk-confirm-label');
  const confirmButton = document.getElementById('pending-companies-bulk-confirm') as HTMLButtonElement | null;
  const mergeLabel = document.getElementById('pending-companies-bulk-merge-label');
  const mergeButton = document.getElementById('pending-companies-bulk-merge') as HTMLButtonElement | null;
  const mergeTargetSelect = document.getElementById('pending-companies-bulk-merge-target') as HTMLSelectElement | null;
  const clearButton = document.getElementById('pending-companies-clear-selection') as HTMLButtonElement | null;
  tbody?.querySelectorAll<HTMLButtonElement>('[data-pending-action]').forEach(button => {
    button.disabled = pendingCompanyBulkInProgress;
  });
  if (bulkActions) bulkActions.style.display = selectedPendingCompanyIds.size ? 'flex' : 'none';
  if (selectedCount) selectedCount.textContent = `เลือกแล้ว ${selectedPendingCompanyIds.size} รายการ`;
  if (confirmLabel) confirmLabel.textContent = `ยืนยันเข้า Master Data (${selectedPendingCompanyIds.size})`;
  if (mergeLabel) mergeLabel.textContent = `ยุบรวมชื่อซ้ำ (${selectedPendingCompanyIds.size})`;
  if (confirmButton) confirmButton.disabled = pendingCompanyBulkInProgress || selectedPendingCompanyIds.size === 0;
  if (mergeButton) mergeButton.disabled = pendingCompanyBulkInProgress || selectedPendingCompanyIds.size === 0;
  if (mergeTargetSelect) {
    const selectedTargets = [...selectedPendingCompanyIds].map(id => pendingCompanyMergeTargets.get(id) || '');
    const firstTarget = selectedTargets[0] || '';
    mergeTargetSelect.value = firstTarget && selectedTargets.every(target => target === firstTarget) ? firstTarget : '';
    mergeTargetSelect.disabled = pendingCompanyBulkInProgress || selectedPendingCompanyIds.size === 0;
  }
  if (clearButton) clearButton.disabled = pendingCompanyBulkInProgress;
}

window.togglePendingCompanySelection = function(event, companyId) {
  event.stopPropagation();
  const checkbox = event.currentTarget as HTMLInputElement;
  if (checkbox.checked) {
    selectedPendingCompanyIds.add(companyId);
  } else {
    selectedPendingCompanyIds.delete(companyId);
  }

  const row = checkbox.closest('tr');
  if (row) row.classList.toggle('bg-blue-50/50', checkbox.checked);
  updatePendingCompanySelectionUi();
};

window.selectAllPendingCompanies = function(event, companyIds) {
  event.stopPropagation();
  const checkbox = event.currentTarget as HTMLInputElement;
  companyIds.forEach(id => {
    if (checkbox.checked) {
      selectedPendingCompanyIds.add(id);
    } else {
      selectedPendingCompanyIds.delete(id);
    }
  });

  document.querySelectorAll<HTMLInputElement>('#pending-companies-tbody .pending-company-checkbox').forEach(rowCheckbox => {
    rowCheckbox.checked = checkbox.checked;
    rowCheckbox.closest('tr')?.classList.toggle('bg-blue-50/50', checkbox.checked);
  });
  updatePendingCompanySelectionUi();
};

window.setPendingCompanyBulkMergeTarget = function(event) {
  event.stopPropagation();
  if (pendingCompanyBulkInProgress) return;
  const mergeTargetSelect = event.currentTarget as HTMLSelectElement;
  const mergeIntoCompanyId = mergeTargetSelect.value;
  selectedPendingCompanyIds.forEach(id => {
    if (mergeIntoCompanyId) {
      pendingCompanyMergeTargets.set(id, mergeIntoCompanyId);
    } else {
      pendingCompanyMergeTargets.delete(id);
    }
  });
  document.querySelectorAll<HTMLSelectElement>('#pending-companies-tbody [data-merge-company-id]').forEach(select => {
    const companyId = select.dataset.mergeCompanyId || '';
    if (selectedPendingCompanyIds.has(companyId)) select.value = mergeIntoCompanyId;
  });
  updatePendingCompanySelectionUi();
};

window.clearPendingCompanySelection = function(event) {
  event.stopPropagation();
  if (pendingCompanyBulkInProgress) return;
  selectedPendingCompanyIds.clear();
  pendingCompanyMergeTargets.clear();
  document.querySelectorAll<HTMLInputElement>('#pending-companies-tbody .pending-company-checkbox').forEach(checkbox => {
    checkbox.checked = false;
    checkbox.closest('tr')?.classList.remove('bg-blue-50/50');
  });
  updatePendingCompanySelectionUi();
};

function showPendingCompanyBulkToast(message: string, hasFailures: boolean) {
  const toast = document.getElementById('pending-companies-bulk-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.style.display = 'block';
  toast.style.background = hasFailures ? '#FEF2F2' : '#ECFDF5';
  toast.style.border = `1px solid ${hasFailures ? '#FECACA' : '#A7F3D0'}`;
  toast.style.color = hasFailures ? '#991B1B' : '#065F46';
  if (pendingCompanyBulkToastTimeout) clearTimeout(pendingCompanyBulkToastTimeout);
  pendingCompanyBulkToastTimeout = setTimeout(() => {
    pendingCompanyBulkToastTimeout = null;
    toast.style.display = 'none';
  }, 5000);
}

async function submitPendingCompanyConfirmation(id: string) {
  const standardizedNameTh = document.getElementById(`std-name-${id}`)?.value?.trim();
  try {
    const res = await fetch(`/api/admin/super-admin/companies/${encodeURIComponent(id)}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ standardizedNameTh, status: 'VERIFIED' }),
    });
    const data = await res.json();
    return {
      success: Boolean(data.success),
      message: data.message || 'ไม่สามารถยืนยันได้',
    };
  } catch (err) {
    console.error(`Failed to confirm pending company ${id}:`, err);
    return { success: false, message: 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์' };
  }
}

async function submitPendingCompanyMerge(id: string, mergeIntoCompanyId: string) {
  try {
    const res = await fetch(`/api/admin/super-admin/companies/${encodeURIComponent(id)}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mergeIntoCompanyId }),
    });
    const data = await res.json();
    return {
      success: Boolean(data.success),
      message: data.message || 'ไม่สามารถยุบรวมได้',
    };
  } catch (err) {
    console.error(`Failed to merge pending company ${id}:`, err);
    return { success: false, message: 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์' };
  }
}

window.confirmSelectedPendingCompanies = async function(event) {
  event.stopPropagation();
  if (pendingCompanyBulkInProgress || selectedPendingCompanyIds.size === 0) return;
  const companyIds = [...selectedPendingCompanyIds];
  if (!window.confirm(`ยืนยันเพิ่ม ${companyIds.length} บริษัทเข้า Master Data ใช่หรือไม่?`)) return;

  pendingCompanyBulkInProgress = true;
  updatePendingCompanySelectionUi();
  let successCount = 0;
  let failureCount = 0;
  try {
    for (const id of companyIds) {
      const result = await submitPendingCompanyConfirmation(id);
      if (result.success) {
        successCount += 1;
        selectedPendingCompanyIds.delete(id);
      } else {
        failureCount += 1;
        console.error(`Could not confirm pending company ${id}: ${result.message}`);
      }
    }

    if (successCount > 0) await window.loadSuperAdminOverview();
    showPendingCompanyBulkToast(
      failureCount > 0
        ? `เพิ่มสำเร็จ ${successCount} รายการ และไม่สำเร็จ ${failureCount} รายการ`
        : `เพิ่มสำเร็จ ${successCount} รายการ`,
      failureCount > 0
    );
  } finally {
    pendingCompanyBulkInProgress = false;
    updatePendingCompanySelectionUi();
  }
};

window.mergeSelectedPendingCompanies = async function(event) {
  event.stopPropagation();
  if (pendingCompanyBulkInProgress || selectedPendingCompanyIds.size === 0) return;
  const companyIds = [...selectedPendingCompanyIds];
  const readyCount = companyIds.filter(id => pendingCompanyMergeTargets.get(id)).length;
  const missingTargetCount = companyIds.length - readyCount;
  if (readyCount === 0) {
    showPendingCompanyBulkToast('กรุณาเลือกบริษัทปลายทางจาก Dropdown ด้านบนหรือในแต่ละรายการก่อนยุบรวม', true);
    return;
  }
  const confirmationMessage = missingTargetCount > 0
    ? `ยุบรวมชื่อซ้ำ ${readyCount} บริษัทใช่หรือไม่? (ข้าม ${missingTargetCount} รายการที่ยังไม่ได้เลือกบริษัทปลายทาง)`
    : `ยุบรวมชื่อซ้ำ ${readyCount} บริษัทใช่หรือไม่?`;
  if (!window.confirm(confirmationMessage)) return;

  pendingCompanyBulkInProgress = true;
  updatePendingCompanySelectionUi();
  let successCount = 0;
  let failureCount = missingTargetCount;
  try {
    for (const id of companyIds) {
      const mergeIntoCompanyId = pendingCompanyMergeTargets.get(id);
      if (!mergeIntoCompanyId) continue;

      const result = await submitPendingCompanyMerge(id, mergeIntoCompanyId);
      if (result.success) {
        successCount += 1;
        selectedPendingCompanyIds.delete(id);
        pendingCompanyMergeTargets.delete(id);
      } else {
        failureCount += 1;
        console.error(`Could not merge pending company ${id}: ${result.message}`);
      }
    }

    if (successCount > 0) await window.loadSuperAdminOverview();
    showPendingCompanyBulkToast(
      failureCount > 0
        ? `ยุบรวมสำเร็จ ${successCount} รายการ และไม่สำเร็จ ${failureCount} รายการ`
        : `ยุบรวมสำเร็จ ${successCount} รายการ`,
      failureCount > 0
    );
  } finally {
    pendingCompanyBulkInProgress = false;
    updatePendingCompanySelectionUi();
  }
};

function renderPendingCompaniesTable() {
  const tbody = document.getElementById('pending-companies-tbody');
  if (!tbody) return;
  // บริษัทเดิมแต่จังหวัดใหม่ = ที่ปรึกษาตรวจ ไม่ขึ้นในตารางนี้ (SCRUM-193)
  const branchNote = document.getElementById('pending-companies-branch-note');
  const waitingBranches = Number(superAdminData.branchesWaitingAdvisor) || 0;
  if (branchNote) {
    branchNote.style.display = waitingBranches > 0 ? 'block' : 'none';
    branchNote.textContent = `บริษัทเดิมที่นิสิตกรอกจังหวัดใหม่อีก ${waitingBranches} แห่ง อาจารย์ที่ปรึกษาเป็นผู้ตรวจ ไม่ต้องทำที่นี่`;
  }
  const allCompanies = superAdminData.companyMasterData || [];
  const pendingList = allCompanies.filter(c => c.status === 'PENDING_REVIEW');
  const pendingCompanyIds = new Set(pendingList.map(company => String(company.id)));
  selectedPendingCompanyIds.forEach(id => {
    if (!pendingCompanyIds.has(id)) {
      selectedPendingCompanyIds.delete(id);
      pendingCompanyMergeTargets.delete(id);
    }
  });
  const verifiedList = allCompanies.filter(c => c.status === 'VERIFIED' || c.status === 'PARTNER');
  const mergeOptions = `<option value="">-- หรือเลือกยุบรวมเข้ากับบริษัทเดิมที่มีอยู่แล้ว --</option>` +
    verifiedList.map(company => `<option value="${escapePendingCompanyHtml(company.id)}">${escapePendingCompanyHtml(company.nameTh)} (${escapePendingCompanyHtml(company.province)})</option>`).join('');
  const bulkMergeTargetSelect = document.getElementById('pending-companies-bulk-merge-target') as HTMLSelectElement | null;
  if (bulkMergeTargetSelect) bulkMergeTargetSelect.innerHTML = mergeOptions;
  const filteredList = pendingCompaniesSearch
    ? pendingList.filter(company => [
        company.nameTh,
        company.id,
        company.address,
        company.province,
        company.submittedByStudentName,
        company.submittedByStudentCode,
      ].some(value => String(value ?? '').toLowerCase().includes(pendingCompaniesSearch)))
    : pendingList;
  const pageSize = pendingCompaniesExpanded
    ? PENDING_COMPANIES_EXPANDED_PAGE_SIZE
    : PENDING_COMPANIES_COLLAPSED_PAGE_SIZE;
  const totalPages = Math.ceil(filteredList.length / pageSize);
  pendingCompaniesPage = Math.max(1, Math.min(pendingCompaniesPage, totalPages || 1));
  const pageStart = (pendingCompaniesPage - 1) * pageSize;
  const pageCompanies = filteredList.slice(pageStart, pageStart + pageSize);

  if (filteredList.length === 0) {
    const message = pendingCompaniesSearch
      ? 'ไม่พบบริษัทที่ตรงกับคำค้นหา'
      : '✅ ไม่มีรายการบริษัทใหม่ค้างตรวจสอบ (บริษัททั้งหมดในระบบได้รับการยืนยันเข้า Master Data แล้ว)';
    const messageClass = pendingCompaniesSearch ? 'text-gray-400' : 'text-emerald-700 font-semibold';
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-6 ${messageClass}">${message}</td></tr>`;
  } else {
    tbody.innerHTML = pageCompanies.map(company => {
      const id = escapePendingCompanyHtml(company.id);
      const name = escapePendingCompanyHtml(company.nameTh);
      const address = escapePendingCompanyHtml(company.address || 'รอตรวจสอบที่อยู่จากนิสิต');
      const province = escapePendingCompanyHtml(company.province || 'รอระบุจังหวัด');
      const studentName = escapePendingCompanyHtml(company.submittedByStudentName || 'นิสิตในระบบ');
      const studentCode = escapePendingCompanyHtml(company.submittedByStudentCode || '-');
      const isSelected = selectedPendingCompanyIds.has(String(company.id));
      const selectedMergeTarget = pendingCompanyMergeTargets.get(String(company.id)) || '';
      return `
        <tr class="${isSelected ? 'bg-blue-50/50' : ''}">
          <td>
            <div title="${name}" style="font-weight:700; color:#0F172A; font-size:14.5px; line-height:1.35; overflow-wrap:anywhere;">${name}</div>
            <div style="margin-top:2px; font-size:11.5px; color:#64748B;">รหัสอ้างอิง: ${id}</div>
          </td>
          <td>
            <div style="font-size:12.5px; color:#1E293B; line-height:1.45; overflow-wrap:anywhere;">${address}</div>
            <div style="margin-top:3px; font-size:11.5px; font-weight:600; color:#4338CA; display:inline-flex; align-items:center; gap:3px;">
              <span class="material-icons" style="font-size:13px;">location_on</span> ${province}
            </div>
          </td>
          <td>
            <div style="font-weight:700; color:#1E293B;">${studentName}</div>
            <div style="font-size:11.5px; color:#64748B;">รหัส ${studentCode}</div>
          </td>
          <td>
            <input type="text" id="std-name-${id}" class="input-field" value="${name}" placeholder="ปรับชื่อบริษัทให้เป็นมาตรฐาน..." style="font-size:12px; padding:6px 10px !important; margin-bottom:6px; font-weight:700;" />
            <select id="merge-into-${id}" data-merge-company-id="${id}" class="input-field" aria-label="เลือกบริษัทปลายทางสำหรับ ${name}" style="font-size:12px; padding:6px 34px 6px 10px !important;">
              ${mergeOptions.replace(
                `<option value="${selectedMergeTarget}">`,
                `<option value="${selectedMergeTarget}" selected>`
              )}
            </select>
          </td>
          <td class="text-center">
            <div style="display:flex; gap:6px; justify-content:center; flex-wrap:wrap;">
              <button type="button" data-pending-action="confirm" data-company-id="${id}"
                style="background:#10B981; color:white; border:none; padding:6px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                <span class="material-icons" style="font-size:14px;">check_circle</span> ยืนยันเข้า Master Data
              </button>
              <button type="button" data-pending-action="merge" data-company-id="${id}"
                style="background:#4338CA; color:white; border:none; padding:6px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                <span class="material-icons" style="font-size:14px;">merge_type</span> ยุบรวมชื่อซ้ำ
              </button>
              <button type="button" data-pending-action="delete" data-company-id="${id}"
                title="ลบรายการนี้ออกจากคิวตรวจสอบ"
                style="background:#FEF2F2; color:#DC2626; border:1px solid #FECACA; padding:6px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:3px;">
                <span class="material-icons" style="font-size:14px;">delete_outline</span> ลบ
              </button>
            </div>
          </td>
          <td class="text-center">
            <input type="checkbox" class="pending-company-checkbox" data-company-id="${id}"
              aria-label="เลือกบริษัท ${name}" ${isSelected ? 'checked' : ''}
              style="width:16px;height:16px;cursor:pointer;" />
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll<HTMLButtonElement>('[data-pending-action]').forEach(button => {
      button.addEventListener('click', () => {
        const id = button.dataset.companyId || '';
        if (button.dataset.pendingAction === 'merge') {
          window.mergePendingCompany(id);
        } else if (button.dataset.pendingAction === 'delete') {
          window.deleteMasterCompany(id);
        } else {
          window.confirmPendingCompany(id);
        }
      });
    });

    tbody.querySelectorAll<HTMLInputElement>('.pending-company-checkbox').forEach(checkbox => {
      checkbox.addEventListener('click', event => event.stopPropagation());
      checkbox.addEventListener('change', event => {
        const companyId = (event.currentTarget as HTMLInputElement).dataset.companyId || '';
        window.togglePendingCompanySelection(event, companyId);
      });
    });

    tbody.querySelectorAll<HTMLSelectElement>('[data-merge-company-id]').forEach(select => {
      select.addEventListener('change', event => {
        event.stopPropagation();
        const mergeSelect = event.currentTarget as HTMLSelectElement;
        const companyId = mergeSelect.dataset.mergeCompanyId || '';
        if (mergeSelect.value) {
          pendingCompanyMergeTargets.set(companyId, mergeSelect.value);
        } else {
          pendingCompanyMergeTargets.delete(companyId);
        }
        updatePendingCompanySelectionUi();
      });
    });
  }

  if (bulkMergeTargetSelect) {
    bulkMergeTargetSelect.onchange = event => window.setPendingCompanyBulkMergeTarget(event);
  }

  const selectAllCheckbox = document.getElementById('select-all-pending-companies') as HTMLInputElement | null;
  if (selectAllCheckbox) {
    selectAllCheckbox.onclick = event => event.stopPropagation();
    selectAllCheckbox.onchange = event => {
      window.selectAllPendingCompanies(event, pageCompanies.map(company => String(company.id)));
    };
  }
  updatePendingCompanySelectionUi();

  const pagination = document.getElementById('pending-companies-pagination');
  if (pagination) {
    const firstItem = filteredList.length ? pageStart + 1 : 0;
    const lastItem = Math.min(pageStart + pageSize, filteredList.length);
    const showPageButtons = filteredList.length > pageSize;
    pagination.innerHTML = `
      <span>แสดง ${firstItem}-${lastItem} จาก ${filteredList.length} รายการ</span>
      ${showPageButtons ? `
        <button type="button" data-page-direction="previous" ${pendingCompaniesPage <= 1 ? 'disabled' : ''}
          style="border:1px solid #CBD5E1; border-radius:6px; background:#FFFFFF; color:#334155; padding:5px 10px; cursor:${pendingCompaniesPage <= 1 ? 'not-allowed' : 'pointer'}; opacity:${pendingCompaniesPage <= 1 ? '.5' : '1'};">ก่อนหน้า</button>
        <button type="button" data-page-direction="next" ${pendingCompaniesPage >= totalPages ? 'disabled' : ''}
          style="border:1px solid #CBD5E1; border-radius:6px; background:#FFFFFF; color:#334155; padding:5px 10px; cursor:${pendingCompaniesPage >= totalPages ? 'not-allowed' : 'pointer'}; opacity:${pendingCompaniesPage >= totalPages ? '.5' : '1'};">ถัดไป</button>
      ` : ''}
    `;
    pagination.querySelectorAll<HTMLButtonElement>('[data-page-direction]').forEach(button => {
      button.addEventListener('click', () => {
        if (button.disabled) return;
        pendingCompaniesPage += button.dataset.pageDirection === 'next' ? 1 : -1;
        renderPendingCompaniesTable();
      });
    });
  }

  const content = document.getElementById('pending-companies-content');
  if (content && content.scrollHeight > 0) {
    content.style.maxHeight = `${content.scrollHeight}px`;
    content.style.opacity = '1';
  }
}

window.confirmPendingCompany = async function(id) {
  const result = await submitPendingCompanyConfirmation(id);
  if (result.success) {
    alert('✅ ' + result.message);
    await window.loadSuperAdminOverview();
  } else {
    alert('เกิดข้อผิดพลาด: ' + result.message);
  }
};

window.mergePendingCompany = async function(id) {
  const mergeTargetSelect = document.getElementById('pending-companies-bulk-merge-target') as HTMLSelectElement | null;
  const mergeIntoCompanyId = mergeTargetSelect?.value || pendingCompanyMergeTargets.get(id);
  if (!mergeIntoCompanyId) {
    showPendingCompanyBulkToast('กรุณาเลือกบริษัทปลายทางจาก Dropdown ก่อนกดยุบรวม', true);
    return;
  }
  if (pendingCompanyBulkInProgress) return;
  if (!window.confirm('ยืนยันยุบรวมบริษัทนี้เข้ากับบริษัทปลายทางที่เลือกใช่หรือไม่?')) return;

  pendingCompanyBulkInProgress = true;
  updatePendingCompanySelectionUi();
  try {
    const result = await submitPendingCompanyMerge(id, mergeIntoCompanyId);
    if (!result.success) {
      console.error(`Could not merge pending company ${id}: ${result.message}`);
      showPendingCompanyBulkToast(`ยุบรวมไม่สำเร็จ: ${result.message}`, true);
      return;
    }

    selectedPendingCompanyIds.delete(id);
    pendingCompanyMergeTargets.delete(id);
    await window.loadSuperAdminOverview();
    showPendingCompanyBulkToast('ยุบรวมบริษัทสำเร็จ', false);
  } finally {
    pendingCompanyBulkInProgress = false;
    updatePendingCompanySelectionUi();
  }
};

const MASTER_COMPANIES_COLLAPSED_PAGE_SIZE = 3;
const MASTER_COMPANIES_EXPANDED_PAGE_SIZE = 10;
let masterCompaniesExpanded = true;
let masterCompaniesPage = 1;

window.toggleMasterCompanies = function(event) {
  event.stopPropagation();
  const toggleButton = document.getElementById('master-companies-toggle');
  const toggleIcon = document.getElementById('master-companies-toggle-icon');
  if (!toggleButton) return;

  masterCompaniesExpanded = !masterCompaniesExpanded;
  masterCompaniesPage = 1;
  toggleButton.setAttribute('aria-expanded', String(masterCompaniesExpanded));
  toggleButton.setAttribute('aria-label', masterCompaniesExpanded ? 'ย่อรายการบริษัท' : 'ขยายรายการบริษัท');
  toggleButton.title = masterCompaniesExpanded ? 'ย่อรายการบริษัท' : 'ขยายรายการบริษัท';
  if (toggleIcon) toggleIcon.style.transform = masterCompaniesExpanded ? 'rotate(180deg)' : 'rotate(0deg)';
  window.renderMasterCompanyTable();
};

window.searchMasterCompanies = function() {
  const searchInput = document.getElementById('master-company-search') as HTMLInputElement | null;
  const clearBtn = document.getElementById('master-company-search-clear');
  if (clearBtn) {
    clearBtn.style.display = searchInput && searchInput.value.trim().length > 0 ? 'inline-block' : 'none';
  }
  masterCompaniesPage = 1;
  window.renderMasterCompanyTable();
};

window.clearMasterCompanySearch = function(event) {
  if (event) event.stopPropagation();
  const searchInput = document.getElementById('master-company-search') as HTMLInputElement | null;
  const clearBtn = document.getElementById('master-company-search-clear');
  if (searchInput) {
    searchInput.value = '';
    searchInput.focus();
  }
  if (clearBtn) clearBtn.style.display = 'none';
  masterCompaniesPage = 1;
  window.renderMasterCompanyTable();
};

// ===== ตัวกรองฐานข้อมูลบริษัท: สายงาน / จังหวัด / สถานะ / ผู้ติดต่อ (แถวเดียวกับช่องค้นหา) =====
// positionGroups, provinceKey, contactIncomplete เซิร์ฟเวอร์คำนวณมาให้ (src/utils/companyMasterFilters.ts)
const MASTER_FILTER_NONE = '__NONE__';
const MASTER_FILTER_IDS = ['master-filter-group', 'master-filter-province', 'master-filter-status', 'master-filter-contact'];

function masterCompanyStatusKey(c): 'VERIFIED' | 'PARTNER' {
  if (c.status === 'PARTNER') return 'PARTNER';
  return 'VERIFIED';
}

function masterFilterValue(id: string): string {
  return (document.getElementById(id) as HTMLSelectElement | null)?.value || '';
}

// สร้างตัวเลือกใหม่ทุกครั้งที่ข้อมูลเปลี่ยน (จำนวนต่อท้าย) แต่คงค่าที่เลือกไว้ — ถ้าค่าเดิมไม่มีแล้วกลับเป็นตัวเลือกแรก (ทุก...)
function setMasterFilterOptions(id: string, allLabel: string, options: Array<{ value: string; label: string }>) {
  const select = document.getElementById(id) as HTMLSelectElement | null;
  if (!select) return;
  const current = select.value;
  select.innerHTML = `<option value="">${escapePendingCompanyHtml(allLabel)}</option>` + options
    .map(o => `<option value="${escapePendingCompanyHtml(o.value)}">${escapePendingCompanyHtml(o.label)}</option>`)
    .join('');
  select.value = options.some(o => o.value === current) ? current : '';
}

function refreshMasterCompanyFilterOptions(all: any[]) {
  const countWhere = (fn: (c: any) => boolean) => all.filter(fn).length;

  let groupLabels: string[] = [];
  try {
    groupLabels = JSON.parse(document.getElementById('job-positions-data')?.textContent || '[]').map(g => g.label);
  } catch (e) {
    groupLabels = [];
  }
  setMasterFilterOptions('master-filter-group', 'ทุกสายงาน', [
    ...groupLabels.map(label => ({
      value: label,
      label: `${label} · ${countWhere(c => (c.positionGroups || []).includes(label))}`,
    })),
    {
      value: MASTER_FILTER_NONE,
      label: `ยังไม่เข้าสายงานใด · ${countWhere(c => !(c.positionGroups || []).length)}`,
    },
  ]);

  const provinceCounts = new Map<string, number>();
  all.forEach(c => {
    const key = c.provinceKey ?? String(c.province || '').trim();
    provinceCounts.set(key, (provinceCounts.get(key) || 0) + 1);
  });
  const provinces = [...provinceCounts.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b, 'th'));
  setMasterFilterOptions('master-filter-province', 'ทุกจังหวัด', [
    ...provinces.map(p => ({ value: p, label: `${p} · ${provinceCounts.get(p)}` })),
    ...(provinceCounts.get('') ? [{ value: MASTER_FILTER_NONE, label: `ไม่ระบุจังหวัด · ${provinceCounts.get('')}` }] : []),
  ]);

  const statusCount = (s: string) => countWhere(c => masterCompanyStatusKey(c) === s);
  setMasterFilterOptions('master-filter-status', 'ทุกสถานะ', [
    { value: 'VERIFIED', label: `✅ ยืนยันแล้ว (Master) · ${statusCount('VERIFIED')}` },
    { value: 'PARTNER', label: `🏛️ คณะ ICT เป็นผู้เพิ่ม · ${statusCount('PARTNER')}` },
  ]);

  const incomplete = countWhere(c => Boolean(c.contactIncomplete));
  setMasterFilterOptions('master-filter-contact', 'ผู้ติดต่อ: ทั้งหมด', [
    { value: 'INCOMPLETE', label: `⚠️ ผู้ติดต่อยังไม่ครบ · ${incomplete}` },
    { value: 'COMPLETE', label: `ผู้ติดต่อครบแล้ว · ${all.length - incomplete}` },
  ]);
}

function applyMasterCompanyFilterValues(list: any[]) {
  const group = masterFilterValue('master-filter-group');
  const province = masterFilterValue('master-filter-province');
  const status = masterFilterValue('master-filter-status');
  const contact = masterFilterValue('master-filter-contact');
  return list.filter(c => {
    const groups = c.positionGroups || [];
    if (group && (group === MASTER_FILTER_NONE ? groups.length > 0 : !groups.includes(group))) return false;
    const provinceKey = c.provinceKey ?? String(c.province || '').trim();
    if (province && (province === MASTER_FILTER_NONE ? provinceKey !== '' : provinceKey !== province)) return false;
    if (status && masterCompanyStatusKey(c) !== status) return false;
    if (contact && (contact === 'INCOMPLETE') !== Boolean(c.contactIncomplete)) return false;
    return true;
  });
}

window.applyMasterCompanyFilters = function() {
  masterCompaniesPage = 1;
  window.renderMasterCompanyTable();
};

// ล้างทั้งตัวกรองและคำค้นหา (เหมือนปุ่ม "ล้างตัวกรอง" ของรายชื่อนิสิต)
window.clearMasterCompanyFilters = function() {
  MASTER_FILTER_IDS.forEach(id => {
    const select = document.getElementById(id) as HTMLSelectElement | null;
    if (select) select.value = '';
  });
  const searchInput = document.getElementById('master-company-search') as HTMLInputElement | null;
  if (searchInput) searchInput.value = '';
  const clearBtn = document.getElementById('master-company-search-clear');
  if (clearBtn) clearBtn.style.display = 'none';
  masterCompaniesPage = 1;
  window.renderMasterCompanyTable();
};

window.renderMasterCompanyTable = function() {
  const tbody = document.getElementById('master-companies-tbody');
  if (!tbody) return;
  const searchVal = (document.getElementById('master-company-search')?.value || '').trim().toLowerCase();

  const allCompanies = (superAdminData.companyMasterData || []).filter(c => c.status !== 'PENDING_REVIEW');
  refreshMasterCompanyFilterOptions(allCompanies);
  let list = applyMasterCompanyFilterValues(allCompanies);
  if (searchVal) {
    list = list.filter(c =>
      `${c.nameTh} ${c.nameEn} ${c.province} ${c.address} ${c.recommendedPositions}`.toLowerCase().includes(searchVal)
    );
  }
  // ตัวกรองที่เลือกอยู่เป็นกรอบสีฟ้า
  MASTER_FILTER_IDS.forEach(id => document.getElementById(id)?.classList.toggle('is-active', masterFilterValue(id) !== ''));
  const hasMasterFilter = MASTER_FILTER_IDS.some(id => masterFilterValue(id) !== '');
  const clearFiltersBtn = document.getElementById('master-filter-clear');
  if (clearFiltersBtn) clearFiltersBtn.style.display = hasMasterFilter || searchVal ? 'inline-block' : 'none';

  const pageSize = masterCompaniesExpanded
    ? MASTER_COMPANIES_EXPANDED_PAGE_SIZE
    : MASTER_COMPANIES_COLLAPSED_PAGE_SIZE;
  const totalPages = Math.ceil(list.length / pageSize);
  masterCompaniesPage = Math.max(1, Math.min(masterCompaniesPage, totalPages || 1));
  const pageStart = (masterCompaniesPage - 1) * pageSize;
  const pageCompanies = list.slice(pageStart, pageStart + pageSize);

  if (list.length === 0) {
    const emptyText = allCompanies.length === 0
      ? 'ยังไม่มีสถานประกอบการใน Master Data'
      : 'ไม่พบสถานประกอบการตามคำค้นหา / ตัวกรอง';
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-6 text-gray-400">${emptyText}</td></tr>`;
  } else {
    tbody.innerHTML = pageCompanies.map(c => {
      // ป้ายเป็นกล่องก้อนเดียว (inline-flex): ตอนซูม/คอลัมน์แคบ ข้อความขึ้นบรรทัดใหม่ได้แต่พื้นหลังไม่ขาดเป็นท่อน
      // radius 14px: บรรทัดเดียวยังเป็นแคปซูล, 2 บรรทัดเป็นสี่เหลี่ยมมุมมน / ไอคอนแยกช่องให้บรรทัดที่สองตรงแนวข้อความ
      const statusBadge = (icon: string, label: string, colors: string) =>
        `<span style="display:inline-flex; align-items:center; gap:5px; max-width:100%; padding:3px 10px; border-radius:14px; font-size:11.5px; font-weight:700; line-height:1.4; text-align:left; ${colors}">`
        + `<span style="flex:none;">${icon}</span><span>${label}</span></span>`;
      let badge = statusBadge('✅', 'ยืนยันแล้ว (Master)', 'background:#DCFCE7; color:#166534;');
      if (c.status === 'PARTNER') {
        badge = statusBadge('🏛️', 'คณะ ICT เป็นผู้เพิ่ม', 'background:#EEF2FF; color:#3730A3; border:1px solid #C7D2FE;');
      }
      const safeId = escapePendingCompanyHtml(c.id);

      return `
        <tr>
          <td>
            <div style="font-weight:800; color:#1E1B4B; font-size:13.5px;">${escapePendingCompanyHtml(c.nameTh)}</div>
            <div style="font-size:11.5px; color:#64748B;">${escapePendingCompanyHtml(c.nameEn || '-')}</div>
            <div style="font-size:11px; color:#94A3B8; margin-top:2px;">${escapePendingCompanyHtml(c.address || '')}</div>
          </td>
          <td style="font-weight:600; color:#334155;">${escapePendingCompanyHtml(c.province || '-')}</td>
          <td>
            <div style="font-size:12.5px; font-weight:600; color:#1E293B;">${escapePendingCompanyHtml(c.hrContactName || '-')}</div>
            <div style="font-size:11.5px; color:#64748B;">📞 ${escapePendingCompanyHtml(c.hrPhone || '-')} | ✉️ ${escapePendingCompanyHtml(c.hrEmail || '-')}</div>
          </td>
          <td style="font-size:12px; color:#475569;">${escapePendingCompanyHtml(c.recommendedPositions || '-')}</td>
          <td class="text-center">${badge}${c.verifiedByRole === 'ADVISOR' && c.verifiedByName
            ? `<div style="margin-top:4px; font-size:11px; color:#64748B;">ยืนยันโดย ${escapePendingCompanyHtml(c.verifiedByName)}</div>`
            : ''}</td>
          <td class="text-center staff-only">
            <div style="display:inline-flex; align-items:center; justify-content:center; gap:6px;">
              <button type="button" onclick="window.openEditMasterCompanyModal('${safeId}')"
                title="แก้ไขข้อมูลสถานประกอบการ"
                style="background:#EEF2FF; color:#3730A3; border:1px solid #C7D2FE; padding:5px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:3px;">
                <span class="material-icons" style="font-size:14px;">edit</span> แก้ไข
              </button>
              <button type="button" onclick="window.deleteMasterCompany('${safeId}')"
                title="ลบสถานประกอบการออกจากระบบ"
                style="background:#FEF2F2; color:#DC2626; border:1px solid #FECACA; padding:5px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:3px;">
                <span class="material-icons" style="font-size:14px;">delete_outline</span> ลบ
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  const pagination = document.getElementById('master-companies-pagination');
  if (pagination) {
    const firstItem = list.length ? pageStart + 1 : 0;
    const lastItem = Math.min(pageStart + pageSize, list.length);
    const showPageButtons = list.length > pageSize;
    pagination.innerHTML = `
      <span>แสดง ${firstItem}-${lastItem} จาก ${list.length} รายการ${list.length !== allCompanies.length ? ` (ทั้งหมด ${allCompanies.length})` : ''}</span>
      ${showPageButtons ? `
        <button type="button" data-page-direction="previous" ${masterCompaniesPage <= 1 ? 'disabled' : ''}
          style="border:1px solid #CBD5E1; border-radius:6px; background:#FFFFFF; color:#334155; padding:5px 10px; cursor:${masterCompaniesPage <= 1 ? 'not-allowed' : 'pointer'}; opacity:${masterCompaniesPage <= 1 ? '.5' : '1'};">ก่อนหน้า</button>
        <button type="button" data-page-direction="next" ${masterCompaniesPage >= totalPages ? 'disabled' : ''}
          style="border:1px solid #CBD5E1; border-radius:6px; background:#FFFFFF; color:#334155; padding:5px 10px; cursor:${masterCompaniesPage >= totalPages ? 'not-allowed' : 'pointer'}; opacity:${masterCompaniesPage >= totalPages ? '.5' : '1'};">ถัดไป</button>
      ` : ''}
    `;
    pagination.querySelectorAll<HTMLButtonElement>('[data-page-direction]').forEach(button => {
      button.addEventListener('click', () => {
        if (button.disabled) return;
        masterCompaniesPage += button.dataset.pageDirection === 'next' ? 1 : -1;
        window.renderMasterCompanyTable();
      });
    });
  }
};

window.openAddMasterCompanyModal = function() {
  const modal = document.getElementById('add-master-company-modal');
  const titleEl = document.getElementById('mc-modal-title');
  const submitBtn = document.getElementById('mc-submit-btn');
  const pendingOpt = document.getElementById('mc-status-opt-pending') as HTMLOptionElement | null;
  if (titleEl) titleEl.textContent = 'เพิ่มสถานประกอบการเข้าฐานข้อมูลกลาง (Master Data)';
  if (submitBtn) submitBtn.textContent = 'บันทึกเข้า Master Data';
  if (pendingOpt) {
    pendingOpt.style.display = 'none';
    pendingOpt.disabled = true;
  }

  const setVal = (id: string, val: string) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    if (el) el.value = val;
  };
  setVal('mc-company-id', '');
  setVal('mc-name-th', '');
  setVal('mc-name-en', '');
  setVal('mc-province', '');
  setVal('mc-address', '');
  setVal('mc-hr-name', '');
  setVal('mc-hr-phone', '');
  setVal('mc-hr-email', '');
  setVal('mc-positions', '');
  setVal('mc-status', 'VERIFIED');

  if (modal) modal.style.display = 'flex';
};

window.openEditMasterCompanyModal = function(companyId) {
  const comp = (superAdminData.companyMasterData || []).find(c => String(c.id) === String(companyId));
  if (!comp) {
    alert('ไม่พบข้อมูลสถานประกอบการที่ต้องการแก้ไข');
    return;
  }
  const modal = document.getElementById('add-master-company-modal');
  const titleEl = document.getElementById('mc-modal-title');
  const submitBtn = document.getElementById('mc-submit-btn');
  const pendingOpt = document.getElementById('mc-status-opt-pending') as HTMLOptionElement | null;
  if (titleEl) titleEl.textContent = 'แก้ไขข้อมูลสถานประกอบการ (Company Master Data)';
  if (submitBtn) submitBtn.textContent = 'บันทึกการแก้ไข';

  const isStudentSubmitted = Boolean(
    comp.submittedByStudentCode ||
    comp.submittedByStudentName ||
    String(comp.id || '').startsWith('COMP-NEW-')
  );
  if (pendingOpt) {
    pendingOpt.style.display = isStudentSubmitted ? '' : 'none';
    pendingOpt.disabled = !isStudentSubmitted;
  }

  const setVal = (id: string, val: string) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    if (el) el.value = val;
  };
  setVal('mc-company-id', comp.id || '');
  setVal('mc-name-th', comp.nameTh || '');
  setVal('mc-name-en', comp.nameEn && comp.nameEn !== '-' ? comp.nameEn : '');
  setVal('mc-province', comp.province && comp.province !== '-' ? comp.province : '');
  setVal('mc-address', comp.address && comp.address !== '-' ? comp.address : '');
  setVal('mc-hr-name', comp.hrContactName && comp.hrContactName !== '-' ? comp.hrContactName : '');
  setVal('mc-hr-phone', comp.hrPhone && comp.hrPhone !== '-' ? comp.hrPhone : '');
  setVal('mc-hr-email', comp.hrEmail && comp.hrEmail !== '-' ? comp.hrEmail : '');
  setVal('mc-positions', comp.recommendedPositions && comp.recommendedPositions !== '-' ? comp.recommendedPositions : '');
  setVal('mc-status', comp.status === 'PARTNER' ? 'PARTNER' : 'VERIFIED');

  if (modal) modal.style.display = 'flex';
};

window.closeAddMasterCompanyModal = function() {
  const modal = document.getElementById('add-master-company-modal');
  if (modal) modal.style.display = 'none';
};

window.submitNewMasterCompany = async function() {
  const id = document.getElementById('mc-company-id')?.value?.trim() || undefined;
  const nameTh = document.getElementById('mc-name-th')?.value?.trim();
  const nameEn = document.getElementById('mc-name-en')?.value?.trim();
  const province = document.getElementById('mc-province')?.value?.trim();
  const address = document.getElementById('mc-address')?.value?.trim();
  const hrContactName = document.getElementById('mc-hr-name')?.value?.trim();
  const hrPhone = document.getElementById('mc-hr-phone')?.value?.trim();
  const hrEmail = document.getElementById('mc-hr-email')?.value?.trim();
  const recommendedPositions = document.getElementById('mc-positions')?.value?.trim();
  const status = document.getElementById('mc-status')?.value || 'VERIFIED';

  if (!nameTh) {
    alert('กรุณากรอกชื่อสถานประกอบการ');
    return;
  }

  try {
    const res = await fetch('/api/admin/super-admin/companies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        nameTh,
        nameEn,
        province,
        address,
        hrContactName,
        hrPhone,
        hrEmail,
        recommendedPositions,
        status,
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert('✅ ' + data.message);
      window.closeAddMasterCompanyModal();
      await window.loadSuperAdminOverview();
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'ไม่สามารถบันทึกได้'));
    }
  } catch (err) {
    console.error(err);
  }
};

// ประวัติการยุบรวมชื่อบริษัท (CR-042) — เจ้าหน้าที่ย้อนกลับได้ทุกรายการ จนกว่าจะออกหนังสือขอความอนุเคราะห์
function renderCompanyMergeLogs() {
  const el = document.getElementById('company-merge-logs');
  if (!el) return;
  const logs = (superAdminData as any).companyMergeLogs || [];
  if (logs.length === 0) {
    el.innerHTML = '<div class="text-center py-6 text-gray-400">ยังไม่มีประวัติการยุบรวม</div>';
    return;
  }
  const fmt = (iso: string) => {
    try { return new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }); } catch (_) { return iso; }
  };
  const roleLabel = (r: string) => (r === 'ADVISOR' ? 'อาจารย์ที่ปรึกษา' : 'เจ้าหน้าที่');
  el.innerHTML = `
    <div style="overflow-x:auto;">
      <table class="data-table">
        <thead><tr>
          <th style="width:16%;">วันที่</th>
          <th style="width:20%;">ผู้ยุบรวม</th>
          <th>ชื่อเดิม → บริษัทในฐานข้อมูลกลาง</th>
          <th style="width:9%;" class="text-center">นิสิต</th>
          <th style="width:20%;" class="text-center">ย้อนกลับ</th>
        </tr></thead>
        <tbody>
          ${logs.map((l: any) => {
            let action: string;
            if (l.undoneAt) {
              action = `<span style="color:#64748B; font-size:12px;">ย้อนกลับแล้ว${l.undoneByName ? ` โดย ${escapePendingCompanyHtml(l.undoneByName)}` : ''}</span>`;
            } else if (l.undoBlockReason) {
              action = `<span style="color:#92400E; font-size:12px;">${escapePendingCompanyHtml(l.undoBlockReason)}</span>`;
            } else {
              action = `<button type="button" onclick="window.undoCompanyMerge('${escapePendingCompanyHtml(l.id)}')"
                style="background:#FFFFFF; color:#3730A3; border:1px solid #C7D2FE; padding:5px 12px; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                <span class="material-icons" style="font-size:14px;" aria-hidden="true">undo</span> ย้อนกลับ</button>`;
            }
            return `<tr>
              <td style="font-size:12px; color:#475569;">${escapePendingCompanyHtml(fmt(l.mergedAt))}</td>
              <td style="font-size:12.5px;">${escapePendingCompanyHtml(l.byName)}<div style="font-size:11px; color:#94A3B8;">${roleLabel(l.byRole)}</div></td>
              <td style="font-size:13px;"><span style="color:#64748B;">${escapePendingCompanyHtml(l.fromName)}</span> → <strong>${escapePendingCompanyHtml(l.targetName)}</strong></td>
              <td class="text-center">${Number(l.studentCount) || 0} คน</td>
              <td class="text-center">${action}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
}

window.undoCompanyMerge = async function(logId: string) {
  if (!window.confirm('ย้อนกลับการยุบรวมนี้? ชื่อบริษัทของนิสิตจะกลับเป็นชื่อเดิม และกลับไปอยู่ในรายการรอตรวจ')) return;
  const toast = document.getElementById('company-merge-logs-toast');
  const showToast = (message: string, isError: boolean) => {
    if (!toast) return;
    toast.textContent = message;
    toast.style.display = 'block';
    toast.style.background = isError ? '#FEF2F2' : '#F0FDF4';
    toast.style.color = isError ? '#991B1B' : '#166534';
    toast.style.border = `1px solid ${isError ? '#FECACA' : '#BBF7D0'}`;
  };
  try {
    const res = await fetch(`/api/admin/super-admin/company-merges/${encodeURIComponent(logId)}/undo`, { method: 'POST' });
    const data = await res.json();
    showToast(data.message || (data.success ? 'ย้อนกลับแล้ว' : 'ย้อนกลับไม่สำเร็จ'), !data.success);
    if (data.success) await window.loadSuperAdminOverview();
  } catch (err) {
    console.error('Undo company merge error:', err);
    showToast('เกิดข้อผิดพลาดในการเชื่อมต่อ', true);
  }
};

window.deleteMasterCompany = async function(companyId) {
  const comp = (superAdminData.companyMasterData || []).find(c => String(c.id) === String(companyId));
  const compName = comp?.nameTh || companyId;
  if (!window.confirm(`ยืนยันการลบสถานประกอบการ "${compName}" ออกจากระบบใช่หรือไม่?`)) {
    return;
  }

  try {
    const res = await fetch(`/api/admin/super-admin/companies/${encodeURIComponent(companyId)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.success) {
      selectedPendingCompanyIds.delete(String(companyId));
      pendingCompanyMergeTargets.delete(String(companyId));
      await window.loadSuperAdminOverview();
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'ไม่สามารถลบข้อมูลได้'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  }
};

// =========================================================================
// WORKSPACE 5: ออกเอกสารราชการอัตโนมัติ (หนังสือขอความอนุเคราะห์ + ใบตอบรับ & หนังสือส่งตัว)
// =========================================================================
function renderCompanyGroups() {
  const container = document.getElementById('company-groups-container');
  if (!container) return;
  const groups = superAdminData.companyGroups || [];

  if (groups.length === 0) {
    container.innerHTML = `<div style="grid-column:1/-1; padding:18px; text-align:center; color:#64748B; background:#F8FAFC; border-radius:12px;">ยังไม่มีกลุ่มนิสิตที่ยื่นสถานประกอบการในขณะนี้</div>`;
    return;
  }

  container.innerHTML = groups.map(g => {
    const studentIdsJson = JSON.stringify(g.students.map(s => s.studentId));
    const escapedComp = (g.companyName || '').replace(/'/g, "\\'");
    const allIssued = g.students.every(s => s.requestLetterIssued);

    return `
      <div style="border:1px solid #E2E8F0; border-radius:14px; padding:14px 16px; background:#FFFFFF; box-shadow:0 2px 8px rgba(15,23,42,0.04); display:flex; flex-direction:column; justify-content:space-between; gap:10px;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div style="font-weight:800; color:#1E1B4B; font-size:13.5px;">🏢 ${g.companyName}</div>
            <span style="background:#EEF2FF; color:#4338CA; font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; white-space:nowrap;">
              ${g.students.length} คน
            </span>
          </div>
          <div style="margin-top:8px; display:flex; flex-direction:column; gap:4px;">
            ${g.students.map((st, idx) => `
              <div style="font-size:12px; color:#334155; display:flex; justify-content:space-between;">
                <span>${idx + 1}. <strong>${st.studentCode}</strong> ${st.nameTh}</span>
                <span style="font-size:11px; color:${st.requestLetterIssued ? '#059669' : '#D97706'}; font-weight:600;">
                  ${st.requestLetterIssued ? '✓ ออกหนังสือแล้ว' : 'รอออกหนังสือ'}
                </span>
              </div>
            `).join('')}
          </div>
        </div>
        <div style="display:flex; gap:6px; padding-top:8px; border-top:1px solid #F1F5F9;">
          <button type="button" onclick='issueGroupRequestLetter(${studentIdsJson}, "${escapedComp}")'
            style="flex:1; background:${allIssued ? '#475569' : '#4338CA'}; color:white; border:none; padding:7px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:4px;">
            <span class="material-icons" style="font-size:14px;">description</span>
            <span>${g.students.length > 1 ? `ออกหนังสือรวมกลุ่ม (${g.students.length} คน)` : 'ออกหนังสือขอความอนุเคราะห์'}</span>
          </button>
          <button type="button" onclick='openOfficialLetterPreview("REQUEST", ${studentIdsJson}, "${escapedComp}")'
            style="background:#EEF2FF; color:#312E81; border:1px solid #C7D2FE; padding:7px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
            <span class="material-icons" style="font-size:14px;">visibility</span> พรีวิว PDF
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function escapeHtmlText(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderCompanyResponseReviewCell(d, showOcr = true) {
  const hasFile = Boolean(d.companyResponseFileUrl || d.companyResponseSubmittedByStudent);
  const ocr = d.companyResponseOcr || null;

  let ocrBoxHtml = '';
  if (showOcr) {
    if (!hasFile) {
      ocrBoxHtml = `
        <div style="font-size:11px; color:#B45309; font-weight:600; margin-bottom:5px;">
          ⏳ รอนิสิตอัปโหลดใบตอบรับจากบริษัท
        </div>
      `;
    } else if (ocr && ocr.status === 'DONE' && ocr.result === 'ACCEPTED') {
      const confPct = Math.round((Number(ocr.confidence) || 0.85) * 100);
      const reasonText = (ocr.reasons && ocr.reasons[0]) || 'ตรวจพบรอยติ๊กในช่องตอบรับ';
      ocrBoxHtml = `
        <div style="display:inline-flex; align-items:center; gap:5px; background:#ECFDF5; border:1px solid #6EE7B7; border-radius:6px; padding:3px 8px; font-size:11px; font-weight:700; color:#065F46; margin-bottom:5px;" title="${escapeHtmlText(reasonText)}">
          🤖 AI OCR: บริษัทตอบรับ (${confPct}%)
        </div>
      `;
    } else if (ocr && ocr.status === 'DONE' && ocr.result === 'REJECTED') {
      const confPct = Math.round((Number(ocr.confidence) || 0.85) * 100);
      const reasonText = (ocr.reasons && ocr.reasons[0]) || 'ตรวจพบรอยติ๊กในช่องปฏิเสธ';
      ocrBoxHtml = `
        <div style="display:inline-flex; align-items:center; gap:5px; background:#FEF2F2; border:1px solid #FCA5A5; border-radius:6px; padding:3px 8px; font-size:11px; font-weight:700; color:#991B1B; margin-bottom:5px;" title="${escapeHtmlText(reasonText)}">
          🤖 AI OCR: บริษัทปฏิเสธ (${confPct}%)
        </div>
      `;
    } else {
      const unclearReason =
        (ocr && Array.isArray(ocr.reasons) && ocr.reasons[0]) ||
        'ระบบตรวจผลอัตโนมัติไม่ได้ กรุณาเปิดไฟล์ตรวจด้วยตา';
      ocrBoxHtml = `
        <div style="display:inline-flex; align-items:center; gap:5px; background:#FFFBEB; border:1px solid #FCD34D; border-radius:6px; padding:3px 8px; font-size:11px; font-weight:700; color:#B45309; margin-bottom:5px;" title="${escapeHtmlText(unclearReason)}">
          ⚠️ AI OCR: ตรวจอัตโนมัติไม่ได้
        </div>
      `;
    }
  }

  const fileActionsHtml = hasFile
    ? `
      <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap; margin-bottom:6px;">
        ${d.companyResponseFileUrl
          ? `<a href="${d.companyResponseFileUrl}" target="_blank" rel="noopener"
              style="background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:3px;">
              👁️ ${d.courseAcceptance ? 'เปิดดูหลักฐานที่อาจารย์แนบ' : 'เปิดดูใบตอบรับที่นิสิตแนบ'}
            </a>`
          : `<span style="font-size:11px; color:#475569;">📎 ${escapeHtmlText(d.companyResponseFileName || 'แนบไฟล์แล้ว')}</span>`}
        <button type="button" ${d.courseAcceptance && !d.companyResponseOcr ? 'hidden' : ''} onclick="rescanCompanyResponseOcr(${d.studentId})"
          style="background:#F8FAFC; color:#334155; border:1px solid #CBD5E1; padding:3px 7px; border-radius:6px; font-size:10.5px; font-weight:600; cursor:pointer;"
          title="สแกนตรวจสอบด้วย PaddleOCR อีกครั้ง">
          🔄 สแกนซ้ำ
        </button>
      </div>
    `
    : '';

  return `
    ${ocrBoxHtml}
    ${fileActionsHtml}
    <div style="display:flex; gap:5px; flex-wrap:wrap;">
      <button type="button" onclick="recordCompanyResponseAction(${d.studentId}, 'ACCEPTED')"
        style="background:#10B981; color:white; border:none; padding:5px 9px; border-radius:7px; font-size:11px; font-weight:700; cursor:pointer;">
        ✓ ยืนยันบริษัทตอบรับ
      </button>
      <button type="button" onclick="recordCompanyResponseAction(${d.studentId}, 'REJECTED')"
        style="background:#EF4444; color:white; border:none; padding:5px 9px; border-radius:7px; font-size:11px; font-weight:700; cursor:pointer;">
        ✗ ยืนยันปฏิเสธ (ปลดล็อก+Archive)
      </button>
    </div>
  `;
}

window.rescanCompanyResponseOcr = async function(studentId) {
  try {
    const res = await fetch('/api/admin/super-admin/documents/rescan-company-response', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId }),
    });
    const data = await res.json();
    if (data.success) {
      alert('🔍 ' + (data.message || 'สแกนใบตอบรับซ้ำเรียบร้อยแล้ว'));
      await window.loadSuperAdminOverview();
    } else {
      alert('ไม่สามารถสแกนซ้ำได้: ' + (data.message || 'เกิดข้อผิดพลาด'));
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อระบบ OCR');
  }
};

const expandedDocGroups = new Set<string>();
// บริษัทที่กด "ดูทั้งหมด" ในรายการ "หนังสือที่ออกแล้ว" (จำไว้ระหว่างรีเฟรชข้อมูล)
const expandedBatchLists = new Set<string>();
const BATCH_LIST_PREVIEW = 3; // แสดงกี่ฉบับล่าสุดก่อนกด "ดูทั้งหมด"

window.toggleBatchList = function(gid: string) {
  if (expandedBatchLists.has(gid)) expandedBatchLists.delete(gid);
  else expandedBatchLists.add(gid);
  window.renderDocumentQueueTable();
};

/** รายชื่อในฉบับ: เกิน 3 คนย่อเป็น "ก, ข, ค และอีก n คน" (ชื่อครบอยู่ใน title และในพรีวิว) */
function batchStudentNamesHtml(students: any[]): string {
  const names = students.map(s => String(s.nameTh || '-'));
  const shown = names.slice(0, 3).map(n => escapeHtmlText(n)).join(', ');
  const more = names.length - 3;
  return more > 0
    ? `<span title="${escapeHtmlText(names.join(', '))}">${shown} <span style="color:#64748B;">และอีก ${more} คน</span></span>`
    : shown;
}

function docGroupId(key: string): string {
  return encodeURIComponent(key).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}


/** ช่องหนังสือของคนที่ออกให้ไม่ได้เพราะ UP23 (เหตุผลจาก server: up23LetterBlocks) */
function up23BlockedCellHtml(reason: string): string {
  return `
    <div style="font-size:11.5px; color:#B91C1C; font-weight:700;">🔒 ยังออกหนังสือไม่ได้</div>
    <div style="font-size:10.5px; color:#991B1B; margin-top:2px;">${escapeHtmlText(reason)}</div>
  `;
}

/** ขั้นของนิสิตในคิวหนังสือ (กติกา: src/client/components/doc_queue_rules.ts) */
function docStageOf(d: any): string {
  return window.DocQueueRules.stageOf(d);
}

/** จัดกลุ่มคิวตาม "บริษัท + จังหวัด" — บริษัทเดียวกันคนละสาขา = คนละกลุ่ม คนละฉบับหนังสือ (นิสิตที่ยังไม่ยื่นบริษัทรวมเป็นกลุ่มเดียว) */
function groupDocQueue(list: any[]): { key: string; name: string; isNone: boolean; province: string; provinceKey: string; items: any[] }[] {
  const groupMap = new Map<string, { key: string; name: string; isNone: boolean; province: string; provinceKey: string; items: any[] }>();
  list.forEach(d => {
    const isNone = docStageOf(d) === 'NONE';
    const name = isNone ? 'ยังไม่ยื่นบริษัท / รอเลือกบริษัทใหม่' : (d.companyName || '-');
    const provinceKey = isNone ? '' : docProvinceKey(d.companyProvince);
    const key = isNone ? '__NONE__' : `${name.trim().toLowerCase()}|${provinceKey}`;
    if (!groupMap.has(key)) groupMap.set(key, { key, name, isNone, province: '', provinceKey, items: [] });
    const g = groupMap.get(key)!;
    if (!g.province && provinceKey) g.province = docProvinceLabel(d.companyProvince);
    g.items.push(d);
  });
  return Array.from(groupMap.values());
}

// ปุ่มกรองเร็วของคิวหนังสือ: ALL | ACTION | BLOCKED | WAITING | DONE
let docQueueTab = 'ALL';
window.setDocQueueTab = function(tab: string) {
  docQueueTab = tab;
  window.renderDocumentQueueTable();
};

// ===== ตัวกรอง "รุ่น" / "รอบออกฝึก" ที่ใช้ร่วมกัน (คิวออกหนังสือ, Co-op, ภาพรวม) =====
function windowTermKey(term: string): number {
  const m = String(term).match(/^(\d)\/(\d{4})/);
  return m ? parseInt(m[2], 10) * 10 + parseInt(m[1], 10) : 0;
}

function windowTermLabel(t: string): string {
  return `รอบ ${t}${t.startsWith('3/') ? ' (Summer)' : ''}`;
}

function fillCohortSelect(el: HTMLSelectElement | null, items: any[]) {
  if (!el) return;
  const cur = el.value || 'ALL';
  const codes = Array.from(new Set(items.map(d => String(d.cohortCode || d.studentCode || '').slice(0, 2)).filter(c => /^\d{2}$/.test(c)))).sort().reverse();
  el.innerHTML = '<option value="ALL">ทุกรุ่น</option>' + codes.map(c => `<option value="${c}">รุ่น ${c}</option>`).join('');
  el.value = codes.includes(cur) ? cur : 'ALL';
}

/** extraTerms = เทอมที่ยังไม่มีนิสิตในรายการ แต่ต้องเลือกได้ (การ์ดรอบส่งหนังสือ) */
function fillWindowSelect(el: HTMLSelectElement | null, items: any[], label: (t: string) => string = windowTermLabel, all = 'ทุกรอบออกฝึก', extraTerms: string[] = []) {
  if (!el) return;
  const cur = el.value || 'ALL';
  const terms = Array.from(new Set([...items.map(d => d.windowTerm), ...extraTerms].filter(Boolean))).sort((a, b) => windowTermKey(b) - windowTermKey(a));
  const hasNone = items.some(d => !d.windowTerm);
  el.innerHTML = `<option value="ALL">${all}</option>` +
    terms.map(t => `<option value="${t}">${label(t)}</option>`).join('') +
    (hasNone ? '<option value="NONE">ยังไม่ผูกรอบ</option>' : '');
  el.value = Array.from(el.options).some(o => o.value === cur) ? cur : 'ALL';
}

function matchesCohortWindow(d: any, cohortVal: string, windowVal: string): boolean {
  if (cohortVal !== 'ALL' && String(d.cohortCode || d.studentCode || '').slice(0, 2) !== cohortVal) return false;
  if (windowVal === 'NONE') return !d.windowTerm;
  if (windowVal !== 'ALL' && d.windowTerm !== windowVal) return false;
  return true;
}

function populateDocQueueFilterOptions(all: any[]) {
  const majorEl = document.getElementById('doc-queue-major') as HTMLSelectElement | null;
  const yearEl = document.getElementById('doc-queue-year') as HTMLSelectElement | null;
  if (majorEl) {
    const cur = majorEl.value || 'ALL';
    if (majorEl.options.length <= 1) {
      majorEl.innerHTML = '<option value="ALL">ทุกสาขาวิชา (คณะ ICT)</option>' + ictMajorOptionsHtml();
    }
    majorEl.value = Array.from(majorEl.options).some(o => o.value === cur) ? cur : 'ALL';
  }
  fillCohortSelect(yearEl, all);
  // ใช้คำว่า "เทอม" ในหน้านี้ — กันสับสนกับ "รอบส่งหนังสือ" รอบที่ 1 / 2
  fillWindowSelect(document.getElementById('doc-queue-window') as HTMLSelectElement | null, all,
    (t) => `ออกฝึกเทอม ${t}`, 'ทุกเทอมที่ออกฝึก', (superAdminData.letterRounds?.terms || []).map((t: any) => t.term));
  const silentOpt = document.querySelector('#doc-queue-filter option[value="IV_WAIT_LONG"]');
  if (silentOpt) silentOpt.textContent = `บริษัทไม่ตอบ 2 สัปดาห์ขึ้นไป (${all.filter((d) => matchesInterviewFilter(d, 'IV_WAIT_LONG')).length} คน)`;
}

/** ตั้งตัวกรองของคิวจากการ์ดรอบส่งหนังสือ (letter_rounds.ts) — stage ว่าง = คงตัวกรองสถานะเดิม */
window.setDocQueueTerm = function(term: string, stage = '') {
  const set = (id: string, v: string) => { const el = document.getElementById(id) as HTMLSelectElement | null; if (el) el.value = v; };
  set('doc-queue-window', term);
  if (stage) {
    // ปุ่ม "ดูรายชื่อ" ต้องได้ครบตามจำนวนที่บอก → ล้างตัวกรองอื่น
    set('doc-queue-filter', stage);
    set('doc-queue-major', 'ALL');
    set('doc-queue-year', 'ALL');
    const kw = document.getElementById('doc-queue-keyword') as HTMLInputElement | null;
    if (kw) kw.value = '';
    docQueueTab = 'ALL';
  }
  window.renderDocumentQueueTable();
  if (stage) document.getElementById('doc-queue-summary')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

window.toggleDocGroup = function(key: string) {
  if (expandedDocGroups.has(key)) expandedDocGroups.delete(key);
  else expandedDocGroups.add(key);
  window.renderDocumentQueueTable();
};

window.toggleAllDocGroups = function() {
  const keys = Array.from(document.querySelectorAll('[data-doc-group]')).map(el => el.getAttribute('data-doc-group') || '');
  const allOpen = keys.length > 0 && keys.every(k => expandedDocGroups.has(k));
  if (allOpen) keys.forEach(k => expandedDocGroups.delete(k));
  else keys.forEach(k => expandedDocGroups.add(k));
  window.renderDocumentQueueTable();
};

/** ป้าย "ควรพิจารณา" ข้างชื่อบริษัทในคิวออกหนังสือ (SCRUM-142) — server ส่ง advisoryReason ให้เจ้าหน้าที่เท่านั้น */
function advisoryChipHtml(g): string {
  const reason = g.isNone ? '' : (g.items.find((d) => d.advisoryReason) || {}).advisoryReason;
  if (!reason) return '';
  return ` <button type="button" data-advisory="${escapeHtmlText(g.name)}" onclick="event.stopPropagation(); window.openCompanyAdvisories('', window.loadSuperAdminOverview)"
    title="${escapeHtmlText(reason)}" aria-label="ควรพิจารณา: ${escapeHtmlText(reason)}"
    style="display:inline-flex; align-items:center; gap:3px; vertical-align:middle; background:#FFF7ED; color:#9A3412; border:1px solid #FED7AA; padding:2px 9px; border-radius:999px; font-size:11.5px; font-weight:700; cursor:pointer;"><span class="material-icons" style="font-size:14px;" aria-hidden="true">info</span>ควรพิจารณา</button>`;
}

// ===== สถานะสัมภาษณ์ในคิวหนังสือ (SCRUM-195 · กติกา src/utils/interviewStatus.ts) =====
const INTERVIEW_WAIT_ALERT_DAYS = 14;

/** ตัวกรอง: IV_WAIT = รอนัด · IV_WAIT_LONG = รอนัดเกิน 14 วัน · IV_SCHEDULED = ได้วันแล้ว */
function matchesInterviewFilter(d: any, filter: string): boolean {
  const iv = d.interview;
  if (!iv || docStageOf(d) !== 'WAITING_RESPONSE') return false;
  if (filter === 'IV_SCHEDULED') return iv.key === 'SCHEDULED';
  return iv.key === 'WAIT_SCHEDULE' && (filter === 'IV_WAIT' || (iv.waitDays ?? 0) >= INTERVIEW_WAIT_ALERT_DAYS);
}

function docInterviewHtml(d: any): string {
  const iv = d.interview;
  if (!iv || iv.key === 'NONE' || iv.key === 'RESPONDED') return '';
  if (iv.key === 'WAIT_SCHEDULE') {
    const late = (iv.waitDays ?? 0) >= INTERVIEW_WAIT_ALERT_DAYS;
    return `<div style="font-size:11.5px; font-weight:${late ? 700 : 600}; color:${late ? '#B91C1C' : '#92400E'};">รอนัดสัมภาษณ์${iv.waitDays != null ? ` ${iv.waitDays} วัน` : ''}${!late ? '' : iv.waitedAt ? ' — นิสิตเลือกรอต่อ' : ' — ควรติดตาม'}</div>`;
  }
  const at = iv.at ? new Date(iv.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' น.' : '';
  const text = iv.key === 'SCHEDULED' ? (iv.overdue ? iv.note : iv.label) : iv.label;
  return `<div style="font-size:11.5px; color:${iv.overdue ? '#92400E' : '#475569'};">${escapeHtmlText(text)}${at ? ` · ${escapeHtmlText(at)}` : ''}</div>`;
}

window.renderDocumentQueueTable = function() {
  const container = document.getElementById('doc-workflow-groups');
  if (!container) return;
  const all = superAdminData.documentQueue || [];
  populateDocQueueFilterOptions(all);

  const filterVal = (document.getElementById('doc-queue-filter') as HTMLSelectElement | null)?.value || 'ALL';
  const majorVal = (document.getElementById('doc-queue-major') as HTMLSelectElement | null)?.value || 'ALL';
  const yearVal = (document.getElementById('doc-queue-year') as HTMLSelectElement | null)?.value || 'ALL';
  const windowVal = (document.getElementById('doc-queue-window') as HTMLSelectElement | null)?.value || 'ALL';
  const keyword = ((document.getElementById('doc-queue-keyword') as HTMLInputElement | null)?.value || '').trim().toLowerCase();
  const hideNone = (document.getElementById('doc-queue-hide-none') as HTMLInputElement | null)?.checked ?? true;

  const list = all.filter(d => {
    const stage = docStageOf(d);
    if (hideNone && stage === 'NONE') return false;
    if (filterVal.startsWith('IV_')) {
      if (!matchesInterviewFilter(d, filterVal)) return false;
    } else if (filterVal !== 'ALL' && stage !== filterVal) return false;
    if (majorVal !== 'ALL' && normalizeMajorName(d.major) !== majorVal) return false;
    if (!matchesCohortWindow(d, yearVal, windowVal)) return false;
    if (keyword) {
      const hay = `${d.companyName} ${docProvinceKey(d.companyProvince)} ${d.studentCode} ${d.nameTh} ${d.position}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });

  // กลุ่มงานของแต่ละบริษัท → ตัวเลขบนปุ่มกรองเร็ว (นับบริษัท หลังตัวกรองอื่น) แล้วเรียงตามที่เลือก
  const rules = window.DocQueueRules;
  const sortMode = (document.getElementById('doc-queue-sort') as HTMLSelectElement | null)?.value || 'WORK';
  const allGroups = rules.sortGroups(groupDocQueue(list), sortMode).map(g => ({ ...g, ...rules.groupInfo(g.items) }));
  const companyGroups = allGroups.filter(g => !g.isNone);
  document.querySelectorAll('[data-doc-tab]').forEach(btn => {
    const t = btn.getAttribute('data-doc-tab');
    btn.setAttribute('aria-selected', String(t === docQueueTab));
    const countEl = btn.querySelector('.rq-tab-count');
    if (!countEl) return;
    const n = t === 'ALL' ? companyGroups.length : companyGroups.filter(g => g.bucket === t).length;
    countEl.textContent = String(n);
    countEl.classList.toggle('has-work', n > 0);
  });
  const groups = docQueueTab === 'ALL' ? allGroups : companyGroups.filter(g => g.bucket === docQueueTab);

  const summaryEl = document.getElementById('doc-queue-summary');
  if (groups.length === 0) {
    if (summaryEl) summaryEl.textContent = '';
    const emptyText = docQueueTab === 'ACTION' && companyGroups.length > 0 ? 'ไม่มีงานที่ต้องทำตอนนี้' : 'ไม่มีรายการนิสิตในตัวกรองนี้';
    container.innerHTML = `<div style="padding:18px; text-align:center; color:#94A3B8; background:#F8FAFC; border-radius:12px;">${emptyText}</div>`;
    return;
  }

  const buildRow = (d: any) => {
    const escapedComp = (d.companyName || '').replace(/'/g, "\\'");
    const checklistBadge = d.checklistStatus === 'APPROVED'
      ? `<span style="background:#DCFCE7; color:#166534; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">✓ ที่ปรึกษาอนุมัติ</span>`
      : d.checklistStatus === 'AWAITING_CHOICE'
      ? `<span style="background:#E0E7FF; color:#3730A3; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">⏳ รอนิสิตเลือกบริษัทที่ยื่นจริง</span>`
      : d.checklistStatus === 'PENDING'
      ? `<span style="background:#FEF3C7; color:#B45309; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">⏳ รอที่ปรึกษาตรวจ</span>`
      : `<span style="background:#F1F5F9; color:#64748B; padding:2px 8px; border-radius:999px; font-size:11px;">ยังไม่ยื่น</span>`;

    // คอลัมน์ 1: หนังสือขอความอนุเคราะห์ (+แบบฟอร์มใบตอบรับ)
    let reqColHtml = '';
    if (d.companyName === 'ยังไม่ยื่นบริษัท' || d.companyName === 'รอเลือกบริษัทใหม่ (ปลดล็อกแล้ว)') {
      reqColHtml = `<span style="font-size:11.5px; color:#94A3B8;">รอนิสิตยื่นบริษัทใหม่</span>`;
    } else if (d.requestLetterIssued) {
      reqColHtml = `
        <div style="font-size:11.5px; font-weight:700; color:#059669;">✓ ออกหนังสือแล้ว (${escapeHtmlText(d.requestLetterDocNo || '-')})</div>
        ${docInterviewHtml(d)}
        <div style="display:flex; gap:4px; margin-top:4px; flex-wrap:wrap;">
          <button type="button" onclick='openOfficialLetterPreview("REQUEST", [${d.studentId}], "${escapedComp}")'
            style="background:#EEF2FF; color:#312E81; border:1px solid #C7D2FE; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer;">
            📄 หนังสือขอความอนุเคราะห์
          </button>
          <a href="/api/admin/acceptance-form/blank.pdf?studentId=${d.studentId}" download="แบบตอบรับการฝึกงาน_มหาวิทยาลัยพะเยา.pdf" target="_blank" rel="noopener"
            style="background:#F0FDF4; color:#166534; border:1px solid #BBF7D0; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:700; text-decoration:none;">
            📥 แบบตอบรับเปล่า
          </a>
          <button type="button" onclick="toggleDocumentLockOverride(${d.studentId})"
            style="background:#F8FAFC; color:#475569; border:1px solid #CBD5E1; padding:3px 7px; border-radius:6px; font-size:10.5px; cursor:pointer;" title="ปลดล็อกกรณีฉุกเฉินโดย Super Admin">
            ${d.isLocked ? '🔒 ล็อกอยู่' : '🔓 ปลดล็อกแล้ว'}
          </button>
          ${studentRowCancelButtonHtml(d)}
        </div>
      `;
    } else if (d.checklistStatus === 'AWAITING_CHOICE') {
      reqColHtml = `<span style="font-size:11.5px; color:#94A3B8;">นิสิตยื่น Checklist หลายบริษัท — รอเลือกบริษัทที่ยื่นจริงก่อน</span>`;
    } else if (d.checklistStatus !== 'APPROVED') {
      reqColHtml = `<span style="font-size:11.5px; color:#94A3B8;">รอ อ.ที่ปรึกษาอนุมัติ Checklist ก่อน</span>`;
    } else if (d.up23Blocked) {
      reqColHtml = up23BlockedCellHtml(d.up23Blocked);
    } else {
      const cancelledBatch = latestCancelledBatchOf(d.studentId);
      reqColHtml = `
        ${cancelledBatch ? `
          <div title="${escapeHtmlText(cancelledBatch.cancelReason || '')}"
            style="margin-bottom:4px; font-size:10.5px; color:#B91C1C; background:#FEF2F2; border:1px solid #FECACA; border-radius:6px; padding:3px 6px;">
            ฉบับเดิม ${escapeHtmlText(cancelledBatch.docNo || '-')} ถูกยกเลิก — ${escapeHtmlText(cancelledBatch.cancelReason || '-')}
          </div>` : ''}
        ${d.appendRequestBatch ? `<div style="font-size:10.5px; color:#047857; margin-bottom:3px;">มีฉบับเดิมเลขที่ ${escapeHtmlText(d.appendRequestBatch.docNo)} — เพิ่มชื่อได้</div>` : ''}
        <button type="button" onclick='issueSingleRequestLetter(${d.studentId}, "${escapedComp}")'
          style="background:#4338CA; color:white; border:none; padding:6px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; width:100%;">
          ออกหนังสือขอความอนุเคราะห์ (+ใบตอบรับ)
        </button>
      `;
    }

    // คอลัมน์ 2: ผลใบตอบรับจากสถานประกอบการ (รับเข้าฝึกงาน vs ปฏิเสธ)
    let respColHtml = '';
    if (!d.requestLetterIssued && (d.companyResponseStatus === 'NOT_SENT' || d.companyResponseStatus === 'REJECTED')) {
      if (d.companyResponseStatus === 'REJECTED') {
        respColHtml = `
          <div style="background:#FEE2E2; color:#991B1B; padding:4px 8px; border-radius:6px; font-size:11px; font-weight:700;">
            ✗ บริษัทเดิมปฏิเสธ (ย้ายเข้า Archive แล้ว)
          </div>
          <div style="font-size:11px; color:#64748B; margin-top:2px;">รอนิสิตยื่นบริษัทใหม่</div>
        `;
      } else {
        respColHtml = `<span style="font-size:11.5px; color:#94A3B8;">รอออกหนังสือขอความอนุเคราะห์ก่อน</span>`;
      }
    } else if (d.companyResponseStatus === 'ACCEPTED') {
      respColHtml = `
        <div style="font-size:12px; font-weight:700; color:#166534;">✅ บริษัทตอบรับเข้าฝึกงานแล้ว</div>
        ${d.companyResponseFileUrl
          ? `<a href="${d.companyResponseFileUrl}" target="_blank" rel="noopener" style="font-size:11px; color:#2563EB;">📎 ${escapeHtmlText(d.companyResponseFileName || 'ไฟล์ใบตอบรับ')}</a>`
          : `<div style="font-size:11px; color:#64748B;">ไฟล์: ${escapeHtmlText(d.companyResponseFileName || 'ใบตอบรับ_ประทับตรา.pdf')}</div>`}
      `;
    } else if (
      d.companyResponseStatus === 'WAITING_ADVISOR_APPROVAL' ||
      // มีไฟล์แล้วแต่ยังไม่ผ่านขั้นอาจารย์ (ข้อมูลเก่า) -> ถือว่ารอ อ.ที่ปรึกษาตรวจเหมือนกัน
      ((d.companyResponseFileUrl || d.companyResponseSubmittedByStudent) && d.companyResponseStatus !== 'ADVISOR_APPROVED' && d.companyResponseStatus !== 'REJECTED')
    ) {
      respColHtml = `
        <div style="background:#FFFBEB; border:1px solid #FCD34D; border-radius:8px; padding:7px 9px; margin-bottom:4px;">
          <div style="font-size:11.5px; font-weight:800; color:#B45309;">
            ⏳ นิสิตอัปโหลดแล้ว (รอ อ.ที่ปรึกษาตรวจ)
          </div>
          <div style="font-size:10.5px; color:#92400E; margin-top:2px;">
            ที่ปรึกษา: ${escapeHtmlText(d.advisorName || 'ยังไม่ระบุ')}
          </div>
        </div>
        <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
          ${d.companyResponseFileUrl
            ? `<a href="${d.companyResponseFileUrl}" target="_blank" rel="noopener"
                style="background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:700; text-decoration:none;">
                👁️ เปิดดูใบตอบรับที่นิสิตแนบ
              </a>`
            : ''}
        </div>
      `;
    } else if (d.companyResponseStatus === 'ADVISOR_APPROVED') {
      const ocrSummary = d.companyResponseOcr?.status === 'DONE'
        ? ` | AI OCR: ${d.companyResponseOcr.result === 'ACCEPTED' ? 'ตอบรับ' : 'ปฏิเสธ'} (${Math.round((Number(d.companyResponseOcr.confidence) || 0.85) * 100)}%)`
        : '';
      const course = d.courseAcceptance; // อาจารย์ประจำวิชาบันทึกผลให้ (SCRUM-194)
      const courseNo = course?.result === 'REJECTED';
      const tooltipText = course ? `บันทึกโดย ${course.by}${course.note ? ` · ${course.note}` : ''}` : (d.advisorAcceptanceNote || 'อาจารย์ที่ปรึกษาตรวจสอบและอนุมัติแบบตอบรับแล้ว') + ocrSummary;
      respColHtml = `
        <div style="display:inline-flex; align-items:center; gap:5px; background:${courseNo ? '#FEF2F2' : '#ECFDF5'}; border:1px solid ${courseNo ? '#FCA5A5' : '#6EE7B7'}; border-radius:6px; padding:3px 8px; font-size:11px; font-weight:700; color:${courseNo ? '#991B1B' : '#065F46'}; margin-bottom:5px;" title="${escapeHtmlText(tooltipText)}">
          ${course ? escapeHtmlText(course.text) : '✓ ที่ปรึกษาอนุมัติแล้ว'}
        </div>
        ${renderCompanyResponseReviewCell(d, false)}
      `;
    } else if (d.companyResponseStatus === 'REJECTED') {
      respColHtml = `
        <div style="background:#FEE2E2; color:#991B1B; padding:4px 8px; border-radius:6px; font-size:11px; font-weight:700;">
          ✗ บริษัทเดิมปฏิเสธ (ย้ายเข้า Archive แล้ว)
        </div>
        <div style="font-size:11px; color:#64748B; margin-top:2px;">รอนิสิตยื่นบริษัทใหม่</div>
      `;
    } else {
      // ออกหนังสือแล้ว แต่นิสิตยังไม่อัปโหลดแบบตอบรับ -> แสดงสถานะอย่างเดียว ไม่มีปุ่มยืนยัน
      // (BR-41: นิสิตอัปโหลด → อ.ที่ปรึกษาตรวจ → เจ้าหน้าที่ยืนยัน · ปุ่มยืนยันอยู่ในขั้น ADVISOR_APPROVED)
      // อาจารย์ที่ปรึกษาส่งกลับให้แก้ (BR-41.1) → บอกเหตุผลให้เจ้าหน้าที่เห็นด้วย
      const returnedNote = d.advisorAcceptanceStatus === 'RETURNED' && d.companyResponseStatus === 'WAITING_RESPONSE'
        ? `<div title="${escapeHtmlText(d.advisorAcceptanceNote || '')}" style="margin-top:4px; font-size:10.5px; color:#B45309; background:#FFFBEB; border:1px solid #FCD34D; border-radius:6px; padding:3px 6px;">↩ อ.ที่ปรึกษาส่งกลับให้แก้: ${escapeHtmlText(d.advisorAcceptanceNote || '-')}</div>`
        : '';
      respColHtml = `
        <div style="font-size:11.5px; color:#B45309; font-weight:700;">⏳ รอนิสิตอัปโหลดใบตอบรับจากบริษัท</div>
        <div style="font-size:10.5px; color:#94A3B8; margin-top:2px;">อ.ที่ปรึกษาตรวจ หรือ อ.ประจำวิชาบันทึกผลให้ แล้วจึงยืนยันได้</div>
        ${returnedNote}
      `;
    }

    // คอลัมน์ 3: หนังสือส่งตัวนิสิตเข้าฝึกงาน
    let dispColHtml = '';
    if (d.dispatchLetterIssued) {
      dispColHtml = `
        <div style="font-size:12px; font-weight:700; color:#1E40AF;">✓ ออกหนังสือส่งตัวแล้ว</div>
        <div style="font-size:11px; color:#64748B;">เลขที่ ${escapeHtmlText(d.dispatchLetterDocNo || '-')}</div>
        <button type="button" onclick='openOfficialLetterPreview("DISPATCH", [${d.studentId}], "${escapedComp}")'
          style="margin-top:4px; background:#DBEAFE; color:#1E40AF; border:1px solid #93C5FD; padding:4px 9px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer;">
          📄 พิมพ์หนังสือส่งตัว (PDF)
        </button>
      `;
    } else if (d.companyResponseStatus === 'ACCEPTED' && d.up23Blocked) {
      dispColHtml = up23BlockedCellHtml(d.up23Blocked);
    } else if (d.companyResponseStatus === 'ACCEPTED' && d.hoursShortfall) {
      // ชั่วโมงอบรมที่ผ่านการตรวจยังไม่ครบ = ออกหนังสือส่งตัวไม่ได้ (SCRUM-168)
      dispColHtml = `
        <div style="font-size:11.5px; color:#B45309; font-weight:700;">⏳ ชั่วโมงอบรมไม่ครบ</div>
        <div style="font-size:10.5px; color:#92400E; margin-top:2px;">${escapeHtmlText(d.hoursShortfall)}</div>
        <div style="font-size:10.5px; color:#94A3B8; margin-top:2px;">ครบแล้วระบบแจ้งเตือน แล้วออกหนังสือได้</div>
      `;
    } else if (d.companyResponseStatus === 'ACCEPTED') {
      dispColHtml = `${d.appendDispatchBatch ? `<div style="font-size:10.5px; color:#047857; margin-bottom:3px;">มีฉบับเดิมเลขที่ ${escapeHtmlText(d.appendDispatchBatch.docNo)} — เพิ่มชื่อได้</div>` : ''}
        <button type="button" onclick="issueDispatchLetterForStudent(${d.studentId})"
          style="background:#059669; color:white; border:none; padding:7px 12px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; width:100%; box-shadow:0 2px 6px rgba(5,150,105,0.25);">
          🚀 อนุมัติ &amp; ออกหนังสือส่งตัว
        </button>
      `;
    } else {
      dispColHtml = `<span style="font-size:11.5px; color:#94A3B8;">รอผลตอบรับ "รับเข้าฝึกงาน"</span>`;
    }

    return `
      <tr>
        <td>
          <div style="font-weight:800; color:#1E1B4B;">${d.studentCode}</div>
          <div style="font-size:12.5px; color:#334155; font-weight:600;">${d.nameTh}</div>
          <div style="font-size:11px; color:#64748B;">สาขา${d.major}${d.windowTerm ? ` · ออกฝึกเทอม ${escapeHtmlText(d.windowTerm)}` : ''}</div>
          <div style="font-size:11px; color:#64748B;">ตำแหน่ง: ${d.position}</div>
          ${d.archiveCount > 0 ? `
            <div style="margin-top:4px;">
              <button type="button" onclick="window.openStudentArchiveModal(${d.studentId})"
                style="background:#FEF3C7; color:#92400E; border:1px solid #FCD34D; padding:2px 8px; border-radius:6px; font-size:10.5px; font-weight:700; cursor:pointer;"
                title="คลิกเพื่อดูประวัติรอบก่อนหน้าที่ถูกปฏิเสธ">
                📜 มีประวัติใน Archive (${d.archiveCount} แห่ง)
              </button>
            </div>
          ` : ''}
        </td>
        <td>${checklistBadge}</td>
        <td>${reqColHtml}</td>
        <td>${respColHtml}</td>
        <td>${dispColHtml}</td>
      </tr>
    `;
  };

  if (summaryEl) {
    summaryEl.textContent = `พบ ${groups.filter(g => !g.isNone).length} บริษัท • นิสิต ${groups.reduce((n, g) => n + g.items.length, 0)} คน`;
  }

  // หัวข้อคั่นกลุ่มงาน — เฉพาะตอนดู "ทั้งหมด" และเรียงตามงานที่ต้องทำก่อน
  const BUCKET_COLOR = { ACTION: '#B45309', BLOCKED: '#B91C1C', WAITING: '#64748B', DONE: '#166534', NONE: '#94A3B8' };
  const sectionHeadingHtml = (g, i: number) => {
    if (docQueueTab !== 'ALL' || sortMode !== 'WORK' || (i > 0 && groups[i - 1].bucket === g.bucket)) return '';
    const color = BUCKET_COLOR[g.bucket];
    const count = g.isNone ? '' : ` <span style="font-weight:600; color:#64748B;">${groups.filter(x => x.bucket === g.bucket).length} บริษัท</span>`;
    return `<h3 data-doc-section="${g.bucket}" style="display:flex; align-items:center; gap:7px; margin:${i > 0 ? '10px' : '0'} 0 0; font-size:13px; font-weight:800; color:${color};"><span aria-hidden="true" style="width:9px; height:9px; border-radius:50%; background:${color};"></span>${rules.BUCKET_LABEL[g.bucket]}${count}</h3>`;
  };

  // ค้นหาด้วยคำค้น → เปิดทุกกลุ่มที่ตรงอัตโนมัติ
  const autoExpand = keyword.length > 0;

  const stageChip = (count: number, label: string, bg: string, color: string) => count > 0
    ? `<span style="background:${bg}; color:${color}; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap;">${label} ${count}</span>`
    : '';

  container.innerHTML = groups.map((g, groupIndex) => {
    const key = g.key;
    const waitedDays = g.bucket === 'ACTION' ? rules.daysWaiting(g.since) : 0;
    const isOpen = autoExpand || expandedDocGroups.has(docGroupId(key));
    const stages = g.items.map(docStageOf);
    const countOf = (s: string) => stages.filter(x => x === s).length;
    const readyIds = g.items.filter(d => docStageOf(d) === 'READY_FOR_REQ' && !d.up23Blocked).map(d => d.studentId);
    // ติดวิชา / ยังไม่ตรวจ UP23 รอบนี้ → ใส่ในหนังสือไม่ได้ (นับเฉพาะคนที่ถึงขั้นออกหนังสือแล้ว)
    const up23BlockedCount = g.items.filter(d => d.up23Blocked && ['READY_FOR_REQ', 'ACCEPTED'].includes(docStageOf(d))).length;
    const acceptedItems = g.items.filter(d => docStageOf(d) === 'ACCEPTED' && !d.up23Blocked);
    // หนังสือส่งตัวใส่ได้เฉพาะคนที่ชั่วโมงอบรมที่ผ่านการตรวจครบ (SCRUM-168)
    const acceptedIds = acceptedItems.filter(d => !d.hoursShortfall).map(d => d.studentId);
    const hoursLackingCount = acceptedItems.length - acceptedIds.length;
    const escapedComp = (g.name || '').replace(/'/g, "\\'");
    const gid = docGroupId(key);
    const groupBatches = g.isNone ? [] : batchesOfCompany(g.name, g.provinceKey);

    // ปุ่มระดับบริษัท: ออกฉบับใหม่ให้เฉพาะคนที่ "รอออก" (คนที่ออกแล้วอยู่ในฉบับเดิม)
    const groupActions = g.isNone ? '' : `
      <div style="display:flex; gap:6px; flex-wrap:wrap;" onclick="event.stopPropagation()">
        ${readyIds.length > 0 ? `
          <button type="button" onclick='issueGroupRequestLetter(${JSON.stringify(readyIds)}, "${escapedComp}")'
            style="background:#4338CA; color:white; border:none; padding:6px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
            <span class="material-icons" style="font-size:14px;">description</span>
            ออกหนังสือขอความอนุเคราะห์ (${readyIds.length} คน)
          </button>
          <button type="button" onclick='openOfficialLetterPreview("REQUEST", ${JSON.stringify(readyIds)}, "${escapedComp}")'
            style="background:#EEF2FF; color:#312E81; border:1px solid #C7D2FE; padding:6px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
            <span class="material-icons" style="font-size:14px;">visibility</span> พรีวิวร่าง
          </button>` : ''}
        ${acceptedIds.length > 0 ? `
          <button type="button" onclick='issueGroupDispatchLetter(${JSON.stringify(acceptedIds)}, "${escapedComp}")'
            style="background:#059669; color:white; border:none; padding:6px 10px; border-radius:8px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
            <span class="material-icons" style="font-size:14px;">send</span>
            ออกหนังสือส่งตัว (${acceptedIds.length} คน)
          </button>` : ''}
        ${hoursLackingCount > 0 ? `
          <span title="บริษัทตอบรับแล้ว แต่ชั่วโมงอบรมที่ผ่านการตรวจยังไม่ครบ — ยังใส่ในหนังสือส่งตัวไม่ได้"
            style="background:#FFFBEB; color:#B45309; border:1px solid #FDE68A; padding:5px 9px; border-radius:8px; font-size:11px; font-weight:700; display:inline-flex; align-items:center; gap:4px;">
            <span class="material-icons" style="font-size:14px;">hourglass_top</span>
            ชั่วโมงไม่ครบ ${hoursLackingCount} คน (ยังออกหนังสือส่งตัวไม่ได้)
          </span>` : ''}
        ${up23BlockedCount > 0 ? `
          <span title="ติดวิชา (UP23) และอาจารย์ที่ปรึกษายังไม่อนุญาต หรือยังไม่ได้ตรวจ UP23 ของรอบนี้ — ยังใส่ในหนังสือไม่ได้"
            style="background:#FEF2F2; color:#B91C1C; border:1px solid #FECACA; padding:5px 9px; border-radius:8px; font-size:11px; font-weight:700; display:inline-flex; align-items:center; gap:4px;">
            <span class="material-icons" style="font-size:14px;">lock</span>
            ติด UP23 ${up23BlockedCount} คน (ยังออกหนังสือไม่ได้)
          </span>` : ''}
      </div>
    `;

    // รายการฉบับหนังสือที่ออกแล้วของบริษัทนี้ (รายชื่อ ณ วันที่ออก)
    // ใหม่ -> เก่า · แสดง 3 ฉบับล่าสุด แล้วกด "ดูทั้งหมด" (มีไม่เกิน 4 ฉบับแสดงครบเลย ไม่ต้องกดเพื่อดูอีกแค่ 1 ฉบับ)
    const newestBatches = [...groupBatches].sort((a, b) => String(b.issuedAt || '').localeCompare(String(a.issuedAt || '')));
    const canCollapseBatches = newestBatches.length > BATCH_LIST_PREVIEW + 1;
    const batchesExpanded = !canCollapseBatches || expandedBatchLists.has(gid);
    const shownBatches = batchesExpanded ? newestBatches : newestBatches.slice(0, BATCH_LIST_PREVIEW);
    const batchToggleHtml = !canCollapseBatches ? '' : `
      <button type="button" onclick="event.stopPropagation(); window.toggleBatchList('${gid}')"
        style="align-self:flex-start; margin-top:2px; background:none; border:none; color:#4338CA; padding:2px 0; font-size:12px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:2px;">
        <span class="material-icons" style="font-size:16px;">${batchesExpanded ? 'expand_less' : 'expand_more'}</span>
        ${batchesExpanded ? 'ย่อ' : `ดูทั้งหมด (อีก ${newestBatches.length - BATCH_LIST_PREVIEW} ฉบับ)`}
      </button>`;
    const batchListHtml = groupBatches.length === 0 ? '' : `
      <div style="padding:10px 16px; background:#FAFBFF; border-top:1px solid #E2E8F0;">
        <div style="font-size:12px; font-weight:800; color:#334155; margin-bottom:6px;">📚 หนังสือที่ออกแล้ว (${groupBatches.length} ฉบับ)</div>
        <div style="display:flex; flex-direction:column; gap:5px;">
          ${shownBatches.map(b => `
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:12px;">
              <span style="background:${b.type === 'DISPATCH' ? '#DBEAFE' : '#EEF2FF'}; color:${b.type === 'DISPATCH' ? '#1E40AF' : '#3730A3'}; padding:2px 8px; border-radius:999px; font-weight:700; white-space:nowrap;">
                ${b.type === 'DISPATCH' ? 'ส่งตัว' : `ขอความอนุเคราะห์${b.sendRound ? ` · รอบ ${b.sendRound}` : ''}`}
              </span>
              <span style="font-weight:700; color:#1E1B4B;">${escapeHtmlText(b.docNo || '-')}</span>
              <span style="color:#64748B;">${thaiDateOf(b.letterDate)}</span>
              <span style="color:#334155;">${b.students.length} คน: ${batchStudentNamesHtml(b.students)}</span>
              ${b.legacy ? `<span title="สร้างย้อนหลังจากข้อมูลเดิม" style="color:#94A3B8; font-size:11px;">(ข้อมูลเดิม)</span>` : ''}
              ${b.cancelledAt ? `
                <span title="${escapeHtmlText(`ยกเลิกโดย ${b.cancelledBy || '-'} · ${thaiDateOf(b.cancelledAt)}`)}"
                  style="background:#FEF2F2; color:#B91C1C; border:1px solid #FECACA; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap;">
                  ✕ ยกเลิกแล้ว: ${escapeHtmlText(b.cancelReason || '-')}
                </span>` : ''}
              ${supersededBadgeHtml(b)}
              <span style="margin-left:auto; display:inline-flex; gap:4px;">
                ${letterCancelButtonHtml(b)}
                <button type="button" onclick='openOfficialLetterPreview("${b.type}", [], "${escapedComp}", "${b.batchId}")'
                  style="background:#FFFFFF; color:#312E81; border:1px solid #C7D2FE; padding:3px 9px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer;">
                  👁 พรีวิว
                </button>
              </span>
            </div>
          `).join('')}
          ${batchToggleHtml}
        </div>
      </div>
    `;

    return `
      ${sectionHeadingHtml(g, groupIndex)}
      <div data-doc-group="${gid}" style="border:1px solid ${isOpen ? '#C7D2FE' : '#E2E8F0'}; border-radius:14px; background:#FFFFFF; overflow:hidden;">
        <div onclick="window.toggleDocGroup('${gid}')" style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; padding:12px 16px; cursor:pointer; background:${isOpen ? '#F5F7FF' : (g.isNone ? '#F8FAFC' : '#FFFFFF')};">
          <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
            <span class="material-icons" style="font-size:20px; color:#64748B; transition:transform .15s; transform:rotate(${isOpen ? 90 : 0}deg);">chevron_right</span>
            <div style="min-width:0;">
              <div style="font-weight:800; color:${g.isNone ? '#64748B' : '#1E1B4B'}; font-size:14px;">${g.isNone ? '' : '🏢 '}${escapeHtmlText(g.name)}${advisoryChipHtml(g)}${g.isNone ? '' : ` <span title="จังหวัดของสาขานี้ — บริษัทเดียวกันคนละจังหวัดแยกกลุ่มและแยกฉบับหนังสือ" style="display:inline-flex; align-items:center; gap:2px; margin-left:4px; background:${g.provinceKey ? '#F0FDF4' : '#F8FAFC'}; color:${g.provinceKey ? '#166534' : '#94A3B8'}; border:1px solid ${g.provinceKey ? '#BBF7D0' : '#E2E8F0'}; padding:1px 8px; border-radius:999px; font-size:11px; font-weight:700; vertical-align:1px;"><span class="material-icons" style="font-size:13px;">place</span>${escapeHtmlText(g.province || 'ไม่ระบุจังหวัด')}</span>`}</div>
              <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:4px;">
                <span style="background:#EEF2FF; color:#4338CA; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">${g.items.length} คน</span>
                ${!g.isNone && g.items.some(d => !d.inMasterData) ? `
                  <span title="ชื่อบริษัทนี้ยังไม่ได้ยืนยันในฐานข้อมูลสถานประกอบการ — ตรวจ/ยุบรวมชื่อที่หมวดฐานข้อมูลบริษัทก่อนออกหนังสือ"
                    style="background:#FEF2F2; color:#B91C1C; border:1px solid #FECACA; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">⚠ ยังไม่อยู่ในฐานข้อมูลบริษัท</span>` : ''}
                ${stageChip(countOf('CHECKLIST'), 'รอที่ปรึกษา', '#F1F5F9', '#475569')}
                ${stageChip(countOf('READY_FOR_REQ'), 'รอออกหนังสือ', '#FEF3C7', '#B45309')}
                ${stageChip(countOf('WAITING_RESPONSE'), 'รอผลตอบรับ', '#E0F2FE', '#0369A1')}
                ${stageChip(countOf('CONFIRM_RESPONSE'), 'รอยืนยันแบบตอบรับ', '#FEF3C7', '#B45309')}
                ${stageChip(countOf('ACCEPTED'), 'รอออกหนังสือส่งตัว', '#DCFCE7', '#166534')}
                ${stageChip(countOf('DISPATCHED'), 'ส่งตัวแล้ว', '#DBEAFE', '#1E40AF')}
                ${waitedDays > 0 ? `<span title="นับจากวันที่ถึงขั้นที่เจ้าหน้าที่ต้องทำ (คนที่รอนานที่สุด)" style="color:#B45309; padding:2px 4px; font-size:11px; font-weight:700; white-space:nowrap;">รอมา ${waitedDays} วัน</span>` : ''}
                ${groupBatches.length > 0 ? `<span style="background:#F8FAFC; color:#475569; border:1px solid #E2E8F0; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap;">📚 ${groupBatches.length} ฉบับ</span>` : ''}
              </div>
            </div>
          </div>
          ${groupActions}
        </div>
        ${isOpen ? `
          ${batchListHtml}
          <div class="table-responsive" style="border-top:1px solid #E2E8F0;">
            <table class="data-table" style="margin:0;">
              <thead>
                <tr>
                  <th style="width:22%;">นิสิต</th>
                  <th style="width:12%;">Checklist</th>
                  <th style="width:24%;">1. หนังสือขอความอนุเคราะห์</th>
                  <th style="width:22%;">2. ผลตอบรับจากบริษัท</th>
                  <th style="width:20%;">3. หนังสือส่งตัว</th>
                </tr>
              </thead>
              <tbody>${g.items.map(buildRow).join('')}</tbody>
            </table>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  const expandBtn = document.getElementById('doc-queue-expand-btn');
  if (expandBtn) {
    const allOpen = groups.length > 0 && groups.every(g => autoExpand || expandedDocGroups.has(docGroupId(g.key)));
    expandBtn.textContent = allOpen ? 'ย่อทั้งหมด' : 'ขยายทั้งหมด';
  }
};

window.issueSingleRequestLetter = async function(studentId, companyName) {
  await window.issueGroupRequestLetter([studentId], companyName);
};

window.issueGroupRequestLetter = async function(studentIds, companyName) {
  const queueItems = (superAdminData.documentQueue || []).filter(d => studentIds.includes(d.studentId));
  // รอบส่งหนังสือ (SCRUM-140): ในช่วง = ใช้รอบนั้น · นอกช่วง = เลือกเอง · null = เทอมนี้ยังไม่ตั้งรอบ
  const sendRound = await window.LetterRounds.pick(queueItems, superAdminData.letterRounds);
  if (sendRound === undefined) return;
  const postRequestLetter = async (body) => {
    try {
      const res = await fetch('/api/admin/super-admin/documents/issue-request-letter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentIds, companyName, sendRound, ...body }),
      });
      const data = await res.json();
      if (data.success) {
        alert('✅ ' + data.message);
        await window.loadSuperAdminOverview();
        window.openOfficialLetterPreview('REQUEST', studentIds, companyName, data.batchId);
      } else if (data.duplicateNo) {
        if (confirm(`${data.message}\n\nยืนยันใช้เลขนี้ซ้ำ?`)) await postRequestLetter({ ...body, allowDuplicateNo: true });
      } else if (data.needRound) { // เปิดหน้าค้างไว้จนเลยช่วงรอบ → โหลดรอบใหม่แล้วให้กดอีกครั้ง
        alert(data.message + '\n\nระบบโหลดข้อมูลใหม่แล้ว กดออกหนังสืออีกครั้ง');
        await window.loadSuperAdminOverview();
      } else {
        alert('เกิดข้อผิดพลาด: ' + (data.message || 'ไม่สามารถออกหนังสือได้'));
      }
    } catch (err) {
      console.error(err);
    }
  };
  // ฉบับเดิมของบริษัทเดียวกัน (+จังหวัด) + รอบเดียวกัน (SCRUM-171 · server เป็นผู้หาให้ใน documentQueue)
  const appendInfoOf = (d) => (sendRound ? d.appendRequestByRound?.[sendRound] : d.appendRequestBatch) || null;
  const appendBatch = queueItems.map(appendInfoOf).find(Boolean) || null;
  if (appendBatch && confirm(appendBatchConfirmText('หนังสือขอความอนุเคราะห์', companyName, appendBatch, queueItems.map(d => d.nameTh)))) {
    await postRequestLetter({ appendToBatchId: appendBatch.batchId });
    return;
  }
  const suggestedNo = superAdminData.suggestedLetterNo?.docNo || '';
  // ฉบับที่ยกเลิกไปของนิสิตกลุ่มนี้ (ถ้ามี) — ให้เห็นเลขเดิมก่อนออกฉบับใหม่ (ใช้เลขเดิมซ้ำได้)
  const cancelledNos = Array.from(new Set(studentIds
    .map(id => latestCancelledBatchOf(id)?.docNo)
    .filter(Boolean)));
  const cancelledHint = cancelledNos.length > 0 ? `\nฉบับที่ยกเลิกไป: ${cancelledNos.join(', ')}` : '';
  const docNo = prompt(
    `ระบุเลขที่หนังสือขอความอนุเคราะห์${sendRound ? ` รอบที่ ${sendRound}` : ''} สำหรับ "${companyName}" (${studentIds.length} คน):\n(ระบบจะแนบแบบฟอร์มใบตอบรับของสถานประกอบการไปพร้อมหนังสือฉบับนี้)${cancelledHint}`,
    suggestedNo
  );
  if (!docNo) return;
  await postRequestLetter({ docNo });
};

/**
 * ข้อความยืนยัน "เพิ่มชื่อลงฉบับเดิม" (SCRUM-171) — บอกผู้รับ / จังหวัด / รายชื่อเดิม / คนที่จะเพิ่ม
 * ให้เจ้าหน้าที่ตรวจก่อนกด (เพิ่มแล้วถอนชื่อออกไม่ได้ · คนละสาขาให้กด "ยกเลิก" เพื่อออกฉบับใหม่)
 */
function appendBatchConfirmText(kind, companyName, info, addNames) {
  const listNames = (names, max = 8) =>
    names.length > max ? `${names.slice(0, max).join(', ')} และอีก ${names.length - max} คน` : (names.join(', ') || '-');
  const recipient = info.recipientName
    ? `${info.recipientName}${info.recipientPosition ? ` (${info.recipientPosition})` : ''}`
    : 'ผู้จัดการฝ่ายบุคคล';
  return `บริษัท "${companyName}" มี${kind}เลขที่ ${info.docNo} แล้ว\n` +
    `• เรียน: ${recipient}\n` +
    `• จังหวัด: ${info.province || 'ไม่ระบุ'}\n` +
    `• รายชื่อเดิม (${info.count} คน): ${listNames(info.names || [])}\n` +
    `• จะเพิ่ม (${addNames.length} คน): ${listNames(addNames)}\n\n` +
    `ตกลง = เพิ่มชื่อลงฉบับเดิม (เลขที่/วันที่เดิม · หน้า 2 อัปเดต · ทุกคนในฉบับโหลดได้รายชื่อล่าสุด)\n` +
    `ยกเลิก = ออกฉบับใหม่ (ระบุเลขที่ใหม่)`;
}

window.recordCompanyResponseAction = async function(studentId, responseStatus) {
  const targetDoc = (superAdminData.documentQueue || []).find(d => d.studentId === studentId);
  // ยืนยันไม่ตรงกับที่อาจารย์ประจำวิชาบันทึก → ถามก่อน (SCRUM-194)
  const course = targetDoc?.companyResponseStatus === 'ADVISOR_APPROVED' ? targetDoc.courseAcceptance : null;
  if (course && course.result !== responseStatus &&
    !confirm(`${course.text} โดย ${course.by}\n\nคุณกำลังยืนยันเป็น "${responseStatus === 'REJECTED' ? 'ไม่รับ' : 'รับเข้าฝึกงาน'}" ซึ่งไม่ตรงกัน ดำเนินการต่อ?`)) return;
  if (responseStatus === 'REJECTED') {
    const ocrRejectReason = targetDoc?.companyResponseOcr?.extracted?.rejectReasonText || '';
    const defaultReason = ocrRejectReason
      ? `เนื่องจาก: ${ocrRejectReason}`
      : course?.note || 'สถานประกอบการแจ้งเต็มอัตรา / ไม่ผ่านการคัดเลือก';
    const reason = prompt(
      'ระบุสาเหตุที่สถานประกอบการปฏิเสธ (ระบบจะเก็บประวัติบริษัทนี้ไว้ใน Archive และปลดล็อกให้นิสิตยื่น Checklist บริษัทแห่งใหม่ได้ทันที):',
      defaultReason
    );
    if (reason === null) return;
    try {
      const res = await fetch('/api/admin/super-admin/documents/record-company-response', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, responseStatus: 'REJECTED', note: reason }),
      });
      const data = await res.json();
      if (data.success) {
        alert('🔓 ' + data.message);
        await window.loadSuperAdminOverview();
        await loadDashboardSummary();
        await loadStudents();
      }
    } catch (err) {
      console.error(err);
    }
    return;
  }

  try {
    const res = await fetch('/api/admin/super-admin/documents/record-company-response', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId,
        responseStatus: 'ACCEPTED',
        note: 'ตรวจสอบไฟล์สแกนใบตอบรับแล้ว สถานประกอบการตอบรับเข้าฝึกงาน',
      }),
    });
    const data = await res.json();
    if (data.success) {
      alert('✅ ' + data.message);
      await window.loadSuperAdminOverview();
    }
  } catch (err) {
    console.error(err);
  }
};

window.issueDispatchLetterForStudent = async function(studentId) {
  const target = (superAdminData.documentQueue || []).find(d => d.studentId === studentId);
  await window.issueGroupDispatchLetter([studentId], target?.companyName || 'สถานประกอบการ');
};

/** หนังสือส่งตัว 1 ฉบับต่อบริษัท แนบรายชื่อนิสิตที่บริษัทตอบรับ (ที่ยังไม่ได้ส่งตัว) */
window.issueGroupDispatchLetter = async function(studentIds, companyName) {
  // ฉบับเดิมของบริษัทเดียวกัน (+จังหวัด) + รอบเดียวกัน (SCRUM-171 · server เป็นผู้หาให้ใน documentQueue)
  const queueItems = (superAdminData.documentQueue || []).filter(d => studentIds.includes(d.studentId));
  const roundWarning = window.LetterRounds.dispatchWarning(queueItems, superAdminData.letterRounds); // SCRUM-140
  if (roundWarning && !confirm(roundWarning)) return;
  const appendBatch = (queueItems.find(d => d.appendDispatchBatch) || {}).appendDispatchBatch || null;
  if (appendBatch) {
    const addToOld = confirm(appendBatchConfirmText('หนังสือส่งตัว', companyName, appendBatch, queueItems.map(d => d.nameTh)));
    if (addToOld) {
      try {
        const res = await fetch('/api/admin/super-admin/documents/issue-dispatch-letter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentIds, companyName, appendToBatchId: appendBatch.batchId }),
        });
        const data = await res.json();
        if (data.success) {
          alert('🎉 ' + data.message);
          await window.loadSuperAdminOverview();
          await loadDashboardSummary();
          await loadStudents();
          window.openOfficialLetterPreview('DISPATCH', studentIds, companyName, data.batchId);
        } else {
          alert('เกิดข้อผิดพลาด: ' + (data.message || 'เพิ่มชื่อเข้าหนังสือส่งตัวไม่สำเร็จ'));
        }
      } catch (err) {
        console.error(err);
      }
      return;
    }
  }
  const suggestedNo = superAdminData.suggestedLetterNo?.docNo || '';
  const docNo = prompt(
    `ระบุเลขที่หนังสือส่งตัวนิสิตเข้าฝึกงาน สำหรับ "${companyName}" (${studentIds.length} คน ที่บริษัทตอบรับแล้ว):`,
    suggestedNo
  );
  if (!docNo) return;

  try {
    const send = async (allowDuplicateNo = false) => (await fetch('/api/admin/super-admin/documents/issue-dispatch-letter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentIds, docNo, companyName, allowDuplicateNo }),
    })).json();
    let data = await send();
    if (data.duplicateNo) {
      if (!confirm(`${data.message}\n\nยืนยันใช้เลขนี้ซ้ำ?`)) return;
      data = await send(true);
    }
    if (data.success) {
      alert('🎉 ' + data.message);
      await window.loadSuperAdminOverview();
      await loadDashboardSummary();
      await loadStudents();
      window.openOfficialLetterPreview('DISPATCH', studentIds, companyName, data.batchId);
    } else {
      alert('เกิดข้อผิดพลาด: ' + (data.message || 'ไม่สามารถออกหนังสือส่งตัวได้'));
    }
  } catch (err) {
    console.error(err);
  }
};

window.toggleDocumentLockOverride = async function(studentId) {
  try {
    const res = await fetch('/api/admin/super-admin/documents/toggle-lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId }),
    });
    const data = await res.json();
    if (data.success) {
      alert('🔔 ' + data.message);
      await window.loadSuperAdminOverview();
    }
  } catch (err) {
    console.error(err);
  }
};

function renderArchiveHistoryTable() {
  const tbody = document.getElementById('archive-history-tbody');
  if (!tbody) return;
  const list = superAdminData.archivedApplications || [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center py-6 text-gray-400">ยังไม่มีประวัติบริษัทเดิมที่ถูกปฏิเสธใน Archive</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(a => `
    <tr>
      <td style="font-weight:700; color:#1E1B4B;">${a.studentCode}</td>
      <td>${a.studentName}</td>
      <td>${a.major}</td>
      <td style="font-weight:700; color:#991B1B;">${a.companyName}</td>
      <td>
        <span style="background:#FEE2E2; color:#991B1B; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">
          ${a.reason === 'COMPANY_REJECTED' ? 'บริษัทปฏิเสธในใบตอบรับ' : a.reason === 'NO_RESPONSE' ? 'บริษัทไม่ตอบ' : a.reason === 'CANCELLED' ? 'นิสิตปิดคำขอ (เลือกยื่นบริษัทอื่น)' : 'ที่ปรึกษาไม่อนุมัติ Checklist'}
        </span>
      </td>
      <td style="font-size:12px; color:#475569;">${a.note || '-'}</td>
      <td style="font-size:11.5px; color:#64748B;">${new Date(a.archivedAt).toLocaleDateString('th-TH')}</td>
    </tr>
  `).join('');
}

// ===== คำตอบ Checklist ใน Archive: แสดงเป็น Checklist จริง (แยกหมวด + ✓/✗ + ข้อความคำถาม) =====
// Archive เก็บ snapshot เป็น [{ itemId, description, checked, detail }] แต่ไม่มีชื่อหมวด
// จึงหาหมวดจาก itemId ผ่าน /api/admin/checklist-versions (ทุกเวอร์ชัน เพราะ Archive เก่าอาจใช้เวอร์ชันก่อน)
type ArchivedChecklistAnswer = { itemId?: number; description: string; checked: boolean; detail?: string };
let archiveItemSectionMap: Map<number, { secKey: string; title: string; secOrder: number; itemOrder: number }> | null = null;
let archiveItemSectionMapLoading: Promise<void> | null = null;

function loadArchiveItemSectionMap(): Promise<void> {
  if (archiveItemSectionMap) return Promise.resolve();
  if (!archiveItemSectionMapLoading) {
    archiveItemSectionMapLoading = fetch('/api/admin/checklist-versions')
      .then((res) => res.json())
      .then((data) => {
        const map = new Map<number, { secKey: string; title: string; secOrder: number; itemOrder: number }>();
        (data?.versions || []).forEach((v: any) => {
          (v.sections || []).forEach((sec: any) => {
            (sec.items || []).forEach((it: any) => {
              map.set(Number(it.id), { secKey: `${v.id}-${sec.id}`, title: String(sec.title || ''), secOrder: Number(sec.order) || 0, itemOrder: Number(it.order) || 0 });
            });
          });
        });
        archiveItemSectionMap = map;
      })
      .catch(() => {
        archiveItemSectionMap = new Map(); // โหลดไม่ได้ -> แสดงแบบรายการเดียวไม่แยกหมวด
      });
  }
  return archiveItemSectionMapLoading;
}

function normalizeArchivedAnswers(raw: any): ArchivedChecklistAnswer[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((x: any) => ({
      itemId: x?.itemId != null ? Number(x.itemId) : undefined,
      description: String(x?.description || x?.text || ''),
      checked: Boolean(x?.checked),
      detail: String(x?.detail || ''),
    }));
  }
  // รูปแบบเก่า: object { index: { checked, text } }
  return Object.entries(raw).map(([k, v]: [string, any]) => ({
    description: `ข้อที่ ${Number(k) + 1}`,
    checked: Boolean(v?.checked),
    detail: String(v?.text || ''),
  }));
}

function renderArchivedChecklistAnswers(raw: any): string {
  const answers = normalizeArchivedAnswers(raw);
  if (answers.length === 0) return '';

  const passed = answers.filter((x) => x.checked).length;
  const allPass = passed === answers.length;

  // จัดกลุ่มตามหมวด (ถ้ารู้หมวด) เรียงตามลำดับหมวด/ข้อ
  const groups: { key: string; title: string; order: number; items: (ArchivedChecklistAnswer & { o: number })[] }[] = [];
  answers.forEach((ans, i) => {
    const info = ans.itemId != null ? archiveItemSectionMap?.get(ans.itemId) : undefined;
    const key = info ? info.secKey : '__none__';
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, title: info ? info.title : '', order: info ? info.secOrder : 9999, items: [] };
      groups.push(g);
    }
    g.items.push({ ...ans, o: info ? info.itemOrder : 1000 + i });
  });
  groups.sort((a, b) => a.order - b.order);
  groups.forEach((g) => g.items.sort((a, b) => a.o - b.o));
  const showHeaders = groups.some((g) => g.title);

  const row = (ans: ArchivedChecklistAnswer) => `
    <div style="display:flex; align-items:flex-start; gap:8px; padding:7px 4px; border-bottom:1px solid #F1F5F9;">
      <span class="material-icons" aria-hidden="true" style="flex:none; font-size:19px; margin-top:1px; color:${ans.checked ? '#16A34A' : '#DC2626'};">${ans.checked ? 'check_box' : 'disabled_by_default'}</span>
      <div style="flex:1; min-width:0;">
        <div style="font-size:12.5px; color:#1E293B; line-height:1.55;">${escapeHtmlText(ans.description || '-')}</div>
        ${ans.detail ? `<div style="font-size:11.5px; color:#2563EB; margin-top:2px;">คำตอบ/หมายเหตุของนิสิต: ${escapeHtmlText(ans.detail)}</div>` : ''}
      </div>
      <span style="flex:none; font-size:11px; font-weight:700; padding:1px 8px; border-radius:10px; ${ans.checked ? 'background:#DCFCE7; color:#166534;' : 'background:#FEE2E2; color:#991B1B;'}">${ans.checked ? 'ผ่าน' : 'ไม่ผ่าน'}</span>
    </div>`;

  return `
    <details style="margin-top:10px; font-size:12px;">
      <summary style="cursor:pointer; color:#4F46E5; font-weight:700; user-select:none;">
        ดูคำตอบ Checklist ในรอบนี้
        <span style="margin-left:6px; font-size:11px; font-weight:700; padding:1px 8px; border-radius:10px; ${allPass ? 'background:#DCFCE7; color:#166534;' : 'background:#FEF3C7; color:#92400E;'}">ผ่าน ${passed}/${answers.length} ข้อ</span>
      </summary>
      <div style="margin-top:8px; padding:6px 12px 10px; background:white; border-radius:10px; border:1px solid #E2E8F0; max-height:380px; overflow-y:auto;">
        ${groups.map((g) => {
          const gp = g.items.filter((x) => x.checked).length;
          return `
            ${showHeaders ? `
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:10px; padding:6px 8px; background:#EEF2FF; border-radius:8px;">
                <span style="font-size:12.5px; font-weight:800; color:#3730A3;">${escapeHtmlText(g.title || 'ข้ออื่น ๆ')}</span>
                <span style="flex:none; font-size:11px; color:#4338CA; font-weight:700;">${gp}/${g.items.length}</span>
              </div>` : ''}
            ${g.items.map(row).join('')}
          `;
        }).join('')}
      </div>
    </details>`;
}

window.openStudentArchiveModal = function(studentId: number) {
  // โหลดชื่อหมวด Checklist ครั้งแรก แล้ววาดใหม่เมื่อได้ข้อมูล (ระหว่างรอแสดงแบบไม่แยกหมวดไปก่อน)
  if (!archiveItemSectionMap) {
    loadArchiveItemSectionMap().then(() => {
      const m = document.getElementById('student-archive-modal');
      if (m && m.style.display !== 'none') window.openStudentArchiveModal(studentId);
    });
  }
  const modal = document.getElementById('student-archive-modal');
  const bodyEl = document.getElementById('student-archive-modal-body');
  const titleEl = document.getElementById('student-archive-modal-title');
  const subEl = document.getElementById('student-archive-modal-subtitle');
  if (!modal || !bodyEl) return;

  const allArchives = superAdminData.archivedApplications || [];
  const archives = allArchives.filter((a: any) => a.studentId === studentId || a.studentCode === String(studentId));
  const student = (superAdminData.documentQueue || []).find((d: any) => d.studentId === studentId);

  const studentName = student ? `${student.nameTh} (${student.studentCode})` : (archives[0]?.studentName ? `${archives[0].studentName} (${archives[0].studentCode})` : `รหัสนิสิต ${studentId}`);
  const major = student?.major || archives[0]?.major || '';

  if (titleEl) titleEl.textContent = `ประวัติการยื่นบริษัทเดิม (Archive) - ${studentName}`;
  if (subEl) subEl.textContent = `สาขาวิชา${major} • มีประวัติรอบที่ไม่ผ่านทั้งหมด ${archives.length} รายการ`;

  if (archives.length === 0) {
    bodyEl.innerHTML = `
      <div style="text-align:center; padding:40px 20px; color:#94A3B8;">
        <span class="material-icons" style="font-size:48px; opacity:0.5;">inventory_2</span>
        <p style="margin-top:8px; font-weight:600;">ยังไม่มีประวัติรอบก่อนหน้าในระบบ Archive สำหรับนิสิตคนนี้</p>
      </div>
    `;
  } else {
    bodyEl.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:14px;">
        ${archives.map((a: any, idx: number) => {
          const reasonLabel = a.reason === 'COMPANY_REJECTED'
            ? 'บริษัทปฏิเสธในใบตอบรับ'
            : a.reason === 'ADVISOR_REJECTED'
            ? 'ที่ปรึกษาไม่อนุมัติ Checklist'
            : a.reason === 'NO_RESPONSE'
            ? 'บริษัทไม่ตอบ'
            : 'ยกเลิกการสมัคร';
          const reasonColor = a.reason === 'COMPANY_REJECTED' ? '#DC2626' : '#D97706';
          const reasonBg = a.reason === 'COMPANY_REJECTED' ? '#FEF2F2' : '#FFFBEB';
          const dateStr = a.archivedAt ? new Date(a.archivedAt).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';

          return `
            <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:14px; padding:16px;">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
                <div>
                  <div style="display:flex; align-items:center; gap:8px;">
                    <span style="background:#EEF2FF; color:#4338CA; font-weight:800; font-size:11px; padding:2px 8px; border-radius:999px;">รอบที่ ${archives.length - idx}</span>
                    <span style="font-weight:800; color:#1E1B4B; font-size:15px;">${escapeHtmlText(a.companyName || '-')}</span>
                  </div>
                  <div style="font-size:12.5px; color:#475569; margin-top:4px;">
                    ตำแหน่ง: <strong>${escapeHtmlText(a.position || 'นิสิตฝึกงาน')}</strong>
                    ${a.province ? ` • จังหวัด: <strong>${escapeHtmlText(a.province)}</strong>` : ''}
                  </div>
                  ${a.contactPersonName || a.phone || a.email ? `
                    <div style="font-size:11.5px; color:#64748B; margin-top:3px;">
                      ผู้ติดต่อ: ${escapeHtmlText(a.contactPersonName || '-')} ${a.phone ? `| โทร: ${escapeHtmlText(a.phone)}` : ''} ${a.email ? `| อีเมล: ${escapeHtmlText(a.email)}` : ''}
                    </div>
                  ` : ''}
                  ${a.companyAddress ? `
                    <div style="font-size:11.5px; color:#64748B; margin-top:2px;">
                      ที่อยู่: ${escapeHtmlText(a.companyAddress)}
                    </div>
                  ` : ''}
                </div>
                <div style="text-align:right;">
                  <span style="display:inline-block; background:${reasonBg}; color:${reasonColor}; border:1px solid ${reasonColor}33; font-weight:700; font-size:11.5px; padding:3px 10px; border-radius:999px;">
                    ${reasonLabel}
                  </span>
                  <div style="font-size:11px; color:#94A3B8; margin-top:4px;">${dateStr}</div>
                </div>
              </div>

              ${a.note ? `
                <div style="margin-top:10px; padding:8px 12px; background:#FFFFFF; border-left:3px solid ${reasonColor}; border-radius:4px; font-size:12px; color:#334155;">
                  <strong>หมายเหตุ / สาเหตุ:</strong> ${escapeHtmlText(a.note)}
                </div>
              ` : ''}

              ${a.fileName || a.fileUrl ? `
                <div style="margin-top:10px; padding:8px 12px; background:#F1F5F9; border-radius:8px; display:flex; align-items:center; justify-content:space-between;">
                  <div style="display:flex; align-items:center; gap:6px; font-size:12px; color:#1E293B;">
                    <span class="material-icons" style="font-size:16px; color:#475569;">attach_file</span>
                    <span>ไฟล์ใบตอบรับที่แนบ: <strong>${escapeHtmlText(a.fileName || 'ไฟล์เอกสาร')}</strong></span>
                  </div>
                  ${a.fileUrl ? `<a href="${a.fileUrl}" target="_blank" style="font-size:11.5px; color:#2563EB; font-weight:700; text-decoration:none;">ดูไฟล์ ↗</a>` : ''}
                </div>
              ` : ''}

              ${a.ocr ? `
                <div style="margin-top:8px; font-size:11.5px; color:#64748B;">
                  ผล OCR: คาดว่าเป็น "${a.ocr.suggestedResult === 'ACCEPTED' ? 'ตอบรับ' : 'ปฏิเสธ'}" (ความมั่นใจ ${Math.round((a.ocr.confidence || 0) * 100)}%)
                </div>
              ` : ''}

              ${renderArchivedChecklistAnswers(a.answers)}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  modal.style.display = 'flex';
};

window.closeStudentArchiveModal = function() {
  const modal = document.getElementById('student-archive-modal');
  if (modal) modal.style.display = 'none';
};

// พรีวิวและพิมพ์หนังสือราชการ PDF (หนังสือขอความอนุเคราะห์ + แบบฟอร์มใบตอบรับ หรือ หนังสือส่งตัว)
// ===== "ฉบับหนังสือ": 1 ฉบับ = 1 เลขที่ ต่อ 1 บริษัท พร้อมรายชื่อ ณ วันที่ออก (snapshot จาก server) =====
function letterBatchById(batchId) {
  return (superAdminData.letterBatches || []).find(b => b.batchId === batchId) || null;
}

/** ฉบับหนังสือขอความอนุเคราะห์ที่ถูกยกเลิกล่าสุด ซึ่งตั้งนิสิตคนนี้กลับเป็น "รอออกหนังสือ" (BR-45.1) */
function latestCancelledBatchOf(studentId) {
  return (superAdminData.letterBatches || [])
    .filter(b => b.type === 'REQUEST' && b.cancelledAt && (b.cancelledStudentIds || []).includes(studentId))
    .sort((a, b) => String(b.cancelledAt || '').localeCompare(String(a.cancelledAt || '')))[0] || null;
}

/** ปุ่มยกเลิกฉบับ: เฉพาะหนังสือขอความอนุเคราะห์ที่ยังมีนิสิตใช้อยู่ · ยกเลิกไม่ได้ → ปุ่มจาง + เหตุผลใน tooltip */
function letterCancelButtonHtml(b) {
  if (b.type !== 'REQUEST' || b.cancelledAt || Array.isArray(b.supersededBy)) return '';
  const blocked = b.cancelBlock || '';
  return `
    <button type="button" ${blocked ? 'disabled' : ''} onclick="event.stopPropagation(); window.cancelRequestLetter('${escapeHtmlText(b.batchId)}')"
      title="${escapeHtmlText(blocked || 'ยกเลิกหนังสือฉบับนี้ (ออกผิด) แล้วออกฉบับใหม่')}"
      style="background:#FFFFFF; color:${blocked ? '#CBD5E1' : '#B91C1C'}; border:1px solid ${blocked ? '#E2E8F0' : '#FECACA'}; padding:3px 9px; border-radius:6px; font-size:11px; font-weight:700; cursor:${blocked ? 'not-allowed' : 'pointer'};">
      ✕ ยกเลิก
    </button>`;
}

/** ฉบับที่ไม่มีนิสิตใช้แล้ว (ออกฉบับใหม่ทับ / บริษัทปฏิเสธ) → ป้ายเทาแทนปุ่มยกเลิก */
function supersededBadgeHtml(b) {
  if (!Array.isArray(b.supersededBy)) return '';
  const text = b.supersededBy.length > 0
    ? `มีฉบับใหม่แทนแล้ว (${b.supersededBy.join(', ')})`
    : 'ไม่ได้ใช้แล้ว';
  return `
    <span title="นิสิตในฉบับนี้ไม่ได้ใช้ฉบับนี้แล้ว (ออกฉบับใหม่แทน หรือบริษัทปฏิเสธ) จึงไม่ต้องยกเลิก"
      style="background:#F1F5F9; color:#64748B; border:1px solid #E2E8F0; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap;">
      ${escapeHtmlText(text)}
    </span>`;
}

/** ปุ่มยกเลิกในแถวนิสิต: ยกเลิกฉบับที่นิสิตใช้อยู่ (ทั้งฉบับ) — แสดงเฉพาะตอนยกเลิกได้ */
function studentRowCancelButtonHtml(d) {
  const b = d.requestLetterBatchId ? letterBatchById(d.requestLetterBatchId) : null;
  if (!b || b.type !== 'REQUEST' || b.cancelledAt || b.cancelBlock) return '';
  return `
    <button type="button" onclick="event.stopPropagation(); window.cancelRequestLetter('${escapeHtmlText(b.batchId)}')"
      title="ยกเลิกหนังสือเลขที่ ${escapeHtmlText(b.docNo || '-')} (ออกผิด) แล้วออกฉบับใหม่"
      style="background:#FFFFFF; color:#B91C1C; border:1px solid #FECACA; padding:3px 7px; border-radius:6px; font-size:10.5px; font-weight:700; cursor:pointer;">
      ✕ ยกเลิกหนังสือ
    </button>`;
}

window.cancelRequestLetter = async function(batchId) {
  const b = letterBatchById(batchId);
  if (!b) return;
  // นิสิตที่จะถูกยกเลิก = คนที่ยังใช้ฉบับนี้อยู่ (ยกเลิกทั้งฉบับ ไม่ใช่รายคน)
  const activeIds = Array.isArray(b.activeStudentIds) ? b.activeStudentIds : (b.students || []).map(s => s.studentId);
  const affected = (b.students || []).filter(s => activeIds.includes(s.studentId));
  const names = affected.map(s => s.nameTh).join(', ');
  const multiWarn = affected.length > 1
    ? `⚠️ ฉบับนี้มีนิสิต ${affected.length} คน — ยกเลิกแล้วทุกคนในฉบับจะกลับไปรอออกหนังสือ\n\n`
    : '';
  const reason = prompt(
    `ยกเลิกหนังสือขอความอนุเคราะห์เลขที่ ${b.docNo || '-'} (${b.companyName})\n` +
    `นิสิต: ${names}\n\n` +
    multiWarn +
    `• ฉบับนี้จะเก็บเป็นประวัติ และนิสิตดาวน์โหลดไม่ได้อีก\n` +
    `• นิสิตกลับไป "รอออกหนังสือ" แล้วออกฉบับใหม่ด้วยปุ่มเดิม\n\n` +
    `ระบุเหตุผลที่ยกเลิก (นิสิตจะเห็นเหตุผลนี้):`,
    ''
  );
  if (reason === null) return;
  if (!reason.trim()) {
    alert('กรุณาระบุเหตุผลที่ยกเลิก');
    return;
  }
  try {
    const res = await fetch('/api/admin/super-admin/documents/cancel-request-letter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchId, reason: reason.trim() }),
    });
    const data = await res.json();
    alert(data.success ? '✅ ' + data.message : 'ยกเลิกไม่สำเร็จ: ' + (data.message || ''));
    if (data.success) await window.loadSuperAdminOverview();
  } catch (err) {
    console.error(err);
    alert('ยกเลิกไม่สำเร็จ กรุณาลองใหม่');
  }
};

/** ฉบับหนังสือของบริษัท (เก่า → ใหม่) */
/** จังหวัดสำหรับเทียบ — กติกาเดียวกับ normProvince ใน src/utils/companyBranch.ts (server) */
function docProvinceKey(raw) {
  const p = String(raw ?? '').replace(/^\s*จังหวัด/, '').replace(/\s+/g, '').toLowerCase();
  if (['', '-', 'รอระบุจังหวัด', 'ไม่ระบุ'].includes(p)) return '';
  if (p.startsWith('กรุงเทพ') || p === 'กทม' || p === 'กทม.' || p === 'bangkok') return 'กรุงเทพมหานคร';
  return p;
}
function docProvinceLabel(raw) {
  const key = docProvinceKey(raw);
  if (key === 'กรุงเทพมหานคร') return key;
  return String(raw ?? '').replace(/^\s*จังหวัด\s*/, '').trim();
}

/** ฉบับหนังสือของบริษัทนี้ (+สาขาจังหวัดนี้) · provinceKey ไม่ส่ง = ทุกสาขา · ฉบับที่ไม่รู้จังหวัด = แสดงทุกสาขาของบริษัท */
function batchesOfCompany(companyName, provinceKey?) {
  const norm = (s) => String(s || '').trim().toLowerCase();
  return (superAdminData.letterBatches || [])
    .filter(b => norm(b.companyName) === norm(companyName))
    .filter(b => provinceKey === undefined || !Array.isArray(b.provinces) || b.provinces.length === 0 || b.provinces.includes(provinceKey || '') || !provinceKey)
    .sort((a, b) => String(a.issuedAt || '').localeCompare(String(b.issuedAt || '')));
}

function thaiDateOf(ymd) {
  const d = ymd ? new Date(ymd) : new Date();
  return (isNaN(d.getTime()) ? new Date() : d).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
}

/** ฉบับที่ควรใช้พรีวิว: ระบุตรง ๆ หรือฉบับเดียวกันของนิสิตที่เลือกทั้งหมด (ปุ่มในแถวนิสิต -> หนังสือทั้งฉบับของคนนั้น) */
function resolveLetterBatch(type, studentIds, batchId) {
  if (batchId) return letterBatchById(batchId);
  const field = type === 'DISPATCH' ? 'dispatchLetterBatchId' : 'requestLetterBatchId';
  const ids = Array.from(new Set((superAdminData.documentQueue || [])
    .filter(d => studentIds.includes(d.studentId))
    .map(d => d[field] || '')));
  return ids.length === 1 && ids[0] ? letterBatchById(ids[0]) : null;
}

window.openOfficialLetterPreview = function(type, studentIds, companyName, batchId) {
  const modal = document.getElementById('official-letter-modal');
  const titleEl = document.getElementById('official-letter-modal-title');
  const areaEl = document.getElementById('official-letter-print-area');
  if (!modal || !areaEl) return;

  const cfg = superAdminData.academicConfig || {};
  // ออกแล้ว -> ใช้ฉบับจริง (เลขที่/วันที่/รายชื่อ ณ วันที่ออก · ลายเซ็น/ผู้ลงนามใช้ค่าปัจจุบัน) · ยังไม่ออก -> พรีวิวร่างจากรายชื่อที่เลือก
  const batch = resolveLetterBatch(type, studentIds, batchId);
  const isDraft = !batch;
  const students = batch
    ? batch.students
    : (superAdminData.documentQueue || []).filter(d => studentIds.includes(d.studentId));
  const first = students[0] || { companyName: companyName || '' };
  companyName = batch?.companyName || companyName;

  // ชื่อเอกสาร = ชื่อไฟล์ตอน "บันทึกเป็น PDF" (browser ใช้ <title> เป็นชื่อไฟล์เริ่มต้น)
  window.currentLetterDocTitle = letterFileTitle(type, companyName);

  // ลายเซ็น/ผู้ลงนาม: ใช้ค่าตั้งค่าปัจจุบันเสมอ (ทั้งร่างและฉบับที่ออกแล้ว) · ไม่มีค่า → ค่าที่เก็บไว้ในฉบับ
  const signatureDataUrl = cfg.signatureDataUrl || batch?.signatureSnapshot || '';
  const docNo = batch ? batch.docNo : `${cfg.defaultDocPrefix || 'อว 7316/'}ว ....... (ร่าง)`;

  if (titleEl) {
    const kind = type === 'DISPATCH' ? 'หนังสือส่งตัวนิสิตเข้าฝึกงาน' : 'หนังสือขอความอนุเคราะห์ฝึกงาน';
    titleEl.textContent = isDraft
      ? `พรีวิวร่าง${kind} (${students.length} คน — ยังไม่ออกเลขที่)`
      : `พรีวิว${kind} เลขที่ ${docNo} (${students.length} คน)${batch.cancelledAt ? ' — ยกเลิกแล้ว ห้ามใช้' : ''}`;
  }

  // ชั้นปี: ฉบับใหม่เก็บไว้ในฉบับแล้ว · ฉบับเก่า/ร่างใช้ข้อมูลปัจจุบันจากคิวเอกสาร
  const queueById = new Map((superAdminData.documentQueue || []).map(d => [d.studentId, d]));
  const recipient = letterRecipient(batch, students);
  // แบบหนังสือกลาง: src/client/components/official_letter.ts (ฝั่งนิสิตใช้แบบเดียวกัน)
  // โหลดฟอนต์สำรอง Sarabun (ฟอนต์หลัก TH Sarabun New ประกาศ @font-face ในแบบหนังสือเอง)
  ensureSarabunFont();
  areaEl.innerHTML = window.buildOfficialLetterHtml({
    type,
    academicYear: cfg.currentAcademicYear || '', // หนังสือส่งตัว: "ประจำปีการศึกษา ..."
    docNo,
    letterDate: batch?.letterDate || '',
    companyName: companyName || first.companyName || '',
    recipientName: recipient.name,
    recipientPosition: recipient.position,
    instructors: letterInstructors(batch, students, cfg),
    signatoryName: cfg.deanSignatory || batch?.signatoryName || '',
    signatoryPosition: cfg.deanPosition || batch?.signatoryPosition || '',
    signatureDataUrl,
    officePhone: cfg.officePhone || '',
    students: students.map(s => ({ ...s, year: s.year || queueById.get(s.studentId)?.year || '' })),
    revisedAt: batch?.revisedAt || '', // หน้า 2 "ปรับปรุงรายชื่อ ณ วันที่ ..." (SCRUM-171)
  });

  modal.style.display = 'flex';
};

/** อาจารย์รายวิชาผู้ประสานงาน: ฉบับที่ออกแล้วใช้ค่าที่เก็บไว้ · ร่าง/ฉบับเก่าใช้ค่าตั้งค่าปัจจุบันตามสาขาของนิสิต */
function letterInstructors(batch, students, cfg) {
  if (batch?.instructors?.length) return batch.instructors;
  const map = cfg.courseInstructors || {};
  const codes = Array.from(new Set(students.map(s => findIctMajor(s.major)?.code || '').filter(Boolean)));
  return codes
    .map(code => ({ major: findIctMajor(code)?.name || code, name: map[code]?.name || '', phone: map[code]?.phone || '' }))
    .filter(c => c.name || c.phone);
}

/** ผู้รับหนังสือ: ฉบับที่ออกแล้วใช้ค่าที่เก็บไว้ · ร่าง/ฉบับเก่าใช้ "บุคคลที่ให้หนังสือความอนุเคราะห์" ที่นิสิตกรอก */
function letterRecipient(batch, students) {
  if (batch?.recipientName) return { name: batch.recipientName, position: batch.recipientPosition || '' };
  const ids = students.map(s => s.studentId);
  const rows = (superAdminData.documentQueue || []).filter(d => ids.includes(d.studentId));
  const withName = rows.find(d => String(d.letterRecipientName || '').trim());
  return {
    name: withName ? withName.letterRecipientName : '',
    position: withName ? (withName.letterRecipientPosition || '') : '',
  };
}

// ชื่อไฟล์ PDF ของหนังสือราชการ (ตัดอักขระที่ใช้ในชื่อไฟล์ Windows ไม่ได้: \ / : * ? " < > |)
// ฝั่งนิสิตใช้รูปแบบเดียวกัน (status_all.ts → letterFileTitle)
function letterFileTitle(type, companyName) {
  const comp = String(companyName || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'สถานประกอบการ';
  return type === 'DISPATCH'
    ? `หนังสือส่งตัวมหาวิทยาลัยพะเยา (${comp})`
    : `ขอความอนุเคราะห์รับนิสิตฝึกงาน มหาวิทยาลัยพะเยา (${comp})`;
}

window.closeOfficialLetterModal = function() {
  const modal = document.getElementById('official-letter-modal');
  if (modal) modal.style.display = 'none';
};

// ===== ดาวน์โหลดหนังสือเป็นไฟล์ PDF ตรง (ไม่ผ่านหน้าพิมพ์) — ชื่อไฟล์ตาม letterFileTitle เสมอ =====
// html2pdf.js วาดหน้าเว็บเป็นภาพแล้วใส่ใน PDF (ภาษาไทยถูกต้องเพราะใช้ฟอนต์ที่ browser แสดงอยู่)
// โหลดจาก cdnjs พร้อม SRI (integrity) — ถ้าไฟล์บน CDN ถูกแก้ browser จะไม่ยอมรัน
const HTML2PDF_JS = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
const HTML2PDF_SRI = 'sha512-GsLlZN/3F2ErC5ifS5QtgpiJtWd43JWSuIgh7mbzZ8zBps+dvLusV+eNQATqgA/HdeKFVgA5v3S/cIrLF7QnIg==';
let html2pdfLoading: Promise<any> | null = null;

function loadHtml2Pdf(): Promise<any> {
  if ((window as any).html2pdf) return Promise.resolve((window as any).html2pdf);
  if (html2pdfLoading) return html2pdfLoading;
  html2pdfLoading = new Promise((resolve, reject) => {
    const js = document.createElement('script');
    js.src = HTML2PDF_JS;
    js.integrity = HTML2PDF_SRI;
    js.crossOrigin = 'anonymous';
    js.referrerPolicy = 'no-referrer';
    js.onload = () => resolve((window as any).html2pdf);
    js.onerror = () => { html2pdfLoading = null; reject(new Error('โหลดตัวสร้าง PDF ไม่สำเร็จ')); };
    document.head.appendChild(js);
  });
  return html2pdfLoading;
}

// ฟอนต์ต้องโหลดเสร็จก่อนวาด (TH Sarabun New จาก public/fonts + Sarabun สำรอง) ไม่งั้นตัวอักษรใน PDF จะเป็นฟอนต์สำรองของเครื่อง
async function ensureSarabunFont() {
  if (!document.querySelector('link[data-font="sarabun"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;600;700;800&display=swap';
    link.dataset.font = 'sarabun';
    document.head.appendChild(link);
    await new Promise((r) => { link.onload = r; link.onerror = r; });
  }
  try {
    await Promise.all(['400', '700'].map((w) => (document as any).fonts.load(`${w} 16pt "TH Sarabun New"`)));
  } catch {
    // โหลดฟอนต์ไม่ได้ → ใช้ฟอนต์สำรองของเครื่อง
  }
}

// ===== วาดแต่ละแผ่นของหนังสือเป็นภาพด้วยตัววาดข้อความของ browser เอง =====
// html2canvas วาดตัวอักษรเองทีละช่วง ทำให้สระ/วรรณยุกต์ไทย (ำ ่ ้ ิ ี ุ) หลุดตำแหน่ง
// → ใส่ HTML ของแต่ละแผ่นใน SVG <foreignObject> แล้ววาดลง canvas (browser จัดสระ/วรรณยุกต์ถูกต้องเหมือนบนจอ)
// SVG ที่ใช้เป็นภาพโหลดไฟล์ภายนอกไม่ได้ → ฝังฟอนต์เป็น data URL
// รูป (ตรา มพ. / ลายเซ็น) ไม่ใส่ใน SVG: รูปซ้อนใน SVG บางครั้งยังถอดรหัสไม่เสร็จตอนวาด (ตราหาย) → วาดลง canvas เองตามตำแหน่งจริงบนจอ
const letterDataUrlCache: Record<string, Promise<string>> = {};
function fetchAsDataUrl(url: string): Promise<string> {
  if (!letterDataUrlCache[url]) {
    letterDataUrlCache[url] = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`โหลด ${url} ไม่สำเร็จ`);
        return r.blob();
      })
      .then((b) => new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.onerror = () => reject(fr.error);
        fr.readAsDataURL(b);
      }))
      .catch((err) => {
        delete letterDataUrlCache[url];
        throw err;
      });
  }
  return letterDataUrlCache[url];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`โหลดรูป ${src.slice(0, 40)} ไม่สำเร็จ`));
    img.src = src;
  });
}

function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('วาดหน้าหนังสือไม่สำเร็จ'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

/** แผ่นหนังสือทุกแผ่น (A4) ต่อกันเป็น canvas เดียว — สูงแผ่นละ (กว้าง x 297/210) พอดีหน้า PDF */
async function renderLetterPagesToCanvas(areaEl: HTMLElement, scale = 2): Promise<HTMLCanvasElement> {
  const letterEl = areaEl.querySelector('.official-letter') as HTMLElement | null;
  const pages = Array.from(areaEl.querySelectorAll('.official-letter-sheet')) as HTMLElement[];
  if (!letterEl || pages.length === 0) throw new Error('ไม่พบหน้าหนังสือ');

  const [regular, bold] = await Promise.all([
    fetchAsDataUrl('/fonts/THSarabunNew.woff'),
    fetchAsDataUrl('/fonts/THSarabunNew-Bold.woff'),
  ]);
  const fontCss = `
    @font-face { font-family:'TH Sarabun New'; src:url('${regular}') format('woff'); font-weight:400; font-style:normal; }
    @font-face { font-family:'TH Sarabun New'; src:url('${bold}') format('woff'); font-weight:700; font-style:normal; }
    .official-letter p { margin:0; font-size:inherit; color:#000; line-height:6.37mm; }`;

  const MM = 96 / 25.4; // px ต่อ mm (CSS)
  const pageW = 210 * MM;
  const pageH = 297 * MM;
  const outW = Math.round(pageW * scale);
  const outH = Math.floor((outW * 297) / 210); // ตรงกับที่ html2pdf ตัดหน้า → ไม่มีหน้าว่างเกิน
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH * pages.length;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const serializer = new XMLSerializer();
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i].cloneNode(true) as HTMLElement;
    page.style.boxShadow = 'none';
    // รูปในสำเนา SVG: ซ่อนไว้ (คงที่ว่างเดิม) แล้ววาดเองด้านล่าง
    for (const img of Array.from(page.querySelectorAll('img'))) {
      img.removeAttribute('src');
      img.style.visibility = 'hidden';
    }
    const wrap = document.createElement('div');
    wrap.setAttribute('style', `${letterEl.getAttribute('style') || ''}; margin:0; width:210mm; transform:scale(${scale}); transform-origin:0 0;`);
    wrap.className = 'official-letter';
    const style = document.createElement('style');
    style.textContent = fontCss;
    wrap.appendChild(style);
    wrap.appendChild(page);
    const xhtml = serializer.serializeToString(wrap);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${Math.ceil(pageH * scale)}">`
      + `<foreignObject x="0" y="0" width="100%" height="100%">${xhtml}</foreignObject></svg>`;
    const img = await loadSvgImage(svg);
    // รอให้ browser ถอดรหัสฟอนต์ที่ฝังใน SVG ให้เสร็จ (ครั้งแรกบางเครื่องวาดก่อนฟอนต์พร้อม)
    await new Promise((r) => setTimeout(r, 50));
    ctx.drawImage(img, 0, i * outH, outW, Math.ceil(pageH * scale));

    // วาดรูปตามตำแหน่ง/ขนาดที่แสดงจริงในแผ่นนั้น (รองรับหน้าที่ถูก zoom: เทียบสัดส่วนกับความกว้างแผ่น)
    const pageRect = pages[i].getBoundingClientRect();
    const f = outW / pageRect.width;
    for (const el of Array.from(pages[i].querySelectorAll('img')) as HTMLImageElement[]) {
      const r = el.getBoundingClientRect();
      const src = el.getAttribute('src') || '';
      if (!src || r.width === 0 || r.height === 0) continue;
      const pic = await loadImage(src.startsWith('data:') ? src : await fetchAsDataUrl(src));
      ctx.drawImage(pic, (r.left - pageRect.left) * f, i * outH + (r.top - pageRect.top) * f, r.width * f, r.height * f);
    }
  }
  return canvas;
}

window.downloadOfficialLetterPdf = async function(btn?: HTMLButtonElement) {
  const areaEl = document.getElementById('official-letter-print-area');
  if (!areaEl) return;
  const fileTitle = window.currentLetterDocTitle || 'หนังสือราชการ คณะ ICT มหาวิทยาลัยพะเยา';
  const label = btn?.querySelector('.pdf-btn-label');
  const prevLabel = label?.textContent || '';
  if (btn) btn.disabled = true;
  if (label) label.textContent = 'กำลังสร้าง PDF...';

  try {
    const [html2pdf, canvas] = await Promise.all([loadHtml2Pdf(), renderLetterPagesToCanvas(areaEl)]);
    // ส่ง canvas ให้ html2pdf ตรง ๆ (ข้าม html2canvas) แล้วตัดเป็นหน้า A4 ตามความสูงแผ่น
    await html2pdf()
      .set({
        margin: 0, // ระยะขอบตามระเบียบสารบรรณอยู่ในแบบหนังสือแล้ว (แผ่น A4 เต็มแผ่น)
        filename: `${fileTitle}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      })
      .from(canvas, 'canvas')
      .save();
  } catch (err) {
    console.error('download letter pdf error:', err);
    if (confirm('สร้างไฟล์ PDF ไม่สำเร็จ ต้องการเปิดหน้าพิมพ์แทนไหม?')) window.printOfficialLetter();
  } finally {
    if (btn) btn.disabled = false;
    if (label) label.textContent = prevLabel;
  }
};

window.printOfficialLetter = function() {
  const areaEl = document.getElementById('official-letter-print-area');
  if (!areaEl) return;
  const docTitle = window.currentLetterDocTitle || 'หนังสือราชการ คณะ ICT มหาวิทยาลัยพะเยา';
  const win = window.open('', '_blank', 'width=900,height=750');
  if (!win) {
    // เปิดป๊อปอัปไม่ได้ → พิมพ์จากหน้านี้ ตั้งชื่อหน้าชั่วคราวให้เป็นชื่อไฟล์
    const prevTitle = document.title;
    document.title = docTitle;
    window.print();
    document.title = prevTitle;
    return;
  }
  win.document.write(`
    <!DOCTYPE html>
    <html lang="th">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtmlText(docTitle)}</title>
        <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;600;700;800&display=swap" rel="stylesheet" />
        <style>
          @page {
            size: A4 portrait;
            margin: 0; /* ระยะขอบตามระเบียบสารบรรณอยู่ในแบบหนังสือแล้ว (แผ่น A4 เต็มแผ่น — official_letter.ts) */
          }
          * { box-sizing: border-box; }
          body {
            font-family: 'Sarabun', 'TH Sarabun New', sans-serif;
            font-size: 16pt;
            line-height: 1.6;
            color: #000;
            padding: 0;
            margin: 0;
            word-break: keep-all;
            word-wrap: break-word;
            line-break: strict;
          }
          p {
            text-align: justify;
            text-justify: inter-cluster;
            line-height: 1.6;
            margin-bottom: 12px;
          }
          .letter-preview-sep { display: none; }
          .official-letter-sheet { box-shadow: none !important; }
          @media print {
            body { padding: 0; }
            .official-acceptance-page {
              border-top: none !important;
              margin-top: 0 !important;
              padding-top: 0 !important;
              page-break-before: always;
              break-before: page;
            }
          }
        </style>
      </head>
      <body>
        ${areaEl.innerHTML}
        <script>window.onload = function() { (document.fonts ? document.fonts.ready : Promise.resolve()).then(function() { window.print(); }); };<\/script>
      </body>
    </html>
  `);
  win.document.close();
};

// =========================================================================
// WORKSPACE 6: ส่งออกข้อมูลเชื่อมโยงระบบ Co-op ICT ของพี่แดง (Co-op 01)
// =========================================================================
const selectedCoopStudentIds = new Set<number>();
let currentFilteredCoopList: any[] = [];

/**
 * รายชื่อสำหรับ Co-op 01 = นิสิตฝึกงาน (คิวเอกสาร) + นิสิตสหกิจ (ใบสมัครที่ยังไม่จบ)
 * นิสิตที่มีใบสมัครสหกิจ ใช้แถวสหกิจแทนแถวฝึกงาน (เลือกได้ทางเดียว)
 */
function coopExportSource(): any[] {
  const coopRows = (superAdminData.coopExportRows || []) as any[];
  const coopIds = new Set(coopRows.map(r => r.studentId));
  const internRows = (superAdminData.documentQueue || [])
    .filter((s: any) => !coopIds.has(s.studentId))
    .map((s: any) => ({ ...s, programType: 'INTERNSHIP' }));
  return [...internRows, ...coopRows];
}

window.filterCoopTable = function() {
  renderCoop01PreviewTable();
};

window.clearCoopFilters = function() {
  const searchInput = document.getElementById('coop-search-input') as HTMLInputElement | null;
  const majorSelect = document.getElementById('coop-major-filter') as HTMLSelectElement | null;
  const statusSelect = document.getElementById('coop-status-filter') as HTMLSelectElement | null;
  const typeSelect = document.getElementById('coop-type-filter') as HTMLSelectElement | null;

  if (searchInput) searchInput.value = '';
  if (majorSelect) majorSelect.value = 'ALL';
  if (statusSelect) statusSelect.value = 'DISPATCHED';
  if (typeSelect) typeSelect.value = 'ALL';
  ['coop-cohort-filter', 'coop-window-filter'].forEach(id => {
    const el = document.getElementById(id) as HTMLSelectElement | null;
    if (el) el.value = 'ALL';
  });

  renderCoop01PreviewTable();
};

window.toggleCoopStudentSelection = function(event: Event, studentId: number) {
  event.stopPropagation();
  const checkbox = event.currentTarget as HTMLInputElement;
  if (checkbox.checked) {
    selectedCoopStudentIds.add(studentId);
  } else {
    selectedCoopStudentIds.delete(studentId);
  }
  updateCoopSelectionUi();
};

window.toggleSelectAllCoop = function(event: Event) {
  event.stopPropagation();
  const checkbox = event.currentTarget as HTMLInputElement;
  if (checkbox.checked) {
    currentFilteredCoopList.forEach(s => selectedCoopStudentIds.add(s.studentId));
  } else {
    currentFilteredCoopList.forEach(s => selectedCoopStudentIds.delete(s.studentId));
  }
  renderCoop01PreviewTable();
};

window.clearCoopSelection = function() {
  selectedCoopStudentIds.clear();
  renderCoop01PreviewTable();
};

function updateCoopSelectionUi() {
  const selectedBar = document.getElementById('coop-selected-bar');
  const countEl = document.getElementById('coop-selected-count');
  const btnCountEl = document.getElementById('coop-selected-btn-count');
  const selectAllCheckbox = document.getElementById('select-all-coop') as HTMLInputElement | null;

  const count = selectedCoopStudentIds.size;
  if (countEl) countEl.textContent = String(count);
  if (btnCountEl) btnCountEl.textContent = String(count);

  if (selectedBar) {
    selectedBar.style.display = count > 0 ? 'flex' : 'none';
  }

  if (selectAllCheckbox && currentFilteredCoopList.length > 0) {
    selectAllCheckbox.checked = currentFilteredCoopList.every(s => selectedCoopStudentIds.has(s.studentId));
  }
}

function renderCoop01PreviewTable() {
  const tbody = document.getElementById('coop-preview-tbody');
  if (!tbody) return;
  const rawList = coopExportSource();

  const searchVal = (document.getElementById('coop-search-input') as HTMLInputElement | null)?.value?.trim().toLowerCase() || '';
  const typeVal = (document.getElementById('coop-type-filter') as HTMLSelectElement | null)?.value || 'ALL';
  const majorVal = (document.getElementById('coop-major-filter') as HTMLSelectElement | null)?.value || 'ALL';
  const statusVal = (document.getElementById('coop-status-filter') as HTMLSelectElement | null)?.value || 'DISPATCHED';
  const coopCohortEl = document.getElementById('coop-cohort-filter') as HTMLSelectElement | null;
  const coopWindowEl = document.getElementById('coop-window-filter') as HTMLSelectElement | null;
  fillCohortSelect(coopCohortEl, rawList);
  fillWindowSelect(coopWindowEl, rawList);
  const coopCohortVal = coopCohortEl?.value || 'ALL';
  const coopWindowVal = coopWindowEl?.value || 'ALL';

  let list = rawList;

  // กรองตามประเภท: ฝึกงาน / สหกิจศึกษา
  if (typeVal !== 'ALL') {
    list = list.filter(s => s.programType === typeVal);
  }

  // กรองตามสถานะส่งตัว
  if (statusVal === 'DISPATCHED') {
    list = list.filter(s => Boolean(s.dispatchLetterIssued));
  } else if (statusVal === 'ACCEPTED') {
    list = list.filter(s => s.companyResponseStatus === 'ACCEPTED' && !s.dispatchLetterIssued);
  } else if (statusVal === 'IN_PROGRESS') {
    list = list.filter(s => !s.dispatchLetterIssued && s.companyResponseStatus !== 'ACCEPTED');
  }

  // กรองตามสาขาวิชา
  list = list.filter(s => matchesCohortWindow(s, coopCohortVal, coopWindowVal));

  if (majorVal !== 'ALL') {
    list = list.filter(s => normalizeMajorName(s.major) === majorVal);
  }

  // กรองตามคำค้นหา (รหัสนิสิต / ชื่อ / บริษัท)
  if (searchVal) {
    list = list.filter(s =>
      `${s.studentCode} ${s.nameTh} ${s.companyName} ${s.position}`.toLowerCase().includes(searchVal)
    );
  }

  currentFilteredCoopList = list;

  const countBadge = document.getElementById('coop-filtered-count-badge');
  if (countBadge) {
    countBadge.textContent = `แสดง ${list.length} จากทั้งหมด ${rawList.length} รายการ`;
  }

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="text-center py-6 text-gray-400">ไม่พบนิสิตที่ตรงกับเงื่อนไขตัวกรอง</td></tr>';
    updateCoopSelectionUi();
    return;
  }

  tbody.innerHTML = list.map(s => {
    const isSelected = selectedCoopStudentIds.has(s.studentId);
    const isCoop = s.programType === 'COOP';
    const typeBadge = isCoop
      ? '<span style="display:inline-block; margin-left:6px; background:#EDE9FE; color:#5B21B6; padding:1px 7px; border-radius:999px; font-size:10.5px; font-weight:700;">สหกิจ</span>'
      : '';
    const statusBadge = isCoop
      ? (s.dispatchLetterIssued
        ? `<span style="background:#DCFCE7; color:#166534; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">✓ สหกิจ: ออกหนังสือส่งตัวแล้ว</span>`
        : `<span style="background:${s.coopStatus === 'ACCEPTED' ? '#DBEAFE' : '#F1F5F9'}; color:${s.coopStatus === 'ACCEPTED' ? '#1E40AF' : '#64748B'}; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">สหกิจ: ${escapeHtmlText(s.coopStatus === 'ACCEPTED' ? s.coopDocStepLabel : s.coopStatusLabel)}</span>`)
      : s.dispatchLetterIssued
      ? `<span style="background:#DCFCE7; color:#166534; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">✓ ออกหนังสือส่งตัวแล้ว (${s.dispatchLetterDocNo || '-'})</span>`
      : s.companyResponseStatus === 'ACCEPTED'
      ? `<span style="background:#DBEAFE; color:#1E40AF; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700;">✓ บริษัทตอบรับแล้ว</span>`
      : `<span style="background:#F1F5F9; color:#64748B; padding:2px 8px; border-radius:999px; font-size:11px;">อยู่ระหว่างดำเนินการ</span>`;

    return `
      <tr class="${isSelected ? 'bg-blue-50/50' : ''}">
        <td style="font-weight:800; color:#1E1B4B;">${s.studentCode}</td>
        <td>${escapeHtmlText(s.nameTh)}</td>
        <td>${escapeHtmlText(s.major)}</td>
        <td style="font-weight:700;">${s.gpa ?? '-'}</td>
        <td style="font-weight:700; color:#1E293B;">${escapeHtmlText(s.companyName)}${typeBadge}</td>
        <td>${escapeHtmlText(s.position)}</td>
        <td>
          <div style="font-size:12px;">ที่ปรึกษา: ${escapeHtmlText(s.advisorName)}</div>
          <div style="font-size:11.5px; color:#64748B;">นิเทศก์: ${escapeHtmlText(s.supervisorName)}</div>
        </td>
        <td>${statusBadge}</td>
        <td class="text-center">
          <input type="checkbox" class="coop-student-checkbox" data-student-id="${s.studentId}"
            aria-label="เลือกนิสิต ${escapeHtmlText(s.nameTh)}"
            ${isSelected ? 'checked' : ''}
            style="width:16px;height:16px;cursor:pointer;" />
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll<HTMLInputElement>('.coop-student-checkbox').forEach(cb => {
    cb.addEventListener('change', event => {
      const studentId = Number((event.currentTarget as HTMLInputElement).dataset.studentId);
      window.toggleCoopStudentSelection(event, studentId);
    });
  });

  updateCoopSelectionUi();
}

window.openCoopExportModal = function(preferredScope?: string) {
  const modal = document.getElementById('coop-export-modal');
  if (!modal) return;

  const countSelected = selectedCoopStudentIds.size;
  const countFiltered = currentFilteredCoopList.length;
  const countAllDispatched = coopExportSource().filter(s => s.dispatchLetterIssued).length;

  const countSelectedEl = document.getElementById('coop-export-count-selected');
  const countFilteredEl = document.getElementById('coop-export-count-filtered');
  const countAllEl = document.getElementById('coop-export-count-all');

  if (countSelectedEl) countSelectedEl.textContent = `${countSelected} รายการ`;
  if (countFilteredEl) countFilteredEl.textContent = `${countFiltered} รายการ`;
  if (countAllEl) countAllEl.textContent = `${countAllDispatched} รายการ`;

  const radioSelected = document.getElementById('coop-export-scope-selected') as HTMLInputElement | null;
  const radioFiltered = document.getElementById('coop-export-scope-filtered') as HTMLInputElement | null;

  if (preferredScope === 'selected' || countSelected > 0) {
    if (radioSelected) radioSelected.checked = true;
  } else {
    if (radioFiltered) radioFiltered.checked = true;
  }

  window.updateCoopExportSummary();
  modal.style.display = 'flex';
};

window.closeCoopExportModal = function() {
  const modal = document.getElementById('coop-export-modal');
  if (modal) modal.style.display = 'none';
};

window.updateCoopExportSummary = function() {
  const scopeRadio = document.querySelector('input[name="coop-export-scope"]:checked') as HTMLInputElement | null;
  const scope = scopeRadio ? scopeRadio.value : 'filtered';

  const labelSelected = document.getElementById('coop-export-opt-selected-label');
  const labelFiltered = document.getElementById('coop-export-opt-filtered-label');
  const labelAll = document.getElementById('coop-export-opt-all-label');
  const summaryEl = document.getElementById('coop-export-summary-text');

  [labelSelected, labelFiltered, labelAll].forEach(lbl => {
    if (lbl) {
      lbl.style.borderColor = '#E2E8F0';
      lbl.style.background = '#FFFFFF';
    }
  });

  let count = 0;
  if (scope === 'selected') {
    if (labelSelected) {
      labelSelected.style.borderColor = '#10B981';
      labelSelected.style.background = '#ECFDF5';
    }
    count = selectedCoopStudentIds.size;
  } else if (scope === 'all_dispatched') {
    if (labelAll) {
      labelAll.style.borderColor = '#10B981';
      labelAll.style.background = '#ECFDF5';
    }
    count = coopExportSource().filter(s => s.dispatchLetterIssued).length;
  } else {
    if (labelFiltered) {
      labelFiltered.style.borderColor = '#10B981';
      labelFiltered.style.background = '#ECFDF5';
    }
    count = currentFilteredCoopList.length;
  }

  if (summaryEl) {
    summaryEl.textContent = `เตรียมส่งออกข้อมูล Co-op 01 จำนวน ${count} รายการ`;
  }
};

window.confirmCoopExport = function() {
  const scopeRadio = document.querySelector('input[name="coop-export-scope"]:checked') as HTMLInputElement | null;
  const scope = scopeRadio ? scopeRadio.value : 'filtered';
  const allList = coopExportSource();

  let exportList: any[] = [];
  if (scope === 'selected') {
    exportList = allList.filter(s => selectedCoopStudentIds.has(s.studentId));
  } else if (scope === 'all_dispatched') {
    exportList = allList.filter(s => s.dispatchLetterIssued);
  } else {
    exportList = currentFilteredCoopList;
  }

  if (exportList.length === 0) {
    alert('ไม่พบรายการนิสิตสำหรับส่งออกตามเงื่อนไขที่เลือก');
    return;
  }

  executeCoopCsvDownload(exportList, scope);
  window.closeCoopExportModal();
};

function executeCoopCsvDownload(list: any[], scopeName: string) {
  const headers = [
    'รหัสนิสิต (Student_ID)',
    'ชื่อ-นามสกุล (Full_Name)',
    'สาขาวิชา (Major)',
    'ชั้นปี (Year)',
    'เกรดเฉลี่ยสะสม (GPAX)',
    'เบอร์โทรศัพท์นิสิต (Phone)',
    'อีเมลมหาวิทยาลัย (Email)',
    'ชื่อสถานประกอบการ (Company_Name_TH)',
    'ตำแหน่งงานสหกิจ/ฝึกงาน (Position)',
    'ที่อยู่สถานประกอบการ (Company_Address)',
    'จังหวัด (Province)',
    'ชื่อผู้ประสานงาน/HR (HR_Contact)',
    'เบอร์โทรศัพท์บริษัท (Company_Phone)',
    'อาจารย์ที่ปรึกษา (Advisor)',
    'อาจารย์นิเทศก์ (Supervisor)',
    'เลขที่หนังสือขอความอนุเคราะห์ (Request_Doc_No)',
    'เลขที่หนังสือส่งตัว (Dispatch_Doc_No)',
    'สถานะส่งต่อ Co-op 01',
    'ประเภท (Program_Type)',
  ];

  const rows = list.map(s => [
    s.studentCode,
    s.nameTh,
    s.major,
    s.year,
    s.gpa ?? '',
    s.phone,
    s.email,
    s.companyName,
    s.position,
    s.companyAddress,
    s.companyProvince,
    s.contactPersonName,
    s.contactPersonPhone,
    s.advisorName,
    s.supervisorName,
    s.requestLetterDocNo || '-',
    s.dispatchLetterDocNo || '-',
    s.dispatchLetterIssued ? 'พร้อมส่งต่อ Co-op 01' : 'รอดำเนินการ',
    s.programType === 'COOP' ? 'สหกิจศึกษา' : 'ฝึกงาน',
  ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));

  const csvContent = '\uFEFF' + [headers.map(h => `"${h}"`).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Coop01_ICT_UP_${scopeName}_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

window.downloadCoop01Csv = function(mode) {
  let list = coopExportSource();
  if (mode === 'APPROVED_ONLY') {
    const approved = list.filter(s => s.companyResponseStatus === 'ACCEPTED' || s.dispatchLetterIssued);
    if (approved.length > 0) list = approved;
  }
  executeCoopCsvDownload(list, mode || 'direct');
};

// เรียกโหลดข้อมูล Super Admin ทันทีเมื่อเปิดหน้า
window.loadSuperAdminOverview();
window.addEventListener('app:data-updated', () => {
  window.loadSuperAdminOverview();
});


// =====================================================================
// 10. แบบฟอร์มการเลือกสถานประกอบการแยกตามสาขา (เดิม "ตั้งค่า Checklist บริษัท") — แก้ได้เฉพาะ Staff
// แบบฟอร์ม = ChecklistVersion · majorCodes ว่าง = แบบฟอร์มกลาง (กติกา: src/utils/checklistForms.ts)
// =====================================================================

let allChecklistVersions: any[] = [];
let checklistCoverageRows: any[] = [];
let checklistCanEdit = true;

/** ป้ายสาขาของแบบฟอร์ม */
function checklistFormMajorsText(v: any): string {
  return !v?.majorCodes?.length ? 'แบบฟอร์มกลาง' : v.majorCodes.join(', ');
}

// สาขาที่กดเลือกในการ์ดด้านบน (SCRUM-163) — ส่วนล่างแสดงแบบฟอร์มที่สาขานี้ใช้อยู่
// ถ้าเปลี่ยนแบบฟอร์มจาก dropdown เป็นชุดที่สาขานี้ไม่ได้ใช้ = เลิกเน้นสาขา (คำนวณตอนวาด ไม่ต้องล้างค่า)
let selectedChecklistMajor: string | null = null;

function selectedChecklistMajorRow(): any | null {
  if (!selectedChecklistMajor || !currentChecklistVersion) return null;
  const row = checklistCoverageRows.find((r: any) => r.code === selectedChecklistMajor);
  return row && row.formId === currentChecklistVersion.id ? row : null;
}

function renderChecklistCoverage() {
  const el = document.getElementById('checklist-coverage');
  if (!el) return;
  if (!checklistCoverageRows.length) {
    el.innerHTML = '<div style="color:#94A3B8; font-size:12.5px;">ยังไม่มีข้อมูลสาขา</div>';
    return;
  }
  const currentId = currentChecklistVersion ? currentChecklistVersion.id : null;
  const selectedRow = selectedChecklistMajorRow();
  el.innerHTML = checklistCoverageRows.map((r: any) => {
    const missing = !r.formId;
    const isSelected = Boolean(selectedRow && selectedRow.code === r.code);
    const usesCurrent = !missing && r.formId === currentId;
    const border = isSelected ? '#1541D2' : missing ? '#FCA5A5' : usesCurrent ? '#93C5FD' : r.isDefault ? '#E2E8F0' : '#BFDBFE';
    const bg = isSelected ? '#DBEAFE' : missing ? '#FEF2F2' : r.isDefault ? '#F8FAFC' : '#EFF6FF';
    const form = missing
      ? '<span style="color:#B91C1C; font-weight:700;">ไม่มีแบบฟอร์มที่เปิดใช้</span>'
      : `<span style="color:#1D4ED8; font-weight:700;">${escapeHtmlText(r.formName)}</span>
         <span style="font-size:11px; color:${r.isDefault ? '#64748B' : '#1E40AF'};">${r.isDefault ? '(แบบฟอร์มกลาง)' : '(เฉพาะสาขา)'}</span>`;
    const tag = isSelected
      ? '<span style="float:right; font-size:10.5px; font-weight:700; color:#fff; background:#1541D2; border-radius:999px; padding:1px 8px;">กำลังดู</span>'
      : usesCurrent
        ? '<span style="float:right; font-size:10.5px; font-weight:700; color:#1E40AF; background:#DBEAFE; border-radius:999px; padding:1px 8px;">ใช้ชุดที่เปิดอยู่</span>'
        : '';
    const code = escapeHtmlText(r.code);
    return `<div role="button" tabindex="0" data-major="${code}" onclick="window.selectChecklistMajor('${code}')"
        onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();window.selectChecklistMajor('${code}');}"
        title="คลิกเพื่อดูแบบฟอร์มที่สาขา ${code} ใช้อยู่"
        style="border:${isSelected ? '2px' : '1px'} solid ${border}; background:${bg}; border-radius:10px; padding:${isSelected ? '7px 9px' : '8px 10px'}; font-size:12.5px; line-height:1.5; cursor:pointer; transition:box-shadow 0.15s;${isSelected ? ' box-shadow:0 4px 14px rgba(21,65,210,0.18);' : ''}">
      <div style="font-weight:800; color:#1E293B;">${tag}${code} <span style="font-weight:500; color:#64748B;">${escapeHtmlText(r.name)}</span></div>
      <div>${form}</div>
    </div>`;
  }).join('') + '<div id="checklist-coverage-note" style="grid-column:1 / -1; display:none;"></div>';
}

/** กดการ์ดสาขา → ส่วนล่างเปลี่ยนเป็นแบบฟอร์มที่สาขานั้นใช้ (ยังไม่บันทึกงานแก้ = ถามก่อน ตาม switchChecklistVersion) */
(window as any).selectChecklistMajor = function(code: string) {
  const row = checklistCoverageRows.find((r: any) => r.code === code);
  if (!row) return;
  if (!row.formId) {
    renderChecklistCoverage();
    const note = document.getElementById('checklist-coverage-note');
    if (note) {
      note.style.display = 'block';
      note.innerHTML = `<div style="padding:8px 12px; background:#FEF2F2; border:1px solid #FECACA; border-radius:10px; font-size:12.5px; color:#991B1B;">สาขา <b>${escapeHtmlText(row.code)}</b> ยังไม่มีแบบฟอร์มที่เปิดใช้งาน — เปิดใช้แบบฟอร์มกลาง หรือเลือกแบบฟอร์มด้านล่างแล้วเพิ่มสาขานี้ในแบบฟอร์มนั้น</div>`;
    }
    return;
  }
  const prev = selectedChecklistMajor;
  selectedChecklistMajor = code;
  if (!currentChecklistVersion || currentChecklistVersion.id !== row.formId) {
    (window as any).switchChecklistVersion(String(row.formId));
    // ยกเลิกเพราะมีงานแก้ที่ยังไม่บันทึก → คงสาขาเดิม
    if (!currentChecklistVersion || currentChecklistVersion.id !== row.formId) selectedChecklistMajor = prev;
  }
  renderChecklistCoverage();
  renderChecklistVersionHeader();
  const select = document.getElementById('checklist-version-select') as HTMLSelectElement | null;
  if (select && currentChecklistVersion) select.value = String(currentChecklistVersion.id);
  document.getElementById('checklist-version-majors')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};
let currentChecklistVersion: any = null;
let originalChecklistSectionsSnapshot: any[] = [];
let isChecklistDirty = false;
let checklistDraftChangesCount = 0;
let tempChecklistDraftIdCounter = -1;
const collapsedChecklistSections = new Set<number>();

(window as any).hasUnsavedChecklistChanges = function() {
  return isChecklistDirty;
};

function resetChecklistDraftBaseline() {
  originalChecklistSectionsSnapshot = JSON.parse(
    JSON.stringify(currentChecklistVersion?.sections || [])
  );
  isChecklistDirty = false;
  checklistDraftChangesCount = 0;
  updateChecklistFloatingBar();
}

function markChecklistDraftDirty() {
  isChecklistDirty = true;
  checklistDraftChangesCount += 1;
  updateChecklistFloatingBar();
}

function renumberChecklistDraftInMemory() {
  if (!currentChecklistVersion || !Array.isArray(currentChecklistVersion.sections)) return;
  currentChecklistVersion.sections.forEach((sec: any, secIdx: number) => {
    const newSecOrder = secIdx + 1;
    sec.order = newSecOrder;
    let curTitle = String(sec.title || '').trim();
    if (/^ส่วนที่\s*\d+/.test(curTitle)) {
      sec.title = curTitle.replace(/^ส่วนที่\s*\d+/, `ส่วนที่ ${newSecOrder}`);
    }
    if (Array.isArray(sec.items)) {
      sec.items.forEach((it: any, itIdx: number) => {
        const newItemOrder = itIdx + 1;
        it.order = newItemOrder;
        const cleanDesc = String(it.description || '').replace(/^(?:\d+[\.\)]\s*)+/, '').trim();
        it.description = `${newItemOrder}. ${cleanDesc}`;
      });
    }
  });
}

function updateChecklistFloatingBar() {
  let bar = document.getElementById('checklist-unsaved-floating-bar');
  const secContainer = document.getElementById('checklist-sections-container');
  if (secContainer) {
    secContainer.style.paddingBottom = isChecklistDirty && currentWorkspace === 'checklist' ? '96px' : '0px';
  }
  if (!isChecklistDirty || currentWorkspace !== 'checklist') {
    if (bar) {
      bar.style.display = 'none';
    }
    return;
  }

  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'checklist-unsaved-floating-bar';
    document.body.appendChild(bar);
  }

  bar.style.cssText = `
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 990;
    background: rgba(255, 255, 255, 0.98);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    padding: 8px 10px;
    border-radius: 14px;
    border: 1.5px solid #BFDBFE;
    box-shadow: 0 12px 28px -6px rgba(30, 64, 175, 0.22), 0 4px 10px -2px rgba(15, 23, 42, 0.08);
    display: inline-flex;
    align-items: center;
    gap: 10px;
    transition: all 0.2s ease;
  `;

  bar.innerHTML = `
    <button
      type="button"
      id="btn-checklist-discard-draft"
      onclick="window.discardChecklistDraftChanges(true)"
      style="background:#FFFFFF; color:#475569; border:1px solid #CBD5E1; padding:8px 16px; border-radius:10px; font-size:13px; font-weight:600; cursor:pointer; display:inline-flex; align-items:center; gap:6px; transition:all 0.15s ease; white-space:nowrap;"
      onmouseover="this.style.background='#FEF2F2'; this.style.color='#DC2626'; this.style.borderColor='#FCA5A5';"
      onmouseout="this.style.background='#FFFFFF'; this.style.color='#475569'; this.style.borderColor='#CBD5E1';"
    >
      <span class="material-icons" style="font-size:17px;">restart_alt</span>
      <span>ยกเลิก / คืนค่าเดิม</span>
    </button>
    <button
      type="button"
      id="btn-checklist-commit-draft"
      onclick="window.commitChecklistDraftChanges()"
      style="background:linear-gradient(135deg, #1E40AF, #2563EB); color:#FFFFFF; border:none; padding:8px 18px; border-radius:10px; font-size:13px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:6px; box-shadow:0 4px 12px rgba(37, 99, 235, 0.32); transition:all 0.15s ease; white-space:nowrap;"
      onmouseover="this.style.filter='brightness(1.08)'"
      onmouseout="this.style.filter='none'"
    >
      <span class="material-icons" style="font-size:17px;">save</span>
      <span>บันทึกการเปลี่ยนแปลง</span>
    </button>
  `;
}

(window as any).discardChecklistDraftChanges = function(skipConfirm?: boolean) {
  if (!isChecklistDirty) return;
  if (!skipConfirm && !window.confirm('ยืนยันยกเลิกการแก้ไขและคืนค่าเดิมทั้งหมดหรือไม่?')) {
    return;
  }
  if (currentChecklistVersion) {
    currentChecklistVersion.sections = JSON.parse(
      JSON.stringify(originalChecklistSectionsSnapshot)
    );
  }
  isChecklistDirty = false;
  checklistDraftChangesCount = 0;
  updateChecklistFloatingBar();
  renderChecklistSections();
};

(window as any).commitChecklistDraftChanges = async function() {
  if (!currentChecklistVersion || !isChecklistDirty) return;

  const commitBtn = document.getElementById('btn-checklist-commit-draft') as HTMLButtonElement | null;
  const discardBtn = document.getElementById('btn-checklist-discard-draft') as HTMLButtonElement | null;
  if (commitBtn) {
    commitBtn.disabled = true;
    commitBtn.innerHTML = '<span class="material-icons" style="font-size:16px; animation:spin 1s linear infinite;">sync</span><span>กำลังบันทึก...</span>';
  }
  if (discardBtn) discardBtn.disabled = true;

  try {
    const res = await fetch(`/api/admin/checklist-versions/${currentChecklistVersion.id}/sync-structure`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sections: currentChecklistVersion.sections || [],
      }),
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || 'บันทึกการเปลี่ยนแปลงไม่สำเร็จ');
      if (commitBtn) {
        commitBtn.disabled = false;
        commitBtn.innerHTML = '<span class="material-icons" style="font-size:16px;">save</span><span>บันทึกการเปลี่ยนแปลง</span>';
      }
      if (discardBtn) discardBtn.disabled = false;
      return;
    }

    isChecklistDirty = false;
    checklistDraftChangesCount = 0;
    updateChecklistFloatingBar();
    await window.loadChecklistSettings(currentChecklistVersion.id);
  } catch (err) {
    console.error('commitChecklistDraftChanges error:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
    if (commitBtn) {
      commitBtn.disabled = false;
      commitBtn.innerHTML = '<span class="material-icons" style="font-size:16px;">save</span><span>บันทึกการเปลี่ยนแปลง</span>';
    }
    if (discardBtn) discardBtn.disabled = false;
  }
};

// โหลดรายการเวอร์ชันและเนื้อหา Checklist
window.loadChecklistSettings = async function(targetVersionId?: number) {
  const container = document.getElementById('checklist-sections-container');
  if (container) {
    container.innerHTML = '<div style="text-align:center; padding:30px; color:#94A3B8;"><span class="material-icons" style="font-size:32px; animation:spin 1s linear infinite;">sync</span><div style="margin-top:8px;">กำลังโหลดเกณฑ์ Checklist...</div></div>';
  }

  try {
    const res = await fetch('/api/admin/checklist-versions');
    const data = await res.json();
    if (!data.success) {
      if (container) container.innerHTML = `<div style="color:#DC2626; padding:20px; text-align:center;">${data.message || 'โหลดข้อมูลไม่สำเร็จ'}</div>`;
      return;
    }

    allChecklistVersions = data.versions || [];
    checklistCoverageRows = data.coverage || [];
    checklistCanEdit = data.canEdit !== false;
    const createActions = document.getElementById('checklist-create-actions');
    if (createActions) createActions.style.display = checklistCanEdit ? 'flex' : 'none';

    // หาเวอร์ชันเป้าหมายที่จะแสดง
    const targetId = targetVersionId || currentChecklistVersion?.id;
    currentChecklistVersion = null;
    if (targetId) {
      currentChecklistVersion = allChecklistVersions.find(v => v.id === targetId);
    }
    if (!currentChecklistVersion) {
      currentChecklistVersion = allChecklistVersions.find(v => v.status === 'ACTIVE') || allChecklistVersions[0];
    }

    // อัปเดต badge บนเมนูข้างซ้าย: จำนวนแบบฟอร์มที่เปิดใช้
    const activeCount = allChecklistVersions.filter(v => v.status === 'ACTIVE').length;
    const badgeSidebar = document.getElementById('badge-checklist-version');
    if (badgeSidebar) badgeSidebar.textContent = `${activeCount} แบบฟอร์ม`;

    resetChecklistDraftBaseline();
    renderChecklistCoverage();
    renderChecklistVersionHeader();
    renderChecklistSections();
  } catch (err) {
    console.error('loadChecklistSettings error:', err);
    if (container) container.innerHTML = '<div style="color:#DC2626; padding:20px; text-align:center;">เกิดข้อผิดพลาดในการโหลดข้อมูล</div>';
  }
};

// เรนเดอร์ Dropdown เวอร์ชัน และปุ่มควบคุม
function renderChecklistVersionHeader() {
  const selectEl = document.getElementById('checklist-version-select') as HTMLSelectElement | null;
  const badgeWrap = document.getElementById('checklist-version-badge-wrap');
  const actionsWrap = document.getElementById('checklist-version-actions');
  const descBox = document.getElementById('checklist-version-desc-box');

  if (selectEl) {
    selectEl.innerHTML = allChecklistVersions.map(v => {
      const isAct = v.status === 'ACTIVE' ? ' — ใช้งานอยู่' : v.status === 'DRAFT' ? ' — ฉบับร่าง' : ' — เลิกใช้';
      return `<option value="${v.id}" ${currentChecklistVersion && currentChecklistVersion.id === v.id ? 'selected' : ''}>${escapeHtmlText(v.versionName)} [${escapeHtmlText(checklistFormMajorsText(v))}]${isAct}</option>`;
    }).join('');
  }

  if (currentChecklistVersion) {
    if (badgeWrap) {
      if (currentChecklistVersion.status === 'ACTIVE') {
        badgeWrap.innerHTML = '<span style="background:#DCFCE7; color:#166534; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px; display:inline-flex; align-items:center; gap:4px;"><span class="material-icons" style="font-size:14px;">check_circle</span> กำลังเปิดใช้งาน (Active)</span>';
      } else if (currentChecklistVersion.status === 'DRAFT') {
        badgeWrap.innerHTML = '<span style="background:#FEF3C7; color:#92400E; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px; display:inline-flex; align-items:center; gap:4px;"><span class="material-icons" style="font-size:14px;">edit_note</span> ฉบับร่าง (Draft)</span>';
      } else {
        badgeWrap.innerHTML = '<span style="background:#F1F5F9; color:#475569; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px; display:inline-flex; align-items:center; gap:4px;"><span class="material-icons" style="font-size:14px;">archive</span> เลิกใช้ (Archived)</span>';
      }
    }

    const majorsBox = document.getElementById('checklist-version-majors');
    if (majorsBox) {
      const v = currentChecklistVersion;
      const chips = v.majorCodes?.length
        ? v.majorCodes.map((c: string) => `<span style="display:inline-block; background:#DBEAFE; color:#1E40AF; border-radius:999px; padding:2px 9px; font-size:11.5px; font-weight:700; margin:0 4px 4px 0;">${escapeHtmlText(c)}</span>`).join('')
        : '<span style="display:inline-block; background:#F1F5F9; color:#334155; border:1px solid #CBD5E1; border-radius:999px; padding:2px 9px; font-size:11.5px; font-weight:700;">แบบฟอร์มกลาง — ใช้กับสาขาที่ยังไม่มีแบบฟอร์มเฉพาะ</span>';
      const note = v.status === 'ACTIVE' ? '' : ' <span style="color:#64748B;">(มีผลเมื่อกด "เปิดใช้งาน")</span>';
      // สาขาที่ใช้แบบฟอร์มนี้อยู่จริงตอนนี้ (แบบฟอร์มกลาง = สาขาที่ไม่มีแบบฟอร์มเฉพาะ)
      const using = checklistCoverageRows.filter((r: any) => r.formId === v.id).map((r: any) => r.code);
      const sel = selectedChecklistMajorRow();
      const viewing = sel
        ? `<div style="margin-bottom:6px; padding:6px 10px; background:#EFF6FF; border:1px solid #BFDBFE; border-radius:8px; color:#1E3A8A;">
            <span class="material-icons" style="font-size:15px; vertical-align:-3px;">visibility</span>
            กำลังดูแบบฟอร์มที่สาขา <b>${escapeHtmlText(sel.code)}</b> ใช้อยู่${sel.isDefault ? ' (แบบฟอร์มกลาง)' : ''}
            ${using.length > 1 ? ` · ใช้ร่วมกับ ${escapeHtmlText(using.filter((c: string) => c !== sel.code).join(', '))} — แก้ข้อแล้วมีผลกับทุกสาขาที่ใช้ชุดนี้` : ''}
          </div>`
        : '';
      const usingLine = !v.majorCodes?.length && v.status === 'ACTIVE'
        ? ` <span style="color:#64748B;">· สาขาที่ใช้อยู่ตอนนี้: ${using.length ? escapeHtmlText(using.join(', ')) : 'ไม่มี (ทุกสาขามีแบบฟอร์มเฉพาะ)'}</span>`
        : '';
      majorsBox.innerHTML = `${viewing}<strong>ใช้กับสาขา:</strong> ${chips}${note}${usingLine}`;
    }

    if (descBox) {
      if (currentChecklistVersion.description) {
        descBox.textContent = `คำอธิบาย: ${currentChecklistVersion.description}`;
        descBox.style.display = 'block';
      } else {
        descBox.style.display = 'none';
      }
    }

    if (actionsWrap) {
      let btnsHtml = '';
      if (currentChecklistVersion.status !== 'ACTIVE') {
        btnsHtml += `<button type="button" onclick="window.activateChecklistVersion(${currentChecklistVersion.id})" style="background:#16A34A; color:white; border:none; padding:6px 14px; border-radius:8px; font-size:12.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
          <span class="material-icons" style="font-size:16px;">verified</span> เปิดใช้งานแบบฟอร์มนี้
        </button>`;
      }
      btnsHtml += `<button type="button" onclick="window.openEditVersionModal()" style="background:#FFFFFF; color:#334155; border:1px solid #CBD5E1; padding:6px 12px; border-radius:8px; font-size:12.5px; font-weight:600; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
        <span class="material-icons" style="font-size:16px;">edit</span> แก้ไขข้อมูล
      </button>`;

      const usageCount = currentChecklistVersion._count?.companies || 0;
      if (currentChecklistVersion.status !== 'ACTIVE' && usageCount === 0) {
        btnsHtml += `<button type="button" onclick="window.deleteChecklistVersion(${currentChecklistVersion.id})" style="background:#FFFFFF; color:#DC2626; border:1px solid #FCA5A5; padding:6px 12px; border-radius:8px; font-size:12.5px; font-weight:600; cursor:pointer; display:inline-flex; align-items:center; gap:4px; transition:background-color 0.15s ease;" onmouseover="this.style.background='#FEE2E2'" onmouseout="this.style.background='#FFFFFF'">
          <span class="material-icons" style="font-size:18px; color:#DC2626;">delete_outline</span> ลบแบบฟอร์ม
        </button>`;
      } else if (usageCount > 0) {
        btnsHtml += `<span style="font-size:11.5px; color:#64748B;">(มีนิสิตใช้ ${usageCount} บริษัท)</span>`;
      }

      actionsWrap.innerHTML = checklistCanEdit ? btnsHtml : '<span style="font-size:12px; color:#64748B;">ดูได้อย่างเดียว (แก้ได้เฉพาะเจ้าหน้าที่ฝ่ายฝึกงาน)</span>';
    }
  }
}

// สลับดูเวอร์ชันอื่น
window.switchChecklistVersion = function(versionIdStr: string) {
  const vId = parseInt(versionIdStr, 10);
  if (currentChecklistVersion && currentChecklistVersion.id === vId) return;

  if (isChecklistDirty) {
    if (!window.confirm('คุณมีการแก้ไขแบบฟอร์มที่ยังไม่ได้กดบันทึก\nหากเปลี่ยนไปดูแบบฟอร์มอื่น การแก้ไขที่ทำค้างไว้จะถูกยกเลิก ต้องการเปลี่ยนหรือไม่?')) {
      const selectEl = document.getElementById('checklist-version-select') as HTMLSelectElement | null;
      if (selectEl && currentChecklistVersion) {
        selectEl.value = String(currentChecklistVersion.id);
      }
      return;
    }
    if (currentChecklistVersion) {
      currentChecklistVersion.sections = JSON.parse(
        JSON.stringify(originalChecklistSectionsSnapshot)
      );
    }
  }

  currentChecklistVersion = allChecklistVersions.find(v => v.id === vId) || currentChecklistVersion;
  collapsedChecklistSections.clear();
  resetChecklistDraftBaseline();
  renderChecklistVersionHeader();
  renderChecklistSections();
  renderChecklistCoverage(); // การ์ดสาขาด้านบน: เน้นสาขาที่ใช้แบบฟอร์มที่เปิดอยู่
};

// สร้างเส้นขีดสีน้ำเงินบอกตำแหน่งวาง (Blue Drop Indicator Line)
function getOrCreateChecklistDropIndicator(): HTMLElement {
  let el = document.getElementById('checklist-drop-indicator');
  if (!el) {
    el = document.createElement('div');
    el.id = 'checklist-drop-indicator';
    el.style.cssText = `
      height: 4px;
      background: linear-gradient(90deg, #1D4ED8, #3B82F6, #1D4ED8);
      border-radius: 999px;
      position: relative;
      margin: 6px 0;
      pointer-events: none;
      box-shadow: 0 0 10px rgba(37, 99, 235, 0.55);
      z-index: 50;
    `;
    el.innerHTML = `
      <div style="
        width: 11px;
        height: 11px;
        background: #2563EB;
        border: 2px solid #FFFFFF;
        border-radius: 50%;
        position: absolute;
        left: -4px;
        top: -3.5px;
        box-shadow: 0 1px 4px rgba(37, 99, 235, 0.6);
      "></div>
      <div style="
        width: 11px;
        height: 11px;
        background: #2563EB;
        border: 2px solid #FFFFFF;
        border-radius: 50%;
        position: absolute;
        right: -4px;
        top: -3.5px;
        box-shadow: 0 1px 4px rgba(37, 99, 235, 0.6);
      "></div>
    `;
  }
  return el;
}

// คำนวณหา Element ถัดไปที่จะแทรกเส้นสีน้ำเงินด้านหน้า
function getChecklistDragAfterElement(container: HTMLElement, y: number, selector: string): HTMLElement | null {
  const draggableElements = [...container.querySelectorAll<HTMLElement>(selector)].filter(
    (el) => !el.classList.contains('is-dragging')
  );

  return draggableElements.reduce<{ offset: number; element: HTMLElement | null }>(
    (closest, child) => {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) {
        return { offset, element: child };
      } else {
        return closest;
      }
    },
    { offset: Number.NEGATIVE_INFINITY, element: null }
  ).element;
}

// เรนเดอร์หมวดหมู่และเกณฑ์คำถาม (พร้อมระบบคลิกค้างลากวาง Drag & Drop + เส้นสีน้ำเงินบอกตำแหน่ง)
function renderChecklistSections() {
  const container = document.getElementById('checklist-sections-container');
  const summaryEl = document.getElementById('checklist-sections-summary');
  if (!container || !currentChecklistVersion) return;

  const sections = currentChecklistVersion.sections || [];
  let totalItems = 0;
  sections.forEach((s: any) => { totalItems += (s.items || []).length; });

  if (summaryEl) {
    summaryEl.textContent = `(${sections.length} หมวดหลัก / ${totalItems} ข้อย่อย)`;
  }

  if (sections.length === 0) {
    container.innerHTML = '<div style="text-align:center; padding:40px; background:#F8FAFC; border:2px dashed #CBD5E1; border-radius:12px; color:#64748B;">ยังไม่มีหมวดหลักในเวอร์ชันนี้ คลิกปุ่ม <strong>"+ เพิ่มหมวดหลักใหม่"</strong> ด้านบนเพื่อเริ่มสร้างเกณฑ์</div>';
    return;
  }

  let html = '';
  sections.forEach((sec: any, secIdx: number) => {
    const items = sec.items || [];
    let displaySecTitle = String(sec.title || '').trim();
    if (/^ส่วนที่\s*\d+/.test(displaySecTitle)) {
      displaySecTitle = displaySecTitle.replace(/^ส่วนที่\s*\d+/, `ส่วนที่ ${secIdx + 1}`);
    }

    let itemsHtml = '';
    if (items.length === 0) {
      itemsHtml = '<div class="checklist-empty-items" style="padding:16px; text-align:center; color:#94A3B8; font-size:13px; background:#F8FAFC; border-radius:8px; margin-top:8px;">ยังไม่มีข้อย่อยในหมวดนี้ คลิก "+ เพิ่มข้อย่อยในหมวดนี้" ด้านล่าง</div>';
    } else {
      itemsHtml = items.map((item: any, itIdx: number) => {
        const cleanDesc = String(item.description || '').replace(/^(?:\d+[\.\)]\s*)+/, '').trim();

        return `
          <div
            class="checklist-item-row"
            data-item-id="${item.id}"
            data-section-id="${sec.id}"
            title="คลิกค้างแล้วลากเพื่อเปลี่ยนลำดับข้อนี้"
            style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:10px 14px; background:${item.isActive ? '#FFFFFF' : '#F8FAFC'}; border:1px solid #E2E8F0; border-radius:8px; margin-bottom:8px; cursor:grab; user-select:none; transition:transform 0.15s ease, box-shadow 0.15s ease, background-color 0.25s ease, opacity 0.15s ease; ${!item.isActive ? 'opacity:0.65;' : ''}"
          >
            <div style="flex:1;">
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span class="checklist-item-num" style="font-weight:700; color:#2563EB; font-size:13px; min-width:18px;">${itIdx + 1}.</span>
                <span class="checklist-item-desc" style="font-size:13px; color:#1E293B; font-weight:500;">${cleanDesc}</span>
                ${item.isRequired ? '<span style="background:#FEE2E2; color:#DC2626; font-size:11px; font-weight:700; padding:1px 6px; border-radius:4px;">*จำเป็น</span>' : ''}
                ${!item.isActive ? '<span style="background:#F1F5F9; color:#64748B; font-size:11px; font-weight:700; padding:1px 6px; border-radius:4px;">(ปิดใช้งาน)</span>' : ''}
              </div>
              ${item.placeholder ? `<div style="font-size:11.5px; color:#64748B; margin-top:3px; margin-left:26px;">💡 คำใบ้/ตัวอย่าง: ${item.placeholder}</div>` : ''}
            </div>

            <div class="checklist-no-drag" style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
              <!-- สลับ เปิด/ปิดใช้งาน -->
              <button type="button" onclick="event.stopPropagation(); window.toggleChecklistItemActive(${item.id}, ${item.isActive})" title="${item.isActive ? 'คลิกเพื่อปิดใช้งาน (ซ่อนไม่ให้นิสิตเห็น)' : 'คลิกเพื่อเปิดใช้งาน'}" style="background:${item.isActive ? '#EFF6FF' : '#F1F5F9'}; color:${item.isActive ? '#2563EB' : '#64748B'}; border:none; padding:4px 8px; border-radius:6px; font-size:11.5px; font-weight:600; cursor:pointer;">
                ${item.isActive ? '👁️ เปิดอยู่' : '🙈 ปิดอยู่'}
              </button>

              <!-- แก้ไขข้อความ ✏️ -->
              <button type="button" onclick="event.stopPropagation(); window.openEditItemModal(${item.id})" title="แก้ไข" style="background:#F8FAFC; border:1px solid #CBD5E1; border-radius:6px; padding:3px 6px; color:#2563EB; cursor:pointer;">
                <span class="material-icons" style="font-size:15px; display:block;">edit</span>
              </button>

              <!-- ลบข้อความ 🗑️ -->
              <button type="button" onclick="event.stopPropagation(); window.deleteChecklistItem(${item.id})" title="ลบข้อนี้" style="background:#FFFFFF; border:1px solid #FCA5A5; border-radius:6px; padding:3px 6px; color:#DC2626; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; transition:background-color 0.15s ease;" onmouseover="this.style.background='#FEE2E2'" onmouseout="this.style.background='#FFFFFF'">
                <span class="material-icons" style="font-size:18px; display:block; color:#DC2626;">delete_outline</span>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

    html += `
      <div
        class="checklist-section-card"
        data-section-id="${sec.id}"
        style="background:#FFFFFF; border:1px solid #CBD5E1; border-radius:12px; margin-bottom:16px; overflow:hidden; box-shadow:0 1px 3px rgba(0,0,0,0.05); transition:transform 0.15s ease, box-shadow 0.2s ease, opacity 0.15s ease;"
      >
        <!-- Section Header (คลิกค้างที่แถบนี้เพื่อลากสลับหมวดหลัก) -->
        <div
          class="checklist-section-header"
          data-section-id="${sec.id}"
          title="คลิกค้างที่แถบหัวข้อนี้เพื่อลากสลับหมวดหลัก (หรือคลิก 1 ครั้งเพื่อย่อ/ขยาย)"
          onclick="window.toggleSectionCollapse(${sec.id})"
          style="background:#F8FAFC; padding:12px 18px; border-bottom:1px solid #E2E8F0; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; cursor:grab; user-select:none; transition:background-color 0.15s ease;"
        >
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="material-icons" style="color:#2563EB; font-size:20px;">bookmark</span>
            <span class="checklist-section-title" style="font-size:14.5px; font-weight:700; color:#1E293B;">${displaySecTitle}</span>
            <span class="checklist-section-count" style="font-size:12px; font-weight:600; color:#64748B; background:#E2E8F0; padding:2px 8px; border-radius:999px;">${items.length} ข้อ</span>
          </div>

          <div class="checklist-no-drag" style="display:flex; align-items:center; gap:6px;">
            <!-- แก้ไขชื่อหมวด ✏️ -->
            <button type="button" onclick="event.stopPropagation(); window.openEditSectionModal(${sec.id}, '${displaySecTitle.replace(/'/g, "\\'")}' )" title="แก้ไขชื่อหมวด" style="background:#FFFFFF; border:1px solid #CBD5E1; border-radius:6px; padding:4px 8px; color:#2563EB; cursor:pointer;">
              <span class="material-icons" style="font-size:16px; display:block;">edit</span>
            </button>

            <!-- ลบหมวด 🗑️ -->
            <button type="button" onclick="event.stopPropagation(); window.deleteChecklistSection(${sec.id})" title="ลบหมวดนี้" style="background:#FFFFFF; border:1px solid #FCA5A5; border-radius:6px; padding:4px 8px; color:#DC2626; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; transition:background-color 0.15s ease;" onmouseover="this.style.background='#FEE2E2'" onmouseout="this.style.background='#FFFFFF'">
              <span class="material-icons" style="font-size:18px; display:block; color:#DC2626;">delete_outline</span>
            </button>

            <!-- ปุ่มเปิด/ปิด (ย่อ/ขยาย) หัวข้อย่อย ไว้ขวาสุด -->
            <button type="button" onclick="event.stopPropagation(); window.toggleSectionCollapse(${sec.id})" id="btn-collapse-${sec.id}" title="เปิด/ปิดแสดงข้อย่อย" style="background:#FFFFFF; border:1px solid #CBD5E1; border-radius:6px; padding:4px 8px; color:#475569; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; margin-left:4px;">
              <span id="icon-collapse-${sec.id}" class="material-icons" style="font-size:20px; transition:transform 0.2s ease;">${collapsedChecklistSections.has(sec.id) ? 'expand_more' : 'expand_less'}</span>
            </button>
          </div>
        </div>

        <!-- Section Body (Items List) -->
        <div id="section-body-${sec.id}" class="checklist-section-body" data-section-id="${sec.id}" style="padding:14px 18px; display:${collapsedChecklistSections.has(sec.id) ? 'none' : 'block'};">
          <div id="section-items-list-${sec.id}" class="checklist-items-list" data-section-id="${sec.id}">
            ${itemsHtml}
          </div>
          <div style="margin-top:10px;">
            <button type="button" onclick="window.openAddItemModal(${sec.id})" style="background:#F1F5F9; color:#2563EB; border:1px dashed #93C5FD; padding:6px 14px; border-radius:8px; font-size:12.5px; font-weight:600; cursor:pointer; display:inline-flex; align-items:center; gap:6px; width:100%; justify-content:center;">
              <span class="material-icons" style="font-size:17px;">add</span> เพิ่มข้อย่อยในหมวดนี้
            </button>
          </div>
        </div>
      </div>
    `;
  });

  container.style.paddingBottom = isChecklistDirty ? '96px' : '0px';
  container.innerHTML = html;
  initChecklistDragAndDrop(container);
}

// ระบบ Drag & Drop สำหรับทั้ง หมวดหลัก (Sections) และ ข้อย่อย (Items)
function initChecklistDragAndDrop(container: HTMLElement) {
  const dropIndicator = getOrCreateChecklistDropIndicator();
  let activeDragType: 'section' | 'item' | null = null;
  let draggedEl: HTMLElement | null = null;
  let activeSectionId: number | null = null;
  let expandedSectionsBeforeDrag: number[] = [];

  // ----------------------------------------
  // 1. ตั้งค่าการลากระดับ "หมวดหลัก (Section)"
  // ----------------------------------------
  const sectionCards = container.querySelectorAll<HTMLElement>('.checklist-section-card');
  sectionCards.forEach((card) => {
    const header = card.querySelector<HTMLElement>('.checklist-section-header');
    if (!header) return;

    // เปิดให้ลากเฉพาะตอนคลิกค้างที่แถบ Header (และไม่ได้คลิกปุ่มด้านขวา)
    header.addEventListener('mousedown', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('.checklist-no-drag, button')) {
        card.draggable = false;
      } else {
        card.draggable = true;
      }
    });

    header.addEventListener('mouseup', () => {
      card.draggable = false;
    });

    card.addEventListener('dragstart', (e) => {
      if (e.target !== card) return;
      activeDragType = 'section';
      draggedEl = card;

      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(card.dataset.sectionId || ''));
        if (header && e.dataTransfer.setDragImage) {
          e.dataTransfer.setDragImage(header, 40, 22);
        }
      }

      // ย่อข้อย่อยทุกหมวดชั่วคราวขณะลาก เพื่อให้เห็นหมวดที่ 1, 2, 3... เรียงกันชัดเจนและเล็งเส้นสีน้ำเงินง่าย
      setTimeout(() => {
        expandedSectionsBeforeDrag = [];
        container.querySelectorAll<HTMLElement>('.checklist-section-body').forEach((bodyEl) => {
          const sId = Number(bodyEl.dataset.sectionId);
          if (bodyEl.style.display !== 'none') {
            expandedSectionsBeforeDrag.push(sId);
            bodyEl.style.display = 'none';
            const iconEl = document.getElementById(`icon-collapse-${sId}`);
            if (iconEl) iconEl.textContent = 'expand_more';
          }
        });

        card.classList.add('is-dragging');
        card.style.opacity = '0.45';
        card.style.border = '2px dashed #2563EB';
        card.style.boxShadow = '0 8px 20px rgba(37, 99, 235, 0.18)';
      }, 0);
    });

    card.addEventListener('dragend', () => {
      card.draggable = false;
      card.classList.remove('is-dragging');
      card.style.opacity = '1';
      card.style.border = '1px solid #2563EB';
      card.style.boxShadow = '0 0 0 3px rgba(37, 99, 235, 0.25)';
      setTimeout(() => {
        card.style.border = '1px solid #CBD5E1';
        card.style.boxShadow = '0 1px 3px rgba(0,0,0,0.05)';
      }, 650);

      if (dropIndicator.parentElement) {
        dropIndicator.remove();
      }

      // กางหมวดที่เคยเปิดอยู่กลับมาเหมือนเดิม
      expandedSectionsBeforeDrag.forEach((sId) => {
        const bodyEl = document.getElementById(`section-body-${sId}`);
        const iconEl = document.getElementById(`icon-collapse-${sId}`);
        if (bodyEl) bodyEl.style.display = 'block';
        if (iconEl) iconEl.textContent = 'expand_less';
      });
      expandedSectionsBeforeDrag = [];
      activeDragType = null;
      draggedEl = null;
    });
  });

  // Container รับการลากวางของ Section
  container.ondragover = (e) => {
    if (activeDragType !== 'section' || !draggedEl) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

    const afterElement = getChecklistDragAfterElement(container, e.clientY, '.checklist-section-card');
    if (afterElement == null) {
      container.appendChild(dropIndicator);
    } else {
      container.insertBefore(dropIndicator, afterElement);
    }
  };

  container.ondrop = async (e) => {
    if (activeDragType !== 'section' || !draggedEl) return;
    e.preventDefault();

    if (dropIndicator.parentElement === container) {
      container.insertBefore(draggedEl, dropIndicator);
      dropIndicator.remove();

      // รันเลข "ส่วนที่ 1, 2, 3..." ใหม่ตามลำดับทันที
      const allCards = [...container.querySelectorAll<HTMLElement>('.checklist-section-card')];
      const orderedIds = allCards.map((c) => Number(c.dataset.sectionId));

      allCards.forEach((c, idx) => {
        const newOrder = idx + 1;
        const sId = Number(c.dataset.sectionId);
        const titleEl = c.querySelector<HTMLElement>('.checklist-section-title');
        if (titleEl) {
          const curTitle = (titleEl.textContent || '').trim();
          if (/^ส่วนที่\s*\d+/.test(curTitle)) {
            titleEl.textContent = curTitle.replace(/^ส่วนที่\s*\d+/, `ส่วนที่ ${newOrder}`);
          }
        }
        const secObj = (currentChecklistVersion?.sections || []).find((s: any) => s.id === sId);
        if (secObj) {
          secObj.order = newOrder;
          if (titleEl) secObj.title = titleEl.textContent;
        }
      });

      if (currentChecklistVersion?.sections) {
        currentChecklistVersion.sections.sort((a: any, b: any) => a.order - b.order);
      }

      markChecklistDraftDirty();
    }
  };

  // ----------------------------------------
  // 2. ตั้งค่าการลากระดับ "ข้อย่อย (Item)"
  // ----------------------------------------
  const itemRows = container.querySelectorAll<HTMLElement>('.checklist-item-row');
  itemRows.forEach((row) => {
    row.addEventListener('mousedown', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('.checklist-no-drag, button')) {
        row.draggable = false;
      } else {
        row.draggable = true;
      }
    });

    row.addEventListener('mouseup', () => {
      row.draggable = false;
    });

    row.addEventListener('dragstart', (e) => {
      e.stopPropagation();
      activeDragType = 'item';
      draggedEl = row;
      activeSectionId = Number(row.dataset.sectionId);

      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(row.dataset.itemId || ''));
      }

      setTimeout(() => {
        row.classList.add('is-dragging');
        row.style.opacity = '0.4';
        row.style.border = '1.5px dashed #2563EB';
        row.style.background = '#EFF6FF';
      }, 0);
    });

    row.addEventListener('dragend', () => {
      row.draggable = false;
      row.classList.remove('is-dragging');
      row.style.opacity = '1';
      row.style.border = '1px solid #3B82F6';
      row.style.background = '#DBEAFE';
      row.style.boxShadow = '0 0 0 3px rgba(59, 130, 246, 0.25)';

      setTimeout(() => {
        row.style.border = '1px solid #E2E8F0';
        row.style.background = '#FFFFFF';
        row.style.boxShadow = 'none';
      }, 650);

      if (dropIndicator.parentElement) {
        dropIndicator.remove();
      }

      activeDragType = null;
      draggedEl = null;
      activeSectionId = null;
    });
  });

  // แต่ละหมวดรับการลากวางข้อย่อยภายในหมวดนั้น
  const sectionBodies = container.querySelectorAll<HTMLElement>('.checklist-section-body');
  sectionBodies.forEach((bodyEl) => {
    const secId = Number(bodyEl.dataset.sectionId);
    const listEl = bodyEl.querySelector<HTMLElement>('.checklist-items-list');
    if (!listEl) return;

    bodyEl.addEventListener('dragover', (e) => {
      if (activeDragType !== 'item' || !draggedEl || activeSectionId !== secId) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

      const afterElement = getChecklistDragAfterElement(listEl, e.clientY, '.checklist-item-row');
      if (afterElement == null) {
        listEl.appendChild(dropIndicator);
      } else {
        listEl.insertBefore(dropIndicator, afterElement);
      }
    });

    bodyEl.addEventListener('drop', async (e) => {
      if (activeDragType !== 'item' || !draggedEl || activeSectionId !== secId) return;
      e.preventDefault();
      e.stopPropagation();

      if (dropIndicator.parentElement === listEl) {
        listEl.insertBefore(draggedEl, dropIndicator);
        dropIndicator.remove();

        // รันเลขข้อ 1., 2., 3... ใหม่ตามตำแหน่งทันที
        const allRows = [...listEl.querySelectorAll<HTMLElement>('.checklist-item-row')];
        const orderedIds = allRows.map((r) => Number(r.dataset.itemId));
        const secObj = (currentChecklistVersion?.sections || []).find((s: any) => s.id === secId);

        allRows.forEach((r, idx) => {
          const newOrder = idx + 1;
          const itId = Number(r.dataset.itemId);
          const numEl = r.querySelector<HTMLElement>('.checklist-item-num');
          const descEl = r.querySelector<HTMLElement>('.checklist-item-desc');
          if (numEl) numEl.textContent = `${newOrder}.`;

          if (secObj && Array.isArray(secObj.items)) {
            const itObj = secObj.items.find((it: any) => it.id === itId);
            if (itObj) {
              itObj.order = newOrder;
              const cleanDesc = descEl
                ? (descEl.textContent || '').trim()
                : String(itObj.description || '').replace(/^(?:\d+[\.\)]\s*)+/, '').trim();
              itObj.description = `${newOrder}. ${cleanDesc}`;
            }
          }
        });

        if (secObj && Array.isArray(secObj.items)) {
          secObj.items.sort((a: any, b: any) => a.order - b.order);
        }

        markChecklistDraftDirty();
      }
    });
  });
}

// ----------------------------------------------------
// Handlers: เวอร์ชัน (Version CRUD)
// ----------------------------------------------------

window.openCreateVersionModal = function(isClone: boolean) {
  const modal = document.getElementById('checklist-version-modal');
  const titleEl = document.getElementById('cv-modal-title');
  const modeEl = document.getElementById('cv-mode') as HTMLInputElement | null;
  const nameEl = document.getElementById('cv-version-name') as HTMLInputElement | null;
  const descEl = document.getElementById('cv-description') as HTMLInputElement | null;
  const cloneWrap = document.getElementById('cv-clone-wrap');
  const cloneSelect = document.getElementById('cv-clone-select') as HTMLSelectElement | null;

  if (titleEl) titleEl.textContent = isClone ? 'คัดลอกเป็นแบบฟอร์มใหม่' : 'สร้างแบบฟอร์มเปล่า';
  if (modeEl) modeEl.value = 'create';
  if (nameEl) nameEl.value = '';
  if (descEl) descEl.value = '';
  setChecklistModalMajors([]);

  if (cloneWrap && cloneSelect) {
    if (isClone && allChecklistVersions.length > 0) {
      cloneWrap.style.display = 'block';
      cloneSelect.innerHTML = allChecklistVersions.map(v => `<option value="${v.id}">${escapeHtmlText(v.versionName)} [${escapeHtmlText(checklistFormMajorsText(v))}] (${(v.sections || []).length} หมวด)</option>`).join('');
      if (currentChecklistVersion) cloneSelect.value = String(currentChecklistVersion.id);
    } else {
      cloneWrap.style.display = 'none';
      cloneSelect.innerHTML = '';
    }
  }

  if (modal) modal.style.display = 'flex';
};

window.openEditVersionModal = function() {
  if (!currentChecklistVersion) return;
  const modal = document.getElementById('checklist-version-modal');
  const titleEl = document.getElementById('cv-modal-title');
  const modeEl = document.getElementById('cv-mode') as HTMLInputElement | null;
  const idEl = document.getElementById('cv-version-id') as HTMLInputElement | null;
  const nameEl = document.getElementById('cv-version-name') as HTMLInputElement | null;
  const descEl = document.getElementById('cv-description') as HTMLInputElement | null;
  const cloneWrap = document.getElementById('cv-clone-wrap');

  if (titleEl) titleEl.textContent = 'แก้ไขข้อมูลแบบฟอร์ม';
  if (modeEl) modeEl.value = 'edit';
  if (idEl) idEl.value = String(currentChecklistVersion.id);
  if (nameEl) nameEl.value = currentChecklistVersion.versionName || '';
  if (descEl) descEl.value = currentChecklistVersion.description || '';
  if (cloneWrap) cloneWrap.style.display = 'none';
  setChecklistModalMajors(currentChecklistVersion.majorCodes || []);

  if (modal) modal.style.display = 'flex';
};

function setChecklistModalMajors(codes: string[]) {
  document.querySelectorAll<HTMLInputElement>('#cv-majors input[name="cv-major"]').forEach(cb => {
    cb.checked = codes.includes(cb.value);
  });
}

function getChecklistModalMajors(): string[] {
  return Array.from(document.querySelectorAll<HTMLInputElement>('#cv-majors input[name="cv-major"]:checked')).map(cb => cb.value);
}

/** สาขาที่จะถูกย้ายออกจากแบบฟอร์มอื่น เมื่อแบบฟอร์ม id ใช้กับ majors (แสดงใน confirm ให้เจ้าหน้าที่เห็นก่อน) */
function describeChecklistTakeover(id: number, majors: string[]): string {
  const others = allChecklistVersions.filter(v => v.id !== id && v.status === 'ACTIVE');
  if (!majors.length) {
    const oldDefault = others.find(v => !v.majorCodes?.length);
    return oldDefault ? `\n\nแบบฟอร์มกลางเดิม "${oldDefault.versionName}" จะเปลี่ยนเป็นเลิกใช้` : '';
  }
  const lines = others
    .map(v => ({ v, overlap: (v.majorCodes || []).filter((c: string) => majors.includes(c)) }))
    .filter(x => x.overlap.length)
    .map(x => `• ${x.overlap.join(', ')} ย้ายออกจาก "${x.v.versionName}"${x.overlap.length === x.v.majorCodes.length ? ' (แบบฟอร์มนั้นจะเลิกใช้)' : ''}`);
  return lines.length ? `\n\nสาขาที่จะย้ายมาใช้แบบฟอร์มนี้:\n${lines.join('\n')}` : '';
}

window.saveChecklistVersion = async function() {
  const modeEl = document.getElementById('cv-mode') as HTMLInputElement | null;
  const idEl = document.getElementById('cv-version-id') as HTMLInputElement | null;
  const nameEl = document.getElementById('cv-version-name') as HTMLInputElement | null;
  const descEl = document.getElementById('cv-description') as HTMLInputElement | null;
  const cloneSelect = document.getElementById('cv-clone-select') as HTMLSelectElement | null;

  const mode = modeEl?.value || 'create';
  const versionName = nameEl?.value?.trim();
  const description = descEl?.value?.trim();

  if (!versionName) {
    alert('กรุณากรอกชื่อแบบฟอร์ม เช่น แบบฟอร์ม SE ปีการศึกษา 2569');
    return;
  }
  const majorCodes = getChecklistModalMajors();

  try {
    if (mode === 'create') {
      const cloneFromVersionId = cloneSelect && cloneSelect.parentElement?.style.display !== 'none' ? cloneSelect.value : undefined;
      const res = await fetch('/api/admin/checklist-versions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionName, description, cloneFromVersionId, majorCodes }),
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.message || 'สร้างแบบฟอร์มไม่สำเร็จ');
        return;
      }
      alert(data.message || 'สร้างแบบฟอร์มเรียบร้อยแล้ว');
      document.getElementById('checklist-version-modal')!.style.display = 'none';
      await window.loadChecklistSettings(data.version.id);
    } else {
      const vId = parseInt(idEl?.value || '0', 10);
      const editing = allChecklistVersions.find(v => v.id === vId);
      const majorsChanged = JSON.stringify(editing?.majorCodes || []) !== JSON.stringify(majorCodes);
      if (editing?.status === 'ACTIVE' && majorsChanged) {
        const takeover = describeChecklistTakeover(vId, majorCodes);
        if (!confirm(`เปลี่ยนสาขาของแบบฟอร์มที่เปิดใช้อยู่ "${editing.versionName}" เป็น ${majorCodes.join(', ')} ?${takeover}\n\nสาขาที่เอาออกจะกลับไปใช้แบบฟอร์มกลาง`)) return;
      }
      const res = await fetch(`/api/admin/checklist-versions/${vId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionName, description, majorCodes }),
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.message || 'แก้ไขแบบฟอร์มไม่สำเร็จ');
        return;
      }
      alert(data.message || 'แก้ไขข้อมูลแบบฟอร์มเรียบร้อยแล้ว');
      document.getElementById('checklist-version-modal')!.style.display = 'none';
      await window.loadChecklistSettings(vId);
    }
  } catch (err) {
    console.error('saveChecklistVersion error:', err);
    alert('เกิดข้อผิดพลาดในการบันทึก');
  }
};

window.activateChecklistVersion = async function(versionId: number) {
  const target = allChecklistVersions.find(v => v.id === versionId);
  const majors = target?.majorCodes || [];
  const scope = majors.length ? `สาขา ${majors.join(', ')}` : 'แบบฟอร์มกลาง (สาขาที่ยังไม่มีแบบฟอร์มเฉพาะ)';
  if (!confirm(`ยืนยันเปิดใช้งาน "${target?.versionName || ''}" สำหรับ ${scope}?\n(นิสิตที่ยื่นใหม่จะใช้แบบฟอร์มนี้ทันที · Checklist ที่ยื่นไปแล้วไม่เปลี่ยน)${describeChecklistTakeover(versionId, majors)}`)) return;

  try {
    const res = await fetch(`/api/admin/checklist-versions/${versionId}/activate`, {
      method: 'PUT',
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || 'เปิดใช้งานไม่สำเร็จ');
      return;
    }
    alert(data.message);
    await window.loadChecklistSettings(versionId);
  } catch (err) {
    console.error('activateChecklistVersion error:', err);
    alert('เกิดข้อผิดพลาด');
  }
};

window.deleteChecklistVersion = async function(versionId: number) {
  if (!confirm('ยืนยันลบแบบฟอร์มนี้หรือไม่? หมวดและคำถามในแบบฟอร์มนี้จะถูกลบทั้งหมด')) return;

  try {
    const res = await fetch(`/api/admin/checklist-versions/${versionId}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || 'ลบไม่สำเร็จ');
      return;
    }
    alert(data.message);
    await window.loadChecklistSettings();
  } catch (err) {
    console.error('deleteChecklistVersion error:', err);
    alert('เกิดข้อผิดพลาด');
  }
};

// ----------------------------------------------------
// Handlers: หมวดหลัก (Section CRUD)
// ----------------------------------------------------

window.openAddSectionModal = function() {
  const modal = document.getElementById('checklist-section-modal');
  const titleEl = document.getElementById('cs-modal-title');
  const idEl = document.getElementById('cs-section-id') as HTMLInputElement | null;
  const inputEl = document.getElementById('cs-title') as HTMLInputElement | null;

  if (titleEl) titleEl.textContent = 'เพิ่มหมวดหลักใหม่';
  if (idEl) idEl.value = '';
  if (inputEl) inputEl.value = '';
  if (modal) modal.style.display = 'flex';
};

window.openEditSectionModal = function(sectionId: number, currentTitle: string) {
  const modal = document.getElementById('checklist-section-modal');
  const titleEl = document.getElementById('cs-modal-title');
  const idEl = document.getElementById('cs-section-id') as HTMLInputElement | null;
  const inputEl = document.getElementById('cs-title') as HTMLInputElement | null;

  const secObj = (currentChecklistVersion?.sections || []).find((s: any) => s.id === sectionId);
  const latestTitle = secObj?.title || currentTitle;

  if (titleEl) titleEl.textContent = 'แก้ไขชื่อหมวดหลัก';
  if (idEl) idEl.value = String(sectionId);
  if (inputEl) inputEl.value = latestTitle;
  if (modal) modal.style.display = 'flex';
};

window.saveChecklistSection = async function() {
  if (!currentChecklistVersion) return;
  const idEl = document.getElementById('cs-section-id') as HTMLInputElement | null;
  const inputEl = document.getElementById('cs-title') as HTMLInputElement | null;
  const title = inputEl?.value?.trim();

  if (!title) {
    alert('กรุณากรอกชื่อหมวดหลัก');
    return;
  }

  const sectionId = idEl?.value ? parseInt(idEl.value, 10) : null;
  if (!Array.isArray(currentChecklistVersion.sections)) {
    currentChecklistVersion.sections = [];
  }

  if (!sectionId) {
    const newOrder = currentChecklistVersion.sections.length + 1;
    currentChecklistVersion.sections.push({
      id: tempChecklistDraftIdCounter--,
      versionId: currentChecklistVersion.id,
      title,
      order: newOrder,
      items: [],
    });
  } else {
    const secObj = currentChecklistVersion.sections.find((s: any) => s.id === sectionId);
    if (secObj) {
      secObj.title = title;
    }
  }

  renumberChecklistDraftInMemory();
  document.getElementById('checklist-section-modal')!.style.display = 'none';
  markChecklistDraftDirty();
  renderChecklistSections();
};

window.deleteChecklistSection = async function(sectionId: number) {
  if (!currentChecklistVersion || !Array.isArray(currentChecklistVersion.sections)) return;

  const targetSec = currentChecklistVersion.sections.find((s: any) => s.id === sectionId);
  if (!targetSec) return;

  const totalAnswers = (targetSec.items || []).reduce(
    (sum: number, it: any) => sum + Number(it._count?.answers || 0),
    0
  );
  if (totalAnswers > 0) {
    alert(`ไม่สามารถลบหมวดนี้ได้เนื่องจากมีคำตอบของนิสิต ${totalAnswers} รายการผูกอยู่ แนะนำให้กดปุ่ม "เปิดอยู่/ปิดอยู่" เพื่อซ่อนข้อในหมวดแทน`);
    return;
  }

  currentChecklistVersion.sections = currentChecklistVersion.sections.filter(
    (s: any) => s.id !== sectionId
  );
  collapsedChecklistSections.delete(sectionId);
  renumberChecklistDraftInMemory();
  markChecklistDraftDirty();
  renderChecklistSections();
};

// ----------------------------------------------------
// Handlers: ข้อย่อย (Item CRUD)
// ----------------------------------------------------

window.openAddItemModal = function(sectionId: number) {
  const modal = document.getElementById('checklist-item-modal');
  const titleEl = document.getElementById('ci-modal-title');
  const idEl = document.getElementById('ci-item-id') as HTMLInputElement | null;
  const secIdEl = document.getElementById('ci-section-id') as HTMLInputElement | null;
  const descEl = document.getElementById('ci-description') as HTMLTextAreaElement | null;
  const placeEl = document.getElementById('ci-placeholder') as HTMLInputElement | null;
  const reqEl = document.getElementById('ci-required') as HTMLInputElement | null;
  const actEl = document.getElementById('ci-active') as HTMLInputElement | null;

  if (titleEl) titleEl.textContent = 'เพิ่มเกณฑ์คำถามใหม่';
  if (idEl) idEl.value = '';
  if (secIdEl) secIdEl.value = String(sectionId);
  if (descEl) descEl.value = '';
  if (placeEl) placeEl.value = '';
  if (reqEl) reqEl.checked = false;
  if (actEl) actEl.checked = true;

  if (modal) modal.style.display = 'flex';
};

window.openEditItemModal = function(itemId: number) {
  if (!currentChecklistVersion) return;
  let targetItem: any = null;
  for (const s of currentChecklistVersion.sections || []) {
    const found = (s.items || []).find((it: any) => it.id === itemId);
    if (found) { targetItem = found; break; }
  }
  if (!targetItem) return;

  const modal = document.getElementById('checklist-item-modal');
  const titleEl = document.getElementById('ci-modal-title');
  const idEl = document.getElementById('ci-item-id') as HTMLInputElement | null;
  const secIdEl = document.getElementById('ci-section-id') as HTMLInputElement | null;
  const descEl = document.getElementById('ci-description') as HTMLTextAreaElement | null;
  const placeEl = document.getElementById('ci-placeholder') as HTMLInputElement | null;
  const reqEl = document.getElementById('ci-required') as HTMLInputElement | null;
  const actEl = document.getElementById('ci-active') as HTMLInputElement | null;

  if (titleEl) titleEl.textContent = 'แก้ไขเกณฑ์คำถาม';
  if (idEl) idEl.value = String(targetItem.id);
  if (secIdEl) secIdEl.value = String(targetItem.sectionId);
  if (descEl) descEl.value = String(targetItem.description || '').replace(/^(?:\d+[\.\)]\s*)+/, '').trim();
  if (placeEl) placeEl.value = targetItem.placeholder || '';
  if (reqEl) reqEl.checked = Boolean(targetItem.isRequired);
  if (actEl) actEl.checked = Boolean(targetItem.isActive);

  if (modal) modal.style.display = 'flex';
};

window.saveChecklistItem = async function() {
  if (!currentChecklistVersion) return;
  const idEl = document.getElementById('ci-item-id') as HTMLInputElement | null;
  const secIdEl = document.getElementById('ci-section-id') as HTMLInputElement | null;
  const descEl = document.getElementById('ci-description') as HTMLTextAreaElement | null;
  const placeEl = document.getElementById('ci-placeholder') as HTMLInputElement | null;
  const reqEl = document.getElementById('ci-required') as HTMLInputElement | null;
  const actEl = document.getElementById('ci-active') as HTMLInputElement | null;

  const description = descEl?.value?.trim();
  const placeholder = placeEl?.value?.trim();
  const isRequired = Boolean(reqEl?.checked);
  const isActive = Boolean(actEl?.checked);
  const itemId = idEl?.value ? parseInt(idEl.value, 10) : null;
  const sectionId = secIdEl?.value ? parseInt(secIdEl.value, 10) : null;

  if (!description) {
    alert('กรุณากรอกข้อความเกณฑ์การพิจารณา');
    return;
  }

  const cleanDesc = description.replace(/^(?:\d+[\.\)]\s*)+/, '').trim();

  if (!itemId) {
    const secObj = (currentChecklistVersion.sections || []).find((s: any) => s.id === sectionId);
    if (!secObj) return;
    if (!Array.isArray(secObj.items)) secObj.items = [];
    const newOrder = secObj.items.length + 1;
    secObj.items.push({
      id: tempChecklistDraftIdCounter--,
      sectionId: secObj.id,
      order: newOrder,
      description: `${newOrder}. ${cleanDesc}`,
      placeholder: placeholder || null,
      isRequired,
      isActive: true,
      _count: { answers: 0 },
    });
  } else {
    for (const s of currentChecklistVersion.sections || []) {
      const found = (s.items || []).find((it: any) => it.id === itemId);
      if (found) {
        found.description = `${found.order}. ${cleanDesc}`;
        found.placeholder = placeholder || null;
        found.isRequired = isRequired;
        found.isActive = isActive;
        break;
      }
    }
  }

  renumberChecklistDraftInMemory();
  document.getElementById('checklist-item-modal')!.style.display = 'none';
  markChecklistDraftDirty();
  renderChecklistSections();
};

window.toggleChecklistItemActive = async function(itemId: number, currentActive: boolean) {
  if (!currentChecklistVersion) return;
  for (const s of currentChecklistVersion.sections || []) {
    const found = (s.items || []).find((it: any) => it.id === itemId);
    if (found) {
      found.isActive = !currentActive;
      break;
    }
  }
  markChecklistDraftDirty();
  renderChecklistSections();
};

window.deleteChecklistItem = async function(itemId: number) {
  if (!currentChecklistVersion) return;

  for (const s of currentChecklistVersion.sections || []) {
    const idx = (s.items || []).findIndex((it: any) => it.id === itemId);
    if (idx !== -1) {
      const targetItem = s.items[idx];
      const ansCount = Number(targetItem._count?.answers || 0);
      if (ansCount > 0) {
        alert(`ไม่สามารถลบข้อนี้ได้เนื่องจากมีนิสิตเคยตอบแล้ว ${ansCount} รายการ กรุณากดปุ่ม "เปิดอยู่/ปิดอยู่" เพื่อซ่อนข้อนี้แทน`);
        return;
      }
      s.items.splice(idx, 1);
      break;
    }
  }

  renumberChecklistDraftInMemory();
  markChecklistDraftDirty();
  renderChecklistSections();
};

// สลับลำดับ Move Up / Down
window.moveChecklist = async function(type: 'section' | 'item', id: number, direction: 'up' | 'down') {
  try {
    const res = await fetch('/api/admin/checklist-reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, id, direction }),
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || 'จัดลำดับไม่สำเร็จ');
      return;
    }
    await window.loadChecklistSettings(currentChecklistVersion.id);
  } catch (err) {
    console.error('moveChecklist error:', err);
  }
};


// เปิด/ปิด การแสดงข้อย่อยในหมวด (Accordion Collapse / Expand)
window.toggleSectionCollapse = function(secId: number) {
  const bodyEl = document.getElementById(`section-body-${secId}`);
  const iconEl = document.getElementById(`icon-collapse-${secId}`);
  if (bodyEl) {
    const isHidden = bodyEl.style.display === 'none';
    bodyEl.style.display = isHidden ? 'block' : 'none';
    if (isHidden) {
      collapsedChecklistSections.delete(secId);
    } else {
      collapsedChecklistSections.add(secId);
    }
    if (iconEl) {
      iconEl.textContent = isHidden ? 'expand_less' : 'expand_more';
    }
  }
};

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
