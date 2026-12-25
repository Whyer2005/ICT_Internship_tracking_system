// @ts-nocheck
// ===== การแสดงชั่วโมงอบรม ใช้ร่วมกันฝั่งนิสิต (status_all) และฝั่งอาจารย์ (admin_student_detail) =====
// - view(t): แยกข้อมูลแสดงผลจาก TrainingRecord (ชื่อ Check-in / วันที่ / แหล่งที่มา / สถานะ)
// - rowHtml(t, order, opts): แถวตาราง (คอลัมน์เดียวกันทั้ง 2 ฝั่ง: ลำดับ / ชื่อ / ประเภท / ชั่วโมง / แหล่งที่มา / สถานะ / จัดการ)
// - openDetail(t, opts): หน้าต่าง "รายละเอียดการอบรม" (ผู้จัด / ลิงก์ / ตัวอย่าง Certificate กดขยายได้)
// - show / close: หน้าต่างกลาง (ต่อท้าย body) · lightbox รูป Certificate
// เกณฑ์ / ชื่อประเภทชั่วโมง: window.TrainingRules (src/client/components/training_rules.ts)
// CSS: src/css/main.css (.trn-*)
(function () {
  const MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const closeHooks = [];

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function parseIsoDate(value) {
    const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
    const dt = value ? new Date(value) : null;
    if (!dt || isNaN(dt.getTime())) return null;
    return { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() };
  }

  function formatRange(startValue, endValue) {
    const a = parseIsoDate(startValue);
    if (!a) return '';
    const b = parseIsoDate(endValue);
    const fmt = (x, withYear = true) => `${x.d} ${MONTHS_SHORT[x.m - 1]}${withYear ? ' ' + (x.y + 543) : ''}`;
    if (!b || (a.y === b.y && a.m === b.m && a.d === b.d)) return fmt(a);
    if (a.y === b.y && a.m === b.m) return `${a.d}–${fmt(b)}`;
    if (a.y === b.y) return `${fmt(a, false)} – ${fmt(b)}`;
    return `${fmt(a)} – ${fmt(b)}`;
  }

  /**
   * วันที่อัปโหลด (createdAt) สำหรับหน้ารายละเอียด: "3 ธ.ค. 2569 · 14:32 น."
   * + คำอธิบายเทียบกับวันที่ลงกิจกรรม (ช่วยอาจารย์ประจำวิชาตรวจว่าอัปโหลดช้า/เร็วแค่ไหน)
   */
  function uploadedAtHtml(createdAt, activityDate) {
    const dt = createdAt ? new Date(createdAt) : null;
    if (!dt || isNaN(dt.getTime())) return '';
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    const main = `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]} ${dt.getFullYear() + 543} · ${hh}:${mm} น.`;
    let hint = '';
    const act = parseIsoDate(activityDate);
    if (act) {
      const days = Math.round((Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()) - Date.UTC(act.y, act.m - 1, act.d)) / 86400000);
      hint = days === 0 ? 'วันเดียวกับวันที่ลงกิจกรรม'
        : days > 0 ? `หลังวันที่ลงกิจกรรม ${days} วัน`
        : `ก่อนวันที่ลงกิจกรรม ${-days} วัน`;
    }
    return `${esc(main)}${hint ? `<div class="trn-detail-hint">${esc(hint)}</div>` : ''}`;
  }

  /** ลิงก์ที่กดได้อย่างปลอดภัย (http/https เท่านั้น) */
  function isHttpLink(value) {
    try {
      const u = new URL(String(value || '').trim());
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }

  // แยกข้อมูลแสดงผลจาก record เดิม (API ไม่มี field วันที่/ช่วงเวลา → อ่านจาก title/note ที่ระบบ Check-in เขียนไว้)
  // title:  "[Check-in กิจกรรมคณะ] <ชื่อกิจกรรม> - <ช่วงที่ 1 (2026-11-13) | ทั้งกิจกรรม>"
  // note:   "บันทึก Check-in หน้างาน (...) โดยพี่จอม เมื่อวันที่ 2026-11-07 ถึง 2026-11-08 (09:00-16:00 น.)"
  function view(t) {
    const rawTitle = String(t.title || '');
    const note = String(t.note || '');
    const isCheckIn = t.source === 'STAFF_IMPORT' && /^\[Check-in[^\]]*\]/i.test(rawTitle);
    const isStudentUpload = !t.source || t.source === 'STUDENT_UPLOAD';

    let title = rawTitle;
    let session = '';
    if (isCheckIn) {
      title = rawTitle.replace(/^\[Check-in[^\]]*\]\s*/i, '');
      const sep = title.lastIndexOf(' - ');
      if (sep > 0) {
        session = title.slice(sep + 3).replace(/\s*\(\d{4}-\d{2}-\d{2}\)\s*$/, '').trim();
        title = title.slice(0, sep).trim();
      }
    }

    let dateText = t.activityDate ? formatRange(t.activityDate) : '';
    let timeText = '';
    const noteDate = note.match(/เมื่อวันที่\s+(\d{4}-\d{2}-\d{2})(?:\s*ถึง\s*(\d{4}-\d{2}-\d{2}))?(?:\s*\((\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*น\.\))?/);
    if (noteDate && !t.activityDate) {
      dateText = formatRange(noteDate[1], noteDate[2]);
      if (noteDate[3]) timeText = `${noteDate[3]}–${noteDate[4]} น.`;
    }
    if (!dateText) dateText = formatRange(t.createdAt);

    const subParts = [];
    if (isCheckIn) {
      if (session) subParts.push(session);
      if (timeText) subParts.push(timeText);
    } else if (isStudentUpload) {
      subParts.push(t.status === 'APPROVED' ? 'อัปโหลดโดยนิสิต · อาจารย์ประจำวิชาอนุมัติแล้ว' : t.status === 'REJECTED' ? 'อัปโหลดโดยนิสิต · ไม่ผ่านการตรวจ' : 'อัปโหลดโดยนิสิต · รออาจารย์ประจำวิชาตรวจ');
      if (String(t.organizer || '').trim()) subParts.push(`ผู้จัด: ${String(t.organizer).trim()}`);
      // วันที่ลงกิจกรรม: แสดงต่อท้ายในตาราง (ไม่มีคอลัมน์วันที่) · หน้ารายละเอียดมีแถวแยกแล้ว จึงไม่ใส่ใน detailSub
    } else {
      // BASE_IMPORT = ชั่วโมงพื้นฐานจากรายงานสรุปชั่วโมงกิจกรรม (src/utils/baseTrainingHours.ts)
      subParts.push(t.source === 'BASE_IMPORT' ? 'ชั่วโมงพื้นฐาน (รายงานกิจกรรม)' : t.source === 'ADMIN_IMPORT' ? 'อาจารย์ประจำวิชาเพิ่มให้' : 'นำเข้าโดยเจ้าหน้าที่คณะ');
      if (t.source === 'BASE_IMPORT' && t.academicYear) subParts.push(`ปีการศึกษา ${t.academicYear}`);
    }

    // หมายเหตุที่ระบบเขียนเอง (Check-in) ถูกแยกเป็นวันที่/เวลาแล้ว → แสดงเฉพาะหมายเหตุที่มีความหมายเพิ่ม
    const extraNote = isCheckIn ? '' : note.trim();
    const sourceKey = isCheckIn ? 'CHECKIN' : isStudentUpload ? 'UPLOAD' : 'IMPORT';
    const statusKey = t.status === 'APPROVED' ? 'APPROVED' : t.status === 'REJECTED' ? 'REJECTED' : 'PENDING';
    // รายการเก่าที่ยังไม่มีหน่วยงานผู้จัด/ลิงก์ (T-03)
    const missingEvidence = isStudentUpload && (!String(t.organizer || '').trim() || !isHttpLink(t.certificateLink));
    const detailSub = subParts.join(' · ');
    if (isStudentUpload && t.activityDate) subParts.push(`ลงกิจกรรม ${formatRange(t.activityDate)}`);
    return { title: title || '-', sub: subParts.join(' · '), detailSub, dateText: dateText || '-', extraNote, sourceKey, statusKey, isStudentUpload, missingEvidence };
  }

  /** URL รูปของ Certificate: รูปภาพใช้ตรง ๆ, PDF บน Cloudinary → .jpg (หน้าแรก), อื่น ๆ → '' (ใช้ PDF viewer) */
  function certImageUrl(url) {
    const u = String(url || '');
    if (!u) return '';
    if (/.pdf($|[?#])/i.test(u)) return u.includes('cloudinary.com') ? u.replace(/.pdf($|[?#])/i, '.jpg$1') : '';
    return u;
  }

  function typeBadge(t) {
    if (t.skillType === 'FACULTY_HARD') {
      return `<span class="trn-pill trn-pill--hard" style="background:#ECFDF5; color:#047857; border-color:#A7F3D0;">${esc(window.TrainingRules.label('FACULTY_HARD'))}</span>`;
    }
    return t.skillType === 'HARD'
      ? '<span class="trn-pill trn-pill--hard">Hard skill</span>'
      : '<span class="trn-pill trn-pill--soft">Soft skill</span>';
  }

  function sourceChip(t, v) {
    return v.sourceKey === 'CHECKIN'
      ? '<span class="trn-chip trn-chip--blue"><span class="material-icons">verified_user</span>Check-in</span>'
      : v.sourceKey === 'UPLOAD'
      ? '<span class="trn-chip trn-chip--amber"><span class="material-icons">upload_file</span>อัปโหลด Cert</span>'
      : `<span class="trn-chip trn-chip--slate"><span class="material-icons">domain</span>${t.source === 'BASE_IMPORT' ? 'ชั่วโมงพื้นฐาน' : t.source === 'ADMIN_IMPORT' ? 'อาจารย์เพิ่มให้' : 'นำเข้าโดยคณะ'}</span>`;
  }

  function statusBadge(v) {
    return v.statusKey === 'APPROVED'
      ? '<span class="trn-status trn-status--pass"><span class="material-icons">check</span>ผ่าน</span>'
      : v.statusKey === 'REJECTED'
      ? '<span class="trn-status trn-status--fail"><span class="material-icons">close</span>ไม่ผ่าน</span>'
      : '<span class="trn-status trn-status--wait"><span class="material-icons">schedule</span>รอตรวจ</span>';
  }

  /**
   * แถวตาราง (คอลัมน์เดียวกันทั้งฝั่งนิสิตและอาจารย์)
   * opts.actionsHtml: ปุ่มในคอลัมน์ "จัดการ" (ปุ่มดูรายละเอียดใส่ให้อยู่แล้ว ผ่าน opts.viewOnclick)
   * opts.statusPrefixHtml: ของที่วางหน้าป้ายสถานะ (เช่น checkbox ของอาจารย์ประจำวิชา)
   */
  function rowHtml(t, order, opts = {}) {
    const v = view(t);
    const noteTip = v.extraNote ? ` title="หมายเหตุ: ${esc(v.extraNote)}"` : '';
    const flags = [
      v.extraNote ? `<span class="trn-note-flag"${noteTip}><span class="material-icons">sticky_note_2</span>มีหมายเหตุ</span>` : '',
      v.missingEvidence ? '<span class="trn-note-flag" title="รายการเก่า: ยังไม่มีหน่วยงานผู้จัด/ลิงก์ — ต้องกรอกให้ครบเมื่อแก้ไข"><span class="material-icons">info</span>ยังไม่มีผู้จัด/ลิงก์</span>' : '',
    ].join('');
    const viewBtn = opts.viewOnclick
      ? `<button type="button" class="trn-icon-btn" title="ดูรายละเอียด" aria-label="ดูรายละเอียด" onclick="${opts.viewOnclick}"><span class="material-icons">visibility</span></button>`
      : '';
    return `
      <tr class="trn-row trn-row--${v.statusKey.toLowerCase()}">
        <td class="trn-col-no" data-label="ลำดับ">${order}</td>
        <td class="trn-col-title" data-label="ชื่อกิจกรรม">
          <div class="trn-title"${noteTip}>${esc(v.title)}</div>
          <div class="trn-sub">${esc(v.sub)}${flags}</div>
        </td>
        <td class="trn-col-type" data-label="ประเภท">${typeBadge(t)}</td>
        <td class="trn-col-hours" data-label="ชั่วโมง"><b>${Number(t.hours) || 0}</b> ชม.</td>
        <td class="trn-col-source" data-label="แหล่งที่มา"><div class="trn-source">${sourceChip(t, v)}</div></td>
        <td class="trn-col-status" data-label="สถานะ"><div style="display:inline-flex; align-items:center; gap:8px;">${opts.statusPrefixHtml || ''}${statusBadge(v)}</div></td>
        <td class="trn-col-actions" data-label="จัดการ">
          <div class="trn-actions">${viewBtn}${opts.actionsHtml || ''}</div>
        </td>
      </tr>`;
  }

  // ---------- หน้าต่างกลาง (สร้างครั้งเดียว ต่อท้าย body เพื่อไม่ให้ถูก overflow/transform ของ panel ตัด) ----------
  function getRoot() {
    let root = document.getElementById('trn-modal-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'trn-modal-root';
      root.className = 'trn-modal-backdrop';
      root.hidden = true;
      root.addEventListener('click', (e) => { if (e.target === root) close(); });
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const lightbox = document.getElementById('trn-lightbox');
        if (lightbox && !lightbox.hidden) { closeLightbox(); return; }
        if (!root.hidden) close();
      });
      document.body.appendChild(root);
    }
    return root;
  }

  function show(title, bodyHtml, footHtml) {
    const root = getRoot();
    root.innerHTML = `
      <div class="trn-modal" role="dialog" aria-modal="true" aria-labelledby="trn-modal-title">
        <div class="trn-modal-head">
          <h3 id="trn-modal-title">${title}</h3>
          <button type="button" class="trn-icon-btn" aria-label="ปิด" onclick="TrainingView.close()"><span class="material-icons">close</span></button>
        </div>
        <div class="trn-modal-body">${bodyHtml}</div>
        <div class="trn-modal-foot">${footHtml}</div>
      </div>`;
    root.hidden = false;
    document.body.classList.add('trn-modal-open');
  }

  function close() {
    closeLightbox();
    closeHooks.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    const root = document.getElementById('trn-modal-root');
    if (root) {
      root.hidden = true;
      root.innerHTML = '';
    }
    document.body.classList.remove('trn-modal-open');
  }

  /** ฟังก์ชันที่ต้องทำทุกครั้งที่ปิดหน้าต่าง (เช่น คืนหน่วยความจำของตัวอย่างไฟล์) */
  function onClose(fn) {
    if (typeof fn === 'function') closeHooks.push(fn);
  }

  // ---------- Lightbox: รูปใหญ่บนพื้นหลังสีเทาเข้ม กดพื้นหลัง / ปุ่มปิด / Esc เพื่อปิด ----------
  // src = รูปเดียว หรือหลายรูป (เช่น PDF หลายหน้า → เรียงลงมา เลื่อนดูได้)
  // ---------- Lightbox ดูรูปขนาดใหญ่ (Certificate / PDF ที่วาดเป็นรูป / ไฟล์ UP23) ----------
  // ซูมได้: ปุ่ม − / + / พอดีจอ · ดับเบิลคลิกที่รูป = ซูม 2 เท่า/กลับ · คีย์บอร์ด + − 0
  // opts.optionalPages = ไม่รู้จำนวนหน้าจริง (เช่น CV บน Cloudinary): หน้า 2 ขึ้นไปซ่อนไว้จนโหลดได้ โหลดไม่ได้ = ไม่มีหน้านั้น
  // opts.fileUrl = ไฟล์ต้นฉบับ แสดงเป็นลิงก์แทนเมื่อหน้าแรกโหลดไม่ขึ้น
  // opts.fitWidth = เปิดเต็มความกว้างแม้มีหน้าเดียว (เอกสารตัวหนังสือเยอะ เช่น UP23) · opts.label = ชื่อสำหรับโปรแกรมอ่านหน้าจอ
  const LB_ZOOMS = [1, 1.5, 2, 3, 4];
  let lbZoom = 1;
  let lbBaseWidth = 0;

  function lbImages() {
    const stage = document.querySelector('#trn-lightbox .trn-lightbox-stage');
    return stage ? Array.from(stage.querySelectorAll('img')) : [];
  }

  function applyLightboxZoom(z) {
    const box = document.getElementById('trn-lightbox');
    if (!box) return;
    const stage = box.querySelector('.trn-lightbox-stage');
    const imgs = lbImages();
    if (!stage || !imgs.length) return;
    if (z > 1 && lbZoom === 1) lbBaseWidth = imgs[0].getBoundingClientRect().width || lbBaseWidth;
    lbZoom = z;
    const zoomed = z > 1 && lbBaseWidth > 0;
    stage.style.width = zoomed ? '94vw' : 'min(1100px, 94vw)';
    stage.style.overflowX = zoomed ? 'auto' : 'hidden';
    // ซูมแล้วต้องชิดซ้ายจึงเลื่อนดูขอบซ้ายได้ (flex จัดกลาง + ล้นกรอบ = ขอบซ้ายหาย)
    stage.style.alignItems = zoomed ? 'flex-start' : 'center';
    imgs.forEach((img) => {
      if (zoomed) {
        img.style.width = `${Math.round(lbBaseWidth * z)}px`;
        img.style.maxWidth = 'none';
        img.style.maxHeight = 'none';
        img.style.height = 'auto';
        img.style.marginInline = 'auto';
      } else {
        img.setAttribute('style', img.dataset.baseStyle || '');
      }
    });
    const label = box.querySelector('[data-zoom-label]');
    if (label) label.textContent = `${Math.round(z * 100)}%`;
    box.querySelectorAll('[data-zoom]').forEach((b) => {
      const k = b.getAttribute('data-zoom');
      b.disabled = (k === 'out' || k === 'fit') ? z <= 1 : k === 'in' ? z >= LB_ZOOMS[LB_ZOOMS.length - 1] : false;
    });
  }

  function stepLightboxZoom(dir) {
    if (dir === 0) return applyLightboxZoom(1);
    const i = LB_ZOOMS.indexOf(lbZoom);
    const next = LB_ZOOMS[Math.max(0, Math.min(LB_ZOOMS.length - 1, (i < 0 ? 0 : i) + dir))];
    if (next !== lbZoom) applyLightboxZoom(next);
  }

  function openLightbox(src, opts) {
    const srcs = (Array.isArray(src) ? src : [src]).filter(Boolean);
    if (!srcs.length) return;
    const options = opts || {};
    getRoot(); // ตัวดักปุ่ม Esc อยู่ในหน้าต่างกลาง — หน้าที่เปิด lightbox อย่างเดียวก็ต้องปิดด้วย Esc ได้
    let box = document.getElementById('trn-lightbox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'trn-lightbox';
      box.className = 'trn-lightbox';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      const zBtn = (k, icon, title) => `<button type="button" data-zoom="${k}" title="${title}" aria-label="${title}" style="width:34px; height:34px; border:none; border-radius:50%; background:rgba(255,255,255,0.14); color:#fff; display:inline-flex; align-items:center; justify-content:center; cursor:pointer;"><span class="material-icons" style="font-size:20px;">${icon}</span></button>`;
      // ปุ่มปิดต้องอยู่บนสุด (เปิดเต็มความกว้าง/ซูมแล้ว รูปจะทับมุมขวาบน)
      box.innerHTML = '<button type="button" class="trn-lightbox-close" aria-label="ปิด" style="z-index:3; background:rgba(15,23,42,0.75);"><span class="material-icons">close</span></button>'
        + '<div class="trn-lightbox-stage" style="width:min(1100px, 94vw); max-height:94vh; overflow-x:hidden; overflow-y:auto; display:flex; flex-direction:column; align-items:center; gap:14px;"></div>'
        + `<div class="trn-lightbox-zoom" style="position:absolute; bottom:18px; left:50%; transform:translateX(-50%); display:flex; align-items:center; gap:6px; padding:6px 10px; border-radius:999px; background:rgba(15,23,42,0.82); box-shadow:0 6px 20px rgba(0,0,0,0.35); cursor:default; z-index:2;">
            ${zBtn('out', 'zoom_out', 'ย่อ (−)')}
            <span data-zoom-label style="min-width:46px; text-align:center; color:#fff; font-size:13px; font-weight:700;">100%</span>
            ${zBtn('in', 'zoom_in', 'ขยาย (+)')}
            ${zBtn('fit', 'fit_screen', 'พอดีจอ (0)')}
          </div>`;
      box.addEventListener('click', (e) => {
        const zoomBtn = e.target.closest('[data-zoom]');
        if (zoomBtn) {
          const k = zoomBtn.getAttribute('data-zoom');
          stepLightboxZoom(k === 'in' ? 1 : k === 'out' ? -1 : 0);
          return;
        }
        if (e.target.closest('.trn-lightbox-zoom')) return;
        if (e.target === box || e.target.classList.contains('trn-lightbox-stage') || e.target.closest('.trn-lightbox-close')) closeLightbox();
      });
      // ดับเบิลคลิกที่รูป: ซูม 2 เท่า ↔ พอดีจอ
      box.addEventListener('dblclick', (e) => {
        if (e.target.tagName === 'IMG') applyLightboxZoom(lbZoom > 1 ? 1 : 2);
      });
      document.addEventListener('keydown', (e) => {
        const lb = document.getElementById('trn-lightbox');
        if (!lb || lb.hidden) return;
        if (e.key === '+' || e.key === '=') { e.preventDefault(); stepLightboxZoom(1); }
        else if (e.key === '-' || e.key === '_') { e.preventDefault(); stepLightboxZoom(-1); }
        else if (e.key === '0') { e.preventDefault(); stepLightboxZoom(0); }
      });
      document.body.appendChild(box);
    }
    box.setAttribute('aria-label', options.label || 'รูป Certificate ขนาดใหญ่');
    const stage = box.querySelector('.trn-lightbox-stage');
    // หลายหน้า หรือ fitWidth: เต็มความกว้าง เลื่อนลงดูทีละหน้า · หน้าเดียว: ย่อให้พอดีจอ (ตาม CSS เดิม)
    const wide = srcs.length > 1 || Boolean(options.fitWidth);
    const multi = srcs.length > 1;
    stage.innerHTML = srcs.map((u, i) => {
      const style = `flex:none; max-width:100%;${wide ? ` ${options.fitWidth ? 'width:100%; ' : ''}height:auto; max-height:none;` : ''}`;
      return `<img src="${esc(u)}" alt="${esc(options.label || 'Certificate')}${multi ? ` หน้า ${i + 1}` : ''}" data-base-style="${esc(style)}" title="ดับเบิลคลิกเพื่อซูม" style="${style}"${options.optionalPages && i > 0 ? ' hidden' : ''} />`;
    }).join('');
    Array.from(stage.querySelectorAll('img')).forEach((img, i) => {
      if (i > 0 && options.optionalPages) {
        img.addEventListener('load', () => { img.hidden = false; });
        img.addEventListener('error', () => img.remove());
      } else if (i === 0 && options.fileUrl) {
        img.addEventListener('error', () => {
          stage.innerHTML = `<div style="padding:28px 32px; border-radius:12px; background:#fff; color:#334155; font-size:15px; text-align:center; cursor:default;">แสดงตัวอย่างไฟล์ไม่ได้<br /><a href="${esc(options.fileUrl)}" target="_blank" rel="noopener noreferrer" style="color:#4338CA; font-weight:700;">เปิดไฟล์ในแท็บใหม่</a></div>`;
        });
      }
    });
    lbZoom = 1;
    lbBaseWidth = 0;
    applyLightboxZoom(1);
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
    box.hidden = false;
  }

  function closeLightbox() {
    const box = document.getElementById('trn-lightbox');
    if (box) box.hidden = true;
  }

  // รูปโหลดไม่ขึ้น → เปลี่ยนเป็น PDF viewer (ถ้าเป็น PDF) หรือซ่อนกรอบ
  function previewFallback(imgEl) {
    const box = imgEl.closest('.trn-cert-preview');
    if (!box) return;
    const src = box.getAttribute('data-src') || '';
    if (/.pdf($|[?#])/i.test(src)) {
      box.innerHTML = '';
      const frame = document.createElement('iframe');
      frame.src = src;
      frame.title = 'ตัวอย่างไฟล์ Certificate';
      box.appendChild(frame);
    } else {
      box.style.display = 'none';
    }
  }

  // ---------- รายละเอียดการอบรม (รวมหมายเหตุยาว ๆ ที่ย้ายออกจากตาราง) ----------
  function detailBodyHtml(t) {
    const v = view(t);
    const row = (label, value) => `<div class="trn-detail-row"><div class="trn-detail-label">${label}</div><div class="trn-detail-value">${value}</div></div>`;
    const statusText = v.statusKey === 'APPROVED' ? 'ผ่าน' : v.statusKey === 'REJECTED' ? 'ไม่ผ่าน' : 'รอตรวจ';
    const sourceText = v.sourceKey === 'CHECKIN' ? 'Check-in หน้างาน' : v.sourceKey === 'UPLOAD' ? 'นิสิตอัปโหลด Certificate' : (t.source === 'BASE_IMPORT' ? 'ชั่วโมงพื้นฐาน (รายงานสรุปชั่วโมงกิจกรรม มหาวิทยาลัย / คณะ)' : t.source === 'ADMIN_IMPORT' ? 'อาจารย์ประจำวิชาเพิ่มให้' : 'นำเข้าโดยเจ้าหน้าที่คณะ');
    const certUrl = t.certificateFileUrl || '';
    const safeUrl = esc(certUrl);
    // แสดงเป็นรูป: PDF บน Cloudinary แปลงหน้าแรกเป็น .jpg (วิธีเดียวกับตัวอย่าง CV) → กดรูปเพื่อดูภาพใหญ่
    // ถ้าแปลงเป็นรูปไม่ได้ (ไม่ใช่ Cloudinary / โหลดรูปไม่ขึ้น) → แสดง PDF viewer แทน
    const certImg = certImageUrl(certUrl);
    const certPreview = !certUrl ? '' : `
      <div class="trn-cert">
        <div class="trn-cert-head">
          <span class="trn-detail-label">Certificate</span>
          <a class="trn-file-link" href="${safeUrl}" target="_blank" rel="noopener">เปิดไฟล์ Certificate<span class="material-icons">open_in_new</span></a>
        </div>
        <div class="trn-cert-preview" data-src="${safeUrl}">
          ${certImg
            ? `<button type="button" class="trn-cert-thumb" onclick="TrainingView.openLightbox(this.querySelector('img').src)" aria-label="ดูรูป Certificate ขนาดใหญ่">
                <img src="${esc(certImg)}" alt="ตัวอย่างไฟล์ Certificate" onerror="TrainingView.previewFallback(this)" />
                <span class="trn-cert-zoom"><span class="material-icons">zoom_in</span>คลิกเพื่อดูภาพใหญ่</span>
              </button>`
            : `<iframe src="${safeUrl}" title="ตัวอย่างไฟล์ Certificate" loading="lazy"></iframe>`}
        </div>
      </div>`;
    return `
      ${row('ชื่อกิจกรรม', esc(v.title))}
      ${v.detailSub ? row('ช่วง / เวลา', esc(v.detailSub)) : ''}
      ${row('ประเภท', esc(window.TrainingRules.label(t.skillType)))}
      ${row('ชั่วโมง', `${Number(t.hours) || 0} ชม.`)}
      ${row(t.activityDate ? 'วันที่ลงกิจกรรม' : 'วันที่', esc(v.dateText))}
      ${v.isStudentUpload && t.createdAt ? row('วันที่อัปโหลด', uploadedAtHtml(t.createdAt, t.activityDate)) : ''}
      ${row('แหล่งที่มา', sourceText)}
      ${row('สถานะ', statusText)}
      ${t.note ? row('หมายเหตุ', esc(t.note)) : ''}
      ${v.isStudentUpload || t.organizer ? row('หน่วยงานผู้จัด', esc(t.organizer || '-')) : ''}
      ${isHttpLink(t.certificateLink)
        ? row('ลิงก์ประชาสัมพันธ์ / ลงทะเบียน', `<a class="trn-file-link trn-cert-link" href="${esc(t.certificateLink)}" target="_blank" rel="noopener noreferrer">${esc(t.certificateLink)}<span class="material-icons">open_in_new</span></a>`)
        : (v.isStudentUpload ? row('ลิงก์ประชาสัมพันธ์ / ลงทะเบียน', '-') : '')}
      ${certPreview}`;
  }

  /**
   * เปิดหน้าต่างรายละเอียด
   * opts.extraBodyHtml: ต่อท้ายเนื้อหา (เช่น ช่องหมายเหตุของอาจารย์ประจำวิชา)
   * opts.footHtml: ปุ่มด้านล่าง (ค่าเริ่มต้น = ปุ่มปิด)
   */
  function openDetail(t, opts = {}) {
    show('รายละเอียดการอบรม',
      detailBodyHtml(t) + (opts.extraBodyHtml || ''),
      opts.footHtml || '<button type="button" class="trn-btn trn-btn--ghost" onclick="TrainingView.close()">ปิด</button>');
  }

  window.TrainingView = {
    esc, view, isHttpLink, certImageUrl, rowHtml, detailBodyHtml, openDetail,
    show, close, onClose, openLightbox, closeLightbox, previewFallback,
  };
  // ชื่อเดิมที่หน้าเว็บเรียกผ่าน onclick
  window.openCertificateLightbox = openLightbox;
  window.closeCertificateLightbox = closeLightbox;
  window.certificatePreviewFallback = previewFallback;
})();
