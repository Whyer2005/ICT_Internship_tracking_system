// company_summary.ts — หน้าสรุปรายบริษัท (CR-025 · FR-RPT-06): แต่ละบริษัทมีนิสิตยื่นกี่คน ชื่ออะไร (ดูอย่างเดียว)
// ใช้ร่วมกัน: AdminDashboardPage (workspace-companysummary · GET /api/admin/company-summary)
//            AdvisorDashboardPage (advisor-workspace-companysummary · GET /api/advisor/company-summary)
// เรียก window.CompanySummary.load(rootId, apiUrl) ตอนเปิดเมนู — โหลดใหม่ทุกครั้ง
// ตัวกรองสาขา / รุ่น / รอบออกฝึก / สถานะ คำนวณที่ server (src/utils/companySummary.ts) · ช่องค้นหากรองในหน้า
// ห่อด้วย IIFE เพราะสคริปต์ฝั่ง client ใช้ global scope ร่วมกัน
(function () {
  const w = window as any;
  type FilterKey = 'majorCode' | 'cohort' | 'windowTerm' | 'status';
  const FILTER_KEYS: FilterKey[] = ['majorCode', 'cohort', 'windowTerm', 'status'];

  // สีป้ายสถานะ (ใช้ .rq-count ของหน้าคิวตรวจ)
  const STATUS_CLASS: Record<string, string> = {
    CHECKLIST_PENDING: 'rq-count--wait',
    CHECKLIST_REJECTED: 'rq-count--fail',
    CHECKLIST_APPROVED: 'rq-count--info',
    request_letter_issued: 'rq-count--info',
    acceptance_uploaded: 'rq-count--info',
    dispatch_letter_issued: 'rq-count--done',
    dispatched: 'rq-count--done',
  };

  const st = {
    rootId: '',
    apiUrl: '',
    data: null as any,
    seq: 0,
    filters: { majorCode: 'ALL', cohort: 'ALL', windowTerm: 'ALL', status: 'ALL' } as Record<FilterKey, string>,
    open: new Set<string>(),
  };

  const $ = (id: string) => document.getElementById(`cs-${id}`) as any;
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

  function buildShell() {
    const root = document.getElementById(st.rootId);
    if (!root) return;
    root.innerHTML = `
      <p class="rq-intro" id="cs-intro"></p>
      <div class="cs-toolbar">
        <label class="rq-search">
          <span class="material-icons" aria-hidden="true">search</span>
          <input type="search" id="cs-search" class="input-field" placeholder="ค้นหาบริษัท / รหัส / ชื่อนิสิต" aria-label="ค้นหาบริษัทหรือนิสิต" />
        </label>
        <select id="cs-f-majorCode" class="input-field cs-select" aria-label="กรองตามสาขา" style="display:none;"></select>
        <select id="cs-f-cohort" class="input-field cs-select" aria-label="กรองตามรุ่น"></select>
        <select id="cs-f-windowTerm" class="input-field cs-select" aria-label="กรองตามรอบออกฝึก"></select>
        <select id="cs-f-status" class="input-field cs-select" aria-label="กรองตามสถานะ"></select>
        <button type="button" id="cs-clear" class="cs-link" hidden>ล้างตัวกรอง</button>
        <button type="button" id="cs-expand" class="cs-link">ขยายทั้งหมด</button>
      </div>
      <p class="cs-summary" id="cs-summary" role="status"></p>
      <div class="rq-list" id="cs-list"><div class="rq-empty">กำลังโหลด...</div></div>`;
    $('search').addEventListener('input', renderList);
    FILTER_KEYS.forEach((k) =>
      $(`f-${k}`).addEventListener('change', (e: Event) => {
        st.filters[k] = (e.target as HTMLSelectElement).value || 'ALL';
        fetchData();
      })
    );
    $('clear').addEventListener('click', () => {
      FILTER_KEYS.forEach((k) => (st.filters[k] = 'ALL'));
      $('search').value = '';
      fetchData();
    });
    $('expand').addEventListener('click', toggleAll);
    $('list').addEventListener('click', (e: Event) => {
      const head = (e.target as HTMLElement).closest('[data-cs-key]');
      if (!head) return;
      const key = head.getAttribute('data-cs-key') || '';
      if (st.open.has(key)) st.open.delete(key);
      else st.open.add(key);
      renderList();
    });
  }

  function fillSelect(key: FilterKey, allLabel: string, items: Array<{ value: string; label: string }>) {
    const sel = $(`f-${key}`) as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML =
      `<option value="ALL">${esc(allLabel)}</option>` +
      items.map((i) => `<option value="${esc(i.value)}">${esc(i.label)}</option>`).join('');
    sel.value = items.some((i) => i.value === st.filters[key]) ? st.filters[key] : 'ALL';
  }

  function syncFilterUi() {
    FILTER_KEYS.forEach((k) => $(`f-${k}`)?.classList.toggle('is-active', st.filters[k] !== 'ALL'));
    const clear = $('clear');
    if (clear) clear.hidden = FILTER_KEYS.every((k) => st.filters[k] === 'ALL') && !String($('search')?.value || '').trim();
  }

  function fillFilters(opts: any) {
    const majors = opts?.majors || [];
    fillSelect('majorCode', 'ทุกสาขา', majors.map((m: any) => ({ value: m.code, label: m.name })));
    // เห็นสาขาเดียว (อาจารย์ประจำวิชา / อาจารย์ที่ปรึกษาส่วนใหญ่) ไม่ต้องมีตัวกรองสาขา
    const majorSel = $('f-majorCode');
    if (majorSel) majorSel.style.display = majors.length > 1 ? '' : 'none';
    fillSelect('cohort', 'ทุกรุ่น', (opts?.cohorts || []).map((c: string) => ({ value: c, label: `รุ่น ${c}` })));
    fillSelect('windowTerm', 'ทุกรอบออกฝึก', [
      ...(opts?.windowTerms || []).map((t: string) => ({ value: t, label: `รอบ ${t}` })),
      { value: 'NONE', label: 'ยังไม่ผูกรอบออกฝึก' },
    ]);
    fillSelect('status', 'ทุกสถานะ', (opts?.statuses || []).map((s: any) => ({ value: s.key, label: s.label })));
    syncFilterUi();
  }

  async function fetchData() {
    const seq = ++st.seq;
    syncFilterUi();
    const list = $('list');
    const qs = new URLSearchParams();
    FILTER_KEYS.forEach((k) => {
      if (st.filters[k] !== 'ALL') qs.set(k, st.filters[k]);
    });
    try {
      const res = await fetch(st.apiUrl + (qs.toString() ? `?${qs}` : ''));
      const data = await res.json().catch(() => ({ success: false }));
      if (seq !== st.seq) return;
      if (!data.success) {
        if (list) list.innerHTML = `<div class="rq-empty">${esc(data.message || 'โหลดสรุปรายบริษัทไม่สำเร็จ')}</div>`;
        if ($('summary')) $('summary').textContent = '';
        return;
      }
      st.data = data;
      fillFilters(data.options);
      const intro = $('intro');
      if (intro) {
        intro.innerHTML =
          'นิสิต 1 คนนับ 1 บริษัท คือบริษัทปัจจุบันใน Checklist (รอตรวจ / ผ่าน / ไม่ผ่าน) · บริษัทที่ปฏิเสธนิสิตแล้วย้ายไปอยู่ในประวัติ ไม่นับ' +
          (data.scopeLabel ? ` · แสดง<b>${esc(data.scopeLabel)}</b>` : '');
      }
      renderList();
    } catch (err) {
      console.error('CompanySummary load error:', err);
      if (seq === st.seq && list) list.innerHTML = '<div class="rq-empty">เชื่อมต่อเซิร์ฟเวอร์ไม่ได้</div>';
    }
  }

  /** กลุ่มที่แสดงตามช่องค้นหา: ชื่อบริษัทตรง = ทั้งกลุ่ม · ตรงรหัส/ชื่อนิสิต = เฉพาะคนนั้น (กางให้เลย) */
  function visibleGroups(): Array<{ g: any; students: any[]; hit: boolean }> {
    const q = String($('search')?.value || '').trim().toLowerCase();
    const out: Array<{ g: any; students: any[]; hit: boolean }> = [];
    for (const g of st.data?.groups || []) {
      if (!q || String(g.companyName).toLowerCase().includes(q)) {
        out.push({ g, students: g.students, hit: false });
        continue;
      }
      const students = g.students.filter((s: any) => `${s.studentCode} ${s.nameTh}`.toLowerCase().includes(q));
      if (students.length) out.push({ g, students, hit: true });
    }
    return out;
  }

  function tableHtml(students: any[], showMajor: boolean): string {
    return `<div class="cs-table-wrap"><table class="cs-table">
      <thead><tr><th>รหัสนิสิต</th><th>ชื่อ-สกุล</th>${showMajor ? '<th>สาขา</th>' : ''}<th>ตำแหน่ง</th><th>รอบออกฝึก</th><th>สถานะ</th></tr></thead>
      <tbody>${students
        .map(
          (s) => `<tr>
        <td class="cs-code">${esc(s.studentCode)}</td>
        <td>${esc(s.nameTh)}${s.notInterning ? '<span class="cs-not-interning">ยังไม่ไปฝึกงาน</span>' : ''}</td>
        ${showMajor ? `<td>${esc(s.majorName || '-')}</td>` : ''}
        <td>${s.position ? esc(s.position) : '<span class="cs-muted">-</span>'}</td>
        <td>${s.windowTerm ? esc(s.windowTerm) : '<span class="cs-muted">ยังไม่ผูกรอบ</span>'}</td>
        <td><span class="rq-count ${STATUS_CLASS[s.status] || 'rq-count--info'}">${esc(s.statusLabel)}</span></td>
      </tr>`
        )
        .join('')}</tbody></table></div>`;
  }

  function renderList() {
    const list = $('list');
    if (!list || !st.data) return;
    syncFilterUi();
    const groups = visibleGroups();
    const studentCount = groups.reduce((n, x) => n + x.students.length, 0);
    const summary = $('summary');
    if (summary) summary.innerHTML = groups.length ? `พบ <b>${groups.length}</b> บริษัท · นิสิต <b>${studentCount}</b> คน` : '';

    const expand = $('expand');
    if (!groups.length) {
      if (expand) expand.hidden = true;
      const filtered = FILTER_KEYS.some((k) => st.filters[k] !== 'ALL') || String($('search')?.value || '').trim();
      list.innerHTML = `<div class="rq-empty"><span class="material-icons" aria-hidden="true">${filtered ? 'search_off' : 'domain_disabled'}</span>${
        filtered ? 'ไม่พบบริษัทตามที่ค้นหา / ตัวกรอง' : 'ยังไม่มีนิสิตยื่นบริษัท'
      }</div>`;
      return;
    }
    if (expand) {
      expand.hidden = false;
      expand.textContent = groups.every((x) => x.hit || st.open.has(x.g.key)) ? 'ย่อทั้งหมด' : 'ขยายทั้งหมด';
    }

    const showMajor = (st.data.options?.majors || []).length > 1;
    list.innerHTML = groups
      .map(({ g, students, hit }, i) => {
        const isOpen = hit || st.open.has(g.key);
        const bodyId = `cs-body-${i}`;
        const majorChips = showMajor
          ? g.majors.map((m: any) => `<span class="rq-chip" title="${esc(m.name)}">${esc(m.code || m.name)} · ${m.count}</span>`).join('')
          : '';
        const newTag = g.inMasterData ? '' : '<span class="rq-chip cs-tag-new">ยังไม่อยู่ในฐานข้อมูลบริษัทกลาง</span>';
        return `
        <div class="rq-item${isOpen ? ' is-open' : ''}">
          <button type="button" class="rq-head" data-cs-key="${esc(g.key)}" aria-expanded="${isOpen}" aria-controls="${bodyId}">
            <span class="material-icons rq-chevron" aria-hidden="true">chevron_right</span>
            <span class="rq-who">
              <span class="rq-name">${esc(g.companyName)}</span>
              <span class="rq-meta">${g.province ? esc(g.province) : 'ยังไม่ระบุจังหวัด'}</span>
              ${majorChips || newTag ? `<span class="rq-chips">${majorChips}${newTag}</span>` : ''}
            </span>
            <span class="rq-counts"><span class="rq-count rq-count--info">${g.count} คน</span></span>
          </button>
          ${isOpen ? `<div class="rq-body" id="${bodyId}">${tableHtml(students, showMajor)}</div>` : ''}
        </div>`;
      })
      .join('');
  }

  function toggleAll() {
    const keys = visibleGroups().map((x) => x.g.key);
    const allOpen = keys.length > 0 && keys.every((k) => st.open.has(k));
    keys.forEach((k) => (allOpen ? st.open.delete(k) : st.open.add(k)));
    renderList();
  }

  w.CompanySummary = {
    /** เปิดเมนูสรุปรายบริษัท: สร้างแถบตัวกรองครั้งแรก แล้วโหลดข้อมูลใหม่ */
    load(rootId: string, apiUrl: string) {
      const changed = st.rootId !== rootId || st.apiUrl !== apiUrl;
      st.rootId = rootId;
      st.apiUrl = apiUrl;
      if (changed || !document.getElementById('cs-list')) {
        st.data = null;
        buildShell();
      }
      fetchData();
    },
  };
})();
