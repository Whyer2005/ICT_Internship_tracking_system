// admin_training_queue.ts — คิวตรวจชั่วโมงอบรมของอาจารย์ประจำวิชา (workspace-training ใน AdminDashboardPage · CR-043)
// API: GET /api/admin/training-review (คิว) · PUT /api/admin/students/:id/training/:id/status (ตรวจ — ตัวเดียวกับหน้ารายละเอียดนิสิต)
// - รายชื่อนิสิตกดเปิด–ปิดได้ เปิดแล้วเห็นตารางรายการอบรม (window.TrainingView เดียวกับหน้ารายละเอียดนิสิต)
// - ตรวจทีละรายการจากหน้าต่างรายละเอียด (ดูหลักฐาน + ปรับชั่วโมง) — ไม่มีอนุมัติหลายรายการ (CR-020)
// - รายการที่เพิ่งตรวจยังค้างอยู่ในแถวที่เปิดจนกว่าจะโหลดใหม่ เผื่อกดผิดแล้วต้องเปลี่ยนผล
// ห่อด้วย IIFE เพราะสคริปต์ฝั่ง client ใช้ global scope ร่วมกับ admin_dashboard.js
(function () {
  const w = window as any;
  type Tab = 'pending' | 'rejected' | 'recent';
  const TABS: Tab[] = ['pending', 'rejected', 'recent'];
  const DAY_MS = 24 * 60 * 60 * 1000;
  // ชั่วโมงสูงสุดต่อ 1 รายการ (ตรงกับ TRAINING_MAX_HOURS ฝั่ง server — adminRoutes.ts)
  const TRAINING_MAX_HOURS = 100;

  let students: any[] = [];
  let recentDays = 7;
  let tab: Tab = 'pending';
  let loaded = false;
  const openIds = new Set<number>();
  // รายการที่ตรวจในรอบนี้ → แสดงต่อในแท็บที่ตรวจ (กันรายการหายจากแถวทันทีหลังกด)
  const touched = new Map<number, Tab>();

  const $ = (id: string) => document.getElementById(id) as any;
  const esc = (v: unknown) => w.TrainingView ? w.TrainingView.esc(v) : String(v ?? '');

  function tabsOf(r: any): Tab[] {
    if (r.status !== 'APPROVED' && r.status !== 'REJECTED') return ['pending'];
    const tabs: Tab[] = [];
    if (r.status === 'REJECTED') tabs.push('rejected');
    const at = r.reviewedAt ? new Date(r.reviewedAt).getTime() : NaN;
    if (Number.isFinite(at) && Date.now() - at <= recentDays * DAY_MS) tabs.push('recent');
    return tabs;
  }

  function recordsIn(s: any, t: Tab): any[] {
    return (s.records || []).filter((r: any) => tabsOf(r).includes(t) || touched.get(r.id) === t);
  }

  function countIn(s: any, t: Tab): number {
    return (s.records || []).filter((r: any) => tabsOf(r).includes(t)).length;
  }

  function showToast(message: string, type: 'ok' | 'error') {
    const el = $('trq-toast');
    if (!el) return;
    el.className = `rq-toast is-${type}`;
    el.textContent = message;
    clearTimeout(w.__trqToastTimer);
    w.__trqToastTimer = setTimeout(() => { el.className = 'rq-toast'; el.textContent = ''; }, 6000);
  }

  function updateCounts() {
    const studentsWith = (t: Tab) => students.filter((s) => countIn(s, t) > 0).length;
    TABS.forEach((t) => {
      const el = $(`trq-count-${t}`);
      if (!el) return;
      const n = studentsWith(t);
      el.textContent = String(n);
      el.classList.toggle('has-work', t === 'pending' && n > 0);
      el.title = `${n} คน`;
    });
    // ตัวเลขบนเมนูซ้าย = จำนวนนิสิตที่มีรายการรอตรวจ (ตรงกับ pendingTrainingCount ของ dashboard-summary)
    const badge = $('badge-training-pending');
    if (badge) {
      const n = studentsWith('pending');
      badge.textContent = `${n} คน`;
      badge.classList.toggle('has-work', n > 0);
    }
  }

  const INTRO: Record<Tab, () => string> = {
    pending: () => 'รายการที่นิสิตยื่นและยังไม่ได้ตรวจ เรียงจากคนที่รอนานที่สุด · ตรวจแล้วรายการยังอยู่ในแถวจนกว่าจะโหลดใหม่ เผื่อต้องเปลี่ยนผล',
    rejected: () => 'รายการที่ไม่ผ่านและรอนิสิตแก้ · ถ้าตรวจผิด เปิดดูแล้วเปลี่ยนเป็นผ่านได้',
    recent: () => `รายการที่ตรวจแล้วในช่วง ${recentDays} วันที่ผ่านมา (ทุกคนในสาขา) · เปิดดูเพื่อเปลี่ยนผลได้ถ้าตรวจผิด`,
  };

  function hoursChips(s: any): string {
    const R = w.TrainingRules?.REQUIRED || { SOFT: 12, HARD: 12, FACULTY_HARD: 6 };
    const h = s.hours || { soft: 0, hard: 0, facultyHard: 0 };
    const chip = (label: string, v: number, max: number) =>
      `<span class="rq-chip ${v >= max ? 'rq-chip--ok' : 'rq-chip--lack'}">${label} ${v}/${max}</span>`;
    return chip('Soft', h.soft, R.SOFT) + chip('Hard', h.hard, R.HARD) + chip('Hard คณะ', h.facultyHard, R.FACULTY_HARD);
  }

  function countBadges(s: any): string {
    const pending = countIn(s, 'pending');
    const rejected = countIn(s, 'rejected');
    const doneNow = (s.records || []).filter((r: any) => touched.has(r.id) && !tabsOf(r).includes('pending')).length;
    return [
      pending ? `<span class="rq-count rq-count--wait">รอตรวจ ${pending}</span>` : '',
      rejected ? `<span class="rq-count rq-count--fail">ไม่ผ่าน ${rejected}</span>` : '',
      doneNow ? `<span class="rq-count rq-count--done">ตรวจแล้ว ${doneNow}</span>` : '',
    ].join('');
  }

  function bodyHtml(s: any): string {
    const rows = recordsIn(s, tab);
    if (!w.TrainingView) return '<div class="rq-empty">โหลดตารางไม่สำเร็จ ลองรีเฟรชหน้า</div>';
    return `
      <div class="trn-table-card">
        <div class="trn-table-wrap">
          <table class="trn-table">
            <thead>
              <tr>
                <th class="trn-col-no">ลำดับ</th>
                <th>ชื่อกิจกรรม / Certificate</th>
                <th class="trn-col-type">ประเภท</th>
                <th class="trn-col-hours">ชั่วโมง</th>
                <th class="trn-col-source">แหล่งที่มา</th>
                <th class="trn-col-status">สถานะ</th>
                <th class="trn-col-actions">ตรวจ</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r: any, i: number) => w.TrainingView.rowHtml(r, i + 1, { viewOnclick: `openTrainingQueueDetail(${s.id}, ${r.id})` })).join('')}
            </tbody>
          </table>
        </div>
      </div>
      <div class="rq-body-actions">
        <a class="rq-btn rq-btn--ghost" href="/admin-student-detail?id=${s.id}" target="_blank" rel="noopener">
          <span class="material-icons" aria-hidden="true">open_in_new</span>ดูข้อมูลนิสิตทั้งหมด
        </a>
      </div>`;
  }

  function renderTrainingQueue() {
    const list = $('trq-list');
    if (!list) return;
    TABS.forEach((t) => $(`trq-tab-${t}`)?.setAttribute('aria-selected', t === tab ? 'true' : 'false'));
    const intro = $('trq-intro');
    if (intro) intro.textContent = INTRO[tab]();
    updateCounts();
    if (!loaded) return;

    const q = String($('trq-search')?.value || '').trim().toLowerCase();
    const shown = students.filter((s) =>
      recordsIn(s, tab).length > 0 &&
      (!q || `${s.studentCode} ${s.nameTh}`.toLowerCase().includes(q)));

    if (!shown.length) {
      const empty: Record<Tab, string> = {
        pending: 'ไม่มีรายการรอตรวจ',
        rejected: 'ไม่มีรายการที่ไม่ผ่าน',
        recent: `ยังไม่มีรายการที่ตรวจในช่วง ${recentDays} วัน`,
      };
      list.innerHTML = `<div class="rq-empty"><span class="material-icons" aria-hidden="true">${q ? 'search_off' : 'task_alt'}</span>${q ? 'ไม่พบนิสิตที่ค้นหา' : empty[tab]}</div>`;
      return;
    }

    list.innerHTML = shown.map((s) => {
      const isOpen = openIds.has(s.id);
      return `
        <div class="rq-item${isOpen ? ' is-open' : ''}">
          <button type="button" class="rq-head" aria-expanded="${isOpen}" aria-controls="trq-body-${s.id}" onclick="toggleTrainingQueueItem(${s.id})">
            <span class="material-icons rq-chevron" aria-hidden="true">chevron_right</span>
            <span class="rq-who">
              <span class="rq-name"><span class="rq-code">${esc(s.studentCode)}</span>${esc(s.nameTh)}</span>
              <span class="rq-meta">${esc(s.major || '-')}</span>
              <span class="rq-chips">${hoursChips(s)}</span>
            </span>
            <span class="rq-counts">${countBadges(s)}</span>
          </button>
          ${isOpen ? `<div class="rq-body" id="trq-body-${s.id}">${bodyHtml(s)}</div>` : ''}
        </div>`;
    }).join('');
  }

  async function loadTrainingQueue() {
    const list = $('trq-list');
    if (list && !loaded) list.innerHTML = '<div class="rq-empty">กำลังโหลด...</div>';
    try {
      const res = await fetch('/api/admin/training-review');
      const data = await res.json().catch(() => ({ success: false }));
      if (!data.success) {
        loaded = false;
        if (list) list.innerHTML = `<div class="rq-empty">${esc(data.message || 'โหลดคิวตรวจไม่สำเร็จ')}</div>`;
        return;
      }
      students = Array.isArray(data.students) ? data.students : [];
      recentDays = Number(data.recentDays) || 7;
      touched.clear();
      loaded = true;
      renderTrainingQueue();
    } catch (err) {
      console.error('loadTrainingQueue error:', err);
      if (list) list.innerHTML = '<div class="rq-empty">เชื่อมต่อเซิร์ฟเวอร์ไม่ได้</div>';
    }
  }

  function findRecord(studentId: number, recordId: number) {
    const s = students.find((x) => x.id === studentId);
    const r = s ? (s.records || []).find((x: any) => x.id === recordId) : null;
    return { s, r };
  }

  // หน้าต่างรายละเอียด + ปรับชั่วโมง + ผ่าน/ไม่ผ่าน (แบบเดียวกับ openAdminTrainingDetail ใน admin_student_detail.ts)
  function openTrainingQueueDetail(studentId: number, recordId: number) {
    const { s, r } = findRecord(studentId, recordId);
    if (!s || !r || !w.TrainingView) return;
    const decided = r.status === 'APPROVED' || r.status === 'REJECTED';
    w.TrainingView.openDetail(r, {
      extraBodyHtml: `
        <div class="trn-field" style="margin-top:12px; padding:10px 12px; border-radius:10px; background:#EEF2FF; color:#3730A3; font-size:13px; font-weight:600;">
          ${esc(s.studentCode)} ${esc(s.nameTh)}${decided ? ' · ตรวจแล้ว — กดปุ่มด้านล่างเพื่อเปลี่ยนผล' : ''}
        </div>
        <div class="trn-field" style="margin-top:12px;">
          <label for="trq-review-hours">ชั่วโมงที่อนุมัติจริง <span style="font-weight:400; color:#64748B;">(ตอนนี้ ${Number(r.hours) || 0} ชม. · ปรับลดหรือเพิ่มให้ตรงกับที่เข้าร่วมจริง 1–${TRAINING_MAX_HOURS} ชม.)</span></label>
          <input type="number" id="trq-review-hours" class="trn-input" min="1" max="${TRAINING_MAX_HOURS}" step="1" value="${Number(r.hours) || 1}" style="max-width:140px;" />
        </div>
        <div class="trn-field" style="margin-top:12px;">
          <label for="trq-review-note">คอมเมนต์ / หมายเหตุถึงนิสิต <span style="font-weight:400; color:#64748B;">(บังคับเมื่อไม่ผ่าน)</span></label>
          <textarea id="trq-review-note" class="trn-input" rows="2" maxlength="500" placeholder="เช่น ลิงก์ไม่ตรงกับใบรับรอง / ชั่วโมงไม่ตรงกับที่ผู้จัดประกาศ">${esc(r.note || '')}</textarea>
          <div class="trn-field-error" id="trq-review-error"></div>
        </div>`,
      footHtml: `
        <button type="button" class="trn-btn trn-btn--ghost" onclick="TrainingView.close()">ปิด</button>
        <button type="button" class="trn-btn" onclick="decideTrainingQueue(${s.id}, ${r.id}, 'REJECTED')" style="background:#ffffff; color:#B91C1C; border:1px solid #FCA5A5;">✗ ไม่ผ่าน</button>
        <button type="button" class="trn-btn trn-btn--primary" onclick="decideTrainingQueue(${s.id}, ${r.id}, 'APPROVED')">✓ ผ่าน</button>`,
    });
  }

  // ปรับยอดชั่วโมงที่ผ่านแล้วของนิสิตตามผลใหม่ (ไม่ต้องโหลดคิวทั้งก้อน)
  function applyHoursDelta(s: any, record: any, sign: 1 | -1) {
    if (record.status !== 'APPROVED') return;
    const key = record.skillType === 'SOFT' ? 'soft' : record.skillType === 'HARD' ? 'hard' : record.skillType === 'FACULTY_HARD' ? 'facultyHard' : '';
    if (!key || !s.hours) return;
    s.hours[key] = Math.max(0, (Number(s.hours[key]) || 0) + sign * (Number(record.hours) || 0));
  }

  async function decideTrainingQueue(studentId: number, recordId: number, status: 'APPROVED' | 'REJECTED') {
    const { s, r } = findRecord(studentId, recordId);
    if (!s || !r) return;
    const noteEl = $('trq-review-note');
    const errEl = $('trq-review-error');
    const hoursEl = $('trq-review-hours');
    const note = noteEl ? String(noteEl.value).trim() : '';
    if (status === 'REJECTED' && !note) {
      if (errEl) errEl.textContent = 'กรุณาระบุเหตุผลที่ไม่ผ่าน ให้นิสิตรู้ว่าต้องแก้อะไร';
      noteEl?.focus();
      return;
    }
    const current = Number(r.hours) || 0;
    let approvedHours: number | undefined;
    if (status === 'APPROVED' && hoursEl) {
      approvedHours = Number(hoursEl.value);
      if (!Number.isInteger(approvedHours) || approvedHours < 1 || approvedHours > TRAINING_MAX_HOURS) {
        if (errEl) errEl.textContent = `ชั่วโมงที่อนุมัติต้องเป็นจำนวนเต็ม 1–${TRAINING_MAX_HOURS} ชม. (ถ้าไม่ควรได้ชั่วโมงเลย ให้กด "ไม่ผ่าน")`;
        hoursEl.focus();
        return;
      }
    }
    try {
      const res = await fetch(`/api/admin/students/${studentId}/training/${recordId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, note, ...(approvedHours !== undefined && approvedHours !== current ? { approvedHours } : {}) }),
      });
      const data = await res.json().catch(() => ({ success: false }));
      if (!data.success) {
        if (errEl) errEl.textContent = data.message || 'บันทึกไม่สำเร็จ';
        return;
      }
      applyHoursDelta(s, r, -1);
      const t = data.training || {};
      r.status = t.status || status;
      r.hours = t.hours ?? (approvedHours ?? current);
      r.note = t.note ?? note;
      r.reviewedAt = t.reviewedAt || new Date().toISOString();
      applyHoursDelta(s, r, 1);
      if (!touched.has(r.id)) touched.set(r.id, tab);
      w.TrainingView.close();
      showToast(status === 'APPROVED'
        ? `ให้ผ่าน ${r.hours} ชม. แล้ว — ${s.nameTh}`
        : `บันทึกไม่ผ่านแล้ว — ${s.nameTh} (นิสิตได้รับแจ้งเหตุผล)`, 'ok');
      renderTrainingQueue();
    } catch (err) {
      console.error('decideTrainingQueue error:', err);
      if (errEl) errEl.textContent = 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้';
    }
  }

  w.loadTrainingQueue = loadTrainingQueue;
  w.renderTrainingQueue = renderTrainingQueue;
  w.openTrainingQueueDetail = openTrainingQueueDetail;
  w.decideTrainingQueue = decideTrainingQueue;
  w.setTrainingQueueTab = function (next: Tab) {
    if (!TABS.includes(next)) return;
    tab = next;
    renderTrainingQueue();
  };
  w.toggleTrainingQueueItem = function (studentId: number) {
    if (openIds.has(studentId)) openIds.delete(studentId);
    else openIds.add(studentId);
    renderTrainingQueue();
  };
})();
