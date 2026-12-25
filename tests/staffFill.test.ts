import assert from "node:assert/strict";
import { test } from "node:test";
import { checklistClosedMessage, CONTACT_STAFF_TEXT, staffFillWindows, validateStaffFill } from "../src/utils/staffFill";
import { actingUserId } from "../src/utils/staffFillDb";

// เจ้าหน้าที่กรอกแทนนิสิตที่เลยกำหนด (SCRUM-189)
const TODAY = "2026-12-25";
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const win = (status: any, close = "2026-10-31", term = "2/2569") => ({ term, status, openDate: d("2026-06-16"), closeDate: d(close) });
const ok = { reason: " ได้ที่ฝึก  หลังปิดรับ ", effectiveDate: "2026-12-20", confirmedInPerson: true };

test("ต้องมีเหตุผล และยืนยันว่านิสิตมาเอง", () => {
  assert.deepEqual((validateStaffFill(ok, TODAY) as any).data, { reason: "ได้ที่ฝึก หลังปิดรับ", effectiveDate: "2026-12-20" });
  assert.match((validateStaffFill({ ...ok, reason: "  " }, TODAY) as any).error, /เหตุผล/);
  for (const v of [undefined, false, "false", 1, "on"]) assert.match((validateStaffFill({ ...ok, confirmedInPerson: v }, TODAY) as any).error, /ด้วยตนเอง/, String(v));
  assert.ok("data" in validateStaffFill({ ...ok, confirmedInPerson: "true" }, TODAY)); // จากฟอร์มแนบไฟล์
});

test("วันที่: ย้อนหลังได้ ล่วงหน้าไม่ได้ ไม่ใส่ = วันนี้", () => {
  assert.equal((validateStaffFill({ ...ok, effectiveDate: "" }, TODAY) as any).data.effectiveDate, TODAY);
  assert.match((validateStaffFill({ ...ok, effectiveDate: "2026-12-26" }, TODAY) as any).error, /ไม่เกินวันนี้/);
  assert.match((validateStaffFill({ ...ok, effectiveDate: "2026-02-31" }, TODAY) as any).error, /ไม่ถูกต้อง/);
});

test("ข้อความนิสิต: เลยกำหนด = ติดต่อพี่จอม · ยังไม่ถึงวันเปิด / ยังไม่ปลดล็อก = ข้อความเดิม · เปิดอยู่ = ว่าง", () => {
  assert.equal(checklistClosedMessage([win("EXPIRED"), win("OPEN")], TODAY), "");
  assert.equal(checklistClosedMessage([win("EXTENDED")], TODAY), "");
  assert.match(checklistClosedMessage([win("EXPIRED")], TODAY), new RegExp(`2/2569.*${CONTACT_STAFF_TEXT}`));
  assert.match(checklistClosedMessage([win("LOCKED")], TODAY), new RegExp(CONTACT_STAFF_TEXT)); // ล็อกอยู่และพ้นวันปิด
  assert.match(checklistClosedMessage([win("EXPIRED"), win("NOT_YET_OPEN", "2027-06-01", "1/2570")], TODAY), /1\/2570 .*ยังไม่ถึงวันเปิด/);
  assert.match(checklistClosedMessage([win("LOCKED", "2027-06-01")], TODAY), /ยังไม่เปิดรอบ/);
  assert.match(checklistClosedMessage([], TODAY), /ยังไม่เปิดรอบ/);
  assert.match(checklistClosedMessage([win("EXPIRED", "2026-06-01", "1/2569"), win("EXPIRED", "2026-12-01")], TODAY), /รอบ 2\/2569/); // หลายรอบ = รอบที่เพิ่งปิด
});

test("เจ้าหน้าที่เลือกได้ทุกรอบที่ยังไม่จบ", () => {
  assert.deepEqual(staffFillWindows([win("EXPIRED"), win("LOCKED"), win("OPEN"), win("COMPLETED")]).map((w) => w.status), ["EXPIRED", "LOCKED", "OPEN"]);
});

test("เจ้าของข้อมูล = คนที่ login เสมอ เว้นแต่ route ของเจ้าหน้าที่กำหนด · ค่าใน body ไม่มีผล", () => {
  const req: any = { session: { user: { id: 7 } }, body: { onBehalf: { userId: 99 } }, query: { onBehalf: "99" } };
  assert.equal(actingUserId(req), 7);
  assert.equal(actingUserId({ ...req, onBehalf: { userId: 42, studentId: 1, staffName: "x" } } as any), 42);
});
