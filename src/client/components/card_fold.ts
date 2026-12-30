// card_fold.ts — ลูกศรย่อ/ขยายมุมขวาบนของการ์ด + แบ่งหน้าพร้อมเลขหน้า ใช้ร่วมทุกตารางในหน้าเจ้าหน้าที่/อาจารย์ประจำวิชา
// ปุ่ม: <button class="cf-toggle" data-fold="<key>"> เป็นลูกตัวสุดท้ายของ .card-header (สไตล์อยู่ใน AdminDashboardPage.tsx)
// - ตาราง: ขยาย = หน้าละ 10 · ย่อ = หน้าละ 3 → CardFold.slice() + CardFold.pager()
// - ทั้งการ์ด: ใส่ data-fold-card ที่ปุ่ม → พับ .card-body และส่วนที่มี data-fold-hide
// จำว่าย่อหรือขยายไว้ในเบราว์เซอร์ (localStorage) · ไม่ประกาศตัวแปรระดับบนสุด กันโหลดซ้ำแบบ SPA แล้ว error
(function () {
  const g = globalThis as any;
  const OPEN_SIZE = 10;
  const FOLDED_SIZE = 3;
  const STORE = 'ict:fold:';

  type State = { page: number; filterKey: string; rerender?: () => void };
  const states: Record<string, State> = {};
  const stateOf = (key: string): State => (states[key] ||= { page: 1, filterKey: '' });
  const buttonOf = (key: string) => document.querySelector(`.cf-toggle[data-fold="${key}"]`) as HTMLElement | null;

  /** เปิดอยู่ไหม: ที่จำไว้ → ค่าเริ่มต้นของการ์ด (data-fold-start="closed" = เริ่มแบบย่อ) */
  function isOpen(key: string): boolean {
    let saved: string | null = null;
    try { saved = localStorage.getItem(STORE + key); } catch { /* โหมดที่ปิดการเก็บข้อมูล */ }
    return saved === null ? buttonOf(key)?.dataset.foldStart !== 'closed' : saved === '1';
  }

  function sync(key: string) {
    const b = buttonOf(key);
    if (!b) return;
    const open = isOpen(key);
    const label = `${open ? 'ย่อ' : 'ขยาย'}${b.dataset.foldLabel || 'รายการ'}`;
    b.setAttribute('aria-expanded', String(open));
    b.setAttribute('aria-label', label);
    b.title = label;
    if (b.hasAttribute('data-fold-card')) b.closest('.card')?.classList.toggle('is-folded', !open);
  }

  /** เลขหน้าที่แสดง: หน้าแรก หน้าสุดท้าย และหน้าใกล้ ๆ · 0 = จุดไข่ปลา */
  function pageNumbers(page: number, total: number): number[] {
    const keep = new Set([1, total, page - 1, page, page + 1]);
    if (page <= 3) [2, 3, 4].forEach((n) => keep.add(n));
    if (page >= total - 2) [total - 1, total - 2, total - 3].forEach((n) => keep.add(n));
    const list = [...keep].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
    const out: number[] = [];
    for (const n of list) {
      const prev = out[out.length - 1];
      if (prev && n - prev === 2) out.push(n - 1); // ขาดหน้าเดียว แสดงเลขแทนจุด
      else if (prev && n - prev > 2) out.push(0);
      out.push(n);
    }
    return out;
  }

  /** ตัดรายการของหน้าปัจจุบัน · filterKey เปลี่ยน (ค้นหา/กรอง) = กลับหน้า 1 */
  function slice<T>(key: string, list: T[], filterKey = '') {
    const s = stateOf(key);
    if (s.filterKey !== filterKey) {
      s.filterKey = filterKey;
      s.page = 1;
    }
    const size = isOpen(key) ? OPEN_SIZE : FOLDED_SIZE;
    const totalPages = Math.max(1, Math.ceil(list.length / size));
    s.page = Math.max(1, Math.min(s.page, totalPages));
    const start = (s.page - 1) * size;
    sync(key);
    return { items: list.slice(start, start + size), start, size, page: s.page, totalPages, total: list.length };
  }

  /** ปุ่มแบ่งหน้า (ใช้ตรง ๆ ได้ถ้าเซิร์ฟเวอร์เป็นคนแบ่งหน้า) */
  function pageButtons(el: HTMLElement | null, info: string, page: number, totalPages: number, onPage: (n: number) => void) {
    if (!el) return;
    const btn = (n: number, label: string, off = false) => `<button type="button" class="cf-page" data-go="${n}"${off ? ' disabled' : ''}>${label}</button>`;
    el.classList.add('cf-pager');
    el.innerHTML = (info ? `<span>${info}</span>` : '') + (totalPages > 1
      ? `<nav aria-label="เลือกหน้า">${btn(page - 1, 'ก่อนหน้า', page <= 1)}${pageNumbers(page, totalPages)
          .map((n) => (n ? `<button type="button" class="cf-page cf-page--num" data-go="${n}"${n === page ? ' aria-current="page"' : ''} aria-label="หน้า ${n}">${n}</button>` : '<span aria-hidden="true">…</span>'))
          .join('')}${btn(page + 1, 'ถัดไป', page >= totalPages)}</nav>`
      : '');
    el.onclick = (e: any) => {
      const b = e.target.closest('[data-go]');
      if (b && !b.disabled && Number(b.dataset.go) !== page) onPage(Number(b.dataset.go));
    };
  }

  /** แถบแบ่งหน้าของตาราง: "แสดง 1-10 จาก 15 บริษัท" + เลขหน้า · topEl = เปลี่ยนหน้าแล้วเลื่อนกลับไปหัวรายการ */
  function pager(key: string, el: HTMLElement | null, p: { start: number; size: number; page: number; totalPages: number; total: number }, rerender: () => void, opts: { unit?: string; all?: number; topEl?: HTMLElement | null } = {}) {
    const s = stateOf(key);
    s.rerender = rerender;
    const more = opts.all !== undefined && opts.all !== p.total ? ` (ทั้งหมด ${opts.all})` : '';
    const info = p.total ? `แสดง ${p.start + 1}-${Math.min(p.start + p.size, p.total)} จาก ${p.total} ${opts.unit || 'รายการ'}${more}` : '';
    pageButtons(el, info, p.page, p.totalPages, (n) => {
      s.page = n;
      rerender();
      if (opts.topEl && opts.topEl.getBoundingClientRect().top < 0) opts.topEl.scrollIntoView({ block: 'start' });
    });
  }

  if (typeof document !== 'undefined' && !g.CardFold) {
    document.addEventListener('click', (e: any) => {
      const b = e.target.closest?.('.cf-toggle[data-fold]');
      if (!b) return;
      const key = b.dataset.fold;
      try { localStorage.setItem(STORE + key, isOpen(key) ? '0' : '1'); } catch { /* ไม่จำก็ได้ */ }
      stateOf(key).page = 1;
      sync(key);
      stateOf(key).rerender?.();
    });
  }

  g.CardFold = {
    isOpen, slice, pager, pageButtons, pageNumbers,
    /** ตั้งสถานะปุ่มทุกอันตอนเปิดหน้า (การ์ดที่พับทั้งใบต้องพับก่อนข้อมูลโหลดเสร็จ) */
    init: () => document.querySelectorAll<HTMLElement>('.cf-toggle[data-fold]').forEach((b) => sync(b.dataset.fold!)),
    toFirst: (key: string) => { stateOf(key).page = 1; },
  };
  if (typeof document !== 'undefined') g.CardFold.init();
})();
