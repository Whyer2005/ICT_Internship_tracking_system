// admin_reg_compare.ts — หน้า "ตรวจสอบกับ REG" ของเจ้าหน้าที่ (workspace-regcheck ใน AdminDashboardPage · SCRUM-179)
// API: /api/admin/super-admin/reg-compare (+ /export, /notify, /template) ใน src/api/regCompareRoutes.ts
// ห่อด้วย IIFE เพราะสคริปต์ฝั่ง client ใช้ global scope ร่วมกับ admin_dashboard.js
(function () {
  const API = '/api/admin/super-admin/reg-compare';
  const PAGE_SIZE = 20;
  const LEVELS: Array<[string, string]> = [['BAD', 'มีปัญหา'], ['CHECK', 'ควรตรวจ'], ['OK', 'ตรงกัน'], ['NONE', 'ยังไม่ครบขั้นตอน'], ['', 'ทั้งหมด']];
  const PATH_LABEL: Record<string, string> = { INTERNSHIP: 'ฝึกงาน', COOP: 'สหกิจ', NONE: 'ยังไม่เลือก' };

  let rows: any[] = [];
  let flags: Record<string, { label: string; level: string; notify: boolean }> = {};
  let level = 'BAD';
  let page = 1;
  const selected = new Set<number>();

  const $ = (id: string) => document.getElementById(id) as any;
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  const canNotify = (r: any) => Boolean(r.studentId) && r.flags.some((f: string) => flags[f]?.notify);

  function formData(): FormData | null {
    const fd = new FormData();
    let n = 0;
    for (const kind of ['grades', 'registrations']) {
      const file = $(`rgc-file-${kind}`)?.files?.[0];
      if (file) { fd.append(kind, file); n++; }
    }
    return n ? fd : null;
  }

  function setMessage(text: string, tone: 'error' | 'info' = 'info') {
    const el = $('rgc-message');
    if (!el) return;
    el.textContent = text;
    el.className = `rgc-message rgc-message--${tone}`;
    el.hidden = !text;
  }

  function filtered(): any[] {
    const major = $('rgc-major')?.value || '';
    const flag = $('rgc-flag')?.value || '';
    const q = String($('rgc-search')?.value || '').trim().toLowerCase();
    return rows.filter((r) =>
      (!level || r.level === level) && (!major || r.major === major) && (!flag || r.flags.includes(flag)) &&
      (!q || `${r.studentCode} ${r.nameTh} ${r.advisorName}`.toLowerCase().includes(q)));
  }

  function renderChips() {
    const count = (l: string) => (l ? rows.filter((r) => r.level === l).length : rows.length);
    $('rgc-chips').innerHTML = LEVELS
      .map(([k, label]) => `<button type="button" data-level="${k}" aria-pressed="${level === k}">${label}<b>${count(k)}</b></button>`)
      .join('');
  }

  function fillSelects() {
    const majors = [...new Set(rows.map((r) => r.major).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th'));
    $('rgc-major').innerHTML = '<option value="">ทุกสาขา</option>' + majors.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
    const used = Object.keys(flags).filter((f) => rows.some((r) => r.flags.includes(f)));
    $('rgc-flag').innerHTML = '<option value="">ทุกผลตรวจ</option>' + used.map((f) => `<option value="${f}">${esc(flags[f].label)}</option>`).join('');
  }

  const RESULT_ICON: Record<string, string> = { OK: 'check_circle', NONE: 'remove_circle_outline' };
  function resultHtml(r: any): string {
    if (!r.flags.length) {
      const text = r.level === 'OK' ? 'ตรงกัน' : 'ยังไม่ครบขั้นตอน';
      return `<span class="rgc-tag rgc-tag--${r.level}"><span class="material-icons">${RESULT_ICON[r.level]}</span>${text}</span>`;
    }
    return r.flags
      .map((f: string) => `<span class="rgc-tag rgc-tag--${flags[f]?.level || 'CHECK'}"><span class="material-icons">${flags[f]?.level === 'BAD' ? 'error' : 'help'}</span>${esc(flags[f]?.label || f)}</span>`)
      .join('');
  }

  function rowHtml(r: any): string {
    const gradeTone = r.passed === true ? 'ok' : r.passed === false ? 'bad' : 'none';
    const name = r.studentId
      ? `<a href="/admin-student-detail?id=${Number(r.studentId)}" class="rgc-name">${esc(r.nameTh || '-')}</a>`
      : `<span class="rgc-name">${esc(r.nameTh || '-')}</span>`;
    return `<tr>
      <td class="text-center">${canNotify(r) ? `<input type="checkbox" data-student="${Number(r.studentId)}" ${selected.has(r.studentId) ? 'checked' : ''} aria-label="เลือก ${esc(r.nameTh)}">` : ''}</td>
      <td>${name}<div class="rgc-sub">${esc(r.studentCode)} · ${esc(r.major || '-')}</div>${r.advisorName ? `<div class="rgc-sub">ที่ปรึกษา: ${esc(r.advisorName)}</div>` : ''}</td>
      <td class="text-center"><span class="rgc-grade rgc-grade--${gradeTone}">${esc(r.grade || '-')}</span>${r.gradeTerm ? `<div class="rgc-sub">${esc(r.gradeTerm)}</div>` : ''}</td>
      <td>${esc(r.statusText)}${r.studentId ? `<div class="rgc-sub">ประเภท: ${PATH_LABEL[r.path] || '-'}</div>` : ''}</td>
      <td>${r.registered.length ? r.registered.map((x: any) => `<div>${esc(x.label)}${x.term ? ` <span class="rgc-sub">${esc(x.term)}</span>` : ''}</div>`).join('') : '<span class="rgc-sub">ไม่พบ</span>'}</td>
      <td><div class="rgc-tags">${resultHtml(r)}</div></td>
    </tr>`;
  }

  function render() {
    renderChips();
    const list = filtered();
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    page = Math.min(page, pages);
    const shown = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    $('rgc-tbody').innerHTML = shown.length
      ? shown.map(rowHtml).join('')
      : `<tr><td colspan="6" class="text-center py-6 text-gray-400">${level === 'BAD' && !rows.some((r) => r.level === 'BAD') ? 'ไม่พบรายการที่มีปัญหา' : 'ไม่พบรายการตามตัวกรอง'}</td></tr>`;
    $('rgc-pagination').innerHTML = pages > 1
      ? `<span>หน้า ${page}/${pages} · ${list.length} คน</span>
         <button type="button" class="btn btn-outline btn-sm" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>ก่อนหน้า</button>
         <button type="button" class="btn btn-outline btn-sm" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>ถัดไป</button>`
      : `<span>${list.length} คน</span>`;
    const pick = list.filter(canNotify);
    const all = $('rgc-select-all');
    all.disabled = !pick.length;
    all.checked = pick.length > 0 && pick.every((r) => selected.has(r.studentId));
    all.indeterminate = !all.checked && pick.some((r) => selected.has(r.studentId));
    const btn = $('rgc-notify');
    btn.disabled = !selected.size;
    $('rgc-notify-count').textContent = selected.size ? `(${selected.size})` : '';
  }

  async function run() {
    const fd = formData();
    if (!fd) return setMessage('กรุณาเลือกไฟล์ Excel อย่างน้อย 1 ไฟล์', 'error');
    const btn = $('rgc-run');
    btn.disabled = true;
    setMessage('กำลังเปรียบเทียบ...');
    try {
      const res = await fetch(API, { method: 'POST', body: fd });
      const data = await res.json();
      if (!data.success) {
        $('rgc-result').hidden = true;
        return setMessage(data.message || 'เปรียบเทียบไม่สำเร็จ', 'error');
      }
      rows = data.rows || [];
      flags = data.flags || {};
      selected.clear();
      page = 1;
      level = rows.some((r) => r.level === 'BAD') ? 'BAD' : '';
      $('rgc-search').value = '';
      fillSelects();
      $('rgc-result').hidden = false;
      const parts = [
        data.files.grades === null ? 'ไม่ได้เลือกไฟล์เกรด จึงไม่ตรวจเรื่องเกรด' : `เกรด ${data.files.grades} แถว`,
        data.files.registrations === null ? 'ไม่ได้เลือกไฟล์ลงทะเบียน จึงไม่ตรวจเรื่องลงทะเบียน' : `ลงทะเบียน ${data.files.registrations} แถว`,
      ];
      setMessage(`เปรียบเทียบแล้ว ${rows.length} คน · ${parts.join(' · ')}`);
      render();
    } catch (err) {
      console.error('reg compare error:', err);
      setMessage('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่', 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function exportResult() {
    const fd = formData();
    if (!fd) return setMessage('กรุณาเลือกไฟล์ Excel อย่างน้อย 1 ไฟล์', 'error');
    try {
      const res = await fetch(`${API}/export`, { method: 'POST', body: fd });
      if (!res.ok) return setMessage((await res.json()).message || 'ส่งออกไม่สำเร็จ', 'error');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ผลตรวจสอบกับ_REG.xlsx';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error('reg compare export error:', err);
      setMessage('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่', 'error');
    }
  }

  async function notifySelected() {
    const items = rows.filter((r) => selected.has(r.studentId)).map((r) => ({ studentId: r.studentId, flags: r.flags }));
    if (!items.length) return;
    if (!confirm(`แจ้งเตือนนิสิต ${items.length} คน และอาจารย์ที่ปรึกษาของแต่ละคน?\n(แจ้งในระบบ ไม่ส่งอีเมล)`)) return;
    const btn = $('rgc-notify');
    btn.disabled = true;
    try {
      const res = await fetch(`${API}/notify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) });
      const data = await res.json();
      if (!data.success) {
        alert('เกิดข้อผิดพลาด: ' + (data.message || 'ส่งแจ้งเตือนไม่สำเร็จ'));
      } else {
        alert('✅ ' + data.message);
        selected.clear();
      }
    } catch (err) {
      console.error('reg compare notify error:', err);
      alert('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่');
    } finally {
      render();
    }
  }

  function showFileName(kind: string) {
    const file = $(`rgc-file-${kind}`)?.files?.[0];
    const el = $(`rgc-filename-${kind}`);
    if (el) el.textContent = file ? file.name : 'ยังไม่ได้เลือกไฟล์';
    $(`rgc-box-${kind}`)?.classList.toggle('has-file', Boolean(file));
  }

  function init() {
    if (!$('workspace-regcheck')) return;
    $('rgc-run').addEventListener('click', run);
    $('rgc-export').addEventListener('click', exportResult);
    $('rgc-notify').addEventListener('click', notifySelected);
    for (const kind of ['grades', 'registrations']) $(`rgc-file-${kind}`).addEventListener('change', () => showFileName(kind));
    for (const id of ['rgc-major', 'rgc-flag']) $(id).addEventListener('change', () => { page = 1; render(); });
    $('rgc-search').addEventListener('input', () => { page = 1; render(); });
    $('rgc-chips').addEventListener('click', (e: any) => {
      const b = e.target.closest('button[data-level]');
      if (!b) return;
      level = b.dataset.level;
      page = 1;
      render();
    });
    $('rgc-pagination').addEventListener('click', (e: any) => {
      const b = e.target.closest('button[data-page]');
      if (!b || b.disabled) return;
      page = Number(b.dataset.page);
      render();
    });
    $('rgc-tbody').addEventListener('change', (e: any) => {
      const id = Number(e.target?.dataset?.student);
      if (!id) return;
      if (e.target.checked) selected.add(id); else selected.delete(id);
      render();
    });
    $('rgc-select-all').addEventListener('change', (e: any) => {
      for (const r of filtered().filter(canNotify)) {
        if (e.target.checked) selected.add(r.studentId); else selected.delete(r.studentId);
      }
      render();
    });
  }

  init();
})();
