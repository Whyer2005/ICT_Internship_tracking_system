// shared_side_nav.ts — ตรวจแถบเมนูด้านซ้ายของหน้าที่ใช้ร่วมทุกบทบาท (/notifications, /calendar)
// เมนูสร้างใน HTML ตั้งแต่แรก (src/components/pages/notificationsSideNav.ts) จากผู้ใช้ใน PageShell
// ที่นี่ตรวจซ้ำกับ /auth/me: บทบาท/สาขาไม่ตรงกับเมนูที่แสดง (data-nav-sig) → เก็บผู้ใช้ล่าสุดแล้วโหลดหน้าใหม่ (เมนูถูกชุด)
(function () {
  /** ต้องตรงกับ notificationSideNavKey ใน notificationsSideNav.ts */
  function sideNavKey(user: any): string {
    const r = String(user.activeRole || user.role || '').toUpperCase();
    if (r === 'SUPERVISOR' || r === 'ADVISOR') return r;
    if (r === 'STAFF' || r === 'FACULTY_STAFF') return 'STAFF';
    if (r === 'COURSE_ADMIN' || r === 'COURSE_INSTRUCTOR') return 'COURSE_ADMIN';
    if (r === 'ADMIN') return user.department ? 'COURSE_ADMIN' : 'STAFF';
    return 'STUDENT';
  }

  async function verify() {
    const aside = document.querySelector('aside[data-nav-sig]') as HTMLElement | null;
    if (!aside) return;
    let user: any = null;
    try {
      const res = await fetch('/auth/me');
      const data = await res.json();
      if (data && data.authenticated) user = data.user;
    } catch (_) {
      return;
    }
    if (!user) return;
    if (aside.dataset.navSig === `${sideNavKey(user)}|${user.department || ''}`) return;
    try {
      window.sessionStorage.setItem('ict:auth-me', JSON.stringify(user));
    } catch (_) {}
    window.location.reload();
  }

  verify();
})();
