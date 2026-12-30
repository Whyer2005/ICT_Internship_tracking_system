import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { PHOTO_SUIT_DIALOG_HTML, UNIFORM_BACKGROUND, UNIFORM_DIR, UNIFORM_TEMPLATES } from "../src/components/pages/uniformTemplates";

const dir = `public${UNIFORM_DIR}`;

test("ไฟล์ชุด: ทุกลิงก์มีไฟล์จริง และไม่มีไฟล์ในโฟลเดอร์ที่ไม่ได้ใช้", () => {
  const linked = new Set([...PHOTO_SUIT_DIALOG_HTML.matchAll(/(?:href|src|data-src|data-background)="(\/documents\/uniform\/[^"]+)"/g)].map((m) => m[1].replace(`${UNIFORM_DIR}/`, "")));
  for (const f of linked) assert.ok(existsSync(`${dir}/${f}`), `ไม่พบไฟล์ ${f}`);
  assert.deepEqual(readdirSync(dir).sort(), [...linked].sort());
});

test("ไฟล์ชุด: PNG พื้นใสและขนาด 500x631 เท่าพื้นหลัง (วางซ้อนกันได้พอดี)", () => {
  const head = (f: string) => {
    const b = readFileSync(`${dir}/${f}`);
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), colorType: b[25] };
  };
  for (const f of [UNIFORM_BACKGROUND, ...UNIFORM_TEMPLATES.map((t) => `${t.key}.png`)]) {
    const p = head(f);
    assert.deepEqual([p.width, p.height], [500, 631], f);
    if (f !== UNIFORM_BACKGROUND) assert.equal(p.colorType, 6, `${f} ต้องเป็น RGBA`);
  }
});

test("ตำแหน่งวางหน้า: ทุกชุดมีปก หรือช่องใบหน้า อย่างใดอย่างหนึ่ง และอยู่ในภาพ", () => {
  for (const { key, fit } of UNIFORM_TEMPLATES) {
    const collar = Boolean(fit.tipL && fit.tipR && fit.neckBottom);
    assert.notEqual(collar, Boolean(fit.hole), key);
    assert.ok(fit.chin[1] - fit.faceH > 0, `${key}: หน้าผากหลุดขอบบน`);
    if (collar) {
      assert.ok(fit.tipL![0] < fit.chin[0] && fit.chin[0] < fit.tipR![0], `${key}: คางต้องอยู่ระหว่างปลายปก`);
      assert.ok(fit.chin[1] < fit.neckBottom!, `${key}: คางต้องอยู่เหนือก้นคอเสื้อ`);
    }
  }
});

test("หน้าต่างใส่ชุด: ปุ่มอยู่ใต้ปุ่มอัปโหลดรูป และทุก id ที่สคริปต์ใช้มีใน HTML", () => {
  const page = readFileSync("src/components/pages/StatusAllPage.tsx", "utf8");
  assert.ok(page.indexOf('id="photo-suit-btn"') > page.indexOf("อัปโหลดรูปประจำตัว"));
  assert.match(page, /\$\{PHOTO_SUIT_DIALOG_HTML\}/);
  assert.match(page, /components\/photo_suit\.js/);
  const script = readFileSync("src/client/components/photo_suit.ts", "utf8");
  const ids = new Set([...script.matchAll(/\$\("([a-z-]+)"\)/g)].map((m) => m[1]));
  assert.ok(ids.size > 10);
  for (const id of ids) assert.ok(PHOTO_SUIT_DIALOG_HTML.includes(`id="photo-suit-${id}"`), `ไม่มี id photo-suit-${id}`);
});
