"use client";

import React from "react";
import PageShell from "./PageShell";
import { TRAINING_CRITERIA_TEXT, trainingRulesDataScript } from "../../utils/trainingHours";
import { ictMajorsDataScript } from "../../utils/majors";
import { NOT_INTERNING_DETAIL_MAX, NOT_INTERNING_REASONS } from "../../utils/notInterning";

// ตัวเลือกเหตุผล "ยังไม่ไปฝึกงาน" — ต้นทางเดียวกับฝั่ง server (src/utils/notInterning.ts)
const NOT_INTERNING_OPTIONS_HTML = NOT_INTERNING_REASONS.map((r) => `<option value="${r.code}">${r.label}</option>`).join("");

const PAGE_TITLE = "ตรวจสอบข้อมูลและสถานะนิสิตรายบุคคล - คณะ ICT ม.พะเยา";
const PAGE_STYLES: string[] = [];
const PAGE_SCRIPTS: string[] = [
  "../components/header.js",
  "../components/training_rules.js",
  "../components/text_utils.js",
  "../components/training_view.js",
  "../components/acceptance_review.js",
  "../components/staff_fill.js",
  "../components/course_acceptance.js",
  "../api/admin_student_detail.js",
  "../api/cv_previews.js"
];

// ---------------------------------------------------------------------------
// โครงเดียวกับหน้า status-all: sidebar หมวดหมู่ชิดซ้าย + เนื้อหาแยกเป็นแผง (สลับด้วย ?tab=)
// สลับแผง/badge ของเมนูทำโดย admin_student_detail.ts (initDetailTabs / updateDetailNav)
// id ของ element ทุกตัวที่สคริปต์เติมข้อมูลยังเหมือนเดิม
// ---------------------------------------------------------------------------
function navButton(tab: string, icon: string, label: string, extraAttrs = ""): string {
  return `
          <button type="button" class="status-nav-item" data-tab="${tab}" aria-current="false"${extraAttrs}>
            <span class="material-icons status-nav-icon" aria-hidden="true">${icon}</span>
            <span class="status-nav-text">
              <span class="status-nav-label">${label}</span>
              <span class="status-nav-reason" data-nav-reason="${tab}" hidden></span>
            </span>
            <span class="status-nav-badge" data-nav-badge="${tab}" data-tone="muted">…</span>
          </button>`;
}

const SIDEBAR_HTML = `
      <aside class="status-all-sidebar" id="sd-sidebar" aria-label="เมนูหมวดหมู่ข้อมูลนิสิต">
        <div class="status-brand sd-brand">
          <div class="sd-brand-photo" aria-hidden="true">
            <img id="sd-side-photo" src="" alt="" hidden />
            <span class="material-icons" id="sd-side-photo-ph">person</span>
          </div>
          <div class="status-brand-text">
            <div class="status-brand-title" id="sd-side-name">กำลังโหลด...</div>
            <div class="status-brand-subtitle" id="sd-side-code">-</div>
            <div id="student-dropped-badge" style="display: none;">
              <span class="sd-chip sd-chip--bad"><span class="material-icons">person_off</span> นิสิตที่ดรอป</span>
            </div>
            <div id="student-not-interning-badge" style="display: none;">
              <span class="sd-chip sd-chip--warn"><span class="material-icons">event_busy</span> ยังไม่ไปฝึกงาน</span>
            </div>
          </div>
        </div>
        <div class="status-nav-heading">หมวดหมู่</div>
        <nav class="status-nav" id="sd-nav" aria-label="หมวดข้อมูลนิสิต">
          ${navButton("profile", "how_to_reg", "ข้อมูลส่วนตัวนิสิต")}
          ${navButton("training", "school", "ชั่วโมงการอบรม")}
          ${navButton("cv", "description", "Resume (CV)")}
          ${navButton("checklist", "fact_check", "สถานประกอบการ")}
          ${navButton("submission", "send", "สถานะการยื่น")}
          ${navButton("acceptance", "assignment_turned_in", "แบบตอบรับ")}
          ${navButton("coop", "handshake", "สหกิจศึกษา", " hidden")}
          ${navButton("summary", "summarize", "สรุปความพร้อม")}
        </nav>
        <!-- เจ้าหน้าที่กรอกแทนนิสิตที่เลยกำหนด (SCRUM-189) — แสดงเฉพาะบทบาทเจ้าหน้าที่ -->
        <button type="button" id="sd-staff-fill" onclick="window.openStaffFill(new URLSearchParams(location.search).get('id'))"
          style="display:none; align-items:center; justify-content:center; gap:8px; width:calc(100% - 28px); min-height:44px; margin:14px; box-sizing:border-box; border:1px solid #C7D2FE; border-radius:12px; background:#EEF2FF; color:#3730A3; font:inherit; font-size:14px; font-weight:700; cursor:pointer;">
          <span class="material-icons" style="font-size:20px;" aria-hidden="true">edit_note</span> กรอกแทนนิสิต
        </button>
        <div class="status-sidebar-note">
          <strong>ตรวจสอบรายบุคคล</strong>
          ป้ายสีส้มคือหมวดที่มีรายการรอตรวจ / รออนุมัติ
        </div>
      </aside>`;

// .sd-scale: ขยายสเกลทั้งหน้า ×1.1 (ซูม browser 100% ได้หน้าตาเท่าที่เคยเห็นตอนซูม 110%) — ดู main.css
const PAGE_BODY_HTML = `
${ictMajorsDataScript()}
${trainingRulesDataScript()}
<div class="sd-scale">
  <div id="header-placeholder"></div>

  <div class="status-all-shell sd-shell">
  ${SIDEBAR_HTML}
  <main class="main-content status-all-main">

    <div class="status-all-panels">

      <!-- ===== หมวด: ข้อมูลนิสิต ===== -->
      <div class="status-all-panel is-active" data-panel="profile">
        <section class="card">
          <div class="card-header">
            <span class="material-icons header-icon">person</span>
            <h2 class="card-title">ข้อมูลส่วนตัวนิสิต</h2>
            <div style="margin-left:auto; display:flex; align-items:center; gap:6px; flex-wrap:wrap;"><span class="srs-reg-lock-tag">🔒 ข้อมูลวิชาการจาก REG</span><span class="srs-editable-tag">👁 ดูอย่างเดียว</span></div>
          </div>
          <div class="card-body">
            <div class="student-profile-layout">
              <div class="student-profile-top-grid">
                <section class="student-profile-card student-profile-photo-card">
                  <h3 class="student-profile-card-title"><span class="material-icons">person</span> รูปประจำตัว</h3>
                  <div class="sd-photo">
                    <img id="student-photo" src="" alt="รูปประจำตัวนิสิต" style="display: none;" />
                    <span class="material-icons sd-photo-ph" aria-hidden="true">account_circle</span>
                  </div>
                </section>

                <section class="student-profile-card">
                  <h3 class="student-profile-card-title"><span class="material-icons">school</span> ข้อมูลการศึกษา / ทะเบียนประวัติ</h3>
                  <div class="student-profile-fields student-profile-education-fields">
                    <div class="student-profile-field">
                      <label for="d-nameTh">ชื่อ-สกุล (ไทย) <span class="student-profile-reg-badge">🔒 REG</span></label>
                      <input class="input-field" id="d-nameTh" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-nameEn">Name &amp; Surname (English) <span class="student-profile-reg-badge">🔒 REG</span></label>
                      <input class="input-field" id="d-nameEn" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-studentCode">รหัสนิสิต <span class="student-profile-reg-badge">🔒 REG</span></label>
                      <input class="input-field" id="d-studentCode" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-major">สาขา <span class="student-profile-reg-badge">🔒 REG</span></label>
                      <input class="input-field" id="d-major" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-curriculum">หลักสูตร <span class="student-profile-reg-badge">🔒 REG</span></label>
                      <input class="input-field" id="d-curriculum" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-faculty">คณะ <span class="student-profile-reg-badge">🔒 REG</span></label>
                      <input class="input-field" id="d-faculty" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-year">ชั้นปี <span class="student-profile-reg-badge">🔒 REG</span></label>
                      <input class="input-field" id="d-year" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-gpa">เกรดเฉลี่ยสะสม (GPAX) <span class="student-profile-reg-badge">🔒 REG</span></label>
                      <input class="input-field sd-gpa" id="d-gpa" readonly />
                    </div>
                    <!-- ตรวจสอบโครงสร้างหลักสูตร (UP23) ที่นิสิตตรวจเอง + อาจารย์ที่ปรึกษาอนุญาตเมื่อติดวิชา (SCRUM-159 / 160) · เติมโดย admin_student_detail.js -->
                    <div class="student-profile-field student-profile-field-full" id="d-up23">
                      <label>ตรวจสอบโครงสร้างหลักสูตร (UP23)</label>
                      <div id="d-up23-body" style="font-size:13px; color:#64748B;">กำลังโหลด…</div>
                    </div>
                    <!-- "แก้ไขข้อมูลที่ล็อกแล้ว x ครั้ง" (SCRUM-166) — แสดงเฉพาะนิสิตที่เคยแก้ · เติมโดย admin_student_detail.js -->
                    <div class="student-profile-field student-profile-field-full" id="d-profile-edit" style="display:none;"></div>
                    <div class="student-profile-field student-profile-field-full">
                      <label for="student-detail-email">Email (@up.ac.th) <span class="student-profile-reg-badge">🔒 REG</span></label>
                      <input class="input-field" id="student-detail-email" readonly />
                    </div>
                  </div>
                </section>
              </div>

              <div class="student-profile-middle-grid">
                <section class="student-profile-card">
                  <h3 class="student-profile-card-title"><span class="material-icons">person_outline</span> ข้อมูลการฝึกงาน</h3>
                  <div class="student-profile-fields">
                    <div class="student-profile-field">
                      <label for="student-detail-advisor">อาจารย์ที่ปรึกษา</label>
                      <input class="input-field" id="student-detail-advisor" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-student-status">สถานะนิสิต</label>
                      <input class="input-field" id="d-student-status" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-term">ภาคเรียน / ปีการศึกษาที่ออกฝึก</label>
                      <input class="input-field" id="d-term" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-internship-type">ประเภทการฝึก</label>
                      <input class="input-field" id="d-internship-type" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-internship-start">วันที่เริ่มฝึกงาน <span class="student-profile-reg-badge" title="เจ้าหน้าที่กำหนดตามรอบออกฝึก">🔒 ตามรอบ</span></label>
                      <input class="input-field" id="d-internship-start" placeholder="เจ้าหน้าที่ยังไม่กำหนด" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-internship-end">วันที่สิ้นสุดฝึกงาน <span class="student-profile-reg-badge" title="เจ้าหน้าที่กำหนดตามรอบออกฝึก">🔒 ตามรอบ</span></label>
                      <input class="input-field" id="d-internship-end" placeholder="เจ้าหน้าที่ยังไม่กำหนด" readonly />
                    </div>
                  </div>
                </section>
                <section class="student-profile-card">
                  <h3 class="student-profile-card-title"><span class="material-icons">link</span> ข้อมูลการติดต่อ</h3>
                  <div class="student-profile-fields">
                    <div class="student-profile-field">
                      <label for="d-phone">เบอร์โทรศัพท์ติดต่อ</label>
                      <input class="input-field" id="d-phone" readonly />
                    </div>
                    <div class="student-profile-field">
                      <label for="d-lineId">Internship Email (gmail.com)</label>
                      <input class="input-field" id="d-lineId" readonly />
                    </div>
                    <div class="student-profile-field student-profile-field-full">
                      <label for="d-facebook">Github</label>
                      <input class="input-field" id="d-facebook" readonly />
                    </div>
                  </div>
                </section>
              </div>

              <section class="student-profile-card student-profile-other-card">
                <h3 class="student-profile-card-title"><span class="material-icons">description</span> ข้อมูลผลงาน</h3>
                <div class="student-profile-field">
                  <label for="d-other">ข้อมูลเพิ่มเติม</label>
                  <textarea class="input-field student-profile-textarea" id="d-other" readonly placeholder="นิสิตยังไม่ได้กรอก"></textarea>
                  <div class="student-profile-links" id="d-other-links" hidden></div>
                </div>
              </section>
            </div>
          </div>
        </section>

        <!-- สถานะการออกฝึก: ยังไม่ไปฝึกงานรอบนี้ (BR-58) — อาจารย์ประจำวิชาตั้ง/ยกเลิก · บทบาทอื่นดูอย่างเดียว -->
        <section class="card" id="not-interning-section" style="display:none;">
          <div class="card-header">
            <span class="material-icons header-icon">event_busy</span>
            <h2 class="card-title" style="margin:0;">สถานะการออกฝึกรอบนี้</h2>
          </div>
          <div class="card-body" id="not-interning-body"></div>
        </section>

        <!-- รุ่น / รอบออกฝึก / สถานะตกค้าง (RETEST) -->
        <section class="card" id="internship-cohort-section" style="display:none;">
          <div class="card-header">
            <span class="material-icons header-icon">event_note</span>
            <h2 class="card-title" style="margin:0;">รุ่น &amp; รอบออกฝึก</h2>
          </div>
          <div class="card-body" id="internship-cohort-body"></div>
        </section>

        <!-- ประวัติการฝึกงานรอบที่ 1 (กรณีฝึกงานรอบที่ 2 - SCRUM-73) -->
        <section class="card" id="admin-round-history-section" style="display:none;">
          <div class="card-header" style="background: linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%);">
            <span class="material-icons header-icon" style="color:#DDD6FE;">folder_shared</span>
            <div class="flex-1 flex items-center justify-between">
              <h2 class="card-title" style="margin:0;">ประวัติการฝึกงานรอบที่ 1 (ข้อมูลที่พับเก็บไว้)</h2>
              <span id="admin-r1-term-badge" class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/20 text-white border border-white/30">รอบที่ 1</span>
            </div>
          </div>
          <div class="card-body">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div class="bg-gray-50 p-4 rounded-xl border border-gray-200">
                <h4 class="text-xs font-bold text-gray-800 flex items-center gap-1.5 mb-2.5">
                  <span class="material-icons text-indigo-600 text-sm">apartment</span>
                  สถานประกอบการรอบที่ 1
                </h4>
                <div class="space-y-1.5 text-xs">
                  <div class="flex"><span class="w-28 text-gray-500 shrink-0">ชื่อบริษัท:</span><span id="admin-r1-comp-name" class="font-bold text-gray-800">-</span></div>
                  <div class="flex"><span class="w-28 text-gray-500 shrink-0">ตำแหน่ง:</span><span id="admin-r1-comp-pos" class="font-medium text-gray-800">-</span></div>
                  <div class="flex"><span class="w-28 text-gray-500 shrink-0">ที่อยู่/จังหวัด:</span><span id="admin-r1-comp-addr" class="text-gray-700">-</span></div>
                  <div class="flex"><span class="w-28 text-gray-500 shrink-0">ติดต่อ:</span><span id="admin-r1-comp-contact" class="text-gray-700">-</span></div>
                </div>
              </div>
              <div class="bg-gray-50 p-4 rounded-xl border border-gray-200">
                <h4 class="text-xs font-bold text-gray-800 flex items-center gap-1.5 mb-2.5">
                  <span class="material-icons text-emerald-600 text-sm">verified</span>
                  เอกสาร &amp; การอนุมัติรอบที่ 1
                </h4>
                <div class="space-y-1.5 text-xs">
                  <div class="flex items-center"><span class="w-28 text-gray-500 shrink-0">สถานะ Checklist:</span><span id="admin-r1-checklist-badge" class="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">ผ่านครบทุกขั้นตอน</span></div>
                  <div class="flex"><span class="w-28 text-gray-500 shrink-0">แบบตอบรับ:</span><span id="admin-r1-acceptance-info" class="text-gray-700">-</span></div>
                  <div class="pt-1.5 border-t border-gray-200">
                    <span class="text-gray-500 block mb-1">หนังสือราชการ / เอกสารรอบ 1:</span>
                    <div id="admin-r1-docs-list" class="space-y-1">
                      <span class="text-gray-400 italic">ไม่มีไฟล์แนบ</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div class="mt-3 p-3 bg-purple-50 rounded-xl border border-purple-100 flex items-center gap-2 text-xs text-purple-900">
              <span class="material-icons text-purple-600 text-base">info</span>
              <span>นิสิตกำลังดำเนินการใน <strong>รอบที่ 2</strong> โดยชั่วโมงอบรม Soft/Hard skills จากรอบแรกได้รับการรับรองและคงอยู่ต่อเนื่อง 100%</span>
            </div>
          </div>
        </section>
      </div>

      <!-- ===== หมวด: ชั่วโมงการอบรม ===== -->
      <div class="status-all-panel" data-panel="training">
        <section class="card">
          <div class="card-header" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
            <div style="display:flex; align-items:center; gap:10px;">
              <span class="material-icons header-icon">school</span>
              <div>
                <h2 class="card-title" style="margin:0;">ชั่วโมงการอบรม &amp; กิจกรรมเตรียมความพร้อม</h2>
                <p style="margin:2px 0 0 0; font-size:11.5px; color:#E0E7FF;">เกณฑ์ผ่านก่อนออกฝึกงาน: ${TRAINING_CRITERIA_TEXT}</p>
              </div>
            </div>
          </div>
          <div class="card-body">
            <!-- การ์ดสรุปชั่วโมง (เติมโดย admin_student_detail.ts) -->
            <div class="sd-hours" id="sd-hours"></div>

            <!-- ค้นหา / ตัวกรอง (แบบเดียวกับหน้านิสิต) -->
            <div class="trn-filters" role="search">
              <label class="trn-search">
                <span class="material-icons" aria-hidden="true">search</span>
                <input type="search" id="sd-trn-search" placeholder="ค้นหากิจกรรม หรือชื่อ Certificate..." aria-label="ค้นหาชื่อกิจกรรม" oninput="onAdminTrainingFilterChange()" />
              </label>
              <select id="sd-trn-type" class="trn-select" aria-label="ประเภท" onchange="onAdminTrainingFilterChange()">
                <option value="">ประเภท: ทั้งหมด</option>
                <option value="SOFT">Soft skill</option>
                <option value="HARD">Hard skill</option>
                <option value="FACULTY_HARD">Soft skill ของคณะ</option>
              </select>
              <select id="sd-trn-source" class="trn-select" aria-label="แหล่งที่มา" onchange="onAdminTrainingFilterChange()">
                <option value="">แหล่งที่มา: ทั้งหมด</option>
                <option value="CHECKIN">Check-in หน้างาน</option>
                <option value="UPLOAD">อัปโหลดเอง</option>
                <option value="IMPORT">นำเข้าโดยคณะ/อาจารย์</option>
              </select>
              <select id="sd-trn-status" class="trn-select" aria-label="สถานะ" onchange="onAdminTrainingFilterChange()">
                <option value="">สถานะ: ทั้งหมด</option>
                <option value="APPROVED">ผ่าน</option>
                <option value="PENDING">รอตรวจ</option>
                <option value="REJECTED">ไม่ผ่าน</option>
              </select>
            </div>

            <!-- ตารางแบบเดียวกับหน้าชั่วโมงอบรมของนิสิต (src/client/components/training_view.ts) -->
            <div class="trn-table-card">
              <div class="trn-table-wrap">
                <table class="trn-table">
                  <thead>
                    <tr>
                      <th class="trn-col-no">ลำดับ</th>
                      <th>ชื่อกิจกรรม / Certificate</th>
                      <th class="trn-col-type">ประเภท</th>
                      <th class="trn-col-hours">ชั่วโมง</th>
                      <th class="trn-col-source">แหล่งที่มา</th>
                      <th class="trn-col-status" id="training-status-col-header">สถานะ</th>
                      <th class="trn-col-actions">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody id="admin-trainings-tbody">
                    <tr><td colspan="7" class="trn-loading">กำลังโหลด...</td></tr>
                  </tbody>
                </table>
              </div>
              <div class="trn-foot" id="sd-trainings-pagination"></div>
            </div>
          </div>
        </section>
      </div>

      <!-- ===== หมวด: Resume (CV) ===== -->
      <div class="status-all-panel" data-panel="cv">
        <section class="card">
          <div class="card-header">
            <span class="material-icons header-icon">description</span>
            <h2 class="card-title">Resume (CV) <span style="font-size:12px; color:#E0E7FF; font-weight:normal;">อาจารย์คอมเมนต์ได้ — ไม่มีการอนุมัติ</span></h2>
          </div>
          <div class="card-body" id="admin-cv-section">
            <p class="text-gray-400 text-center py-4">กำลังโหลด...</p>
          </div>
        </section>
      </div>

      <!-- ===== หมวด: Checklist สถานประกอบการ ===== -->
      <div class="status-all-panel" data-panel="checklist">
        <!-- นิสิตเส้นทางสหกิจ: ซ่อนส่วนของเส้นทาง Checklist แล้วแสดงแถบนี้แทน (applyStudentPathLayout) -->
        <div id="coop-path-note" class="sd-note sd-note--coop" role="note" style="display:none;">
          <span class="material-icons" aria-hidden="true">work_history</span>
          <div><strong>นิสิตเลือกเส้นทางสหกิจศึกษา</strong> — ไม่ใช้ Checklist / ผลสัมภาษณ์ / แบบตอบรับ · ดูสถานะได้ที่หมวด "สหกิจศึกษา"</div>
        </div>

        <!-- ประวัติที่เจ้าหน้าที่กรอกแทนนิสิต (SCRUM-189) — แสดงเมื่อมีประวัติ -->
        <div id="sd-staff-fill-log" style="display:none; margin-bottom:16px; padding:14px 18px; background:#FFFBEB; border:1px solid #FCD34D; border-radius:14px; color:#78350F; font-size:14px; line-height:1.6;"></div>

        <!-- สถานประกอบการที่ยื่นขอฝึกงาน (การ์ดหน้าตาเดียวกับหมวดสถานประกอบการหน้านิสิต) -->
        <section class="card" id="admin-placement-section" style="display:none;">
          <div class="card-header">
            <span class="material-icons header-icon">how_to_reg</span>
            <h2 class="card-title">สถานประกอบการ</h2>
          </div>
          <div class="card-body ckl-body" id="admin-placement-body">
            <p class="text-gray-400 text-center py-4">กำลังโหลด...</p>
          </div>
        </section>


        <!-- Modal: ดูตัวอย่าง Checklist -->
        <div id="checklist-modal" style="display:none; position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; justify-content:center; align-items:center; backdrop-filter:blur(4px);">
          <div style="background:white; border-radius:20px; padding:24px 28px; width:740px; max-width:92%; max-height:85vh; overflow-y:auto; box-shadow:0 25px 60px rgba(15,23,42,0.3);">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
              <h3 style="font-size:18px; font-weight:700; color:#1E293B;" id="checklist-modal-title">Checklist</h3>
              <button onclick="closeChecklistModal()" style="background:none; border:none; cursor:pointer;" aria-label="ปิด">
                <span class="material-icons" style="color:#94A3B8;">close</span>
              </button>
            </div>
            <div id="checklist-modal-body">
              <p class="text-gray-400 text-center py-4">กำลังโหลด...</p>
            </div>
          </div>
        </div>
      </div>

      <!-- ===== หมวด: สถานะการยื่น / สัมภาษณ์ ===== -->
      <div class="status-all-panel" data-panel="submission">
        <section class="card" id="admin-submissions-section">
          <div class="card-header">
            <span class="material-icons header-icon">send</span>
            <h2 class="card-title">สถานะการสมัครและผลสัมภาษณ์ <span style="font-size:12px; color:#E0E7FF; font-weight:normal;">(นิสิตเป็นผู้รายงานผล)</span></h2>
          </div>
          <!-- หน้าตาเดียวกับแท็บ "สถานะการยื่น" ของนิสิต (คลาส .sub-* ใน main.css) แต่ดูอย่างเดียว — renderSubmissions ใน admin_student_detail.ts -->
          <div class="card-body sub-body">
            <div class="sub-stats">
              <div class="sub-stat">
                <div>
                  <p class="sub-stat-label">ยื่นทั้งหมด</p>
                  <p class="sub-stat-value"><span class="sub-stat-num sub-stat-num--blue" id="adm-sub-stat-total">0</span> <span class="sub-stat-unit">แห่ง</span></p>
                </div>
                <span class="sub-stat-icon sub-stat-icon--blue"><span class="material-icons">inventory_2</span></span>
              </div>
              <div class="sub-stat">
                <div>
                  <p class="sub-stat-label">ไม่ผ่าน</p>
                  <p class="sub-stat-value"><span class="sub-stat-num sub-stat-num--red" id="adm-sub-stat-failed">0</span> <span class="sub-stat-unit">แห่ง</span></p>
                </div>
                <span class="sub-stat-icon sub-stat-icon--red"><span class="material-icons">cancel</span></span>
              </div>
              <div class="sub-stat">
                <div>
                  <p class="sub-stat-label">ผ่านแล้ว</p>
                  <p class="sub-stat-value"><span class="sub-stat-num sub-stat-num--green" id="adm-sub-stat-passed">0</span> <span class="sub-stat-unit">แห่ง</span></p>
                </div>
                <span class="sub-stat-icon sub-stat-icon--green"><span class="material-icons">check_circle</span></span>
              </div>
              <div class="sub-stat">
                <div class="sub-stat-next">
                  <p class="sub-stat-label">สัมภาษณ์ครั้งถัดไป <span class="sub-stat-badge" id="adm-sub-stat-next-badge" hidden></span></p>
                  <p class="sub-stat-value sub-stat-value--date"><span class="sub-stat-date" id="adm-sub-stat-next-date">—</span> <span class="sub-stat-time" id="adm-sub-stat-next-time"></span></p>
                </div>
                <span class="sub-stat-icon sub-stat-icon--blue"><span class="material-icons">event</span></span>
              </div>
            </div>
            <div class="sub-panel">
              <div class="sub-panel-head">
                <div>
                  <h3 class="sub-panel-title">รายการสถานประกอบการที่ยื่นสมัคร</h3>
                  <p class="sub-panel-desc">บริษัทที่ผ่านการอนุมัติ Checklist · นิสิตเป็นผู้อัปเดตสถานะและวันนัดสัมภาษณ์ (ดูอย่างเดียว)</p>
                </div>
                <span class="sub-panel-count" id="adm-sub-count-text"></span>
              </div>
              <div class="sub-table-wrap">
                <table class="sub-table">
                  <thead>
                    <tr>
                      <th class="sub-col-no">ลำดับ</th>
                      <th>บริษัท</th>
                      <th class="sub-col-status">สถานะ</th>
                      <th class="sub-col-date">วันสัมภาษณ์</th>
                      <th>หมายเหตุ</th>
                    </tr>
                  </thead>
                  <tbody id="admin-submissions-tbody">
                    <tr><td colspan="5" class="sub-empty">กำลังโหลด...</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- ===== หมวด: แบบตอบรับ & ที่ฝึกงาน ===== -->
      <div class="status-all-panel" data-panel="acceptance">
        <!-- ตรวจสอบเอกสารแบบตอบรับจากสถานประกอบการ (Acceptance Form Review) -->
        <section class="card" id="admin-acceptance-section">
          <div class="card-header">
            <span class="material-icons header-icon">assignment_turned_in</span>
            <h2 class="card-title">แบบตอบรับจากสถานประกอบการ &amp; การอนุมัติ</h2>
          </div>
          <div class="card-body" id="admin-acceptance-body">
            <p class="text-gray-400 text-center py-4">กำลังโหลด...</p>
          </div>
        </section>      </div>

      <!-- ===== หมวด: สหกิจศึกษา (อ่านอย่างเดียว) ===== -->
      <div class="status-all-panel" data-panel="coop">
        <section class="card" id="student-coop-section" style="display:none;">
          <div class="card-header">
            <span class="material-icons header-icon">handshake</span>
            <h2 class="card-title" style="margin:0;">สหกิจศึกษา</h2>
          </div>
          <div class="card-body" id="student-coop-body"></div>
        </section>
      </div>

      <!-- ===== หมวด: สรุปความพร้อม ===== -->
      <div class="status-all-panel" data-panel="summary">
        <section class="card">
          <div class="card-header">
            <span class="material-icons header-icon">summarize</span>
            <h2 class="card-title">สรุปความพร้อมและสถานะเอกสาร</h2>
          </div>
          <div class="card-body" id="admin-summary-body">
            <p class="text-gray-400 text-center py-4">กำลังโหลด...</p>
          </div>
        </section>
      </div>

    </div>
  </main>
  </div>
</div>

  <!-- CV Modal: ดูไฟล์ CV เต็มจอ (แบบเดียวกับหน้านิสิต) — อยู่นอก .sd-scale จึงไม่ถูกขยายตาม -->
  <div id="admin-cv-modal" class="sd-cv-modal" role="dialog" aria-modal="true" aria-label="ไฟล์ CV" hidden onclick="closeAdminCvModal()">
    <div class="sd-cv-modal-box" onclick="event.stopPropagation();">
      <img id="admin-cv-modal-img" src="" alt="ไฟล์ CV" hidden />
      <iframe id="admin-cv-modal-pdf" src="" title="ไฟล์ CV" hidden></iframe>
      <div class="sd-cv-modal-tools">
        <a id="admin-cv-modal-open" href="#" target="_blank" rel="noopener noreferrer" title="เปิดไฟล์ต้นฉบับในแท็บใหม่" aria-label="เปิดไฟล์ต้นฉบับในแท็บใหม่"><span class="material-icons">open_in_new</span></a>
        <button type="button" onclick="closeAdminCvModal()" aria-label="ปิด"><span class="material-icons">close</span></button>
      </div>
    </div>
  </div>

  <!-- Modal: ตั้งสถานะ "ยังไม่ไปฝึกงาน" (BR-58) — เฉพาะอาจารย์ประจำวิชา · เปิด/ปิดด้วย style.display -->
  <div id="not-interning-modal" role="dialog" aria-modal="true" aria-labelledby="ni-modal-title" style="display:none; position:fixed; inset:0; z-index:60; background:rgba(15,23,42,0.45); align-items:center; justify-content:center; padding:16px;" onclick="closeNotInterningModal()">
    <div style="width:100%; max-width:460px; background:#FFFFFF; border-radius:14px; box-shadow:0 20px 50px rgba(15,23,42,0.25); padding:20px;" onclick="event.stopPropagation();">
      <h3 id="ni-modal-title" style="margin:0; font-size:17px; font-weight:800; color:#1E293B;">ตั้งเป็น "ยังไม่ไปฝึกงาน" รอบนี้</h3>
      <div id="ni-modal-student" style="margin-top:4px; font-size:13px; color:#64748B;"></div>

      <label for="ni-reason-code" style="display:block; margin-top:16px; font-size:13px; font-weight:700; color:#334155;">เหตุผล <span style="color:#DC2626;">*</span></label>
      <select id="ni-reason-code" class="input-field" style="width:100%; margin-top:6px;" onchange="updateNiDetailHint()">
        <option value="">— เลือกเหตุผล —</option>
        ${NOT_INTERNING_OPTIONS_HTML}
      </select>

      <label for="ni-reason-detail" style="display:block; margin-top:12px; font-size:13px; font-weight:700; color:#334155;">รายละเอียด <span style="color:#DC2626;">*</span> <span id="ni-detail-hint" style="font-weight:600; color:#94A3B8;"></span></label>
      <textarea id="ni-reason-detail" class="input-field" required aria-required="true" rows="3" maxlength="${NOT_INTERNING_DETAIL_MAX}" placeholder="เช่น วิชาที่ต้องลงเรียนซ้ำ / แผนการฝึกใหม่" style="width:100%; margin-top:6px; resize:vertical;"></textarea>

      <div style="margin-top:12px; padding:10px 12px; background:#FFF7ED; border:1px solid #FED7AA; border-radius:10px; font-size:12px; color:#9A3412; line-height:1.55;">
        ระหว่างสถานะนี้ นิสิตยื่น Checklist และสมัครสหกิจไม่ได้ แต่ยังสะสมชั่วโมงอบรมและแก้ CV ได้ · นิสิตและอาจารย์ที่ปรึกษาจะได้รับแจ้งเตือน · ปิดรุ่นแล้วระบบตั้งเป็น "ตกค้าง" ให้อัตโนมัติ
      </div>
      <div id="ni-modal-error" style="display:none; margin-top:10px; font-size:12.5px; font-weight:600; color:#B91C1C;"></div>

      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" onclick="closeNotInterningModal()" style="border:1px solid #CBD5E1; background:#FFFFFF; color:#334155; border-radius:8px; padding:8px 14px; font-size:13px; font-weight:700; cursor:pointer;">ยกเลิก</button>
        <button type="button" id="ni-save-btn" onclick="saveNotInterning()" style="border:none; background:#C2410C; color:#FFFFFF; border-radius:8px; padding:8px 14px; font-size:13px; font-weight:700; cursor:pointer;">บันทึก</button>
      </div>
    </div>
  </div>
`;

export default function AdminStudentDetailPage() {
  return (
    <PageShell
      pageKey="admin_student_detail"
      title={PAGE_TITLE}
      styles={PAGE_STYLES}
      scripts={PAGE_SCRIPTS}
      bodyHtml={PAGE_BODY_HTML}
    />
  );
}
