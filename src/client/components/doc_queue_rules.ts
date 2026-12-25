// ===== คิวออกหนังสือของเจ้าหน้าที่ — แบ่งกลุ่มงาน + ลำดับ (ใช้ใน admin_dashboard.ts) =====
// กลุ่มงานของนิสิต 1 คน / บริษัท 1 กลุ่ม:
//   ACTION  = เจ้าหน้าที่ต้องทำตอนนี้ (รอออกหนังสือขอความอนุเคราะห์ / รอยืนยันแบบตอบรับ / รอออกหนังสือส่งตัว)
//   BLOCKED = ถึงขั้นออกหนังสือแล้วแต่ออกไม่ได้ (ติด UP23 / ชั่วโมงอบรมไม่ครบ)
//   WAITING = รอคนอื่น (อาจารย์ที่ปรึกษา / นิสิต / บริษัท) · DONE = ออกหนังสือส่งตัวแล้ว · NONE = ยังไม่ยื่นบริษัท
// บริษัทที่มีนิสิตหลายกลุ่มงาน = ใช้กลุ่มที่เร่งด่วนที่สุด
// ฟังก์ชันคำนวณล้วน (ทดสอบที่ tests/docQueueRules.test.ts) · ไม่ประกาศ const/let ระดับบนสุด กันโหลดซ้ำแบบ SPA แล้ว error
(function () {
  type Stage = 'NONE' | 'CHECKLIST' | 'READY_FOR_REQ' | 'WAITING_RESPONSE' | 'CONFIRM_RESPONSE' | 'ACCEPTED' | 'DISPATCHED';
  type Bucket = 'ACTION' | 'BLOCKED' | 'WAITING' | 'DONE' | 'NONE';
  type Group = { name: string; province: string; items: any[] };

  const NO_COMPANY_NAMES = ['ยังไม่ยื่นบริษัท', 'รอเลือกบริษัทใหม่ (ปลดล็อกแล้ว)'];
  const BUCKETS: Bucket[] = ['ACTION', 'BLOCKED', 'WAITING', 'DONE', 'NONE'];
  const BUCKET_LABEL: Record<Bucket, string> = {
    ACTION: 'ต้องทำตอนนี้',
    BLOCKED: 'ติดปัญหา',
    WAITING: 'รอคนอื่น',
    DONE: 'เสร็จแล้ว',
    NONE: 'ยังไม่ยื่นบริษัท',
  };

  function stageOf(d: any): Stage {
    if (NO_COMPANY_NAMES.includes(d.companyName)) return 'NONE';
    if (d.dispatchLetterIssued) return 'DISPATCHED';
    if (d.companyResponseStatus === 'ACCEPTED') return 'ACCEPTED';
    if (d.companyResponseStatus === 'ADVISOR_APPROVED') return 'CONFIRM_RESPONSE';
    if (d.requestLetterIssued) return 'WAITING_RESPONSE';
    if (d.checklistStatus !== 'APPROVED') return 'CHECKLIST';
    return 'READY_FOR_REQ';
  }

  function bucketOf(d: any): Bucket {
    switch (stageOf(d)) {
      case 'NONE': return 'NONE';
      case 'DISPATCHED': return 'DONE';
      case 'CONFIRM_RESPONSE': return 'ACTION';
      case 'READY_FOR_REQ': return d.up23Blocked ? 'BLOCKED' : 'ACTION';
      case 'ACCEPTED': return d.up23Blocked || d.hoursShortfall ? 'BLOCKED' : 'ACTION';
      default: return 'WAITING';
    }
  }

  /** วันที่เข้ามาอยู่ในขั้นปัจจุบัน (ISO / YYYY-MM-DD) — '' = ไม่ทราบ */
  function sinceOf(d: any): string {
    switch (stageOf(d)) {
      case 'CHECKLIST': return d.checklistSubmittedAt || '';
      case 'READY_FOR_REQ': return d.checklistReviewedAt || '';
      case 'WAITING_RESPONSE': return d.companyResponseUploadedAt || d.requestLetterDate || '';
      case 'CONFIRM_RESPONSE': return d.advisorAcceptanceReviewedAt || d.companyResponseUploadedAt || '';
      case 'ACCEPTED': return d.companyResponseConfirmedAt || '';
      case 'DISPATCHED': return d.dispatchLetterDate || '';
      default: return '';
    }
  }

  const timeOf = (v: string): number => {
    const t = v ? new Date(v).getTime() : NaN;
    return Number.isNaN(t) ? 0 : t;
  };

  /** กลุ่มงานของบริษัท + เวลาที่ใช้เรียง (เสร็จแล้ว = ล่าสุด · อื่น ๆ = คนที่รอนานที่สุดในกลุ่มงานนั้น) · 0 = ไม่ทราบ */
  function groupInfo(items: any[]): { bucket: Bucket; since: number } {
    const bucket = BUCKETS.find((b) => items.some((d) => bucketOf(d) === b)) || 'NONE';
    const times = items.filter((d) => bucketOf(d) === bucket).map((d) => timeOf(sinceOf(d))).filter((t) => t > 0);
    if (!times.length) return { bucket, since: 0 };
    return { bucket, since: bucket === 'DONE' ? Math.max(...times) : Math.min(...times) };
  }

  /** เรียงบริษัท: WORK = งานที่ต้องทำก่อน แล้วรอนานก่อน · NAME = ชื่อ ก-ฮ · COUNT = นิสิตมากก่อน ("ยังไม่ยื่นบริษัท" ท้ายสุดเสมอ) */
  function sortGroups<T extends Group>(groups: T[], mode: string): T[] {
    const info = new Map(groups.map((g) => [g, groupInfo(g.items)]));
    const byName = (a: T, b: T) => a.name.localeCompare(b.name, 'th') || a.province.localeCompare(b.province, 'th');
    const byCount = (a: T, b: T) => b.items.length - a.items.length;
    return [...groups].sort((a, b) => {
      const x = info.get(a)!;
      const y = info.get(b)!;
      if ((x.bucket === 'NONE') !== (y.bucket === 'NONE')) return x.bucket === 'NONE' ? 1 : -1;
      if (mode === 'NAME') return byName(a, b);
      if (mode === 'COUNT') return byCount(a, b) || byName(a, b);
      const rank = BUCKETS.indexOf(x.bucket) - BUCKETS.indexOf(y.bucket);
      if (rank) return rank;
      if (!x.since !== !y.since) return x.since ? -1 : 1; // ไม่ทราบวันที่ = ท้ายกลุ่มงาน
      const time = x.bucket === 'DONE' ? y.since - x.since : x.since - y.since;
      return time || byCount(a, b) || byName(a, b);
    });
  }

  /** จำนวนวันที่รอ นับตามวันที่ในปฏิทิน (วันนี้ = 0) */
  function daysWaiting(since: number, now: number = Date.now()): number {
    if (!since) return 0;
    const day = (t: number) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
    return Math.max(0, Math.round((day(now) - day(since)) / 86400000));
  }

  (globalThis as any).DocQueueRules = { BUCKETS, BUCKET_LABEL, stageOf, bucketOf, sinceOf, groupInfo, sortGroups, daysWaiting };
})();
