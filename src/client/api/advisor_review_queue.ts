// advisor_review_queue.ts — คิวตรวจงานค้างของอาจารย์ที่ปรึกษา (advisor-workspace-queue ใน AdvisorDashboardPage · CR-044)
// API: GET /api/advisor/review-queues
// - CV รอคอมเมนต์: เปิดแถวแล้วดู CV + คอมเมนต์ได้ทันที (POST/DELETE /api/admin/students/:id/cv-comments — ตัวเดียวกับหน้ารายละเอียดนิสิต)
// - แบบตอบรับรอตรวจ: เปิดแถวแล้วกด "ตรวจแบบตอบรับ" → หน้าต่างตรวจเดิม (window.IctAcceptanceReview)
//   อนุมัติแล้วเปลี่ยนเป็นไม่อนุมัติได้จนกว่าเจ้าหน้าที่จะยืนยัน
// - Checklist รอตรวจ: แถวแสดงสรุป · ปุ่ม "ตรวจบริษัทนี้" เปิด Lightbox ตรวจทีละบริษัท (หรือเปิดหน้าตรวจฉบับเต็ม)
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
      // Checklist สหกิจ = ป้ายม่วง (SCRUM-173)
      chips: companies.map((c: any) => c.programType === 'COOP'
        ? `<span class="rq-chip" style="background:#EDE9FE; color:#5B21B6; border-color:#DDD6FE;">${esc(c.name)} · สหกิจ</span>`
        : `<span class="rq-chip">${esc(c.name)}</span>`).join(''),
      counts: item.tab === 'pending'
        ? `<span class="rq-count rq-count--wait">รอตรวจ ${companies.length} บริษัท</span>`
        : `<span class="rq-count rq-count--done">ตรวจแล้ว ${companies.length} บริษัท</span>`,
    };
  }

  // CV บน Cloudinary แปลงหน้าแรกเป็นรูปได้ (วิธีเดียวกับตัวอย่าง Certificate ใน training_view.ts)
  function cvPreviewUrl(url: string): string {
    if (/\.(png|jpe?g|gif|webp)($|[?#])/i.test(url)) return url;
    if (!/\.pdf($|[?#])/i.test(url) || !url.includes('cloudinary.com')) return '';
    return url.replace(/\.pdf($|[?#])/i, '.jpg$1');
  }

  // Popup ดู CV ขนาดใหญ่ (lightbox เดียวกับ Certificate / UP23) — PDF หลายหน้าเรียงลงมา สูงสุด CV_MAX_PAGES หน้า
  // คืน false = เปิด popup แล้ว (ไม่ต้องตามลิงก์) · true = เปิด popup ไม่ได้ / กด Ctrl → ให้ลิงก์เปิดแท็บใหม่ตามปกติ
  const CV_MAX_PAGES = 5;
  function openCvPopup(event: MouseEvent, studentId: number): boolean {
    if (event && (event.ctrlKey || event.metaKey || event.shiftKey)) return true;
    const url = String(data.cv.find((i: any) => i.student.id === studentId)?.cv?.fileUrl || '');
    const preview = cvPreviewUrl(url);
    const viewer = w.TrainingView;
    if (!preview || !viewer?.openLightbox) return true;
    const pages = [preview];
    if (preview !== url) {
      for (let p = 2; p <= CV_MAX_PAGES; p++) pages.push(preview.replace('/upload/', `/upload/pg_${p}/`));
    }
    viewer.openLightbox(pages, { fitWidth: true, optionalPages: true, label: 'ไฟล์ CV', fileUrl: url });
    return false;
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
        <dd>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener" onclick="return advQueueOpenCv(event, ${sid})">${esc(item.cv?.fileName || 'เปิดไฟล์ CV')}</a>
          <a href="${esc(url)}" target="_blank" rel="noopener" title="เปิดไฟล์ต้นฉบับในแท็บใหม่" aria-label="เปิดไฟล์ต้นฉบับในแท็บใหม่" style="margin-left:6px; color:#64748B; text-decoration:none;"><span class="material-icons" style="font-size:16px; vertical-align:middle;" aria-hidden="true">open_in_new</span></a>` : '-'}</dd>
        <dt>อัปโหลดเมื่อ</dt><dd>${esc(fmtDateTime(item.cv?.uploadedAt))}</dd>
      </dl>
      ${preview ? `<a href="${esc(url)}" target="_blank" rel="noopener" onclick="return advQueueOpenCv(event, ${sid})" style="display:inline-block; margin-top:10px; cursor:zoom-in;" title="กดเพื่อดู CV ขนาดใหญ่">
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
    const list = item.companies || [];
    const multi = list.length > 1;
    // นิสิตยื่น Checklist ได้หลายบริษัท → ตรวจแยกทีละบริษัท (ลิงก์ระบุ companyId)
    const rows = list.map((c: any) => `
      <dt>${esc(c.name)}</dt>
      <dd style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
        <span>${esc(CKL_STATUS[c.status] || c.status)} · ยื่นเมื่อ ${esc(fmtDate(c.submittedAt))}${c.reviewedAt ? ` · ตรวจเมื่อ ${esc(fmtDate(c.reviewedAt))}` : ''}${c.note ? `<span style="display:block; font-weight:400; color:#64748B;">หมายเหตุ: ${esc(c.note)}</span>` : ''}</span>
        <button type="button" class="rq-btn rq-btn--ghost" onclick="advQueueOpenChecklist(${sid}, ${c.id})"><span class="material-icons" aria-hidden="true">fact_check</span>${c.status === 'PENDING' ? 'ตรวจบริษัทนี้' : 'เปิดดู/แก้ผล'}</button>
      </dd>`).join('');
    const firstId = list[0] ? list[0].id : '';
    return `
      ${multi ? `<div class="rq-note">นิสิตยื่น Checklist ${list.length} บริษัท — ประเมินแยกทีละบริษัท (นิสิตจะเลือกยื่นจริง 1 แห่งจากบริษัทที่ผ่าน)</div>` : ''}
      <dl class="rq-detail">${rows}</dl>
      <div class="rq-body-actions">
        <a class="rq-btn rq-btn--primary" href="/advisor-checklist-review?studentId=${sid}${firstId ? `&companyId=${firstId}` : ''}&from=queue"><span class="material-icons" aria-hidden="true">fact_check</span>${item.tab === 'pending' ? 'เปิดหน้าตรวจฉบับเต็ม' : 'เปิดหน้าตรวจ (แก้ผล)'}</a>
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
    // คิว Checklist: กรองประเภท ฝึกงาน / สหกิจ (นิสิตที่มี Checklist ประเภทนั้นอย่างน้อย 1 บริษัท)
    const ptypeSel = $('adv-q-ptype');
    if (ptypeSel) ptypeSel.style.display = kind === 'checklist' ? '' : 'none';
    const ptype = kind === 'checklist' ? String(ptypeSel?.value || '') : '';
    const items = data[kind].filter((i) => i.tab === tab
      && (!q || `${i.student.studentCode} ${i.student.nameTh}`.toLowerCase().includes(q))
      && (!ptype || (i.companies || []).some((c: any) => (c.programType || 'INTERNSHIP') === ptype)));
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

  // ---------- Lightbox ตรวจ Checklist ทีละบริษัท ----------
  // ซ้าย = คำตอบ Checklist · ขวาบน = ข้อมูลสถานประกอบการ/ผู้ติดต่อ · ขวาล่าง = ผลรีวิว + คอมเมนต์
  // API: GET /api/advisor/students/:id/checklist · PUT /api/advisor/companies/:id/checklist-review
  const CKL_REVIEW_TONE: Record<string, { bg: string; fg: string }> = {
    PENDING: { bg: '#FEF9C3', fg: '#854D0E' },
    APPROVED: { bg: '#DCFCE7', fg: '#166534' },
    REJECTED: { bg: '#FEE2E2', fg: '#991B1B' },
  };

  function cklModalEl(): HTMLElement {
    let el = document.getElementById('adv-ckl-modal');
    if (!el) {
      el = document.createElement('div');
      el.id = 'adv-ckl-modal';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.style.cssText = 'position:fixed; inset:0; z-index:9999; display:none; align-items:center; justify-content:center; padding:16px; background:rgba(15,23,42,0.55);';
      el.addEventListener('click', (e) => { if (e.target === el) advQueueCloseChecklist(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el && el.style.display === 'flex') advQueueCloseChecklist(); });
      // ขนาดเท่าจอจริง (กำหนดเป็น px) → ปรับตามเมื่อย่อ/ขยายหน้าต่าง
      window.addEventListener('resize', () => {
        if (el && el.style.display === 'flex') {
          el.style.width = `${window.innerWidth}px`;
          el.style.height = `${window.innerHeight}px`;
        }
      });
      document.body.appendChild(el);
    }
    return el;
  }

  function advQueueCloseChecklist() {
    const el = document.getElementById('adv-ckl-modal');
    if (el) { el.style.display = 'none'; el.innerHTML = ''; }
    document.body.style.overflow = '';
  }

  function cklInfoField(label: string, value: any, full = false) {
    const v = value != null && String(value).trim() && String(value).trim() !== '-' ? esc(String(value)) : '<span style="color:#94A3B8;">-</span>';
    return `<div${full ? ' style="grid-column:1 / -1;"' : ''}>
      <div style="font-size:12.5px; font-weight:700; color:#334155; margin-bottom:3px;">${label}</div>
      <div style="padding:6px 10px; font-size:14px; color:#0F172A; background:#fff; border:1px solid #E2E8F0; border-radius:8px; min-height:30px; word-break:break-word;">${v}</div>
    </div>`;
  }

  function cklMapUrl(p: any, name: string) {
    const lat = Number(p.latitude), lng = Number(p.longitude);
    if (p.latitude != null && p.longitude != null && Number.isFinite(lat) && Number.isFinite(lng)) {
      return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    }
    const q = [name, p.companyAddress].filter((x) => x && String(x).trim() && x !== '-').join(' ');
    return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : '';
  }

  function cklInfoHtml(comp: any, placement: any) {
    const p = comp.info || (placement && (!placement.companyNameTh || placement.companyNameTh.trim() === String(comp.name || '').trim()) ? placement : null);
    if (!p) {
      return '<div style="padding:12px 14px; background:#F8FAFC; border:1px dashed #CBD5E1; border-radius:10px; font-size:14px; color:#64748B;">ยังไม่มีข้อมูลสถานประกอบการ/ผู้ติดต่อสำหรับบริษัทนี้</div>';
    }
    const mapUrl = cklMapUrl(p, comp.name);
    return `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:8px;">
        ${cklInfoField('ตำแหน่งที่เข้าฝึกงาน', p.position)}
        ${cklInfoField('จังหวัดที่ตั้งสถานประกอบการ', p.province)}
        ${cklInfoField('ชื่อบุคคลที่ให้ทำหนังสือขอความอนุเคราะห์ (เรียน...)', p.contactPersonName)}
        ${cklInfoField('ตำแหน่งบุคคลที่ให้ทำหนังสือขอความอนุเคราะห์', p.contactPersonPosition)}
        <div style="grid-column:1 / -1;">
          <div style="font-size:12.5px; font-weight:700; color:#334155; margin-bottom:3px;">ที่อยู่สถานประกอบการ / แหล่งฝึกงาน</div>
          <div style="display:flex; gap:8px; align-items:stretch;">
            <div style="flex:1; padding:6px 10px; font-size:14px; color:#0F172A; background:#fff; border:1px solid #E2E8F0; border-radius:8px; min-height:30px; word-break:break-word;">${p.companyAddress && String(p.companyAddress).trim() ? esc(p.companyAddress) : '<span style="color:#94A3B8;">-</span>'}</div>
            ${mapUrl ? `<a href="${esc(mapUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:4px; padding:0 12px; background:#1D4ED8; color:#fff; border-radius:8px; font-size:13.5px; font-weight:700; text-decoration:none; white-space:nowrap;"><span class="material-icons" style="font-size:18px;">location_on</span>ดูแผนที่</a>` : ''}
          </div>
        </div>
        ${cklInfoField('เบอร์โทรติดต่อสถานประกอบการ', p.companyPhone1)}
        ${cklInfoField('เบอร์โทรติดต่อ (สำรอง)', p.companyPhone2)}
        ${cklInfoField('Email สถานประกอบการ', p.companyEmail, true)}
      </div>`;
  }

  function cklSectionsHtml(comp: any, sections: any[]) {
    const answers: Record<string, any> = {};
    (comp.answers || []).forEach((a: any) => { answers[a.checklistItemId] = a; });
    return (sections || []).map((sec: any) => `
      <div style="margin-bottom:18px;">
        <div style="display:flex; align-items:center; gap:6px; font-size:15px; font-weight:800; color:#1E1B4B; margin-bottom:8px;">
          <span style="width:4px; height:16px; background:#2563EB; border-radius:2px;"></span>${esc(sec.title)}
        </div>
        <table style="width:100%; border-collapse:collapse; font-size:13.5px;">
          <thead><tr style="background:#F1F5F9; color:#334155;">
            <th style="text-align:left; padding:7px 10px; border:1px solid #E2E8F0;">รายละเอียดที่ต้องพิจารณา</th>
            <th style="width:70px; padding:7px 6px; border:1px solid #E2E8F0;">Checklist</th>
            <th style="width:34%; padding:7px 10px; border:1px solid #E2E8F0;">รายละเอียดเพิ่ม</th>
          </tr></thead>
          <tbody>${(sec.items || []).map((item: any) => {
            const a = answers[item.id] || {};
            const checked = a.checked === true || a.checked === 'true';
            return `<tr>
              <td style="padding:7px 10px; border:1px solid #E2E8F0; color:#0F172A;">${esc(item.description)}</td>
              <td style="padding:7px 6px; border:1px solid #E2E8F0; text-align:center;">
                <span class="material-icons" style="font-size:21px; color:${checked ? '#16A34A' : '#CBD5E1'};">${checked ? 'check_box' : 'check_box_outline_blank'}</span>
              </td>
              <td style="padding:7px 10px; border:1px solid #E2E8F0; color:#334155;">${a.detail && String(a.detail).trim() ? esc(a.detail) : '<span style="color:#94A3B8;">-</span>'}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>`).join('');
  }

  function cklReviewHtml(comp: any, canReview: boolean, letterLock: string) {
    const st = comp.checklistStatus || 'PENDING';
    const tone = CKL_REVIEW_TONE[st] || CKL_REVIEW_TONE.PENDING;
    if (!canReview || letterLock) {
      const label = st === 'APPROVED' ? 'อาจารย์รีวิวแล้ว (ผ่าน)' : st === 'REJECTED' ? 'ไม่ผ่าน/ทำ check list เพิ่ม' : 'รอผลการตรวจ';
      return `
        ${letterLock ? `<div style="padding:10px 12px; border-radius:10px; background:#FFFBEB; border:1px solid #FCD34D; color:#92400E; font-size:13.5px; margin-bottom:12px;">${esc(letterLock)}</div>` : ''}
        ${!canReview ? '<div style="padding:10px 12px; border-radius:10px; background:#F8FAFC; border:1px solid #E2E8F0; color:#475569; font-size:13.5px; margin-bottom:12px;">ดูข้อมูลอย่างเดียว — ประเมินได้เฉพาะอาจารย์ที่ปรึกษาของนิสิต</div>' : ''}
        <div style="font-size:14px; font-weight:700; color:#334155; margin-bottom:6px;">สถานะผลรีวิว</div>
        <div style="display:inline-block; padding:8px 14px; border-radius:10px; background:${tone.bg}; color:${tone.fg}; font-weight:700; font-size:14.5px;">${label}</div>
        <div style="font-size:14px; font-weight:700; color:#334155; margin:12px 0 6px;">คอมเมนต์ /หมายเหตุปัญหา</div>
        <div style="padding:10px 12px; background:#F1F5F9; border:1px solid #E2E8F0; border-radius:10px; font-size:14px; color:#334155; min-height:40px;">${comp.checklistNote ? esc(comp.checklistNote) : '<span style="color:#94A3B8;">ไม่มีหมายเหตุ</span>'}</div>`;
    }
    return `
      <label for="adv-ckl-status" style="display:block; font-size:14px; font-weight:700; color:#334155; margin-bottom:6px;">สถานะผลรีวิว</label>
      <select id="adv-ckl-status" onchange="advQueueChecklistTone(this)" style="width:100%; height:48px; padding:0 14px; border:1px solid #CBD5E1; border-radius:10px; font-family:inherit; font-size:15px; font-weight:700; cursor:pointer; background:${tone.bg}; color:${tone.fg};">
        <option value="PENDING"${st === 'PENDING' ? ' selected' : ''}>รอผล</option>
        <option value="APPROVED"${st === 'APPROVED' ? ' selected' : ''}>อาจารย์รีวิวแล้ว</option>
        <option value="REJECTED"${st === 'REJECTED' ? ' selected' : ''}>ไม่ผ่าน/ทำ check list เพิ่ม</option>
      </select>
      <label for="adv-ckl-note" style="display:block; font-size:14px; font-weight:700; color:#334155; margin:10px 0 6px;">คอมเมนต์ /หมายเหตุปัญหา</label>
      <textarea id="adv-ckl-note" rows="3" placeholder="หมายเหตุ" style="width:100%; padding:10px 12px; border:1px solid #CBD5E1; border-radius:10px; background:#F8FAFC; font-family:inherit; font-size:14px; resize:vertical; box-sizing:border-box;">${esc(comp.checklistNote || '')}</textarea>
      <div style="display:flex; justify-content:center; align-items:center; flex-wrap:wrap; gap:10px; margin-top:12px;">
        <button type="button" onclick="window.openCompanyAdvisories()" style="display:inline-flex; align-items:center; gap:6px; padding:9px 18px; border:1px solid #C7D2FE; border-radius:12px; background:#fff; color:#3730A3; font-family:inherit; font-size:14px; font-weight:700; cursor:pointer;">
          <span class="material-icons" style="font-size:19px;" aria-hidden="true">fact_check</span>ดูบริษัทที่ควรพิจารณา
        </button>
        <button type="button" id="adv-ckl-save" onclick="advQueueSaveChecklist(${comp.id})" style="display:inline-flex; align-items:center; gap:8px; padding:9px 32px; border:0; border-radius:12px; background:#00C853; color:#fff; font-family:inherit; font-size:16px; font-weight:800; cursor:pointer; box-shadow:0 4px 12px rgba(0,200,83,0.25);">
          <span class="material-icons">check_circle</span>ยืนยันและบันทึก
        </button>
      </div>`;
  }

  async function advQueueOpenChecklist(studentId: number, companyId: number) {
    const el = cklModalEl();
    document.body.style.overflow = 'hidden';
    // หน้าเว็บย่อทั้งหน้าด้วย html { zoom: 0.8 } (modern-ict.css) → ชดเชยให้ Lightbox แสดงขนาดจริง เต็มจอ
    const pageZoom = parseFloat(getComputedStyle(document.documentElement).zoom || '1') || 1;
    (el.style as any).zoom = String(1 / pageZoom);
    // inset:0 ของ fixed ภายใต้ zoom คลาดเคลื่อน → กำหนดขนาดเท่าจอจริงด้วย px
    el.style.inset = 'auto';
    el.style.top = '0';
    el.style.left = '0';
    el.style.width = `${window.innerWidth}px`;
    el.style.height = `${window.innerHeight}px`;
    el.style.display = 'flex';
    el.innerHTML = '<div style="background:#fff; border-radius:16px; padding:28px 36px; font-size:15px; color:#475569;">กำลังโหลด Checklist...</div>';
    try {
      const res = await fetch(`/api/advisor/students/${studentId}/checklist`);
      const body = await res.json().catch(() => ({ success: false }));
      if (!body.success) throw new Error(body.message || 'โหลด Checklist ไม่สำเร็จ');
      const comp = (body.companies || []).find((c: any) => c.id === companyId);
      if (!comp) throw new Error('ไม่พบบริษัทนี้ (นิสิตอาจปิดคำขอไปแล้ว) — กดโหลดใหม่');
      const wf = body.acceptanceWorkflow;
      const letterLock = comp.checklistStatus === 'APPROVED' && wf && wf.requestLetterIssued
        ? `ออกหนังสือขอความอนุเคราะห์แล้ว (เลขที่ ${wf.requestLetterDocNo || '-'}) จึงเปลี่ยนผล Checklist ไม่ได้ — ถ้าต้องแก้ ติดต่อเจ้าหน้าที่ให้ยกเลิกหนังสือก่อน`
        : '';
      const st = body.student || {};
      const total = (body.companies || []).length;
      el.innerHTML = `
        <div style="width:min(1680px, 100%); height:100%; display:flex; flex-direction:column; background:#F8FAFC; border-radius:18px; overflow:hidden; box-shadow:0 24px 60px rgba(15,23,42,0.35);">
          <div style="display:flex; align-items:center; gap:12px; padding:14px 20px; background:linear-gradient(90deg,#1E3A8A,#2563EB); color:#fff;">
            <span class="material-icons">fact_check</span>
            <div style="flex:1; min-width:0;">
              <div style="font-size:17px; font-weight:800; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(comp.name)}${comp.programType === 'COOP' ? ' <span style="font-size:12px; font-weight:800; background:#EDE9FE; color:#5B21B6; padding:2px 9px; border-radius:999px; vertical-align:2px;">สหกิจศึกษา</span>' : ''}</div>
              <div style="font-size:13px; opacity:0.9;">${esc(st.studentCode || '')} ${esc(st.nameTh || '')}${total > 1 ? ` · ยื่น Checklist ${total} บริษัท (ประเมินแยกทีละบริษัท)` : ''}</div>
            </div>
            <a href="/advisor-checklist-review?studentId=${studentId}&companyId=${companyId}&from=queue" style="color:#fff; font-size:13.5px; font-weight:700; text-decoration:none; padding:6px 10px; border:1px solid rgba(255,255,255,0.5); border-radius:8px; white-space:nowrap;">เปิดหน้าตรวจฉบับเต็ม</a>
            <button type="button" onclick="advQueueCloseChecklist()" aria-label="ปิด" style="background:rgba(255,255,255,0.15); border:0; color:#fff; width:34px; height:34px; border-radius:50%; cursor:pointer;"><span class="material-icons">close</span></button>
          </div>
          <div class="adv-ckl-grid" style="flex:1; min-height:0; display:grid; grid-template-columns:minmax(0, 1.35fr) minmax(0, 1fr); gap:16px; padding:16px; overflow:hidden;">
            <div style="background:#fff; border:1px solid #E2E8F0; border-radius:14px; padding:16px; overflow:auto; min-height:0;">
              ${cklSectionsHtml(comp, body.sections) || '<div style="color:#94A3B8; font-size:14px;">ไม่มีข้อคำถาม Checklist</div>'}
            </div>
            <div style="display:flex; flex-direction:column; gap:16px; min-height:0; overflow:auto;">
              <div style="background:#fff; border:1px solid #E2E8F0; border-radius:14px; padding:14px 16px;">
                <div style="display:flex; align-items:center; gap:6px; font-size:14.5px; font-weight:800; color:#1E1B4B; margin-bottom:12px;">
                  <span class="material-icons" style="color:#4338CA; font-size:21px;">apartment</span>ข้อมูลสถานประกอบการและตำแหน่งงานสำหรับออกหนังสือขอความอนุเคราะห์ (+แบบตอบรับ)
                </div>
                ${cklInfoHtml(comp, body.placement)}
              </div>
              <div style="background:#fff; border:1px solid #E2E8F0; border-radius:14px; padding:16px; margin-top:auto;">
                ${cklReviewHtml(comp, Boolean(body.canReview), letterLock)}
              </div>
            </div>
          </div>
        </div>
        <style>@media (max-width: 900px) { #adv-ckl-modal .adv-ckl-grid { grid-template-columns: 1fr !important; overflow:auto !important; } }</style>`;
    } catch (err: any) {
      el.innerHTML = `<div style="background:#fff; border-radius:16px; padding:24px 28px; max-width:420px; text-align:center;">
        <div style="font-size:15px; color:#B91C1C; margin-bottom:14px;">${esc(err?.message || 'โหลด Checklist ไม่สำเร็จ')}</div>
        <button type="button" onclick="advQueueCloseChecklist()" class="rq-btn rq-btn--ghost">ปิด</button>
      </div>`;
    }
  }

  function advQueueChecklistTone(sel: HTMLSelectElement) {
    const tone = CKL_REVIEW_TONE[sel.value] || CKL_REVIEW_TONE.PENDING;
    sel.style.background = tone.bg;
    sel.style.color = tone.fg;
  }

  async function advQueueSaveChecklist(companyId: number) {
    const sel = document.getElementById('adv-ckl-status') as HTMLSelectElement | null;
    const noteEl = document.getElementById('adv-ckl-note') as HTMLTextAreaElement | null;
    const btn = document.getElementById('adv-ckl-save') as HTMLButtonElement | null;
    if (!sel) return;
    const status = sel.value;
    const note = noteEl ? noteEl.value.trim() : '';
    if (btn) btn.disabled = true;
    try {
      const res = await fetch(`/api/advisor/companies/${companyId}/checklist-review`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, note }),
      });
      const body = await res.json().catch(() => ({ success: false }));
      if (!body.success) {
        alert('⚠️ ' + (body.message || 'บันทึกผลไม่สำเร็จ'));
        return;
      }
      // อัปเดตแถวในคิว (รายการยังค้างในแท็บเดิมจนกว่าจะโหลดใหม่)
      data.checklist.forEach((item) => (item.companies || []).forEach((c: any) => {
        if (c.id === companyId) { c.status = status; c.note = note; c.reviewedAt = new Date().toISOString(); }
      }));
      advQueueCloseChecklist();
      renderAdvisorQueue();
      alert('✅ บันทึกผลการตรวจ Checklist เรียบร้อยแล้ว');
    } catch (err) {
      console.error('advQueueSaveChecklist error:', err);
      alert('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  w.advQueueOpenChecklist = advQueueOpenChecklist;
  w.advQueueCloseChecklist = advQueueCloseChecklist;
  w.advQueueChecklistTone = advQueueChecklistTone;
  w.advQueueSaveChecklist = advQueueSaveChecklist;
  w.loadAdvisorQueue = loadAdvisorQueue;
  w.renderAdvisorQueue = renderAdvisorQueue;
  w.advQueueOpenCv = openCvPopup;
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
