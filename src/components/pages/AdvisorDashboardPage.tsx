"use client";

import React from "react";
import PageShell from "./PageShell";
import { TRAINING_REQUIRED_HOURS as REQ, TRAINING_TOTAL_REQUIRED_HOURS, trainingRulesDataScript } from "../../utils/trainingHours";
import { ictMajorsDataScript } from "../../utils/majors";
import { ADVISOR_SIDEBAR_CSS } from "./advisorSidebarStyles";
import { REVIEW_QUEUE_CSS } from "./reviewQueueStyles";
import { COMPANY_SUMMARY_CSS } from "./companySummaryStyles";
import { REVIEW_RECENT_DAYS } from "../../utils/reviewQueue";

const PAGE_TITLE = "Dashboard อาจารย์ที่ปรึกษา / อาจารย์นิเทศก์ - คณะ ICT ม.พะเยา";
const PAGE_STYLES: string[] = [ADVISOR_SIDEBAR_CSS, REVIEW_QUEUE_CSS, COMPANY_SUMMARY_CSS, `
  /* ป้ายเส้นทางข้างชื่อนิสิต: ฝึกงาน / สหกิจ (ยังไม่เลือก = ไม่มีป้าย) — สีเดียวกับหน้าภาพรวมของอาจารย์ประจำวิชา/เจ้าหน้าที่ */
  #adv-students .prog-tag { display: inline-flex; align-items: center; margin-left: 6px; padding: 0 8px; border: 1px solid; border-radius: 999px; font-size: 11px; font-weight: 700; line-height: 1.7; white-space: nowrap; vertical-align: 2px; }
  #adv-students .prog-tag--intern { background: #EFF6FF; color: #1D4ED8; border-color: #BFDBFE; }
  #adv-students .prog-tag--coop { background: #F5F3FF; color: #6D28D9; border-color: #DDD6FE; }
  /* สถานะการยื่น/สัมภาษณ์ (คอลัมน์ที่ฝึกงาน) — หน้าตาเดียวกับ pill ที่นิสิตเลือกในหน้าสถานะการยื่น */
  #adv-students .adv-iv { display: inline-flex; align-items: center; gap: 7px; padding: 4px 12px; border: 1px solid; border-radius: 999px; font-size: 13px; font-weight: 700; line-height: 1.5; white-space: nowrap; }
  #adv-students .adv-iv-dot { width: 8px; height: 8px; flex: 0 0 auto; border-radius: 50%; background: currentColor; }
  #adv-students .adv-iv--blue  { background: #EFF6FF; border-color: #BFDBFE; color: #1D4ED8; }
  #adv-students .adv-iv--amber { background: #FFFBEB; border-color: #FDE68A; color: #B45309; }
  #adv-students .adv-iv--green { background: #F0FDF4; border-color: #BBF7D0; color: #15803D; }
  #adv-students .adv-iv--red   { background: #FEF2F2; border-color: #FECACA; color: #B91C1C; }
  #adv-students .adv-iv--amber .adv-iv-dot { background: #F59E0B; }
`];
const PAGE_SCRIPTS: string[] = [
  "../components/header.js",
  "../components/sidebar_toggle.js",
  "../components/training_rules.js",
  "../components/training_view.js",
  "../components/acceptance_review.js",
  "../components/student_overview.js",
  "../components/company_summary.js",
  "../components/company_advisory.js",
  "../api/advisor_review_queue.js",
  "../api/advisor_up23.js",
  "../api/advisor_dashboard.js"
];
const PAGE_BODY_HTML = `
${ictMajorsDataScript()}
${trainingRulesDataScript()}
  <!-- Header Bar -->
  <div id="header-placeholder"></div>

  <!-- Main Content -->
  <div id="advisor-dashboard">
    <div class="role-layout" id="advisor-layout" data-side-collapsible>
      <!-- แถบเมนูด้านซ้าย (CR-041) — ตัวเลข = งานที่รออาจารย์ดำเนินการ · โหมดอาจารย์นิเทศก์เห็นเฉพาะภาพรวม (ดูอย่างเดียว) -->
      <aside class="role-sidebar" id="advisor-sidebar" aria-label="เมนูอาจารย์">
        <div class="role-brand">
          <div class="role-brand-mark" aria-hidden="true">ICT</div>
          <div style="min-width:0;">
            <div class="role-brand-title">ระบบเตรียมฝึกงาน</div>
            <div class="role-brand-subtitle" id="adv-side-subtitle">อาจารย์ที่ปรึกษา · ICT UP</div>
          </div>
        </div>
        <div class="role-nav-label">งานของฉัน</div>
        <nav class="role-nav" aria-label="ส่วนงานอาจารย์">
          <button type="button" id="adv-nav-overview" aria-current="page" onclick="advSidebarGo('overview')">
            <span class="material-icons" aria-hidden="true">grid_view</span>
            <span>ภาพรวม &amp; รายชื่อนิสิต</span>
          </button>
          <button type="button" id="adv-nav-checklist" class="supervisor-hidden" aria-current="false" onclick="advSidebarGo('checklist')">
            <span class="material-icons" aria-hidden="true">fact_check</span>
            <span>Checklist รอตรวจ</span>
            <span id="adv-badge-checklist" class="role-nav-badge">0</span>
          </button>
          <button type="button" id="adv-nav-acceptance" class="supervisor-hidden" aria-current="false" onclick="advSidebarGo('acceptance')">
            <span class="material-icons" aria-hidden="true">assignment_turned_in</span>
            <span>แบบตอบรับรอตรวจ</span>
            <span id="adv-badge-acceptance" class="role-nav-badge">0</span>
          </button>
          <button type="button" id="adv-nav-cv" class="supervisor-hidden" aria-current="false" onclick="advSidebarGo('cv')">
            <span class="material-icons" aria-hidden="true">description</span>
            <span>CV รอคอมเมนต์</span>
            <span id="adv-badge-cv" class="role-nav-badge">0</span>
          </button>
          <button type="button" id="adv-nav-up23" class="supervisor-hidden" aria-current="false" onclick="advSidebarGo('up23')">
            <span class="material-icons" aria-hidden="true">account_tree</span>
            <span>โครงสร้างหลักสูตร (UP23)</span>
            <span id="adv-badge-up23" class="role-nav-badge">0</span>
          </button>
          <button type="button" id="adv-nav-companies" class="supervisor-hidden" aria-current="false" onclick="advSidebarGo('companies')">
            <span class="material-icons" aria-hidden="true">domain_add</span>
            <span>บริษัทใหม่รอตรวจ</span>
            <span id="adv-badge-companies" class="role-nav-badge">0</span>
          </button>
          <button type="button" id="adv-nav-companysummary" class="supervisor-hidden" aria-current="false" onclick="advSidebarGo('companysummary')">
            <span class="material-icons" aria-hidden="true">leaderboard</span>
            <span>สรุปรายบริษัท</span>
          </button>
          <!-- ปฏิทินฝึกงาน: หน้าเดียวกันทุกบทบาท (SCRUM-181) -->
          <button type="button" id="adv-nav-calendar" aria-current="false" onclick="window.location.href='/calendar'">
            <span class="material-icons" aria-hidden="true">event_note</span>
            <span>ปฏิทินฝึกงาน</span>
          </button>
          <!-- การแจ้งเตือน: ไปหน้า /notifications (หน้านั้นมีแถบเมนูชุดเดียวกัน) — โหมดอาจารย์นิเทศก์ก็เห็น -->
          <button type="button" id="adv-nav-notifications" aria-current="false" onclick="window.location.href='/notifications'">
            <span class="material-icons" aria-hidden="true">notifications</span>
            <span>การแจ้งเตือน</span>
          </button>
        </nav>
        <div class="role-sidebar-note" id="adv-side-note">
          <strong>นิสิตในที่ปรึกษา</strong>
          ตัวเลขบนเมนูคืองานที่รออาจารย์ดำเนินการ
        </div>
      </aside>
      <main class="main-content dashboard-content role-main">
      <div id="advisor-workspace-overview">

    <!-- [REQ-10 & REQ-06] Top Role Header + Notification Alert Banner -->
    <section class="card" style="margin-bottom: 20px;">
      <div class="card-header" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
        <div style="display:flex; align-items:center; gap:10px;">
          <span class="material-icons header-icon">notifications_active</span>
          <div>
            <h2 class="card-title" id="advisor-dashboard-main-title" style="margin:0;">ระบบติดตามดูแลนิสิตฝึกงาน (เฉพาะนิสิตในความรับผิดชอบ)</h2>
            <p id="advisor-dashboard-subtitle" style="margin:2px 0 0 0; font-size:12px; color:#E0E7FF;">
              แจ้งเตือนสถานะ Checklist และการตรวจสอบความตรงกันของสถานที่ฝึกงานจริง
            </p>
          </div>
        </div>

        <!-- Mode Switcher: อาจารย์ที่ปรึกษา vs อาจารย์นิเทศก์ -->
        <div id="advisor-mode-switcher" style="display:none; background:rgba(255,255,255,0.14); padding:4px; border-radius:12px; border:1px solid rgba(255,255,255,0.22); gap:4px;">
          <button type="button" id="btn-mode-advisor" onclick="switchAdvisorViewMode('ADVISOR')"
            style="padding:6px 14px; border-radius:9px; font-size:12px; font-weight:700; border:none; cursor:pointer; background:#FFFFFF; color:#1E1B4B; display:inline-flex; align-items:center; gap:5px;">
            <span class="material-icons" style="font-size:15px;">supervisor_account</span>
            <span>นิสิตในที่ปรึกษา (Advisees)</span>
          </button>
          <button type="button" id="btn-mode-supervisor" onclick="switchAdvisorViewMode('SUPERVISOR')"
            style="padding:6px 14px; border-radius:9px; font-size:12px; font-weight:600; border:none; cursor:pointer; background:transparent; color:#FFFFFF; display:inline-flex; align-items:center; gap:5px;">
            <span class="material-icons" style="font-size:15px;">explore</span>
            <span>นิสิตในการนิเทศ (Supervised)</span>
          </button>
        </div>
      </div>

      <div class="card-body" style="padding:18px 24px !important;">
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:14px;" id="advisor-notification-cards">
          <!-- Card 1: Total Advisees -->
          <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:16px; padding:14px 18px; display:flex; align-items:center; justify-content:space-between;">
            <div>
              <div style="font-size:12px; font-weight:600; color:#64748B;">นิสิตในความดูแลทั้งหมด</div>
              <div style="font-size:26px; font-weight:800; color:#0F172A; margin-top:2px;" id="notif-total-advisees">0</div>
              <div style="font-size:11px; color:#64748B;">คน (เฉพาะที่รับผิดชอบ)</div>
            </div>
            <div style="width:44px; height:44px; border-radius:12px; background:#EEF2FF; color:#4338CA; display:flex; align-items:center; justify-content:center;">
              <span class="material-icons">groups</span>
            </div>
          </div>

          <!-- Card 2: Pending Checklist Review -->
          <div onclick="filterByAdvisorNotification('checklist_pending')" style="cursor:pointer; background:#FFFBEB; border:1px solid #FDE68A; border-radius:16px; padding:14px 18px; display:flex; align-items:center; justify-content:space-between; transition:transform 0.15s ease;" title="คลิกเพื่อกรองนิสิตที่รอตรวจ Checklist">
            <div>
              <div style="font-size:12px; font-weight:700; color:#92400E;">รอตรวจ Checklist (3 บริษัท)</div>
              <div style="font-size:26px; font-weight:800; color:#D97706; margin-top:2px;" id="notif-pending-checklist">0</div>
              <div style="font-size:11px; color:#B45309;">คลิกเพื่อกรองรายการที่รอตรวจ</div>
            </div>
            <div style="width:44px; height:44px; border-radius:12px; background:#FEF3C7; color:#D97706; display:flex; align-items:center; justify-content:center;">
              <span class="material-icons">fact_check</span>
            </div>
          </div>

          <!-- Card 3: Pending Placement Approval -->
          <div onclick="filterByAdvisorNotification('placement_pending')" style="cursor:pointer; background:#EFF6FF; border:1px solid #BFDBFE; border-radius:16px; padding:14px 18px; display:flex; align-items:center; justify-content:space-between; transition:transform 0.15s ease;" title="คลิกเพื่อกรองนิสิตที่รออนุมัติที่ฝึกงาน">
            <div>
              <div style="font-size:12px; font-weight:700; color:#1E40AF;">รออนุมัติสถานที่ฝึกงานจริง</div>
              <div style="font-size:26px; font-weight:800; color:#2563EB; margin-top:2px;" id="notif-pending-placement">0</div>
              <div style="font-size:11px; color:#1D4ED8;">นิสิตผ่านสัมภาษณ์และยื่นบริษัทแล้ว</div>
            </div>
            <div style="width:44px; height:44px; border-radius:12px; background:#DBEAFE; color:#2563EB; display:flex; align-items:center; justify-content:center;">
              <span class="material-icons">business</span>
            </div>
          </div>

          <!-- Card 4: Hidden (Obsolete REQ-06) -->
          <div style="display:none;" id="notif-mismatch-placement">0</div>
        </div>
      </div>
    </section>

    <!-- 2. รายชื่อนิสิต -->
    <section class="card adv-students" id="adv-students">
      <div class="card-header adv-head">
        <div class="adv-head-left">
          <span class="material-icons header-icon">people</span>
          <h2 class="card-title" id="advisor-table-title">รายชื่อนิสิตในที่ปรึกษา</h2>
          <span class="adv-count" id="adv-student-count" style="display:none;"></span>
          <span id="active-filter-badge" class="adv-filter-badge" style="display:none;"></span>
        </div>
        <div class="adv-head-actions">
          <button type="button" class="adv-hbtn" onclick="openBatchStatusModal()">
            <span class="material-icons">edit_note</span> ตั้งสถานะนิสิต
          </button>
          <button type="button" class="adv-hbtn adv-hbtn--solid" onclick="exportStudents()">
            <span class="material-icons">download</span> Export Excel/CSV
          </button>
        </div>
      </div>
      <div class="card-body">

        <!-- Filter & Search Bar: แถวบน = ค้นหา + เรียง, แถวล่าง = ตัวกรอง -->
        <div class="filter-bar adv-filter">
          <div class="adv-filter-top">
            <div class="adv-search">
              <span class="material-icons">search</span>
              <input type="text" class="input-field" id="student-search" placeholder="ค้นหารหัสนิสิต หรือ ชื่อ..." />
            </div>
            <div class="adv-sort">
              <span class="material-icons" aria-hidden="true">sort</span>
              <select id="sort-by" class="input-field" aria-label="เรียงลำดับ">
                <option value="critical" selected>เรียง: ต้องติดตามก่อน</option>
                <option value="ready_first">เรียง: พร้อมฝึกงานก่อน</option>
                <option value="studentCode_desc">เรียง: รหัสนิสิต 9→0</option>
                <option value="studentCode_asc">เรียง: รหัสนิสิต 0→9</option>
                <option value="name_asc">เรียง: ชื่อ ก→ฮ</option>
              </select>
            </div>
          </div>
          <div class="adv-filter-row">
            <span class="adv-filter-label"><span class="material-icons" aria-hidden="true">tune</span> ตัวกรอง</span>
          <select id="year-filter" class="input-field" aria-label="ชั้นปี">
            <option value="">ทุกชั้นปี</option>
          </select>

          <select id="semester-filter" class="input-field" aria-label="ภาคเรียน">
            <option value="">ทุกภาคเรียน</option>
            <option value="1">ภาคเรียนที่ 1</option>
            <option value="2" selected>ภาคเรียนที่ 2</option>
            <option value="SUMMER">ภาคฤดูร้อน</option>
          </select>

          <!-- ช่วงการฝึก (SCRUM-169): แยกรุ่นที่ซ้อนกัน -->
          <select id="phase-filter" class="input-field" aria-label="ช่วงการฝึก">
            <option value="">ทุกช่วงการฝึก</option>
            <option value="PREP">🔵 กำลังเตรียม</option>
            <option value="READY">🟣 พร้อมออกฝึก</option>
            <option value="INTERNING">🟢 กำลังฝึก</option>
            <option value="DONE">⚪ ฝึกเสร็จแล้ว</option>
          </select>

          <select id="status-filter" class="input-field" aria-label="สถานะ">
            <option value="">ทุกสถานะ</option>
            <optgroup label="📄 1. เรซูเม่ (CV) — คอมเมนต์อย่างเดียว">
              <option value="cv_waiting">⏳ อัปโหลดแล้ว รอคอมเมนต์</option>
              <option value="cv_commented">💬 คอมเมนต์แล้ว</option>
              <option value="cv_none">🔴 ยังไม่อัปโหลด CV</option>
            </optgroup>
            <optgroup label="🏢 2. Checklist สถานประกอบการ">
              <option value="checklist_pending">⏳ รอตรวจ Checklist</option>
              <option value="checklist_approved">🟢 Checklist ผ่าน (รีวิวแล้ว)</option>
              <option value="checklist_rejected">🔴 ไม่ผ่าน / ทำเพิ่ม</option>
            </optgroup>
            <optgroup label="🎓 3. ชั่วโมงอบรมเตรียมความพร้อม">
              <option value="training_incomplete">⏳ อบรมยังไม่ครบ</option>
              <option value="training_passed">🟢 อบรมครบ ${TRAINING_TOTAL_REQUIRED_HOURS} ชม.</option>
            </optgroup>
            <optgroup label="💼 4. ที่ฝึกงาน &amp; แบบตอบรับ">
              <option value="acceptance_waiting">⏳ แบบตอบรับรออาจารย์ตรวจ</option>
              <option value="placement_approved">🟢 อนุมัติที่ฝึกงานแล้ว</option>
            </optgroup>
            <optgroup label="🎓 5. สหกิจศึกษา">
              <option value="coop_reviewing">⏳ รอพิจารณาใบสมัคร</option>
              <option value="coop_waiting_company">⏳ รอผลบริษัท</option>
              <option value="coop_accepted_docs">🟢 ผ่านแล้ว · รอเอกสาร</option>
              <option value="coop_ready">✅ ผ่านการคัดเลือกแล้ว</option>
            </optgroup>
            <optgroup label="⏸ 6. การออกฝึกรอบนี้">
              <option value="interning">✅ ไปฝึกตามปกติ</option>
              <option value="not_interning">⏸ ยังไม่ไปฝึกงาน</option>
            </optgroup>
          </select>

          <select id="skill-filter" class="input-field" aria-label="สถานะชั่วโมงอบรม">
            <option value="">ทุกสถานะชั่วโมงอบรม</option>
            <option value="pass_all">🟢 ผ่านเกณฑ์ครบ (Soft+Hard)</option>
            <option value="lack_soft">⚠️ ขาด Soft Skill (Soft &lt; ${REQ.SOFT} หรือ Soft คณะ &lt; ${REQ.FACULTY_HARD} ชม.)</option>
            <option value="lack_hard">⚠️ ขาด Hard Skill (&lt; ${REQ.HARD} ชม.)</option>
            <option value="lack_both">⚠️ ขาดทั้ง Soft &amp; Hard</option>
          </select>

          <select id="program-filter" class="input-field" aria-label="ประเภท ฝึกงาน หรือ สหกิจศึกษา" title="ฝึกงาน = ยื่นสถานประกอบการแล้ว · สหกิจ = มีใบสมัครสหกิจที่ยังไม่จบ">
            <option value="">ทุกประเภท (ฝึกงาน + สหกิจ)</option>
            <option value="INTERNSHIP">ฝึกงาน</option>
            <option value="COOP">สหกิจศึกษา</option>
            <option value="NONE">ยังไม่เลือกเส้นทาง</option>
          </select>

          <button type="button" id="btn-clear-filter" class="adv-clear" onclick="clearAllFilters()" style="display:none;">
            <span class="material-icons">close</span> ล้างตัวกรอง
          </button>
          </div>
        </div>

        <div class="adv-table-wrap">
          <table class="data-table adv-table">
            <thead>
              <tr>
                <th class="adv-col-check">
                  <input type="checkbox" id="select-all-students" title="เลือกนิสิตทั้งหมดในหน้านี้" aria-label="เลือกนิสิตทั้งหมดในหน้านี้" />
                </th>
                <th>รหัสนิสิต</th>
                <th>ชื่อ-นามสกุล</th>
                <th>สาขาวิชา</th>
                <th>สถานะ Checklist</th>
                <th>สถานที่ฝึกงาน</th>
                <th class="adv-col-act"><span class="sr-only">จัดการ</span></th>
              </tr>
            </thead>
            <tbody id="students-tbody">
              <tr><td colspan="7" class="text-center py-8 text-gray-400">กำลังโหลดข้อมูล...</td></tr>
            </tbody>
          </table>
        </div>

        <!-- Pagination -->
        <div class="adv-pager">
          <span id="pagination-info">กำลังโหลด...</span>
          <div class="adv-pager-btns" id="pagination-controls"></div>
        </div>

      </div>
    </section>
      </div><!-- /advisor-workspace-overview -->

      <!-- บริษัทใหม่รอตรวจ (CR-042) — ยืนยันชื่อ (แก้ตัวสะกดได้) / ยุบรวม / ย้อนกลับ · แก้ข้อมูลในฐานข้อมูลกลางไม่ได้ -->
      <div id="advisor-workspace-companies" style="display:none;">
        <section class="card" style="margin-bottom:20px;">
          <div class="card-header" style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <span class="material-icons header-icon">domain_add</span>
            <div style="flex:1 1 260px; min-width:0;">
              <h2 class="card-title" style="margin:0;">บริษัทใหม่รอตรวจ</h2>
              <p style="margin:2px 0 0 0; font-size:12px; color:#E0E7FF;">บริษัทที่นิสิตในที่ปรึกษาพิมพ์เพิ่มเอง และยังไม่อยู่ในฐานข้อมูลบริษัทกลาง</p>
            </div>
            <!-- เปิดดูเองก่อนยืนยันบริษัท ระบบไม่เตือน (SCRUM-142 · ประชุม 24 ธ.ค. 2569) -->
            <button type="button" onclick="window.openCompanyAdvisories()" style="background:#FFFFFF; color:#1E3A8A; border:none; padding:8px 16px; border-radius:10px; font-size:12.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:6px; white-space:nowrap;">
              <span class="material-icons" style="font-size:16px;" aria-hidden="true">fact_check</span> ดูบริษัทที่ควรพิจารณา
            </button>
          </div>
          <div class="card-body" style="padding:18px 24px !important;">
            <div class="adv-co-note">
              บริษัทใหม่: ยืนยันชื่อ (แก้ตัวสะกดได้) หรือยุบรวมกับบริษัทที่มีอยู่แล้ว ·
              บริษัทเดิมแต่จังหวัดใหม่: ยืนยันสาขา หรือให้นิสิตแก้จังหวัด — ยืนยันแล้วจบ เจ้าหน้าที่ไม่ต้องตรวจซ้ำ ·
              ที่อยู่ ผู้ติดต่อ และสถานะบริษัทแก้ได้เฉพาะเจ้าหน้าที่ · นิสิตที่ออกหนังสือขอความอนุเคราะห์แล้วจะไม่ถูกเปลี่ยนชื่อ
            </div>
            <div id="adv-co-toast" class="adv-co-toast" role="status" aria-live="polite"></div>
            <div id="adv-co-list"><div class="adv-co-empty">กำลังโหลด...</div></div>
          </div>
        </section>
        <section class="card">
          <div class="card-header" style="display:flex; align-items:center; gap:10px;">
            <span class="material-icons header-icon">history</span>
            <div>
              <h2 class="card-title" style="margin:0;">ประวัติการยุบรวมของฉัน</h2>
              <p style="margin:2px 0 0 0; font-size:12px; color:#E0E7FF;">ถ้ายุบผิด กด "ย้อนกลับ" ได้จนกว่าจะออกหนังสือขอความอนุเคราะห์</p>
            </div>
          </div>
          <div class="card-body" style="padding:18px 24px !important;">
            <div id="adv-co-logs"><div class="adv-co-empty">ยังไม่มีประวัติการยุบรวม</div></div>
          </div>
        </section>
        <datalist id="adv-co-targets"></datalist>
      </div>

      <!-- สรุปรายบริษัท (CR-025 · FR-RPT-06) — ดูอย่างเดียว · เห็นนิสิตทั้งสาขา (สาขาของนิสิตในที่ปรึกษา)
           สคริปต์ components/company_summary.js · API GET /api/advisor/company-summary -->
      <div id="advisor-workspace-companysummary" style="display:none;">
        <section class="card">
          <div class="card-header" style="display:flex; align-items:center; gap:10px;">
            <span class="material-icons header-icon">leaderboard</span>
            <div>
              <h2 class="card-title" style="margin:0;">สรุปรายบริษัท</h2>
              <p style="margin:2px 0 0 0; font-size:12px; color:#E0E7FF;">นิสิตทั้งสาขายื่นบริษัทไหนกี่คน ใครบ้าง และถึงขั้นไหนแล้ว · กดชื่อบริษัทเพื่อดูรายชื่อ</p>
            </div>
          </div>
          <div class="card-body" style="padding:18px 24px !important;">
            <div id="adv-company-summary-root"><div class="rq-empty">กำลังโหลด...</div></div>
          </div>
        </section>
      </div>

      <!-- ตรวจสอบโครงสร้างหลักสูตร (UP23) ของนิสิตในที่ปรึกษา — อนุญาต / เปิดให้แก้ (advisor_up23.js) -->
      <div id="advisor-workspace-up23" style="display:none;">
        <section class="card">
          <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div style="display:flex; align-items:center; gap:10px; min-width:0;">
              <span class="material-icons header-icon">account_tree</span>
              <div style="min-width:0;">
                <h2 class="card-title" style="margin:0;">ตรวจสอบโครงสร้างหลักสูตร (UP23)</h2>
                <p style="margin:2px 0 0 0; font-size:12px; color:#E0E7FF;">ผลที่นิสิตในที่ปรึกษาตรวจเองใน REG · กดชื่อนิสิตเพื่อดูไฟล์และรายวิชาที่ติด</p>
              </div>
            </div>
            <button type="button" onclick="window.loadAdvisorUp23 && window.loadAdvisorUp23()" style="background:#FFFFFF; color:#1E3A8A; border:none; padding:8px 14px; border-radius:10px; font-size:12.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
              <span class="material-icons" style="font-size:16px;">refresh</span> โหลดใหม่
            </button>
          </div>
          <div class="card-body" style="padding:18px 24px !important;">
            <div class="rq-toolbar">
              <div class="rq-tabs" role="tablist" aria-label="สถานะ UP23">
                <button type="button" class="rq-tab rq-tab--wait" role="tab" id="adv-up23-tab-WAITING_ADVISOR" aria-selected="true" onclick="setAdvisorUp23Tab('WAITING_ADVISOR')">ติดวิชา · รอพิจารณา <span class="rq-tab-count" id="adv-up23-count-WAITING_ADVISOR">0</span></button>
                <button type="button" class="rq-tab" role="tab" id="adv-up23-tab-ALLOWED" aria-selected="false" onclick="setAdvisorUp23Tab('ALLOWED')">อนุญาตแล้ว <span class="rq-tab-count" id="adv-up23-count-ALLOWED">0</span></button>
                <button type="button" class="rq-tab" role="tab" id="adv-up23-tab-PASSED" aria-selected="false" onclick="setAdvisorUp23Tab('PASSED')">ไม่ติดวิชา <span class="rq-tab-count" id="adv-up23-count-PASSED">0</span></button>
                <button type="button" class="rq-tab" role="tab" id="adv-up23-tab-NOT_CHECKED" aria-selected="false" onclick="setAdvisorUp23Tab('NOT_CHECKED')">ยังไม่ตรวจ <span class="rq-tab-count" id="adv-up23-count-NOT_CHECKED">0</span></button>
              </div>
              <label class="rq-search">
                <span class="material-icons" aria-hidden="true">search</span>
                <input type="search" id="adv-up23-search" class="input-field" placeholder="ค้นหารหัสนิสิต หรือชื่อ" oninput="renderAdvisorUp23()" aria-label="ค้นหานิสิตในรายการ UP23" />
              </label>
            </div>
            <p class="rq-intro" id="adv-up23-intro"></p>
            <div class="rq-toast" id="adv-up23-toast" role="status"></div>
            <div class="rq-list" id="adv-up23-list"><div class="rq-empty">กำลังโหลด...</div></div>
          </div>
        </section>
      </div>

      <!-- คิวตรวจงานค้าง: CV รอคอมเมนต์ · แบบตอบรับรอตรวจ · Checklist รอตรวจ (CR-044 · advisor_review_queue.js) -->
      <div id="advisor-workspace-queue" style="display:none;">
        <section class="card">
          <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div style="display:flex; align-items:center; gap:10px; min-width:0;">
              <span class="material-icons header-icon" id="adv-q-icon">fact_check</span>
              <div style="min-width:0;">
                <h2 class="card-title" style="margin:0;" id="adv-q-title">คิวตรวจ</h2>
                <p style="margin:2px 0 0 0; font-size:12px; color:#E0E7FF;" id="adv-q-sub"></p>
              </div>
            </div>
            <button type="button" onclick="window.loadAdvisorQueue && window.loadAdvisorQueue()" style="background:#FFFFFF; color:#1E3A8A; border:none; padding:8px 14px; border-radius:10px; font-size:12.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
              <span class="material-icons" style="font-size:16px;">refresh</span> โหลดใหม่
            </button>
          </div>
          <div class="card-body" style="padding:18px 24px !important;">
            <div class="rq-toolbar">
              <div class="rq-tabs" role="tablist" aria-label="สถานะงาน">
                <button type="button" class="rq-tab rq-tab--wait" role="tab" id="adv-q-tab-pending" aria-selected="true" onclick="setAdvisorQueueTab('pending')">รอตรวจ <span class="rq-tab-count" id="adv-q-count-pending">0</span></button>
                <button type="button" class="rq-tab" role="tab" id="adv-q-tab-recent" aria-selected="false" onclick="setAdvisorQueueTab('recent')">ตรวจล่าสุด ${REVIEW_RECENT_DAYS} วัน <span class="rq-tab-count" id="adv-q-count-recent">0</span></button>
              </div>
              <label class="rq-search">
                <span class="material-icons" aria-hidden="true">search</span>
                <input type="search" id="adv-q-search" class="input-field" placeholder="ค้นหารหัสนิสิต หรือชื่อ" oninput="renderAdvisorQueue()" aria-label="ค้นหานิสิตในคิวตรวจ" />
              </label>
              <!-- คิว Checklist: กรองประเภท ฝึกงาน / สหกิจ (SCRUM-173) — แสดงเฉพาะคิว Checklist -->
              <select id="adv-q-ptype" class="input-field" onchange="renderAdvisorQueue()" aria-label="กรองประเภท Checklist" style="display:none; width:auto; margin:0; padding-right:32px !important;">
                <option value="">ทุกประเภท</option>
                <option value="INTERNSHIP">ฝึกงาน</option>
                <option value="COOP">สหกิจศึกษา</option>
              </select>
            </div>
            <p class="rq-intro" id="adv-q-intro"></p>
            <div class="rq-toast" id="adv-q-toast" role="status"></div>
            <div class="rq-list" id="adv-q-list"><div class="rq-empty">กำลังโหลด...</div></div>
          </div>
        </section>
      </div>

    <!-- Modal: ตั้งสถานะนิสิต (อาจารย์ที่ปรึกษา) -->
    <div id="batch-status-modal" style="display:none; position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; justify-content:center; align-items:center; backdrop-filter:blur(4px);">
      <div style="background:white; border-radius:20px; padding:24px 28px; width:440px; max-width:92%; box-shadow:0 20px 50px rgba(15,23,42,0.25);">
        <h3 style="font-size:17px; font-weight:700; margin-bottom:16px; color:#1E293B;">ตั้งสถานะนิสิต (อาจารย์ที่ปรึกษา)</h3>
        <div style="margin-bottom:12px;">
          <label style="font-size:13px; font-weight:600; color:#475569;">ประเภทสถานะ</label>
          <select id="batch-status-type" class="input-field" style="margin-top:4px;" onchange="onBatchTypeChange()">
            <option value="checklist">สถานะ Checklist</option>
            <option value="placement">สถานะอนุมัติที่ฝึกงาน</option>
          </select>
        </div>
        <div style="margin-bottom:12px;">
          <label style="font-size:13px; font-weight:600; color:#475569;">ค่าสถานะ</label>
          <select id="batch-status-select" class="input-field" style="margin-top:4px;">
            <option value="APPROVED">✓ อาจารย์รีวิวแล้ว (ผ่าน)</option>
            <option value="PENDING">☐ รอผล</option>
            <option value="REJECTED">✗ ไม่ผ่าน / ทำ checklist เพิ่ม</option>
          </select>
        </div>
        <div style="margin-bottom:16px;">
          <label style="font-size:13px; font-weight:600; color:#475569;">หมายเหตุ (ถ้ามี)</label>
          <input type="text" id="batch-status-note" class="input-field" placeholder="หมายเหตุ..." style="margin-top:4px;" />
        </div>
        <div style="display:flex; justify-content:flex-end; gap:8px;">
          <button class="btn btn-outline btn-sm" onclick="closeBatchStatusModal()">ยกเลิก</button>
          <button class="btn btn-primary btn-sm" onclick="submitAdvisorBatchStatus()">ยืนยัน</button>
        </div>
      </div>
    </div>

    <!-- Modal: เลือกรูปแบบการ Export Excel/CSV -->
    <div id="export-modal" style="display:none; position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; justify-content:center; align-items:center; backdrop-filter:blur(4px);">
      <div style="background:white; border-radius:20px; width:480px; max-width:92%; box-shadow:0 20px 50px rgba(15,23,42,0.25); overflow:hidden;">
        <div style="background:linear-gradient(135deg, #1E1B4B 0%, #4338CA 100%); padding:18px 24px; color:white; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="material-icons" style="font-size:22px;">file_download</span>
            <h3 style="font-size:16px; font-weight:700; margin:0;">ส่งออกข้อมูลนิสิต (Export CSV / Excel)</h3>
          </div>
          <button onclick="closeExportModal()" style="background:none; border:none; color:white; cursor:pointer; display:flex; align-items:center; opacity:0.85;">
            <span class="material-icons" style="font-size:20px;">close</span>
          </button>
        </div>

        <div style="padding:20px 24px;">
          <p style="font-size:13px; color:#475569; margin-bottom:14px; font-weight:500;">กรุณาเลือกขอบเขตข้อมูลนิสิตที่ต้องการส่งออก:</p>

          <div style="display:flex; flex-direction:column; gap:10px;">
            <label id="export-opt-filtered-label" style="display:flex; align-items:flex-start; gap:12px; padding:12px 14px; border:2px solid #4338CA; background:#EEF2FF; border-radius:12px; cursor:pointer; transition:all 0.15s;">
              <input type="radio" name="export-scope" value="filtered" id="export-scope-filtered" checked onchange="updateExportSummary()" style="margin-top:3px; width:16px; height:16px; accent-color:#4338CA; cursor:pointer;" />
              <div style="flex:1;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span style="font-size:13.5px; font-weight:700; color:#1E293B;">ตามตัวกรองปัจจุบัน (Filtered)</span>
                  <span id="export-count-filtered" style="font-size:11px; font-weight:700; background:#DBEAFE; color:#1D4ED8; padding:2px 8px; border-radius:999px;">0 รายการ</span>
                </div>
                <p style="font-size:12px; color:#64748B; margin:3px 0 0 0;">ส่งออกเฉพาะรายชื่อที่ตรงกับตัวกรอง ชั้นปี สถานะ หรือคำค้นหาปัจจุบัน</p>
              </div>
            </label>

            <label id="export-opt-selected-label" style="display:flex; align-items:flex-start; gap:12px; padding:12px 14px; border:2px solid #E2E8F0; background:#FFFFFF; border-radius:12px; cursor:pointer; transition:all 0.15s;">
              <input type="radio" name="export-scope" value="selected" id="export-scope-selected" onchange="updateExportSummary()" style="margin-top:3px; width:16px; height:16px; accent-color:#4338CA; cursor:pointer;" />
              <div style="flex:1;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span style="font-size:13.5px; font-weight:700; color:#1E293B;">เฉพาะนิสิตที่ติ๊กเลือก (Selected)</span>
                  <span id="export-count-selected" style="font-size:11px; font-weight:700; background:#F1F5F9; color:#475569; padding:2px 8px; border-radius:999px;">0 รายการ</span>
                </div>
                <p id="export-selected-desc" style="font-size:12px; color:#64748B; margin:3px 0 0 0;">ส่งออกเฉพาะรายชื่อที่คุณติ๊กถูกในช่อง Checkbox ของตาราง</p>
              </div>
            </label>

            <label id="export-opt-all-label" style="display:flex; align-items:flex-start; gap:12px; padding:12px 14px; border:2px solid #E2E8F0; background:#FFFFFF; border-radius:12px; cursor:pointer; transition:all 0.15s;">
              <input type="radio" name="export-scope" value="all" id="export-scope-all" onchange="updateExportSummary()" style="margin-top:3px; width:16px; height:16px; accent-color:#4338CA; cursor:pointer;" />
              <div style="flex:1;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span style="font-size:13.5px; font-weight:700; color:#1E293B;">นิสิตในความดูแลทั้งหมด (All Advisees)</span>
                  <span id="export-count-all" style="font-size:11px; font-weight:700; background:#F1F5F9; color:#475569; padding:2px 8px; border-radius:999px;">0 รายการ</span>
                </div>
                <p style="font-size:12px; color:#64748B; margin:3px 0 0 0;">ส่งออกข้อมูลนิสิตในที่ปรึกษาทั้งหมดโดยไม่สนใจตัวกรอง</p>
              </div>
            </label>
          </div>

          <div style="margin-top:14px; padding:10px 14px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; display:flex; align-items:center; gap:8px;">
            <span class="material-icons" style="font-size:18px; color:#4338CA;">info</span>
            <span id="export-summary-text" style="font-size:12px; color:#334155; font-weight:500;">เตรียมส่งออกข้อมูลนิสิต 0 รายการ</span>
          </div>
        </div>

        <div style="padding:14px 24px; background:#F8FAFC; border-top:1px solid #E2E8F0; display:flex; justify-content:flex-end; gap:8px;">
          <button class="btn btn-outline btn-sm" onclick="closeExportModal()" style="border-radius:10px;">ยกเลิก</button>
          <button id="btn-confirm-export" class="btn btn-primary btn-sm" onclick="confirmExport()" style="border-radius:10px; display:inline-flex; align-items:center; gap:6px; padding:8px 16px;">
            <span class="material-icons" style="font-size:16px;">download</span> ดาวน์โหลดไฟล์ CSV
          </button>
        </div>
      </div>
    </div>

      </main>
    </div>
  </div>
`;

export default function AdvisorDashboardPage() {
  return (
    <PageShell
      pageKey="dashboard_ที่ปรึกษา"
      title={PAGE_TITLE}
      styles={PAGE_STYLES}
      scripts={PAGE_SCRIPTS}
      bodyHtml={PAGE_BODY_HTML}
    />
  );
}
