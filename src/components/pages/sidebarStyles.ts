// แถบเมนูด้านซ้าย (CR-041) ที่ใช้ร่วมกันหลายหน้า
// - roleSidebarCss(scope): หน้าตาแถบเมนู class .role-* — หน้าอาจารย์ที่ปรึกษา (#advisor-dashboard) และหน้าแจ้งเตือน (#ntf-shell)
//   ค่าเดียวกับแถบเมนูหน้าเจ้าหน้าที่ (.admin-* ใน AdminDashboardPage.tsx) ให้คนที่สลับบทบาทเห็นหน้าตาเดียวกัน
// - sidebarCollapseCss(scope, names): ติ่งที่ขอบขวา (กดย่อ/ขยาย) + ลากขอบปรับความกว้าง
//   ย่อ = เหลือแถบไอคอน (class .is-collapsed ที่ layout) · ความกว้างที่ลากไว้ = --side-w + class .has-custom-width
//   ตัวสร้างติ่ง/เส้นลาก + จำค่าใน localStorage อยู่ที่ src/client/components/sidebar_toggle.ts
//   จอแคบ (≤ 760px) ไม่มีทั้งสองอย่าง (แถบเมนูกลายเป็นแถวแนวนอนอยู่แล้ว)

export interface SidebarClassNames {
  layout: string;
  sidebar: string;
  brand: string;
  brandMark: string;
  /** กล่องชื่อระบบ + บทบาทข้างโลโก้ */
  brandText: string;
  navLabel: string;
  nav: string;
  badge: string;
  note: string;
}

export const ROLE_SIDEBAR_NAMES: SidebarClassNames = {
  layout: ".role-layout",
  sidebar: ".role-sidebar",
  brand: ".role-brand",
  brandMark: ".role-brand-mark",
  brandText: ".role-brand > div:not(.role-brand-mark)",
  navLabel: ".role-nav-label",
  nav: ".role-nav",
  badge: ".role-nav-badge",
  note: ".role-sidebar-note",
};

export const ADMIN_SIDEBAR_NAMES: SidebarClassNames = {
  layout: ".admin-layout",
  sidebar: ".admin-sidebar",
  brand: ".admin-brand",
  brandMark: ".admin-brand-mark",
  brandText: ".admin-brand > div:not(.admin-brand-mark)",
  navLabel: ".admin-nav-label",
  nav: ".admin-workspace-nav",
  badge: ".admin-nav-badge",
  note: ".admin-sidebar-note",
};

/** กว้างของแถบไอคอนตอนย่อ */
export const SIDEBAR_COLLAPSED_WIDTH = 76;

export function sidebarCollapseCss(scope: string, n: SidebarClassNames): string {
  const c = `${scope} ${n.layout}.is-collapsed`;
  const w = `${scope} ${n.layout}.has-custom-width`;
  return `
  @media (min-width: 761px) {
    /* ติ่ง + เส้นลากยื่นออกนอกขอบขวา → แถบเมนูต้องไม่ตัดขอบ ให้เลื่อนเฉพาะรายการเมนูแทน */
    ${scope} ${n.sidebar} { overflow: visible; z-index: 20; }
    ${scope} ${n.nav} { flex: 1 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto; scrollbar-width: thin; }

    /* ติ่งที่ขอบขวา (แสดงตลอด) — กดย่อ/ขยาย */
    ${scope} .side-handle {
      position: absolute;
      top: 24px;
      right: -14px;
      z-index: 3;
      display: grid;
      width: 28px;
      height: 28px;
      padding: 0;
      place-items: center;
      border: 1px solid #CBD5E1;
      border-radius: 50%;
      background: #FFFFFF;
      color: #475569;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.12);
      cursor: pointer;
    }
    ${scope} .side-handle:hover { border-color: #A5B4FC; background: #EEF2FF; color: #3730A3; }
    ${scope} .side-handle:focus-visible { outline: 2px solid #3730A3; outline-offset: 2px; }
    ${scope} .side-handle .material-icons { font-size: 20px; }

    /* เส้นลากปรับความกว้าง (ขอบขวาทั้งแนว) */
    ${scope} .side-resizer {
      position: absolute;
      top: 0;
      right: -5px;
      bottom: 0;
      z-index: 2;
      width: 10px;
      cursor: col-resize;
      touch-action: none;
    }
    ${scope} .side-resizer::after {
      content: "";
      position: absolute;
      top: 0;
      bottom: 0;
      left: 4px;
      width: 2px;
      background: transparent;
      transition: background 0.15s ease;
    }
    ${scope} .side-resizer:hover::after,
    ${scope} .side-resizer:focus-visible::after,
    body.side-resizing ${scope} .side-resizer::after { background: #6366F1; }
    ${scope} .side-resizer:focus-visible { outline: none; }

    /* ความกว้างที่ผู้ใช้ลากไว้ (--side-w ตั้งโดย sidebar_toggle.js) */
    ${w} { grid-template-columns: var(--side-w) minmax(0, 1fr) !important; }
    ${w} ${n.sidebar} { width: var(--side-w); }

    /* โหมดย่อ = แถบไอคอน (อยู่หลังกฎความกว้าง เพื่อให้ชนะเมื่อมีทั้งสอง class) */
    ${c} { grid-template-columns: ${SIDEBAR_COLLAPSED_WIDTH}px minmax(0, 1fr) !important; }
    ${c} ${n.sidebar} { width: ${SIDEBAR_COLLAPSED_WIDTH}px; }
    ${c} ${n.brand} { justify-content: center; padding: 14px 0; }
    ${c} ${n.brandText},
    ${c} ${n.navLabel},
    ${c} ${n.note} { display: none !important; }
    ${c} ${n.nav} { padding: 12px 10px 18px; }
    ${c} ${n.nav} :is(button, a) {
      position: relative;
      justify-content: center;
      gap: 0 !important;
      padding: 11px 0 !important;
    }
    ${c} ${n.nav} :is(button, a) > span:nth-child(2) { display: none; }
    /* ตัวเลขงานค้าง → จุดสีบนไอคอน (เฉพาะเมนูที่มีงาน .has-work) */
    ${c} ${n.badge} { display: none !important; }
    ${c} ${n.badge}.has-work {
      position: absolute;
      top: 8px;
      right: 12px;
      display: block !important;
      width: 10px;
      height: 10px;
      padding: 0;
      overflow: hidden;
      border: 2px solid #FFFFFF;
      border-radius: 50%;
      background: #F59E0B;
      font-size: 0;
    }
  }
  body.side-resizing { cursor: col-resize !important; user-select: none !important; }
  @media (max-width: 760px) {
    ${scope} .side-handle,
    ${scope} .side-resizer { display: none; }
  }
`;
}

/** แถบเมนู .role-* (หน้าตาเดียวกับ .admin-*) พร้อมโหมดย่อ */
export function roleSidebarCss(scope: string): string {
  return `
  ${scope} {
    --side-ink: #0F172A;
    --side-muted: #64748B;
    --side-border: #E2E8F0;
    --side-primary: #3730A3;
  }
  ${scope} .role-layout {
    display: grid;
    width: 100%;
    grid-template-columns: 280px minmax(0, 1fr);
    min-height: calc(125vh - 70px);
  }
  ${scope} .role-layout.no-sidebar { display: block; min-height: 0; }
  ${scope} .role-layout.no-sidebar .role-sidebar { display: none; }
  ${scope} .role-sidebar {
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
  ${scope} .role-brand {
    display: flex;
    min-height: 76px;
    align-items: center;
    gap: 12px;
    padding: 14px 22px;
    border-bottom: 1px solid var(--side-border);
  }
  ${scope} .role-brand-mark {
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
  ${scope} .role-brand-title {
    overflow: hidden;
    color: var(--side-ink);
    font-size: 18px;
    font-weight: 700;
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  ${scope} .role-brand-subtitle {
    margin-top: 2px;
    color: var(--side-muted);
    font-size: 15px;
  }
  ${scope} .role-nav-label {
    padding: 22px 26px 10px;
    color: #94A3B8;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.08em;
  }
  ${scope} .role-nav {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 14px 18px;
  }
  ${scope} .role-nav :is(button, a) {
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
    text-decoration: none;
    box-sizing: border-box;
    transition: background 0.15s ease, color 0.15s ease;
  }
  ${scope} .role-nav :is(button, a):hover {
    background: #F8FAFC;
    color: var(--side-ink);
  }
  ${scope} .role-nav :is(button, a):focus-visible {
    outline: 2px solid var(--side-primary);
    outline-offset: 2px;
  }
  ${scope} .role-nav :is(button, a)[aria-current="page"] {
    border-left: 3px solid var(--side-primary);
    background: #EEF2FF;
    color: var(--side-primary);
    font-weight: 700;
  }
  ${scope} .role-nav :is(button, a) > .material-icons {
    flex: 0 0 auto;
    font-size: 21px;
  }
  ${scope} .role-nav :is(button, a) > span:nth-child(2) {
    flex: 1;
  }
  ${scope} .role-nav-badge {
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
  ${scope} .role-nav-badge.has-work {
    border-color: #FDE68A;
    background: #FEF3C7;
    color: #B45309;
  }
  ${scope} .role-sidebar-note {
    margin: auto 16px 16px;
    padding: 15px;
    border: 1px solid var(--side-border);
    border-radius: 10px;
    background: #F8FAFC;
    color: var(--side-muted);
    font-size: 15px;
    line-height: 1.6;
  }
  ${scope} .role-sidebar-note strong {
    display: block;
    margin-bottom: 3px;
    color: var(--side-primary);
    font-size: 15px;
  }
  /* !important: กัน .main-content / .main-content.dashboard-content (margin-inline: 10vw) ใน modern-ict.css ทับ — แบบเดียวกับ .admin-main */
  ${scope} .role-main.main-content {
    width: 100%;
    max-width: none !important;
    min-width: 0;
    margin: 0 !important;
    padding: 24px clamp(18px, 2.6vw, 40px) 52px !important;
    box-sizing: border-box;
  }

  @media (max-width: 1000px) {
    ${scope} .role-layout { grid-template-columns: 250px minmax(0, 1fr); }
    ${scope} .role-sidebar { width: 250px; }
    ${scope} .role-sidebar-note { margin-right: 12px; margin-left: 12px; padding: 10px; }
  }
  @media (max-width: 760px) {
    ${scope} .role-layout { display: block; min-height: 0; }
    ${scope} .role-sidebar {
      position: static;
      width: 100%;
      height: auto;
      min-height: 0;
      overflow: visible;
      border-right: 0;
      border-bottom: 1px solid var(--side-border);
    }
    ${scope} .role-brand { min-height: 62px; padding: 8px 16px; }
    ${scope} .role-brand-mark { width: 36px; height: 36px; }
    ${scope} .role-nav-label,
    ${scope} .role-sidebar-note { display: none; }
    ${scope} .role-nav {
      flex-direction: row;
      overflow-x: auto;
      padding: 8px 12px;
      scrollbar-width: thin;
    }
    ${scope} .role-nav :is(button, a) { width: auto; min-width: max-content; min-height: 44px; }
    ${scope} .role-main.main-content { padding: 16px 12px 40px !important; }
  }
${sidebarCollapseCss(scope, ROLE_SIDEBAR_NAMES)}`;
}
