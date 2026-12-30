// staff_fill.ts — หน้าต่าง "กรอกแทนนิสิต" ของเจ้าหน้าที่ ในหน้ารายละเอียดนิสิต (SCRUM-189 · BR-22.1)
// window.openStaffFill(studentId) · API: /api/admin/super-admin/on-behalf/:id (src/api/staffFillRoutes.ts)
// - แบบตอบรับ: ส่งไฟล์จากหน้าต่างนี้เลย · Checklist: จำเหตุผลไว้ใน sessionStorage แล้วไปหน้า /checklist?fill=<id> (ฟอร์มเดียวกับนิสิต)
(function () {
  const w = window as any;
  const KEY = 'ict:staff-fill';
  let dialog: HTMLDialogElement | null = null;
  let info: any = null;

  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  const $ = (sel: string) => dialog!.querySelector(sel) as any;
  const todayYmd = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // เวลาไทย

  const CSS = `
    .sfill { width:min(600px, calc(100vw - 32px)); max-height:88vh; margin:auto; padding:0; border:0; border-radius:18px; box-shadow:0 24px 60px rgba(15,23,42,.3); color:#0F172A; font-size:14.5px; }
    .sfill::backdrop { background:rgba(15,23,42,.5); }
    .sfill [hidden] { display:none !important; }
    .sfill form { display:flex; flex-direction:column; gap:14px; padding:22px 24px; }
    .sfill h2 { margin:0; font-size:18px; font-weight:800; color:#1E1B4B; }
    .sfill p { margin:0; color:#5B6678; font-size:13.5px; line-height:1.6; }
    .sfill-choice { display:grid; gap:10px; }
    .sfill-choice label { display:flex; gap:10px; align-items:flex-start; padding:12px 14px; border:1px solid #CBD5E1; border-radius:12px; cursor:pointer; }
    .sfill-choice label:has(input:checked) { border-color:#3730A3; background:#EEF2FF; }
    .sfill-choice label:has(input:disabled) { background:#F8FAFC; color:#64748B; cursor:not-allowed; }
    .sfill-choice b { display:block; font-size:14.5px; }
    .sfill-choice small { font-size:13px; color:#5B6678; }
    .sfill-field { display:flex; flex-direction:column; gap:6px; font-size:13.5px; font-weight:700; color:#334155; }
    .sfill-field :is(input, textarea, select) { width:100%; box-sizing:border-box; border:1px solid #CBD5E1; border-radius:10px; background:#fff; color:#0F172A; font:inherit; font-size:14px; font-weight:400; padding:10px 12px; }
    .sfill-field input[type="file"] { border:0; padding:0; }
    .sfill-field input[type="file"]::file-selector-button { height:42px; margin-right:12px; padding:0 14px; border:1px solid #C7D2FE; border-radius:10px; background:#fff; color:#3730A3; font:inherit; font-weight:700; cursor:pointer; }
    .sfill-req { color:#B91C1C; font-size:12.5px; font-weight:600; }
    .sfill-confirm { display:flex; gap:10px; align-items:flex-start; padding:12px 14px; border:1px solid #FCD34D; border-radius:12px; background:#FFFBEB; color:#78350F; font-size:14px; cursor:pointer; }
    .sfill input:is([type="radio"], [type="checkbox"]) { width:18px; height:18px; margin-top:2px; flex:none; }
    .sfill-list { display:grid; gap:6px; max-height:190px; overflow:auto; padding:10px 12px; border:1px solid #E2E8F0; border-radius:12px; }
    .sfill-list label { display:flex; gap:10px; align-items:flex-start; font-size:14px; cursor:pointer; }
    .sfill-list small { display:block; font-size:12.5px; color:#92400E; }
    .sfill :is(input, textarea, select, button):focus-visible { outline:3px solid #A5B4FC; outline-offset:2px; }
    .sfill-error { padding:9px 12px; border-radius:10px; background:#FEF2F2; color:#B91C1C; font-size:13.5px; }
    .sfill-foot { display:flex; justify-content:flex-end; gap:10px; flex-wrap:wrap; }
    .sfill-btn { min-height:42px; padding:0 18px; border:1px solid #C7D2FE; border-radius:10px; background:#fff; color:#3730A3; font:inherit; font-size:14px; font-weight:700; cursor:pointer; }
    .sfill-btn--main { border-color:#3730A3; background:#3730A3; color:#fff; }
    .sfill-btn:disabled { opacity:.5; cursor:not-allowed; }`;

  /** ใส่สไตล์ .sfill ครั้งเดียว — ใช้ร่วมกับ course_acceptance.ts */
  w.ensureSfillStyle = function () {
    if (document.getElementById('sfill-style')) return;
    const style = document.createElement('style');
    style.id = 'sfill-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  };

  function build() {
    w.ensureSfillStyle();
    dialog = document.createElement('dialog');
    dialog.className = 'sfill';
    dialog.setAttribute('aria-labelledby', 'sfill-title');
    dialog.innerHTML = `
      <form method="dialog" id="sfill-form">
        <div><h2 id="sfill-title">กรอกแทนนิสิต</h2><p id="sfill-who">กำลังโหลด...</p></div>
        <div class="sfill-choice" id="sfill-choice" role="radiogroup" aria-label="เลือกสิ่งที่กรอกแทน"></div>
        <label class="sfill-field" id="sfill-file-row" hidden><span>ไฟล์แบบตอบรับ <span class="sfill-req">* ต้องเลือก</span></span>
          <input type="file" id="sfill-file" accept=".pdf,.jpg,.jpeg,.png,.webp"></label>
        <label class="sfill-field"><span>วันที่นิสิตมายื่น</span><input type="date" id="sfill-date"></label>
        <label class="sfill-field"><span>เหตุผล <span class="sfill-req">* ต้องกรอก</span></span>
          <textarea id="sfill-reason" rows="2" maxlength="300" placeholder="เช่น ได้ที่ฝึกหลังปิดรับยื่น"></textarea></label>
        <label class="sfill-confirm"><input type="checkbox" id="sfill-confirm"><span>ยืนยันว่านิสิตมาติดต่อด้วยตนเอง ไม่ใช่เพื่อนมาแทน</span></label>
        <div class="sfill-error" id="sfill-error" role="alert" hidden></div>
        <div class="sfill-foot">
          <button type="button" class="sfill-btn" data-close>ยกเลิก</button>
          <button type="submit" class="sfill-btn sfill-btn--main" id="sfill-save">ถัดไป</button>
        </div>
      </form>`;
    document.body.appendChild(dialog);
    dialog.addEventListener('click', (e: any) => {
      if (e.target === dialog || e.target.closest('[data-close]')) dialog!.close();
    });
    $('#sfill-choice').addEventListener('change', syncAction);
    $('#sfill-form').addEventListener('submit', (e: Event) => {
      e.preventDefault();
      submit();
    });
  }

  const action = () => $('#sfill-choice input:checked')?.value || '';

  function showError(text: string) {
    const el = $('#sfill-error');
    el.textContent = text;
    el.hidden = !text;
  }

  function syncAction() {
    $('#sfill-file-row').hidden = action() !== 'ACCEPTANCE';
    $('#sfill-save').textContent = action() === 'ACCEPTANCE' ? 'ส่งแบบตอบรับแทนนิสิต' : 'ไปกรอก Checklist';
    $('#sfill-save').disabled = !action();
    showError('');
  }

  function render() {
    const s = info.student;
    $('#sfill-who').textContent = `${s.nameTh} · ${s.studentCode}${s.major ? ` · ${s.major}` : ''} — ใช้เมื่อนิสิตเลยกำหนด ระบบจะเก็บประวัติและแจ้งนิสิตกับอาจารย์ที่ปรึกษา`;
    const option = (value: string, title: string, note: string, state: any) => `
      <label><input type="radio" name="sfill-action" value="${value}" ${state.allowed ? '' : 'disabled'}>
        <span><b>${title}</b><small>${esc(state.allowed ? note : `ยังกรอกไม่ได้: ${state.reason}`)}</small></span></label>`;
    $('#sfill-choice').innerHTML =
      option('CHECKLIST', 'Checklist สถานประกอบการ', 'ฟอร์มเดียวกับที่นิสิตกรอก เลือกรอบที่เลยวันปิดได้', info.checklist) +
      option('ACCEPTANCE', 'แบบตอบรับ', `${info.acceptance.companyName || 'บริษัทปัจจุบัน'}${info.acceptance.hasFile ? ' · มีไฟล์เดิมอยู่แล้ว ไฟล์ใหม่จะแทนที่' : ''}`, info.acceptance);
    const first = $('#sfill-choice input:not(:disabled)');
    if (first) first.checked = true;
    syncAction();
    if (!first) showError('ตอนนี้ยังไม่มีขั้นตอนที่กรอกแทนได้');
  }

  async function submit() {
    const meta = { reason: $('#sfill-reason').value.trim(), effectiveDate: $('#sfill-date').value, confirmedInPerson: Boolean($('#sfill-confirm').checked) };
    if (!meta.reason) return showError('กรุณาระบุเหตุผลที่กรอกแทนนิสิต');
    if (!meta.confirmedInPerson) return showError('กรุณายืนยันว่านิสิตมาติดต่อด้วยตนเอง');
    if (meta.effectiveDate > todayYmd()) return showError('วันที่นิสิตมายื่นต้องไม่เกินวันนี้');
    const id = info.student.id;
    if (action() === 'CHECKLIST') {
      sessionStorage.setItem(KEY, JSON.stringify({ student: info.student, meta }));
      window.location.href = `/checklist?fill=${id}`;
      return;
    }
    const file = $('#sfill-file').files?.[0];
    if (!file) return showError('กรุณาเลือกไฟล์แบบตอบรับ');
    const btn = $('#sfill-save');
    btn.disabled = true;
    btn.textContent = 'กำลังส่ง...';
    showError('');
    try {
      const fd = new FormData();
      Object.entries(meta).forEach(([k, v]) => fd.append(k, String(v)));
      fd.append('file', file); // ไฟล์ต้องอยู่ท้าย ให้ server อ่านช่องอื่นได้ก่อน
      const data = await (await fetch(`/api/admin/super-admin/on-behalf/${id}/acceptance-form`, { method: 'POST', body: fd })).json();
      if (!data.success) {
        syncAction();
        return showError(data.message || 'ส่งแบบตอบรับไม่สำเร็จ');
      }
      alert('✅ ' + data.message);
      window.location.href = `/admin-student-detail?id=${id}&tab=acceptance`;
      window.location.reload();
    } catch (_) {
      syncAction();
      showError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่');
    }
  }

  w.openStaffFill = async function (studentId: number) {
    if (!dialog) build();
    $('#sfill-choice').innerHTML = '';
    $('#sfill-who').textContent = 'กำลังโหลด...';
    $('#sfill-reason').value = '';
    $('#sfill-file').value = '';
    $('#sfill-confirm').checked = false;
    $('#sfill-date').value = $('#sfill-date').max = todayYmd();
    $('#sfill-save').disabled = true;
    showError('');
    dialog!.showModal();
    try {
      const data = await (await fetch(`/api/admin/super-admin/on-behalf/${Number(studentId)}`)).json();
      if (!data.success) throw new Error(data.message);
      info = data;
      render();
    } catch (err: any) {
      $('#sfill-who').textContent = '';
      showError(err?.message || 'โหลดข้อมูลไม่สำเร็จ');
    }
  };
})();
