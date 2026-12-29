import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ADMIN_MENU, NOTIFICATION_SIDE_NAV, adminMenuHtml, notificationSideNavHtml } from "../src/components/pages/notificationsSideNav";

const labels = (role: string) => NOTIFICATION_SIDE_NAV[role].groups.map((g) => [g.title, g.items.map((i) => i[1])]);

test("เมนูเจ้าหน้าที่: 4 กลุ่มเรียงตามความถี่ที่ใช้ + ปัญหาจากนิสิตท้ายเมนู · ไม่มีการแจ้งเตือน (ใช้กระดิ่ง)", () => {
  assert.deepEqual(labels("STAFF"), [
    ["ภาพรวม", ["ภาพรวมนิสิต", "ปฏิทินฝึกงาน"]],
    ["บริษัทและเอกสาร", ["ออกหนังสือ", "ฐานข้อมูลบริษัท", "ประกาศสหกิจ"]],
    ["เตรียมรอบฝึก", ["รอบฝึกงาน", "กิจกรรมอบรม", "แบบฟอร์ม Checklist"]],
    ["ตรวจสอบและส่งต่อ", ["เทียบกับ REG", "ส่งออก Co-op"]],
    ["", ["ปัญหาจากนิสิต"]],
  ]);
});

test("เมนูอาจารย์ประจำวิชา: งานที่ต้องตรวจ | ดูข้อมูล คั่นด้วยเส้นเดียว และไม่เห็นงานของเจ้าหน้าที่", () => {
  assert.deepEqual(labels("COURSE_ADMIN"), [
    ["", ["ภาพรวมนิสิต", "ตรวจชั่วโมงอบรม", "ผลตอบรับบริษัท"]],
    ["", ["ฐานข้อมูลบริษัท", "สรุปรายบริษัท", "ปฏิทินฝึกงาน"]],
  ]);
  const html = notificationSideNavHtml({ activeRole: "COURSE_ADMIN", department: "SE" }, "/calendar")!;
  assert.doesNotMatch(html, /side-group|ออกหนังสือ|\/admin-dashboard/);
  assert.match(html, /href="\/calendar" aria-current="page"/);
  assert.equal(html.match(/side-sep/g)?.length, 1);
  // หน้า /course-dashboard (HTML ร่วมกับเจ้าหน้าที่) เรียงเหมือนกัน
  const course = [...adminMenuHtml().matchAll(/<button type="button" id="[^"]+"( class="[^"]+")?.*?<span>([^<]+)<\/span>/g)].filter((m) => !m[1]?.includes("staff-only")).map((m) => m[2]);
  assert.deepEqual(course, labels("COURSE_ADMIN").flatMap((g) => g[1]));
});

test("เมนูอาจารย์ที่ปรึกษา: หน้า Dashboard กับหน้าที่ใช้ร่วมกันเรียงเหมือนกัน", () => {
  const want = [
    ["", ["ภาพรวมนิสิต", "Checklist รอตรวจ", "บริษัทใหม่รอตรวจ", "แบบตอบรับรอตรวจ", "หลักสูตร (UP23)", "CV รอคอมเมนต์"]],
    ["", ["สรุปรายบริษัท", "ปฏิทินฝึกงาน"]],
  ];
  assert.deepEqual(labels("ADVISOR"), want);
  const page = readFileSync("src/components/pages/AdvisorDashboardPage.tsx", "utf8");
  const nav = page.slice(page.indexOf('<nav class="role-nav"'), page.indexOf("</nav>", page.indexOf('<nav class="role-nav"')));
  const names = (html: string) => [...html.matchAll(/<\/span>\s*<span>([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(nav.split('<div class="side-sep supervisor-hidden"></div>').map((h) => ["", names(h)]), want);
});

test("ทุกเมนูมีหน้าอยู่จริง และ id ไม่ซ้ำ", () => {
  const page = readFileSync("src/components/pages/AdminDashboardPage.tsx", "utf8");
  for (const i of ADMIN_MENU.flatMap((g) => g.items)) if (!i.to.startsWith("/")) assert.ok(page.includes(`id="workspace-${i.to}"`), i.to);
  const ids = [...adminMenuHtml().matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});
