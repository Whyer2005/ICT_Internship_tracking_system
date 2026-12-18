// แถบเมนูด้านซ้ายของหน้าอาจารย์ที่ปรึกษา (CR-041) — หน้าตาแถบเมนู + โหมดย่อมาจาก sidebarStyles.ts (ใช้ร่วมกับหน้าแจ้งเตือน)
// ไฟล์นี้เหลือเฉพาะส่วนของหน้าอาจารย์ที่ปรึกษา · ขอบเขต #advisor-dashboard
import { roleSidebarCss } from "./sidebarStyles";

export const ADVISOR_SIDEBAR_CSS = `
${roleSidebarCss("#advisor-dashboard")}
  #advisor-dashboard.is-supervisor-mode .supervisor-hidden { display: none !important; }

  /* ===== บริษัทใหม่รอตรวจ (CR-042) ===== */
  #advisor-dashboard .adv-co-note {
    margin-bottom: 14px;
    padding: 10px 14px;
    border: 1px solid #BFDBFE;
    border-radius: 10px;
    background: #EFF6FF;
    color: #1E3A8A;
    font-size: 13px;
    line-height: 1.6;
  }
  #advisor-dashboard .adv-co-toast {
    display: none;
    margin-bottom: 12px;
    padding: 10px 14px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 600;
  }
  #advisor-dashboard .adv-co-toast.is-ok { display: block; border: 1px solid #BBF7D0; background: #F0FDF4; color: #166534; }
  #advisor-dashboard .adv-co-toast.is-error { display: block; border: 1px solid #FECACA; background: #FEF2F2; color: #991B1B; }
  #advisor-dashboard .adv-co-item {
    margin-bottom: 14px;
    padding: 16px 18px;
    border: 1px solid var(--side-border);
    border-radius: 12px;
    background: #FFFFFF;
  }
  #advisor-dashboard .adv-co-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  #advisor-dashboard .adv-co-name { color: #1E1B4B; font-size: 15.5px; font-weight: 800; }
  #advisor-dashboard .adv-co-meta { margin-top: 2px; color: var(--side-muted); font-size: 12.5px; }
  #advisor-dashboard .adv-co-count {
    padding: 3px 10px;
    border: 1px solid #FDE68A;
    border-radius: 999px;
    background: #FFFBEB;
    color: #92400E;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
  }
  #advisor-dashboard .adv-co-students {
    margin: 10px 0 12px;
    padding: 0;
    list-style: none;
    color: #334155;
    font-size: 13px;
  }
  #advisor-dashboard .adv-co-students li { padding: 3px 0; }
  #advisor-dashboard .adv-co-tag {
    display: inline-block;
    margin-left: 6px;
    padding: 0 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    line-height: 1.8;
  }
  #advisor-dashboard .adv-co-tag--wait { background: #FEF3C7; color: #92400E; }
  #advisor-dashboard .adv-co-tag--ok { background: #DCFCE7; color: #166534; }
  #advisor-dashboard .adv-co-tag--lock { background: #E2E8F0; color: #334155; }
  #advisor-dashboard .adv-co-actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 12px;
  }
  #advisor-dashboard .adv-co-action {
    padding: 12px;
    border: 1px solid var(--side-border);
    border-radius: 10px;
    background: #F8FAFC;
  }
  #advisor-dashboard .adv-co-action label {
    display: block;
    margin-bottom: 6px;
    color: #334155;
    font-size: 12.5px;
    font-weight: 700;
  }
  #advisor-dashboard .adv-co-row { display: flex; gap: 8px; }
  #advisor-dashboard .adv-co-row .input-field { flex: 1; min-width: 0; }
  #advisor-dashboard .adv-co-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 8px 14px;
    border: 0;
    border-radius: 9px;
    color: #FFFFFF;
    cursor: pointer;
    font-family: inherit;
    font-size: 13px;
    font-weight: 700;
    white-space: nowrap;
  }
  #advisor-dashboard .adv-co-btn:disabled { cursor: not-allowed; opacity: 0.55; }
  #advisor-dashboard .adv-co-btn--confirm { background: #059669; }
  #advisor-dashboard .adv-co-btn--merge { background: #4338CA; }
  #advisor-dashboard .adv-co-btn--undo { background: #FFFFFF; border: 1px solid #C7D2FE; color: #3730A3; }
  #advisor-dashboard .adv-co-empty {
    padding: 28px 12px;
    color: var(--side-muted);
    font-size: 14px;
    text-align: center;
  }
  #advisor-dashboard .adv-co-locked-note { margin-top: 8px; color: #92400E; font-size: 12.5px; }
`;
