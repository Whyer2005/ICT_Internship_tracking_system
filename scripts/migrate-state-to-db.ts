// ย้าย data/super_admin_state.json เข้าตาราง AppState (SCRUM-199) — ใช้ครั้งเดียว ทำแล้ว 30 ธ.ค. 2569
//   npx tsx scripts/migrate-state-to-db.ts            แสดงจำนวนที่จะย้าย ไม่เขียนข้อมูล
//   npx tsx scripts/migrate-state-to-db.ts --apply    ย้ายจริง (ทำได้เฉพาะตอนตารางยังว่าง)
//   npx tsx scripts/migrate-state-to-db.ts --verify   เทียบฐานข้อมูลกับไฟล์ทีละรายการ
// ระบุไฟล์อื่นได้ด้วย --file=<path> · แสดงเฉพาะชื่อหมวดและจำนวน ไม่แสดงข้อมูลนิสิต
import { readFileSync } from "fs";
import { isDeepStrictEqual } from "util";
import prisma from "../src/db";
import { loadSuperAdminState, saveSuperAdminState } from "../src/utils/superAdminStore";
import { SECTION_NAMES, STATE_SECTIONS } from "../src/utils/stateRecords";

const sizeOf = (section: (typeof SECTION_NAMES)[number], value: any) =>
  STATE_SECTIONS[section] === "one" ? (value ? 1 : 0) : Array.isArray(value) ? value.length : Object.keys(value || {}).length;

async function main() {
  const file = process.argv.find((a) => a.startsWith("--file="))?.slice(7) || "data/super_admin_state.json";
  const source = JSON.parse(readFileSync(file, "utf8"));
  const ignored = Object.keys(source).filter((k) => !(SECTION_NAMES as string[]).includes(k));
  if (ignored.length) console.log(`ไม่ย้าย (เลิกใช้แล้ว): ${ignored.join(", ")}`);

  if (process.argv.includes("--apply")) {
    const [{ n }] = await prisma.$queryRaw<Array<{ n: number }>>`SELECT count(*)::int AS n FROM "AppState" WHERE "section" <> '_meta'`;
    if (n > 0) throw new Error(`ตาราง AppState มีข้อมูลแล้ว ${n} แถว — ไม่ย้ายซ้ำ`);
    const state = await loadSuperAdminState();
    for (const section of SECTION_NAMES) if (source[section] !== undefined) (state as any)[section] = source[section];
    await saveSuperAdminState(state);
    console.log("ย้ายแล้ว");
  }

  const saved = process.argv.some((a) => a === "--apply" || a === "--verify") ? await loadSuperAdminState() : null;
  let bad = 0;
  for (const section of SECTION_NAMES) {
    const want = source[section];
    const line = `${section.padEnd(24)} ไฟล์ ${String(sizeOf(section, want)).padStart(4)}`;
    if (!saved) { console.log(line); continue; }
    const same = isDeepStrictEqual(saved[section], want ?? (STATE_SECTIONS[section] === "map" ? {} : []));
    if (!same) bad++;
    console.log(`${line}  ฐานข้อมูล ${String(sizeOf(section, saved[section])).padStart(4)}  ${same ? "ตรงกัน" : "ไม่ตรง"}`);
  }
  if (saved) console.log(bad ? `ไม่ตรง ${bad} หมวด` : "ตรงกันทุกหมวด");
  if (bad) process.exitCode = 1;
}

main().catch((err) => { console.error(err.message || err); process.exitCode = 1; }).finally(() => prisma.$disconnect());
