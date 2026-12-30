import assert from "node:assert/strict";
import { before, test } from "node:test";
import { ICT_MAJORS } from "../src/utils/majors";

// หนังสือราชการหน้า 2: รวมหลายสาขาในฉบับเดียว (SCRUM-172)
let build: (d: any) => string;
before(async () => {
  const g = globalThis as any;
  g.window = g;
  g.document = { getElementById: (id: string) => (id === "ict-majors-data" ? { textContent: JSON.stringify(ICT_MAJORS) } : null) };
  const file = "../src/client/components/official_letter"; // สคริปต์ฝั่งหน้าเว็บ ไม่มี export จึง import ผ่านตัวแปร
  await import(file);
  build = g.buildOfficialLetterHtml;
});

const st = (studentCode: string, major: string) => ({ studentCode, nameTh: `นิสิต ${studentCode}`, major, position: "Dev", phone: "0800000000", year: 3 });
const page2 = (students: any[]) => build({ type: "REQUEST", companyName: "บริษัท ทดสอบ", students }).split("official-acceptance-page")[1];
const order = (html: string, codes: string[]) => {
  const thai = (c: string) => c.replace(/\d/g, (d) => "๐๑๒๓๔๕๖๗๘๙"[Number(d)]);
  return codes.slice().sort((a, b) => html.indexOf(thai(a)) - html.indexOf(thai(b)));
};

test("หลายสาขา: มีคอลัมน์สาขา เรียงเป็นกลุ่มสาขา แล้วตามรหัสนิสิต", () => {
  const html = page2([st("67020009", "วิทยาการคอมพิวเตอร์"), st("67020003", "วิศวกรรมซอฟต์แวร์"), st("67020001", "CS"), st("67020002", "221 วิศวกรรมซอฟต์แวร์")]);
  assert.match(html, />สาขาวิชา<\/th>/);
  assert.deepEqual(order(html, ["67020001", "67020002", "67020003", "67020009"]), ["67020002", "67020003", "67020001", "67020009"]);
  assert.match(html, /รายชื่อนิสิตฝึกงาน<br/); // หัวเรื่องไม่ไล่ชื่อสาขา (อยู่ในคอลัมน์แล้ว)
});

test("สาขาเดียว: ตารางและลำดับเหมือนต้นแบบเดิม", () => {
  const html = page2([st("67020003", "SE"), st("67020002", "วิศวกรรมซอฟต์แวร์")]);
  assert.doesNotMatch(html, />สาขาวิชา<\/th>/);
  assert.match(html, /รายชื่อนิสิตฝึกงานสาขาวิชาวิศวกรรมซอฟต์แวร์/);
  assert.deepEqual(order(html, ["67020002", "67020003"]), ["67020003", "67020002"]);
});

test("ความกว้างตารางรวมเท่าต้นแบบ (186.6 มม.) ทั้งสองแบบ", () => {
  for (const list of [[st("1", "SE")], [st("1", "SE"), st("2", "CS")]]) {
    const w = [...page2(list).matchAll(/<col style="width:([\d.]+)mm;"/g)].map((m) => Number(m[1]));
    assert.equal(Math.round(w.reduce((a, b) => a + b, 0) * 10) / 10, 186.6);
    assert.equal(w.length, (page2(list).match(/<th /g) || []).length);
  }
});
