// แถบเมนูด้านซ้ายของหน้าอาจารย์ที่ปรึกษา (CR-041) — ค่าเดียวกับแถบเมนูหน้าเจ้าหน้าที่ (AdminDashboardPage.tsx)
// ให้คนที่สลับบทบาทเห็นหน้าตาเดียวกัน · ขอบเขต #advisor-dashboard
export const ADVISOR_SIDEBAR_CSS = `
  #advisor-dashboard {
    --side-ink: #0F172A;
    --side-muted: #64748B;
    --side-border: #E2E8F0;
    --side-primary: #3730A3;
  }
  #advisor-dashboard .role-layout {
    display: grid;
    width: 100%;
    grid-template-columns: 280px minmax(0, 1fr);
    min-height: calc(125vh - 70px);
  }
  #advisor-dashboard .role-sidebar {
    position: sticky;
    top: 70px;
    display: flex;
    width: 280px;
    /* หน้าเว็บตั้ง html { zoom: 0.8 } (modern-ict.css) → 100vh เหลือ 80% ของจอ ใช้ 125vh แบบเดียวกับ .admin-sidebar */
    height: calc(125vh - 70px);
    min-height: 540px;
    flex-direction: column;
    overflow-y: auto;
    border-right: 1px solid var(--side-border);
    background: #FFFFFF;
    box-sizing: border-box;
  }
  #advisor-dashboard .role-brand {
    display: flex;
    min-height: 76px;
    align-items: center;
    gap: 12px;
    padding: 14px 22px;
    border-bottom: 1px solid var(--side-border);
  }
  #advisor-dashboard .role-brand-mark {
    display: grid;
    width: 40px;
    height: 40px;
    flex: 0 0 auto;
    place-items: center;
    border-radius: 10px;
    background: var(--side-primary);
    color: #FFFFFF;
    font-size: 13px;
    font-weight: 800;
  }
  #advisor-dashboard .role-brand-title {
    overflow: hidden;
    color: var(--side-ink);
    font-size: 18px;
    font-weight: 700;
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  #advisor-dashboard .role-brand-subtitle {
    margin-top: 2px;
    color: var(--side-muted);
    font-size: 15px;
  }
  #advisor-dashboard .role-nav-label {
    padding: 22px 26px 10px;
    color: #94A3B8;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.08em;
  }
  #advisor-dashboard .role-nav {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 14px 18px;
  }
  #advisor-dashboard .role-nav button {
    display: flex;
    width: 100%;
    min-height: 50px;
    align-items: center;
    justify-content: flex-start;
    gap: 12px;
    padding: 11px 13px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: #64748B;
    cursor: pointer;
    font-family: inherit;
    font-size: 16px;
    font-weight: 500;
    text-align: left;
    transition: background 0.15s ease, color 0.15s ease;
  }
  #advisor-dashboard .role-nav button:hover {
    background: #F8FAFC;
    color: var(--side-ink);
  }
  #advisor-dashboard .role-nav button:focus-visible {
    outline: 2px solid var(--side-primary);
    outline-offset: 2px;
  }
  #advisor-dashboard .role-nav button[aria-current="page"] {
    border-left: 3px solid var(--side-primary);
    background: #EEF2FF;
    color: var(--side-primary);
    font-weight: 700;
  }
  #advisor-dashboard .role-nav button > .material-icons {
    flex: 0 0 auto;
    font-size: 21px;
  }
  #advisor-dashboard .role-nav button > span:nth-child(2) {
    flex: 1;
  }
  #advisor-dashboard .role-nav-badge {
    flex: 0 0 auto;
    margin-left: auto;
    padding: 3px 8px;
    border: 1px solid var(--side-border);
    border-radius: 6px;
    background: #F1F5F9;
    color: #475569;
    font-size: 13px;
    font-weight: 700;
    white-space: nowrap;
  }
  #advisor-dashboard .role-nav-badge.has-work {
    border-color: #FDE68A;
    background: #FEF3C7;
    color: #B45309;
  }
  #advisor-dashboard .role-sidebar-note {
    margin: auto 16px 16px;
    padding: 15px;
    border: 1px solid var(--side-border);
    border-radius: 10px;
    background: #F8FAFC;
    color: var(--side-muted);
    font-size: 15px;
    line-height: 1.6;
  }
  #advisor-dashboard .role-sidebar-note strong {
    display: block;
    margin-bottom: 3px;
    color: var(--side-primary);
    font-size: 15px;
  }
  /* !important: กัน .main-content / .main-content.dashboard-content (margin-inline: 10vw) ใน modern-ict.css ทับ — แบบเดียวกับ .admin-main */
  #advisor-dashboard .role-main.main-content {
    width: 100%;
    max-width: none !important;
    min-width: 0;
    margin: 0 !important;
    padding: 24px clamp(18px, 2.6vw, 40px) 52px !important;
    box-sizing: border-box;
  }

  #advisor-dashboard.is-supervisor-mode .supervisor-hidden { display: none !important; }

  @media (max-width: 1000px) {
    #advisor-dashboard .role-layout { grid-template-columns: 250px minmax(0, 1fr); }
    #advisor-dashboard .role-sidebar { width: 250px; }
    #advisor-dashboard .role-sidebar-note { margin-right: 12px; margin-left: 12px; padding: 10px; }
  }
  @media (max-width: 760px) {
    #advisor-dashboard .role-layout { display: block; min-height: 0; }
    #advisor-dashboard .role-sidebar {
      position: static;
      width: 100%;
      height: auto;
      min-height: 0;
      overflow: visible;
      border-right: 0;
      border-bottom: 1px solid var(--side-border);
    }
    #advisor-dashboard .role-brand { min-height: 62px; padding: 8px 16px; }
    #advisor-dashboard .role-brand-mark { width: 36px; height: 36px; }
    #advisor-dashboard .role-nav-label,
    #advisor-dashboard .role-sidebar-note { display: none; }
    #advisor-dashboard .role-nav {
      flex-direction: row;
      overflow-x: auto;
      padding: 8px 12px;
      scrollbar-width: thin;
    }
    #advisor-dashboard .role-nav button { width: auto; min-width: max-content; min-height: 44px; }
    #advisor-dashboard .role-main.main-content { padding: 16px 12px 40px !important; }
  }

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
