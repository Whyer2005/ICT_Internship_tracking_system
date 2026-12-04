// แบบตอบรับ/ปฏิเสธ การรับนิสิตฝึกงาน (ฉบับเปล่าให้บริษัทกรอก) — ใส่สาขาและอีเมลอาจารย์รายวิชาของสาขานิสิต
// ต้นแบบ: public/documents/acceptance_form_base.pdf (Letter 612 x 792pt, ฟอนต์ TH Niramit AS)
//   = acceptance_form_se.pdf ที่ลบ (redact ด้วย PyMuPDF) หัวฟอร์ม "สาขาวิชาวิศวกรรมซอฟต์แวร์", อีเมลเดิม "apiwat.bu@up.ac.th"
//     และกล่องข้อความ (FreeText) ฟอนต์อื่น 20pt ที่ทับอีเมลไว้ ออกแล้ว — ไม่มีข้อความเก่าซ่อนอยู่ (copy/ค้นหาในไฟล์ได้ค่าใหม่)
//   ไฟล์ acceptance_form_se.pdf เก็บไว้ให้ OCR เทียบไฟล์เปล่าที่ดาวน์โหลดไปก่อนหน้า (acceptanceOcr.ts)
//  - หัวฟอร์มบรรทัดที่ 3: พิมพ์ "สาขาวิชา<ชื่อสาขา>" ด้วย TH Niramit AS Bold 18pt
//    กึ่งกลางแนวเดียวกับหัวฟอร์ม 2 บรรทัดบน (ตัวอักษร/ตำแหน่งตรงต้นแบบ)
//  - บรรทัดท้ายกรอบ "หรือ ส่งเอกสารมาที่ Email : <อีเมล>": พิมพ์อีเมลด้วย TH Niramit AS 15.96pt บนเส้นฐานเดียวกับ "Email :"
//  - ฟอนต์: public/fonts/THNiramitAS.ttf, THNiramitAS-Bold.ttf (ฟอนต์แห่งชาติ SIPA — ใช้/แจกจ่ายได้ฟรี)
//  - ไฟล์ที่สร้างแล้วเก็บไว้ที่ data/acceptance_forms/ (1 ไฟล์ต่อ สาขา + อีเมล) → ดาวน์โหลดซ้ำได้ไฟล์เดิมทุกไบต์
//    OCR ใช้ไฟล์ชุดนี้เทียบว่านิสิตอัปโหลด "แบบฟอร์มเปล่า" หรือไม่ (isGeneratedBlankForm)
import crypto from "crypto";
import fs from "fs";
import path from "path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFFont, PDFPage, rgb } from "pdf-lib";
import { findMajor } from "./majors";
import type { CourseInstructorContact } from "./superAdminStore";

/** อีเมลที่ต้นแบบใช้อยู่ (กล่องข้อความทับในไฟล์ต้นแบบ) — ใช้เมื่อสาขายังไม่ได้ตั้งอีเมลอาจารย์รายวิชา */
export const DEFAULT_ACCEPTANCE_EMAIL = "mathaya.ra@up.ac.th";
/** สาขาตามต้นแบบเดิม — ใช้เมื่อหาสาขานิสิตไม่เจอ */
const TEMPLATE_MAJOR_NAME = "วิศวกรรมซอฟต์แวร์";

const TEMPLATE_PATH = path.join(process.cwd(), "public", "documents", "acceptance_form_base.pdf");
const FONT_PATH = path.join(process.cwd(), "public", "fonts", "THNiramitAS.ttf");
const FONT_BOLD_PATH = path.join(process.cwd(), "public", "fonts", "THNiramitAS-Bold.ttf");
const CACHE_DIR = path.join(process.cwd(), "data", "acceptance_forms");

// พิกัดจากต้นแบบ (pt, จุดเริ่มที่มุมซ้ายล่าง) — วัดด้วย PyMuPDF
// หัวฟอร์มบรรทัดที่ 3 (สาขาวิชา...)
const HEAD_CENTER_X = 320.25; // กึ่งกลางหัวฟอร์มทั้ง 3 บรรทัด (ไม่ใช่กึ่งกลางกระดาษ)
const HEAD_BASELINE_Y = 792 - 103.1;
const HEAD_SIZE = 18;
const HEAD_MAX_WIDTH = 400; // หัวฟอร์มบรรทัดที่ 2 กว้าง ~339pt — ยาวกว่านี้ย่อขนาด
// บรรทัด "หรือ ส่งเอกสารมาที่ Email :"
const LABEL_X = 181.22; // จุดเริ่ม "Email  :  "
const LABEL = "Email  :  ";
const BASELINE_Y = 792 - 730.78;
const FONT_SIZE = 15.96;
const BOX_RIGHT = 374.5; // เส้นขอบขวาของกรอบ "กรุณาส่งแบบตอบรับ..."
const MAX_RIGHT = BOX_RIGHT - 8;

export interface AcceptanceFormOptions {
  /** ชื่อสาขาแบบสั้น เช่น "วิทยาการคอมพิวเตอร์" (ว่าง = ตามต้นแบบ) */
  majorName?: string;
  /** อีเมลรับแบบตอบรับ (ว่าง = DEFAULT_ACCEPTANCE_EMAIL) */
  email?: string;
}

function normalize(opts: AcceptanceFormOptions): Required<AcceptanceFormOptions> {
  return {
    majorName: String(opts.majorName || "").trim() || TEMPLATE_MAJOR_NAME,
    email: String(opts.email || "").trim() || DEFAULT_ACCEPTANCE_EMAIL,
  };
}

/** สาขา + อีเมลอาจารย์รายวิชาของนิสิต (ตั้งค่าในการ์ด "อาจารย์รายวิชาฝึกงาน แยกตามสาขา") */
export function acceptanceFormOptionsForMajor(
  courseInstructors: Record<string, CourseInstructorContact> | undefined,
  major?: string | null
): AcceptanceFormOptions {
  const m = findMajor(major);
  return { majorName: m?.name || "", email: m ? courseInstructors?.[m.code]?.email || "" : "" };
}

function cachePath(o: Required<AcceptanceFormOptions>): string {
  const key = crypto.createHash("sha1").update(`${o.majorName}|${o.email.toLowerCase()}`).digest("hex").slice(0, 16);
  return path.join(CACHE_DIR, `acceptance_${key}.pdf`);
}

/** พิมพ์ข้อความ (ย่อขนาดเมื่อกว้างเกิน maxWidth) */
function fitSize(font: PDFFont, text: string, size: number, maxWidth: number): number {
  const w = font.widthOfTextAtSize(text, size);
  return w > maxWidth ? Math.max(9, (size * maxWidth) / w) : size;
}

function drawMajorHeading(page: PDFPage, bold: PDFFont, majorName: string) {
  const text = `สาขาวิชา${majorName}`;
  const size = fitSize(bold, text, HEAD_SIZE, HEAD_MAX_WIDTH);
  const width = bold.widthOfTextAtSize(text, size);
  page.drawText(text, { x: HEAD_CENTER_X - width / 2, y: HEAD_BASELINE_Y, size, font: bold, color: rgb(0, 0, 0) });
}

function drawEmail(page: PDFPage, font: PDFFont, email: string) {
  const emailX = LABEL_X + font.widthOfTextAtSize(LABEL, FONT_SIZE);
  const size = fitSize(font, email, FONT_SIZE, MAX_RIGHT - emailX);
  page.drawText(email, { x: emailX, y: BASELINE_Y, size, font, color: rgb(0, 0, 0) });
}

async function renderAcceptanceForm(o: Required<AcceptanceFormOptions>): Promise<Buffer> {
  const doc = await PDFDocument.load(fs.readFileSync(TEMPLATE_PATH));
  doc.registerFontkit(fontkit);
  const page = doc.getPage(0);
  const bold = await doc.embedFont(fs.readFileSync(FONT_BOLD_PATH), { subset: true });
  drawMajorHeading(page, bold, o.majorName);
  const font = await doc.embedFont(fs.readFileSync(FONT_PATH), { subset: true });
  drawEmail(page, font, o.email);
  return Buffer.from(await doc.save());
}

/** PDF แบบตอบรับเปล่าที่ใส่สาขา/อีเมลแล้ว (สร้างครั้งแรกแล้วเก็บไว้ ครั้งต่อไปอ่านไฟล์เดิม) */
export async function getAcceptanceFormPdf(opts: AcceptanceFormOptions = {}): Promise<Buffer> {
  const o = normalize(opts);
  const file = cachePath(o);
  // สร้างใหม่ถ้าต้นแบบ/ฟอนต์ถูกแก้หลังจากสร้างไฟล์เก็บไว้
  const srcTime = Math.max(...[TEMPLATE_PATH, FONT_PATH, FONT_BOLD_PATH].map((p) => fs.statSync(p).mtimeMs));
  if (fs.existsSync(file) && fs.statSync(file).mtimeMs >= srcTime) return fs.readFileSync(file);
  const pdf = await renderAcceptanceForm(o);
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, pdf);
  return pdf;
}

/** ไฟล์ที่นิสิตอัปโหลดตรงกับแบบตอบรับเปล่าที่ระบบสร้างให้ทุกไบต์ (บริษัทยังไม่ได้กรอก) */
export function isGeneratedBlankForm(fileBuffer: Buffer): boolean {
  try {
    if (!fs.existsSync(CACHE_DIR)) return false;
    return fs.readdirSync(CACHE_DIR).some((name) => {
      if (!name.endsWith(".pdf")) return false;
      const p = path.join(CACHE_DIR, name);
      return fs.statSync(p).size === fileBuffer.length && fs.readFileSync(p).equals(fileBuffer);
    });
  } catch {
    return false;
  }
}
