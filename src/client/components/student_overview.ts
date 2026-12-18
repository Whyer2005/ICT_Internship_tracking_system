// @ts-nocheck
// student_overview.js - Lightbox "ภาพรวมการฝึกงาน" ของนิสิต 1 คน (ปุ่มดวงตาในรายชื่อนิสิต)
// ใช้ร่วมกัน: หน้าอาจารย์ประจำวิชา / เจ้าหน้าที่ (admin_dashboard) และอาจารย์ที่ปรึกษา (advisor_dashboard)
// ข้อมูล: GET /api/admin/students/:id (อาจารย์ที่ปรึกษาเรียก GET ได้ — requireAdmin)
// แสดง: สถานะการยื่น + วันสัมภาษณ์ต่อบริษัท · ขั้นเอกสาร (หนังสือขอความอนุเคราะห์ → แบบตอบรับ → หนังสือส่งตัว → ส่งตัวแล้ว)
//       · สถานประกอบการที่ฝึกจริง · สหกิจศึกษา (ถ้ามี)
// ไม่ประกาศ const/let ระดับบนสุด เพื่อให้โหลดซ้ำแบบ SPA ได้โดยไม่ error (แบบเดียวกับ acceptance_review.js)

window.IctStudentOverview = {
  esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  },

  /** วันที่ไทย: "YYYY-MM-DD" หรือ ISO → "3 ธ.ค. 2569" (withTime = เพิ่มเวลา) */
  fmtDate(v, withTime) {
    if (!v) return '';
    const s = String(v);
    const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : new Date(s);
    if (Number.isNaN(d.getTime())) return s;
    const opts = { day: 'numeric', month: 'short', year: 'numeric' };
    if (withTime) Object.assign(opts, { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleString('th-TH', opts) + (withTime ? ' น.' : '');
  },

  SUBMISSION: {
    NOT_SUBMITTED: ['ยังไม่ได้ยื่น', 'gray'],
    SUBMITTED_WAITING: ['ยื่นแล้ว รอสัมภาษณ์', 'blue'],
    INTERVIEWED_PENDING: ['สัมภาษณ์แล้ว รอผล', 'amber'],
    INTERVIEW_PASSED: ['สัมภาษณ์ผ่านแล้ว', 'green'],
    INTERVIEW_FAILED_REAPPLIED: ['สัมภาษณ์ไม่ผ่าน ยื่นเพิ่มแล้ว', 'red'],
  },

  CHECKLIST: {
    PENDING: ['Checklist รอตรวจ', 'amber'],
    APPROVED: ['Checklist ผ่าน', 'green'],
    REJECTED: ['Checklist ไม่ผ่าน', 'red'],
  },

  RESPONSE: {
    NOT_SENT: ['ยังไม่ส่งหนังสือ', 'gray'],
    WAITING_RESPONSE: ['รอแบบตอบรับจากบริษัท', 'amber'],
    WAITING_ADVISOR_APPROVAL: ['รออาจารย์ที่ปรึกษาตรวจแบบตอบรับ', 'amber'],
    ADVISOR_APPROVED: ['อาจารย์ที่ปรึกษาผ่าน · รอเจ้าหน้าที่ยืนยัน', 'blue'],
    ACCEPTED: ['เจ้าหน้าที่ยืนยันแบบตอบรับแล้ว', 'green'],
    REJECTED: ['บริษัทไม่รับ', 'red'],
  },

  PLACEMENT: {
    PENDING: ['รออนุมัติ', 'amber'],
    APPROVED: ['อนุมัติแล้ว', 'green'],
    REJECTED: ['ไม่อนุมัติ', 'red'],
  },

  STAGES: [
    ['request_letter_issued', 'ออกหนังสือขอความอนุเคราะห์แล้ว'],
    ['acceptance_uploaded', 'อัปโหลดแบบตอบรับแล้ว'],
    ['dispatch_letter_issued', 'ออกหนังสือส่งตัวแล้ว'],
    ['dispatched', 'ส่งตัวแล้ว'],
  ],

  pill(label, tone) {
    return `<span class="sov-pill sov-pill--${tone || 'gray'}"><span class="sov-dot" aria-hidden="true"></span>${window.IctStudentOverview.esc(label)}</span>`;
  },

  row(label, valueHtml) {
    if (!valueHtml) return '';
    return `<div class="sov-row"><div class="sov-k">${window.IctStudentOverview.esc(label)}</div><div class="sov-v">${valueHtml}</div></div>`;
  },

  fileLink(url, name) {
    if (!url) return '';
    const esc = window.IctStudentOverview.esc;
    return `<a class="sov-file" href="${esc(url)}" target="_blank" rel="noopener"><span class="material-icons" aria-hidden="true">description</span>${esc(name || 'เปิดไฟล์')}</a>`;
  },

  section(icon, title, bodyHtml) {
    return `
      <section class="sov-sec">
        <h4 class="sov-sec-title"><span class="material-icons" aria-hidden="true">${icon}</span>${window.IctStudentOverview.esc(title)}</h4>
        ${bodyHtml}
      </section>`;
  },

  /** แถบขั้นเอกสาร 4 ขั้น (stage = DispatchStage จาก server หรือ null) */
  stepperHtml(stage) {
    const O = window.IctStudentOverview;
    const current = stage ? O.STAGES.findIndex(([k]) => k === stage.key) : -1;
    return `
      <ol class="sov-steps">
        ${O.STAGES.map(([, label], i) => `
          <li class="sov-step${i <= current ? ' is-done' : ''}${i === current ? ' is-current' : ''}">
            <span class="sov-step-n">${i <= current ? '<span class="material-icons" aria-hidden="true">check</span>' : i + 1}</span>
            <span class="sov-step-l">${O.esc(label)}</span>
          </li>`).join('')}
      </ol>
      ${stage && stage.internStartDate ? `<div class="sov-note">วันเริ่มฝึก ${O.esc(O.fmtDate(stage.internStartDate))}${stage.key === 'dispatched' ? '' : ' — ระบบเปลี่ยนเป็น "ส่งตัวแล้ว" เองเมื่อถึงวันนี้'}</div>` : ''}`;
  },

  /** บริษัทที่เจ้าหน้าที่ยืนยันแบบตอบรับแล้ว = ถือว่าสัมภาษณ์ผ่าน (เหมือนหน้าสถานะการยื่นของนิสิต) */
  lockedCompanyId(companies, wf) {
    if (!wf || wf.companyResponseStatus !== 'ACCEPTED') return null;
    const active = companies.filter((c) => c.checklistStatus === 'APPROVED' && c.submission?.status !== 'INTERVIEW_FAILED_REAPPLIED');
    if (!active.length) return null;
    const name = String(wf.companyName || '').trim();
    const match = name ? active.find((c) => String(c.name || '').trim() === name) : null;
    return (match || active[0]).id;
  },

  submissionsHtml(companies, wf) {
    const O = window.IctStudentOverview;
    if (!companies.length) return '<div class="sov-empty">ยังไม่ได้ยื่น Checklist สถานประกอบการ</div>';
    const lockedId = O.lockedCompanyId(companies, wf);
    return `<div class="sov-list">${companies.map((c) => {
      const ck = O.CHECKLIST[c.checklistStatus] || O.CHECKLIST.PENDING;
      let subHtml = '';
      let dateHtml = '';
      if (c.checklistStatus === 'APPROVED') {
        const status = c.id === lockedId ? 'INTERVIEW_PASSED' : (c.submission?.status || 'NOT_SUBMITTED');
        const [label, tone] = O.SUBMISSION[status] || O.SUBMISSION.NOT_SUBMITTED;
        subHtml = O.pill(label, tone);
        if (status !== 'NOT_SUBMITTED' && c.submission?.updatedAt) {
          dateHtml = `<div class="sov-date"><span class="material-icons" aria-hidden="true">event</span>อัปเดตสถานะล่าสุด ${O.esc(O.fmtDate(c.submission.updatedAt, true))}</div>`;
        }
      }
      return `
        <div class="sov-item">
          <div class="sov-item-head">
            <span class="sov-item-name">${O.esc(c.name || '-')}</span>
            ${O.pill(ck[0], ck[1])}
          </div>
          ${subHtml ? `<div class="sov-item-sub">${subHtml}${dateHtml}</div>` : ''}
          ${c.checklistStatus === 'REJECTED' && c.checklistNote ? `<div class="sov-note">หมายเหตุ: ${O.esc(c.checklistNote)}</div>` : ''}
        </div>`;
    }).join('')}</div>`;
  },

  /** hideStepper = นิสิตสหกิจ (แถบขั้นแสดงในส่วนสหกิจแล้ว — ส่วนนี้แสดงเฉพาะรายละเอียดเอกสารฝึกงานเดิม) */
  internshipDocsHtml(wf, stage, placement, hideStepper) {
    const O = window.IctStudentOverview;
    const stepper = hideStepper ? '' : O.stepperHtml(stage);
    const legacyIssued = !wf && placement?.status === 'APPROVED';
    if (!wf && !legacyIssued) return stepper + '<div class="sov-empty">ยังไม่มีการออกเอกสาร</div>';
    if (!wf) return stepper + '<div class="sov-note">อนุมัติสถานที่ฝึกก่อนใช้ระบบออกเอกสาร — ถือว่าออกหนังสือส่งตัวแล้ว</div>';
    const resp = O.RESPONSE[wf.companyResponseStatus] || null;
    const rows = [
      O.row('บริษัทในหนังสือ', O.esc(wf.companyName || '')),
      O.row('หนังสือขอความอนุเคราะห์', wf.requestLetterIssued
        ? `ออกแล้ว${wf.requestLetterDocNo ? ` · เลขที่ ${O.esc(wf.requestLetterDocNo)}` : ''}${wf.requestLetterDate ? ` · ลงวันที่ ${O.esc(O.fmtDate(wf.requestLetterDate))}` : ''}`
        : '<span class="sov-muted">ยังไม่ออก</span>'),
      O.row('นัดสัมภาษณ์ (ในหนังสือ)', wf.interviewDate ? O.esc(O.fmtDate(wf.interviewDate)) : ''),
      O.row('แบบตอบรับ', resp
        ? `${O.pill(resp[0], resp[1])}${wf.companyResponseUploadedAt ? ` <span class="sov-muted">อัปโหลด ${O.esc(O.fmtDate(wf.companyResponseUploadedAt, true))}</span>` : ''} ${O.fileLink(wf.companyResponseFileUrl, wf.companyResponseFileName || 'ไฟล์แบบตอบรับ')}`
        : ''),
      O.row('หมายเหตุแบบตอบรับ', wf.companyResponseNote ? O.esc(wf.companyResponseNote) : ''),
      O.row('หนังสือส่งตัว', wf.dispatchLetterIssued
        ? `ออกแล้ว${wf.dispatchLetterDocNo ? ` · เลขที่ ${O.esc(wf.dispatchLetterDocNo)}` : ''}${wf.dispatchLetterDate ? ` · ลงวันที่ ${O.esc(O.fmtDate(wf.dispatchLetterDate))}` : ''}`
        : '<span class="sov-muted">ยังไม่ออก</span>'),
    ].join('');
    return stepper + `<div class="sov-rows">${rows}</div>`;
  },

  placementHtml(p) {
    const O = window.IctStudentOverview;
    if (!p) return '<div class="sov-empty">นิสิตยังไม่ได้กรอกสถานประกอบการที่ฝึกจริง</div>';
    const st = O.PLACEMENT[p.status] || O.PLACEMENT.PENDING;
    const phones = [p.companyPhone1, p.companyPhone2].filter(Boolean).join(', ');
    const contact = [p.contactPersonName, p.contactPersonPosition].filter(Boolean).join(' · ');
    const addr = [p.companyAddress, p.province].filter(Boolean).join(' จ.');
    return `<div class="sov-rows">${[
      O.row('ชื่อสถานประกอบการ', `<strong>${O.esc(p.companyNameTh || '-')}</strong>`),
      O.row('สถานะอนุมัติ', O.pill(st[0], st[1]) + (p.status === 'REJECTED' && p.note ? ` <span class="sov-muted">${O.esc(p.note)}</span>` : '')),
      O.row('ตำแหน่ง', O.esc(p.position || '')),
      O.row('ผู้ติดต่อ', O.esc(contact)),
      O.row('ที่อยู่', O.esc(addr)),
      O.row('โทร', O.esc(phones)),
      O.row('อีเมล', O.esc(p.companyEmail || '')),
    ].join('')}</div>`;
  },

  coopHtml(coop, stage) {
    const O = window.IctStudentOverview;
    const a = coop.active;
    const historyHtml = coop.history && coop.history.length
      ? `<div class="sov-note">ประวัติใบสมัครที่จบแล้ว: ${coop.history.map((h) => `${O.esc(h.companyName)} (${O.esc(h.statusLabel)})`).join(', ')}</div>`
      : '';
    if (!a) return '<div class="sov-empty">ไม่มีใบสมัครสหกิจที่กำลังดำเนินการ</div>' + historyHtml;
    const docs = (a.docSteps || []).map((d) => O.row(d.label, d.done
      ? `ดำเนินการแล้ว${d.at ? ` · ${O.esc(O.fmtDate(d.at, true))}` : ''} ${O.fileLink(d.url, d.name || d.fileLabel)}`
      : '<span class="sov-muted">ยังไม่ดำเนินการ</span>')).join('');
    return `
      ${a.status === 'ACCEPTED' ? O.stepperHtml(stage) : ''}
      <div class="sov-rows">
        ${O.row('บริษัท', `<strong>${O.esc(a.companyName)}</strong>`)}
        ${O.row('ตำแหน่ง', O.esc(a.positionTitle))}
        ${O.row('สถานะใบสมัคร', O.pill(a.statusLabel, a.status === 'ACCEPTED' ? 'green' : 'blue') + (a.statusUpdatedAt ? ` <span class="sov-muted">${O.esc(O.fmtDate(a.statusUpdatedAt, true))}</span>` : ''))}
        ${O.row('สมัครเมื่อ', O.esc(O.fmtDate(a.createdAt, true)))}
        ${O.row('หมายเหตุ', a.statusNote ? O.esc(a.statusNote) : '')}
        ${docs}
      </div>
      ${historyHtml}`;
  },

  bodyHtml(data) {
    const O = window.IctStudentOverview;
    const companies = data.companies || [];
    const wf = data.acceptanceWorkflow;
    const coop = data.coop || {};
    const isCoop = Boolean(coop.active);
    const stage = data.dispatchStage || null;
    const parts = [];
    if (isCoop) {
      parts.push(O.section('school', 'สหกิจศึกษา', O.coopHtml(coop, stage)));
    }
    if (!isCoop || companies.length) {
      parts.push(O.section('assignment_turned_in', 'สถานะการยื่นสถานประกอบการ', O.submissionsHtml(companies, wf)));
      parts.push(O.section('description', 'เอกสารราชการ (ฝึกงาน)', O.internshipDocsHtml(wf, isCoop ? null : stage, data.placement, isCoop)));
      parts.push(O.section('business', 'สถานประกอบการที่ฝึกจริง', O.placementHtml(data.placement)));
    }
    if (!isCoop && coop.history && coop.history.length) {
      parts.push(O.section('school', 'สหกิจศึกษา', O.coopHtml(coop, null)));
    }
    return parts.join('');
  },

  ensureStyles() {
    if (document.getElementById('sov-styles')) return;
    const st = document.createElement('style');
    st.id = 'sov-styles';
    st.textContent = `
      .sov-eye { display:inline-flex; align-items:center; justify-content:center; width:30px; height:30px; padding:0; border:none; border-radius:8px; background:none; color:#64748B; cursor:pointer; }
      .sov-eye:hover, .sov-eye:focus-visible { background:#EFF6FF; color:#2563EB; outline:none; }
      .sov-eye .material-icons { font-size:19px; }
      .sov-overlay { position:fixed; inset:0; z-index:2100; display:flex; align-items:center; justify-content:center; padding:16px; background:rgba(15,23,42,.55); backdrop-filter:blur(3px); }
      .sov-modal { width:min(720px,100%); max-height:calc(100vh - 32px); display:flex; flex-direction:column; background:#fff; border-radius:16px; box-shadow:0 24px 60px rgba(15,23,42,.3); outline:none; overflow:hidden; }
      .sov-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:16px 20px; border-bottom:1px solid #E2E8F0; background:#F8FAFC; }
      .sov-title { margin:0; font-size:17px; font-weight:700; color:#0F172A; }
      .sov-sub { margin-top:2px; font-size:12.5px; color:#64748B; }
      .sov-close { border:none; background:none; cursor:pointer; color:#64748B; padding:4px; border-radius:8px; }
      .sov-close:hover { background:#E2E8F0; color:#0F172A; }
      .sov-body { padding:8px 20px 20px; overflow:auto; }
      .sov-sec { padding:14px 0; border-bottom:1px dashed #E2E8F0; }
      .sov-sec:last-child { border-bottom:none; }
      .sov-sec-title { display:flex; align-items:center; gap:6px; margin:0 0 10px; font-size:14px; font-weight:700; color:#1E3A8A; }
      .sov-sec-title .material-icons { font-size:18px; }
      .sov-pill { display:inline-flex; align-items:center; gap:6px; padding:3px 11px; border:1px solid; border-radius:999px; font-size:12.5px; font-weight:600; white-space:nowrap; }
      .sov-dot { width:7px; height:7px; border-radius:50%; background:currentColor; }
      .sov-pill--green { background:#ECFDF5; color:#047857; border-color:#A7F3D0; }
      .sov-pill--blue { background:#EFF6FF; color:#1D4ED8; border-color:#BFDBFE; }
      .sov-pill--amber { background:#FFFBEB; color:#B45309; border-color:#FDE68A; }
      .sov-pill--red { background:#FEF2F2; color:#B91C1C; border-color:#FECACA; }
      .sov-pill--gray { background:#F8FAFC; color:#475569; border-color:#E2E8F0; }
      .sov-list { display:flex; flex-direction:column; gap:8px; }
      .sov-item { padding:10px 12px; border:1px solid #E2E8F0; border-radius:12px; }
      .sov-item-head { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
      .sov-item-name { font-weight:600; color:#0F172A; font-size:13.5px; }
      .sov-item-sub { display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-top:8px; }
      .sov-date { display:inline-flex; align-items:center; gap:4px; font-size:12.5px; color:#334155; }
      .sov-date .material-icons { font-size:16px; color:#64748B; }
      .sov-rows { display:flex; flex-direction:column; gap:6px; }
      .sov-row { display:grid; grid-template-columns:170px minmax(0,1fr); gap:10px; font-size:13px; }
      .sov-k { color:#64748B; }
      .sov-v { color:#0F172A; overflow-wrap:anywhere; }
      .sov-muted { color:#94A3B8; font-size:12px; }
      .sov-note { margin-top:8px; font-size:12px; color:#64748B; }
      .sov-empty { padding:10px 12px; border-radius:10px; background:#F8FAFC; color:#94A3B8; font-size:13px; }
      .sov-file { display:inline-flex; align-items:center; gap:3px; font-size:12.5px; color:#2563EB; text-decoration:none; }
      .sov-file:hover { text-decoration:underline; }
      .sov-file .material-icons { font-size:15px; }
      .sov-steps { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:6px; margin:0 0 10px; padding:0; list-style:none; }
      .sov-step { display:flex; flex-direction:column; align-items:center; gap:4px; text-align:center; font-size:11.5px; color:#94A3B8; }
      .sov-step-n { display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; border-radius:50%; border:2px solid #CBD5E1; background:#fff; font-weight:700; font-size:12px; }
      .sov-step-n .material-icons { font-size:16px; }
      .sov-step.is-done { color:#166534; }
      .sov-step.is-done .sov-step-n { border-color:#16A34A; background:#16A34A; color:#fff; }
      .sov-step.is-current .sov-step-l { font-weight:700; }
      .sov-loading, .sov-error { padding:28px 0; text-align:center; color:#64748B; font-size:13.5px; }
      .sov-error { color:#B91C1C; }
      @media (max-width:560px) { .sov-row { grid-template-columns:1fr; gap:0; } .sov-steps { grid-template-columns:repeat(2,minmax(0,1fr)); } }
    `;
    document.head.appendChild(st);
  },

  /** ปุ่มดวงตาในแถวรายชื่อนิสิต */
  buttonHtml(studentId, name) {
    window.IctStudentOverview.ensureStyles();
    return `<button type="button" class="sov-eye" title="ดูภาพรวมการฝึกงาน" aria-label="ดูภาพรวมการฝึกงาน ${window.IctStudentOverview.esc(name || '')}" onclick="window.IctStudentOverview.open(${Number(studentId)}, this)"><span class="material-icons" aria-hidden="true">visibility</span></button>`;
  },

  async open(studentId, opener) {
    const O = window.IctStudentOverview;
    O.ensureStyles();
    O.close();
    const overlay = document.createElement('div');
    overlay.className = 'sov-overlay';
    overlay.innerHTML = `
      <div class="sov-modal" role="dialog" aria-modal="true" aria-labelledby="sov-title" tabindex="-1">
        <div class="sov-head">
          <div>
            <h3 class="sov-title" id="sov-title">ภาพรวมการฝึกงาน</h3>
            <div class="sov-sub" id="sov-sub"></div>
          </div>
          <button type="button" class="sov-close" aria-label="ปิด"><span class="material-icons" aria-hidden="true">close</span></button>
        </div>
        <div class="sov-body" id="sov-body"><div class="sov-loading">กำลังโหลดข้อมูล…</div></div>
      </div>`;
    document.body.appendChild(overlay);
    const keyHandler = (e) => { if (e.key === 'Escape') { e.stopPropagation(); O.close(); } };
    O._state = { overlay, opener, keyHandler, prevOverflow: document.body.style.overflow };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', keyHandler, true);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) O.close(); });
    overlay.querySelector('.sov-close').addEventListener('click', () => O.close());
    overlay.querySelector('.sov-modal').focus();

    const body = overlay.querySelector('#sov-body');
    try {
      const res = await fetch(`/api/admin/students/${Number(studentId)}`);
      const data = await res.json().catch(() => ({}));
      if (!O._state || O._state.overlay !== overlay) return;
      if (!res.ok || !data.success) {
        body.innerHTML = `<div class="sov-error">${O.esc(data.message || 'ดึงข้อมูลนิสิตไม่สำเร็จ')}</div>`;
        return;
      }
      const s = data.student || {};
      overlay.querySelector('#sov-title').textContent = `ภาพรวมการฝึกงาน · ${s.nameTh || '-'}`;
      overlay.querySelector('#sov-sub').textContent = [s.studentCode, s.major, s.advisorName ? `อ.ที่ปรึกษา ${s.advisorName}` : '']
        .filter(Boolean).join(' · ');
      body.innerHTML = O.bodyHtml(data);
    } catch (err) {
      console.error('student overview error:', err);
      if (O._state && O._state.overlay === overlay) {
        body.innerHTML = '<div class="sov-error">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่</div>';
      }
    }
  },

  close() {
    const st = window.IctStudentOverview._state;
    if (!st) return;
    window.IctStudentOverview._state = null;
    document.removeEventListener('keydown', st.keyHandler, true);
    document.body.style.overflow = st.prevOverflow || '';
    st.overlay.remove();
    if (st.opener && typeof st.opener.focus === 'function') st.opener.focus();
  },
};
