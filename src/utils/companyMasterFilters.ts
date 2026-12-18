// =====================================================================
// ตัวกรองหน้า "ฐานข้อมูลบริษัท" (Company Master Data) ของเจ้าหน้าที่
// - สายงาน: ตำแหน่งในฐานข้อมูลบริษัทเป็นข้อความที่พิมพ์เอง จึงเทียบกับชื่อตำแหน่ง/คำค้นของแต่ละกลุ่มใน jobPositions.ts
// - จังหวัด: รวมชื่อที่เขียนต่างกัน (กรุงเทพ / กทม. / กรุงเทพมหานคร) ด้วย normalizeProvince
// เซิร์ฟเวอร์เติมผลลงข้อมูลที่ส่งให้หน้าเว็บ (positionGroups, provinceKey, contactIncomplete)
// หน้าเว็บ (admin_dashboard.ts) กรองจากค่าเหล่านี้ได้เลย ไม่ต้องมีตรรกะซ้ำฝั่ง client
// =====================================================================
import { JOB_POSITION_GROUPS, JobPositionGroup } from "./jobPositions";
import { normalizeProvince } from "./thaiProvinces";

// คำทั่วไปที่มีอยู่ในหลายสายงาน — ตัดทิ้งก่อนเทียบ ไม่อย่างนั้น "Developer" จะเข้าทุกกลุ่ม
const GENERIC_WORDS = new Set([
  "developer", "engineer", "specialist", "analyst", "designer",
  "programmer", "consultant", "coordinator", "administrator", "dev",
]);
// คำที่เหลือหลังตัดคำทั่วไปแล้วแต่ยังกว้างเกิน เช่น Business Analyst → "business" จะไปชน Digital Business
const TOO_BROAD = new Set([
  "business", "system", "systems", "computer", "product", "it",
  "ข้อมูล", "ที่ปรึกษา", "ประสานงาน",
]);

const ASCII_WORD_CHAR = /[a-z0-9]/;

/** ตัวพิมพ์เล็ก, ขีด/ขีดล่างเป็นช่องว่าง (Full-Stack = full stack), ช่องว่างซ้อนเหลือช่องเดียว */
export function normalizePositionText(raw: unknown): string {
  return String(raw ?? "")
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripGenericWords(phrase: string): string {
  return phrase
    .split(" ")
    .filter((w) => !GENERIC_WORDS.has(w))
    .join(" ")
    .trim();
}

function addTerm(terms: Set<string>, raw: string) {
  const t = normalizePositionText(raw);
  if (t.length < 2 || GENERIC_WORDS.has(t) || TOO_BROAD.has(t)) return;
  terms.add(t);
}

export interface PositionGroupTerms {
  label: string;
  terms: string[];
}

/**
 * คำที่ใช้จับคู่ของแต่ละสายงาน:
 * ชื่อตำแหน่งแยกที่ / ( ) , & (ทั้งแบบเต็มและแบบตัดคำทั่วไปออก เช่น "Frontend Developer" → "frontend") + keywords
 */
export function buildPositionGroupTerms(groups: JobPositionGroup[] = JOB_POSITION_GROUPS): PositionGroupTerms[] {
  return groups.map((g) => {
    const terms = new Set<string>();
    for (const item of g.items) {
      for (const part of item.name.split(/[/(),&]/)) {
        const phrase = normalizePositionText(part);
        if (!phrase) continue;
        addTerm(terms, phrase);
        addTerm(terms, stripGenericWords(phrase));
      }
      for (const kw of (item.keywords || "").split(/\s+/)) addTerm(terms, kw);
    }
    return { label: g.label, terms: [...terms] };
  });
}

/**
 * ข้อความ (normalize แล้ว) มีคำนี้ไหม
 * - คำภาษาอังกฤษต้องขึ้นต้นคำ: "security" ไม่ชน "cybersecurity", "ai" ไม่ชน "thai"
 * - คำสั้น (≤ 3 ตัว) ต้องจบคำด้วย: "ai" ไม่ชน "airline" / คำยาวต่อท้ายได้: "test" ชน "tester", "graphic" ชน "graphics"
 * - ภาษาไทยไม่มีช่องว่างระหว่างคำ จึงเทียบแบบมีอยู่ในข้อความ
 */
export function positionTextHasTerm(text: string, term: string): boolean {
  if (!term) return false;
  const needStart = ASCII_WORD_CHAR.test(term[0]);
  const needEnd = term.length <= 3 && ASCII_WORD_CHAR.test(term[term.length - 1]);
  let from = 0;
  for (;;) {
    const idx = text.indexOf(term, from);
    if (idx === -1) return false;
    const before = idx > 0 ? text[idx - 1] : "";
    const after = text[idx + term.length] ?? "";
    const startOk = !needStart || !ASCII_WORD_CHAR.test(before);
    const endOk = !needEnd || !ASCII_WORD_CHAR.test(after);
    if (startOk && endOk) return true;
    from = idx + 1;
  }
}

let defaultGroupTerms: PositionGroupTerms[] | null = null;

/** สายงานที่ข้อความตำแหน่งงานของบริษัทเข้าข่าย (คืนชื่อกลุ่มตามลำดับใน jobPositions.ts; ไม่เข้ากลุ่มใด = []) */
export function matchJobPositionGroups(recommendedPositions: unknown, groupTerms?: PositionGroupTerms[]): string[] {
  const text = normalizePositionText(recommendedPositions);
  if (!text) return [];
  if (!groupTerms && !defaultGroupTerms) defaultGroupTerms = buildPositionGroupTerms();
  const groups = groupTerms || defaultGroupTerms || [];
  return groups.filter((g) => g.terms.some((t) => positionTextHasTerm(text, t))).map((g) => g.label);
}

const isBlank = (v: unknown) => {
  const s = String(v ?? "").trim();
  return !s || s === "-";
};

/** จังหวัดสำหรับจัดกลุ่ม: ชื่อมาตรฐาน / ค่าเดิมถ้าระบบไม่รู้จัก / "" ถ้าไม่ได้กรอก */
export function companyProvinceKey(raw: unknown): string {
  if (isBlank(raw)) return "";
  const normalized = normalizeProvince(raw);
  return normalized === null ? String(raw).trim() : normalized;
}

interface CompanyFilterSource {
  recommendedPositions?: string;
  province?: string;
  hrContactName?: string;
  hrPhone?: string;
  hrEmail?: string;
}

/** ยังไม่มีชื่อผู้ติดต่อ เบอร์โทร หรืออีเมล อย่างใดอย่างหนึ่ง (ว่าง หรือกรอกแค่ "-") */
export function isCompanyContactIncomplete(c: CompanyFilterSource): boolean {
  return isBlank(c.hrContactName) || isBlank(c.hrPhone) || isBlank(c.hrEmail);
}

/** เติมค่าที่ใช้กรองลงข้อมูลบริษัทก่อนส่งให้หน้าเว็บ (ไม่แก้ข้อมูลที่เก็บไว้) */
export function withCompanyFilterFields<T extends CompanyFilterSource>(c: T) {
  return {
    ...c,
    positionGroups: matchJobPositionGroups(c.recommendedPositions),
    provinceKey: companyProvinceKey(c.province),
    contactIncomplete: isCompanyContactIncomplete(c),
  };
}
