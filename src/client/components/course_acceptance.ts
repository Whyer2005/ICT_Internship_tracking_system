// course_acceptance.ts — หน้าต่าง "บันทึกผลตอบรับ" ของอาจารย์ประจำวิชา (SCRUM-194 · BR-41.3)
// window.openCourseAcceptance(studentId, onDone, presetIds?) · API: /api/admin/course-acceptance (src/api/courseAcceptanceRoutes.ts)
// ใช้เมื่อบริษัทส่งคำตอบให้อาจารย์โดยตรง — สไตล์ .sfill อยู่ใน staff_fill.ts (โหลดก่อนไฟล์นี้)
(function () {
  const w = window as any;
  let dialog: HTMLDialogElement | null = null;
  let done: (() => void) | null = null;

  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  const $ = (sel: string) => dialog!.querySelector(sel) as any;

  function build() {
    w.ensureSfillStyle();
    dialog = document.createElement('dialog');
    dialog.className = 'sfill';
    dialog.setAttribute('aria-labelledby', 'cacc-title');
    dialog.innerHTML = `
      <form method="dialog" id="cacc-form">
        <div><h2 id="cacc-title">บันทึกผลตอบรับจากบริษัท</h2><p id="cacc-who">กำลังโหลด...</p></div>
        <div class="sfill-choice" role="radiogroup" aria-label="ผลจากบริษัท" style="grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));">
          <label><input type="radio" name="cacc-result" value="ACCEPTED"><span><b>รับเข้าฝึกงาน</b><small>เจ้าหน้าที่ยืนยันแล้วออกหนังสือส่งตัว</small></span></label>
          <label><input type="radio" name="cacc-result" value="REJECTED"><span><b>ไม่รับ</b><small>นิสิตยื่นที่ใหม่ได้หลังเจ้าหน้าที่ยืนยัน</small></span></label>
        </div>
        <label class="sfill-field"><span>บริษัทตอบมาทางไหน <span class="sfill-req">* ต้องเลือก</span></span>
          <select id="cacc-channel"><option value="">เลือก</option><option value="FORM">แบบตอบรับ</option><option value="EMAIL">อีเมล</option><option value="LINE">LINE</option></select></label>
        <label class="sfill-field"><span>หลักฐาน (PDF หรือภาพหน้าจอ) <span class="sfill-req">* ต้องแนบ</span></span>
          <input type="file" id="cacc-file" accept=".pdf,.jpg,.jpeg,.png,.webp"></label>
        <div class="sfill-field"><span>นิสิต <span id="cacc-hint" style="font-weight:400; color:#5B6678;"></span></span><div class="sfill-list" id="cacc-students"></div></div>
        <label class="sfill-field"><span>หมายเหตุ (ไม่บังคับ)</span><textarea id="cacc-note" rows="2" maxlength="500" placeholder="เช่น เหตุผลที่บริษัทไม่รับ"></textarea></label>
        <div class="sfill-error" id="cacc-error" role="alert" hidden></div>
        <div class="sfill-foot">
          <button type="button" class="sfill-btn" data-close>ยกเลิก</button>
          <button type="submit" class="sfill-btn sfill-btn--main" id="cacc-save">บันทึกและส่งให้เจ้าหน้าที่</button>
        </div>
      </form>`;
    document.body.appendChild(dialog);
    dialog.addEventListener('click', (e: any) => {
      if (e.target === dialog || e.target.closest('[data-close]')) dialog!.close();
    });
    $('#cacc-form').addEventListener('submit', (e: Event) => {
      e.preventDefault();
      submit();
    });
  }

  function showError(text: string) {
    const el = $('#cacc-error');
    el.textContent = text;
    el.hidden = !text;
  }

  const checkedIds = () => [...dialog!.querySelectorAll('#cacc-students input:checked')].map((el: any) => el.value);

  async function submit() {
    const result = $('input[name="cacc-result"]:checked')?.value;
    if (!result) return showError('กรุณาเลือกผลจากบริษัท: รับ หรือ ไม่รับ');
    if (!$('#cacc-channel').value) return showError('กรุณาเลือกว่าบริษัทตอบมาทางไหน');
    const file = $('#cacc-file').files?.[0];
    if (!file) return showError('กรุณาแนบหลักฐานจากบริษัท');
    const ids = checkedIds();
    if (!ids.length) return showError('กรุณาเลือกนิสิตอย่างน้อย 1 คน');
    const btn = $('#cacc-save');
    btn.disabled = true;
    btn.textContent = 'กำลังบันทึก...';
    showError('');
    try {
      const fd = new FormData();
      fd.append('result', result);
      fd.append('channel', $('#cacc-channel').value);
      fd.append('note', $('#cacc-note').value.trim());
      fd.append('studentIds', ids.join(','));
      fd.append('file', file); // ไฟล์ต้องอยู่ท้าย ให้ server อ่านช่องอื่นได้ก่อน
      const data = await (await fetch('/api/admin/course-acceptance', { method: 'POST', body: fd })).json();
      if (!data.success) return showError(data.message || 'บันทึกผลไม่สำเร็จ');
      dialog!.close();
      alert('✅ ' + data.message);
      done?.();
    } catch (_) {
      showError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่');
    } finally {
      btn.disabled = false;
      btn.textContent = 'บันทึกและส่งให้เจ้าหน้าที่';
    }
  }

  /** presetIds = นิสิตที่ติ๊กไว้ให้ (เปิดจากเมนูผลตอบรับ) · ไม่ส่ง = ติ๊กเฉพาะนิสิตที่เปิดอยู่ */
  w.openCourseAcceptance = async function (studentId: number, onDone?: () => void, presetIds?: number[]) {
    if (!dialog) build();
    done = onDone || null;
    $('#cacc-form').reset();
    $('#cacc-who').textContent = 'กำลังโหลด...';
    $('#cacc-students').innerHTML = '';
    $('#cacc-hint').textContent = '';
    $('#cacc-save').disabled = true;
    showError('');
    dialog!.showModal();
    try {
      const data = await (await fetch(`/api/admin/course-acceptance/${Number(studentId)}`)).json();
      if (!data.success) throw new Error(data.message);
      $('#cacc-who').textContent = [data.companyName, data.province].filter(Boolean).join(' · ') || '-';
      if (!data.allowed) return showError(`ยังบันทึกไม่ได้: ${data.reason}`);
      const list = data.students || [];
      $('#cacc-hint').textContent = list.length > 1 ? `— มีนิสิตบริษัทเดียวกันอีก ${list.length - 1} คน เลือกพร้อมกันได้ · ผลไม่เหมือนกันให้บันทึกแยกครั้ง` : '';
      $('#cacc-students').innerHTML = list.map((s: any, i: number) => {
        const note = s.recorded ? `${s.recorded} — บันทึกใหม่จะใช้แทน` : s.hasFile ? 'นิสิตอัปโหลดไว้แล้ว — บันทึกนี้จะใช้แทน (ไฟล์เดิมเก็บไว้)' : '';
        return `<label><input type="checkbox" value="${Number(s.id)}" ${(presetIds ? presetIds.includes(s.id) : i === 0) ? 'checked' : ''}><span>${esc(s.studentCode)} ${esc(s.nameTh)}${note ? `<small>${esc(note)}</small>` : ''}</span></label>`;
      }).join('');
      $('#cacc-save').disabled = false;
    } catch (err: any) {
      $('#cacc-who').textContent = '';
      showError(err?.message || 'โหลดข้อมูลไม่สำเร็จ');
    }
  };
})();
