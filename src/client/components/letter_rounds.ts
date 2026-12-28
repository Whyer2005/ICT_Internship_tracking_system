// letter_rounds.ts — รอบส่งหนังสือต่อเทอมของเจ้าหน้าที่ (SCRUM-140 · BR-46, BR-48)
// ข้อมูลมากับ /super-admin/overview (letterRounds) · บันทึก: PUT /api/admin/super-admin/letter-rounds
// window.LetterRounds = { render(info), pick(items, info), dispatchWarning(items, info) } — ใช้สไตล์ .sfill จาก staff_fill.ts
(function () {
  const w = window as any;
  const API = '/api/admin/super-admin/letter-rounds';
  const M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  let info: any = { today: '', terms: [], defaultTerm: '', canEdit: false };
  let term = '';

  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  const dateText = (ymd: string) => {
    const [y, m, d] = String(ymd || '').split('-').map(Number);
    return y ? `${d} ${M[m - 1]} ${y + 543}` : '';
  };
  /** 5 – 9 ม.ค. 2570 (ตรงกับ spanText ใน src/utils/letterRounds.ts) */
  function spanText(r: any): string {
    if (!r) return '';
    const a = dateText(r.start).split(' ');
    const b = dateText(r.end);
    const [, m, y] = b.split(' ');
    if (r.start === r.end) return b;
    return `${a[2] !== y ? a.join(' ') : a[1] !== m ? `${a[0]} ${a[1]}` : a[0]} – ${b}`;
  }
  const inside = (r: any, d: string) => Boolean(r) && d >= r.start && d <= r.end;
  const termOf = (t: string, from = info) => (from.terms || []).find((x: any) => x.term === t) || null;

  const CSS = `
    #letter-rounds .card-header { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
    #letter-rounds .card-header p { margin:2px 0 0; font-size:12px; color:#E0E7FF; }
    #letter-rounds .lr-tools { margin-left:auto; display:flex; align-items:center; gap:8px; }
    #letter-rounds .lr-tools select.input-field { width:auto; min-width:150px; margin:0; }
    #letter-rounds .lr-list { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); margin:0; border:1px solid #E2E8F0; border-radius:12px; }
    #letter-rounds .lr-item { padding:12px 16px; min-width:0; }
    #letter-rounds .lr-item + .lr-item { border-left:1px solid #E2E8F0; }
    #letter-rounds .lr-item dt { font-size:13px; font-weight:700; color:#475569; }
    #letter-rounds .lr-item dd { margin:4px 0 0; font-size:16px; font-weight:800; color:#0F172A; }
    #letter-rounds .lr-item dd.lr-none { font-size:14px; font-weight:600; color:#64748B; }
    #letter-rounds .lr-item small { display:block; margin-top:4px; font-size:13px; color:#5B6678; }
    #letter-rounds .lr-item small.lr-now { color:#166534; font-weight:700; }
    @media (max-width: 760px) {
      #letter-rounds .lr-tools { margin-left:0; }
      #letter-rounds .lr-list { grid-template-columns:1fr; }
      #letter-rounds .lr-item + .lr-item { border-left:0; border-top:1px solid #E2E8F0; }
    }
    .sfill .lr-pair { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
    .sfill fieldset { margin:0; padding:0; border:0; min-width:0; }
    .sfill legend { padding:0; margin-bottom:8px; font-size:14.5px; font-weight:800; color:#1E1B4B; }
    .sfill .lr-hint { margin-top:6px; }
    @media (max-width: 420px) { .sfill .lr-pair { grid-template-columns:1fr; } }`;
  function ensureStyle() {
    w.ensureSfillStyle?.();
    if (document.getElementById('lr-style')) return;
    const s = document.createElement('style');
    s.id = 'lr-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function stateText(r: any): string {
    const t = info.today;
    if (inside(r, t)) return '<small class="lr-now">อยู่ในช่วงนี้</small>';
    if (t > r.end) return '<small>ผ่านไปแล้ว</small>';
    const n = Math.round((Date.parse(r.start) - Date.parse(t)) / 864e5);
    return `<small>อีก ${n} วัน</small>`;
  }
  const item = (title: string, r: any, extra = '') => `
    <div class="lr-item"><dt>${title}</dt>${r
      ? `<dd>${esc(spanText(r))}</dd>${stateText(r)}`
      : '<dd class="lr-none">ยังไม่กำหนด</dd>'}${extra}</div>`;

  const head = (sub: string, tools = '') => `
    <div class="card-header"><span class="material-icons header-icon">date_range</span>
      <div><h2 class="card-title" style="margin:0;">รอบส่งหนังสือ</h2><p>${sub}</p></div>${tools}</div>`;

  function render(next?: any) {
    const box = document.getElementById('letter-rounds');
    if (!box) return;
    if (next) info = next;
    ensureStyle();
    if (!info.terms?.length) {
      box.innerHTML = head('สร้างรอบออกฝึกก่อน จึงตั้งรอบส่งหนังสือได้');
      return;
    }
    const t = termOf(term) || termOf(info.defaultTerm) || info.terms[0];
    term = t.term;
    const late = t.dispatch && t.dispatchDue && t.dispatch.end > t.dispatchDue;
    const due = t.dispatchDue ? `<small${late ? ' style="color:#B45309; font-weight:700;"' : ''}>เริ่มฝึก ${esc(dateText(t.internStart))} · ควรออกภายใน ${esc(dateText(t.dispatchDue))}</small>` : '';
    box.innerHTML = `
      ${head('รอบเดียวกันเพิ่มชื่อลงฉบับเดิมได้ คนละรอบออกฉบับใหม่ เลขใหม่ · นิสิตเห็นวันเหล่านี้ด้วย', `
        <div class="lr-tools">
          <select class="input-field" id="lr-term" aria-label="เทอมที่ออกฝึก">${info.terms
            .map((x: any) => `<option value="${esc(x.term)}"${x.term === term ? ' selected' : ''}>ออกฝึก ${esc(x.term)}</option>`).join('')}</select>
          ${info.canEdit ? '<button type="button" class="sfill-btn" id="lr-edit">กำหนดวัน</button>' : ''}
        </div>`)}
      <div class="card-body"><dl class="lr-list">
        ${item('ขอความอนุเคราะห์ รอบที่ 1', t.request[0])}
        ${item('ขอความอนุเคราะห์ รอบที่ 2', t.request[1])}
        ${item('หนังสือส่งตัว', t.dispatch, due)}
      </dl></div>`;
    (document.getElementById('lr-term') as HTMLSelectElement).onchange = (e: any) => { term = e.target.value; render(); };
    const edit = document.getElementById('lr-edit');
    if (edit) edit.onclick = () => openEditor(t);
  }

  function makeDialog(html: string, label: string): HTMLDialogElement {
    ensureStyle();
    const d = document.createElement('dialog');
    d.className = 'sfill';
    d.setAttribute('aria-label', label);
    d.innerHTML = html;
    document.body.appendChild(d);
    d.addEventListener('click', (e: any) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
    d.addEventListener('close', () => d.remove());
    return d;
  }

  function openEditor(t: any) {
    const pair = (key: string, title: string, r: any, hint = '') => `
      <fieldset><legend>${title}</legend>
        <div class="lr-pair">
          <label class="sfill-field"><span>วันเริ่ม</span><input type="date" name="${key}s" value="${esc(r?.start || '')}"></label>
          <label class="sfill-field"><span>วันสุดท้าย</span><input type="date" name="${key}e" value="${esc(r?.end || '')}"></label>
        </div>${hint ? `<p class="lr-hint">${hint}</p>` : ''}</fieldset>`;
    const d = makeDialog(`
      <form>
        <div><h2>รอบส่งหนังสือ ออกฝึก ${esc(t.term)}</h2><p>ใช้กับทุกสาขาที่ออกฝึกเทอมนี้ เว้นว่างได้ถ้ายังไม่กำหนด</p></div>
        ${pair('a', 'ขอความอนุเคราะห์ รอบที่ 1', t.request[0])}
        ${pair('b', 'ขอความอนุเคราะห์ รอบที่ 2', t.request[1])}
        ${pair('d', 'หนังสือส่งตัว', t.dispatch, t.dispatchDue ? `เริ่มฝึก ${esc(dateText(t.internStart))} ควรออกภายใน ${esc(dateText(t.dispatchDue))} (ก่อนเริ่มฝึก 2 สัปดาห์)` : '')}
        <div class="sfill-error" role="alert" hidden></div>
        <div class="sfill-foot">
          <button type="button" class="sfill-btn" data-close>ยกเลิก</button>
          <button type="submit" class="sfill-btn sfill-btn--main">บันทึก</button>
        </div>
      </form>`, 'กำหนดรอบส่งหนังสือ');
    const form = d.querySelector('form')!;
    const err = d.querySelector('.sfill-error') as HTMLElement;
    const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement).value;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type=submit]') as HTMLButtonElement;
      btn.disabled = true;
      err.hidden = true;
      let message = 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง';
      try {
        const res = await fetch(API, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ term: t.term, request: [{ start: val('as'), end: val('ae') }, { start: val('bs'), end: val('be') }], dispatch: { start: val('ds'), end: val('de') } }),
        });
        const data = await res.json();
        if (data.success) {
          d.close();
          await w.loadSuperAdminOverview();
          return;
        }
        message = data.message || message;
      } catch (e2) {
        console.error(e2);
      }
      err.textContent = message;
      err.hidden = false;
      btn.disabled = false;
    });
    d.showModal();
  }

  /** รอบที่ใช้กับการกดออกครั้งนี้: null = เทอมนี้ยังไม่ตั้งรอบ · undefined = กดยกเลิก · นอกช่วง = ให้เจ้าหน้าที่เลือก */
  function pick(items: any[], from: any): Promise<number | null | undefined> {
    const list = items.filter((x) => x.sendRound);
    if (!list.length) return Promise.resolve(null);
    const first = list[0].sendRound;
    if (list.every((x) => !x.sendRound.outside && x.sendRound.roundNo === first.roundNo)) return Promise.resolve(first.roundNo);
    const t = termOf(list[0].windowTerm, from);
    const option = (n: number) => {
      const old = list.map((x) => x.appendRequestByRound?.[n]).find(Boolean);
      const r = t?.request[n - 1];
      return `<label><input type="radio" name="round" value="${n}"${n === first.roundNo ? ' checked autofocus' : ''}><span><b>รอบที่ ${n} <span style="font-weight:500;">${r ? `(${esc(spanText(r))})` : '(ยังไม่กำหนดวัน)'}</span></b>
        <small>${old ? `มีฉบับเลขที่ ${esc(old.docNo)} ของรอบนี้แล้ว เพิ่มชื่อได้` : 'ออกฉบับใหม่ เลขใหม่'}</small></span></label>`;
    };
    return new Promise((resolve) => {
      let picked: number | undefined;
      const d = makeDialog(`
        <form>
          <div><h2>วันนี้อยู่นอกช่วงส่งหนังสือ</h2><p>ออกหนังสือได้ เลือกว่านับเป็นรอบไหน (${items.length} คน)</p></div>
          <div class="sfill-choice" role="radiogroup" aria-label="รอบส่งหนังสือ">${option(1)}${option(2)}</div>
          <div class="sfill-foot">
            <button type="button" class="sfill-btn" data-close>ยกเลิก</button>
            <button type="submit" class="sfill-btn sfill-btn--main">ถัดไป</button>
          </div>
        </form>`, 'เลือกรอบส่งหนังสือ');
      d.querySelector('form')!.addEventListener('submit', (e: any) => {
        e.preventDefault();
        picked = Number(new FormData(e.target).get('round'));
        d.close();
      });
      d.addEventListener('close', () => resolve(picked));
      d.showModal();
    });
  }

  /** นอกช่วงออกหนังสือส่งตัว → ข้อความเตือนก่อนออก · "" = ออกได้เลย */
  function dispatchWarning(items: any[], from: any): string {
    const t = items.map((x) => termOf(x.windowTerm, from)).find((x) => x?.dispatch);
    if (!t || inside(t.dispatch, from.today)) return '';
    return `วันนี้อยู่นอกช่วงออกหนังสือส่งตัว (${spanText(t.dispatch)})\n\nออกหนังสือต่อหรือไม่?`;
  }

  w.LetterRounds = { render, pick, dispatchWarning };
})();
