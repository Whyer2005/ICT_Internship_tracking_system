// แถบเมนูด้านซ้ายของหน้าที่ใช้ร่วมกัน (/notifications, /calendar) — ชุดเดียวกับหน้า Dashboard ของบทบาทที่ใช้งาน (ไม่มีตัวเลขงานค้าง)
// สร้างเป็น HTML ตั้งแต่ตอนแสดงหน้า (NotificationsPage) จากข้อมูลผู้ใช้ใน PageShell → ไม่ต้องรอสคริปต์จนจอขาว
// ลิงก์ ?ws= เปิดเมนูนั้นในหน้า Dashboard (admin_dashboard.ts / advisor_dashboard.ts)
// notifications_page.ts ตรวจซ้ำกับ /auth/me: บทบาทไม่ตรงกับ data-nav-sig → โหลดหน้าใหม่

type NavItem = [icon: string, label: string, href: string];
interface SideNav {
  subtitle: string;
  label: string;
  items: NavItem[];
}

const ADV = "/advisor-dashboard";
const ADM = "/admin-dashboard";
const CRS = "/course-dashboard"; // หน้าอาจารย์ประจำวิชา (แยกจากหน้าแอดมิน)

export const NOTIFICATION_SIDE_NAV: Record<string, SideNav> = {
  ADVISOR: {
    subtitle: "อาจารย์ที่ปรึกษา · ICT UP",
    label: "งานของฉัน",
    items: [
      ["grid_view", "ภาพรวม & รายชื่อนิสิต", ADV],
      ["fact_check", "Checklist รอตรวจ", `${ADV}?ws=checklist`],
      ["assignment_turned_in", "แบบตอบรับรอตรวจ", `${ADV}?ws=acceptance`],
      ["description", "CV รอคอมเมนต์", `${ADV}?ws=cv`],
      ["account_tree", "โครงสร้างหลักสูตร (UP23)", `${ADV}?ws=up23`],
      ["domain_add", "บริษัทใหม่รอตรวจ", `${ADV}?ws=companies`],
      ["leaderboard", "สรุปรายบริษัท", `${ADV}?ws=companysummary`],
    ],
  },
  SUPERVISOR: {
    subtitle: "อาจารย์นิเทศก์ · ICT UP",
    label: "งานของฉัน",
    items: [["grid_view", "ภาพรวม & รายชื่อนิสิต", `${ADV}?roleMode=SUPERVISOR`]],
  },
  COURSE_ADMIN: {
    subtitle: "อาจารย์ประจำวิชา · ICT UP",
    label: "เมนูจัดการ",
    items: [
      ["grid_view", "ภาพรวม & รายชื่อนิสิต", CRS],
      ["pending_actions", "ชั่วโมงอบรมรออนุมัติ", `${CRS}?ws=training`],
      ["assignment_turned_in", "ผลตอบรับจากบริษัท", `${CRS}?ws=acceptance`],
      ["business", "ฐานข้อมูลบริษัท", `${CRS}?ws=companies`],
      ["leaderboard", "สรุปรายบริษัท", `${CRS}?ws=companysummary`],
    ],
  },
  STAFF: {
    subtitle: "Super Admin · ICT UP",
    label: "เมนูจัดการ",
    items: [
      ["grid_view", "ภาพรวม & รายชื่อนิสิต", ADM],
      ["event_available", "กิจกรรมอบรม & Check-in", `${ADM}?ws=events`],
      ["fact_check", "แบบฟอร์มเลือกสถานประกอบการ", `${ADM}?ws=checklist`],
      ["business", "ฐานข้อมูลบริษัท", `${ADM}?ws=companies`],
      ["campaign", "ประกาศสหกิจศึกษา", `${ADM}?ws=coopjobs`],
      ["description", "ออกหนังสือ & ใบตอบรับ", `${ADM}?ws=documents`],
      ["lock_open", "รอบฝึกงาน & ปลดล็อก", `${ADM}?ws=unlock`],
      ["rule", "ตรวจสอบกับ REG", `${ADM}?ws=regcheck`],
      ["cloud_upload", "ส่งต่อระบบ Co-op", `${ADM}?ws=coop`],
      ["support_agent", "แจ้งปัญหาจากนิสิต", `${ADM}?ws=issues`],
    ],
  },
};

const esc = (v: unknown) =>
  String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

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

/** เมนูที่ทุกบทบาทมีเหมือนกัน (หน้าใช้ร่วม) — ต่อท้ายเมนูของบทบาท */
const SHARED_ITEMS: NavItem[] = [
  ["event_note", "ปฏิทินฝึกงาน", "/calendar"],
  ["notifications", "การแจ้งเตือน", "/notifications"],
];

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
      <div class="role-nav-label">${esc(nav.label)}</div>
      <nav class="role-nav" aria-label="เมนูหลัก">
        ${[...nav.items, ...SHARED_ITEMS].map(link).join("")}
      </nav>
      <div class="role-sidebar-note"><strong>${esc(SHARED_ITEMS.find((i) => i[2] === current)?.[1])}</strong>กดเมนูด้านบนเพื่อกลับไปทำงานที่หน้า Dashboard</div>`;
}
