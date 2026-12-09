// advisor_review_queue.ts — คิวตรวจงานค้างของอาจารย์ที่ปรึกษา (advisor-workspace-queue ใน AdvisorDashboardPage · CR-044)
// API: GET /api/advisor/review-queues
// - CV รอคอมเมนต์: เปิดแถวแล้วดู CV + คอมเมนต์ได้ทันที (POST/DELETE /api/admin/students/:id/cv-comments — ตัวเดียวกับหน้ารายละเอียดนิสิต)
// - แบบตอบรับรอตรวจ: เปิดแถวแล้วกด "ตรวจแบบตอบรับ" → หน้าต่างตรวจเดิม (window.IctAcceptanceReview)
//   อนุมัติแล้วเปลี่ยนเป็นไม่อนุมัติได้จนกว่าเจ้าหน้าที่จะยืนยัน
// - Checklist รอตรวจ: แถวแสดงสรุป แล้วเปิดหน้าตรวจฉบับเต็มเหมือนเดิม (มีหลายข้อและคอมเมนต์รายข้อ)
// รายการที่ตรวจในรอบนี้ยังค้างอยู่ในแท็บเดิมจนกว่าจะโหลดใหม่ (เผื่อกดผิด)
// ห่อด้วย IIFE เพราะสคริปต์ฝั่ง client ใช้ global scope ร่วมกับ advisor_dashboard.js
(function () {
  const w = window as any;
  type Kind = 'cv' | 'acceptance' | 'checklist';
  type Tab = 'pending' | 'recent';
  const KINDS: Kind[] = ['cv', 'acceptance', 'checklist'];
  const CV_COMMENT_MAX = 2000;

  let data: Record<Kind, any[]> = { cv: [], acceptance: [], checklist: [] };
  let recentDays = 7;
  let kind: Kind = 'checklist';
  let tab: Tab = 'pending';
  let loaded = false;
  let loading: Promise<void> | null = null;
  const openKeys = new Set<string>();

  const META: Record<Kind, { title: string; icon: string; sub: string; intro: Record<Tab, () => string>; empty: Record<Tab, () => string> }> = {
    cv: {
      title: 'CV รอคอมเมนต์',
      icon: 'description',
      sub: 'กดชื่อนิสิตเพื่อเปิด CV แล้วพิมพ์คอมเมนต์ได้ทันที',
      intro: {
        pending: () => 'นิสิตที่อัปโหลด CV แล้วยังไม่มีคอมเมนต์หลังไฟล์ล่าสุด เรียงจากคนที่รอนานที่สุด · คอมเมนต์แล้วรายการยังอยู่จนกว่าจะโหลดใหม่',
        recent: () => `CV ที่มีคอมเมนต์ในช่วง ${recentDays} วันที่ผ่านมา (ของอาจารย์ทุกคน) · คอมเมนต์เพิ่ม หรือลบคอมเมนต์ของตัวเองได้ถ้าเขียนผิด`,
      },
      empty: { pending: () => 'ไม่มี CV รอคอมเมนต์', recent: () => `ยังไม่มีคอมเมนต์ในช่วง ${recentDays} วัน` },
    },
    acceptance: {
      title: 'แบบตอบรับรอตรวจ',
      icon: 'assignment_turned_in',
      sub: 'กดชื่อนิสิตเพื่อดูไฟล์ แล้วกด "ตรวจแบบตอบรับ"',
      intro: {
        pending: () => 'แบบตอบรับที่นิสิตอัปโหลดและรออาจารย์ตรวจ เรียงจากคนที่รอนานที่สุด',
        recent: () => `แบบตอบรับที่อนุมัติในช่วง ${recentDays} วัน · ถ้าตรวจผิด เปลี่ยนเป็นไม่อนุมัติได้จนกว่าเจ้าหน้าที่จะยืนยัน · ไม่อนุมัติแล้วรายการย้ายเข้าประวัติ เปลี่ยนกลับไม่ได้`,
      },
      empty: { pending: () => 'ไม่มีแบบตอบรับรอตรวจ', recent: () => `ยังไม่มีแบบตอบรับที่ตรวจในช่วง ${recentDays} วัน` },
    },
    checklist: {
      title: 'Checklist รอตรวจ',
      icon: 'fact_check',
      sub: 'กดชื่อนิสิตเพื่อดูสรุป แล้วเปิดหน้าตรวจฉบับเต็ม',
      intro: {
        pending: () => 'Checklist ที่นิสิตยื่นและรออาจารย์ตรวจ เรียงจากคนที่รอนานที่สุด · ตรวจในหน้าตรวจฉบับเต็ม (มีหลายข้อและคอมเมนต์รายข้อ)',
        recent: () => `Checklist ที่ตรวจแล้วในช่วง ${recentDays} วัน · ถ้าตรวจผิด เปิดหน้าตรวจฉบับเต็มเพื่อแก้ผล`,
      },
      empty: { pending: () => 'ไม่มี Checklist รอตรวจ', recent: () => `ยังไม่มี Checklist ที่ตรวจในช่วง ${recentDays} วัน` },
    },
  };

  const $ = (id: string) => document.getElementById(id) as any;
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  const fmtDate = (v: unknown) => {
    const d = v ? new Date(String(v)) : null;
    if (!d || Number.isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const fmtDateTime = (v: unknown) => {
    const d = v ? new Date(String(v)) : null;
    if (!d || Number.isNaN(d.getTime())) return '-';
    // แยกวันที่กับเวลาเอง: บางเบราว์เซอร์ต่อปี พ.ศ. กับเวลาติดกัน (เช่น "6912:07")
    const date = d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
    const time = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    return `${date} ${time} น.`;
  };
  const keyOf = (item: any) => `${kind}:${item.tab}:${item.student.id}`;

  function showToast(message: string, type: 'ok' | 'error') {
    const el = $('adv-q-toast');
    if (!el) return;
    el.className = `rq-toast is-${type}`;
    el.textContent = message;
    clearTimeout(w.__advQToastTimer);
    w.__advQToastTimer = setTimeout(() => { el.className = 'rq-toast'; el.textContent = ''; }, 6000);
  }

  function setBadge(k: Kind) {
    const el = $(`adv-badge-${k}`);
    if (!el) return;
    const n = data[k].filter((i) => i.tab === 'pending' && !i.doneNow).length;
    el.textContent = String(n);
    el.classList.toggle('has-work', n > 0);
  }

  // ---------- แถวของแต่ละคิว ----------
  function headExtra(item: any): { chips: string; counts: string } {
    if (kind === 'cv') {
      const mine = (item.comments || []).filter((c: any) => c.mine).length;
      return {
        chips: [
          `<span class="rq-chip">อัปโหลด ${esc(fmtDate(item.cv?.uploadedAt))}</span>`,
          item.cv?.reuploaded ? '<span class="rq-chip rq-chip--lack">อัปโหลดไฟล์ใหม่หลังคอมเมนต์</span>' : '',
        ].join(''),
        counts: [
          item.doneNow ? '<span class="rq-count rq-count--done">คอมเมนต์แล้ว</span>' : item.tab === 'pending' ? '<span class="rq-count rq-count--wait">รอคอมเมนต์</span>' : '',
          (item.comments || []).length ? `<span class="rq-count rq-count--info">คอมเมนต์ ${(item.comments || []).length}${mine ? ` · ของฉัน ${mine}` : ''}</span>` : '',
        ].join(''),
      };
    }
    if (kind === 'acceptance') {
      const status = item.status;
      const badge = status === 'WAITING_ADVISOR_APPROVAL'
        ? '<span class="rq-count rq-count--wait">รอตรวจ</span>'
        : status === 'ADVISOR_APPROVED'
          ? '<span class="rq-count rq-count--done">อนุมัติแล้ว · รอเจ้าหน้าที่ยืนยัน</span>'
          : status === 'ACCEPTED'
            ? '<span class="rq-count rq-count--done">เจ้าหน้าที่ยืนยันแล้ว</span>'
            : status === 'REJECTED'
              ? '<span class="rq-count rq-count--fail">บริษัทไม่รับ (ย้ายเข้าประวัติ)</span>'
              : status === 'RETURNED'
                ? '<span class="rq-count rq-count--wait">ส่งกลับให้แก้ · รอนิสิตอัปโหลดใหม่</span>'
                : '';
      return { chips: item.companyName ? `<span class="rq-chip">${esc(item.companyName)}</span>` : '', counts: badge };
    }
    const companies = item.companies || [];
    return {
      chips: companies.map((c: any) => `<span class="rq-chip">${esc(c.name)}</span>`).join(''),
      counts: item.tab === 'pending'
        ? `<span class="rq-count rq-count--wait">รอตรวจ ${companies.length} บริษัท</span>`
        : `<span class="rq-count rq-count--done">ตรวจแล้ว ${companies.length} บริษัท</span>`,
    };
  }

  // CV บน Cloudinary แปลงหน้าแรกเป็นรูปได้ (วิธีเดียวกับตัวอย่าง Certificate ใน training_view.ts)
  function cvPreviewUrl(url: string): string {
    if (!/\.pdf($|[?#])/i.test(url) || !url.includes('cloudinary.com')) return '';
    return url.replace(/\.pdf($|[?#])/i, '.jpg$1');
  }

  function cvBody(item: any): string {
    const sid = item.student.id;
    const url = String(item.cv?.fileUrl || '');
    const preview = cvPreviewUrl(url);
    const comments = (item.comments || []).map((c: any) => `
      <li class="rq-comment">
        <div class="rq-comment-head">
          <b>${esc(c.authorName)}</b><span>${esc(c.roleLabel)}</span><span>· ${esc(fmtDateTime(c.createdAt))}</span>
          ${c.forOlderFile ? '<span>· เขียนถึงไฟล์ก่อนหน้า</span>' : ''}
          ${c.mine ? `<button type="button" class="rq-btn rq-btn--ghost" style="margin-left:auto; padding:2px 10px; font-size:12px;" onclick="advQueueDeleteCvComment(${sid}, ${c.id})">ลบ</button>` : ''}
        </div>
        <div class="rq-comment-body">${esc(c.message)}</div>
      </li>`).join('');
    return `
      <dl class="rq-detail">
        <dt>ไฟล์ CV</dt>
        <dd>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(item.cv?.fileName || 'เปิดไฟล์ CV')}</a>` : '-'}</dd>
        <dt>อัปโหลดเมื่อ</dt><dd>${esc(fmtDateTime(item.cv?.uploadedAt))}</dd>
      </dl>
      ${preview ? `<a href="${esc(url)}" target="_blank" rel="noopener" style="display:inline-block; margin-top:10px;" title="เปิด CV ขนาดเต็ม">
        <img src="${esc(preview)}" alt="ตัวอย่างหน้าแรกของ CV" style="max-width:220px; max-height:300px; border:1px solid #E2E8F0; border-radius:8px;" onerror="this.parentElement.style.display='none'" />
      </a>` : ''}
      ${comments ? `<ul class="rq-comments" aria-label="คอมเมนต์ล่าสุด">${comments}</ul>` : ''}
      <div class="rq-field">
        <label for="adv-q-cv-msg-${sid}">คอมเมนต์ถึงนิสิต</label>
        <textarea id="adv-q-cv-msg-${sid}" class="input-field" maxlength="${CV_COMMENT_MAX}" placeholder="เช่น เพิ่มผลงานโปรเจกต์ / แก้ตัวสะกดหัวข้อทักษะ"></textarea>
        <div class="rq-field-error" id="adv-q-cv-err-${sid}"></div>
      </div>
      <div class="rq-body-actions">
        <button type="button" class="rq-btn rq-btn--primary" id="adv-q-cv-send-${sid}" onclick="advQueueSendCvComment(${sid})"><span class="material-icons" aria-hidden="true">send</span>ส่งคอมเมนต์</button>
        <a class="rq-btn rq-btn--ghost" href="/admin-student-detail?id=${sid}" target="_blank" rel="noopener"><span class="material-icons" aria-hidden="true">open_in_new</span>ดูข้อมูลนิสิตทั้งหมด</a>
      </div>`;
  }

  function acceptanceBody(item: any): string {
    const sid = item.student.id;
    const canReview = item.status === 'WAITING_ADVISOR_APPROVAL' || (item.canChange && item.status === 'ADVISOR_APPROVED');
    const label = item.status === 'WAITING_ADVISOR_APPROVAL' ? 'ตรวจแบบตอบรับ' : 'เปลี่ยนผล (ตรวจผิด)';
    return `
      <dl class="rq-detail">
        <dt>สถานประกอบการ</dt><dd>${esc(item.companyName || '-')}</dd>
        <dt>ไฟล์แบบตอบรับ</dt>
        <dd>${item.fileUrl ? `<a href="${esc(item.fileUrl)}" target="_blank" rel="noopener">${esc(item.fileName || 'เปิดไฟล์')}</a>` : '-'}</dd>
        ${item.uploadedAt ? `<dt>อัปโหลดเมื่อ</dt><dd>${esc(fmtDateTime(item.uploadedAt))}</dd>` : ''}
        ${item.reviewedAtIso ? `<dt>ตรวจเมื่อ</dt><dd>${esc(fmtDateTime(item.reviewedAtIso))}${item.reviewedBy ? ` · ${esc(item.reviewedBy)}` : ''}</dd>` : ''}
        ${item.note ? `<dt>หมายเหตุ</dt><dd>${esc(item.note)}</dd>` : ''}
      </dl>
      ${item.status === 'ACCEPTED' ? '<div class="rq-note">เจ้าหน้าที่ยืนยันแล้ว เปลี่ยนผลไม่ได้</div>' : ''}
      ${item.status === 'REJECTED' ? '<div class="rq-note">บริษัทไม่รับ — ย้ายเข้าประวัติ นิสิตต้องยื่นบริษัทใหม่ (เปลี่ยนกลับไม่ได้)</div>' : ''}
      ${item.status === 'RETURNED' ? '<div class="rq-note">ส่งกลับให้แก้แล้ว — นิสิตอัปโหลดฉบับใหม่แล้วจะกลับมาอยู่ในแท็บรอตรวจ (ไฟล์ด้านบนคือฉบับที่ส่งกลับ)</div>' : ''}
      <div class="rq-body-actions">
        ${canReview ? `<button type="button" class="rq-btn rq-btn--primary" onclick="advQueueReviewAcceptance(${sid})"><span class="material-icons" aria-hidden="true">rate_review</span>${label}</button>` : ''}
        <a class="rq-btn rq-btn--ghost" href="/admin-student-detail?id=${sid}" target="_blank" rel="noopener"><span class="material-icons" aria-hidden="true">open_in_new</span>ดูข้อมูลนิสิตทั้งหมด</a>
      </div>`;
  }

  const CKL_STATUS: Record<string, string> = { PENDING: 'รอตรวจ', APPROVED: 'ผ่าน', REJECTED: 'ไม่ผ่าน (ส่งกลับให้แก้)' };

  function checklistBody(item: any): string {
    const sid = item.student.id;
    const rows = (item.companies || []).map((c: any) => `
      <dt>${esc(c.name)}</dt>
      <dd>${esc(CKL_STATUS[c.status] || c.status)} · ยื่นเมื่อ ${esc(fmtDate(c.submittedAt))}${c.reviewedAt ? ` · ตรวจเมื่อ ${esc(fmtDate(c.reviewedAt))}` : ''}${c.note ? `<div style="font-weight:400; color:#64748B;">หมายเหตุ: ${esc(c.note)}</div>` : ''}</dd>`).join('');
    return `
      <dl class="rq-detail">${rows}</dl>
      <div class="rq-body-actions">
        <a class="rq-btn rq-btn--primary" href="/advisor-checklist-review?studentId=${sid}&from=queue"><span class="material-icons" aria-hidden="true">fact_check</span>${item.tab === 'pending' ? 'เปิดหน้าตรวจฉบับเต็ม' : 'เปิดหน้าตรวจ (แก้ผล)'}</a>
      </div>`;
  }

  function bodyHtml(item: any): string {
    if (kind === 'cv') return cvBody(item);
    if (kind === 'acceptance') return acceptanceBody(item);
    return checklistBody(item);
  }

  function renderAdvisorQueue() {
    const meta = META[kind];
    const icon = $('adv-q-icon');
    if (icon) icon.textContent = meta.icon;
    const title = $('adv-q-title');
    if (title) title.textContent = meta.title;
    const sub = $('adv-q-sub');
    if (sub) sub.textContent = meta.sub;
    const intro = $('adv-q-intro');
    if (intro) intro.textContent = meta.intro[tab]();
    (['pending', 'recent'] as Tab[]).forEach((t) => {
      $(`adv-q-tab-${t}`)?.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      const c = $(`adv-q-count-${t}`);
      if (c) {
        const n = data[kind].filter((i) => i.tab === t && !(t === 'pending' && i.doneNow)).length;
        c.textContent = String(n);
        c.classList.toggle('has-work', t === 'pending' && n > 0);
      }
    });
    KINDS.forEach(setBadge);

    const list = $('adv-q-list');
    if (!list || !loaded) return;
    const q = String($('adv-q-search')?.value || '').trim().toLowerCase();
    const items = data[kind].filter((i) => i.tab === tab && (!q || `${i.student.studentCode} ${i.student.nameTh}`.toLowerCase().includes(q)));
    if (!items.length) {
      list.innerHTML = `<div class="rq-empty"><span class="material-icons" aria-hidden="true">${q ? 'search_off' : 'task_alt'}</span>${q ? 'ไม่พบนิสิตที่ค้นหา' : esc(meta.empty[tab]())}</div>`;
      return;
    }
    list.innerHTML = items.map((item) => {
      const k = keyOf(item);
      const isOpen = openKeys.has(k);
      const extra = headExtra(item);
      const bodyId = `adv-q-body-${k.replace(/[^a-z0-9]/gi, '-')}`;
      return `
        <div class="rq-item${isOpen ? ' is-open' : ''}">
          <button type="button" class="rq-head" aria-expanded="${isOpen}" aria-controls="${bodyId}" onclick="toggleAdvisorQueueItem('${k}')">
            <span class="material-icons rq-chevron" aria-hidden="true">chevron_right</span>
            <span class="rq-who">
              <span class="rq-name"><span class="rq-code">${esc(item.student.studentCode)}</span>${esc(item.student.nameTh)}</span>
              <span class="rq-meta">${esc(item.student.major || '-')}</span>
              ${extra.chips ? `<span class="rq-chips">${extra.chips}</span>` : ''}
            </span>
            <span class="rq-counts">${extra.counts}</span>
          </button>
          ${isOpen ? `<div class="rq-body" id="${bodyId}">${bodyHtml(item)}</div>` : ''}
        </div>`;
    }).join('');
  }

  async function loadAdvisorQueue() {
    if (loading) return loading;
    const list = $('adv-q-list');
    if (list && !loaded) list.innerHTML = '<div class="rq-empty">กำลังโหลด...</div>';
    loading = (async () => {
      try {
        const res = await fetch('/api/advisor/review-queues');
        const body = await res.json().catch(() => ({ success: false }));
        if (!body.success) {
          if (list) list.innerHTML = `<div class="rq-empty">${esc(body.message || 'โหลดคิวตรวจไม่สำเร็จ')}</div>`;
          return;
        }
        data = { cv: body.cv || [], acceptance: body.acceptance || [], checklist: body.checklist || [] };
        recentDays = Number(body.recentDays) || 7;
        loaded = true;
        renderAdvisorQueue();
      } catch (err) {
        console.error('loadAdvisorQueue error:', err);
        if (list) list.innerHTML = '<div class="rq-empty">เชื่อมต่อเซิร์ฟเวอร์ไม่ได้</div>';
      } finally {
        loading = null;
      }
    })();
    return loading;
  }

  function findItem(k: Kind, studentId: number, t: Tab = tab) {
    return data[k].find((i) => i.student.id === studentId && i.tab === t);
  }

  // ---------- การกระทำ ----------
  async function advQueueSendCvComment(studentId: number) {
    const item = findItem('cv', studentId);
    const msgEl = $(`adv-q-cv-msg-${studentId}`);
    const errEl = $(`adv-q-cv-err-${studentId}`);
    const btn = $(`adv-q-cv-send-${studentId}`);
    const message = String(msgEl?.value || '').trim();
    if (!message) {
      if (errEl) errEl.textContent = 'กรุณาพิมพ์คอมเมนต์';
      msgEl?.focus();
      return;
    }
    if (btn) btn.disabled = true;
    try {
      const res = await fetch(`/api/admin/students/${studentId}/cv-comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      const body = await res.json().catch(() => ({ success: false }));
      if (!body.success) {
        if (errEl) errEl.textContent = body.message || 'บันทึกคอมเมนต์ไม่สำเร็จ';
        if (btn) btn.disabled = false;
        return;
      }
      if (item) {
        const c = body.comment || {};
        item.comments = [{
          id: c.id,
          authorName: c.authorName || 'ฉัน',
          roleLabel: 'อาจารย์ที่ปรึกษา',
          message: c.message || message,
          createdAt: c.createdAt || new Date().toISOString(),
          mine: true,
          forOlderFile: false,
        }, ...(item.comments || [])];
        item.doneNow = true;
        if (item.cv) item.cv.reuploaded = false;
      }
      showToast(`ส่งคอมเมนต์ถึง ${item?.student?.nameTh || 'นิสิต'} แล้ว`, 'ok');
      renderAdvisorQueue();
      if (typeof w.loadDashboardSummary === 'function') w.loadDashboardSummary();
    } catch (err) {
      console.error('advQueueSendCvComment error:', err);
      if (errEl) errEl.textContent = 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้';
      if (btn) btn.disabled = false;
    }
  }

  async function advQueueDeleteCvComment(studentId: number, commentId: number) {
    if (!window.confirm('ลบคอมเมนต์นี้? นิสิตจะไม่เห็นคอมเมนต์นี้อีก')) return;
    try {
      const res = await fetch(`/api/admin/students/${studentId}/cv-comments/${commentId}`, { method: 'DELETE' });
      const body = await res.json().catch(() => ({ success: false }));
      if (!body.success) {
        showToast(body.message || 'ลบคอมเมนต์ไม่สำเร็จ', 'error');
        return;
      }
      data.cv.filter((i) => i.student.id === studentId).forEach((i) => {
        i.comments = (i.comments || []).filter((c: any) => c.id !== commentId);
      });
      showToast('ลบคอมเมนต์แล้ว', 'ok');
      renderAdvisorQueue();
    } catch (err) {
      console.error('advQueueDeleteCvComment error:', err);
      showToast('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error');
    }
  }

  function advQueueReviewAcceptance(studentId: number) {
    const item = findItem('acceptance', studentId);
    const reviewer = w.IctAcceptanceReview;
    if (!reviewer || typeof reviewer.open !== 'function') {
      window.location.href = `/advisor-checklist-review?studentId=${studentId}&from=queue`;
      return;
    }
    reviewer.open({
      studentId,
      onDone: (status: string) => {
        if (item) {
          item.doneNow = true;
          if (status === 'APPROVED') {
            item.status = 'ADVISOR_APPROVED';
            item.canChange = true;
            item.reviewedAtIso = new Date().toISOString();
          } else if (status === 'RETURNED') {
            item.status = 'RETURNED';
            item.canChange = false;
            item.reviewedAtIso = new Date().toISOString();
          } else {
            item.status = 'REJECTED';
            item.canChange = false;
          }
        }
        renderAdvisorQueue();
        if (typeof w.loadDashboardSummary === 'function') w.loadDashboardSummary();
      },
    });
  }

  w.loadAdvisorQueue = loadAdvisorQueue;
  w.renderAdvisorQueue = renderAdvisorQueue;
  w.advQueueSendCvComment = advQueueSendCvComment;
  w.advQueueDeleteCvComment = advQueueDeleteCvComment;
  w.advQueueReviewAcceptance = advQueueReviewAcceptance;
  /** เปิดคิว (เรียกจากเมนูซ้ายใน advisor_dashboard.js) */
  w.openAdvisorQueue = function (next: Kind) {
    if (!KINDS.includes(next)) return;
    if (next !== kind) {
      kind = next;
      tab = 'pending';
      const search = $('adv-q-search');
      if (search) search.value = '';
    }
    renderAdvisorQueue();
    loadAdvisorQueue();
  };
  w.setAdvisorQueueTab = function (next: Tab) {
    if (next !== 'pending' && next !== 'recent') return;
    tab = next;
    renderAdvisorQueue();
  };
  w.toggleAdvisorQueueItem = function (k: string) {
    if (openKeys.has(k)) openKeys.delete(k);
    else openKeys.add(k);
    renderAdvisorQueue();
  };
})();
