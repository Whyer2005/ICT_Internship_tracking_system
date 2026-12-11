// หน้าสรุปรายบริษัท (CR-025 · FR-RPT-06) — ใช้ร่วมกันใน AdminDashboardPage.tsx และ AdvisorDashboardPage.tsx
// แถวบริษัทกด เปิด–ปิด ใช้ .rq-* จาก reviewQueueStyles.ts · class เฉพาะหน้านี้ขึ้นต้นด้วย .cs-
export const COMPANY_SUMMARY_CSS = `
  .cs-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
  .cs-toolbar .rq-search { flex: 1 1 260px; max-width: none; }
  .cs-toolbar .input-field { margin: 0; }
  .cs-select { width: auto; max-width: 220px; font-size: 13px !important; }
  select.cs-select.is-active { border-color: #93C5FD !important; background-color: #EFF6FF !important; color: #1D4ED8 !important; font-weight: 700; }
  .cs-link {
    border: 0;
    background: none;
    color: #3730A3;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
    padding: 4px 6px;
    white-space: nowrap;
  }
  .cs-link:hover { text-decoration: underline; }
  .cs-link[hidden] { display: none; }
  .cs-summary { margin: 0 0 10px; color: #64748B; font-size: 12.5px; }
  .cs-summary b { color: #0F172A; }
  .cs-tag-new { border-color: #FECACA !important; background: #FEF2F2 !important; color: #B91C1C !important; }
  .cs-table-wrap { overflow-x: auto; margin-top: 10px; }
  .cs-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .cs-table th {
    padding: 8px 10px;
    border-bottom: 1px solid #E2E8F0;
    color: #64748B;
    font-size: 12px;
    font-weight: 700;
    text-align: left;
    white-space: nowrap;
  }
  .cs-table td { padding: 8px 10px; border-bottom: 1px solid #F1F5F9; color: #0F172A; vertical-align: top; }
  .cs-table tr:last-child td { border-bottom: 0; }
  .cs-code { color: #3730A3; font-weight: 800; white-space: nowrap; }
  .cs-muted { color: #94A3B8; }
  .cs-not-interning {
    display: inline-block;
    margin-left: 6px;
    padding: 0 7px;
    border-radius: 999px;
    background: #F1F5F9;
    color: #475569;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
  }
  @media (max-width: 760px) {
    .cs-select { max-width: none; flex: 1 1 140px; }
  }
`;
