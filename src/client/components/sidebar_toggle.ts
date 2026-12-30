// sidebar_toggle.ts — แถบเมนูด้านซ้ายย่อ/ขยาย + ลากปรับความกว้าง (CSS: src/components/pages/sidebarStyles.ts · CR-046)
// ใช้ร่วม: หน้าเจ้าหน้าที่ / อาจารย์ประจำวิชา (#admin-layout) · อาจารย์ที่ปรึกษา (#advisor-layout) · หน้าแจ้งเตือน (#ntf-layout)
// - ติ่งวงกลมที่ขอบขวา (แสดงตลอด) กดย่อ/ขยาย · ย่อ = เหลือแถบไอคอน
// - ลากเส้นขอบขวาปรับความกว้าง MIN_WIDTH–MAX_WIDTH · ลากแคบกว่า COLLAPSE_BELOW = ย่อเป็นแถบไอคอน · ดับเบิลคลิกเส้นขอบ = ขนาดปกติ
//   เส้นขอบกดลูกศรซ้าย/ขวาได้ (คีย์บอร์ด)
// - ค่าเริ่มต้น = ขยาย ขนาดปกติ · จำค่าใน localStorage (ค่าเดียวทุกหน้า)
// layout ที่มี data-side-collapsible เริ่มทำงานเองตอนโหลดหน้า · แถบเมนูที่สร้างทีหลังให้เรียก window.SidebarToggle.init(layout)
(function () {
  const w = window as any;
  const KEY_COLLAPSED = 'ict.sidebarCollapsed';
  const KEY_WIDTH = 'ict.sidebarWidth';
  const MIN_WIDTH = 220;
  const MAX_WIDTH = 400;
  const COLLAPSE_BELOW = 150;
  const KEY_STEP = 20;
  const BRAND = '.admin-brand, .role-brand';
  const NAV_ITEMS = '.admin-workspace-nav > :is(button, a), .role-nav > :is(button, a)';

  function store(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (_) {
      /* โหมดส่วนตัวบางเบราว์เซอร์เขียนไม่ได้ — ใช้ได้เฉพาะหน้านี้ */
    }
  }

  function readStore(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  const clamp = (n: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(n)));

  function savedWidth(): number | null {
    const n = Number(readStore(KEY_WIDTH));
    return Number.isFinite(n) && n > 0 ? clamp(n) : null;
  }

  /** ป้ายตัวเลขบนเมนู = งานที่รอทำ · 0 = ไม่แสดง (สไตล์ .has-work ใน sidebarStyles.ts) */
  (window as any).setNavBadge = function (id: string, count: unknown, unit = 'รายการที่รอทำ') {
    const el = document.getElementById(id);
    if (!el) return;
    const n = Number(count) || 0;
    el.textContent = n ? String(n) : '';
    el.title = n ? `${n} ${unit}` : '';
    el.classList.toggle('has-work', n > 0);
  };

  function labelOf(item: Element): string {
    return (item.querySelector(':scope > span:nth-child(2)')?.textContent || '').trim();
  }

  function setWidth(layout: HTMLElement, width: number | null) {
    if (width === null) {
      layout.style.removeProperty('--side-w');
      layout.classList.remove('has-custom-width');
    } else {
      layout.style.setProperty('--side-w', `${width}px`);
      layout.classList.add('has-custom-width');
    }
  }

  function setCollapsed(layout: HTMLElement, collapsed: boolean) {
    layout.classList.toggle('is-collapsed', collapsed);
    const handle = layout.querySelector('.side-handle') as HTMLButtonElement | null;
    if (handle) {
      const label = collapsed ? 'ขยายแถบเมนู' : 'ย่อแถบเมนู';
      handle.setAttribute('aria-expanded', String(!collapsed));
      handle.setAttribute('aria-label', label);
      handle.title = label;
      const icon = handle.querySelector('.material-icons');
      if (icon) icon.textContent = collapsed ? 'chevron_right' : 'chevron_left';
    }
    // ย่อแล้วชื่อเมนูถูกซ่อน → ใส่ชื่อไว้ที่ title (ชี้แล้วเห็น) และ aria-label (โปรแกรมอ่านหน้าจอ)
    layout.querySelectorAll(NAV_ITEMS).forEach((item) => {
      const label = labelOf(item);
      if (collapsed && label) {
        item.setAttribute('title', label);
        item.setAttribute('aria-label', label);
      } else {
        item.removeAttribute('title');
        item.removeAttribute('aria-label');
      }
    });
    const resizer = layout.querySelector('.side-resizer');
    if (resizer) resizer.setAttribute('aria-valuenow', String(currentWidth(layout)));
  }

  /** ความกว้างปัจจุบันของแถบเมนู (CSS px — ไม่ขึ้นกับ zoom ของหน้า) */
  function currentWidth(layout: HTMLElement): number {
    const sidebar = layout.querySelector('aside') as HTMLElement | null;
    return sidebar ? sidebar.offsetWidth : 0;
  }

  function toggle(layout: HTMLElement) {
    const next = !layout.classList.contains('is-collapsed');
    store(KEY_COLLAPSED, next ? '1' : '0');
    setCollapsed(layout, next);
  }

  function resetSize(layout: HTMLElement) {
    store(KEY_WIDTH, null);
    store(KEY_COLLAPSED, '0');
    setWidth(layout, null);
    setCollapsed(layout, false);
  }

  function startDrag(layout: HTMLElement, resizer: HTMLElement, e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    const sidebar = layout.querySelector('aside') as HTMLElement | null;
    if (!sidebar) return;
    // clientX อยู่ในพิกัดหน้าจอ (หน้าเว็บตั้ง html { zoom: 0.8 }) → แปลงเป็น CSS px ด้วยอัตราส่วนนี้
    const ratio = sidebar.getBoundingClientRect().width / (sidebar.offsetWidth || 1) || 1;
    const startX = e.clientX;
    const startWidth = sidebar.offsetWidth;
    let width = startWidth;
    let collapsed = layout.classList.contains('is-collapsed');
    try {
      resizer.setPointerCapture(e.pointerId);
    } catch (_) {
      /* ไม่มี capture ก็ยังลากได้ เพราะฟัง pointermove ที่ window */
    }
    document.body.classList.add('side-resizing');

    const onMove = (ev: PointerEvent) => {
      width = startWidth + (ev.clientX - startX) / ratio;
      const shouldCollapse = width < COLLAPSE_BELOW;
      if (shouldCollapse !== collapsed) {
        collapsed = shouldCollapse;
        setCollapsed(layout, collapsed);
      }
      if (!collapsed) setWidth(layout, clamp(width));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.body.classList.remove('side-resizing');
      store(KEY_COLLAPSED, collapsed ? '1' : '0');
      // ย่อแล้วยังจำความกว้างเดิมไว้ (ขยายกลับมาเท่าเดิม) · ลากแค่คลิกเดียว (ไม่ขยับ) ไม่บันทึก
      if (!collapsed && Math.abs(width - startWidth) >= 1) store(KEY_WIDTH, String(clamp(width)));
      setCollapsed(layout, collapsed);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function onResizerKey(layout: HTMLElement, e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const collapsed = layout.classList.contains('is-collapsed');
    if (e.key === 'ArrowRight' && collapsed) {
      store(KEY_COLLAPSED, '0');
      setCollapsed(layout, false);
      return;
    }
    if (collapsed) return;
    const next = currentWidth(layout) + (e.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP);
    if (next < MIN_WIDTH) {
      store(KEY_COLLAPSED, '1');
      setCollapsed(layout, true);
      return;
    }
    const width = clamp(next);
    store(KEY_WIDTH, String(width));
    setWidth(layout, width);
    setCollapsed(layout, false);
  }

  function init(target: string | HTMLElement | null) {
    const layout = typeof target === 'string' ? document.getElementById(target) : target;
    if (!layout || layout.dataset.sideToggleReady === '1') return;
    const sidebar = layout.querySelector('aside') as HTMLElement | null;
    if (!sidebar || !layout.querySelector(BRAND)) return; // แถบเมนูยังไม่ถูกสร้าง (หน้าแจ้งเตือนสร้างหลังรู้บทบาท)
    layout.dataset.sideToggleReady = '1';

    const resizer = document.createElement('div');
    resizer.className = 'side-resizer';
    resizer.tabIndex = 0;
    resizer.setAttribute('role', 'separator');
    resizer.setAttribute('aria-orientation', 'vertical');
    resizer.setAttribute('aria-label', 'ปรับความกว้างแถบเมนู (ลาก หรือกดลูกศรซ้าย/ขวา · ดับเบิลคลิก = ขนาดปกติ)');
    resizer.setAttribute('aria-valuemin', String(MIN_WIDTH));
    resizer.setAttribute('aria-valuemax', String(MAX_WIDTH));
    resizer.title = 'ลากเพื่อปรับความกว้าง · ดับเบิลคลิก = ขนาดปกติ';
    if (sidebar.id) resizer.setAttribute('aria-controls', sidebar.id);
    resizer.addEventListener('pointerdown', (e) => startDrag(layout, resizer, e));
    resizer.addEventListener('dblclick', () => resetSize(layout));
    resizer.addEventListener('keydown', (e) => onResizerKey(layout, e));

    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'side-handle';
    handle.innerHTML = '<span class="material-icons" aria-hidden="true">chevron_left</span>';
    if (sidebar.id) handle.setAttribute('aria-controls', sidebar.id);
    handle.addEventListener('click', () => toggle(layout));

    sidebar.appendChild(resizer);
    sidebar.appendChild(handle);
    setWidth(layout, savedWidth());
    setCollapsed(layout, readStore(KEY_COLLAPSED) === '1');
  }

  function initAll() {
    document.querySelectorAll('[data-side-collapsible]').forEach((el) => init(el as HTMLElement));
  }

  w.SidebarToggle = {
    init,
    /** เมนูเปลี่ยน (เช่น ซ่อน/แสดงตามบทบาท) → ใส่ title ของโหมดย่อใหม่ */
    refresh(target: string | HTMLElement) {
      const layout = typeof target === 'string' ? document.getElementById(target) : target;
      if (layout && layout.dataset.sideToggleReady === '1') setCollapsed(layout, layout.classList.contains('is-collapsed'));
    },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
})();
