"use client";

import React from "react";
import PageShell from "./PageShell";
import { roleSidebarCss } from "./sidebarStyles";
import { notificationSideNavHtml, notificationSideNavSig } from "./notificationsSideNav";

// หน้า "ปฏิทินฝึกงาน" (/calendar) ใช้ร่วมทุกบทบาท (SCRUM-181) + คู่มือเตรียมฝึกงาน (SCRUM-187)
// ทุกคนเห็นปฏิทินเดียวกัน · ปุ่มแก้ (.cal-edit) แสดงเฉพาะเจ้าหน้าที่ — API ตรวจสิทธิ์ซ้ำ (src/api/calendarRoutes.ts)
// สคริปต์: src/client/api/calendar_page.ts · แถบเมนูซ้ายชุดเดียวกับหน้าการแจ้งเตือน (นิสิตใช้เมนูบน)
const PAGE_TITLE = "ปฏิทินฝึกงาน - คณะ ICT ม.พะเยา";
const PAGE_STYLES: string[] = [`
  .cal { --cal-ink:#0F172A; --cal-muted:#5B6678; --cal-line:#E2E8F0; --cal-brand:#3730A3; }
  .cal [hidden] { display:none !important; }
  #cal-shell .role-main.cal > * { max-width:1240px; margin-left:auto; margin-right:auto; }
  .cal-head { display:flex; align-items:center; justify-content:space-between; gap:16px 24px; flex-wrap:wrap; padding:20px 24px; margin-bottom:14px; border-radius:18px; color:#fff;
    background:linear-gradient(120deg, #1E1B4B 0%, #3730A3 60%, #1541D2 100%); }
  .cal-head h1 { margin:0; font-size:22px; font-weight:800; }
  .cal-head p { margin:4px 0 0; font-size:14px; color:#E0E7FF; }
  .cal-head-tools { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .cal-select, .cal-input { height:42px; border:1px solid #CBD5E1; border-radius:10px; background-color:#fff; color:var(--cal-ink); font:inherit; font-size:14px; padding:0 12px; box-sizing:border-box; }
  .cal-select { padding-right:36px; appearance:none; cursor:pointer;
    background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='%2364748B'%3E%3Cpath d='M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z'/%3E%3C/svg%3E");
    background-repeat:no-repeat; background-position:right 10px center; }
  .cal-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height:42px; padding:0 16px; border:1px solid #C7D2FE; border-radius:10px; background:#fff; color:var(--cal-brand); font:inherit; font-size:14px; font-weight:700; text-decoration:none; cursor:pointer; white-space:nowrap; }
  .cal-btn:hover { background:#EEF2FF; }
  .cal-btn--main { border-color:var(--cal-brand); background:var(--cal-brand); color:#fff; }
  .cal-btn--main:hover { background:#312E81; }
  .cal-btn--danger { border-color:#FECACA; color:#B91C1C; }
  .cal-btn--danger:hover { background:#FEF2F2; }
  .cal-btn:disabled { opacity:.5; cursor:not-allowed; }
  .cal-btn .material-icons { font-size:19px; }
  .cal :is(.cal-btn, .cal-select, .cal-input, .cal-chip, .cal-icon):focus-visible { outline:3px solid #A5B4FC; outline-offset:2px; }

  .cal-next { display:flex; align-items:center; gap:14px; flex-wrap:wrap; padding:14px 20px; margin-bottom:14px; border:1px solid #C7D2FE; border-radius:14px; background:#EEF2FF; color:#1E1B4B; }
  .cal-next .material-icons { color:var(--cal-brand); }
  .cal-next-main { flex:1 1 260px; min-width:0; font-size:15px; }
  .cal-next-main small { display:block; color:#4B5563; font-size:13px; }
  .cal-days { font-weight:800; color:var(--cal-brand); white-space:nowrap; }
  .cal-warn { padding:12px 18px; margin-bottom:14px; border:1px solid #FCD34D; border-radius:14px; background:#FFFBEB; color:#78350F; font-size:14px; line-height:1.6; }
  .cal-warn ul { margin:4px 0; padding-left:20px; }
  .cal-warn a { color:#92400E; font-weight:700; }

  .cal-bar { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:12px; }
  .cal-chips, .cal-edit-tools { display:flex; gap:8px; flex-wrap:wrap; }
  .cal-chip { min-height:36px; padding:0 14px; border:1px solid var(--cal-line); border-radius:999px; background:#fff; color:#475569; font:inherit; font-size:13.5px; font-weight:700; cursor:pointer; }
  .cal-chip[aria-pressed="true"] { border-color:var(--cal-brand); background:#EEF2FF; color:var(--cal-brand); }

  .cal-card { background:#fff; border:1px solid var(--cal-line); border-radius:16px; overflow:hidden; }
  .cal-table { width:100%; border-collapse:collapse; font-size:14.5px; color:var(--cal-ink); }
  .cal-table th { padding:12px 16px; background:#F8FAFC; border-bottom:1px solid var(--cal-line); color:#334155; font-size:13.5px; font-weight:700; text-align:left; }
  .cal-table td { padding:13px 16px; border-bottom:1px solid #F1F5F9; vertical-align:top; line-height:1.55; }
  .cal-table tr:last-child td { border-bottom:0; }
  .cal-month td { padding:9px 16px; background:#F1F5F9; color:#334155; font-size:13.5px; font-weight:800; }
  .cal-date { width:190px; font-weight:700; white-space:nowrap; }
  .cal-date small { display:block; font-weight:500; color:var(--cal-muted); font-size:12.5px; }
  .cal-title { font-weight:600; overflow-wrap:anywhere; }
  .cal-sub { display:block; margin-top:2px; color:var(--cal-muted); font-size:13px; font-weight:400; }
  .cal-owner { display:inline-block; margin:0 4px 4px 0; padding:2px 10px; border-radius:8px; font-size:13px; font-weight:700; white-space:nowrap; }
  .cal-owner--STUDENT { background:#DBEAFE; color:#1E40AF; }
  .cal-owner--TEACHER { background:#EDE9FE; color:#5B21B6; }
  .cal-owner--STAFF { background:#FEF3C7; color:#92400E; }
  .cal-owner--COMPANY { background:#E2E8F0; color:#334155; }
  .cal-row--key td { background:#ECFDF5; }
  .cal-row--late .cal-date, .cal-row--late .cal-title { color:#B91C1C; }
  .cal-row--past td { color:#64748B; }
  .cal-row--past :is(.cal-date, .cal-title) { color:#64748B; font-weight:500; }
  .cal-row--past .cal-owner { background:#F1F5F9; color:#64748B; }
  .cal-state { display:inline-block; margin-left:8px; padding:1px 9px; border-radius:999px; background:#E0E7FF; color:#3730A3; font-size:12.5px; font-weight:700; white-space:nowrap; }
  .cal-state--now { background:#DCFCE7; color:#166534; }
  .cal-state--past { background:#F1F5F9; color:#64748B; }
  .cal-today td { padding:6px 16px; background:#3730A3; color:#fff; font-size:13px; font-weight:700; }
  .cal-act { width:96px; white-space:nowrap; text-align:right; }
  .cal-icon { display:inline-grid; place-items:center; width:36px; height:36px; border:0; border-radius:8px; background:transparent; color:#475569; cursor:pointer; }
  .cal-icon:hover { background:#EEF2FF; color:var(--cal-brand); }
  .cal-icon .material-icons { font-size:20px; }
  .cal-fold { display:flex; align-items:center; justify-content:center; gap:6px; width:100%; min-height:44px; border:0; border-bottom:1px solid var(--cal-line); background:#fff; color:var(--cal-brand); font:inherit; font-size:14px; font-weight:700; cursor:pointer; }
  .cal-fold:hover { background:#F8FAFC; }
  .cal-fold .material-icons { font-size:20px; }
  @media screen { .cal-main-table .cal-folded { display:none; } }
  .cal-empty { padding:48px 20px; text-align:center; color:var(--cal-muted); font-size:14.5px; }
  .cal-foot { margin:12px 4px 0; color:var(--cal-muted); font-size:13px; }

  .cal-dialog { width:min(560px, calc(100vw - 32px)); max-height:88vh; margin:auto; padding:0; border:0; border-radius:18px; box-shadow:0 24px 60px rgba(15,23,42,.3); color:#0F172A; }
  .cal-dialog--wide { width:min(860px, calc(100vw - 32px)); }
  .cal-dialog::backdrop { background:rgba(15,23,42,.55); }
  .cal-dialog form { display:flex; flex-direction:column; gap:14px; padding:22px 24px; }
  .cal-dialog h2 { margin:0; font-size:18px; font-weight:800; color:#1E1B4B; }
  .cal-field { display:flex; flex-direction:column; gap:6px; min-width:0; font-size:13.5px; font-weight:700; color:#334155; }
  .cal-field .cal-input, .cal-field .cal-select { width:100%; font-weight:400; }
  .cal-field input[type="file"] { font:inherit; font-size:14px; font-weight:400; }
  .cal-field input[type="file"]::file-selector-button { height:42px; margin-right:12px; padding:0 14px; border:1px solid #C7D2FE; border-radius:10px; background:#fff; color:var(--cal-brand); font:inherit; font-weight:700; cursor:pointer; }
  .cal-row2 { display:grid; grid-template-columns:repeat(auto-fit, minmax(190px, 1fr)); gap:12px; }
  .cal-checks { display:flex; flex-wrap:wrap; gap:8px 18px; font-size:14px; font-weight:500; }
  .cal-checks label { display:inline-flex; align-items:center; gap:7px; cursor:pointer; }
  .cal-checks input { width:17px; height:17px; }
  .cal-dialog-foot { display:flex; justify-content:flex-end; gap:10px; flex-wrap:wrap; }
  .cal-help { margin:0; color:#5B6678; font-size:13.5px; font-weight:400; line-height:1.6; }
  .cal-error { margin:0; padding:9px 14px; border-radius:10px; background:#FEF2F2; color:#B91C1C; font-size:13.5px; }
  .cal-preview { max-height:42vh; overflow:auto; border:1px solid #E2E8F0; border-radius:12px; }
  .cal-preview .cal-table { font-size:13.5px; }
  .cal-preview .cal-table :is(th, td) { padding:8px 12px; }
  .cal-preview .cal-dup td { color:#94A3B8; }

  @media (max-width: 720px) {
    .cal-head { padding:18px; }
    .cal-head-tools, .cal-head-tools > * { flex:1 1 auto; }
    .cal-main-table thead { display:none; }
    .cal-main-table, .cal-main-table tbody, .cal-main-table tr, .cal-main-table td { display:block; width:auto; }
    .cal-main-table td { padding:0 16px; border:0; }
    .cal-main-table tr { padding:12px 0; border-bottom:1px solid #F1F5F9; }
    .cal-main-table :is(.cal-month, .cal-today) { padding:0; }
    .cal-main-table :is(.cal-month, .cal-today) td { padding:8px 16px; }
    .cal-main-table .cal-date small { display:inline; margin-left:6px; }
    .cal-main-table .cal-row--key { background:#ECFDF5; }
    .cal-main-table .cal-act { text-align:left; }
    .cal-main-table td:empty { display:none; }
  }

  @page { size:A4; margin:14mm; }
  @media print {
    #header-placeholder, #cal-sidebar, .cal-noprint, .cal-act, .cal-today, [class*="ict-ntf"], [id^="ict-ntf"], .side-toggle, .side-resizer { display:none !important; }
    body, #cal-shell, #cal-shell .role-layout, #cal-shell .role-main { background:#fff !important; }
    #cal-shell .role-layout { display:block !important; }
    .cal, #cal-shell .role-main.cal { margin:0 !important; padding:0 !important; max-width:none !important; }
    .cal-head { padding:0 0 8px; background:none; color:#000; border-radius:0; }
    .cal-head p { color:#000; }
    .cal-card { border:0; border-radius:0; overflow:visible; }
    .cal-table { font-size:11pt; }
    .cal-table :is(th, td), .cal-table tr:last-child td { padding:5px 8px; border:1px solid #94A3B8; color:#000; }
    .cal-row--past td, .cal-row--past :is(.cal-date, .cal-title) { color:#000; }
    .cal-table tr { break-inside:avoid; }
    .cal-table thead { display:table-header-group; }
    .cal-state { display:none; }
    .cal-owner { padding:0; background:none !important; color:#000 !important; font-weight:500; }
    .cal-date { width:145px; white-space:normal; }
    .cal-owner { font-size:inherit; }
    .cal-table .cal-month td, .cal-row--key td { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  }
`, roleSidebarCss("#cal-shell")];
const PAGE_SCRIPTS: string[] = [
  "../components/header.js",
  "../components/sidebar_toggle.js",
  "../components/shared_side_nav.js",
  "../api/calendar_page.js"
];

const icon = (name: string) => `<span class="material-icons" aria-hidden="true">${name}</span>`;

export const calendarBodyHtml = ({ user }: { user: any | null }) => {
  const nav = user ? notificationSideNavHtml(user, "/calendar") : null;
  const sig = user ? notificationSideNavSig(user) : "";
  return `
  <div id="header-placeholder"></div>

  <div id="cal-shell">
  <div class="role-layout${nav ? "" : " no-sidebar"}" id="cal-layout"${nav ? " data-side-collapsible" : ""}>
  <aside class="role-sidebar" id="cal-sidebar" aria-label="เมนูหลัก" data-nav-sig="${sig.replace(/"/g, "&quot;")}">${nav || ""}</aside>
  <main class="main-content cal${nav ? " role-main" : ""}" id="cal-main">
    <section class="cal-head" aria-labelledby="cal-h1">
      <div>
        <h1 id="cal-h1">ปฏิทินฝึกงาน</h1>
        <p id="cal-subtitle">กำหนดการฝึกงานและสหกิจศึกษาของคณะ</p>
      </div>
      <div class="cal-head-tools cal-noprint">
        <select id="cal-term" class="cal-select" aria-label="เทอมที่ออกฝึก"></select>
        <a id="cal-guide-link" class="cal-btn" target="_blank" rel="noopener noreferrer" hidden>${icon("menu_book")}คู่มือเตรียมฝึกงาน</a>
        <button type="button" id="cal-print" class="cal-btn">${icon("print")}พิมพ์ / PDF</button>
      </div>
    </section>

    <div id="cal-next" class="cal-next cal-noprint" hidden></div>
    <div id="cal-warn" class="cal-warn cal-noprint" hidden></div>

    <div class="cal-bar cal-noprint">
      <div class="cal-chips" id="cal-owners" role="group" aria-label="กรองตามผู้ที่ต้องทำ"></div>
      <div class="cal-edit-tools" id="cal-edit-tools" hidden>
        <button type="button" id="cal-guide-open" class="cal-btn">${icon("menu_book")}คู่มือนิสิต</button>
        <button type="button" id="cal-import-open" class="cal-btn">${icon("upload_file")}นำเข้า Excel</button>
        <button type="button" id="cal-add" class="cal-btn cal-btn--main">${icon("add")}เพิ่มรายการ</button>
      </div>
    </div>

    <section class="cal-card" id="cal-card" aria-live="polite" aria-busy="true"><div class="cal-empty">กำลังโหลด...</div></section>
    <p class="cal-foot">กำหนดการบางอย่างอาจปรับเปลี่ยนตามความเหมาะสม</p>

    <dialog id="cal-item-dialog" class="cal-dialog" aria-labelledby="cal-item-title">
      <form method="dialog" id="cal-item-form">
        <h2 id="cal-item-title">เพิ่มรายการ</h2>
        <label class="cal-field">กิจกรรม<input id="cal-f-title" class="cal-input" maxlength="300" required></label>
        <div class="cal-row2">
          <label class="cal-field">วันที่<input type="date" id="cal-f-start" class="cal-input" required></label>
          <label class="cal-field">ถึงวันที่ (ถ้ามีหลายวัน)<input type="date" id="cal-f-end" class="cal-input"></label>
        </div>
        <div class="cal-field" role="group" aria-label="ใครต้องทำ">ใครต้องทำ<div class="cal-checks" id="cal-f-owners"></div></div>
        <div class="cal-row2">
          <label class="cal-field">กลุ่มเป้าหมาย (ไม่บังคับ)<input id="cal-f-target" class="cal-input" maxlength="300" placeholder="เช่น นิสิตทุกหลักสูตร"></label>
          <label class="cal-field">หมายเหตุ (ไม่บังคับ)<input id="cal-f-note" class="cal-input" maxlength="300" placeholder="เช่น online"></label>
        </div>
        <label class="cal-field">เป็นกำหนดของขั้นไหน<select id="cal-f-kind" class="cal-select"></select></label>
        <p class="cal-error" id="cal-item-error" role="alert" hidden></p>
        <div class="cal-dialog-foot">
          <button type="button" class="cal-btn" data-close>ยกเลิก</button>
          <button type="submit" class="cal-btn cal-btn--main" id="cal-item-save">บันทึก</button>
        </div>
      </form>
    </dialog>

    <dialog id="cal-import-dialog" class="cal-dialog cal-dialog--wide" aria-labelledby="cal-import-title">
      <form method="dialog" id="cal-import-form">
        <h2 id="cal-import-title">นำเข้าปฏิทินจาก Excel</h2>
        <p class="cal-help">เรียงคอลัมน์: วันที่ | กิจกรรม | กลุ่มเป้าหมาย | หมายเหตุ · วันที่พิมพ์แบบไทยได้ เช่น "14 กันยายน 2569" หรือ "18 – 29 ม.ค. 2570" · <a href="/api/calendar/import-template" download>ไฟล์ตัวอย่าง</a></p>
        <div class="cal-row2">
          <label class="cal-field">เทอมที่ออกฝึก<select id="cal-import-term" class="cal-select"></select></label>
          <label class="cal-field">ไฟล์ Excel<input type="file" id="cal-import-file" accept=".xlsx,.xls,.csv"></label>
        </div>
        <div id="cal-import-preview"></div>
        <p class="cal-error" id="cal-import-error" role="alert" hidden></p>
        <div class="cal-dialog-foot">
          <button type="button" class="cal-btn" data-close>ยกเลิก</button>
          <button type="submit" class="cal-btn cal-btn--main" id="cal-import-save" disabled>นำเข้า</button>
        </div>
      </form>
    </dialog>

    <dialog id="cal-guide-dialog" class="cal-dialog" aria-labelledby="cal-guide-title">
      <form method="dialog" id="cal-guide-form">
        <h2 id="cal-guide-title">คู่มือเตรียมฝึกงานของนิสิต</h2>
        <p class="cal-help">ไฟล์ PDF 1 ไฟล์ใช้ทุกสาขา ไม่เกิน 10 MB · อัปโหลดใหม่ = แทนไฟล์เดิม · เป็นคนละไฟล์กับคู่มือใช้งานระบบ</p>
        <p class="cal-help" id="cal-guide-current"></p>
        <label class="cal-field">เลือกไฟล์ PDF<input type="file" id="cal-guide-file" accept="application/pdf,.pdf"></label>
        <p class="cal-error" id="cal-guide-error" role="alert" hidden></p>
        <div class="cal-dialog-foot">
          <button type="button" class="cal-btn cal-btn--danger" id="cal-guide-remove" hidden>นำไฟล์ออก</button>
          <button type="button" class="cal-btn" data-close>ปิด</button>
          <button type="submit" class="cal-btn cal-btn--main" id="cal-guide-save">อัปโหลด</button>
        </div>
      </form>
    </dialog>
  </main>
  </div>
  </div>
`;
};

export default function CalendarPage() {
  return (
    <PageShell
      pageKey="calendar"
      title={PAGE_TITLE}
      styles={PAGE_STYLES}
      scripts={PAGE_SCRIPTS}
      bodyHtml={calendarBodyHtml}
    />
  );
}
