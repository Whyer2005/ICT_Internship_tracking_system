import { test } from "node:test";
import assert from "node:assert/strict";
import { diffSection, readSection, type RecordSnapshot, type SectionKind } from "../src/utils/stateRecords";
import { getAcceptanceFormPdf, isGeneratedBlankForm } from "../src/utils/acceptanceForm";

const snap = (rows: Array<[string, unknown, number?]>) => new Map<string, RecordSnapshot>(rows.map(([k, v, s], i) => [k, { json: JSON.stringify(v), sort: s ?? i }]));
const diff = (kind: SectionKind, before: ReturnType<typeof snap>, edit: (v: any) => any) => {
  const value: any = readSection(kind, before);
  const result = diffSection("ทดสอบ", kind, before, edit(value) ?? value);
  assert.deepEqual(readSection(kind, result.next), JSON.parse(JSON.stringify(edit(readSection(kind, before)) ?? value)), "อ่านกลับต้องได้เท่าที่บันทึก");
  return result.changes;
};

test("ไม่ได้แก้อะไร = ไม่เขียนอะไร", () => {
  assert.deepEqual(diff("map", snap([["1", { a: 1 }], ["2", { a: 2 }]]), () => undefined), []);
  assert.deepEqual(diff("list", snap([["x", { id: "x" }]]), () => undefined), []);
  assert.deepEqual(diff("one", snap([["config", { a: 1, b: 2 }]]), () => ({ b: 2, a: 1 })), [], "ต่างแค่ลำดับช่อง");
});

test("map: เขียนเฉพาะคนที่เปลี่ยน และเฉพาะช่องที่เปลี่ยน", () => {
  const changes = diff("map", snap([["1", { status: "A", note: "เดิม", old: true }], ["2", { status: "A" }]]), (m) => { m["1"].status = "B"; delete m["1"].old; return m; });
  assert.equal(changes.length, 1);
  assert.deepEqual([changes[0].key, changes[0].op, changes[0].patch, changes[0].removed], ["1", "update", { status: "B" }, ["old"]]);
  assert.deepEqual(changes[0].data, { status: "B", note: "เดิม" });
});

test("map: เพิ่ม ลบ และตั้งค่าเป็น undefined = ลบ", () => {
  const changes = diff("map", snap([["1", { a: 1 }], ["2", { a: 2 }]]), (m) => { delete m["1"]; m["2"] = undefined; m["3"] = { a: 3 }; return m; });
  assert.deepEqual(changes.map((c) => [c.op, c.key]).sort(), [["delete", "1"], ["delete", "2"], ["insert", "3"]]);
});

test("map ที่ค่าเป็นอาร์เรย์ เขียนทับทั้งรายการ", () => {
  const [c] = diff("map", snap([["1", ["ก"]]]), (m) => { m["1"].push("ข"); return m; });
  assert.deepEqual([c.op, c.patch, c.data], ["update", null, ["ก", "ข"]]);
});

test("list: เพิ่มหน้าสุด ท้ายสุด และแทรกกลาง ลำดับถูกโดยไม่ต้องเขียนรายการเดิม", () => {
  const before = snap([["a", { id: "a" }], ["b", { id: "b" }]]);
  for (const order of [["n", "a", "b"], ["a", "b", "n"], ["a", "n", "b"], ["n", "a", "m", "o", "b", "p"]]) {
    const changes = diff("list", before, () => order.map((id) => ({ id })));
    assert.ok(changes.every((c) => c.op === "insert"), order.join());
    assert.equal(changes.length, order.length - 2);
  }
});

test("list: สลับลำดับแล้วอ่านกลับได้ลำดับใหม่", () => {
  const changes = diff("list", snap([["a", { id: "a" }], ["b", { id: "b" }], ["c", { id: "c" }]]), (l) => l.reverse());
  assert.ok(changes.length > 0 && changes.every((c) => c.op === "update"));
});

test("list: ไม่มี id หรือ id ซ้ำ ต้องหยุด ไม่ให้ข้อมูลหายเงียบ ๆ", () => {
  assert.throws(() => diffSection("x", "list", new Map(), [{ name: "ไม่มี id" }]), /ไม่มี id/);
  assert.throws(() => diffSection("x", "list", new Map(), [{ id: "1" }, { id: "1" }]), /ซ้ำ/);
});

test("names: รายชื่อข้อความ", () => {
  const changes = diff("names", snap([["ก", "ก"]]), (l) => [...l, "ข"]);
  assert.deepEqual(changes.map((c) => [c.op, c.key]), [["insert", "ข"]]);
});

test("แบบตอบรับเปล่า: จำได้ว่าเป็นไฟล์เปล่าโดยไม่ต้องเก็บไฟล์ไว้ในเครื่อง", async () => {
  const instructors = { CS: { name: "ทดสอบ", phone: "", email: "cs@example.com" } };
  const blank = await getAcceptanceFormPdf({ majorName: "วิทยาการคอมพิวเตอร์", email: "cs@example.com" });
  assert.equal(await isGeneratedBlankForm(Buffer.from(blank), instructors), true);
  assert.equal(await isGeneratedBlankForm(Buffer.concat([blank, Buffer.from(" ")]), instructors), false);
  assert.equal(await isGeneratedBlankForm(Buffer.from("ไม่ใช่ PDF"), instructors), false);
});
