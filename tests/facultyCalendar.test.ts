import assert from "node:assert/strict";
import { test } from "node:test";
import * as xlsx from "xlsx";
import {
  buildCalendarSampleFile, calendarMismatches, calendarMissingSteps, defaultCalendarTerm, guessCalendarKind, guessCalendarOwners,
  isCalendarWindow, mergeCalendar, parseCalendarDates, parseCalendarSheet, systemCalendarItems, validateCalendarInput,
  type CalendarViewItem, type CalendarWindow,
} from "../src/utils/facultyCalendar";
import { ICT_MAJORS } from "../src/utils/majors";

// ปฏิทินการฝึกงานของคณะ (SCRUM-181) — ข้อความตัวอย่างตามปฏิทินจริงของเจ้าหน้าที่ เทอม 2/2569
const dates = (v: unknown) => parseCalendarDates(v).map((s) => (s.end ? `${s.start}..${s.end}` : s.start)).join(" ");
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const win = (majorCode: string, over: Partial<CalendarWindow> = {}): CalendarWindow => ({
  id: 1, term: "2/2569", majorCode, isUnlocked: true, openDate: d("2026-06-16"), closeDate: d("2026-10-31"),
  internStartDate: d("2026-11-02"), internEndDate: d("2027-02-19"), cohort: { code: "67", status: "ACTIVE" }, ...over,
});
const item = (start: string, title: string, over: Partial<CalendarViewItem> = {}): CalendarViewItem => ({
  id: 1, start, end: "", title, owners: [], target: "", note: "", kind: guessCalendarKind(title), scope: "", ...over,
});
const book = (rows: unknown[][], merges?: xlsx.Range[]) => {
  const sheet = xlsx.utils.aoa_to_sheet(rows);
  if (merges) sheet["!merges"] = merges;
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, sheet, "S");
  return xlsx.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
};

test("อ่านวันที่ไทยทุกแบบที่อยู่ในปฏิทินจริง", () => {
  assert.equal(dates("21 สิงหาคม 2569"), "2026-08-21");
  assert.equal(dates("21, 25 กันยายน 2569"), "2026-09-21 2026-09-25");
  assert.equal(dates("23 พ.ย. – 4 ธ.ค. 2569"), "2026-11-23..2026-12-04");
  assert.equal(dates("18 – 29 ม.ค. 2570"), "2027-01-18..2027-01-29");
  assert.equal(dates("1 – 5 มี.ค. 2570"), "2027-03-01..2027-03-05");
});

test("อ่านวันที่: ข้ามปี เลขไทย ปี 2 หลัก ตัวเลข ค.ศ. และวันที่ของ Excel", () => {
  assert.equal(dates("28 ธ.ค. – 3 ม.ค. 2570"), "2026-12-28..2027-01-03");
  assert.equal(dates("๑๔ ก.ย. ๖๙"), "2026-09-14");
  assert.equal(dates("14/09/2569"), "2026-09-14");
  assert.equal(dates("2026-09-14"), "2026-09-14");
  assert.equal(dates(46279), "2026-09-14"); // เลขวันที่ของ Excel
});

test("อ่านวันที่: ข้อความอื่นและวันที่ไม่มีจริง = ไม่ใช่วันที่", () => {
  for (const v of ["หมายเหตุ", "", "31 กันยายน 2569", "14 กันยายน", "ภาคเรียนที่ 2", "5 – 1 มี.ค. 2570", null]) assert.equal(dates(v), "", String(v));
});

test("เดาว่าใครต้องทำ และตรงกับขั้นไหนในระบบ", () => {
  const check = (title: string, owners: string[], kind: string) => {
    assert.deepEqual(guessCalendarOwners(title), owners, title);
    assert.equal(guessCalendarKind(title), kind, title);
  };
  check("วันสุดท้ายสถานประกอบการแจ้งผลคัดเลือกสหกิจศึกษา / วันสุดท้ายหลักสูตรส่งแบบตอบรับฝึกงาน", ["TEACHER", "COMPANY"], "ACCEPTANCE");
  check("รอบเก็บตกวันสุดท้ายนิสิตสรรหาสถานประกอบการ พร้อมยื่นรายละเอียดสำหรับฝึกงานให้กับทางหลักสูตรเพื่อตรวจสอบ", ["STUDENT"], "CHECKLIST_CLOSE");
  check("Company Engagement Day / Career Fair / Job Booth", ["STUDENT"], "OTHER");
  check("คณะสรุปรายชื่อนิสิตและสถานประกอบการ", ["STAFF"], "OTHER");
  check("หลักสูตรส่งข้อมูลอาจารย์ที่ปรึกษาและอาจารย์นิเทศก์ให้กับคณะ พร้อมทั้งแจ้งให้นิสิตทราบ", ["TEACHER"], "OTHER");
  check("คณะจัดทำหนังสือส่งตัวนิสิตสหกิจศึกษาและฝึกงาน (สำหรับฝึกงานคณะจัดส่งให้กับหลักสูตร)", ["STAFF"], "OTHER");
  check("วันแรกของการปฏิบัติสหกิจศึกษาและฝึกงาน", ["STUDENT"], "INTERN_START");
  check("วันสุดท้ายของการปฏิบัติสหกิจศึกษาและฝึกงาน", ["STUDENT"], "INTERN_END");
  check("นิเทศรอบที่ 1 (Online)", ["TEACHER"], "OTHER");
  check("สอบสหกิจศึกษาและฝึกงาน", ["STUDENT", "TEACHER"], "OTHER");
});

test("นำเข้า: ไม่มีหัวตาราง · 2 วันในช่องเดียวแยกเป็น 2 รายการ · แถวหมายเหตุข้ามพร้อมเหตุผล", () => {
  const r = parseCalendarSheet(book([
    ["21, 25 กันยายน 2569", "Internship Information System Training", "นิสิตทุกหลักสูตร", "online"],
    [46279, "วันสุดท้ายหลักสูตรส่งแบบตอบรับ", "", "ตามกำหนดการคณะ"],
    ["", "", "", ""],
    ["หมายเหตุ", "กำหนดการบางอย่างอาจมีการปรับเปลี่ยนตามความเหมาะสม", "", ""],
  ]));
  assert.deepEqual(r.rows.map((x) => [x.start, x.target, x.note]), [["2026-09-21", "นิสิตทุกหลักสูตร", "online"], ["2026-09-25", "นิสิตทุกหลักสูตร", "online"], ["2026-09-14", "", "ตามกำหนดการคณะ"]]);
  assert.deepEqual(r.skipped.map((x) => [x.rowNumber, x.reason]), [[4, "อ่านวันที่ไม่ได้"]]);
});

test("นำเข้า: มีชื่อรายงานและหัวตาราง คอลัมน์สลับกัน และช่องวันที่ผสานหลายแถว", () => {
  const r = parseCalendarSheet(book(
    [["ปฏิทินการฝึกงาน ภาคเรียนที่ 2/2569"], ["ลำดับ", "กิจกรรม", "วันที่", "หมายเหตุ"], [1, "กิจกรรม ก", "14 กันยายน 2569", "x"], [2, "กิจกรรม ข", "", ""]],
    [{ s: { r: 2, c: 2 }, e: { r: 3, c: 2 } }],
  ));
  assert.deepEqual(r.rows.map((x) => [x.start, x.title]), [["2026-09-14", "กิจกรรม ก"], ["2026-09-14", "กิจกรรม ข"]]);
  assert.throws(() => parseCalendarSheet(book([["a", "b"]])), /ไม่พบคอลัมน์วันที่/);
  assert.equal(parseCalendarSheet(buildCalendarSampleFile()).rows.length, 3);
});

test("วันจากรอบ: ทุกสาขาวันเดียวกันรวมแถวเดียว · บางสาขาต่างกันแยกแถว · หลายรุ่นบอกรุ่น", () => {
  const all = ICT_MAJORS.map((m) => win(m.code));
  assert.deepEqual(systemCalendarItems(all).map((x) => [x.kind, x.start, x.end, x.scope]), [
    ["CHECKLIST_CLOSE", "2026-06-16", "2026-10-31", "ทุกสาขา"], ["INTERN_START", "2026-11-02", "", "ทุกสาขา"], ["INTERN_END", "2027-02-19", "", "ทุกสาขา"],
  ]);
  // ไม่ได้ตั้งวันเปิด → เหลือแค่วันสุดท้าย
  assert.deepEqual(systemCalendarItems([win("SE", { openDate: null })]).slice(0, 1).map((x) => [x.start, x.end, x.title]), [["2026-10-31", "", "วันสุดท้ายยื่น Checklist สถานประกอบการ"]]);
  const mixed = systemCalendarItems([win("CS"), win("SE", { internStartDate: d("2027-04-01") })]).filter((x) => x.kind === "INTERN_START");
  assert.deepEqual(mixed.map((x) => [x.start, x.scope]), [["2026-11-02", "CS"], ["2027-04-01", "SE"]]);
  assert.equal(systemCalendarItems([win("SE"), win("SE", { cohort: { code: "68" } })])[0].scope, "SE รุ่น 67 · SE รุ่น 68");
  assert.equal(systemCalendarItems([win("SE")], true)[0].scope, "รอบฝึกของคุณ");
});

test("ไม่เอารุ่นที่ปิดแล้ว และรอบที่ล็อกอยู่ซึ่งยังไม่ได้ตั้งวันจริง", () => {
  assert.equal(isCalendarWindow(win("SE")), true);
  assert.equal(isCalendarWindow(win("SE", { cohort: { code: "69", status: "ARCHIVED" } })), false);
  assert.equal(isCalendarWindow(win("SE", { isUnlocked: false, openDate: d("2026-06-15"), closeDate: d("2026-06-15") })), false);
  assert.equal(isCalendarWindow(win("SE", { isUnlocked: false })), true);
});

test("รวมปฏิทิน: วันตรงกันแสดงแถวเดียว · วันไม่ตรงแสดงทั้งคู่และเตือนเจ้าหน้าที่", () => {
  const items = [
    item("2026-09-14", "รอบเก็บตกวันสุดท้ายนิสิตสรรหาสถานประกอบการ"),
    item("2026-11-02", "วันแรกของการปฏิบัติสหกิจศึกษาและฝึกงาน"),
  ];
  const system = systemCalendarItems(ICT_MAJORS.map((m) => win(m.code)));
  assert.deepEqual(mergeCalendar(items, system).map((x) => [x.start, x.id]), [["2026-06-16", null], ["2026-09-14", 1], ["2026-11-02", 1], ["2027-02-19", null]]);
  assert.deepEqual(calendarMismatches(items, system).map((x) => [x.kind, x.calendar, x.system, x.scope]), [["CHECKLIST_CLOSE", ["2026-09-14"], "2026-10-31", "ทุกสาขา"]]);
});

test("เจ้าหน้าที่ใส่แค่วันสุดท้าย → ยังเห็นช่วงเปิด–ปิดจากรอบ · ใส่ทั้งช่วงตรงกัน → แถวเดียว", () => {
  const system = systemCalendarItems([win("SE")]).slice(0, 1);
  const close = item("2026-10-31", "วันสุดท้ายนิสิตสรรหาสถานประกอบการ");
  assert.equal(mergeCalendar([close], system).length, 2);
  assert.equal(mergeCalendar([{ ...close, start: "2026-06-16", end: "2026-10-31" }], system).length, 1);
  assert.deepEqual(calendarMismatches([close], system), []);
});

test("บอกขั้นที่ยังไม่ได้ตั้งวัน", () => {
  const system = systemCalendarItems([win("SE")]);
  assert.deepEqual(calendarMissingSteps([], system), ["วันสุดท้ายยื่นชั่วโมงอบรม", "วันสุดท้ายขอหนังสือขอความอนุเคราะห์", "วันสุดท้ายส่งแบบตอบรับ"]);
  assert.deepEqual(calendarMissingSteps([item("2026-09-14", "วันสุดท้ายหลักสูตรส่งแบบตอบรับ")], system), ["วันสุดท้ายยื่นชั่วโมงอบรม", "วันสุดท้ายขอหนังสือขอความอนุเคราะห์"]);
});

test("เทอมเริ่มต้น: ของนิสิตก่อน แล้วเทอมที่ยังไม่จบและมีรายการ", () => {
  const terms = [
    { term: "1/2570", lastDay: "2027-10-01", hasItems: false },
    { term: "2/2569", lastDay: "2027-02-19", hasItems: true },
    { term: "1/2569", lastDay: "2026-10-01", hasItems: true },
  ];
  assert.equal(defaultCalendarTerm(terms, "1/2570", "2026-12-25"), "1/2570");
  assert.equal(defaultCalendarTerm(terms, "", "2026-12-25"), "2/2569");
  assert.equal(defaultCalendarTerm(terms, "", "2027-03-01"), "1/2570");
  assert.equal(defaultCalendarTerm(terms, "", "2030-01-01"), "1/2570");
  assert.equal(defaultCalendarTerm([], "", "2026-12-25"), "");
});

test("ตรวจฟอร์ม: วันที่ ชื่อ เทอม และตัดค่าที่ไม่รู้จักทิ้ง", () => {
  const ok = { term: "2/2569", start: "2026-09-14", end: "", title: " ประชุม ", owners: ["STAFF", "x"], kind: "x" };
  assert.deepEqual((validateCalendarInput(ok) as any).data, { term: "2/2569", start: "2026-09-14", end: "", title: "ประชุม", owners: ["STAFF"], target: "", note: "", kind: "OTHER" });
  for (const bad of [{ term: "9/1" }, { start: "" }, { start: "2026-02-31" }, { end: "2026-09-01" }, { title: "  " }, { title: "ก".repeat(301) }]) {
    assert.ok("error" in validateCalendarInput({ ...ok, ...bad }), JSON.stringify(bad).slice(0, 60));
  }
});
