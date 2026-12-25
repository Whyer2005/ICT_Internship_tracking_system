// status_coop.ts — แท็บ "สหกิจศึกษา" ฝั่งนิสิต (หน้า status-all)
// - ตารางประกาศรับนิสิตสหกิจ (ดูได้ทุกคน) + หน้าต่างรายละเอียด — ไม่มีข้อมูลผู้ติดต่อ HR (API ไม่ส่งมา)
// - การสมัคร: เลือกบริษัท/ตำแหน่ง + แนบ Resume / Transcript / Portfolio (ทีละ 1 ที่ · เลือกได้ทางเดียว ฝึกงาน หรือ สหกิจ)
// - สถานะใบสมัคร (เจ้าหน้าที่เปลี่ยน) + ขั้นเอกสารหลังผ่าน (ไฟล์ที่เจ้าหน้าที่แนบ) + ประวัติใบที่ไม่ผ่าน/ยกเลิก
// - ยกเลิกใบสมัครเองได้เฉพาะตอน "ส่งใบสมัครแล้ว" (หลังจากนั้นต้องให้เจ้าหน้าที่ยกเลิกให้)
// รอบเทอม / วันปิดยื่น / ช่วงฝึก = รอบออกฝึกของสาขานิสิต (รอบเดียวกับฝึกงานปกติ)
// API: GET /api/student/coop-postings, POST /api/student/coop-applications, POST /api/student/coop-applications/:id/cancel (src/api/coopRoutes.ts)
// ห่อด้วย IIFE เพราะสคริปต์ฝั่ง client ใช้ global scope ร่วมกับ status_all.js
(function () {
  const $ = (id: string) => document.getElementById(id) as any;
  if (!$('coop-student-tbody')) return;

  type Round = { term: string; status: string; statusLabel: string; isOpen: boolean; closeDate: string; internStartDate: string; internEndDate: string };
  // approvedPostingIds = ประกาศที่ Checklist สหกิจของนิสิตอาจารย์อนุมัติแล้ว → สมัครได้เฉพาะประกาศเหล่านี้ (SCRUM-173)
  type Apply = { canApply: boolean; reasons: string[]; chosenInternship: boolean; approvedPostingIds?: number[]; cv: { url: string; name: string } | null; windows: { id: number; label: string }[] };

  let postings: any[] = [];
  let student: { gpa: number | null; minGpax: number; gpaxBelowMin: boolean } = { gpa: null, minGpax: 2, gpaxBelowMin: false };
  let round: Round | null = null;
  let apply: Apply = { canApply: false, reasons: [], chosenInternship: false, cv: null, windows: [] };
  let application: any = null;
  let history: any[] = [];
  let submitting = false;

  const MAX_FILE = 10 * 1024 * 1024;

  function esc(v: unknown): string {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  }

  const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  function thaiDate(ymd: string): string {
    const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${Number(m[1]) + 543}` : '';
  }
  const thaiDateTime = (v: string) => (v ? new Date(v).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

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

  const APP_STYLE: Record<string, { bg: string; color: string; border: string; icon: string }> = {
    SUBMITTED: { bg: '#FEF3C7', color: '#92400E', border: '#FCD34D', icon: 'hourglass_top' },
    SENT_TO_COMPANY: { bg: '#E0F2FE', color: '#075985', border: '#7DD3FC', icon: 'forward_to_inbox' },
    ACCEPTED: { bg: '#DCFCE7', color: '#166534', border: '#86EFAC', icon: 'verified' },
    REJECTED: { bg: '#FEE2E2', color: '#991B1B', border: '#FCA5A5', icon: 'cancel' },
    CANCELLED: { bg: '#F1F5F9', color: '#475569', border: '#CBD5E1', icon: 'block' },
    COMPLETED: { bg: '#EEF2FF', color: '#3730A3', border: '#C7D2FE', icon: 'task_alt' },
  };

  function periodText(r: Round): string {
    if (!r.internStartDate && !r.internEndDate) return 'เจ้าหน้าที่ยังไม่กำหนดวัน';
    return `${thaiDate(r.internStartDate) || '-'} – ${thaiDate(r.internEndDate) || '-'}`;
  }

  // แถบรอบของนิสิตด้านบน (ใช้ร่วมกับฝึกงานปกติ)
  function renderRound() {
    const el = $('coop-student-round');
    if (!el) return;
    if (!round) {
      el.innerHTML = '<span class="material-icons" style="font-size:18px; color:#64748B;">event</span><span>สาขาของคุณยังไม่มีรอบออกฝึก — เจ้าหน้าที่จะเปิดรอบในแท็บรอบฝึกงาน</span>';
      return;
    }
    el.innerHTML = `<span class="material-icons" style="font-size:18px; color:#4338CA;">event</span>
      <span>รอบออกฝึกของคุณ <strong>${esc(round.term)}</strong> · ${esc(round.statusLabel)}
      ${round.closeDate ? ` · ปิดยื่น <strong>${esc(thaiDate(round.closeDate))}</strong>` : ''}
      · ช่วงฝึก ${esc(periodText(round))}</span>`;
  }

  // ---------------------------------------------------------------------
  // ส่วนสมัคร / สถานะใบสมัคร
  // ---------------------------------------------------------------------
  function fileLink(url: string, label: string) {
    return url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="color:#4338CA; font-weight:600;">${esc(label)}</a>` : '';
  }

  /** บอกวิชาที่ต้องลงทะเบียนใน REG (SCRUM-179 · ประชุม 24 ธ.ค. 2569: มีคนลงผิดวิชาแล้วไม่จบ) */
  function registerHintHtml(right: string, wrong: string): string {
    return `<div style="margin-top:10px; padding:9px 12px; border-radius:10px; background:#EEF2FF; border:1px solid #C7D2FE; font-size:12.5px; color:#312E81; display:flex; gap:8px; align-items:flex-start;">
      <span class="material-icons" style="font-size:18px;">school</span>
      <span>ลงทะเบียนใน REG ให้ตรงวิชา: <strong>วิชา${right}</strong> (ไม่ใช่${wrong}) ลงผิดวิชาอาจไม่จบ</span>
    </div>`;
  }

  function applicationCardHtml(a: any): string {
    const st = APP_STYLE[a.status] || APP_STYLE.SUBMITTED;
    const steps = [
      { key: 'SUBMITTED', label: 'ส่งใบสมัคร' },
      { key: 'SENT_TO_COMPANY', label: 'คณะส่งเอกสารให้บริษัท' },
      { key: 'ACCEPTED', label: 'ผ่านการคัดเลือก' },
    ];
    const reached = { SUBMITTED: 0, SENT_TO_COMPANY: 1, ACCEPTED: 2 }[a.status as string] ?? 0;
    const message: Record<string, string> = {
      SUBMITTED: 'เจ้าหน้าที่กำลังตรวจใบสมัคร แล้วจะส่งเอกสารให้บริษัท',
      SENT_TO_COMPANY: 'คณะส่งเอกสารของคุณให้บริษัทแล้ว — รอบริษัทพิจารณา (อาจมีการติดต่อนัดสัมภาษณ์)',
      ACCEPTED: 'ยินดีด้วย! คุณผ่านการคัดเลือก — คณะจะดำเนินการหนังสือขอความอนุเคราะห์ แบบตอบรับ และหนังสือส่งตัวให้',
    };
    // ขั้นเอกสารหลังผ่าน (เจ้าหน้าที่เลื่อนขั้น · เลิกแนบไฟล์แล้ว แต่ไฟล์ที่เคยแนบยังเปิดได้ · SCRUM-174)
    const docStepsHtml = a.status === 'ACCEPTED' && Array.isArray(a.docSteps)
      ? `<div style="margin-top:10px; padding:10px 12px; border:1px solid #E2E8F0; border-radius:12px; background:#F8FAFC;">
          <div style="font-size:12.5px; font-weight:800; color:#1E293B; margin-bottom:6px;">เอกสารจากคณะ</div>
          <div style="display:flex; flex-direction:column; gap:5px;">
            ${a.docSteps.map((d: any) => `<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:12.5px; color:${d.done ? '#166534' : '#94A3B8'};">
              <span class="material-icons" style="font-size:16px;">${d.done ? 'check_circle' : 'radio_button_unchecked'}</span>
              <span style="font-weight:${d.done ? 700 : 500};">${esc(d.done ? d.label : d.label.replace(/แล้ว$/, ''))}</span>
              ${d.done && d.at ? `<span style="color:#64748B;">(${esc(thaiDateTime(d.at))})</span>` : ''}
              ${d.done && d.url ? fileLink(d.url, `เปิด${d.fileLabel}`) : ''}
            </div>`).join('')}
          </div>
        </div>`
      : '';
    const cancelHtml = a.canCancel
      ? `<div style="margin-top:10px; display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" data-coop-cancel="${a.id}" style="color:#B91C1C; border-color:#FCA5A5;"><span class="material-icons">block</span> ยกเลิกใบสมัคร</button>
          <span style="font-size:12px; color:#64748B;">ยกเลิกเองได้จนกว่าเจ้าหน้าที่จะส่งเอกสารให้บริษัท${a.cancelUntil ? ` และไม่เกินวันปิดยื่น ${esc(thaiDate(a.cancelUntil))}` : ''}</span>
        </div>`
      : a.cancelLate
      ? `<div style="margin-top:8px; padding:8px 12px; border-radius:10px; background:#FFF7ED; border:1px solid #FED7AA; font-size:12.5px; color:#9A3412;">พ้นวันปิดยื่นของรอบแล้ว${a.cancelUntil ? ` (${esc(thaiDate(a.cancelUntil))})` : ''} — ถ้ายกเลิกตอนนี้จะ<strong>ไม่ได้ฝึกเทอมนี้ และต้องยื่นใหม่รอบหน้า</strong> ติดต่อเจ้าหน้าที่ฝ่ายฝึกงาน</div>`
      : `<div style="margin-top:8px; font-size:12px; color:#64748B;">ต้องการยกเลิกใบสมัคร? ติดต่อเจ้าหน้าที่ฝ่ายฝึกงาน (คณะส่งเอกสารให้บริษัทแล้ว ยกเลิกเองไม่ได้)</div>`;
    const docs = [
      fileLink(a.resumeUrl, 'Resume'),
      fileLink(a.transcriptUrl, 'Transcript'),
      fileLink(a.portfolioUrl, 'Portfolio'),
      fileLink(a.portfolioLink, 'ลิงก์ Portfolio'),
    ].filter(Boolean).join(' · ');
    return `<div style="border:1px solid ${st.border}; background:#FFFFFF; border-radius:14px; overflow:hidden;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; padding:10px 14px; background:${st.bg};">
        <div style="font-weight:800; color:#1E293B;">ใบสมัครสหกิจของคุณ</div>
        <span style="display:inline-flex; align-items:center; gap:4px; color:${st.color}; font-weight:800; font-size:12.5px;"><span class="material-icons" style="font-size:16px;">${st.icon}</span>${esc(a.statusLabel)}</span>
      </div>
      <div style="padding:12px 14px; font-size:13px; color:#1E293B; line-height:1.7;">
        <div><strong>${esc(a.companyName)}</strong> · ${esc(a.positionTitle)}</div>
        <div style="color:#475569; font-size:12.5px;">รอบ ${esc(a.term || '-')} · สมัครเมื่อ ${esc(thaiDateTime(a.createdAt))}</div>
        <div style="display:flex; gap:6px; flex-wrap:wrap; margin:10px 0 8px;">
          ${steps.map((s, i) => `<span style="display:inline-flex; align-items:center; gap:4px; padding:3px 10px; border-radius:999px; font-size:12px; font-weight:700;
              background:${i <= reached ? '#4338CA' : '#F1F5F9'}; color:${i <= reached ? '#FFFFFF' : '#94A3B8'};">${i + 1}. ${esc(s.label)}</span>${i < steps.length - 1 ? '<span style="color:#CBD5E1;">→</span>' : ''}`).join('')}
        </div>
        <div style="color:#334155;">${esc(message[a.status] || '')}</div>
        ${a.statusNote ? `<div style="margin-top:6px; font-size:12.5px; color:#475569;">หมายเหตุจากเจ้าหน้าที่: ${esc(a.statusNote)}</div>` : ''}
        <div style="margin-top:6px; font-size:12.5px;">เอกสารที่ส่ง: ${docs}</div>
        ${a.status === 'ACCEPTED' ? registerHintHtml('สหกิจศึกษา', 'วิชาฝึกงาน') : ''}
        ${docStepsHtml}
        ${cancelHtml}
      </div>
    </div>`;
  }

  function lockedHtml(): string {
    const intro = apply.chosenInternship
      ? 'คุณเลือกเส้นทาง <strong>ฝึกงาน</strong> แล้ว (นิสิตเลือกได้ทางเดียว) — ยังดูประกาศสหกิจได้ แต่สมัครไม่ได้'
      : 'ยังสมัครสหกิจไม่ได้ เพราะ:';
    const reasons = apply.chosenInternship ? [] : apply.reasons;
    return `<div style="display:flex; gap:10px; align-items:flex-start; padding:12px 14px; background:#F8FAFC; border:1px dashed #CBD5E1; border-radius:14px; font-size:13px; color:#334155;">
      <span class="material-icons" style="color:#94A3B8;">lock</span>
      <div>
        <div style="font-weight:700;">${intro}</div>
        ${reasons.length ? `<ul style="margin:6px 0 0; padding-left:18px; line-height:1.7;">${reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      </div>
    </div>`;
  }

  /** ประกาศที่สมัครได้: เปิดรับ + มี Checklist สหกิจที่อาจารย์อนุมัติแล้ว */
  function openPostings() {
    const approved = apply.approvedPostingIds || [];
    return postings.filter((p) => p.status === 'OPEN' && p.positions.length && approved.includes(p.id));
  }
  const isApprovedPosting = (p: any) => (apply.approvedPostingIds || []).includes(p.id);

  const COOP_FORM_CSS = `<style>
    #coop-apply-form .cf-step { display:flex; align-items:center; gap:8px; font-size:13px; font-weight:800; color:#1E1B4B; margin:0 0 10px; }
    #coop-apply-form .cf-step-no { width:22px; height:22px; border-radius:999px; background:#4F46E5; color:#fff; font-size:12px; display:inline-flex; align-items:center; justify-content:center; }
    #coop-apply-form .cf-label { font-size:12.5px; font-weight:700; color:#334155; margin-bottom:5px; display:block; }
    #coop-apply-form .cf-req { color:#DC2626; }
    #coop-apply-form .cf-doc { border:1px solid #E2E8F0; background:#fff; border-radius:14px; padding:12px; display:flex; flex-direction:column; gap:8px; min-width:0; }
    #coop-apply-form .cf-doc-head { display:flex; align-items:center; gap:8px; font-size:13px; font-weight:800; color:#1E293B; }
    #coop-apply-form .cf-doc-head .material-icons { font-size:20px; color:#4F46E5; }
    #coop-apply-form .cf-tag { margin-left:auto; font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; }
    #coop-apply-form .cf-tag-req { background:#FEF2F2; color:#B91C1C; }
    #coop-apply-form .cf-tag-opt { background:#F1F5F9; color:#64748B; }
    #coop-apply-form .cf-drop { display:flex; align-items:center; gap:10px; min-height:64px; padding:10px 12px; border:1.5px dashed #C7D2FE; border-radius:12px; background:#F8FAFF; cursor:pointer; transition:background .15s, border-color .15s; }
    #coop-apply-form .cf-drop:hover, #coop-apply-form .cf-drop.is-over { background:#EEF2FF; border-color:#6366F1; }
    #coop-apply-form .cf-file { position:absolute; width:1px; height:1px; opacity:0; overflow:hidden; pointer-events:none; }
    #coop-apply-form .cf-drop { position:relative; }
    #coop-apply-form .cf-drop:focus-within { outline:2px solid #6366F1; outline-offset:2px; }
    #coop-apply-form .cf-drop.has-file { border-style:solid; border-color:#86EFAC; background:#F0FDF4; }
    #coop-apply-form .cf-drop > .material-icons { font-size:26px; color:#6366F1; flex-shrink:0; }
    #coop-apply-form .cf-drop.has-file > .material-icons { color:#16A34A; }
    #coop-apply-form .cf-drop-text { min-width:0; flex:1; }
    #coop-apply-form .cf-drop-title { display:block; font-size:12.5px; font-weight:700; color:#312E81; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    #coop-apply-form .cf-drop.has-file .cf-drop-title { color:#166534; }
    #coop-apply-form .cf-drop-hint { display:block; font-size:11.5px; color:#64748B; }
    #coop-apply-form .cf-drop-clear { display:none; border:0; background:transparent; color:#64748B; cursor:pointer; padding:2px; border-radius:8px; }
    #coop-apply-form .cf-drop.has-file .cf-drop-clear { display:inline-flex; }
    #coop-apply-form .cf-drop-clear:hover { background:#DCFCE7; color:#991B1B; }
    #coop-apply-form .cf-opt { display:flex; gap:8px; align-items:flex-start; padding:8px 10px; border:1px solid #E2E8F0; border-radius:10px; font-size:12.5px; color:#334155; cursor:pointer; }
    #coop-apply-form .cf-opt:has(input:checked) { border-color:#6366F1; background:#EEF2FF; }
    #coop-apply-form .cf-opt input { margin-top:2px; accent-color:#4F46E5; }
    #coop-apply-form .cf-opt a { word-break:break-all; }
  </style>`;

  function dropHtml(id: string, hidden = false): string {
    return `<label class="cf-drop" for="${id}" data-drop="${id}" ${hidden ? 'style="display:none;"' : ''}>
      <span class="material-icons">upload_file</span>
      <span class="cf-drop-text">
        <span class="cf-drop-title">คลิกหรือลากไฟล์มาวาง</span>
        <span class="cf-drop-hint">PDF / JPG / PNG ไม่เกิน 10 MB</span>
      </span>
      <button type="button" class="cf-drop-clear" data-clear="${id}" title="ลบไฟล์"><span class="material-icons" style="font-size:18px;">close</span></button>
      <input type="file" id="${id}" accept=".pdf,.jpg,.jpeg,.png" class="cf-file" />
    </label>`;
  }

  function formHtml(): string {
    const label = (t: string, req = false) => `<span class="cf-label">${t}${req ? ' <span class="cf-req">*</span>' : ''}</span>`;
    const input = 'class="input-field" style="margin:0; width:100%; font-size:13px;"';
    const tag = (req: boolean) => req ? '<span class="cf-tag cf-tag-req">จำเป็น</span>' : '<span class="cf-tag cf-tag-opt">ไม่บังคับ</span>';
    return `${COOP_FORM_CSS}<form id="coop-apply-form" novalidate style="border:1px solid #C7D2FE; background:linear-gradient(180deg,#F5F7FF 0%,#FFFFFF 120px); border-radius:16px; padding:16px 18px;">
      <div style="display:flex; align-items:center; gap:12px; margin-bottom:16px;">
        <span class="material-icons" style="width:40px; height:40px; border-radius:12px; background:#4F46E5; color:#fff; display:inline-flex; align-items:center; justify-content:center; font-size:22px;">work</span>
        <div>
          <div style="font-size:15px; font-weight:800; color:#1E1B4B;">สมัครสหกิจศึกษา</div>
          <div style="font-size:12px; color:#64748B;">เลือกตำแหน่งที่ต้องการ แนบเอกสาร แล้วกดส่งใบสมัคร (สมัครได้ทีละ 1 ที่)</div>
        </div>
      </div>

      <div class="cf-step"><span class="cf-step-no">1</span>เลือกตำแหน่งที่สมัคร</div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px 14px;">
        <label>${label('บริษัท', true)}
          <select id="coop-apply-posting" ${input}>
            <option value="">— เลือกบริษัท —</option>
            ${openPostings().map((p) => `<option value="${p.id}">${esc(p.companyName)}${p.province ? ` (${esc(p.province)})` : ''}${p.applyUntil ? ` · รับถึง ${esc(thaiDate(p.applyUntil))}` : ''}</option>`).join('')}
          </select>
        </label>
        <label>${label('ตำแหน่งที่เปิดรับ', true)}
          <select id="coop-apply-position" ${input} disabled><option value="">— เลือกบริษัทก่อน —</option></select>
        </label>
        ${apply.windows.length > 1 ? `<label>${label('รอบออกฝึก', true)}
          <select id="coop-apply-window" ${input}>
            <option value="">— เลือกรอบ —</option>
            ${apply.windows.map((w) => `<option value="${w.id}">${esc(w.label)}</option>`).join('')}
          </select></label>` : ''}
      </div>

      <div class="cf-step" style="margin-top:18px;"><span class="cf-step-no">2</span>เอกสารแนบ</div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px;">
        <div class="cf-doc">
          <div class="cf-doc-head"><span class="material-icons">description</span>Resume (CV)${tag(true)}</div>
          ${apply.cv ? `<label class="cf-opt"><input type="radio" name="coop-resume-source" value="cv" checked />
              <span>ใช้ Resume ที่อัปโหลดไว้<br />${fileLink(apply.cv.url, apply.cv.name)}</span></label>
            <label class="cf-opt"><input type="radio" name="coop-resume-source" value="upload" /><span>อัปโหลดไฟล์ใหม่</span></label>`
            : '<input type="hidden" name="coop-resume-source" value="upload" />'}
          ${dropHtml('coop-apply-resume', Boolean(apply.cv))}
        </div>
        <div class="cf-doc">
          <div class="cf-doc-head"><span class="material-icons">school</span>Transcript (ใบแสดงผลการเรียน)${tag(true)}</div>
          ${dropHtml('coop-apply-transcript')}
        </div>
        <div class="cf-doc">
          <div class="cf-doc-head"><span class="material-icons">collections_bookmark</span>Portfolio${tag(false)}</div>
          ${dropHtml('coop-apply-portfolio')}
          <div style="display:flex; align-items:center; gap:8px; font-size:11.5px; color:#94A3B8;"><span style="flex:1; height:1px; background:#E2E8F0;"></span>หรือ<span style="flex:1; height:1px; background:#E2E8F0;"></span></div>
          <input type="url" id="coop-apply-portfolio-link" ${input} placeholder="วางลิงก์ เช่น GitHub / Behance / Google Drive" />
        </div>
      </div>
      ${student.gpaxBelowMin && student.gpa !== null ? `<div style="margin-top:12px; padding:9px 12px; background:#FFFBEB; border:1px solid #FCD34D; border-radius:10px; font-size:12.5px; color:#92400E;">⚠️ GPAX ของคุณ (${student.gpa.toFixed(2)}) ต่ำกว่าเกณฑ์สหกิจศึกษา (${student.minGpax.toFixed(2)}) — ยังสมัครได้ แต่โอกาสผ่านการคัดเลือกอาจลดลง</div>` : ''}
      <div id="coop-apply-error" role="alert" style="display:none; margin-top:12px; padding:9px 12px; background:#FEF2F2; border:1px solid #FECACA; border-radius:10px; color:#991B1B; font-size:12.5px;"></div>
      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; margin-top:16px; padding-top:14px; border-top:1px solid #E2E8F0;">
        <div style="display:flex; align-items:center; gap:6px; font-size:11.5px; color:#64748B; flex:1; min-width:240px;">
          <span class="material-icons" style="font-size:16px; color:#94A3B8;">merge_type</span>
          ระบบจะรวม Resume → Transcript → Portfolio เป็น PDF ไฟล์เดียวให้เจ้าหน้าที่ส่งบริษัท
        </div>
        <button type="submit" id="coop-apply-submit" class="btn btn-primary btn-md"><span class="material-icons">send</span> ส่งใบสมัคร</button>
      </div>
    </form>`;
  }

  function fmtSize(n: number): string {
    return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
  }

  // แสดงชื่อไฟล์/ขนาดในกล่องอัปโหลด · ลากไฟล์มาวางได้ · ปุ่ม x ล้างไฟล์
  function bindDropzones(form: HTMLElement) {
    form.querySelectorAll<HTMLElement>('.cf-drop').forEach((zone) => {
      const input = zone.querySelector('input[type="file"]') as HTMLInputElement;
      const title = zone.querySelector('.cf-drop-title') as HTMLElement;
      const hint = zone.querySelector('.cf-drop-hint') as HTMLElement;
      const icon = zone.querySelector(':scope > .material-icons') as HTMLElement;
      const sync = () => {
        const f = input.files?.[0];
        zone.classList.toggle('has-file', Boolean(f));
        icon.textContent = f ? 'check_circle' : 'upload_file';
        title.textContent = f ? f.name : 'คลิกหรือลากไฟล์มาวาง';
        title.title = f ? f.name : '';
        hint.textContent = f ? `${fmtSize(f.size)} · คลิกเพื่อเปลี่ยนไฟล์` : 'PDF / JPG / PNG ไม่เกิน 10 MB';
      };
      input.addEventListener('change', sync);
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('is-over');
        const files = (e as DragEvent).dataTransfer?.files;
        if (!files?.length) return;
        const dt = new DataTransfer();
        dt.items.add(files[0]);
        input.files = dt.files;
        sync();
      });
      zone.querySelector('.cf-drop-clear')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        input.value = '';
        sync();
      });
    });
  }

  function historyHtml(): string {
    if (!history.length) return '';
    return `<details style="margin-top:12px;">
      <summary style="cursor:pointer; font-size:12.5px; font-weight:700; color:#475569;">ประวัติใบสมัคร (ไม่ผ่าน / ยกเลิก / จบรอบแล้ว) (${history.length})</summary>
      <div style="display:flex; flex-direction:column; gap:6px; margin-top:8px;">
        ${history.map((h) => `<div style="padding:8px 12px; border:1px solid #E2E8F0; border-radius:10px; background:#F8FAFC; font-size:12.5px; color:#334155;">
          <strong>${esc(h.companyName)}</strong> · ${esc(h.positionTitle)} <span style="color:#94A3B8;">(สมัคร ${esc(thaiDateTime(h.createdAt))})</span>
          <span style="font-weight:700; color:${(APP_STYLE[h.status] || APP_STYLE.REJECTED).color};">· ${esc(h.statusLabel)}</span>
          ${h.statusNote ? `<div style="color:${h.status === 'REJECTED' ? '#991B1B' : '#475569'};">${h.status === 'COMPLETED' ? 'หมายเหตุ' : 'เหตุผล'}: ${esc(h.statusNote)}</div>` : ''}
        </div>`).join('')}
      </div>
    </details>`;
  }

  function renderApply() {
    const box = $('coop-student-apply');
    if (!box) return;
    let main: string;
    if (application) main = applicationCardHtml(application);
    else if (!apply.canApply) main = lockedHtml();
    // Checklist สหกิจผ่านแล้ว แต่ประกาศนั้นปิดรับ/หมดเขตไปแล้ว
    else if (!openPostings().length) main = '<div style="padding:12px 14px; background:#F8FAFC; border:1px dashed #CBD5E1; border-radius:14px; font-size:13px; color:#475569;">ประกาศที่ Checklist สหกิจของคุณผ่านแล้วปิดรับสมัครไปแล้ว — ยื่น Checklist สหกิจของบริษัทอื่นที่เปิดรับอยู่ หรือติดต่อเจ้าหน้าที่ฝ่ายฝึกงาน</div>';
    else main = formHtml();
    box.innerHTML = main + historyHtml();
    if (!application && apply.canApply) bindForm();
  }

  function fillPositions(postingId: string, selectPositionId?: number) {
    const sel = $('coop-apply-position');
    if (!sel) return;
    const p = postings.find((x) => String(x.id) === String(postingId));
    if (!p) {
      sel.innerHTML = '<option value="">— เลือกบริษัทก่อน —</option>';
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    sel.innerHTML = '<option value="">— เลือกตำแหน่ง —</option>' +
      p.positions.map((x: any) => `<option value="${x.id}">${esc(x.title)}${x.seats ? ` (รับ ${x.seats} คน)` : ''}</option>`).join('');
    if (selectPositionId) sel.value = String(selectPositionId);
    else if (p.positions.length === 1) sel.value = String(p.positions[0].id);
  }

  function showApplyError(msg: string) {
    const el = $('coop-apply-error');
    if (!el) return;
    el.textContent = msg;
    el.style.display = msg ? 'block' : 'none';
    if (msg) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function bindForm() {
    const form = $('coop-apply-form');
    if (!form) return;
    $('coop-apply-posting')?.addEventListener('change', (e: Event) => fillPositions((e.target as HTMLSelectElement).value));
    form.querySelectorAll('input[name="coop-resume-source"]').forEach((r: Element) =>
      r.addEventListener('change', () => {
        const upload = (form.querySelector('input[name="coop-resume-source"]:checked') as HTMLInputElement | null)?.value === 'upload';
        const zone = form.querySelector('[data-drop="coop-apply-resume"]') as HTMLElement | null;
        if (zone) zone.style.display = upload ? '' : 'none';
      })
    );
    bindDropzones(form);
    form.addEventListener('submit', submitApplication);
  }

  async function submitApplication(e: Event) {
    e.preventDefault();
    if (submitting) return;
    showApplyError('');
    const postingId = $('coop-apply-posting')?.value || '';
    const positionId = $('coop-apply-position')?.value || '';
    const windowSel = $('coop-apply-window');
    const source = (document.querySelector('input[name="coop-resume-source"]:checked') as HTMLInputElement | null)?.value
      || (document.querySelector('input[name="coop-resume-source"]') as HTMLInputElement | null)?.value || 'upload';
    const resume = $('coop-apply-resume')?.files?.[0];
    const transcript = $('coop-apply-transcript')?.files?.[0];
    const portfolio = $('coop-apply-portfolio')?.files?.[0];
    const link = String($('coop-apply-portfolio-link')?.value || '').trim();

    if (!postingId || !positionId) return showApplyError('กรุณาเลือกบริษัทและตำแหน่ง');
    if (windowSel && !windowSel.value) return showApplyError('กรุณาเลือกรอบออกฝึก');
    if (source === 'upload' && !resume) return showApplyError('กรุณาแนบไฟล์ Resume');
    if (!transcript) return showApplyError('กรุณาแนบไฟล์ Transcript');
    for (const [f, name] of [[resume, 'Resume'], [transcript, 'Transcript'], [portfolio, 'Portfolio']] as const) {
      if (!f) continue;
      if (!/\.(pdf|jpe?g|png)$/i.test(f.name)) return showApplyError(`${name}: รองรับเฉพาะไฟล์ PDF, JPG หรือ PNG`);
      if (f.size > MAX_FILE) return showApplyError(`${name}: ไฟล์ใหญ่เกิน 10 MB`);
    }

    const p = postings.find((x) => String(x.id) === String(postingId));
    const pos = p?.positions.find((x: any) => String(x.id) === String(positionId));
    if (!confirm(`ยืนยันส่งใบสมัครสหกิจ\n\n${p?.companyName} · ${pos?.title}\n\nเมื่อส่งแล้ว จะยื่นสถานประกอบการแบบฝึกงานไม่ได้ จนกว่าจะได้ผลว่า "ไม่ผ่าน" (เลือกได้ทางเดียว และสมัครสหกิจได้ทีละ 1 ที่)`)) return;

    const fd = new FormData();
    fd.append('positionId', positionId);
    if (windowSel) fd.append('windowId', windowSel.value);
    fd.append('resumeSource', source === 'upload' ? 'upload' : 'cv');
    if (source === 'upload' && resume) fd.append('resume', resume);
    fd.append('transcript', transcript);
    if (portfolio) fd.append('portfolio', portfolio);
    if (link) fd.append('portfolioLink', link);

    const btn = $('coop-apply-submit');
    submitting = true;
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="material-icons">hourglass_top</span> กำลังอัปโหลด...';
    }
    try {
      const res = await fetch('/api/student/coop-applications', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({ success: false, message: `เซิร์ฟเวอร์ตอบกลับ HTTP ${res.status}` }));
      if (!data.success) {
        showApplyError(data.message || 'ส่งใบสมัครไม่สำเร็จ');
        return;
      }
      alert('✅ ' + data.message);
      await load();
      $('coop-student-apply')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch {
      showApplyError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่');
    } finally {
      submitting = false;
      if (btn && document.body.contains(btn)) {
        btn.disabled = false;
        btn.innerHTML = '<span class="material-icons">send</span> ส่งใบสมัคร';
      }
    }
  }

  // ปุ่ม "สมัคร" ในตาราง -> เลือกบริษัท/ตำแหน่งในฟอร์มให้ แล้วเลื่อนขึ้นไปที่ฟอร์ม
  function pickFromTable(postingId: number, positionId: number) {
    const sel = $('coop-apply-posting');
    if (!sel) return;
    sel.value = String(postingId);
    fillPositions(String(postingId), positionId);
    $('coop-apply-form')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  // ---------------------------------------------------------------------
  // ตัวกรองตำแหน่ง / จังหวัด: พิมพ์ค้นหาหรือเลือกจากรายการ (รายการมาจากประกาศที่มีอยู่จริง + จำนวนตำแหน่ง)
  // พิมพ์แล้วตารางกรองทันที (คำที่พิมพ์ต้องอยู่ในชื่อตำแหน่ง/สายงาน หรือชื่อจังหวัด) · เลือกจากรายการ = กรองตามชื่อนั้น
  // ---------------------------------------------------------------------
  type ComboItem = { name: string; count: number; keywords?: string };
  type ComboGroup = { label?: string; items: ComboItem[] };
  const OTHER_GROUP = 'อื่น ๆ';

  const tokensOf = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);
  /** จังหวัดที่พิมพ์: ตัด "จังหวัด"/"จ." · กทม. = กรุงเทพ */
  function provinceQuery(raw: unknown): string {
    const q = String(raw ?? '').trim().replace(/^(จังหวัด|จ\.)\s*/, '').toLowerCase();
    return /^(กทม\.?|bangkok|bkk)$/.test(q) ? 'กรุงเทพ' : q;
  }
  const positionMatches = (pos: any, q: string) => {
    const hay = `${pos.title} ${pos.group || ''}`.toLowerCase();
    return tokensOf(q).every((t) => hay.includes(t));
  };
  const provinceMatches = (p: any, q: string) => !q || String(p.province || '').toLowerCase().includes(q);

  /** ประกาศในขอบเขตของติ๊ก "เฉพาะที่เปิดรับสมัคร" (ใช้นับจำนวนในรายการตัวเลือก) */
  function scopedPostings(): any[] {
    const onlyOpen = Boolean($('coop-student-only-open')?.checked);
    return postings.filter((p) => !onlyOpen || p.status === 'OPEN');
  }

  /** รายการตำแหน่ง: จัดกลุ่มตามสายงาน (กลุ่มที่มีตำแหน่งมากก่อน · "อื่น ๆ" ท้ายสุด) · ชื่อซ้ำนับรวมกัน */
  function positionOptions(): ComboGroup[] {
    const groups = new Map<string, Map<string, ComboItem>>();
    for (const p of scopedPostings()) {
      for (const pos of p.positions) {
        const label = pos.group || OTHER_GROUP;
        if (!groups.has(label)) groups.set(label, new Map());
        const items = groups.get(label)!;
        const key = String(pos.title).replace(/\s+/g, ' ').trim().toLowerCase();
        const item = items.get(key);
        if (item) item.count++;
        else items.set(key, { name: String(pos.title).trim(), count: 1 });
      }
    }
    const total = (m: Map<string, ComboItem>) => Array.from(m.values()).reduce((n, i) => n + i.count, 0);
    return Array.from(groups.entries())
      .sort(([a, am], [b, bm]) => Number(a === OTHER_GROUP) - Number(b === OTHER_GROUP) || total(bm) - total(am) || a.localeCompare(b, 'th'))
      .map(([label, m]) => ({
        label,
        items: Array.from(m.values()).sort((x, y) => y.count - x.count || x.name.localeCompare(y.name)),
      }));
  }

  /** รายการจังหวัด: เฉพาะที่มีประกาศ เรียงจากจำนวนตำแหน่งมากไปน้อย */
  function provinceOptions(): ComboGroup[] {
    const counts = new Map<string, number>();
    for (const p of scopedPostings()) {
      if (!p.province) continue;
      counts.set(p.province, (counts.get(p.province) || 0) + p.positions.length);
    }
    const items = Array.from(counts.entries())
      .map(([name, count]) => ({ name, count, keywords: name === 'กรุงเทพมหานคร' ? 'กทม bangkok' : '' }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'th'));
    return [{ items }];
  }

  function setupFilterCombo(input: HTMLInputElement, list: HTMLElement, groupsOf: () => ComboGroup[], onChange: () => void) {
    if (!input || !list || input.dataset.comboReady) return;
    input.dataset.comboReady = '1';
    let active = -1;
    const options = () => Array.from(list.querySelectorAll<HTMLElement>('.cs-combo-option'));
    const close = () => {
      list.style.display = 'none';
      active = -1;
      input.setAttribute('aria-expanded', 'false');
    };
    const pick = (value: string) => {
      input.value = value;
      close();
      onChange();
    };
    const render = (showAll: boolean) => {
      const typed = input.value.trim().toLowerCase();
      // ตัด "จังหวัด"/"จ." นำหน้า และจุดท้าย (กทม.) ก่อนเทียบกับชื่อ + คำค้นของรายการ
      const tokens = showAll ? [] : tokensOf(typed.replace(/^(จังหวัด|จ\.)\s*/, '').replace(/\.$/, ''));
      let html = '';
      for (const g of groupsOf()) {
        const items = g.items.filter((i) => {
          const hay = `${i.name} ${i.keywords || ''} ${g.label || ''}`.toLowerCase();
          return tokens.every((t) => hay.includes(t));
        });
        if (!items.length) continue;
        if (g.label) html += `<div class="cs-combo-group">${esc(g.label)}</div>`;
        html += items
          .map((i) => `<div class="cs-combo-option${i.name.toLowerCase() === typed ? ' is-selected' : ''}" role="option" data-value="${esc(i.name)}"><span>${esc(i.name)}</span><span class="cs-combo-count">${i.count} ตำแหน่ง</span></div>`)
          .join('');
      }
      list.innerHTML = html || '<div class="cs-combo-empty">ไม่มีในรายการ — ตารางกรองตามคำที่พิมพ์</div>';
      list.style.display = 'block';
      active = -1;
      input.setAttribute('aria-expanded', 'true');
      if (showAll) list.querySelector<HTMLElement>('.is-selected')?.scrollIntoView({ block: 'nearest' });
    };
    const move = (next: number) => {
      const opts = options();
      if (!opts.length) return;
      active = Math.max(0, Math.min(opts.length - 1, next));
      opts.forEach((o, i) => o.classList.toggle('is-active', i === active));
      opts[active].scrollIntoView({ block: 'nearest' });
    };
    input.addEventListener('focus', () => render(true));
    input.addEventListener('click', () => {
      if (list.style.display !== 'block') render(true);
    });
    input.addEventListener('input', () => {
      render(false);
      onChange();
    });
    input.addEventListener('keydown', (e) => {
      const open = list.style.display === 'block';
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!open) render(true);
        move(e.key === 'ArrowDown' ? active + 1 : active - 1);
      } else if (e.key === 'Enter' && open) {
        e.preventDefault();
        const opt = options()[active];
        if (opt) pick(opt.dataset.value || '');
        else close();
      } else if (e.key === 'Escape' && open) {
        e.stopPropagation();
        close();
      }
    });
    list.addEventListener('mousedown', (e) => {
      const opt = (e.target as HTMLElement).closest<HTMLElement>('.cs-combo-option');
      if (!opt) return;
      e.preventDefault(); // ไม่ให้ช่องเสียโฟกัสก่อนเลือก
      pick(opt.dataset.value || '');
    });
    input.addEventListener('blur', close);
  }

  // ---------------------------------------------------------------------
  // ตารางประกาศ (1 แถว = 1 ตำแหน่ง)
  // ---------------------------------------------------------------------
  function rows() {
    const q = String($('coop-student-search')?.value || '').trim().toLowerCase();
    const posQ = String($('coop-filter-position')?.value || '').trim();
    const provQ = provinceQuery($('coop-filter-province')?.value);
    const out: { p: any; pos: any }[] = [];
    for (const p of scopedPostings()) {
      if (!provinceMatches(p, provQ)) continue;
      for (const pos of p.positions) {
        if (posQ && !positionMatches(pos, posQ)) continue;
        if (q) {
          const hay = [p.companyName, p.companyNameEn, p.province, pos.title].join(' ').toLowerCase();
          if (!hay.includes(q)) continue;
        }
        out.push({ p, pos });
      }
    }
    return out;
  }

  function clearFilters() {
    for (const id of ['coop-student-search', 'coop-filter-position', 'coop-filter-province']) {
      const el = $(id);
      if (el) el.value = '';
    }
    render();
  }

  function render() {
    const tbody = $('coop-student-tbody');
    const summary = $('coop-student-summary');
    const list = rows();
    const clearBtn = $('coop-filter-clear');
    if (clearBtn) {
      const any = ['coop-student-search', 'coop-filter-position', 'coop-filter-province'].some((id) => String($(id)?.value || '').trim());
      clearBtn.style.display = any ? 'inline-block' : 'none';
    }
    if (summary) {
      const companies = new Set(list.map((r) => r.p.id)).size;
      summary.textContent = postings.length ? `พบ ${list.length} ตำแหน่ง จาก ${companies} บริษัท` : '';
    }
    if (postings.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center" style="padding:18px; color:#94A3B8;">ยังไม่มีประกาศรับนิสิตสหกิจศึกษา</td></tr>';
      return;
    }
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center" style="padding:18px; color:#94A3B8;">ไม่พบประกาศตามเงื่อนไข — ลองเอาติ๊ก "เฉพาะที่เปิดรับ" ออก หรือกด "ล้างตัวกรอง"</td></tr>';
      return;
    }
    const canPick = !application && apply.canApply;
    tbody.innerHTML = list
      .map(({ p, pos }) => `<tr style="${p.status !== 'OPEN' ? 'opacity:.65;' : ''}">
          <td>
            <div style="font-weight:700; color:#1E293B;">${esc(p.companyName)}</div>
            ${p.companyNameEn ? `<div style="font-size:11.5px; color:#64748B;">${esc(p.companyNameEn)}</div>` : ''}
            ${p.status !== 'OPEN' ? `<div style="margin-top:2px;">${statusChip(p)}</div>` : deadlineHtml(p)}
          </td>
          <td>${esc(pos.title)}</td>
          <td class="text-center" style="font-weight:700;">${pos.seats ?? '-'}</td>
          <td>${esc(p.province || '-')}</td>
          <td class="text-center" style="white-space:nowrap;">
            <button type="button" class="btn btn-tonal btn-sm" data-coop-detail="${p.id}:${pos.id}">ดูรายละเอียด</button>
            ${canPick && p.status === 'OPEN' && isApprovedPosting(p) ? `<button type="button" class="btn btn-primary btn-sm" data-coop-pick="${p.id}:${pos.id}" style="margin-left:4px;">สมัคร</button>` : ''}
          </td>
        </tr>`)
      .join('');
  }

  function section(title: string, body: string): string {
    if (!body) return '';
    return `<div style="margin-top:12px;">
      <div style="font-size:12.5px; font-weight:800; color:#334155; margin-bottom:4px;">${title}</div>
      <div style="font-size:13px; color:#1E293B; line-height:1.6;">${body}</div>
    </div>`;
  }
  const multiline = (s: string) => (s ? `<div style="white-space:pre-line;">${esc(s)}</div>` : '');

  function openDetail(postingId: number, positionId: number) {
    const p = postings.find((x) => x.id === postingId);
    if (!p) return;
    const pos = p.positions.find((x: any) => x.id === positionId) || p.positions[0];
    const others = p.positions.filter((x: any) => x.id !== pos?.id);

    $('coop-detail-title').textContent = p.companyName;
    $('coop-detail-subtitle').textContent = p.companyNameEn || '';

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
    const canPick = !application && apply.canApply && p.status === 'OPEN' && isApprovedPosting(p);

    // ปิดรับแล้ว → บอกช่องทางถ้าบริษัทยังมีที่ว่าง (เจ้าหน้าที่เปิดรับใหม่ได้)
    const closedNote = p.status !== 'OPEN'
      ? `<div style="margin-top:8px; padding:8px 12px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; font-size:12.5px; color:#475569;">ประกาศนี้ปิดรับแล้ว — ถ้าสนใจ ติดต่อเจ้าหน้าที่ฝ่ายฝึกงาน</div>`
      : '';
    $('coop-detail-body').innerHTML = `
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

    $('coop-detail-modal').style.display = 'flex';
    $('coop-detail-close')?.focus();
  }

  function closeDetail() {
    const modal = $('coop-detail-modal');
    if (modal) modal.style.display = 'none';
  }

  async function cancelApplication(id: number, btn: HTMLButtonElement) {
    if (!application || application.id !== id) return;
    if (!confirm(`ยืนยันยกเลิกใบสมัคร "${application.companyName} · ${application.positionTitle}"?

ใบสมัครจะย้ายไปอยู่ในประวัติ แล้วคุณสมัครที่อื่นหรือไปยื่นสถานประกอบการได้`)) return;
    const reason = prompt('เหตุผลที่ยกเลิก (ไม่บังคับ)', '');
    if (reason === null) return;
    btn.disabled = true;
    try {
      const res = await fetch(`/api/student/coop-applications/${id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({ success: false, message: 'ยกเลิกไม่สำเร็จ' }));
      alert(data.message || (data.success ? 'ยกเลิกแล้ว' : 'ยกเลิกไม่สำเร็จ'));
      await load();
    } catch {
      alert('ยกเลิกไม่สำเร็จ กรุณาลองใหม่');
      btn.disabled = false;
    }
  }

  async function load() {
    try {
      const res = await fetch('/api/student/coop-postings');
      const data = await res.json().catch(() => ({ success: false }));
      if (!data.success) throw new Error(data.message || 'โหลดไม่สำเร็จ');
      postings = data.postings || [];
      student = data.student || student;
      round = data.round || null;
      apply = data.apply || apply;
      application = data.application || null;
      history = data.history || [];
      renderRound();
      renderApply();
      render();
      // แจ้ง sidebar: จำนวนประกาศที่เปิดรับ + เส้นทางที่เลือก (ล็อกเมนูสถานประกอบการเมื่อสมัครสหกิจอยู่)
      window.dispatchEvent(new CustomEvent('status-all:coop-count', {
        detail: {
          openCount: postings.filter((p) => p.status === 'OPEN').length,
          applicationStatus: application ? application.status : null,
          chosenInternship: Boolean(apply.chosenInternship),
        },
      }));
    } catch (err: any) {
      $('coop-student-tbody').innerHTML = `<tr><td colspan="5" class="text-center" style="padding:18px; color:#991B1B;">โหลดประกาศไม่สำเร็จ (${esc(err?.message)}) — ลองรีเฟรชหน้า</td></tr>`;
    }
  }

  $('coop-student-search')?.addEventListener('input', render);
  $('coop-student-only-open')?.addEventListener('change', render);
  setupFilterCombo($('coop-filter-position'), $('coop-filter-position-list'), positionOptions, render);
  setupFilterCombo($('coop-filter-province'), $('coop-filter-province-list'), provinceOptions, render);
  $('coop-filter-clear')?.addEventListener('click', clearFilters);
  const panel = $('coop-student-tbody').closest('.status-all-panel') || document;
  panel.addEventListener('click', (e: Event) => {
    const target = e.target as HTMLElement;
    const detail = target.closest<HTMLElement>('[data-coop-detail]');
    if (detail) {
      const [postingId, positionId] = String(detail.dataset.coopDetail).split(':').map(Number);
      openDetail(postingId, positionId);
      return;
    }
    const cancelBtn = target.closest<HTMLButtonElement>('[data-coop-cancel]');
    if (cancelBtn) {
      void cancelApplication(Number(cancelBtn.dataset.coopCancel), cancelBtn);
      return;
    }
    const pick = target.closest<HTMLElement>('[data-coop-pick]');
    if (pick) {
      const [postingId, positionId] = String(pick.dataset.coopPick).split(':').map(Number);
      closeDetail();
      pickFromTable(postingId, positionId);
    }
  });
  $('coop-detail-close')?.addEventListener('click', closeDetail);
  $('coop-detail-modal')?.addEventListener('click', (e: Event) => {
    if (e.target === e.currentTarget) closeDetail();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('coop-detail-modal')?.style.display === 'flex') closeDetail();
  });

  document.addEventListener('DOMContentLoaded', load);
})();
