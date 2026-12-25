// admin_course_acceptance.ts — เมนู "ผลตอบรับจากบริษัท" ของอาจารย์ประจำวิชา (workspace-acceptance ใน AdminDashboardPage · SCRUM-194)
// API: GET /api/admin/course-acceptance (จัดกลุ่มตามบริษัท) · บันทึกผ่านหน้าต่างเดียวกับหน้ารายละเอียดนิสิต (components/course_acceptance.ts)
(function () {
  const w = window as any;
  type Tab = 'waiting' | 'recorded';
  const ALERT_DAYS = 14; // รอเกิน 2 สัปดาห์ = ควรติดตาม
  const SHOW_NAMES = 6;

  let data: Record<Tab, any[]> = { waiting: [], recorded: [] };
  let tab: Tab = 'waiting';
  let loaded = false;
  let shown: any[] = [];
  const expanded = new Set<string>();

  const $ = (id: string) => document.getElementById(id) as any;
  const esc = (v: unknown) => w.IctText ? w.IctText.escapeHtml(String(v ?? '')) : String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const studentsIn = (t: Tab) => data[t].reduce((n, g) => n + g.students.length, 0);
  const isHttp = (u: unknown) => /^https?:\/\//i.test(String(u || ''));

  function updateCounts() {
    (['waiting', 'recorded'] as Tab[]).forEach((t) => {
      const el = $(`caq-count-${t}`);
      if (!el) return;
      el.textContent = String(data[t].length);
      el.classList.toggle('has-work', t === 'waiting' && data[t].length > 0);
    });
    const badge = $('badge-acceptance-waiting');
    if (badge) {
      const n = studentsIn('waiting');
      badge.textContent = `${n} คน`;
      badge.classList.toggle('has-work', n > 0);
    }
  }

  function studentHtml(s: any): string {
    let tag = '';
    if (s.uploaded) tag = '<span class="rq-chip rq-chip--lack" title="ไม่ต้องบันทึกซ้ำ เว้นแต่บริษัทแจ้งผลไม่ตรงกับไฟล์ของนิสิต">นิสิตอัปโหลดแล้ว รอที่ปรึกษาตรวจ</span>';
    if (s.recorded) {
      const no = s.recorded.result === 'REJECTED';
      const when = new Date(s.recorded.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      tag = `<span class="rq-chip" style="border-color:${no ? '#FECACA' : '#BBF7D0'}; background:${no ? '#FEF2F2' : '#F0FDF4'}; color:${no ? '#991B1B' : '#166534'};">${no ? 'ไม่รับ' : 'รับ'}</span>
        <span class="rq-meta" style="margin:0;">${esc(when)} น. โดย ${esc(s.recorded.by)}${isHttp(s.recorded.fileUrl) ? ` · <a href="${esc(s.recorded.fileUrl)}" target="_blank" rel="noopener noreferrer" style="color:#3730A3; text-decoration:underline;">ดูหลักฐาน</a>` : ''}</span>`;
    }
    return `<li style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; padding:4px 0; font-size:13.5px;">
      <a href="/admin-student-detail?id=${Number(s.id)}&tab=acceptance" style="color:#0F172A; text-decoration:none;"><span class="rq-code">${esc(s.studentCode)}</span>${esc(s.nameTh)}</a>${tag}</li>`;
  }

  function groupHtml(g: any, i: number): string {
    const late = tab === 'waiting' && (g.waitDays ?? 0) >= ALERT_DAYS;
    const wait = g.waitDays == null ? '' : `<span class="rq-count ${late ? 'rq-count--fail' : 'rq-count--info'}" title="นับจากวันที่ในหนังสือขอความอนุเคราะห์">รอมา ${g.waitDays} วัน</span>`;
    const open = expanded.has(`${tab}|${g.key}`) || g.students.length <= SHOW_NAMES;
    const list = open ? g.students : g.students.slice(0, SHOW_NAMES);
    return `
      <article class="rq-item" style="padding:14px 16px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
          <div style="min-width:0; flex:1 1 260px;">
            <div class="rq-name">${esc(g.companyName)}</div>
            <div class="rq-meta">${esc(g.province || 'ไม่ระบุจังหวัด')} · นิสิต ${g.students.length} คน</div>
          </div>
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            ${tab === 'waiting' ? wait : ''}
            <button type="button" class="rq-btn ${tab === 'waiting' ? 'rq-btn--primary' : 'rq-btn--ghost'}" onclick="openAcceptanceGroup(${i})">
              <span class="material-icons" aria-hidden="true">edit_note</span>${tab === 'waiting' ? 'บันทึกผล' : 'แก้ผล'}
            </button>
          </div>
        </div>
        <ul style="list-style:none; margin:10px 0 0; padding:8px 0 0; border-top:1px solid #F1F5F9;">${list.map(studentHtml).join('')}</ul>
        ${open ? '' : `<button type="button" class="rq-btn rq-btn--ghost" style="margin-top:6px;" onclick="expandAcceptanceGroup(${i})">ดูอีก ${g.students.length - SHOW_NAMES} คน</button>`}
      </article>`;
  }

  function render() {
    const list = $('caq-list');
    if (!list || !loaded) return;
    (['waiting', 'recorded'] as Tab[]).forEach((t) => $(`caq-tab-${t}`)?.setAttribute('aria-selected', String(t === tab)));
    updateCounts();
    $('caq-intro').textContent = tab === 'waiting'
      ? 'ออกหนังสือขอความอนุเคราะห์แล้ว ยังไม่ได้ผลจากบริษัท · บันทึกเมื่อบริษัทตอบมาที่อาจารย์โดยตรง (แบบตอบรับ อีเมล หรือ LINE)'
      : 'บันทึกแล้ว รอเจ้าหน้าที่ยืนยัน · แก้ผลได้จนกว่าเจ้าหน้าที่จะยืนยัน';
    const q = String($('caq-search')?.value || '').trim().toLowerCase();
    shown = data[tab].filter((g) => !q || `${g.companyName} ${g.province} ${g.students.map((s: any) => `${s.studentCode} ${s.nameTh}`).join(' ')}`.toLowerCase().includes(q));
    if (!shown.length) {
      const text = q ? 'ไม่พบบริษัทหรือนิสิตที่ค้นหา' : tab === 'waiting' ? 'ไม่มีนิสิตที่รอผลจากบริษัท' : 'ยังไม่มีผลที่รอเจ้าหน้าที่ยืนยัน';
      list.innerHTML = `<div class="rq-empty"><span class="material-icons" aria-hidden="true">${q ? 'search_off' : 'task_alt'}</span>${text}</div>`;
      return;
    }
    list.innerHTML = shown.map(groupHtml).join('');
  }

  async function load() {
    try {
      const res = await fetch('/api/admin/course-acceptance');
      const body = await res.json();
      if (!body.success) throw new Error(body.message);
      data = { waiting: body.waiting || [], recorded: body.recorded || [] };
      loaded = true;
      updateCounts();
      render();
    } catch (err: any) {
      console.error('loadCourseAcceptance error:', err);
      const list = $('caq-list');
      if (list) list.innerHTML = `<div class="rq-empty">${esc(err?.message || 'โหลดรายการไม่สำเร็จ')}</div>`;
    }
  }

  w.loadCourseAcceptance = load;
  w.renderCourseAcceptance = render;
  w.setCourseAcceptanceTab = function (next: Tab) {
    tab = next === 'recorded' ? 'recorded' : 'waiting';
    render();
  };
  w.expandAcceptanceGroup = function (i: number) {
    if (shown[i]) expanded.add(`${tab}|${shown[i].key}`);
    render();
  };
  w.openAcceptanceGroup = function (i: number) {
    const g = shown[i];
    if (!g || !w.openCourseAcceptance) return;
    // รอผล: ติ๊กให้ทุกคน ยกเว้นคนที่อัปโหลดเองแล้ว (รอที่ปรึกษาตรวจอยู่)
    // แก้ผล: มีหลายคนให้อาจารย์ติ๊กเอง กันทับผลของคนที่ไม่ได้ตั้งใจแก้
    const preset = tab === 'recorded' && g.students.length > 1 ? [] : g.students.filter((s: any) => !s.uploaded).map((s: any) => s.id);
    w.openCourseAcceptance(g.students[0].id, load, preset);
  };

  // ตัวเลขบนเมนู: โหลดตั้งแต่เปิดหน้าอาจารย์ประจำวิชา
  if (document.querySelector('#admin-dashboard.is-course-admin')) load();
})();
