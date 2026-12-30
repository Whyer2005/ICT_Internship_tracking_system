// ===== รายละเอียดประกาศสหกิจ — ใช้ร่วมกันในแท็บ "สหกิจศึกษา" (status_coop.ts) และหน้า Checklist (checklist.ts) =====
// ข้อมูลจาก GET /api/student/coop-postings (ไม่มีข้อมูลผู้ติดต่อ HR) · โครงหน้าต่างอยู่ที่ src/components/pages/coopDetailModal.ts
(function () {
  type Round = { term: string; closeDate: string; internStartDate: string; internEndDate: string };
  type Student = { gpa: number | null; minGpax: number; gpaxBelowMin: boolean };

  function esc(v: unknown): string {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  }

  const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  function thaiDate(ymd: string): string {
    const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${Number(m[1]) + 543}` : '';
  }

  const STATUS_STYLE: Record<string, { bg: string; color: string }> = {
    OPEN: { bg: '#DCFCE7', color: '#166534' },
    CLOSED: { bg: '#F1F5F9', color: '#475569' },
  };
  function statusChip(p: any): string {
    const st = STATUS_STYLE[p.status] || STATUS_STYLE.CLOSED;
    return `<span style="display:inline-block; background:${st.bg}; color:${st.color}; border-radius:999px; padding:1px 8px; font-size:11px; font-weight:700; white-space:nowrap;">${esc(p.statusLabel)}</span>`;
  }

  // วันปิดรับของบริษัท (SCRUM-177): "รับสมัครถึง …" + ป้าย "ใกล้ปิดรับ" เมื่อเหลือ ≤ 3 วัน
  function closingSoonText(p: any): string {
    return p.daysLeft === 0 ? 'วันนี้วันสุดท้าย' : `เหลือ ${p.daysLeft} วัน`;
  }
  function deadlineHtml(p: any): string {
    if (p.status !== 'OPEN' || !p.applyUntil) return '';
    const soon = p.closingSoon
      ? ` <span style="display:inline-block; background:#FEF3C7; color:#92400E; border:1px solid #FCD34D; border-radius:999px; padding:0 7px; font-size:10.5px; font-weight:700; white-space:nowrap;">ใกล้ปิดรับ · ${closingSoonText(p)}</span>`
      : '';
    return `<div style="font-size:11.5px; color:#64748B; margin-top:2px;">รับสมัครถึง ${esc(thaiDate(p.applyUntil))}${soon}</div>`;
  }

  function periodText(r: Round): string {
    if (!r.internStartDate && !r.internEndDate) return 'เจ้าหน้าที่ยังไม่กำหนดวัน';
    return `${thaiDate(r.internStartDate) || '-'} – ${thaiDate(r.internEndDate) || '-'}`;
  }

  function section(title: string, body: string): string {
    if (!body) return '';
    return `<div style="margin-top:12px;">
      <div style="font-size:12.5px; font-weight:800; color:#334155; margin-bottom:4px;">${title}</div>
      <div style="font-size:13px; color:#1E293B; line-height:1.6;">${body}</div>
    </div>`;
  }
  const multiline = (s: string) => (s ? `<div style="white-space:pre-line;">${esc(s)}</div>` : '');

  /** เนื้อหาในหน้าต่าง · canPick = แสดงปุ่ม "สมัครตำแหน่งนี้" */
  function bodyHtml(p: any, positionId: number | null, student: Student, round: Round | null, canPick = false): string {
    const pos = p.positions.find((x: any) => x.id === positionId) || p.positions[0];
    const others = p.positions.filter((x: any) => x.id !== pos?.id);

    const warnings: string[] = [];
    if (student.gpaxBelowMin && student.gpa !== null) {
      warnings.push(`GPAX ของคุณ (${student.gpa.toFixed(2)}) ต่ำกว่าเกณฑ์สหกิจศึกษา (${student.minGpax.toFixed(2)}) — ยังสมัครได้ แต่โอกาสผ่านการคัดเลือกอาจลดลง`);
    }
    const roundInfo = round
      ? `<div>รอบ ${esc(round.term)}${round.closeDate ? ` · ปิดยื่น ${esc(thaiDate(round.closeDate))}` : ''}</div><div>ช่วงฝึก ${esc(periodText(round))}</div>
         <div style="font-size:12px; color:#64748B;">ตามรอบออกฝึกของสาขาคุณ (เหมือนฝึกงานปกติ)</div>`
      : 'สาขาของคุณยังไม่มีรอบออกฝึก';
    const qualifications = `<div>เปิดรับทุกสาขา · GPAX ขั้นต่ำ ${student.minGpax.toFixed(2)}</div>` + multiline(p.qualifications);
    const place = [
      p.address ? multiline(p.address) : '',
      p.province ? `<div>${p.province === 'ต่างประเทศ' ? 'ต่างประเทศ' : `จังหวัด${esc(p.province)}`}</div>` : '',
      p.website ? `<div><a href="${esc(p.website)}" target="_blank" rel="noopener noreferrer">${esc(p.website)}</a></div>` : '',
    ].join('');
    // ปิดรับแล้ว → บอกช่องทางถ้าบริษัทยังมีที่ว่าง (เจ้าหน้าที่เปิดรับใหม่ได้)
    const closedNote = p.status !== 'OPEN'
      ? `<div style="margin-top:8px; padding:8px 12px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; font-size:12.5px; color:#475569;">ประกาศนี้ปิดรับแล้ว — ถ้าสนใจ ติดต่อเจ้าหน้าที่ฝ่ายฝึกงาน</div>`
      : '';
    return `
      <div>${statusChip(p)}</div>${deadlineHtml(p)}${closedNote}
      ${warnings.map((w) => `<div style="margin-top:10px; padding:9px 12px; background:#FFFBEB; border:1px solid #FCD34D; border-radius:10px; font-size:12.5px; color:#92400E;">⚠️ ${esc(w)}</div>`).join('')}
      ${pos ? `<div style="margin-top:12px; padding:12px 14px; background:#F5F7FF; border:1px solid #C7D2FE; border-radius:12px;">
        <div style="font-size:15px; font-weight:800; color:#1E1B4B;">${esc(pos.title)}</div>
        <div style="font-size:12.5px; color:#475569; margin-top:2px;">รับ ${pos.seats ? `${pos.seats} คน` : '(ไม่ระบุจำนวน)'}</div>
        ${pos.description ? `<div style="font-size:13px; color:#1E293B; margin-top:6px; white-space:pre-line;">${esc(pos.description)}</div>` : ''}
      </div>` : ''}
      ${others.length ? section('ตำแหน่งอื่นของบริษัทนี้', others.map((x: any, i: number) => `<div style="display:flex; gap:4px;"><span style="flex:0 0 auto; min-width:20px; color:#64748B; font-variant-numeric:tabular-nums;">${i + 1}.</span><span style="min-width:0;">${esc(x.title)} <span style="color:#64748B;">· ${x.seats ? `${x.seats} คน` : 'ไม่ระบุ'}</span></span></div>`).join('')) : ''}
      ${section('คุณสมบัติ', qualifications)}
      ${section('สวัสดิการ', multiline(p.benefits))}
      ${section('รอบและช่วงเวลาฝึก', roundInfo)}
      ${section('สถานที่', place)}
      ${section('เกี่ยวกับบริษัท', multiline(p.description))}
      ${canPick && pos ? `<div style="display:flex; justify-content:flex-end; margin-top:16px;"><button type="button" class="btn btn-primary btn-md" data-coop-pick="${p.id}:${pos.id}"><span class="material-icons">send</span> สมัครตำแหน่งนี้</button></div>` : ''}`;
  }

  (window as any).CoopPostingDetail = { esc, thaiDate, statusChip, deadlineHtml, periodText, bodyHtml };
})();
