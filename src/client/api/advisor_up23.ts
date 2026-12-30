// advisor_up23.ts — ตรวจสอบโครงสร้างหลักสูตร (UP23) ของนิสิตในที่ปรึกษา (advisor-workspace-up23 ใน AdvisorDashboardPage)
// API: GET /api/advisor/up23-checks (ผลของรอบปัจจุบัน)
//      PUT /api/advisor/students/:id/curriculum-check/allow | unlock-edit (ตัวเดียวกับหน้ารายละเอียดนิสิต)
// กติกา: src/utils/curriculumCheck.ts · หน้าตาใช้ชุด .rq- ร่วมกับคิวตรวจ (reviewQueueStyles.ts)
// ห่อด้วย IIFE เพราะสคริปต์ฝั่ง client ใช้ global scope ร่วมกับ advisor_dashboard.js
(function () {
  const w = window as any;
  type Tab = 'WAITING_ADVISOR' | 'ALLOWED' | 'PASSED' | 'NOT_CHECKED';
  const TABS: Tab[] = ['WAITING_ADVISOR', 'ALLOWED', 'PASSED', 'NOT_CHECKED'];
  const MAX_PAGES = 5; // หน้าของไฟล์ PDF ที่แสดงในหน้าต่างดูไฟล์

  const INTRO: Record<Tab, string> = {
    WAITING_ADVISOR: 'นิสิตที่แจ้งว่าติดวิชา (F / I / U) ยื่น Checklist และสมัครสหกิจไม่ได้จนกว่าอาจารย์จะอนุญาต · เรียงจากคนที่รอนานที่สุด',
    ALLOWED: 'นิสิตที่ติดวิชาแต่อาจารย์อนุญาตให้ทำขั้นตอนต่อไปแล้ว · ถ้านิสิตแก้รายวิชาที่ติด ระบบจะล็อกและกลับมารอพิจารณาใหม่',
    PASSED: 'นิสิตที่ตรวจแล้วไม่มีวิชาติด ไม่ต้องอนุญาต · เปิดดูไฟล์ UP23 เพื่อตรวจทานได้',
    NOT_CHECKED: 'นิสิตที่ยังไม่บันทึกผล UP23 ของรอบปัจจุบัน · จะอัปโหลด CV ยื่นชั่วโมงอบรม หรือยื่น Checklist ไม่ได้จนกว่าจะบันทึก',
  };
  const EMPTY: Record<Tab, string> = {
    WAITING_ADVISOR: 'ไม่มีนิสิตติดวิชาที่รอพิจารณา',
    ALLOWED: 'ยังไม่มีนิสิตที่ได้รับอนุญาต',
    PASSED: 'ยังไม่มีนิสิตที่ตรวจแล้วไม่ติดวิชา',
    NOT_CHECKED: 'นิสิตตรวจ UP23 ครบทุกคนแล้ว',
  };
  const ACTION_LABEL: Record<string, string> = {
    ALLOW: 'อนุญาตให้ทำต่อ',
    UNLOCK_EDIT: 'เปิดให้แก้ UP23 (1 ครั้ง)',
    RELOCK: 'ล็อกใหม่',
    CHANGED_TO_PASSED: 'แก้เป็น "ไม่ติดวิชา"',
  };

  let items: any[] = [];
  let tab: Tab = 'WAITING_ADVISOR';
  let loaded = false;
  let loading: Promise<void> | null = null;
  const openIds = new Set<number>();
  const drafts = new Map<number, string>(); // เหตุผลที่พิมพ์ค้างไว้ (รายการถูกวาดใหม่ตอนค้นหา)

  const $ = (id: string) => document.getElementById(id) as any;
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  const fmtDate = (v: unknown) => {
    const d = v ? new Date(String(v)) : null;
    if (!d || Number.isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  function showToast(message: string, ok: boolean) {
    const el = $('adv-up23-toast');
    if (!el) return;
    el.className = `rq-toast is-${ok ? 'ok' : 'error'}`;
    el.textContent = message;
    clearTimeout(w.__advUp23ToastTimer);
    w.__advUp23ToastTimer = setTimeout(() => { el.className = 'rq-toast'; el.textContent = ''; }, 6000);
  }

  // ---------- เนื้อหาในแถวที่เปิด ----------
  function coursesHtml(courses: any[]): string {
    if (!courses.length) return '';
    const th = (t: string) => `<th style="padding:7px 10px; text-align:left; color:#991B1B; white-space:nowrap;">${t}</th>`;
    const rows = courses.map((c) => {
      const [semester = '', year = ''] = String(c.term || '').split('/'); // เก็บรวมเป็น "1/2568" (3 = ภาคฤดูร้อน)
      return `<tr style="border-top:1px solid #F1F5F9;">
        <td style="padding:7px 10px; font-weight:700; color:#1E293B; white-space:nowrap;">${esc(c.code)}</td>
        <td style="padding:7px 10px; color:#334155; min-width:160px;">${esc(c.name)}</td>
        <td style="padding:7px 10px; color:#B91C1C; font-weight:800; white-space:nowrap;">${esc(c.gradeLabel)}</td>
        <td style="padding:7px 10px; color:#475569; white-space:nowrap;">${esc(semester === '3' ? 'ฤดูร้อน' : semester || '-')}</td>
        <td style="padding:7px 10px; color:#475569; white-space:nowrap;">${esc(year || '-')}</td>
      </tr>`;
    }).join('');
    return `<div style="margin-top:12px; overflow-x:auto; border:1px solid #FECACA; border-radius:10px;">
      <table style="width:100%; border-collapse:collapse; font-size:13px;">
        <thead style="background:#FEF2F2;"><tr>${['รหัสวิชา', 'ชื่อวิชา', 'เกรด', 'ภาคเรียน', 'ปีการศึกษา'].map(th).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  function logHtml(log: any[]): string {
    if (!log.length) return '';
    return `<details style="margin-top:12px; font-size:12.5px; color:#475569;">
      <summary style="cursor:pointer; font-weight:700;">ประวัติการพิจารณา (${log.length})</summary>
      ${log.slice().reverse().map((e) => `<div style="padding:6px 0; border-top:1px dashed #E2E8F0;">
        <b style="color:#334155;">${esc(ACTION_LABEL[e.action] || e.action)}</b> · ${esc(e.by || '-')} · ${esc(fmtDate(e.at))}
        ${e.reason ? `<div>${esc(e.reason)}${e.courses ? ` — ${esc(e.courses)}` : ''}</div>` : ''}
      </div>`).join('')}
    </details>`;
  }

  function bodyHtml(item: any): string {
    const sid = item.student.id;
    const c = item.check;
    const detailLink = `<a class="rq-btn rq-btn--ghost" href="/admin-student-detail?id=${sid}" target="_blank" rel="noopener"><span class="material-icons" aria-hidden="true">open_in_new</span>ดูข้อมูลนิสิตทั้งหมด</a>`;
    if (!c) {
      return `<div class="rq-note">นิสิตยังไม่บันทึกผล UP23 ของรอบที่ ${esc(item.round)} — ให้นิสิตตรวจใน REG แล้วบันทึกในหน้า "ข้อมูลส่วนตัวนิสิต"</div>
        <div class="rq-body-actions">${detailLink}</div>`;
    }
    const waiting = item.status === 'WAITING_ADVISOR';
    const file = c.fileUrl
      ? `<a href="${esc(c.fileUrl)}" target="_blank" rel="noopener" onclick="return advUp23OpenFile(event, ${sid})">${esc(c.fileName || 'เปิดไฟล์ UP23')}</a>`
      : '<span style="color:#64748B; font-weight:400;">ไม่มีไฟล์ (บันทึกก่อนระบบบังคับแนบ)</span>';
    return `
      <dl class="rq-detail">
        <dt>ไฟล์ UP23</dt><dd>${file}</dd>
        <dt>นิสิตบันทึกเมื่อ</dt><dd>${esc(fmtDate(c.updatedAt))} · รอบที่ ${esc(item.round)}</dd>
        ${item.status === 'ALLOWED' ? `<dt>อนุญาตโดย</dt><dd>${esc(c.allowedBy || '-')} · ${esc(fmtDate(c.allowedAt))}</dd>
        <dt>เหตุผลที่อนุญาต</dt><dd>${esc(c.allowedReason || '-')}</dd>` : ''}
      </dl>
      ${coursesHtml(c.failedCourses || [])}
      ${c.editUnlockedAt ? `<div class="rq-note">เปิดให้นิสิตแก้ UP23 ไว้ 1 ครั้ง · ${esc(c.editUnlockedBy || '-')} · ${esc(fmtDate(c.editUnlockedAt))} — รอนิสิตบันทึก</div>` : ''}
      ${waiting ? `<div class="rq-field">
        <label for="adv-up23-reason-${sid}">เหตุผลที่อนุญาต (จำเป็น)</label>
        <textarea id="adv-up23-reason-${sid}" class="input-field" maxlength="500" placeholder="เช่น วางแผนลงเรียนซ้ำเทอมหน้าแล้ว" aria-describedby="adv-up23-hint-${sid} adv-up23-err-${sid}" oninput="advUp23Draft(${sid}, this.value)">${esc(drafts.get(sid) || '')}</textarea>
        <div id="adv-up23-hint-${sid}" style="margin-top:4px; font-size:12px; color:#64748B;">นิสิตไม่เห็นเหตุผลนี้ · อาจารย์ประจำวิชาและเจ้าหน้าที่เห็น</div>
        <div class="rq-field-error" id="adv-up23-err-${sid}" role="alert"></div>
      </div>` : ''}
      <div class="rq-body-actions"${waiting ? ' style="margin-top:4px;"' : ''}>
        ${waiting ? `<button type="button" class="rq-btn rq-btn--primary" data-up23-btn="${sid}" onclick="advUp23Allow(${sid})"><span class="material-icons" aria-hidden="true">lock_open</span>อนุญาตให้ทำขั้นตอนต่อไป</button>` : ''}
        ${item.canUnlockEdit ? `<button type="button" class="rq-btn rq-btn--ghost" data-up23-btn="${sid}" title="ใช้เมื่อนิสิตกรอกผิดหรือผลเปลี่ยน · นิสิตแก้ได้ 1 ครั้ง" onclick="advUp23UnlockEdit(${sid})"><span class="material-icons" aria-hidden="true">edit</span>เปิดให้แก้ UP23</button>` : ''}
        ${detailLink}
      </div>
      ${logHtml(c.reviewLog || [])}`;
  }

  function countHtml(item: any): string {
    const n = (item.check?.failedCourses || []).length;
    if (item.status === 'WAITING_ADVISOR') return `<span class="rq-count rq-count--fail">ติด ${n} วิชา</span><span class="rq-count rq-count--wait">รอพิจารณา</span>`;
    if (item.status === 'ALLOWED') return `<span class="rq-count rq-count--fail">ติด ${n} วิชา</span><span class="rq-count rq-count--done">อนุญาตแล้ว</span>`;
    if (item.status === 'PASSED') return '<span class="rq-count rq-count--done">ไม่ติดวิชา</span>';
    return '<span class="rq-count rq-count--wait">ยังไม่ตรวจ</span>';
  }

  function chipsHtml(item: any): string {
    return [
      ...(item.check?.failedCourses || []).slice(0, 4).map((c: any) => `<span class="rq-chip">${esc(c.code)} (${esc(c.gradeLabel)})</span>`),
      (item.check?.failedCourses || []).length > 4 ? `<span class="rq-chip">+${item.check.failedCourses.length - 4} วิชา</span>` : '',
      item.changedToPassed ? '<span class="rq-chip rq-chip--lack">เดิมแจ้งว่าติดวิชา — ควรตรวจไฟล์</span>' : '',
      item.check?.editUnlockedAt ? '<span class="rq-chip rq-chip--lack">เปิดให้แก้ · รอนิสิตบันทึก</span>' : '',
    ].join('');
  }

  function render() {
    const list = $('adv-up23-list');
    if (!list) return;
    const intro = $('adv-up23-intro');
    if (intro) intro.textContent = INTRO[tab];
    TABS.forEach((t) => {
      $(`adv-up23-tab-${t}`)?.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      const c = $(`adv-up23-count-${t}`);
      if (!c) return;
      const n = items.filter((i) => i.status === t).length;
      c.textContent = String(n);
      c.classList.toggle('has-work', n > 0);
    });
    if (!loaded) return;
    const q = String($('adv-up23-search')?.value || '').trim().toLowerCase();
    const shown = items.filter((i) => i.status === tab && (!q || `${i.student.studentCode} ${i.student.nameTh}`.toLowerCase().includes(q)));
    if (!shown.length) {
      list.innerHTML = `<div class="rq-empty"><span class="material-icons" aria-hidden="true">${q ? 'search_off' : 'task_alt'}</span>${q ? 'ไม่พบนิสิตที่ค้นหาในสถานะนี้' : items.length ? EMPTY[tab] : 'ยังไม่มีนิสิตในที่ปรึกษา'}</div>`;
      return;
    }
    list.innerHTML = shown.map((item) => {
      const sid = item.student.id;
      const isOpen = openIds.has(sid);
      const chips = chipsHtml(item);
      return `
        <div class="rq-item${isOpen ? ' is-open' : ''}">
          <button type="button" class="rq-head" aria-expanded="${isOpen}" aria-controls="adv-up23-body-${sid}" onclick="toggleAdvisorUp23Item(${sid})">
            <span class="material-icons rq-chevron" aria-hidden="true">chevron_right</span>
            <span class="rq-who">
              <span class="rq-name"><span class="rq-code">${esc(item.student.studentCode)}</span>${esc(item.student.nameTh)}</span>
              <span class="rq-meta">${esc(item.student.major || '-')}${item.check ? ` · บันทึกเมื่อ ${esc(fmtDate(item.check.updatedAt))}` : ''}</span>
              ${chips ? `<span class="rq-chips">${chips}</span>` : ''}
            </span>
            <span class="rq-counts">${countHtml(item)}</span>
          </button>
          ${isOpen ? `<div class="rq-body" id="adv-up23-body-${sid}">${bodyHtml(item)}</div>` : ''}
        </div>`;
    }).join('');
  }

  async function load(): Promise<void> {
    if (loading) return loading;
    const list = $('adv-up23-list');
    // โหลดครั้งแรกไม่สำเร็จ = แสดงในรายการ · โหลดซ้ำไม่สำเร็จ = คงรายการเดิมไว้ แจ้งด้านบน
    const fail = (message: string) => {
      if (loaded) showToast(message, false);
      else if (list) list.innerHTML = `<div class="rq-empty">${esc(message)}</div>`;
    };
    if (list && !loaded) list.innerHTML = '<div class="rq-empty">กำลังโหลด...</div>';
    loading = (async () => {
      try {
        const res = await fetch('/api/advisor/up23-checks');
        const body = await res.json().catch(() => ({ success: false }));
        if (!body.success) return fail(body.message || 'โหลดผลตรวจสอบโครงสร้างหลักสูตรไม่สำเร็จ');
        items = body.students || [];
        loaded = true;
        render();
      } catch (err) {
        console.error('load advisor up23 error:', err);
        fail('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
      } finally {
        loading = null;
      }
    })();
    return loading;
  }

  // ---------- การกระทำ ----------
  async function send(studentId: number, action: 'allow' | 'unlock-edit', reason: string) {
    const item = items.find((i) => i.student.id === studentId);
    if (!item?.check) return;
    const buttons = Array.from(document.querySelectorAll(`[data-up23-btn="${studentId}"]`)) as HTMLButtonElement[];
    buttons.forEach((b) => { b.disabled = true; });
    try {
      const res = await fetch(`/api/advisor/students/${studentId}/curriculum-check/${action}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, updatedAt: item.check.updatedAt }),
      });
      const body = await res.json().catch(() => ({ success: false }));
      if (body.success || res.status === 409) {
        // 409 = นิสิตเพิ่งแก้ผล → โหลดข้อมูลล่าสุดมาให้ดูก่อน (เหตุผลที่พิมพ์ไว้ยังอยู่)
        if (body.success) drafts.delete(studentId);
        await load();
        showToast(body.success ? body.message : 'นิสิตเพิ่งแก้ผล UP23 — แสดงข้อมูลล่าสุดแล้ว กรุณาตรวจอีกครั้ง', Boolean(body.success));
        if (body.success) {
          if (typeof w.loadDashboardSummary === 'function') w.loadDashboardSummary();
          if (typeof w.loadStudents === 'function') w.loadStudents(); // ป้าย "ติดวิชา" ในตารางรายชื่อ
        }
        return;
      }
      showToast(body.message || 'บันทึกไม่สำเร็จ', false);
    } catch (err) {
      console.error('advisor up23 action error:', err);
      showToast('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', false);
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  }

  w.advUp23Allow = function (studentId: number) {
    const input = $(`adv-up23-reason-${studentId}`);
    const reason = String(input?.value || '').trim();
    if (!reason) {
      const err = $(`adv-up23-err-${studentId}`);
      if (err) err.textContent = 'กรุณาใส่เหตุผลที่อนุญาต';
      input?.focus();
      return;
    }
    send(studentId, 'allow', reason);
  };
  w.advUp23UnlockEdit = function (studentId: number) {
    if (!window.confirm('เปิดให้นิสิตแก้ผล UP23 ได้ 1 ครั้ง?\n• ถ้านิสิตเปลี่ยนเป็น "ไม่ติดวิชา" จะยื่น Checklist ได้ทันที (ระบบแจ้งให้คุณตรวจไฟล์)\n• ถ้านิสิตแก้รายวิชาที่ติด ต้องพิจารณาอนุญาตใหม่')) return;
    send(studentId, 'unlock-edit', '');
  };
  w.advUp23Draft = function (studentId: number, value: string) {
    drafts.set(studentId, value);
    const err = $(`adv-up23-err-${studentId}`);
    if (err) err.textContent = '';
  };
  /** ดูไฟล์ในหน้าต่างเดียวกับ Certificate / CV · คืน true = ให้ลิงก์เปิดแท็บใหม่ตามปกติ (กด Ctrl หรือแสดงเป็นรูปไม่ได้) */
  w.advUp23OpenFile = function (event: MouseEvent, studentId: number): boolean {
    if (event && (event.ctrlKey || event.metaKey || event.shiftKey)) return true;
    const url = String(items.find((i) => i.student.id === studentId)?.check?.fileUrl || '');
    const viewer = w.TrainingView;
    const preview = viewer?.certImageUrl ? viewer.certImageUrl(url) : '';
    if (!preview || !viewer.openLightbox) return true;
    const pages = [preview];
    if (preview !== url) {
      for (let p = 2; p <= MAX_PAGES; p++) pages.push(preview.replace('/upload/', `/upload/pg_${p}/`));
    }
    viewer.openLightbox(pages, { fitWidth: true, optionalPages: true, label: 'ไฟล์ UP23', fileUrl: url });
    return false;
  };
  w.toggleAdvisorUp23Item = function (studentId: number) {
    if (openIds.has(studentId)) openIds.delete(studentId);
    else openIds.add(studentId);
    render();
  };
  w.setAdvisorUp23Tab = function (next: Tab) {
    if (!TABS.includes(next)) return;
    tab = next;
    render();
  };
  w.renderAdvisorUp23 = render;
  /** เปิดหน้า / โหลดใหม่ (เรียกจากเมนูซ้ายใน advisor_dashboard.js) */
  w.loadAdvisorUp23 = function () {
    render();
    return load();
  };
})();
