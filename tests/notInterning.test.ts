import test from "node:test";
import assert from "node:assert/strict";
import {
  NOT_INTERNING_DETAIL_MAX,
  buildNotInterningReason,
  isNotInterningReasonCode,
  notInterningBatchMessage,
  notInterningBlockedCode,
  notInterningBlockedReason,
  systemStatusText,
} from "../src/utils/notInterning";

test("buildNotInterningReason: ตัวเลือกปกติ ไม่มีรายละเอียด = ชื่อตัวเลือก", () => {
  assert.deepEqual(buildNotInterningReason("FAILED_COURSE", ""), { reason: "ติด F / ต้องลงเรียนซ้ำ" });
  assert.deepEqual(buildNotInterningReason("POSTPONED", undefined), { reason: "เลื่อนแผนการฝึก" });
});

test("buildNotInterningReason: ตัวเลือกปกติ + รายละเอียด = ต่อท้ายด้วยขีด และยุบช่องว่าง", () => {
  assert.deepEqual(buildNotInterningReason("FAILED_COURSE", "  วิชา  SE301 "), {
    reason: "ติด F / ต้องลงเรียนซ้ำ — วิชา SE301",
  });
});

test("buildNotInterningReason: อื่น ๆ ต้องพิมพ์รายละเอียด และเก็บเฉพาะรายละเอียด", () => {
  assert.ok("error" in buildNotInterningReason("OTHER", "   "));
  assert.deepEqual(buildNotInterningReason("OTHER", "ไปแลกเปลี่ยนต่างประเทศ"), { reason: "ไปแลกเปลี่ยนต่างประเทศ" });
});

test("buildNotInterningReason: ไม่เลือกเหตุผล / รหัสไม่ถูกต้อง / ยาวเกิน = error", () => {
  assert.ok("error" in buildNotInterningReason("", "x"));
  assert.ok("error" in buildNotInterningReason("DROP", "x"));
  assert.ok("error" in buildNotInterningReason("PERSONAL", "ก".repeat(NOT_INTERNING_DETAIL_MAX + 1)));
  assert.ok("reason" in buildNotInterningReason("PERSONAL", "ก".repeat(NOT_INTERNING_DETAIL_MAX)));
});

test("isNotInterningReasonCode", () => {
  assert.equal(isNotInterningReasonCode("OTHER"), true);
  assert.equal(isNotInterningReasonCode("other"), false);
  assert.equal(isNotInterningReasonCode(null), false);
});

test("notInterningBlockedReason: ตั้งได้ก่อนออกหนังสือส่งตัวเท่านั้น", () => {
  assert.equal(notInterningBlockedReason({ dispatchStageKey: null }), null);
  assert.equal(notInterningBlockedReason({ dispatchStageKey: "request_letter_issued" }), null);
  assert.equal(notInterningBlockedReason({ dispatchStageKey: "acceptance_uploaded" }), null);
  assert.match(notInterningBlockedReason({ dispatchStageKey: "dispatch_letter_issued" }) || "", /ออกหนังสือส่งตัวแล้ว/);
  assert.match(notInterningBlockedReason({ dispatchStageKey: "dispatched" }) || "", /ออกหนังสือส่งตัวแล้ว/);
});

test("notInterningBlockedReason: นิสิตที่ดรอปตั้งไม่ได้", () => {
  assert.match(notInterningBlockedReason({ isDropped: true, dispatchStageKey: null }) || "", /ดรอป/);
});

test("notInterningBlockedCode: ดรอปมาก่อนออกหนังสือส่งตัว", () => {
  assert.equal(notInterningBlockedCode({}), null);
  assert.equal(notInterningBlockedCode({ dispatchStageKey: "acceptance_uploaded" }), null);
  assert.equal(notInterningBlockedCode({ dispatchStageKey: "dispatched" }), "DISPATCHED");
  assert.equal(notInterningBlockedCode({ isDropped: true, dispatchStageKey: "dispatched" }), "DROPPED");
});

test("notInterningBatchMessage: สรุปจำนวนที่ตั้งได้และที่ข้าม", () => {
  assert.equal(notInterningBatchMessage(true, 5, {}), 'ตั้งเป็น "ยังไม่ไปฝึกงาน" 5 คน');
  assert.equal(
    notInterningBatchMessage(true, 3, { DISPATCHED: 1, DROPPED: 1, OUT_OF_SCOPE: 0 }),
    'ตั้งเป็น "ยังไม่ไปฝึกงาน" 3 คน · ข้าม 2 คน (ดรอปอยู่ 1 · ออกหนังสือส่งตัวแล้ว 1)'
  );
  assert.equal(
    notInterningBatchMessage(false, 1, { NOT_SET: 2 }),
    'ยกเลิกสถานะ "ยังไม่ไปฝึกงาน" 1 คน · ข้าม 2 คน (ไม่ได้อยู่ในสถานะนี้ 2)'
  );
});

test("systemStatusText: ดรอป > ยังไม่ไปฝึกงาน > ปกติ", () => {
  assert.equal(systemStatusText({}), "ปกติ");
  assert.equal(systemStatusText({ notInterning: true, notInterningReason: "เลื่อนแผนการฝึก" }), "ยังไม่ไปฝึกงาน (เลื่อนแผนการฝึก)");
  assert.equal(systemStatusText({ notInterning: true }), "ยังไม่ไปฝึกงาน");
  assert.equal(
    systemStatusText({ isDropped: true, dropReason: "ถอนรายวิชาฝึกงาน", notInterning: true, notInterningReason: "x" }),
    "ดรอป (ถอนรายวิชาฝึกงาน)"
  );
  // ล้างสถานะแล้ว (ปิดรุ่น) แต่ยังเก็บเหตุผลเป็นประวัติ = ปกติ
  assert.equal(systemStatusText({ notInterning: false, notInterningReason: "เลื่อนแผนการฝึก" }), "ปกติ");
});
