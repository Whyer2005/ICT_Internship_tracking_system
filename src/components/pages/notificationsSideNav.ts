// รายการเมนูด้านซ้าย — ที่เดียวของเจ้าหน้าที่และอาจารย์ประจำวิชา (ADMIN_MENU) ใช้ทั้งหน้า Dashboard และหน้าที่ใช้ร่วมกัน (/notifications, /calendar)
// หลักการ (ผู้ใช้ยืนยัน 29 ธ.ค. 2569): เจ้าหน้าที่แบ่งกลุ่ม เรียงตามความถี่ที่ใช้ (งานเอกสารก่อนงานตั้งต้นเทอม) · ชื่อบรรทัดเดียว · ป้ายตัวเลข = งานที่รอคนนั้นทำเท่านั้น
//   หน้าแจ้งเตือนไม่อยู่ในเมนู เพราะเปิดจากกระดิ่งได้ทุกหน้า
//   อาจารย์ (ประจำวิชา / ที่ปรึกษา): ไม่มีหัวกลุ่ม · งานที่ต้องตรวจอยู่บน เมนูดูข้อมูลอยู่ล่าง คั่นด้วยเส้น 1 เส้น
// สร้างเป็น HTML ตั้งแต่ตอนแสดงหน้า (NotificationsPage) จากข้อมูลผู้ใช้ใน PageShell → ไม่ต้องรอสคริปต์จนจอขาว
// ลิงก์ ?ws= เปิดเมนูนั้นในหน้า Dashboard (admin_dashboard.ts / advisor_dashboard.ts)
// notifications_page.ts ตรวจซ้ำกับ /auth/me: บทบาทไม่ตรงกับ data-nav-sig → โหลดหน้าใหม่

type NavItem = [icon: string, label: string, href: string];
interface NavGroup {
  /** ชื่อกลุ่ม · ว่าง = เส้นคั่น (ท้ายเมนู) หรือไม่มีหัวกลุ่ม */
  title: string;
  items: NavItem[];
}
interface SideNav {
  subtitle: string;
  /** หัวเมนู (บทบาทที่ไม่แบ่งกลุ่ม) */
  label: string;
  groups: NavGroup[];
}

const ADV = "/advisor-dashboard";
const ADM = "/admin-dashboard";
const CRS = "/course-dashboard"; // หน้าอาจารย์ประจำวิชา (แยกจากหน้าแอดมิน)

const esc = (v: unknown) =>
  String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

interface AdminMenuItem {
  /** ชื่อ workspace (?ws=) · "/..." = ไปหน้าอื่น */
  to: string;
  icon: string;
  label: string;
  /** id ของป้ายตัวเลข (window.setNavBadge ใน sidebar_toggle.ts) */
  badge?: string;
  /** ป้ายที่เห็นเฉพาะเจ้าหน้าที่ แม้เมนูเห็นทั้งสองบทบาท */
  badgeStaffOnly?: boolean;
  only?: "STAFF" | "COURSE_ADMIN";
  /** id ของปุ่ม เมื่อเมนูเดียวกันอยู่คนละตำแหน่งในสองบทบาท (ปกติใช้ ws-tab-{to}) */
  id?: string;
  /** อาจารย์ประจำวิชา: มีเส้นคั่นก่อนเมนูนี้ (งานที่ต้องตรวจ | ดูข้อมูล) */
  courseSep?: boolean;
}

/** เมนูหน้าเจ้าหน้าที่ + อาจารย์ประจำวิชา · หัวกลุ่มเห็นเฉพาะเจ้าหน้าที่ (อาจารย์มีเมนูน้อย ไม่ต้องแบ่ง) */
export const ADMIN_MENU: Array<{ title: string; items: AdminMenuItem[] }> = [
  {
    title: "ภาพรวม",
    items: [
      { to: "overview", icon: "grid_view", label: "ภาพรวมนิสิต" },
      { to: "training", icon: "pending_actions", label: "ตรวจชั่วโมงอบรม", badge: "badge-training-pending", only: "COURSE_ADMIN" },
      { to: "acceptance", icon: "assignment_turned_in", label: "ผลตอบรับบริษัท", badge: "badge-acceptance-waiting", only: "COURSE_ADMIN" },
      { to: "/calendar", icon: "event_note", label: "ปฏิทินฝึกงาน", only: "STAFF" },
    ],
  },
  {
    title: "บริษัทและเอกสาร",
    items: [
      { to: "documents", icon: "description", label: "ออกหนังสือ", badge: "badge-doc-queue", only: "STAFF" },
      { to: "companies", icon: "business", label: "ฐานข้อมูลบริษัท", badge: "badge-pending-companies", badgeStaffOnly: true, courseSep: true },
      { to: "companysummary", icon: "leaderboard", label: "สรุปรายบริษัท", only: "COURSE_ADMIN" }, // เจ้าหน้าที่ใช้ "คิวออกหนังสือ แยกตามบริษัท"
      { to: "/calendar", icon: "event_note", label: "ปฏิทินฝึกงาน", only: "COURSE_ADMIN", id: "ws-tab-calendar-course" },
      { to: "coopjobs", icon: "campaign", label: "ประกาศสหกิจ", badge: "badge-coop-postings", only: "STAFF" },
    ],
  },
  {
    title: "เตรียมรอบฝึก",
    items: [
      { to: "unlock", icon: "lock_open", label: "รอบฝึกงาน", only: "STAFF" },
      { to: "events", icon: "event_available", label: "กิจกรรมอบรม", only: "STAFF" },
      { to: "checklist", icon: "fact_check", label: "แบบฟอร์ม Checklist", only: "STAFF" },
    ],
  },
  {
    title: "ตรวจสอบและส่งต่อ",
    items: [
      { to: "regcheck", icon: "rule", label: "เทียบกับ REG", only: "STAFF" },
      { to: "coop", icon: "cloud_upload", label: "ส่งออก Co-op", only: "STAFF" },
    ],
  },
  { title: "", items: [{ to: "issues", icon: "support_agent", label: "ปัญหาจากนิสิต", badge: "badge-issue-open", only: "STAFF" }] },
];

/** เมนูของบทบาทเดียว (ตัดรายการของอีกบทบาท และกลุ่มที่ว่าง) */
function adminGroupsFor(role: "STAFF" | "COURSE_ADMIN", base: string): NavGroup[] {
  const item = (i: AdminMenuItem): NavItem => [i.icon, i.label, i.to.startsWith("/") ? i.to : i.to === "overview" ? base : `${base}?ws=${i.to}`];
  const groups = ADMIN_MENU.map((g) => ({ title: g.title, items: g.items.filter((i) => !i.only || i.only === role) })).filter((g) => g.items.length);
  if (role === "STAFF") return groups.map((g) => ({ title: g.title, items: g.items.map(item) }));
  const all = groups.flatMap((g) => g.items);
  const cut = all.findIndex((i) => i.courseSep);
  return [all.slice(0, cut), all.slice(cut)].map((items) => ({ title: "", items: items.map(item) }));
}

/** ปุ่มเมนูในหน้า /admin-dashboard และ /course-dashboard (HTML ชุดเดียว · CSS ซ่อนของอีกบทบาท) */
export function adminMenuHtml(): string {
  const cls = (only?: string) => (only === "STAFF" ? ' class="staff-only"' : only === "COURSE_ADMIN" ? ' class="course-admin-only"' : "");
  const button = (i: AdminMenuItem) => {
    const page = i.to.startsWith("/");
    const sep = i.courseSep ? `<div class="side-sep course-admin-only"></div>` : "";
    return `${sep}<button type="button" id="${esc(i.id || `ws-tab-${i.to.replace("/", "")}`)}"${cls(i.only)} aria-current="${i.to === "overview" ? "page" : "false"}" onclick="${
      page ? `window.location.href='${esc(i.to)}'` : `switchAdminWorkspace('${esc(i.to)}')`
    }"><span class="material-icons" aria-hidden="true">${esc(i.icon)}</span><span>${esc(i.label)}</span>${
      i.badge ? `<span id="${esc(i.badge)}" class="admin-nav-badge${i.badgeStaffOnly ? " staff-only" : ""}"></span>` : ""
    }</button>`;
  };
  return ADMIN_MENU.map((g) => `<div class="${g.title ? "side-group" : "side-sep"} staff-only">${esc(g.title)}</div>${g.items.map(button).join("")}`).join("\n");
}

export const NOTIFICATION_SIDE_NAV: Record<string, SideNav> = {
  ADVISOR: {
    subtitle: "อาจารย์ที่ปรึกษา · ICT UP",
    label: "งานของฉัน",
    // ลำดับเดียวกับเมนูใน AdvisorDashboardPage.tsx (tests/sideMenu.test.ts ตรวจให้)
    groups: [
      { title: "", items: [
        ["grid_view", "ภาพรวมนิสิต", ADV],
        ["fact_check", "Checklist รอตรวจ", `${ADV}?ws=checklist`],
        ["domain_add", "บริษัทใหม่รอตรวจ", `${ADV}?ws=companies`],
        ["assignment_turned_in", "แบบตอบรับรอตรวจ", `${ADV}?ws=acceptance`],
        ["account_tree", "หลักสูตร (UP23)", `${ADV}?ws=up23`],
        ["description", "CV รอคอมเมนต์", `${ADV}?ws=cv`],
      ] },
      { title: "", items: [
        ["leaderboard", "สรุปรายบริษัท", `${ADV}?ws=companysummary`],
        ["event_note", "ปฏิทินฝึกงาน", "/calendar"],
      ] },
    ],
  },
  SUPERVISOR: {
    subtitle: "อาจารย์นิเทศก์ · ICT UP",
    label: "งานของฉัน",
    groups: [{ title: "", items: [["grid_view", "ภาพรวมนิสิต", `${ADV}?roleMode=SUPERVISOR`], ["event_note", "ปฏิทินฝึกงาน", "/calendar"]] }],
  },
  COURSE_ADMIN: { subtitle: "อาจารย์ประจำวิชา · ICT UP", label: "เมนูจัดการ", groups: adminGroupsFor("COURSE_ADMIN", CRS) },
  STAFF: { subtitle: "Super Admin · ICT UP", label: "", groups: adminGroupsFor("STAFF", ADM) },
};

/** บทบาทที่ใช้งาน (/auth/me) → ชุดเมนู · ADMIN ที่ไม่มีสาขา = เจ้าหน้าที่ส่วนกลาง (แบบเดียวกับหน้า admin-dashboard) */
export function notificationSideNavKey(user: any): string {
  const r = String(user?.activeRole || user?.role || "").toUpperCase();
  if (r === "SUPERVISOR" || r === "ADVISOR") return r;
  if (r === "STAFF" || r === "FACULTY_STAFF") return "STAFF";
  if (r === "COURSE_ADMIN" || r === "COURSE_INSTRUCTOR") return "COURSE_ADMIN";
  if (r === "ADMIN") return user?.department ? "COURSE_ADMIN" : "STAFF";
  return "STUDENT";
}

/** ลายเซ็นของเมนู (บทบาท + สาขา) — notifications_page.ts ใช้เทียบกับ /auth/me */
export function notificationSideNavSig(user: any): string {
  return `${notificationSideNavKey(user)}|${user?.department || ""}`;
}

/** HTML ของแถบเมนู · current = หน้าที่เปิดอยู่ · null = ไม่มีแถบเมนู (นิสิต ใช้ปุ่ม "กลับ Dashboard") */
export function notificationSideNavHtml(user: any, current = "/notifications"): string | null {
  const key = notificationSideNavKey(user);
  const nav = NOTIFICATION_SIDE_NAV[key];
  if (!nav) return null;
  // อาจารย์ประจำวิชา: หัวเมนูแสดงสาขา แบบเดียวกับหน้า /course-dashboard
  const subtitle = key === "COURSE_ADMIN" && user?.department ? `อาจารย์ประจำวิชา · ${user.department}` : nav.subtitle;
  const link = ([icon, label, href]: NavItem) =>
    `<a href="${esc(href)}"${href === current ? ' aria-current="page"' : ""}><span class="material-icons" aria-hidden="true">${esc(icon)}</span><span>${esc(label)}</span></a>`;
  return `
      <div class="role-brand">
        <div class="role-brand-mark" aria-hidden="true">ICT</div>
        <div style="min-width:0;">
          <div class="role-brand-title">ระบบเตรียมฝึกงาน</div>
          <div class="role-brand-subtitle">${esc(subtitle)}</div>
        </div>
      </div>
      ${nav.label ? `<div class="role-nav-label">${esc(nav.label)}</div>` : ""}
      <nav class="role-nav" aria-label="เมนูหลัก">
        ${nav.groups.map((g, n) => (g.title ? `<div class="side-group">${esc(g.title)}</div>` : n ? `<div class="side-sep"></div>` : "") + g.items.map(link).join("")).join("")}
      </nav>`;
}
