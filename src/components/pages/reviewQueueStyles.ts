// หน้าคิวตรวจ (CR-043 ชั่วโมงอบรมของอาจารย์ประจำวิชา · CR-044 งานค้างของอาจารย์ที่ปรึกษา)
// ใช้ร่วมกันใน AdminDashboardPage.tsx และ AdvisorDashboardPage.tsx — class ขึ้นต้นด้วย .rq- ทั้งหมด
// ตารางรายการอบรมในแถวที่เปิดใช้ .trn-table เดิมจาก src/css/main.css (หน้าตาเดียวกับหน้ารายละเอียดนิสิต)
export const REVIEW_QUEUE_CSS = `
  .rq-intro {
    margin: 0 0 14px;
    color: #475569;
    font-size: 13.5px;
    line-height: 1.6;
  }
  .rq-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 14px;
  }
  .rq-tabs {
    display: inline-flex;
    gap: 4px;
    padding: 4px;
    border: 1px solid #E2E8F0;
    border-radius: 12px;
    background: #F8FAFC;
    flex-wrap: wrap;
  }
  .rq-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 14px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    color: #475569;
    cursor: pointer;
    font-family: inherit;
    font-size: 13.5px;
    font-weight: 600;
    white-space: nowrap;
  }
  .rq-tab:hover { color: #0F172A; }
  .rq-tab:focus-visible { outline: 2px solid #3730A3; outline-offset: 2px; }
  .rq-tab[aria-selected="true"] {
    background: #FFFFFF;
    color: #3730A3;
    font-weight: 800;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }
  .rq-tab-count {
    min-width: 22px;
    padding: 1px 7px;
    border-radius: 999px;
    background: #E2E8F0;
    color: #334155;
    font-size: 12px;
    font-weight: 800;
    text-align: center;
  }
  .rq-tab[aria-selected="true"] .rq-tab-count { background: #EEF2FF; color: #3730A3; }
  .rq-tab--wait .rq-tab-count.has-work { background: #FEF3C7; color: #B45309; }
  .rq-search {
    position: relative;
    flex: 1 1 260px;
    max-width: 380px;
  }
  .rq-search .material-icons {
    position: absolute;
    top: 50%;
    left: 10px;
    transform: translateY(-50%);
    color: #94A3B8;
    font-size: 18px;
    pointer-events: none;
  }
  .rq-search .input-field { width: 100%; padding-left: 34px !important; box-sizing: border-box; }
  .rq-toast {
    display: none;
    margin-bottom: 12px;
    padding: 10px 14px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 600;
  }
  .rq-toast.is-ok { display: block; border: 1px solid #BBF7D0; background: #F0FDF4; color: #166534; }
  .rq-toast.is-error { display: block; border: 1px solid #FECACA; background: #FEF2F2; color: #991B1B; }
  .rq-list { display: flex; flex-direction: column; gap: 10px; }
  .rq-item {
    border: 1px solid #E2E8F0;
    border-radius: 12px;
    background: #FFFFFF;
    overflow: hidden;
  }
  .rq-item.is-open { border-color: #C7D2FE; box-shadow: 0 2px 10px rgba(55, 48, 163, 0.06); }
  .rq-head {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
    border: 0;
    background: transparent;
    color: #0F172A;
    cursor: pointer;
    font-family: inherit;
    text-align: left;
  }
  .rq-head:hover { background: #F8FAFC; }
  .rq-head:focus-visible { outline: 2px solid #3730A3; outline-offset: -2px; }
  .rq-chevron { flex: 0 0 auto; color: #64748B; transition: transform 160ms ease; }
  .rq-item.is-open .rq-chevron { transform: rotate(90deg); color: #3730A3; }
  .rq-who { flex: 1 1 auto; min-width: 0; }
  .rq-name { font-size: 14.5px; font-weight: 700; overflow-wrap: anywhere; }
  .rq-code { margin-right: 8px; color: #3730A3; font-weight: 800; }
  .rq-meta { margin-top: 2px; color: #64748B; font-size: 12.5px; overflow-wrap: anywhere; }
  .rq-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .rq-chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 8px;
    border: 1px solid #E2E8F0;
    border-radius: 999px;
    background: #F8FAFC;
    color: #475569;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }
  .rq-chip--ok { border-color: #BBF7D0; background: #F0FDF4; color: #166534; }
  .rq-chip--lack { border-color: #FDE68A; background: #FFFBEB; color: #92400E; }
  .rq-counts { display: flex; flex: 0 0 auto; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
  .rq-count {
    padding: 2px 9px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
  }
  .rq-count--wait { background: #FEF3C7; color: #92400E; }
  .rq-count--fail { background: #FEE2E2; color: #991B1B; }
  .rq-count--done { background: #DCFCE7; color: #166534; }
  .rq-count--info { background: #E0E7FF; color: #3730A3; }
  .rq-body { padding: 4px 16px 16px; border-top: 1px solid #EEF2FF; }
  .rq-body .trn-table-card { margin-top: 10px; }
  .rq-body-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .rq-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 8px 14px;
    border: 1px solid transparent;
    border-radius: 9px;
    cursor: pointer;
    font-family: inherit;
    font-size: 13px;
    font-weight: 700;
    text-decoration: none;
    white-space: nowrap;
  }
  .rq-btn .material-icons { font-size: 17px; }
  .rq-btn:disabled { cursor: not-allowed; opacity: 0.55; }
  .rq-btn--primary { background: #3730A3; color: #FFFFFF; }
  .rq-btn--primary:hover { background: #312E81; }
  .rq-btn--ghost { border-color: #C7D2FE; background: #FFFFFF; color: #3730A3; }
  .rq-btn--ghost:hover { background: #EEF2FF; }
  .rq-field { margin-top: 12px; }
  .rq-field label { display: block; margin-bottom: 6px; color: #334155; font-size: 12.5px; font-weight: 700; }
  .rq-field textarea { width: 100%; min-height: 72px; box-sizing: border-box; resize: vertical; }
  .rq-field-error { min-height: 18px; margin-top: 4px; color: #B91C1C; font-size: 12.5px; }
  .rq-detail { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 6px 14px; margin: 12px 0 0; font-size: 13px; }
  .rq-detail dt { color: #64748B; }
  .rq-detail dd { margin: 0; color: #0F172A; font-weight: 600; overflow-wrap: anywhere; }
  .rq-comments { margin: 12px 0 0; padding: 0; list-style: none; }
  .rq-comment { padding: 9px 12px; border: 1px solid #E2E8F0; border-radius: 10px; background: #F8FAFC; font-size: 13px; }
  .rq-comment + .rq-comment { margin-top: 8px; }
  .rq-comment-head { display: flex; flex-wrap: wrap; gap: 6px; color: #64748B; font-size: 12px; }
  .rq-comment-head b { color: #0F172A; }
  .rq-comment-body { margin-top: 3px; color: #1E293B; white-space: pre-wrap; overflow-wrap: anywhere; }
  .rq-note { margin-top: 10px; color: #92400E; font-size: 12.5px; }
  .rq-empty { padding: 32px 12px; color: #64748B; font-size: 14px; text-align: center; }
  .rq-empty .material-icons { display: block; margin: 0 auto 6px; color: #94A3B8; font-size: 32px; }
  @media (max-width: 760px) {
    .rq-head { flex-wrap: wrap; }
    .rq-counts { width: 100%; justify-content: flex-start; padding-left: 36px; }
    .rq-detail { grid-template-columns: 1fr; }
    .rq-search { max-width: none; }
  }
`;
