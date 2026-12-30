import { test } from "node:test";
import assert from "node:assert/strict";
import "../src/client/components/card_fold";

test("เลขหน้า: แสดงหน้าแรก หน้าสุดท้าย และหน้าใกล้ ๆ · 0 = จุดไข่ปลา", () => {
  const { pageNumbers } = (globalThis as any).CardFold;
  assert.deepEqual(pageNumbers(1, 1), [1]);
  assert.deepEqual(pageNumbers(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pageNumbers(1, 9), [1, 2, 3, 4, 0, 9]);
  assert.deepEqual(pageNumbers(5, 9), [1, 0, 4, 5, 6, 0, 9]);
  assert.deepEqual(pageNumbers(4, 9), [1, 2, 3, 4, 5, 0, 9]);
  assert.deepEqual(pageNumbers(9, 9), [1, 0, 6, 7, 8, 9]);
  for (let total = 1; total <= 30; total++) for (let p = 1; p <= total; p++) {
    const list = pageNumbers(p, total);
    assert.ok(list.includes(p) && list[0] === 1 && list[list.length - 1] === total, `${p}/${total}`);
    assert.ok(list.length <= 9);
  }
});

test("แบ่งหน้าตารางที่ไม่มีปุ่มย่อ: หน้าละ 10 · กรองใหม่กลับหน้า 1", () => {
  (globalThis as any).document ??= { querySelector: () => null };
  const { slice, toFirst } = (globalThis as any).CardFold;
  const list = Array.from({ length: 23 }, (_, i) => i);
  const a = slice("t", list, "x");
  assert.deepEqual([a.items.length, a.page, a.totalPages, a.total], [10, 1, 3, 23]);
  assert.deepEqual(slice("t", [], "x").items, []);
  assert.equal(slice("t", list.slice(0, 5), "y").totalPages, 1);
  toFirst("t");
  assert.equal(slice("t", list, "y").page, 1);
});
