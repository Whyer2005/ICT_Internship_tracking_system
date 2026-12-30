// advisor_assign.ts — หน้าต่าง "ตั้งอาจารย์ที่ปรึกษา" ของอาจารย์ประจำวิชา (หลายคนต่อนิสิต · SCRUM-149)
// window.openAdvisorAssign(studentIds, major, onDone) · API: /api/admin/advisor-assignments (src/api/advisorAssignRoutes.ts)
// ใช้สไตล์ .sfill จาก staff_fill.ts
(function () {
  const w = window as any;
  const API = '/api/admin/advisor-assignments';
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

  const CSS = `
    .sfill .aa-h { margin:0 0 8px; font-size:14.5px; font-weight:800; color:#1E1B4B; }
    .sfill .aa-now { display:grid; gap:8px; margin:0; padding:0; list-style:none; }
    .sfill .aa-now li { display:flex; align-items:center; gap:10px; padding:8px 8px 8px 14px; border:1px solid #CBD5E1; border-radius:10px; font-size:14.5px; }
    .sfill .aa-now span { flex:1; min-width:0; }
    .sfill .aa-now small { color:#5B6678; font-size:13px; }
    .sfill .aa-now li.is-off { background:#FEF2F2; border-color:#FECACA; color:#7F1D1D; }
    .sfill .aa-now li.is-off b { text-decoration:line-through; }
    .sfill .aa-now .sfill-btn { min-height:34px; padding:0 12px; font-size:13px; }
    .sfill .aa-none { padding:10px 14px; border-radius:10px; background:#FFFBEB; color:#78350F; }
    .sfill .aa-list { max-height:230px; }
    .sfill .aa-list label { align-items:center; padding:5px 2px; }
    .sfill .aa-list span { flex:1; min-width:0; }
    .sfill .aa-list small { display:inline; color:#5B6678; font-size:13px; }`;

  w.openAdvisorAssign = async function (studentIds: number[], major: string, onDone: () => void) {
    w.ensureSfillStyle();
    if (!document.getElementById('aa-style')) {
      const s = document.createElement('style');
      s.id = 'aa-style';
      s.textContent = CSS;
      document.head.appendChild(s);
    }
    const d = document.createElement('dialog');
    d.className = 'sfill';
    d.setAttribute('aria-labelledby', 'aa-title');
    d.innerHTML = `
      <form>
        <div><h2 id="aa-title">อาจารย์ที่ปรึกษา</h2>
          <p>เลือกนิสิต ${studentIds.length} คน · ที่ปรึกษาทุกคนตรวจงานได้เท่ากัน คนเดียวอนุมัติก็ผ่าน</p></div>
        <section><h3 class="aa-h">ที่ปรึกษาตอนนี้</h3><div id="aa-now"><p>กำลังโหลด...</p></div></section>
        <section><h3 class="aa-h">เพิ่มที่ปรึกษา</h3>
          <label class="sfill-field" style="margin-bottom:8px;"><input type="search" id="aa-q" placeholder="ค้นหาชื่ออาจารย์" aria-label="ค้นหาชื่ออาจารย์"></label>
          <div class="sfill-list aa-list" id="aa-list"></div></section>
        <div class="sfill-error" role="alert" hidden></div>
        <div class="sfill-foot">
          <button type="button" class="sfill-btn" data-close>ยกเลิก</button>
          <button type="submit" class="sfill-btn sfill-btn--main" disabled>บันทึก</button>
        </div>
      </form>`;
    document.body.appendChild(d);
    const $ = (sel: string) => d.querySelector(sel) as any;
    const fail = (message: string) => { const e = $('.sfill-error'); e.textContent = message; e.hidden = !message; };
    d.addEventListener('close', () => d.remove());
    d.showModal();

    const add = new Set<number>();
    const remove = new Set<number>();
    let current: any[] = [];
    let advisors: any[] = [];
    let total = studentIds.length;

    const sync = () => { $('[type=submit]').disabled = !add.size && !remove.size; };
    function renderNow() {
      $('#aa-now').innerHTML = current.length
        ? `<ul class="aa-now">${current.map((a) => `<li class="${remove.has(a.id) ? 'is-off' : ''}"><span><b>${esc(a.name)}</b>${total > 1 ? ` <small>${a.count === total ? 'ทุกคน' : `${a.count} จาก ${total} คน`}</small>` : ''}</span>
            <button type="button" class="sfill-btn" data-off="${a.id}">${remove.has(a.id) ? 'ไม่เอาออกแล้ว' : 'เอาออก'}</button></li>`).join('')}</ul>`
        : '<p class="aa-none">ยังไม่มีที่ปรึกษา</p>';
    }
    function renderList() {
      const q = $('#aa-q').value.trim().toLowerCase();
      // คนที่เป็นที่ปรึกษาของนิสิตครบทุกคนแล้ว ไม่ต้องเพิ่มอีก
      const full = new Set(current.filter((a) => a.count === total).map((a) => a.id));
      const list = advisors.filter((a) => !full.has(a.id) && (!q || `${a.name} ${a.department || ''}`.toLowerCase().includes(q)));
      $('#aa-list').innerHTML = list.length
        ? list.map((a) => `<label><input type="checkbox" value="${a.id}"${add.has(a.id) ? ' checked' : ''}><span>${esc(a.name)} <small>ดูแล ${a.studentCount} คน</small></span></label>`).join('')
        : `<p>${q ? 'ไม่พบอาจารย์ชื่อนี้' : 'ไม่มีอาจารย์ให้เพิ่ม'}</p>`;
    }

    d.addEventListener('click', (e: any) => {
      if (e.target === d || e.target.closest('[data-close]')) return d.close();
      const off = e.target.closest('[data-off]');
      if (!off) return;
      const id = Number(off.dataset.off);
      if (remove.has(id)) remove.delete(id);
      else { remove.add(id); add.delete(id); }
      renderNow();
      renderList();
      sync();
    });
    $('#aa-q').addEventListener('input', renderList);
    $('#aa-list').addEventListener('change', (e: any) => {
      const id = Number(e.target.value);
      if (e.target.checked) { add.add(id); remove.delete(id); } else add.delete(id);
      renderNow();
      sync();
    });
    d.querySelector('form')!.addEventListener('submit', async (e) => {
      e.preventDefault();
      const left = current.filter((a) => !remove.has(a.id)).length + add.size;
      if (!left && !confirm('นิสิตที่เลือกจะไม่มีที่ปรึกษาเลย และยื่น Checklist แล้วจะไม่มีคนตรวจ\n\nบันทึกต่อหรือไม่?')) return;
      const btn = $('[type=submit]');
      btn.disabled = true;
      fail('');
      try {
        const res = await fetch(API, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentIds, add: [...add], remove: [...remove] }),
        });
        const data = await res.json();
        if (data.success) {
          d.close();
          alert('✅ ' + data.message);
          onDone();
          return;
        }
        fail(data.message || 'บันทึกไม่สำเร็จ');
      } catch (err) {
        console.error(err);
        fail('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง');
      }
      sync();
    });

    try {
      const url = major && major !== 'ALL' ? `/api/admin/advisors?major=${encodeURIComponent(major)}` : '/api/admin/advisors';
      const [now, all] = await Promise.all([
        fetch(`${API}?ids=${studentIds.join(',')}`).then((r) => r.json()),
        fetch(url).then((r) => r.json()),
      ]);
      if (!now.success || !all.success) throw new Error(now.message || all.message || 'โหลดข้อมูลไม่สำเร็จ');
      current = now.current;
      total = now.total;
      advisors = all.advisors;
      renderNow();
      renderList();
    } catch (err: any) {
      $('#aa-now').innerHTML = '';
      fail(err?.message || 'โหลดข้อมูลไม่สำเร็จ');
    }
  };
})();
