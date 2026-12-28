// =====================================================================
// API: รอบส่งหนังสือต่อเทอม (SCRUM-140 · CR-078 · BR-48) — /api/admin/super-admin/letter-rounds
// อ่านมากับ /super-admin/overview (letterRounds) · บันทึกได้เฉพาะเจ้าหน้าที่ฝ่ายฝึกงาน
// =====================================================================
import express, { Request, Response } from "express";
import prisma from "../db";
import { requireStaffOnly } from "../auth/requireStaffOnly";
import { dispatchDueDate, emptyTermRounds, nextInternStart, roundsByTerm, suggestedDispatch, toRoundRows, validateTermRounds, type RoundSpan, type TermRounds } from "../utils/letterRounds";
import { termSortKey, todayYmdBangkok, ymd } from "../utils/internshipWindowRules";

/** รอบของเทอมที่ระบุ (ใช้ตอนออกหนังสือ — โหลดไม่ได้ต้อง error ไม่ใช่เดาว่าไม่มีรอบ) */
export async function loadTermRounds(terms: string[]): Promise<Map<string, TermRounds>> {
  const list = [...new Set(terms.filter(Boolean))];
  return list.length ? roundsByTerm(await prisma.letterRound.findMany({ where: { term: { in: list } } })) : new Map();
}

export interface OverviewTerm extends TermRounds {
  internStart: string;
  /** หนังสือส่งตัวควรออกภายในวันนี้ (ก่อนเริ่มฝึก 2 สัปดาห์) */
  dispatchDue: string;
  /** ช่วงที่เติมให้ในฟอร์มเมื่อยังไม่เคยตั้ง — ยังไม่มีผลจนกว่าเจ้าหน้าที่กดบันทึก */
  dispatchSuggest: RoundSpan | null;
}

/** ข้อมูลรอบทุกเทอมสำหรับหน้าเจ้าหน้าที่ — โหลดไม่ได้ = ไม่มีรอบ หน้าต้องเปิดได้ */
export async function letterRoundsOverview(): Promise<{ today: string; map: Map<string, TermRounds>; terms: OverviewTerm[]; defaultTerm: string }> {
  const today = todayYmdBangkok();
  try {
    const [rows, windows] = await Promise.all([
      prisma.letterRound.findMany(),
      prisma.internshipWindow.findMany({ select: { term: true, internStartDate: true, cohort: { select: { status: true } } } }),
    ]);
    const map = roundsByTerm(rows);
    const starts = new Map<string, string[]>([...map.keys()].map((t) => [t, []]));
    for (const w of windows) {
      if (w.cohort.status === "ARCHIVED" && !map.has(w.term)) continue;
      starts.set(w.term, [...(starts.get(w.term) || []), ymd(w.internStartDate)]);
    }
    const terms = [...starts]
      .map(([term, list]): [string, string] => [term, nextInternStart(list, today)])
      .sort(([a], [b]) => termSortKey(a) - termSortKey(b))
      .map(([term, internStart]) => ({ ...(map.get(term) || emptyTermRounds(term)), internStart, dispatchDue: dispatchDueDate(internStart), dispatchSuggest: suggestedDispatch(internStart, today) }));
    // เปิดหน้ามาเห็นเทอมที่ถึงรอบอยู่ก่อน → เทอมที่กำลังจะออกฝึก → เทอมล่าสุด
    const inRound = (t: OverviewTerm) => [...t.request, t.dispatch].some((r) => r && today >= r.start && today <= r.end);
    const next = terms.find(inRound) || terms.find((t) => t.internStart >= today) || terms[terms.length - 1];
    return { today, map, terms, defaultTerm: next?.term || "" };
  } catch (err) {
    console.error("load letter rounds error:", err);
    return { today, map: new Map(), terms: [], defaultTerm: "" };
  }
}

export const letterRoundRouter = express.Router();

letterRoundRouter.put("/", requireStaffOnly("เฉพาะเจ้าหน้าที่ฝ่ายฝึกงาน (Staff) เท่านั้นที่ตั้งรอบส่งหนังสือได้"), async (req: Request, res: Response) => {
  try {
    const input = validateTermRounds(req.body);
    if ("error" in input) return res.status(400).json({ success: false, message: input.error });
    const { term } = input.data;
    const updatedBy = String(req.session.user?.username || req.session.user?.email || "Staff");
    await prisma.$transaction([
      prisma.letterRound.deleteMany({ where: { term } }),
      prisma.letterRound.createMany({ data: toRoundRows(input.data).map((r) => ({ ...r, updatedBy })) }),
    ]);
    res.json({ success: true, message: `บันทึกรอบส่งหนังสือ เทอม ${term} แล้ว` });
  } catch (err) {
    console.error("PUT letter-rounds error:", err);
    res.status(500).json({ success: false, message: "บันทึกรอบส่งหนังสือไม่สำเร็จ" });
  }
});
