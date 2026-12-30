// company_advisory.ts — หน้าต่าง "บริษัทที่ควรพิจารณาก่อนส่งนิสิต" (SCRUM-142 · BR-65)
// ใช้ร่วม: ฐานข้อมูลบริษัท + คิวออกหนังสือ (เจ้าหน้าที่แก้ได้) · บริษัทใหม่รอตรวจ + หน้าต่างตรวจ Checklist (อาจารย์ดูอย่างเดียว)
// เปิดด้วย window.openCompanyAdvisories('คำค้นเริ่มต้น') · API: /api/company-advisories (สิทธิ์แก้มาจาก server)
(function () {
  const w = window as any;
  const API = '/api/company-advisories';
  let dialog: HTMLDialogElement | null = null;
  let items: any[] = [];
  let canEdit = false;
  let editing: number | null = null; // id ที่กำลังแก้ · 0 = เพิ่มใหม่ · null = ไม่ได้เปิดฟอร์ม
  let onChange: (() => void) | null = null;

  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  const $ = (sel: string) => dialog!.querySelector(sel) as any;

  const CSS = `
    .cadv { width:min(760px, calc(100vw - 32px)); max-height:86vh; margin:auto; padding:0; border:0; border-radius:18px; box-shadow:0 24px 60px rgba(15,23,42,.3); color:#0F172A; font-size:14.5px; }
    .cadv::backdrop { background:rgba(15,23,42,.5); }
    .cadv [hidden] { display:none !important; }
    .cadv-head { display:flex; align-items:flex-start; gap:12px; padding:20px 22px 12px; }
    .cadv-head h2 { margin:0; font-size:18px; font-weight:800; color:#1E1B4B; }
    .cadv-head p { margin:4px 0 0; color:#5B6678; font-size:13.5px; line-height:1.6; }
    .cadv-x { margin-left:auto; width:36px; height:36px; flex:none; border:0; border-radius:10px; background:#F1F5F9; color:#475569; cursor:pointer; }
    .cadv-bar { display:flex; gap:10px; flex-wrap:wrap; padding:0 22px 12px; }
    .cadv input, .cadv textarea, .cadv select { width:100%; box-sizing:border-box; border:1px solid #CBD5E1; border-radius:10px; background:#fff; color:#0F172A; font:inherit; font-size:14px; font-weight:400; padding:10px 12px; }
    .cadv select { padding-right:36px; appearance:none; cursor:pointer; background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='%2364748B'%3E%3Cpath d='M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z'/%3E%3C/svg%3E") no-repeat right 10px center; }
    .cadv-bar input { flex:1 1 240px; width:auto; }
    .cadv :is(input, textarea, select, button):focus-visible { outline:3px solid #A5B4FC; outline-offset:2px; }
    .cadv-btn { display:inline-flex; align-items:center; gap:6px; min-height:42px; padding:0 16px; border:1px solid #C7D2FE; border-radius:10px; background:#fff; color:#3730A3; font:inherit; font-size:14px; font-weight:700; cursor:pointer; white-space:nowrap; }
    .cadv-btn--main { border-color:#3730A3; background:#3730A3; color:#fff; }
    .cadv-btn:disabled { opacity:.5; cursor:not-allowed; }
    .cadv-form { display:flex; flex-direction:column; gap:12px; margin:0 22px 14px; padding:16px; border:1px solid #E2E8F0; border-radius:14px; background:#F8FAFC; }
    .cadv-form label { display:flex; flex-direction:column; gap:6px; font-size:13.5px; font-weight:700; color:#334155; }
    .cadv-form small { color:#5B6678; font-weight:400; font-size:13px; }
    .cadv-req { color:#B91C1C; font-size:12.5px; font-weight:600; }
    .cadv-opt { color:#5B6678; font-size:12.5px; font-weight:500; }
    .cadv-form-foot { display:flex; justify-content:flex-end; gap:8px; }
    .cadv-error { padding:9px 12px; border-radius:10px; background:#FEF2F2; color:#B91C1C; font-size:13.5px; }
    .cadv-list { margin:0 22px 20px; border:1px solid #E2E8F0; border-radius:12px; overflow:hidden; }
    .cadv table { width:100%; border-collapse:collapse; }
    .cadv th { padding:10px 14px; background:#F8FAFC; border-bottom:1px solid #E2E8F0; color:#334155; font-size:13.5px; text-align:left; }
    .cadv td { padding:12px 14px; border-bottom:1px solid #F1F5F9; vertical-align:top; line-height:1.55; overflow-wrap:anywhere; }
    .cadv tr:last-child td { border-bottom:0; }
    .cadv-name { font-weight:700; }
    .cadv-prov { white-space:nowrap; }
    .cadv-all { color:#5B6678; }
    .cadv-act { width:88px; white-space:nowrap; text-align:right; }
    .cadv-icon { width:36px; height:36px; border:0; border-radius:8px; background:transparent; color:#475569; cursor:pointer; }
    .cadv-icon:hover { background:#EEF2FF; color:#3730A3; }
    .cadv-empty { padding:32px 16px; text-align:center; color:#5B6678; }`;

  function build() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    dialog = document.createElement('dialog');
    dialog.className = 'cadv';
    dialog.setAttribute('aria-labelledby', 'cadv-title');
    dialog.innerHTML = `
      <div class="cadv-head">
        <div><h2 id="cadv-title">บริษัทที่ควรพิจารณาก่อนส่งนิสิต</h2>
          <p>ข้อมูลประกอบการพิจารณาของอาจารย์และเจ้าหน้าที่ ระบบไม่ได้ปิดกั้นการยื่น · นิสิตไม่เห็นรายชื่อนี้</p></div>
        <button type="button" class="cadv-x" data-close aria-label="ปิด"><span class="material-icons" aria-hidden="true">close</span></button>
      </div>
      <div class="cadv-bar">
        <input type="search" id="cadv-search" placeholder="ค้นหาชื่อบริษัท จังหวัด หรือเหตุผล" aria-label="ค้นหาชื่อบริษัท จังหวัด หรือเหตุผล">
        <button type="button" class="cadv-btn cadv-btn--main" id="cadv-add" hidden><span class="material-icons" aria-hidden="true">add</span>เพิ่มบริษัท</button>
      </div>
      <form class="cadv-form" id="cadv-form" hidden>
        <label><span>ชื่อบริษัท <span class="cadv-req">* ต้องกรอก</span></span><input id="cadv-name" maxlength="200" required></label>
        <label><span>จังหวัด <span class="cadv-opt">ไม่เลือก = ทุกสาขา</span></span><select id="cadv-province"></select></label>
        <label><span>เหตุผล <span class="cadv-req">* ต้องกรอก</span></span><textarea id="cadv-reason" rows="2" maxlength="300" required placeholder="เช่น ยุติการฝึกก่อนกำหนด ปี 2568"></textarea>
          <small>เขียนข้อเท็จจริงสั้น ๆ ไม่ใส่ชื่อบุคคล</small></label>
        <div class="cadv-error" id="cadv-error" role="alert" hidden></div>
        <div class="cadv-form-foot">
          <button type="button" class="cadv-btn" id="cadv-cancel">ยกเลิก</button>
          <button type="submit" class="cadv-btn cadv-btn--main" id="cadv-save">บันทึก</button>
        </div>
      </form>
      <div class="cadv-list" id="cadv-list" aria-live="polite"></div>`;
    document.body.appendChild(dialog);

    // ปิดเฉพาะหน้าต่างนี้ ไม่ให้ Esc ไปปิดหน้าต่างตรวจ Checklist ที่อยู่ด้านหลัง
    dialog.addEventListener('keydown', (e) => e.stopPropagation());
    dialog.addEventListener('click', (e: any) => {
      if (e.target === dialog || e.target.closest('[data-close]')) return dialog!.close();
      const edit = e.target.closest('[data-edit]');
      const del = e.target.closest('[data-del]');
      if (edit) openForm(Number(edit.dataset.edit));
      if (del) remove(Number(del.dataset.del));
    });
    $('#cadv-search').addEventListener('input', renderList);
    $('#cadv-add').addEventListener('click', () => openForm(0));
    $('#cadv-cancel').addEventListener('click', closeForm);
    $('#cadv-form').addEventListener('submit', (e: Event) => {
      e.preventDefault();
      save();
    });
  }

  function renderList() {
    const q = String($('#cadv-search').value || '').trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    const list = items.filter((x) => words.every((t) => `${x.name} ${x.province || 'ทุกสาขา'} ${x.reason}`.toLowerCase().includes(t)));
    $('#cadv-list').innerHTML = !list.length
      ? `<div class="cadv-empty">${items.length ? 'ไม่พบบริษัทที่ค้นหา' : 'ยังไม่มีรายชื่อ'}</div>`
      : `<table><thead><tr><th style="width:34%;">ชื่อบริษัท</th><th style="width:130px;">จังหวัด</th><th>เหตุผล</th>${canEdit ? '<th class="cadv-act"></th>' : ''}</tr></thead><tbody>
          ${list.map((x) => `<tr><td class="cadv-name">${esc(x.name)}</td><td class="cadv-prov">${x.province ? esc(x.province) : '<span class="cadv-all">ทุกสาขา</span>'}</td><td>${esc(x.reason)}</td>${canEdit ? `<td class="cadv-act">
            <button type="button" class="cadv-icon" data-edit="${Number(x.id)}" title="แก้ไข" aria-label="แก้ไข ${esc(x.name)}"><span class="material-icons" aria-hidden="true">edit</span></button><button type="button" class="cadv-icon" data-del="${Number(x.id)}" title="นำออก" aria-label="นำ ${esc(x.name)} ออก"><span class="material-icons" aria-hidden="true">delete</span></button></td>` : ''}</tr>`).join('')}
        </tbody></table>`;
  }

  /** รายชื่อจังหวัดกลาง (thaiProvincesDataScript ในหน้าเจ้าหน้าที่ ซึ่งเป็นหน้าเดียวที่แก้ได้) */
  function provinces(): string[] {
    try {
      return JSON.parse(document.getElementById('thai-provinces-data')?.textContent || '[]');
    } catch (_) {
      return [];
    }
  }

  function showError(text: string) {
    const el = $('#cadv-error');
    el.textContent = text;
    el.hidden = !text;
  }

  function openForm(id: number) {
    const x = items.find((i) => i.id === id);
    editing = id;
    $('#cadv-name').value = x?.name || '';
    $('#cadv-reason').value = x?.reason || '';
    $('#cadv-province').innerHTML = `<option value="">ทุกสาขา</option>` + provinces().map((p) => `<option${p === x?.province ? ' selected' : ''}>${esc(p)}</option>`).join('');
    showError('');
    $('#cadv-form').hidden = false;
    $('#cadv-name').focus();
  }

  function closeForm() {
    editing = null;
    $('#cadv-form').hidden = true;
  }

  async function load() {
    try {
      const data = await (await fetch(API, { cache: 'no-store' })).json();
      if (!data.success) throw new Error(data.message);
      items = data.items;
      canEdit = Boolean(data.canEdit);
      $('#cadv-add').hidden = !canEdit;
      renderList();
    } catch (err: any) {
      $('#cadv-list').innerHTML = `<div class="cadv-empty">${esc(err?.message || 'โหลดรายชื่อไม่สำเร็จ')}</div>`;
    }
  }

  async function save() {
    const btn = $('#cadv-save');
    btn.disabled = true;
    showError('');
    try {
      const res = await fetch(editing ? `${API}/${editing}` : API, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: $('#cadv-name').value, province: $('#cadv-province').value, reason: $('#cadv-reason').value }),
      });
      const data = await res.json();
      if (!data.success) return showError(data.message || 'บันทึกไม่สำเร็จ');
      closeForm();
      $('#cadv-search').value = '';
      await load();
      onChange?.();
    } catch (_) {
      showError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่');
    } finally {
      btn.disabled = false;
    }
  }

  async function remove(id: number) {
    const x = items.find((i) => i.id === id);
    if (!x || !confirm(`นำ "${x.name}" (${x.province || 'ทุกสาขา'}) ออกจากรายชื่อ?`)) return;
    try {
      const data = await (await fetch(`${API}/${id}`, { method: 'DELETE' })).json();
      if (!data.success) alert(data.message || 'นำออกไม่สำเร็จ');
    } catch (_) {
      alert('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่');
    }
    await load();
    onChange?.();
  }

  /** q = คำค้นเริ่มต้น · changed = เรียกเมื่อเจ้าหน้าที่แก้รายชื่อ (ใช้โหลดป้ายในคิวใหม่) */
  w.openCompanyAdvisories = function (q = '', changed?: () => void) {
    if (!dialog) build();
    onChange = changed || null;
    closeForm();
    $('#cadv-search').value = q;
    $('#cadv-list').innerHTML = '<div class="cadv-empty">กำลังโหลด...</div>';
    if (!dialog!.open) dialog!.showModal();
    load();
  };
})();
