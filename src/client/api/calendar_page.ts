// calendar_page.ts — หน้า /calendar "ปฏิทินฝึกงาน" ใช้ร่วมทุกบทบาท (SCRUM-181 / 187)
// API: /api/calendar (src/api/calendarRoutes.ts) · แก้ได้เฉพาะเจ้าหน้าที่ (canEdit จาก server)
(function () {
  const API = '/api/calendar';
  const OWNER: Record<string, string> = { STUDENT: 'นิสิต', TEACHER: 'อาจารย์ / หลักสูตร', STAFF: 'เจ้าหน้าที่คณะ', COMPANY: 'สถานประกอบการ' };
  // ตรงกับ SYSTEM_KINDS ใน src/utils/facultyCalendar.ts
  const KIND: Array<[string, string]> = [
    ['OTHER', 'ไม่ใช่กำหนดของขั้นตอนในระบบ'], ['TRAINING_CLOSE', 'ปิดรับชั่วโมงอบรม'], ['CHECKLIST_CLOSE', 'ปิดยื่น Checklist'],
    ['REQUEST_LETTER', 'ขอหนังสือขอความอนุเคราะห์'], ['ACCEPTANCE', 'ส่งแบบตอบรับ'], ['INTERN_START', 'วันเริ่มฝึก'], ['INTERN_END', 'วันจบฝึก'],
  ];
  const M_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const M_LONG = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const DAY = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
  const SOON_DAYS = 14;

  let data: any = null;
  let owner = '';
  let editing: any = null;
  let showPast = false; // ผู้ดูอย่างเดียว: พับรายการที่ผ่านแล้ว ให้เห็นรายการที่กำลังจะถึงก่อน

  const $ = (id: string) => document.getElementById(id) as any;
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  const parts = (ymd: string) => ymd.split('-').map(Number);
  const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const lastDay = (x: any) => x.end || x.start;

  /** 14 ก.ย. 2569 · 18 – 29 ม.ค. 2570 · 23 พ.ย. – 4 ธ.ค. 2569 */
  function dateText(start: string, end: string): string {
    const [y1, m1, d1] = parts(start);
    if (!end) return `${d1} ${M_SHORT[m1 - 1]} ${y1 + 543}`;
    const [y2, m2, d2] = parts(end);
    const left = y1 !== y2 ? `${d1} ${M_SHORT[m1 - 1]} ${y1 + 543}` : m1 !== m2 ? `${d1} ${M_SHORT[m1 - 1]}` : `${d1}`;
    return `${left} – ${d2} ${M_SHORT[m2 - 1]} ${y2 + 543}`;
  }
  const weekday = (x: any) => (x.end ? `${daysBetween(x.start, x.end) + 1} วัน` : `วัน${DAY[new Date(`${x.start}T00:00:00Z`).getUTCDay()]}`);

  function stateHtml(x: any): string {
    if (lastDay(x) < data.today) return '<span class="cal-state cal-state--past">ผ่านแล้ว</span>';
    if (x.start <= data.today) return `<span class="cal-state cal-state--now">${x.end ? 'อยู่ในช่วงนี้' : 'วันนี้'}</span>`;
    const n = daysBetween(data.today, x.start);
    return n <= SOON_DAYS ? `<span class="cal-state">อีก ${n} วัน</span>` : '';
  }

  function rowHtml(x: any, extra = ''): string {
    const cls = [
      x.kind === 'INTERN_START' || x.kind === 'INTERN_END' ? 'cal-row--key' : '',
      /เก็บตก/.test(x.title) ? 'cal-row--late' : '',
      lastDay(x) < data.today ? 'cal-row--past' : '',
    ].filter(Boolean).join(' ') + extra;
    const sub = [x.target, x.scope ? (x.personal ? 'จากรอบฝึกของคุณในระบบ' : `จากรอบฝึกในระบบ: ${x.scope}`) : ''].filter(Boolean).map((t) => `<span class="cal-sub">${esc(t)}</span>`).join('');
    const act = !data.canEdit ? '' : `<td class="cal-act">${x.id
      ? `<button type="button" class="cal-icon" data-edit="${Number(x.id)}" title="แก้ไข" aria-label="แก้ไข ${esc(x.title)}"><span class="material-icons" aria-hidden="true">edit</span></button><button type="button" class="cal-icon" data-del="${Number(x.id)}" title="ลบ" aria-label="ลบ ${esc(x.title)}"><span class="material-icons" aria-hidden="true">delete</span></button>`
      : x.letterRound
      ? '<a class="cal-icon" href="/admin-dashboard?ws=documents" title="แก้ที่หน้าเอกสารราชการ" aria-label="แก้รอบส่งหนังสือที่หน้าเอกสารราชการ"><span class="material-icons" aria-hidden="true">open_in_new</span></a>'
      : '<a class="cal-icon" href="/admin-dashboard?ws=unlock" title="แก้ที่หน้ารอบฝึกงาน" aria-label="แก้ที่หน้ารอบฝึกงาน"><span class="material-icons" aria-hidden="true">open_in_new</span></a>'}</td>`;
    return `<tr class="${cls}">
      <td class="cal-date">${esc(dateText(x.start, x.end))}<small>${weekday(x)}</small></td>
      <td><span class="cal-title">${esc(x.title)}</span>${stateHtml(x)}${sub}</td>
      <td>${x.owners.map((o: string) => `<span class="cal-owner cal-owner--${esc(o)}">${esc(OWNER[o] || o)}</span>`).join('')}</td>
      <td>${esc(x.note)}</td>${act}
    </tr>`;
  }

  function renderTable() {
    const list = data.items.filter((x: any) => !owner || x.owners.includes(owner));
    const card = $('cal-card');
    card.setAttribute('aria-busy', 'false');
    if (!list.length) {
      card.innerHTML = `<div class="cal-empty">${owner && data.items.length
        ? `ไม่มีรายการของ${esc(OWNER[owner])}`
        : data.term ? `ยังไม่มีกำหนดการของเทอม ${esc(data.term)}` : 'ยังไม่มีกำหนดการ'}</div>`;
      return;
    }
    const cols = data.canEdit ? 5 : 4;
    const past = list.filter((x: any) => lastDay(x) < data.today).length;
    const fold = !data.canEdit && past > 0 && past < list.length;
    const hidden = fold && !showPast ? ' cal-folded' : ''; // ซ่อนเฉพาะบนจอ ตอนพิมพ์ยังครบ
    let month = '';
    let todayDone = list[0].start > data.today; // ทุกรายการยังไม่ถึง → ไม่ต้องมีเส้นวันนี้
    const body = list.map((x: any) => {
      let html = '';
      if (!todayDone && x.start > data.today) {
        todayDone = true;
        html += `<tr class="cal-today"><td colspan="${cols}">วันนี้ ${esc(dateText(data.today, ''))}</td></tr>`;
      }
      const m = x.start.slice(0, 7);
      if (m !== month) {
        month = m;
        const [y, mm] = parts(m);
        const live = list.some((i: any) => i.start.slice(0, 7) === m && lastDay(i) >= data.today);
        html += `<tr class="cal-month${live ? '' : hidden}"><td colspan="${cols}">${M_LONG[mm - 1]} ${y + 543}</td></tr>`;
      }
      return html + rowHtml(x, lastDay(x) < data.today ? hidden : '');
    }).join('');
    const toggle = fold
      ? `<button type="button" class="cal-fold cal-noprint" id="cal-fold" aria-expanded="${showPast}"><span class="material-icons" aria-hidden="true">${showPast ? 'expand_less' : 'expand_more'}</span>${showPast ? 'ซ่อน' : 'แสดง'}รายการที่ผ่านแล้ว ${past} รายการ</button>`
      : '';
    card.innerHTML = `${toggle}<table class="cal-table cal-main-table">
      <thead><tr><th class="cal-date">วันที่</th><th>กิจกรรม</th><th style="width:190px;">ใครต้องทำ</th><th style="width:20%;">หมายเหตุ</th>${data.canEdit ? '<th class="cal-act">จัดการ</th>' : ''}</tr></thead>
      <tbody>${body}</tbody></table>`;
  }

  function renderNext() {
    const box = $('cal-next');
    const next = data.items.find((x: any) => lastDay(x) >= data.today && (!owner || x.owners.includes(owner)));
    box.hidden = !next;
    if (!next) return;
    const n = daysBetween(data.today, next.start);
    box.innerHTML = `<span class="material-icons" aria-hidden="true">event</span>
      <div class="cal-next-main"><small>${n > 0 ? 'รายการถัดไป' : 'กำลังดำเนินการ'}${owner ? `ของ${esc(OWNER[owner])}` : ''}</small><strong>${esc(next.title)}</strong> · ${esc(dateText(next.start, next.end))}</div>
      <span class="cal-days">${n > 0 ? `อีก ${n} วัน` : next.end ? `ถึง ${esc(dateText(next.end, ''))}` : 'วันนี้'}</span>`;
  }

  function renderWarn() {
    const box = $('cal-warn');
    const list = data.mismatches || [];
    const missing = data.missing || [];
    box.hidden = !list.length && !missing.length;
    if (box.hidden) return;
    const items = (rows: string[]) => `<ul>${rows.map((r) => `<li>${r}</li>`).join('')}</ul>`;
    box.innerHTML = [
      list.length ? `<strong>วันในปฏิทินไม่ตรงกับรอบฝึกในระบบ</strong> ระบบล็อกตามวันในรอบฝึก${items(list.map((m: any) =>
        `${esc(m.title)}: ปฏิทิน ${m.calendar.map((d: string) => esc(dateText(d, ''))).join(', ')} · ระบบ ${esc(dateText(m.system, ''))} (${esc(m.scope)})`))}` : '',
      missing.length ? `<strong>ขั้นที่ยังไม่ได้ตั้งวัน</strong> นิสิตและอาจารย์จะไม่เห็นในปฏิทิน${items(missing.map(esc))}` : '',
      `<a href="/admin-dashboard?ws=unlock">ตั้งวันที่หน้ารอบฝึกงาน</a>${missing.length ? ' หรือกด "เพิ่มรายการ"' : ''}`,
    ].join('');
  }

  function renderHead() {
    const label = (t: string) => `ออกฝึกเทอม ${t}${t === data.ownTerm ? ' (ของคุณ)' : ''}`;
    const terms = data.term && !data.terms.includes(data.term) ? data.terms.concat(data.term) : data.terms;
    const options = terms.map((t: string) => `<option value="${esc(t)}"${t === data.term ? ' selected' : ''}>${esc(label(t))}</option>`).join('');
    $('cal-term').innerHTML = options || '<option value="">ยังไม่มีเทอม</option>';
    $('cal-import-term').innerHTML = options;
    $('cal-subtitle').textContent = `กำหนดการฝึกงานและสหกิจศึกษาของคณะ${data.term ? ` · ออกฝึกเทอม ${data.term}` : ''}`;
    const link = $('cal-guide-link');
    link.hidden = !data.guide;
    if (data.guide && /^https:\/\//.test(data.guide.url)) link.href = data.guide.url;
    $('cal-edit-tools').hidden = !data.canEdit;
    $('cal-owners').innerHTML = [['', 'ทั้งหมด'], ...Object.entries(OWNER)]
      .map(([k, t]) => `<button type="button" class="cal-chip" data-owner="${k}" aria-pressed="${owner === k}">${t}</button>`).join('');
  }

  function render() {
    renderHead();
    renderNext();
    renderWarn();
    renderTable();
  }

  async function load(term = '') {
    try {
      const res = await fetch(API + (term ? `?term=${encodeURIComponent(term)}` : ''), { cache: 'no-store' });
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      data = json;
      render();
    } catch (err: any) {
      console.error('calendar load error:', err);
      $('cal-card').innerHTML = `<div class="cal-empty">${esc(err?.message || 'โหลดปฏิทินไม่สำเร็จ')}</div>`;
    }
  }

  // ---------- เจ้าหน้าที่ ----------
  const showError = (id: string, text: string) => {
    const el = $(id);
    el.textContent = text;
    el.hidden = !text;
  };
  /** เรียก API ที่แก้ข้อมูล · สำเร็จ = ปิดหน้าต่าง + โหลดใหม่ · ไม่สำเร็จ = แสดงข้อความในหน้าต่าง */
  async function send(url: string, init: RequestInit, dialogId: string, errorId: string, button: any, term = data.term) {
    button.disabled = true;
    showError(errorId, '');
    try {
      const res = await fetch(API + url, init);
      const json = await res.json();
      if (!json.success) return showError(errorId, json.message || 'ทำรายการไม่สำเร็จ');
      $(dialogId).close();
      await load(term);
    } catch (err) {
      console.error('calendar save error:', err);
      showError(errorId, 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่');
    } finally {
      button.disabled = false;
    }
  }

  function openItem(x: any | null) {
    editing = x;
    $('cal-item-title').textContent = x ? 'แก้ไขรายการ' : `เพิ่มรายการ · ออกฝึกเทอม ${data.term}`;
    $('cal-f-title').value = x?.title || '';
    $('cal-f-start').value = x?.start || '';
    $('cal-f-end').value = x?.end || '';
    $('cal-f-target').value = x?.target || '';
    $('cal-f-note').value = x?.note || '';
    $('cal-f-owners').innerHTML = Object.entries(OWNER)
      .map(([k, t]) => `<label><input type="checkbox" value="${k}"${x?.owners.includes(k) ? ' checked' : ''}>${t}</label>`).join('');
    $('cal-f-kind').innerHTML = KIND.map(([k, t]) => `<option value="${k}"${(x?.kind || 'OTHER') === k ? ' selected' : ''}>${t}</option>`).join('');
    showError('cal-item-error', '');
    $('cal-item-dialog').showModal();
  }

  function saveItem() {
    const body = {
      term: data.term, title: $('cal-f-title').value, start: $('cal-f-start').value, end: $('cal-f-end').value,
      target: $('cal-f-target').value, note: $('cal-f-note').value, kind: $('cal-f-kind').value,
      owners: [...$('cal-f-owners').querySelectorAll('input:checked')].map((i: any) => i.value),
    };
    return send(editing ? `/items/${editing.id}` : '/items', {
      method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }, 'cal-item-dialog', 'cal-item-error', $('cal-item-save'));
  }

  async function removeItem(id: number) {
    const x = data.items.find((i: any) => i.id === id);
    if (!x || !confirm(`ลบ "${x.title}" (${dateText(x.start, x.end)}) ออกจากปฏิทิน?`)) return;
    try {
      const json = await (await fetch(`${API}/items/${id}`, { method: 'DELETE' })).json();
      if (!json.success) alert(json.message || 'ลบไม่สำเร็จ');
    } catch (_) {
      alert('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่');
    }
    await load(data.term);
  }

  function importForm(): FormData | null {
    const file = $('cal-import-file').files?.[0];
    if (!file) return null;
    const fd = new FormData();
    fd.append('term', $('cal-import-term').value);
    fd.append('replace', String(Boolean($('cal-import-replace')?.checked)));
    fd.append('file', file);
    return fd;
  }

  async function previewImport() {
    const box = $('cal-import-preview');
    const save = $('cal-import-save');
    save.disabled = true;
    box.innerHTML = '';
    showError('cal-import-error', '');
    const fd = importForm();
    if (!fd) return;
    try {
      const json = await (await fetch(`${API}/import-preview`, { method: 'POST', body: fd })).json();
      if (!json.success) return showError('cal-import-error', json.message || 'อ่านไฟล์ไม่สำเร็จ');
      const fresh = json.rows.filter((r: any) => !r.duplicate).length;
      box.innerHTML = `
        <p class="cal-help">พบ ${json.rows.length} รายการ${json.rows.length > fresh ? ` (มีอยู่แล้ว ${json.rows.length - fresh} รายการ จะข้าม)` : ''} · ตรวจช่อง "ใครต้องทำ" ที่ระบบเดาให้ แก้ได้หลังนำเข้า</p>
        <div class="cal-preview"><table class="cal-table"><thead><tr><th>วันที่</th><th>กิจกรรม</th><th>ใครต้องทำ</th></tr></thead><tbody>
          ${json.rows.map((r: any) => `<tr class="${r.duplicate ? 'cal-dup' : ''}"><td style="white-space:nowrap;">${esc(dateText(r.start, r.end))}</td><td>${esc(r.title)}</td><td>${r.owners.map((o: string) => esc(OWNER[o])).join(', ') || 'ไม่ระบุ'}</td></tr>`).join('')}
        </tbody></table></div>
        ${json.skipped.length ? `<p class="cal-help">ข้าม ${json.skipped.length} แถว: ${json.skipped.map((s: any) => `แถว ${s.rowNumber} ${esc(s.reason)} ("${esc(s.text)}")`).join(' · ')}</p>` : ''}
        ${json.existing ? `<div class="cal-checks"><label><input type="checkbox" id="cal-import-replace"> แทนที่ปฏิทินเดิมของเทอมนี้ทั้งหมด (ลบ ${json.existing} รายการเดิม)</label></div>` : ''}`;
      const replace = $('cal-import-replace');
      const sync = () => { save.disabled = !fresh && !replace?.checked; };
      replace?.addEventListener('change', sync);
      sync();
    } catch (err) {
      console.error('calendar import preview error:', err);
      showError('cal-import-error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่');
    }
  }

  function openGuide() {
    $('cal-guide-file').value = '';
    $('cal-guide-current').textContent = data.guide
      ? `ไฟล์ปัจจุบัน: ${data.guide.fileName} (อัปโหลด ${new Date(data.guide.uploadedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })})`
      : 'ยังไม่มีไฟล์ นิสิตจะยังไม่เห็นปุ่มคู่มือ';
    $('cal-guide-remove').hidden = !data.guide;
    showError('cal-guide-error', '');
    $('cal-guide-dialog').showModal();
  }

  function saveGuide() {
    const file = $('cal-guide-file').files?.[0];
    if (!file) return showError('cal-guide-error', 'กรุณาเลือกไฟล์ PDF');
    const fd = new FormData();
    fd.append('file', file);
    return send('/guide', { method: 'POST', body: fd }, 'cal-guide-dialog', 'cal-guide-error', $('cal-guide-save'));
  }

  function init() {
    if (!$('cal-main')) return;
    $('cal-term').addEventListener('change', () => load($('cal-term').value));
    $('cal-print').addEventListener('click', () => window.print());
    $('cal-owners').addEventListener('click', (e: any) => {
      const b = e.target.closest('[data-owner]');
      if (!b) return;
      owner = b.dataset.owner;
      render();
    });
    $('cal-card').addEventListener('click', (e: any) => {
      if (e.target.closest('#cal-fold')) {
        showPast = !showPast;
        renderTable();
        $('cal-fold')?.focus();
        return;
      }
      const edit = e.target.closest('[data-edit]');
      const del = e.target.closest('[data-del]');
      if (edit) openItem(data.items.find((x: any) => x.id === Number(edit.dataset.edit)));
      if (del) removeItem(Number(del.dataset.del));
    });
    $('cal-add').addEventListener('click', () => openItem(null));
    $('cal-import-open').addEventListener('click', () => {
      $('cal-import-file').value = '';
      $('cal-import-term').value = data.term;
      previewImport();
      $('cal-import-dialog').showModal();
    });
    $('cal-import-file').addEventListener('change', previewImport);
    $('cal-import-term').addEventListener('change', previewImport);
    $('cal-guide-open').addEventListener('click', openGuide);
    $('cal-guide-remove').addEventListener('click', () => {
      if (confirm('นำคู่มือออก? นิสิตจะไม่เห็นปุ่มคู่มือ')) send('/guide', { method: 'DELETE' }, 'cal-guide-dialog', 'cal-guide-error', $('cal-guide-remove'));
    });
    document.querySelectorAll('.cal-dialog [data-close]').forEach((b) => b.addEventListener('click', () => (b.closest('dialog') as HTMLDialogElement).close()));
    $('cal-item-form').addEventListener('submit', (e: Event) => { e.preventDefault(); saveItem(); });
    $('cal-guide-form').addEventListener('submit', (e: Event) => { e.preventDefault(); saveGuide(); });
    $('cal-import-form').addEventListener('submit', (e: Event) => {
      e.preventDefault();
      const fd = importForm();
      if (!fd) return;
      send('/import-confirm', { method: 'POST', body: fd }, 'cal-import-dialog', 'cal-import-error', $('cal-import-save'), $('cal-import-term').value);
    });
    load(new URLSearchParams(window.location.search).get('term') || '');
  }

  init();
})();
