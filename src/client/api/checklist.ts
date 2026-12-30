// @ts-nocheck
// checklist.js - หน้า Checklist บริษัทที่สนใจยื่นฝึกงาน (ยื่น Checklist ได้หลายบริษัท แต่ยื่นจริงได้ 1 บริษัท + Auto-suggest Master Data + ข้อมูลออกหนังสือราชการ + Archive)
// URL: /checklist (บริษัทล่าสุดที่ยังไม่ถูกปฏิเสธ) · /checklist?companyId=<id> (ดู/แก้บริษัทนั้น) · /checklist?new=1 (ยื่นบริษัทเพิ่ม)

let templateSections = [];
let companiesData = [];
let masterCompaniesList = [];
// ประกาศสหกิจที่เปิดรับ — รายชื่อบริษัทของ Checklist ประเภทสหกิจ (SCRUM-173: บริษัทสหกิจต้องมาจากประกาศเท่านั้น)
let coopPostingsList: any[] = [];
// รวมประกาศที่ปิดรับแล้วของ Checklist ที่ยื่นไว้ (ใช้ตอนเปิดดู/แก้ไข)
let coopPostingsAll: any[] = [];
// บริษัทในประกาศสหกิจทั้งหมด (รวมที่ปิดรับ) — ยื่นเป็นฝึกงานไม่ได้ (BR-74.1) · message = ข้อความจาก server
let coopLockedList: any[] = [];
let currentPlacementData = null;
let isDroppedStudent = false; // true = ล็อกแบบดูอย่างเดียว (ดรอป หรือ ยังไม่ไปฝึกงานรอบนี้)
// ยังไม่ไปฝึกงานรอบนี้ (BR-58) — ล็อกเหมือนดรอป แต่ข้อความต่างกัน
let isNotInterningStudent = false;
let notInterningReasonText = '';
// บริษัทที่อาจารย์ที่ปรึกษาอนุญาตให้แก้ไขข้อมูลบริษัท/ผู้ติดต่อ หลัง Checklist อนุมัติแล้ว
let infoEditUnlockedIds: number[] = [];
let wrongProvinceById: Record<string, string> = {}; // ที่ปรึกษาแจ้งว่าจังหวัดผิด (SCRUM-193)
// ยื่น Checklist ได้หลายบริษัท (src/utils/multiCompany.ts) — ข้อมูลจาก GET /api/student/companies
let canAddCompanyFlag = false;
let addCompanyBlockText = '';
let companiesCount = 0;
let allCompaniesList = [];
let lastCompData: any = {};
let checklistFormDirty = false; // แก้ฟอร์มแล้วยังไม่บันทึก (เตือนก่อนสลับบริษัท)

// ตำแหน่งงานมาตรฐาน จัดกลุ่มตามสายงาน — ต้นทาง: src/utils/jobPositions.ts (หน้าเพจฝังมาใน <script id="job-positions-data">)
const POSITION_GROUPS: Array<{ label: string; items: Array<{ name: string; keywords?: string }> }> = (() => {
  try {
    return JSON.parse(document.getElementById('job-positions-data')?.textContent || '[]');
  } catch (e) {
    return [];
  }
})();

const STANDARD_POSITIONS = POSITION_GROUPS.flatMap(g => g.items.map(i => i.name));

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ===== ปุ่ม "ดูแผนที่" ข้างช่องที่อยู่สถานประกอบการ =====
// ตรรกะที่อยู่/ลิงก์แผนที่อยู่ที่ src/client/components/company_map.ts (ใช้ร่วมกับ Dashboard)
function hasRealAddress(address) {
  return window.IctCompanyMap.hasRealAddress(address);
}

// มีพิกัด → ใช้ lat,lng / ไม่มีพิกัดแต่มีที่อยู่ → ค้นหาด้วยที่อยู่ / ไม่มีทั้งคู่ → ''
function buildCompanyMapUrl(address, lat, lng) {
  return window.IctCompanyMap.mapUrl(address, lat, lng);
}

// หมุดของ placement ใช้กับการ์ดนี้ได้เฉพาะเมื่อเป็นบริษัทเดียวกัน (การ์ดบริษัทใหม่ต้องไม่ได้หมุดของบริษัทเดิม)
function placementPinFor(comp, plc) {
  const norm = (v) => String(v || '').replace(/\s+/g, '').toLowerCase();
  const same = comp && comp.name && plc && norm(comp.name) === norm(plc.companyNameTh);
  return same ? { latitude: plc.latitude, longitude: plc.longitude } : { latitude: null, longitude: null };
}

// ฟอร์มแก้ไขได้ → ปุ่ม "ค้นหาบนแผนที่" (เปิดหน้าต่างค้นหา/ปักหมุด) / ฟอร์มล็อก → ปุ่ม "ดูแผนที่" (เปิด Google Maps)
// plc = { companyAddress, latitude, longitude }
function companyMapBtnHtml(index, plc, editable = false) {
  const lat = plc.latitude ?? plc.lat ?? '';
  const lng = plc.longitude ?? plc.lng ?? '';
  if (editable) {
    return `<button type="button" id="company-map-btn-${index}" class="addr-map-btn" data-mode="pick"
                aria-label="ค้นหาและปักหมุดบนแผนที่" title="ค้นหาสถานที่และปักหมุดบนแผนที่"
                data-lat="${escapeHtml(lat)}" data-lng="${escapeHtml(lng)}"
                onclick="window.openCompanyMapPicker(${index})">
                <span class="material-icons" aria-hidden="true">travel_explore</span><span class="addr-map-btn-text">ค้นหาบนแผนที่</span>
              </button>`;
  }
  // มีพิกัด → เปิดที่หมุดได้แม้ที่อยู่ยังเป็นค่ารอตรวจสอบ
  const url = buildCompanyMapUrl(plc.companyAddress, lat, lng);
  const state = url
    ? `href="${escapeHtml(url)}" title="เปิดแผนที่ในแท็บใหม่"`
    : 'aria-disabled="true" tabindex="-1" title="ยังไม่มีที่อยู่"';
  return `<a id="company-map-btn-${index}" class="addr-map-btn" target="_blank" rel="noopener noreferrer"
                aria-label="เปิดแผนที่" data-lat="${escapeHtml(lat)}" data-lng="${escapeHtml(lng)}" ${state}
                onclick="if (this.getAttribute('aria-disabled') === 'true') { event.preventDefault(); }">
                <span class="material-icons" aria-hidden="true">location_on</span><span class="addr-map-btn-text">ดูแผนที่</span>
              </a>`;
}

// บรรทัดสถานะหมุดใต้ช่องที่อยู่ (เฉพาะฟอร์มที่แก้ไขได้)
function companyMapPinHtml(index, plc) {
  return `<div id="company-map-pin-${index}" class="addr-map-pin">${pinStatusInner(index, plc.latitude, plc.longitude)}</div>`;
}

function pinStatusInner(index, lat, lng) {
  const c = window.IctCompanyMap.coords(lat, lng);
  if (!c) return '';
  const la = c.lat, ln = c.lng;
  return `<span class="material-icons" aria-hidden="true">push_pin</span>
    <span>ปักหมุดแล้ว (${la.toFixed(5)}, ${ln.toFixed(5)})</span>
    <a href="${escapeHtml(buildCompanyMapUrl('', la, ln))}" target="_blank" rel="noopener noreferrer">ดูใน Google Maps</a>
    <button type="button" onclick="window.clearCompanyPin(${index})">ล้างหมุด</button>`;
}

function setCompanyPin(index, lat, lng) {
  const btn = document.getElementById(`company-map-btn-${index}`);
  if (btn) {
    btn.dataset.lat = lat === null ? '' : String(lat);
    btn.dataset.lng = lng === null ? '' : String(lng);
  }
  const pin = document.getElementById(`company-map-pin-${index}`);
  if (pin) pin.innerHTML = pinStatusInner(index, lat, lng);
}

window.clearCompanyPin = function(index) {
  setCompanyPin(index, null, null);
};

// ที่อยู่/ชื่อบริษัทถูกแก้เอง → หมุดเดิมอาจไม่ตรงแล้ว ล้างหมุด (เฉพาะฟอร์มที่แก้ไขได้) ให้ปักใหม่จากแผนที่
function invalidateCompanyPin(index) {
  const btn = document.getElementById(`company-map-btn-${index}`);
  if (btn?.dataset.mode === 'pick' && getCompanyPin(index).latitude !== null) setCompanyPin(index, null, null);
}

window.onCompanyAddressInput = function(index) {
  invalidateCompanyPin(index);
  window.updateCompanyMapBtn(index);
};

// พิกัดที่ส่งไปบันทึก (null = ไม่ได้ปักหมุด)
function getCompanyPin(index) {
  const btn = document.getElementById(`company-map-btn-${index}`);
  const c = window.IctCompanyMap.coords(btn?.dataset.lat, btn?.dataset.lng);
  return c ? { latitude: c.lat, longitude: c.lng } : { latitude: null, longitude: null };
}

window.updateCompanyMapBtn = function(index) {
  const btn = document.getElementById(`company-map-btn-${index}`);
  const input = document.getElementById(`company-address-${index}`);
  if (!btn || !input || btn.dataset.mode === 'pick') return;
  const url = buildCompanyMapUrl(input.value, btn.dataset.lat, btn.dataset.lng);
  if (url) {
    btn.setAttribute('href', url);
    btn.removeAttribute('aria-disabled');
    btn.removeAttribute('tabindex');
    btn.title = 'เปิดแผนที่ในแท็บใหม่';
  } else {
    btn.removeAttribute('href');
    btn.setAttribute('aria-disabled', 'true');
    btn.setAttribute('tabindex', '-1');
    btn.title = 'ยังไม่มีที่อยู่';
  }
};

// ===== หน้าต่างค้นหาสถานที่ + ปักหมุด (Leaflet + OpenStreetMap / ค้นหาด้วย Nominatim) =====
// โหลดจาก cdnjs พร้อม SRI (integrity) — ถ้าไฟล์บน CDN ถูกแก้ browser จะไม่ยอมรัน
const LEAFLET_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
const LEAFLET_CSS_SRI = 'sha512-h9FcoyWjHcOcmEVkxOfTLnmZFWIH0iZhZT1H2TbOq55xssQGEJHEaIm+PgoUaZbRvQTNTluNOEfb1ZRy6D3BOw==';
const LEAFLET_JS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
const LEAFLET_JS_SRI = 'sha512-puJW3E/qXDqYp9IfhAI54BJEaWIfloJ7JWs7OeD5i6ruC9JZL1gERT1wjtwXFlh7CjE7ZJ+/vcRZRkIYIb6p4g==';
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const MAP_DEFAULT_CENTER = [13.7563, 100.5018]; // กรุงเทพฯ (กรณียังไม่มีหมุด)
let leafletLoading = null;
let mapPicker = null; // { seq, index, map, marker, results, picked: { lat, lng, address, province } }
let pickerSeq = 0;  // เลขรอบการเปิดหน้าต่าง → ทิ้งงาน async ของรอบที่ปิดไปแล้ว
let reverseSeq = 0; // เลขคำขอ reverse geocode ล่าสุด
let searchSeq = 0;  // เลขคำขอค้นหาล่าสุด

// หน้าต่างรอบนี้ยังเปิดอยู่หรือไม่ (กันผลลัพธ์ที่มาช้าจากรอบเก่า)
function isActivePicker(seq) {
  return Boolean(mapPicker) && mapPicker.seq === seq;
}

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletLoading) return leafletLoading;
  leafletLoading = new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = LEAFLET_CSS;
    css.integrity = LEAFLET_CSS_SRI;
    css.crossOrigin = 'anonymous';
    css.referrerPolicy = 'no-referrer';
    document.head.appendChild(css);
    const js = document.createElement('script');
    js.src = LEAFLET_JS;
    js.integrity = LEAFLET_JS_SRI;
    js.crossOrigin = 'anonymous';
    js.referrerPolicy = 'no-referrer';
    js.onload = () => resolve(window.L);
    js.onerror = () => { leafletLoading = null; reject(new Error('โหลดแผนที่ไม่สำเร็จ')); };
    document.head.appendChild(js);
  });
  return leafletLoading;
}

// ผล Nominatim → ที่อยู่ภาษาไทย + จังหวัด (ตัด "ประเทศไทย" และย้ายรหัสไปรษณีย์ไปท้าย)
function nominatimToAddress(item) {
  const a = item.address || {};
  let province = a.province || a.state || '';
  if (!province && /กรุงเทพ/.test(a.city || item.display_name || '')) province = 'กรุงเทพมหานคร';
  province = province.replace(/^จังหวัด\s*/, '').trim();
  const parts = String(item.display_name || '')
    .split(',')
    .map(p => p.trim())
    .filter(p => p && p !== 'ประเทศไทย' && p !== 'Thailand' && p !== a.postcode);
  let address = parts.join(' ');
  if (a.postcode) address += ' ' + a.postcode;
  return { address: address.trim(), province };
}

function mapPickerEl(id) {
  return document.getElementById(id);
}

function ensureMapPickerModal() {
  let modal = mapPickerEl('company-map-modal');
  // หน้าต่างที่ค้างจากสคริปต์เวอร์ชันเก่า (ไม่มีช่องลิงก์ Google Maps) → สร้างใหม่
  if (modal && modal.querySelector('#map-picker-gmaps-link')) return modal;
  if (modal) modal.remove();
  modal = document.createElement('div');
  modal.id = 'company-map-modal';
  modal.className = 'map-picker-overlay';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'map-picker-title');
  modal.innerHTML = `
    <div class="map-picker">
      <div class="map-picker-head">
        <span class="material-icons" aria-hidden="true">travel_explore</span>
        <h3 id="map-picker-title">ค้นหาและปักหมุดสถานประกอบการ</h3>
        <button type="button" class="map-picker-close" aria-label="ปิด" onclick="window.closeCompanyMapPicker()">
          <span class="material-icons" aria-hidden="true">close</span>
        </button>
      </div>
      <form class="map-picker-search" onsubmit="event.preventDefault(); window.searchCompanyMapPlace();">
        <input type="search" id="map-picker-query" class="input-field" placeholder="ชื่อสถานที่ / อาคาร / ที่อยู่ เช่น อาคารรัฐประศาสนภักดี" autocomplete="off" />
        <button type="submit" class="addr-map-btn" aria-label="ค้นหา"><span class="material-icons" aria-hidden="true">search</span><span class="addr-map-btn-text">ค้นหา</span></button>
      </form>
      <div id="map-picker-results" class="map-picker-results" role="listbox" hidden></div>
      <form class="map-picker-gmaps" onsubmit="event.preventDefault(); window.applyGoogleMapsLink();">
        <label for="map-picker-gmaps-link">
          <span class="material-icons" aria-hidden="true">add_location_alt</span>
          บริษัทมีหลายสาขา? วางลิงก์ Google Maps หรือพิกัดของสาขาที่ไปฝึก
        </label>
        <div class="map-picker-gmaps-row">
          <input type="text" id="map-picker-gmaps-link" class="input-field" placeholder="เช่น https://maps.app.goo.gl/... หรือ 13.7563, 100.5018" autocomplete="off" />
          <button type="submit" id="map-picker-gmaps-btn" class="addr-map-btn"><span class="material-icons" aria-hidden="true">push_pin</span><span class="addr-map-btn-text">ปักหมุด</span></button>
          <a class="map-picker-gmaps-open" id="map-picker-gmaps-open" href="https://www.google.com/maps" target="_blank" rel="noopener noreferrer" title="เปิด Google Maps เพื่อหาตำแหน่ง">
            <span class="material-icons" aria-hidden="true">open_in_new</span>Google Maps
          </a>
        </div>
        <small>ใน Google Maps: กด "แชร์" แล้วคัดลอกลิงก์ หรือคลิกขวาที่ตำแหน่งบริษัทแล้วกดตัวเลขพิกัดเพื่อคัดลอก</small>
        <div id="map-picker-gmaps-msg" class="map-picker-gmaps-msg" role="status"></div>
      </form>
      <div id="map-picker-map" class="map-picker-map"></div>
      <div class="map-picker-hint">คลิกบนแผนที่ หรือลากหมุด เพื่อปรับตำแหน่งให้ตรงกับสถานประกอบการ</div>
      <div id="map-picker-selected" class="map-picker-selected">ยังไม่ได้เลือกตำแหน่ง</div>
      <div class="map-picker-foot">
        <button type="button" class="map-picker-cancel" onclick="window.closeCompanyMapPicker()">ยกเลิก</button>
        <button type="button" id="map-picker-confirm" class="addr-map-btn" disabled onclick="window.confirmCompanyMapPicker()">
          <span class="material-icons" aria-hidden="true">check</span><span>ใช้ตำแหน่งนี้</span>
        </button>
      </div>
    </div>`;
  modal.addEventListener('click', (e) => { if (e.target === modal) window.closeCompanyMapPicker(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('is-open')) window.closeCompanyMapPicker();
  });
  document.body.appendChild(modal);
  return modal;
}

function renderPickedInfo(html, loading = false) {
  const box = mapPickerEl('map-picker-selected');
  if (box) box.innerHTML = loading
    ? '<span class="material-icons map-picker-spin" aria-hidden="true">autorenew</span> กำลังค้นหาที่อยู่...'
    : html;
  const ok = mapPickerEl('map-picker-confirm');
  if (ok) ok.disabled = loading || !mapPicker?.picked;
}

function showPicked() {
  const p = mapPicker?.picked;
  if (!p) return renderPickedInfo('ยังไม่ได้เลือกตำแหน่ง');
  renderPickedInfo(`
    <div><b>ที่อยู่:</b> ${p.address ? escapeHtml(p.address) : '<span style="color:#B45309;">ไม่พบที่อยู่ของจุดนี้ — กด "ใช้ตำแหน่งนี้" แล้วกรอกที่อยู่เองในช่องที่อยู่</span>'}</div>
    <div><b>จังหวัด:</b> ${p.province ? escapeHtml(p.province) : '-'} · <b>พิกัด:</b> ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}</div>`);
}

function placePickerMarker(lat, lng, zoom) {
  const L = window.L;
  if (!mapPicker) return;
  if (!mapPicker.marker) {
    mapPicker.marker = L.marker([lat, lng], { draggable: true }).addTo(mapPicker.map);
    mapPicker.marker.on('dragend', () => {
      const p = mapPicker.marker.getLatLng();
      reverseGeocodePick(p.lat, p.lng);
    });
  } else {
    mapPicker.marker.setLatLng([lat, lng]);
  }
  mapPicker.map.setView([lat, lng], zoom || Math.max(mapPicker.map.getZoom(), 16));
}

async function reverseGeocodePick(lat, lng) {
  if (!mapPicker) return;
  const seq = ++reverseSeq;
  mapPicker.picked = null;
  renderPickedInfo('', true);
  let info = { address: '', province: '' };
  try {
    const res = await fetch(`${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&accept-language=th&lat=${lat}&lon=${lng}`);
    const item = await res.json();
    if (item && !item.error) info = nominatimToAddress(item);
  } catch (err) {
    console.error('reverse geocode failed:', err);
  }
  if (seq !== reverseSeq || !mapPicker) return;
  mapPicker.picked = { lat, lng, ...info };
  showPicked();
}

window.openCompanyMapPicker = async function(index) {
  const modal = ensureMapPickerModal();
  modal.classList.add('is-open');
  document.body.style.overflow = 'hidden';
  const addr = document.getElementById(`company-address-${index}`)?.value || '';
  const name = document.querySelectorAll('.company-name-input')[index]?.value || '';
  const q = mapPickerEl('map-picker-query');
  q.value = hasRealAddress(addr) ? addr : name;
  // ช่องลิงก์ Google Maps: ล้างค่ารอบก่อน + ปุ่ม "Google Maps" เปิดค้นหาชื่อบริษัทให้เลย
  const gmapsInput = mapPickerEl('map-picker-gmaps-link');
  const gmapsMsg = mapPickerEl('map-picker-gmaps-msg');
  const gmapsOpen = mapPickerEl('map-picker-gmaps-open');
  if (gmapsInput) gmapsInput.value = '';
  if (gmapsMsg) gmapsMsg.textContent = '';
  if (gmapsOpen) gmapsOpen.href = window.IctCompanyMap.mapUrl(addr, null, null, name) || 'https://www.google.com/maps';
  mapPickerEl('map-picker-results').hidden = true;
  mapPickerEl('map-picker-results').innerHTML = '';
  if (mapPicker?.map) mapPicker.map.remove(); // กันเปิดซ้อนโดยไม่ได้ปิด
  const seq = ++pickerSeq;
  mapPicker = { seq, index, map: null, marker: null, results: [], picked: null };
  renderPickedInfo('ยังไม่ได้เลือกตำแหน่ง');

  let L;
  try {
    L = await loadLeaflet();
  } catch (err) {
    if (isActivePicker(seq)) renderPickedInfo('<span style="color:#DC2626;">โหลดแผนที่ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่</span>');
    return;
  }
  // ระหว่างรอโหลด หน้าต่างถูกปิด/เปิดใหม่ → ให้รอบล่าสุดเป็นคนสร้างแผนที่ (กัน "Map container is already initialized")
  if (!isActivePicker(seq)) return;
  const map = L.map('map-picker-map').setView(MAP_DEFAULT_CENTER, 11);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
  }).addTo(map);
  mapPicker.map = map;
  map.on('click', (e) => {
    placePickerMarker(e.latlng.lat, e.latlng.lng);
    reverseGeocodePick(e.latlng.lat, e.latlng.lng);
  });
  setTimeout(() => map.invalidateSize(), 50);

  // มีหมุดเดิม → แสดงหมุดเดิมพร้อมที่อยู่ในฟอร์ม
  const cur = getCompanyPin(index);
  if (cur.latitude !== null) {
    placePickerMarker(cur.latitude, cur.longitude, 17);
    const prov = document.getElementById(`company-province-${index}`)?.value || '';
    mapPicker.picked = { lat: cur.latitude, lng: cur.longitude, address: hasRealAddress(addr) ? addr : '', province: prov };
    showPicked();
  }
  q.focus();
};

window.closeCompanyMapPicker = function() {
  const modal = mapPickerEl('company-map-modal');
  if (modal) modal.classList.remove('is-open');
  document.body.style.overflow = '';
  if (mapPicker?.map) mapPicker.map.remove();
  mapPicker = null;
  reverseSeq++;
  searchSeq++;
};

window.searchCompanyMapPlace = async function() {
  const q = (mapPickerEl('map-picker-query').value || '').trim();
  const list = mapPickerEl('map-picker-results');
  if (!q || !mapPicker?.map) return;
  const pSeq = mapPicker.seq;
  const sSeq = ++searchSeq;
  const isCurrent = () => isActivePicker(pSeq) && sSeq === searchSeq; // ทิ้งผลของคำค้นเก่า/หน้าต่างรอบเก่า
  list.hidden = false;
  list.innerHTML = '<div class="map-picker-empty">กำลังค้นหา...</div>';
  try {
    const res = await fetch(`${NOMINATIM}/search?format=jsonv2&addressdetails=1&accept-language=th&countrycodes=th&limit=6&q=${encodeURIComponent(q)}`);
    const items = await res.json();
    if (!isCurrent()) return;
    if (!Array.isArray(items) || items.length === 0) {
      list.innerHTML = '<div class="map-picker-empty">ไม่พบสถานที่ ลองพิมพ์ชื่ออาคาร ถนน หรืออำเภอ หรือคลิกปักหมุดบนแผนที่เอง</div>';
      return;
    }
    mapPicker.results = items;
    list.innerHTML = items.map((it, i) => {
      const info = nominatimToAddress(it);
      return `<button type="button" role="option" class="map-picker-result" onclick="window.pickCompanyMapResult(${i})">
        <span class="material-icons" aria-hidden="true">place</span>
        <span class="map-picker-result-text"><b>${escapeHtml(it.name || info.address)}</b><small>${escapeHtml(info.address)}</small></span>
      </button>`;
    }).join('');
  } catch (err) {
    if (isCurrent()) list.innerHTML = '<div class="map-picker-empty" style="color:#DC2626;">ค้นหาไม่สำเร็จ กรุณาลองใหม่</div>';
  }
};

window.pickCompanyMapResult = function(i) {
  const it = mapPicker?.results?.[i];
  if (!it) return;
  const lat = parseFloat(it.lat), lng = parseFloat(it.lon);
  mapPickerEl('map-picker-results').hidden = true;
  placePickerMarker(lat, lng, 17);
  reverseSeq++;
  mapPicker.picked = { lat, lng, ...nominatimToAddress(it) };
  showPicked();
};

// ลิงก์ Google Maps / พิกัด → ให้ server แปลงเป็น lat,lng (รองรับลิงก์ย่อ maps.app.goo.gl) แล้วปักหมุด + หาที่อยู่
window.applyGoogleMapsLink = async function() {
  const input = mapPickerEl('map-picker-gmaps-link');
  const msg = mapPickerEl('map-picker-gmaps-msg');
  const btn = mapPickerEl('map-picker-gmaps-btn');
  const link = (input?.value || '').trim();
  if (!link || !mapPicker?.map) return;
  const pSeq = mapPicker.seq;
  const setMsg = (text, isError) => {
    if (!msg) return;
    msg.textContent = text;
    msg.classList.toggle('is-error', Boolean(isError));
  };
  setMsg('กำลังอ่านพิกัดจากลิงก์...', false);
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/student/map-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link }),
    });
    const data = await res.json();
    if (!isActivePicker(pSeq)) return;
    if (!data.success) {
      setMsg(data.message || 'ไม่พบพิกัดในลิงก์นี้', true);
      return;
    }
    mapPickerEl('map-picker-results').hidden = true;
    placePickerMarker(data.lat, data.lng, 17);
    reverseGeocodePick(data.lat, data.lng);
    setMsg(`ปักหมุดจาก Google Maps แล้ว (${Number(data.lat).toFixed(5)}, ${Number(data.lng).toFixed(5)}) — ตรวจที่อยู่ด้านล่างก่อนกด "ใช้ตำแหน่งนี้"`, false);
  } catch (err) {
    if (isActivePicker(pSeq)) setMsg('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่', true);
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.confirmCompanyMapPicker = function() {
  const p = mapPicker?.picked;
  if (!p) return;
  const index = mapPicker.index;
  const addrInput = document.getElementById(`company-address-${index}`);
  const provInput = document.getElementById(`company-province-${index}`);
  // ที่อยู่/จังหวัดที่ล็อกตามประกาศสหกิจ: เก็บหมุดอย่างเดียว ไม่เขียนทับ
  const addrLocked = Boolean(addrInput?.dataset.coopLocked);
  const provLocked = cardProgramType(index) === 'COOP' && Boolean(cardCoopPosting(index)?.province);
  if (addrInput && !addrLocked) {
    // ไม่พบที่อยู่ของจุดที่ปัก → ล้างที่อยู่เดิม (ซึ่งไม่ตรงกับหมุด) แล้วให้นิสิตกรอกเอง
    addrInput.value = p.address || '';
    if (!p.address) addrInput.placeholder = 'ไม่พบที่อยู่ของจุดที่ปักหมุด กรุณากรอกที่อยู่สถานประกอบการเอง';
  }
  if (provInput && p.province && !provLocked) provInput.value = p.province;
  setCompanyPin(index, p.lat, p.lng);
  window.closeCompanyMapPicker();
  if (addrInput && !addrLocked && !p.address) addrInput.focus();
};

// =====================================================================
// โหมดเจ้าหน้าที่กรอกแทนนิสิต (SCRUM-189): /checklist?fill=<studentId> — มาจากหน้าต่าง "กรอกแทนนิสิต" (components/staff_fill.js)
// ฟอร์มและกติกาเดียวกับนิสิต ต่างที่ API ปลายทาง + ต้องมีเหตุผลที่กรอกไว้ก่อน · เปิดลิงก์ตรงโดยไม่มีเหตุผล = พากลับหน้านิสิต
// =====================================================================
const STAFF_FILL = (() => {
  const id = Number(new URLSearchParams(window.location.search).get('fill')) || 0;
  if (!id) return null;
  try {
    const saved = JSON.parse(sessionStorage.getItem('ict:staff-fill') || 'null');
    if (saved && saved.student && saved.student.id === id && saved.meta) return { id, student: saved.student, meta: saved.meta };
  } catch (_) { /* ข้อมูลเสีย = ให้เริ่มใหม่ */ }
  window.location.replace(`/admin-student-detail?id=${id}`);
  return null;
})();
const CHECKLIST_API = STAFF_FILL ? `/api/admin/super-admin/on-behalf/${STAFF_FILL.id}` : '/api/student';

function showStaffFillBanner() {
  const main = document.querySelector('main.main-content');
  if (!main || document.getElementById('staff-fill-banner')) return;
  const box = document.createElement('div');
  box.id = 'staff-fill-banner';
  box.style.cssText = 'display:flex; align-items:flex-start; gap:12px; flex-wrap:wrap; margin-bottom:16px; padding:14px 18px; background:#FFFBEB; border:1px solid #FCD34D; border-radius:14px; color:#78350F; font-size:14px; line-height:1.6;';
  const s = STAFF_FILL.student;
  box.innerHTML = `<span class="material-icons" aria-hidden="true">edit_note</span>
    <div style="flex:1 1 260px; min-width:0;"><b>กำลังกรอกแทน ${escapeHtml(s.nameTh)} (${escapeHtml(s.studentCode)})</b><br>เหตุผล: ${escapeHtml(STAFF_FILL.meta.reason)}</div>
    <a href="/admin-student-detail?id=${STAFF_FILL.id}" style="color:#92400E; font-weight:700;">ยกเลิก กลับหน้านิสิต</a>`;
  main.prepend(box);
}

async function loadData() {
  try {
    if (STAFF_FILL) showStaffFillBanner();
    const skip = Promise.resolve({ json: async () => ({ success: true }) }); // ชั่วโมง/CV ไม่ใช้ในโหมดกรอกแทน
    const [trainRes, cvRes, profRes] = await Promise.all([
      STAFF_FILL ? skip : fetch('/api/student/trainings'),
      STAFF_FILL ? skip : fetch('/api/student/cv'),
      fetch(`${CHECKLIST_API}/profile`)
    ]);
    const trainData = await trainRes.json();
    const cvData = await cvRes.json();
    const profData = await profRes.json();

    const profStudent = profData.student || null;
    isNotInterningStudent = Boolean(profStudent && profStudent.notInterning && !profStudent.isDropped);
    notInterningReasonText = (profStudent && profStudent.notInterningReason) || '';
    isDroppedStudent = Boolean(profStudent && (profStudent.isDropped || profStudent.notInterning));

    // CV และชั่วโมงอบรมไม่ล็อกหน้าสถานประกอบการ (CV: ผู้ใช้ 22 ธ.ค. 2569 · ชั่วโมง: มติ 2 ธ.ค. 2569)
    void cvData;

    const [tplRes, compRes] = await Promise.all([
      fetch(`${CHECKLIST_API}/checklist-template`),
      fetch(`${CHECKLIST_API}/companies`)
    ]);

    const tplData = await tplRes.json();
    const compData = await compRes.json();

    if (tplData.success) {
      templateSections = tplData.sections;
    }

    currentPlacementData = compData.placement || null;
    canAddCompanyFlag = Boolean(compData.canAddCompany);
    addCompanyBlockText = compData.addCompanyBlockReason || '';
    infoEditUnlockedIds = Array.isArray(compData.infoEditUnlockedCompanyIds) ? compData.infoEditUnlockedCompanyIds : [];
    wrongProvinceById = compData.wrongProvinceByCompanyId || {};
    renderInternshipWindowBox(compData);

    // เติมข้อมูล Auto-suggest รายชื่อบริษัทจากฐานข้อมูลกลาง (Master Data)
    masterCompaniesList = compData.masterCompanies || [];
    coopPostingsAll = Array.isArray(compData.coopPostings) ? compData.coopPostings : [];
    coopPostingsList = coopPostingsAll.filter((p) => p.isOpen);
    coopLockedList = Array.isArray(compData.coopLockedCompanies) ? compData.coopLockedCompanies : [];
    // รายชื่อแสดงใน dropdown ของช่องชื่อบริษัท (renderCompanyNameOptions) — ชื่อ + จังหวัด/ที่อยู่ แยกสาขาได้ (SCRUM-164)

    // แสดงประวัติ Archive (ถ้ามี)
    const archivedList = compData.archivedCompanies || [];
    const archiveBox = document.getElementById('archived-companies-box');
    const archiveListEl = document.getElementById('archived-companies-list');
    if (archiveBox && archiveListEl && archivedList.length > 0) {
      archiveBox.style.display = 'block';
      archiveListEl.innerHTML = archivedList.map((a, idx) => `
        <div style="background:white; border:1px solid #E2E8F0; border-radius:12px; padding:12px 16px; margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div>
              <span style="font-weight:800; color:#1E1B4B; font-size:13.5px;">รอบที่ ${idx + 1}: ${escapeHtml(a.companyName)}</span>
              <span style="font-size:12px; color:#475569; margin-left:8px;">ตำแหน่ง: ${escapeHtml(a.position || 'นิสิตฝึกงาน')}</span>
              <span style="background:#FEE2E2; color:#991B1B; font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; margin-left:8px;">
                ${a.reason === 'COMPANY_REJECTED' ? '✗ สถานประกอบการปฏิเสธ' : a.reason === 'NO_RESPONSE' ? 'บริษัทไม่ตอบ' : a.reason === 'CANCELLED' ? '✗ ปิดคำขอ (เลือกยื่นบริษัทอื่น)' : '✗ อาจารย์ที่ปรึกษาไม่อนุมัติ'}
              </span>
              <div style="font-size:12px; color:#64748B; margin-top:3px;">
                เหตุผล: ${escapeHtml(a.note || '-')}
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:11.5px; color:#94A3B8;">${new Date(a.archivedAt).toLocaleDateString('th-TH')}</span>
              ${Array.isArray(a.answers) && a.answers.length > 0 ? `
                <button type="button" onclick="window.toggleArchivedAnswers(${idx})" style="background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE; padding:3px 9px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer;">
                  👁️ ดูคำตอบเดิม (${a.answers.length} ข้อ)
                </button>
              ` : ''}
            </div>
          </div>
          ${Array.isArray(a.answers) && a.answers.length > 0 ? `
            <div id="archived-answers-${idx}" style="display:none; margin-top:10px; border-top:1px dashed #CBD5E1; padding-top:10px; font-size:12px;">
              <div style="font-weight:700; color:#334155; margin-bottom:6px;">รายการ Checklist ที่เคยตอบไว้ในรอบนี้:</div>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:6px;">
                ${a.answers.map(ans => `
                  <div style="display:flex; align-items:flex-start; gap:6px; color:#334155; background:#F8FAFC; padding:5px 8px; border-radius:6px;">
                    <span>${ans.checked ? '☑️' : '⬜'}</span>
                    <span style="flex:1;">${escapeHtml(ans.description)} ${ans.detail ? `<span style="color:#2563EB;">(${escapeHtml(ans.detail)})</span>` : ''}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      `).join('');
    }

    const container = document.getElementById('companies-container');
    container.innerHTML = '';

    if (isDroppedStudent) {
      let banner = document.getElementById('dropped-checklist-banner');
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'dropped-checklist-banner';
        banner.className = 'mb-6 bg-red-50 border-l-4 border-red-500 p-4 rounded-r-xl shadow-sm';
        if (isNotInterningStudent) {
          // ยังไม่ไปฝึกงานรอบนี้ (BR-58) — สีส้ม (inline style: class Tailwind ที่ไม่เคยใช้จะไม่ถูก build)
          const reason = String(notInterningReasonText || '-').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
          banner.className = 'mb-6 p-4 rounded-r-xl shadow-sm';
          banner.style.cssText = 'background:#FFF7ED; border-left:4px solid #EA580C;';
          banner.innerHTML = `
            <div class="flex items-center gap-3">
              <span class="material-icons text-3xl" style="color:#EA580C;">event_busy</span>
              <div>
                <h4 class="text-sm font-bold" style="color:#9A3412;">โหมดดูข้อมูลเท่านั้น: อาจารย์ประจำวิชาตั้งสถานะ "ยังไม่ไปฝึกงาน" ในรอบนี้</h4>
                <p class="text-xs mt-0.5" style="color:#9A3412;">เหตุผล: ${reason} — ยื่นสถานประกอบการไม่ได้ในรอบนี้ (ยังสะสมชั่วโมงอบรมและแก้ CV ได้) หากไม่ถูกต้องกรุณาติดต่ออาจารย์ประจำวิชา</p>
              </div>
            </div>
          `;
        } else {
          banner.innerHTML = `
            <div class="flex items-center gap-3">
              <span class="material-icons text-red-500 text-3xl">lock</span>
              <div>
                <h4 class="text-sm font-bold text-red-800">โหมดดูข้อมูลเท่านั้น (View-only): บัญชีของคุณอยู่ในสถานะดรอป</h4>
                <p class="text-xs text-red-700 mt-0.5">คุณสามารถดูข้อมูล Checklist บริษัทเดิมที่เคยบันทึกไว้ได้ แต่ไม่สามารถเพิ่ม ลบ หรือแก้ไขข้อมูลได้</p>
              </div>
            </div>
          `;
        }
        if (container && container.parentElement) {
          container.parentElement.insertBefore(banner, container);
        }
      }
      const addBtn = document.getElementById('add-company-btn');
      if (addBtn) addBtn.style.display = 'none';

      const saveBtn = document.getElementById('save-all-btn');
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.style.opacity = '0.55';
        saveBtn.style.cursor = 'not-allowed';
        saveBtn.innerHTML = isNotInterningStudent
          ? '<span class="material-icons text-2xl">lock</span> <span>ยังไม่ไปฝึกงานรอบนี้ (ปิดการยื่น)</span>'
          : '<span class="material-icons text-2xl">lock</span> <span>บัญชีถูกดรอป (ปิดการแก้ไขข้อมูล)</span>';
      }
    }

    const allCompanies = compData.success && Array.isArray(compData.companies) ? compData.companies : [];
    companiesCount = allCompanies.length;
    const params = new URLSearchParams(window.location.search);
    const wantNew = (params.get('new') === '1' || Boolean(STAFF_FILL)) && !isDroppedStudent; // กรอกแทน = ยื่นใบใหม่เสมอ
    const wantId = Number(params.get('companyId')) || 0;
    // ยื่นบริษัทเพิ่มไม่ได้ → แจ้งเหตุผลแล้วแสดงบริษัทเดิม
    if (wantNew && allCompanies.length > 0 && !canAddCompanyFlag) {
      alert('⚠️ ' + (addCompanyBlockText || 'ยังยื่น Checklist บริษัทเพิ่มไม่ได้'));
    }
    allCompaniesList = allCompanies;
    lastCompData = compData;
    // บริษัทที่แสดง: ?companyId → บริษัทนั้น / ไม่ระบุ → บริษัทล่าสุดที่ยังไม่ถูกปฏิเสธ (ไม่มี → ล่าสุด)
    showChecklistCompany(wantNew && canAddCompanyFlag ? 'new' : wantId);
    // ยังไม่มี Checklist และยื่นใบแรกไม่ได้ (เช่น ติดวิชาใน UP23 รออาจารย์ที่ปรึกษา) → แจ้งเหตุผลและปิดปุ่มยื่น ไม่ให้กรอกแล้วเสียเปล่า
    if (allCompanies.length === 0 && !canAddCompanyFlag && addCompanyBlockText && !isDroppedStudent) {
      showFirstChecklistBlocked(addCompanyBlockText);
    }
  } catch (err) {
    console.error('Error loading checklist data:', err);
    document.getElementById('companies-container').innerHTML = '<div class="text-center text-red-500 font-medium">เกิดข้อผิดพลาดในการโหลดข้อมูล</div>';
  }
}

window.toggleArchivedAnswers = function(idx) {
  const el = document.getElementById(`archived-answers-${idx}`);
  if (el) {
    el.style.display = el.style.display === 'none' ? 'block' : 'none';
  }
};

// =====================================================================
// ช่องตำแหน่งงานแบบพิมพ์ค้นหาได้ (Searchable Combobox)
// - พิมพ์ภาษาไทย/อังกฤษเพื่อกรองตำแหน่งมาตรฐาน (ค้นจากชื่อ + keywords + ชื่อกลุ่ม)
// - ใช้ลูกศรขึ้น/ลง + Enter เลือก, Esc ปิด
// - ถ้าไม่มีในรายการ สามารถใช้ข้อความที่พิมพ์เป็นตำแหน่งได้เลย
// =====================================================================
const positionActiveIdx: Record<number, number> = {};

function positionMatches(query: string) {
  const q = query.trim().toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  return POSITION_GROUPS.map(g => ({
    label: g.label,
    items: g.items.filter(i => {
      if (!tokens.length) return true;
      const hay = `${i.name} ${i.keywords || ''} ${g.label}`.toLowerCase();
      return tokens.every(t => hay.includes(t));
    }),
  })).filter(g => g.items.length > 0);
}

function highlightMatch(text: string, query: string) {
  const safe = escapeHtml(text);
  const q = query.trim();
  if (!q) return safe;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return safe;
  return escapeHtml(text.slice(0, idx)) +
    `<mark style="background:#E0E7FF; color:inherit; padding:0 1px; border-radius:3px;">${escapeHtml(text.slice(idx, idx + q.length))}</mark>` +
    escapeHtml(text.slice(idx + q.length));
}

window.renderPositionOptions = function(index: number, showAll = false) {
  const input = document.getElementById(`company-position-input-${index}`) as HTMLInputElement | null;
  const list = document.getElementById(`company-position-list-${index}`);
  if (!input || !list || input.readOnly) return;

  if (cardProgramType(index) === 'COOP') {
    renderCoopPositionOptions(index, input, list, showAll ? '' : input.value.trim());
    return;
  }

  // ตอนเพิ่งคลิกช่อง (มีค่าเดิมอยู่แล้ว) ให้เห็นรายการทั้งหมดก่อน แล้วค่อยกรองเมื่อเริ่มพิมพ์
  const query = showAll ? '' : input.value;
  const groups = positionMatches(query);
  const typed = query.trim();
  const exact = STANDARD_POSITIONS.some(p => p.toLowerCase() === typed.toLowerCase());

  let optIdx = 0;
  let html = groups.map(g => `
    <div style="padding:6px 12px 3px; font-size:11px; font-weight:800; color:#64748B; background:#F8FAFC; position:sticky; top:0;">${escapeHtml(g.label)}</div>
    ${g.items.map(i => `
      <div class="position-option" data-idx="${optIdx++}" data-value="${escapeHtml(i.name)}"
        onmousedown="event.preventDefault(); window.selectPosition(${index}, this.dataset.value)"
        style="padding:7px 14px; font-size:12.5px; cursor:pointer; color:#1E293B;">
        ${highlightMatch(i.name, typed)}
      </div>`).join('')}
  `).join('');

  if (typed && !exact) {
    html += `
      <div class="position-option" data-idx="${optIdx++}" data-value="${escapeHtml(typed)}"
        onmousedown="event.preventDefault(); window.selectPosition(${index}, this.dataset.value)"
        style="padding:8px 14px; font-size:12.5px; cursor:pointer; color:#4338CA; border-top:1px solid #E2E8F0; font-weight:600;">
        ✏️ ใช้ "${escapeHtml(typed)}" เป็นตำแหน่งที่ระบุเอง
      </div>`;
  }
  if (!html) {
    html = `<div style="padding:10px 14px; font-size:12px; color:#94A3B8;">ไม่พบตำแหน่งที่ตรงกัน</div>`;
  }

  list.innerHTML = html;
  list.style.display = 'block';
  positionActiveIdx[index] = -1;

  // ไฮไลต์ตำแหน่งที่เลือกอยู่ปัจจุบัน
  const current = input.value.trim().toLowerCase();
  if (current) {
    const opts = Array.from(list.querySelectorAll('.position-option')) as HTMLElement[];
    const i = opts.findIndex(o => (o.dataset.value || '').toLowerCase() === current);
    if (i >= 0) {
      opts[i].style.fontWeight = '700';
      opts[i].style.color = '#4338CA';
      if (showAll) opts[i].scrollIntoView({ block: 'nearest' });
    }
  }
};

// สหกิจ: เลือกได้เฉพาะตำแหน่งที่ประกาศของบริษัทระบุไว้ (พิมพ์ตำแหน่งเองไม่ได้)
function renderCoopPositionOptions(index, input, list, typed) {
  const posting = cardCoopPosting(index);
  const note = (text) => `<div style="padding:10px 14px; font-size:12px; color:#64748B;">${text}</div>`;
  positionActiveIdx[index] = -1;
  list.style.display = 'block';
  if (!posting) {
    list.innerHTML = note(coopBranches(index).length > 1 ? 'เลือกจังหวัดก่อน แล้วจะเห็นตำแหน่งที่เปิดรับ' : 'เลือกบริษัทจากประกาศสหกิจก่อน แล้วจะเห็นตำแหน่งที่เปิดรับ');
    return;
  }
  const q = typed.toLowerCase();
  const current = companyNorm(input.value);
  const items = (posting.positions || []).filter((p) => !q || String(p.title).toLowerCase().includes(q));
  list.innerHTML = `<div style="padding:6px 12px; font-size:11px; font-weight:800; color:#6D28D9; background:#F5F3FF; position:sticky; top:0;">ตำแหน่งในประกาศสหกิจ (${items.length})</div>`
    + (items.map((p, i) => `
      <div class="position-option" data-idx="${i}" data-value="${escapeHtml(p.title)}"
        onmousedown="event.preventDefault(); window.selectPosition(${index}, this.dataset.value)"
        style="padding:7px 14px; font-size:12.5px; cursor:pointer; color:${companyNorm(p.title) === current ? '#4338CA; font-weight:700' : '#1E293B'};">
        ${highlightMatch(p.title, typed)}${p.seats ? ` <span style="color:#64748B; font-weight:500;">· รับ ${p.seats} คน</span>` : ''}
      </div>`).join('') || note('ไม่มีตำแหน่งนี้ในประกาศ'))
    + '<div style="padding:7px 14px; font-size:11.5px; color:#64748B; border-top:1px solid #E2E8F0;">ต้องการตำแหน่งอื่น ให้ติดต่อเจ้าหน้าที่ (Admin)</div>';
}

function setActivePositionOption(index: number, next: number) {
  const list = document.getElementById(`company-position-list-${index}`);
  if (!list) return;
  const opts = Array.from(list.querySelectorAll('.position-option')) as HTMLElement[];
  if (!opts.length) return;
  const clamped = Math.max(0, Math.min(opts.length - 1, next));
  opts.forEach((o, i) => { o.style.background = i === clamped ? '#EEF2FF' : ''; });
  opts[clamped].scrollIntoView({ block: 'nearest' });
  positionActiveIdx[index] = clamped;
}

window.selectPosition = function(index: number, value: string) {
  const input = document.getElementById(`company-position-input-${index}`) as HTMLInputElement | null;
  const list = document.getElementById(`company-position-list-${index}`);
  if (input) input.value = value;
  if (list) list.style.display = 'none';
};

window.closePositionList = function(index: number) {
  const list = document.getElementById(`company-position-list-${index}`);
  if (list) list.style.display = 'none';
};

window.handlePositionKeydown = function(index: number, e: KeyboardEvent) {
  const list = document.getElementById(`company-position-list-${index}`);
  const isOpen = list && list.style.display !== 'none';
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!isOpen) window.renderPositionOptions(index);
    const cur = positionActiveIdx[index] ?? -1;
    setActivePositionOption(index, e.key === 'ArrowDown' ? cur + 1 : cur - 1);
  } else if (e.key === 'Enter') {
    if (isOpen && (positionActiveIdx[index] ?? -1) >= 0) {
      e.preventDefault();
      const opt = list!.querySelectorAll('.position-option')[positionActiveIdx[index]] as HTMLElement | undefined;
      if (opt) window.selectPosition(index, opt.dataset.value || '');
    } else if (isOpen) {
      e.preventDefault();
      window.closePositionList(index);
    }
  } else if (e.key === 'Escape') {
    window.closePositionList(index);
  }
};

// =====================================================================
// ช่องชื่อบริษัท: เลือกจากฐานข้อมูลกลาง (SCRUM-164 · ประชุม 15 ธ.ค. 2569 [P35–36])
// - รายการแสดงชื่อ + จังหวัด · ที่อยู่ (ตัวเทา) — บริษัทชื่อเดียวกันหลายสาขาแยกกันด้วยจังหวัด
// - เลือกแล้วเติมข้อมูลของ "สาขานั้น" (จับคู่ด้วยรหัส ไม่ใช่ชื่อ) · ฝั่ง server จับคู่ด้วยชื่อ + จังหวัด (companyBranch.ts)
// =====================================================================
const companyNameActiveIdx: Record<number, number> = {};
// ค่าที่ระบบเติมให้ล่าสุดของแต่ละการ์ด — เลือกสาขาใหม่แล้วเขียนทับได้เฉพาะช่องที่ยังเป็นค่าที่ระบบเติม (ไม่ทับที่นิสิตพิมพ์เอง)
const companyAutoFilled: Record<number, Record<string, string>> = {};
const COMPANY_NAME_MAX_OPTIONS = 40;

const companyNorm = (v) => String(v || '').replace(/\s+/g, '').toLowerCase();
const masterValue = (v) => (v && v !== '-' && v !== 'รอระบุจังหวัด' && v !== 'รอตรวจสอบที่อยู่' ? String(v) : '');

function fillCompanyFromMaster(index, mc) {
  const fields = {
    address: [`company-address-${index}`, masterValue(mc.address)],
    province: [`company-province-${index}`, masterValue(mc.province)],
    contact: [`company-contact-name-${index}`, masterValue(mc.hrContactName)],
    phone: [`company-phone1-${index}`, masterValue(mc.hrPhone)],
    phone2: [`company-phone2-${index}`, masterValue(mc.hrPhone2)],
    email: [`company-email-${index}`, masterValue(mc.hrEmail)],
  };
  const prev = companyAutoFilled[index] || {};
  const next = {};
  Object.keys(fields).forEach((key) => {
    const [id, value] = fields[key];
    const input = document.getElementById(id);
    if (!input) return;
    const cur = input.value;
    const replaceable = !cur || cur === 'รอตรวจสอบที่อยู่' || cur === 'รอระบุจังหวัด' || (prev[key] !== undefined && cur === prev[key]);
    if (replaceable && value) {
      input.value = value;
      next[key] = value;
    } else if (replaceable && prev[key] !== undefined && cur === prev[key]) {
      // สาขาใหม่ไม่มีข้อมูลช่องนี้ → ล้างค่าที่ระบบเติมจากสาขาเดิม
      input.value = '';
    }
  });
  companyAutoFilled[index] = next;
  window.updateCompanyMapBtn(index);
}

// บริษัทในประกาศสหกิจที่ชื่อตรงกับชื่อที่กรอก (ไทย/อังกฤษ) — กติกาเดียวกับ API (src/utils/coopCompanyLock.ts)
function findCoopLock(name) {
  const key = window.coopLockKey(name);
  if (!key) return null;
  const keys = new Set([key]);
  masterCompaniesList.forEach((mc) => {
    const own = [window.coopLockKey(mc.nameTh), window.coopLockKey(mc.nameEn)].filter(Boolean);
    if (own.includes(key)) own.forEach((k) => keys.add(k));
  });
  return coopLockedList.find((p) => keys.has(window.coopLockKey(p.companyName)) || keys.has(window.coopLockKey(p.companyNameEn))) || null;
}

// การ์ดประเภทฝึกงานที่ชื่อบริษัทติดล็อกสหกิจ → คืนประกาศที่ตรง · ชื่อเดิมที่ยื่นไว้ก่อนแล้วไม่ล็อก (แก้ข้อมูลอื่นได้)
function cardCoopLock(index) {
  const card = document.getElementById(`company-card-${index}`);
  const input = document.getElementById(`company-name-input-${index}`) as HTMLInputElement | null;
  if (!card || !input || cardProgramType(index) === 'COOP') return null;
  const original = card.dataset.originalName || '';
  if (original && window.coopLockKey(original) === window.coopLockKey(input.value)) return null;
  return findCoopLock(input.value);
}

// แถบแดงใต้ประเภทการออกฝึก — แจ้งอย่างเดียว ไม่สลับประเภทให้
function showCoopLockNotice(index, lock) {
  const box = document.getElementById(`coop-lock-notice-${index}`);
  if (!box) return;
  box.style.display = lock ? 'flex' : 'none';
  box.innerHTML = lock
    ? `<span class="material-icons" style="font-size:20px; color:#DC2626;">lock</span><span><b>สหกิจ — ยื่นเป็นฝึกงานไม่ได้</b><br>${escapeHtml(lock.message)}</span>`
    : '';
}

// กดบริษัทที่ล็อกในรายการ → แสดงเหตุผล ไม่เลือกให้
window.showCoopLockedOption = function(index, companyName) {
  showCoopLockNotice(index, coopLockedList.find((p) => p.companyName === companyName) || null);
  window.closeCompanyNameList(index);
};

function coopLockedRow(index, lock, title, subtitle) {
  return `<div role="option" aria-disabled="true" data-lock-name="${escapeHtml(lock.companyName)}"
      onmousedown="event.preventDefault(); window.showCoopLockedOption(${index}, this.dataset.lockName)"
      style="padding:8px 14px; cursor:not-allowed; border-bottom:1px solid #F1F5F9; background:#F8FAFC;">
      <div style="font-size:13px; font-weight:700; color:#64748B; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
        <span class="material-icons" style="font-size:16px; color:#7C3AED;">lock</span><span>${title}</span>
        <span style="font-size:10.5px; font-weight:700; color:#5B21B6; background:#EDE9FE; border-radius:999px; padding:1px 7px;">สหกิจ</span>
      </div>
      <div style="font-size:11.5px; color:#64748B; margin-top:1px;">${subtitle} · ยื่นเป็นฝึกงานไม่ได้</div>
    </div>`;
}

window.onCompanyNameInput = function(index) {
  const card = document.getElementById(`company-card-${index}`);
  if (!card) return;
  const nameInput = card.querySelector('.company-name-input');
  if (!nameInput) return;
  invalidateCompanyPin(index); // เปลี่ยนบริษัท → หมุดของบริษัทเดิมใช้ไม่ได้
  const val = companyNorm(nameInput.value);
  showCoopLockNotice(index, cardCoopLock(index));
  if (cardProgramType(index) === 'COOP') {
    // สหกิจ: ต้องเลือกจากประกาศ — พิมพ์ชื่อตรงกับประกาศเดียวพอดี = เลือกให้ · หลายจังหวัด = ให้เลือกจังหวัด · ไม่ตรง = ยังไม่ได้เลือก
    const hits = coopPostingsList.filter((p) => companyNorm(p.companyName) === val);
    const selected = hits.find((p) => String(p.id) === card.dataset.coopPostingId);
    applyCoopPosting(index, selected || (hits.length === 1 ? hits[0] : null));
    return;
  }
  if (!val) return;

  // พิมพ์ชื่อตรงเป๊ะ: มีสาขาเดียว = เติมให้เลย · หลายสาขา = ให้เลือกจากรายการ (ไม่เดาสาขา)
  const matched = masterCompaniesList.filter(mc => companyNorm(mc.nameTh) === val || (mc.nameEn && companyNorm(mc.nameEn) === val));
  if (matched.length === 1) fillCompanyFromMaster(index, matched[0]);
};

function companyMatches(query) {
  const q = companyNorm(query);
  if (!q) return [];
  const scored = [];
  masterCompaniesList.forEach((mc) => {
    const th = companyNorm(mc.nameTh);
    const en = companyNorm(mc.nameEn === '-' ? '' : mc.nameEn);
    const pos = Math.min(...[th.indexOf(q), en.indexOf(q)].map((i) => (i < 0 ? 999 : i)));
    if (pos < 999) scored.push({ mc, rank: pos === 0 ? 0 : 1 });
  });
  scored.sort((a, b) => a.rank - b.rank || String(a.mc.nameTh).localeCompare(String(b.mc.nameTh), 'th') || String(a.mc.province || '').localeCompare(String(b.mc.province || ''), 'th'));
  return scored.map((s) => s.mc);
}

window.renderCompanyNameOptions = function(index) {
  const input = document.getElementById(`company-name-input-${index}`);
  const list = document.getElementById(`company-name-list-${index}`);
  if (!input || !list || input.readOnly) return;
  const typed = input.value.trim();
  companyNameActiveIdx[index] = -1;

  if (cardProgramType(index) === 'COOP') {
    renderCoopPostingOptions(index, input, list, typed);
    return;
  }

  if (!typed && !masterCompaniesList.length && !coopLockedList.length) {
    list.innerHTML = '<div style="padding:10px 14px; font-size:12px; color:#64748B;">ยังไม่มีบริษัทในฐานข้อมูลกลาง — พิมพ์ชื่อบริษัทใหม่ได้เลย</div>';
    list.style.display = 'block';
    return;
  }

  // ยังไม่พิมพ์ = แสดงรายชื่อบริษัทในฐานข้อมูลกลางทั้งหมด (เรียงตามชื่อ) เหมือนรายการประกาศสหกิจ · พิมพ์ = กรอง
  const all = typed
    ? companyMatches(typed)
    : [...masterCompaniesList].sort((a, b) => String(a.nameTh).localeCompare(String(b.nameTh), 'th') || String(a.province || '').localeCompare(String(b.province || ''), 'th'));
  const shown = all.slice(0, COMPANY_NAME_MAX_OPTIONS);
  const nameCount = {};
  all.forEach((mc) => { const k = companyNorm(mc.nameTh); nameCount[k] = (nameCount[k] || 0) + 1; });
  let html = typed ? '' : `<div style="padding:6px 14px; font-size:11px; font-weight:800; color:#3730A3; background:#EEF2FF;">ฐานข้อมูลบริษัทกลาง (${all.length}) — พิมพ์เพื่อค้นหา หรือพิมพ์ชื่อบริษัทใหม่</div>`;
  html += shown.map((mc, i) => {
    const prov = masterValue(mc.province);
    const addr = masterValue(mc.address);
    const en = mc.nameEn && mc.nameEn !== '-' ? mc.nameEn : '';
    const branches = nameCount[companyNorm(mc.nameTh)] > 1;
    const shortAddr = addr.length > 60 ? addr.slice(0, 60) + '…' : addr;
    const lock = findCoopLock(mc.nameTh);
    if (lock) return coopLockedRow(index, lock, highlightMatch(mc.nameTh, typed), `📍 ${prov ? escapeHtml(prov) : '<i>ยังไม่ระบุจังหวัด</i>'}`);
    return `<div class="company-name-option" data-idx="${i}" data-id="${escapeHtml(mc.id)}" role="option"
        onmousedown="event.preventDefault(); window.selectCompanyOption(${index}, this.dataset.id)"
        style="padding:8px 14px; cursor:pointer; border-bottom:1px solid #F1F5F9;">
        <div style="font-size:13px; font-weight:700; color:#1E1B4B;">${highlightMatch(mc.nameTh, typed)}${en ? ` <span style="font-weight:500; color:#64748B; font-size:12px;">${highlightMatch(en, typed)}</span>` : ''}${branches ? ' <span style="font-size:10.5px; font-weight:700; color:#B45309; background:#FEF3C7; border-radius:999px; padding:1px 7px;">หลายสาขา</span>' : ''}</div>
        <div style="font-size:11.5px; color:#64748B; margin-top:1px;">📍 ${prov ? escapeHtml(prov) : '<i>ยังไม่ระบุจังหวัด</i>'}${shortAddr ? ` · ${escapeHtml(shortAddr)}` : ''}</div>
      </div>`;
  }).join('');
  if (all.length > shown.length) {
    html += `<div style="padding:6px 14px; font-size:11.5px; color:#94A3B8;">แสดง ${shown.length} จาก ${all.length} รายการ — พิมพ์เพิ่มเพื่อให้แคบลง</div>`;
  }
  // บริษัทในประกาศสหกิจที่ไม่ได้อยู่ในฐานข้อมูลกลาง — แสดงแบบล็อก (BR-74.1)
  const inMaster = new Set(all.map((mc) => findCoopLock(mc.nameTh)).filter(Boolean));
  const q = companyNorm(typed);
  const typedLock = typed ? findCoopLock(typed) : null;
  const lockedOnly = coopLockedList.filter((p) => !inMaster.has(p)
    && (!q || p === typedLock || companyNorm(p.companyName).includes(q) || companyNorm(p.companyNameEn).includes(q)));
  if (lockedOnly.length) {
    html += `<div style="padding:6px 14px; font-size:11px; font-weight:800; color:#6D28D9; background:#F5F3FF;">บริษัทสหกิจ (${lockedOnly.length}) — ยื่นเป็นฝึกงานไม่ได้</div>`;
    html += lockedOnly.map((p) => coopLockedRow(index, p, highlightMatch(p.companyName, typed), `📍 ${p.province ? escapeHtml(p.province) : '<i>ยังไม่ระบุจังหวัด</i>'}`)).join('');
  }
  const exact = Boolean(typedLock) || all.some((mc) => companyNorm(mc.nameTh) === companyNorm(typed));
  if (typed && !exact) {
    html += `<div class="company-name-option" data-idx="${shown.length}" data-new="1" role="option"
        onmousedown="event.preventDefault(); window.closeCompanyNameList(${index})"
        style="padding:8px 14px; cursor:pointer; color:#4338CA; font-size:12.5px; font-weight:600; border-top:1px solid #E2E8F0;">
        ✏️ ใช้ "${escapeHtml(typed)}" เป็นบริษัทใหม่ (ยังไม่มีในฐานข้อมูลกลาง — อาจารย์ที่ปรึกษาจะตรวจชื่อให้)
      </div>`;
  }
  list.innerHTML = html;
  list.style.display = 'block';
};

// ---------------------------------------------------------------------
// สหกิจ: ข้อมูลบริษัท / จังหวัด / ตำแหน่ง มาจากประกาศที่เลือก
// บริษัทชื่อเดียวกันคนละจังหวัด = คนละประกาศ → เปลี่ยนได้ที่ช่องจังหวัด แล้วข้อมูลของจังหวัดนั้นขึ้นแทน
// ---------------------------------------------------------------------
function cardCoopPosting(index) {
  const id = document.getElementById(`company-card-${index}`)?.dataset.coopPostingId;
  return id ? coopPostingsAll.find((p) => String(p.id) === id) || null : null;
}

// ประกาศทุกจังหวัดของบริษัทในการ์ดนี้ (เปิดรับ + ประกาศที่เลือกอยู่)
function coopBranches(index) {
  const current = cardCoopPosting(index);
  const input = document.getElementById(`company-name-input-${index}`) as HTMLInputElement | null;
  const key = companyNorm(current ? current.companyName : input?.value);
  if (!key) return [];
  return coopPostingsAll.filter((p) => (p.isOpen || p === current) && companyNorm(p.companyName) === key);
}

// เลือกประกาศ → เติมที่อยู่/จังหวัดตามประกาศ · ตำแหน่งเดิมที่ไม่มีในประกาศใหม่ถูกล้าง (null = ยังไม่ได้เลือก)
function applyCoopPosting(index, p) {
  const card = document.getElementById(`company-card-${index}`);
  if (!card) return;
  const nextId = p ? String(p.id) : '';
  if (card.dataset.coopPostingId !== nextId) {
    card.dataset.coopPostingId = nextId;
    invalidateCompanyPin(index);
    if (p) {
      const contact = p.contact || {};
      // ประกาศเป็นตัวจริง: ช่องที่ประกาศมีข้อมูลใช้ค่าตามประกาศเสมอ (ที่อยู่/จังหวัดเปลี่ยนตามแม้ว่าง) · ล็อกไว้ใน lockCoopInfo
      const clear = (id, when) => {
        const el = document.getElementById(`${id}-${index}`) as HTMLInputElement | null;
        if (el && when) el.value = '';
      };
      clear('company-address', true);
      clear('company-province', true);
      clear('company-contact-name', contact.contactName);
      clear('company-phone1', contact.phone1);
      clear('company-phone2', contact.phone2);
      clear('company-email', contact.email);
      fillCompanyFromMaster(index, {
        address: p.address, province: p.province,
        hrContactName: contact.contactName, hrPhone: contact.phone1, hrPhone2: contact.phone2, hrEmail: contact.email,
      });
    } else {
      fillCompanyFromMaster(index, {}); // ล้างเฉพาะค่าที่ระบบเติมจากประกาศเดิม
    }
    const position = document.getElementById(`company-position-input-${index}`) as HTMLInputElement | null;
    if (position && !(p?.positions || []).some((x) => companyNorm(x.title) === companyNorm(position.value))) position.value = '';
  }
  renderCoopFields(index);
}

// ล็อกช่องที่ข้อมูลมาจากประกาศสหกิจ (API บังคับค่าเดียวกัน — coopLockedInfo) · ช่องที่ประกาศเว้นว่างยังกรอกเองได้
function lockCoopInfo(index) {
  const posting = cardProgramType(index) === 'COOP' ? cardCoopPosting(index) : null;
  const contact = posting?.contact || {};
  const fields = {
    address: ['company-address', posting?.address],
    contact: ['company-contact-name', contact.contactName],
    phone: ['company-phone1', contact.phone1],
    phone2: ['company-phone2', contact.phone2],
    email: ['company-email', contact.email],
  };
  let locked = 0;
  Object.keys(fields).forEach((key) => {
    const el = document.getElementById(`${fields[key][0]}-${index}`) as HTMLInputElement | null;
    // การ์ดที่ล็อกทั้งใบอยู่แล้ว (อนุมัติแล้ว / ดรอป) ไม่แตะค่าที่บันทึกไว้
    if (!el || (el.readOnly && !el.dataset.coopLocked)) return;
    const value = masterValue(fields[key][1]);
    if (value) {
      el.value = value;
      el.readOnly = true;
      el.dataset.coopLocked = '1';
      el.style.backgroundColor = '#F1F5F9';
      el.style.cursor = 'not-allowed';
      el.title = 'ข้อมูลจากประกาศสหกิจ แก้ไขไม่ได้';
      companyAutoFilled[index] = { ...(companyAutoFilled[index] || {}), [key]: value };
      locked++;
    } else if (el.dataset.coopLocked) {
      el.readOnly = false;
      delete el.dataset.coopLocked;
      el.style.backgroundColor = '';
      el.style.cursor = '';
      el.title = '';
    }
  });
  const note = document.getElementById(`coop-info-note-${index}`);
  if (note) note.style.display = locked ? 'flex' : 'none';
}

// ช่องจังหวัดของสหกิจ = รายการจังหวัดที่บริษัทนี้มีประกาศ (ช่องพิมพ์เดิมซ่อนไว้ ใช้เก็บค่าที่ส่ง)
function renderCoopFields(index) {
  const input = document.getElementById(`company-province-${index}`) as HTMLInputElement | null;
  const select = document.getElementById(`company-province-select-${index}`) as HTMLSelectElement | null;
  const position = document.getElementById(`company-position-input-${index}`) as HTMLInputElement | null;
  if (!input || !select || !position) return;
  const isCoop = cardProgramType(index) === 'COOP';
  const detailBox = document.getElementById(`coop-detail-box-${index}`);
  if (detailBox) detailBox.style.display = isCoop && cardCoopPosting(index) ? 'flex' : 'none';
  lockCoopInfo(index);
  position.placeholder = isCoop ? 'เลือกตำแหน่งที่ประกาศสหกิจระบุไว้' : 'พิมพ์ค้นหา เช่น frontend, ข้อมูล, เกม, ออกแบบ';
  const branches = isCoop && !input.readOnly ? coopBranches(index) : [];
  const current = cardCoopPosting(index);
  // ล็อกอยู่ / ประกาศไม่มีจังหวัด (หรือถูกลบ) = ใช้ช่องพิมพ์เดิม
  const useSelect = isCoop && !input.readOnly && !(current && branches.length === 1 && !current.province)
    && !(document.getElementById(`company-card-${index}`)?.dataset.coopPostingId && !current);
  input.style.display = useSelect ? 'none' : '';
  select.style.display = useSelect ? '' : 'none';
  if (!useSelect) return;
  // อนุมัติแล้ว (แก้ได้เฉพาะข้อมูลผู้ติดต่อ) เปลี่ยนจังหวัดไม่ได้
  const fixed = document.getElementById(`company-card-${index}`)?.dataset.checklistStatus === 'APPROVED';
  const options = fixed && current ? [current] : branches;
  // มีจังหวัดเดียว = ล็อกตามประกาศ · หลายจังหวัด = เลือกได้
  select.disabled = !options.length || (Boolean(current) && options.length === 1);
  select.style.backgroundColor = select.disabled ? '#F1F5F9' : 'white';
  select.style.cursor = select.disabled ? 'not-allowed' : '';
  select.innerHTML = (current ? '' : `<option value="">${options.length ? 'เลือกจังหวัด' : 'เลือกบริษัทก่อน'}</option>`)
    + options.map((p) => `<option value="${p.id}" ${p === current ? 'selected' : ''}>${escapeHtml(p.province || 'ไม่ระบุจังหวัด')}${p.isOpen ? '' : ' (ปิดรับแล้ว)'}</option>`).join('');
}

// หน้าต่างรายละเอียดประกาศ (เนื้อหาเดียวกับแท็บสหกิจศึกษา) — เน้นตำแหน่งที่เลือกไว้ในฟอร์ม
window.openChecklistCoopDetail = async function(index, btn) {
  const chosen = cardCoopPosting(index);
  const modal = document.getElementById('coop-detail-modal');
  if (!chosen || !modal) return;
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/student/coop-postings');
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'โหลดไม่สำเร็จ');
    const p = (data.postings || []).find((x) => Number(x.id) === Number(chosen.id));
    if (!p) throw new Error('ไม่พบประกาศนี้แล้ว');
    const position = document.getElementById(`company-position-input-${index}`) as HTMLInputElement | null;
    const pos = p.positions.find((x) => companyNorm(x.title) === companyNorm(position?.value));
    document.getElementById('coop-detail-title').textContent = p.companyName;
    document.getElementById('coop-detail-subtitle').textContent = p.companyNameEn || '';
    document.getElementById('coop-detail-body').innerHTML = window.CoopPostingDetail.bodyHtml(p, pos ? pos.id : null, data.student, data.round || null);
    modal.style.display = 'flex';
    document.getElementById('coop-detail-close')?.focus();
  } catch (err: any) {
    alert('⚠️ เปิดรายละเอียดประกาศไม่สำเร็จ: ' + (err?.message || 'กรุณาลองใหม่'));
  } finally {
    if (btn) btn.disabled = false;
  }
};

function closeChecklistCoopDetail() {
  const modal = document.getElementById('coop-detail-modal');
  if (modal) modal.style.display = 'none';
}
document.getElementById('coop-detail-close')?.addEventListener('click', closeChecklistCoopDetail);
document.getElementById('coop-detail-modal')?.addEventListener('click', (e) => { if (e.target === e.currentTarget) closeChecklistCoopDetail(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeChecklistCoopDetail(); });

window.onCoopProvinceChange = function(index, id) {
  const p = coopPostingsAll.find((x) => String(x.id) === String(id));
  if (p) applyCoopPosting(index, p);
};

// ---------------------------------------------------------------------
// ประเภท Checklist (SCRUM-173): ฝึกงาน / สหกิจศึกษา — สหกิจเลือกบริษัทจากประกาศของเจ้าหน้าที่เท่านั้น
// ---------------------------------------------------------------------
function cardProgramType(index) {
  const card = document.getElementById(`company-card-${index}`);
  return card && card.dataset.programType === 'COOP' ? 'COOP' : 'INTERNSHIP';
}

function programTypeHint(type) {
  if (type !== 'COOP') return 'ฝึกงาน: อาจารย์อนุมัติแล้ว เลือกบริษัทที่ยื่นจริง → เจ้าหน้าที่ออกหนังสือขอความอนุเคราะห์';
  return coopPostingsList.length
    ? 'สหกิจศึกษา: เลือกบริษัทจากประกาศสหกิจของเจ้าหน้าที่ · อาจารย์อนุมัติแล้วไปสมัครที่แท็บ "สหกิจศึกษา"'
    : 'ตอนนี้ยังไม่มีประกาศสหกิจที่เปิดรับ — ยื่น Checklist สหกิจได้เมื่อเจ้าหน้าที่เปิดประกาศ';
}

window.onProgramTypeChange = function(index, value) {
  const card = document.getElementById(`company-card-${index}`);
  if (!card) return;
  const type = value === 'COOP' ? 'COOP' : 'INTERNSHIP';
  card.dataset.programType = type;
  card.dataset.coopPostingId = '';
  const input = document.getElementById(`company-name-input-${index}`) as HTMLInputElement | null;
  if (input) {
    input.value = '';
    input.placeholder = type === 'COOP'
      ? 'พิมพ์เพื่อเลือกบริษัทจากประกาศสหกิจศึกษา...'
      : 'พิมพ์เพื่อเลือกบริษัทจากฐานข้อมูลกลาง หรือพิมพ์ชื่อบริษัทใหม่...';
  }
  // ล้างที่อยู่/จังหวัดที่ระบบเติมจากบริษัทเดิม และตำแหน่ง (สหกิจใช้ตำแหน่งตามประกาศ)
  fillCompanyFromMaster(index, {});
  companyAutoFilled[index] = {};
  const position = document.getElementById(`company-position-input-${index}`) as HTMLInputElement | null;
  if (position) position.value = '';
  renderCoopFields(index);
  showCoopLockNotice(index, null);
  const hint = document.getElementById(`program-type-hint-${index}`);
  if (hint) hint.textContent = programTypeHint(type);
  card.querySelectorAll('.ptype-card').forEach((el: any) => {
    const on = el.dataset.type === type;
    el.style.borderColor = on ? (type === 'COOP' ? '#7C3AED' : '#2563EB') : '#E2E8F0';
    el.style.background = on ? (type === 'COOP' ? '#F5F3FF' : '#EFF6FF') : '#FFFFFF';
  });
  checklistFormDirty = true;
};

function renderCoopPostingOptions(index, input, list, typed) {
  const q = companyNorm(typed);
  const hits = coopPostingsList.filter((p) => !q || companyNorm(p.companyName).includes(q) || companyNorm(p.companyNameEn).includes(q));
  if (!coopPostingsList.length) {
    list.innerHTML = '<div style="padding:10px 14px; font-size:12px; color:#B45309;">ยังไม่มีประกาศสหกิจที่เปิดรับ</div>';
  } else if (!hits.length) {
    list.innerHTML = '<div style="padding:10px 14px; font-size:12px; color:#64748B;">ไม่พบในประกาศสหกิจ — บริษัทสหกิจต้องเลือกจากประกาศของเจ้าหน้าที่เท่านั้น</div>';
  } else {
    list.innerHTML = `<div style="padding:6px 14px; font-size:11px; font-weight:800; color:#6D28D9; background:#F5F3FF;">ประกาศสหกิจที่เปิดรับ (${hits.length})</div>` + hits.map((p, i) => `
      <div class="company-name-option" data-idx="${i}" data-coop-id="${p.id}" role="option"
        onmousedown="event.preventDefault(); window.selectCoopPostingOption(${index}, ${p.id})"
        style="padding:8px 14px; cursor:pointer; border-bottom:1px solid #F1F5F9;">
        <div style="font-size:13px; font-weight:700; color:#1E1B4B;">${highlightMatch(p.companyName, typed)}${p.companyNameEn ? ` <span style="font-weight:500; color:#64748B; font-size:12px;">${highlightMatch(p.companyNameEn, typed)}</span>` : ''}${coopPostingsList.filter((x) => companyNorm(x.companyName) === companyNorm(p.companyName)).length > 1 ? ' <span style="font-size:10.5px; font-weight:700; color:#B45309; background:#FEF3C7; border-radius:999px; padding:1px 7px;">หลายจังหวัด</span>' : ''}</div>
        <div style="font-size:11.5px; color:#64748B; margin-top:1px;">📍 ${p.province ? escapeHtml(p.province) : '<i>ยังไม่ระบุจังหวัด</i>'}</div>
      </div>`).join('');
  }
  list.style.display = 'block';
}

window.selectCoopPostingOption = function(index, id) {
  const p = coopPostingsList.find((x) => Number(x.id) === Number(id));
  const card = document.getElementById(`company-card-${index}`);
  const input = document.getElementById(`company-name-input-${index}`) as HTMLInputElement | null;
  if (!p || !card || !input) return;
  input.value = p.companyName;
  applyCoopPosting(index, p);
  window.closeCompanyNameList(index);
  checklistFormDirty = true;
};

window.selectCompanyOption = function(index, id) {
  const mc = masterCompaniesList.find((m) => String(m.id) === String(id));
  const input = document.getElementById(`company-name-input-${index}`);
  if (!mc || !input) return;
  input.value = mc.nameTh;
  showCoopLockNotice(index, cardCoopLock(index));
  invalidateCompanyPin(index);
  fillCompanyFromMaster(index, mc);
  window.closeCompanyNameList(index);
};

window.closeCompanyNameList = function(index) {
  const list = document.getElementById(`company-name-list-${index}`);
  if (list) list.style.display = 'none';
};

function setActiveCompanyOption(index, next) {
  const list = document.getElementById(`company-name-list-${index}`);
  if (!list) return;
  const opts = Array.from(list.querySelectorAll('.company-name-option'));
  if (!opts.length) return;
  const clamped = Math.max(0, Math.min(opts.length - 1, next));
  opts.forEach((o, i) => { o.style.background = i === clamped ? '#EEF2FF' : ''; });
  opts[clamped].scrollIntoView({ block: 'nearest' });
  companyNameActiveIdx[index] = clamped;
}

window.handleCompanyNameKeydown = function(index, e) {
  const list = document.getElementById(`company-name-list-${index}`);
  const isOpen = list && list.style.display !== 'none';
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!isOpen) window.renderCompanyNameOptions(index);
    const cur = companyNameActiveIdx[index] ?? -1;
    setActiveCompanyOption(index, e.key === 'ArrowDown' ? cur + 1 : cur - 1);
  } else if (e.key === 'Enter') {
    if (isOpen) {
      e.preventDefault();
      const opt = list.querySelectorAll('.company-name-option')[companyNameActiveIdx[index] ?? -1];
      if (opt && opt.dataset.coopId) window.selectCoopPostingOption(index, opt.dataset.coopId);
      else if (opt && opt.dataset.id) window.selectCompanyOption(index, opt.dataset.id);
      else window.closeCompanyNameList(index);
    }
  } else if (e.key === 'Escape') {
    window.closeCompanyNameList(index);
  }
};

function renderCompanyCard(comp, index) {
  const isLocked = isDroppedStudent || comp.checklistStatus === 'APPROVED';
  // ข้อมูลบริษัท/ผู้ติดต่อ: ปลดล็อกเมื่ออาจารย์ที่ปรึกษากดอนุญาต (ชื่อบริษัทและคำตอบ Checklist ยังล็อกอยู่)
  const isInfoEditUnlocked = !isDroppedStudent && comp.checklistStatus === 'APPROVED' && infoEditUnlockedIds.includes(comp.id);
  const infoLocked = isLocked && !isInfoEditUnlocked;
  const container = document.getElementById('companies-container');
  const card = document.createElement('div');
  card.className = 'company-card';
  card.id = `company-card-${index}`;
  card.dataset.companyId = comp.id || '';
  card.dataset.checklistStatus = comp.checklistStatus || '';
  card.dataset.originalName = comp.id ? comp.name || '' : '';
  // ประเภท Checklist (SCRUM-173) — บริษัทที่ยื่นแล้วเปลี่ยนประเภทไม่ได้
  const ptype = comp.programType === 'COOP' ? 'COOP' : 'INTERNSHIP';
  card.dataset.programType = ptype;
  card.dataset.coopPostingId = comp.coopPostingId ? String(comp.coopPostingId) : '';
  const ptypeCard = (type, title, desc) => {
    const on = type === ptype;
    const color = type === 'COOP' ? '#7C3AED' : '#2563EB';
    return `<label class="ptype-card" data-type="${type}" style="flex:1 1 220px; display:flex; gap:10px; align-items:flex-start; padding:10px 12px; border:1.5px solid ${on ? color : '#E2E8F0'}; background:${on ? (type === 'COOP' ? '#F5F3FF' : '#EFF6FF') : '#FFFFFF'}; border-radius:12px; cursor:pointer; justify-content:flex-start !important;">
        <input type="radio" name="program-type-${index}" value="${type}" ${on ? 'checked' : ''} onchange="window.onProgramTypeChange(${index}, this.value)" style="margin-top:3px; accent-color:${color};" />
        <span><span style="display:block; font-size:13.5px; font-weight:800; color:${color};">${title}</span><span style="display:block; font-size:11.5px; color:#64748B; margin-top:2px;">${desc}</span></span>
      </label>`;
  };
  const programTypeHtml = comp.id
    ? `<span style="display:inline-block; background:${ptype === 'COOP' ? '#EDE9FE' : '#DBEAFE'}; color:${ptype === 'COOP' ? '#5B21B6' : '#1E40AF'}; font-size:12.5px; font-weight:800; padding:4px 12px; border-radius:999px;">${ptype === 'COOP' ? 'สหกิจศึกษา' : 'ฝึกงาน'}</span>`
    : `<div style="display:flex; flex-wrap:wrap; gap:10px;">
        ${ptypeCard('INTERNSHIP', 'ฝึกงาน', 'บริษัทที่ไม่ได้อยู่ในประกาศสหกิจ · เจ้าหน้าที่ออกหนังสือขอความอนุเคราะห์ให้')}
        ${ptypeCard('COOP', 'สหกิจศึกษา', 'เลือกบริษัทจากประกาศสหกิจของเจ้าหน้าที่เท่านั้น')}
      </div>`;

  const answersMap = {};
  if (comp.answers && Array.isArray(comp.answers)) {
    comp.answers.forEach(a => {
      answersMap[a.checklistItemId] = a;
    });
  }

  let sectionsHtml = '';
  templateSections.forEach(sec => {
    let rowsHtml = '';
    sec.items.forEach(item => {
      const ans = answersMap[item.id] || { checked: false, detail: '' };
      rowsHtml += `
        <tr>
          <td class="desc-col">
            ${item.description}
            ${item.isRequired ? '<span style="color:#DC2626; font-size:11px; font-weight:700; margin-left:6px; background:#FEE2E2; padding:1px 6px; border-radius:4px;">*จำเป็น</span>' : ''}
          </td>
          <td class="check-col">
            <input type="checkbox" onchange="window.updateChecklistProgress ? window.updateChecklistProgress(${index}) : null" class="custom-checkbox" data-item-id="${item.id}" data-section-id="${sec.id}" ${ans.checked ? 'checked' : ''} ${isLocked ? 'disabled style="cursor: not-allowed;"' : ''} />
          </td>
          <td class="detail-col">
            <input type="text" class="detail-input" placeholder="${item.placeholder || 'รายละเอียดเพิ่ม'}" data-item-id="${item.id}" value="${escapeHtml(ans.detail || '')}" ${isLocked ? 'readonly style="background-color: #f8fafc; cursor: not-allowed;"' : ''} />
          </td>
        </tr>
      `;
    });

    sectionsHtml += `
      <div class="px-6 py-2">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
          <h3 class="section-title" style="margin:0;">
            <span class="material-icons text-blue-600">bookmark</span>
            ${sec.title}
          </h3>
          <button type="button" onclick="window.selectAllInSection(${index}, ${sec.id})" ${isLocked ? 'disabled style="display:none;"' : ''} style="font-size:11.5px; font-weight:600; color:#2563EB; background:#EFF6FF; border:1px solid #BFDBFE; padding:3px 10px; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
            <span class="material-icons" style="font-size:15px;">done_all</span> เลือกทั้งหมดในหมวดนี้
          </button>
        </div>
        <table class="checklist-table">
          <thead>
            <tr>
              <th>รายละเอียดที่ต้องพิจารณา</th>
              <th>Checklist</th>
              <th>รายละเอียดเพิ่ม</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;
  });

  const statusBadge = comp.checklistStatus === 'APPROVED'
    ? `<span style="background:#DCFCE7; color:#166534; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px;">✓ อาจารย์ที่ปรึกษาอนุมัติแล้ว</span>`
    : comp.checklistStatus === 'REJECTED'
    ? `<span style="background:#FEE2E2; color:#991B1B; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px;">✗ ไม่ผ่านการอนุมัติ (${comp.checklistNote || 'กรุณายื่นบริษัทใหม่'})</span>`
    : comp.id
    ? `<span style="background:#FEF3C7; color:#92400E; font-size:12px; font-weight:700; padding:4px 12px; border-radius:999px;">⏳ รออาจารย์ที่ปรึกษาตรวจสอบ</span>`
    : '';

  // ข้อมูลบริษัท/ผู้ติดต่อแยกต่อบริษัท (comp.info) · ฟอร์มใหม่ตอนยังไม่มีบริษัทเลย → ใช้ placement เดิม (ถ้ามี)
  const plc = comp.id ? (comp.info || {}) : (companiesCount === 0 ? (currentPlacementData || {}) : {});
  const currentPos = plc.position && plc.position !== 'OTHER' ? plc.position : '';

  card.innerHTML = `
    <div class="company-header cursor-pointer" onclick="toggleCompany(${index})">
      <div class="flex items-center gap-3 flex-1 flex-wrap" onclick="event.stopPropagation()">
        <span class="material-icons text-2xl">business</span>
        <div style="position:relative; flex:1; min-width:240px; max-width:440px;">
          <input type="text" id="company-name-input-${index}" class="company-name-input" value="${escapeHtml(comp.name || (ptype === 'COOP' ? '' : plc.companyNameTh) || '')}" placeholder="${ptype === 'COOP' ? 'พิมพ์เพื่อเลือกบริษัทจากประกาศสหกิจศึกษา...' : 'พิมพ์เพื่อเลือกบริษัทจากฐานข้อมูลกลาง หรือพิมพ์ชื่อบริษัทใหม่...'}"
            autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="company-name-list-${index}"
            ${isLocked || (comp.id && ptype === 'COOP') ? 'readonly style="background-color: #f8fafc; cursor: not-allowed;"' : `onfocus="window.renderCompanyNameOptions(${index})" oninput="window.onCompanyNameInput(${index}); window.renderCompanyNameOptions(${index})" onkeydown="window.handleCompanyNameKeydown(${index}, event)" onblur="setTimeout(() => window.closeCompanyNameList(${index}), 150)"`} />
          <div id="company-name-list-${index}" role="listbox"
            style="display:none; position:absolute; top:calc(100% + 4px); left:0; width:min(520px, 86vw); z-index:60; max-height:320px; overflow-y:auto; background:white; border:1px solid #CBD5E1; border-radius:10px; box-shadow:0 12px 28px -6px rgba(15,23,42,0.22); text-align:left; font-weight:400;"></div>
        </div>
        ${statusBadge}
      </div>
      <div class="flex items-center gap-3">
        <span id="chevron-${index}" class="material-icons text-3xl transition-transform transform">expand_more</span>
      </div>
    </div>
    <div id="body-${index}" class="company-body" style="display: block;">
      <!-- ประเภทการออกฝึก (SCRUM-173): ฝึกงาน / สหกิจศึกษา -->
      <div style="padding:14px 24px; background:#FFFFFF; border-bottom:1.5px solid #E2E8F0;">
        <div style="font-size:13px; font-weight:800; color:#1E1B4B; margin-bottom:8px;">ประเภทการออกฝึก ${comp.id ? '' : '<span style="color:#DC2626;">*</span>'}</div>
        ${programTypeHtml}
        <p id="program-type-hint-${index}" style="margin:8px 0 0; font-size:12px; color:#64748B;">${escapeHtml(programTypeHint(ptype))}</p>
        <div id="coop-lock-notice-${index}" role="alert" style="display:none; align-items:flex-start; gap:8px; margin-top:10px; padding:10px 14px; background:#FEF2F2; border:1px solid #FECACA; border-left:4px solid #DC2626; border-radius:10px; font-size:12.5px; line-height:1.6; color:#991B1B;"></div>
      </div>
      <!-- ส่วนที่ 1: ข้อมูลสถานประกอบการและตำแหน่งสำหรับออกหนังสือราชการ (ย้ายมารวมไว้ใน Checklist) -->
      <div style="padding:18px 24px; background:#F8FAFC; border-bottom:1.5px solid #E2E8F0;">
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:12px;">
          <span class="material-icons" style="color:#4338CA; font-size:22px;">apartment</span>
          <h4 style="font-size:14px; font-weight:800; color:#1E1B4B; margin:0;">
            ข้อมูลสถานประกอบการและตำแหน่งงานสำหรับออกหนังสือขอความอนุเคราะห์ (+แบบตอบรับ)
          </h4>
        </div>
        <div id="coop-info-note-${index}" style="display:none; margin-bottom:12px; padding:8px 14px; background:#F5F3FF; border:1px solid #DDD6FE; border-radius:10px; font-size:12.5px; color:#5B21B6; align-items:center; gap:8px;">
          <span class="material-icons" style="font-size:18px;">lock</span>
          <span>ช่องสีเทาเป็นข้อมูลจากประกาศสหกิจ แก้ไขไม่ได้ — ถ้าข้อมูลไม่ถูกต้อง ให้ติดต่อเจ้าหน้าที่ (Admin)</span>
        </div>
        ${comp.id && wrongProvinceById[comp.id] && !isDroppedStudent ? `
        <div role="alert" style="margin-bottom:12px; padding:10px 14px; background:#FFF7ED; border:1px solid #FDBA74; border-radius:10px; font-size:13px; line-height:1.6; color:#9A3412; display:flex; align-items:flex-start; gap:8px;">
          <span class="material-icons" style="font-size:20px;">wrong_location</span>
          <span><b>อาจารย์ที่ปรึกษาแจ้งว่าจังหวัด "${escapeHtml(wrongProvinceById[comp.id])}" ไม่ถูกต้อง</b> — แก้จังหวัด (และที่อยู่ถ้าผิด) แล้วกดบันทึก · สถานะ Checklist ไม่เปลี่ยน${comp.checklistStatus === 'APPROVED' ? ' · บันทึกได้ 1 ครั้ง' : ''}</span>
        </div>` : isInfoEditUnlocked ? `
        <div style="margin-bottom:12px; padding:10px 14px; background:#FFFBEB; border:1px solid #FCD34D; border-radius:10px; font-size:12.5px; color:#92400E; display:flex; align-items:center; gap:8px;">
          <span class="material-icons" style="font-size:18px;">edit_note</span>
          <span>อาจารย์ที่ปรึกษาอนุญาตให้แก้ไขข้อมูลบริษัท/ผู้ติดต่อ (แก้ได้ 1 ครั้ง) — ชื่อบริษัทและคำตอบ Checklist ยังแก้ไม่ได้</span>
        </div>` : ''}

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:14px;">
          <!-- ตำแหน่งงานที่ฝึก -->
          <div>
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              ตำแหน่งที่เข้าฝึกงาน <span style="color:#DC2626;">*</span>
            </label>
            <div style="position:relative;">
              <span class="material-icons" style="position:absolute; left:10px; top:50%; transform:translateY(-50%); font-size:17px; color:#94A3B8; pointer-events:none; z-index:1;">search</span>
              <input type="text" id="company-position-input-${index}" value="${escapeHtml(currentPos)}"
                placeholder="พิมพ์ค้นหา เช่น frontend, ข้อมูล, เกม, ออกแบบ"
                autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="company-position-list-${index}"
                onfocus="window.renderPositionOptions(${index}, true)"
                oninput="window.renderPositionOptions(${index})"
                onkeydown="window.handlePositionKeydown(${index}, event)"
                onblur="setTimeout(() => window.closePositionList(${index}), 120)"
                class="input-field"
                style="width:100%; padding:7px 10px !important; padding-left:36px !important; font-size:12.5px; border:1px solid #CBD5E1; border-radius:8px; background:${infoLocked ? '#f8fafc' : 'white'}; ${infoLocked ? 'cursor:not-allowed;' : ''}"
                ${infoLocked ? 'readonly' : ''} />
              <div id="company-position-list-${index}" role="listbox"
                style="display:none; position:absolute; top:calc(100% + 4px); left:0; right:0; z-index:50; max-height:280px; overflow-y:auto; background:white; border:1px solid #CBD5E1; border-radius:10px; box-shadow:0 12px 28px -6px rgba(15,23,42,0.18);"></div>
            </div>
          </div>

          <!-- จังหวัด -->
          <div>
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              จังหวัดที่ตั้งสถานประกอบการ <span style="color:#DC2626;">*</span>
            </label>
            <input type="text" id="company-province-${index}" list="provinces-datalist" value="${escapeHtml(plc.province || '')}" placeholder="เช่น กรุงเทพมหานคร, เชียงใหม่, พะเยา" class="input-field" style="width:100%; padding:7px 10px; font-size:12.5px; border:1px solid #CBD5E1; border-radius:8px;" ${infoLocked ? 'readonly style="background-color: #f8fafc; cursor: not-allowed;"' : ''} />
            <select id="company-province-select-${index}" aria-label="จังหวัดที่ตั้งสถานประกอบการ (ตามประกาศสหกิจ)" onchange="window.onCoopProvinceChange(${index}, this.value)" class="input-field" style="display:none; width:100%; padding:7px 10px; font-size:12.5px; border:1px solid #CBD5E1; border-radius:8px; background:white;"></select>
          </div>

          <!-- ชื่อบุคคลที่ให้ทำหนังสือขอความอนุเคราะห์ (เรียน...) -->
          <div>
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              ชื่อบุคคลที่ให้ทำหนังสือขอความอนุเคราะห์ (เรียน...)
            </label>
            <input type="text" id="company-contact-name-${index}" value="${escapeHtml(plc.contactPersonName || '')}" placeholder="เช่น ผู้จัดการฝ่ายทรัพยากรบุคคล หรือ คุณสมชาย ใจดี" class="input-field" style="width:100%; padding:7px 10px; font-size:12.5px; border:1px solid #CBD5E1; border-radius:8px;" ${infoLocked ? 'readonly style="background-color: #f8fafc; cursor: not-allowed;"' : ''} />
          </div>

          <!-- ตำแหน่งบุคคลที่ให้ทำหนังสือขอความอนุเคราะห์ -->
          <div>
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              ตำแหน่งบุคคลที่ให้ทำหนังสือขอความอนุเคราะห์
            </label>
            <input type="text" id="company-contact-pos-${index}" value="${escapeHtml(plc.contactPersonPosition || '')}" placeholder="เช่น HR Director หรือ หัวหน้าฝ่ายบุคคล" class="input-field" style="width:100%; padding:7px 10px; font-size:12.5px; border:1px solid #CBD5E1; border-radius:8px;" ${infoLocked ? 'readonly style="background-color: #f8fafc; cursor: not-allowed;"' : ''} />
          </div>

          <!-- ที่อยู่บริษัท -->
          <div style="grid-column: 1 / -1;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              ที่อยู่สถานประกอบการ / แหล่งฝึกงาน <span style="color:#DC2626;">*</span>
            </label>
            <div class="addr-map-row">
              <input type="text" id="company-address-${index}" value="${escapeHtml(plc.companyAddress || '')}" placeholder="เลขที่ ถนน ตำบล/แขวง อำเภอ/เขต จังหวัด รหัสไปรษณีย์" class="input-field" style="width:100%; padding:7px 10px; font-size:12.5px; border:1px solid #CBD5E1; border-radius:8px;" ${infoLocked ? 'readonly style="background-color: #f8fafc; cursor: not-allowed;"' : ''} oninput="window.onCompanyAddressInput(${index})" />
              ${companyMapBtnHtml(index, { companyAddress: plc.companyAddress, ...placementPinFor(comp, plc) }, !infoLocked)}
            </div>
            ${infoLocked ? '' : companyMapPinHtml(index, placementPinFor(comp, plc))}
          </div>

          <!-- เบอร์โทรศัพท์ -->
          <div>
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              เบอร์โทรติดต่อสถานประกอบการ
            </label>
            <input type="text" id="company-phone1-${index}" value="${escapeHtml(plc.companyPhone1 || '')}" placeholder="เช่น 02-xxx-xxxx หรือ 08x-xxx-xxxx" class="input-field" style="width:100%; padding:7px 10px; font-size:12.5px; border:1px solid #CBD5E1; border-radius:8px;" ${infoLocked ? 'readonly style="background-color: #f8fafc; cursor: not-allowed;"' : ''} />
          </div>

          <!-- เบอร์โทรศัพท์สำรอง -->
          <div>
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              เบอร์โทรติดต่อ (สำรอง)
            </label>
            <input type="text" id="company-phone2-${index}" value="${escapeHtml(plc.companyPhone2 || '')}" placeholder="เช่น 02-xxx-xxxx (ถ้ามี)" class="input-field" style="width:100%; padding:7px 10px; font-size:12.5px; border:1px solid #CBD5E1; border-radius:8px;" ${infoLocked ? 'readonly style="background-color: #f8fafc; cursor: not-allowed;"' : ''} />
          </div>

          <!-- Email -->
          <div>
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              Email สถานประกอบการ
            </label>
            <input type="email" id="company-email-${index}" value="${escapeHtml(plc.companyEmail || '')}" placeholder="hr@company.com" class="input-field" style="width:100%; padding:7px 10px; font-size:12.5px; border:1px solid #CBD5E1; border-radius:8px;" ${infoLocked ? 'readonly style="background-color: #f8fafc; cursor: not-allowed;"' : ''} />
          </div>

          <!-- รายละเอียดประกาศสหกิจของบริษัทที่เลือก (แสดงเมื่อเลือกบริษัทสหกิจแล้ว) -->
          <div id="coop-detail-box-${index}" style="display:none; align-items:flex-end; justify-content:flex-end; grid-column-end:-1;">
            <button type="button" onclick="window.openChecklistCoopDetail(${index}, this)" style="display:inline-flex; align-items:center; gap:6px; padding:8px 14px; font-size:12.5px; font-weight:700; color:#5B21B6; background:#F5F3FF; border:1px solid #C4B5FD; border-radius:8px; cursor:pointer; white-space:nowrap;">
              <span class="material-icons" style="font-size:18px;">visibility</span> ดูรายละเอียดประกาศ
            </button>
          </div>
        </div>
      </div>

      <!-- Progress Bar สรุปความคืบหน้าการกรอก -->
      <div style="padding:14px 24px; background:#F8FAFC; border-bottom:1px solid #E2E8F0; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
        <div style="font-size:13px; font-weight:700; color:#334155; display:flex; align-items:center; gap:6px;">
          <span class="material-icons" style="color:#2563EB; font-size:18px;">task_alt</span>
          <span>ความคืบหน้าการตรวจสอบข้อคำถาม Checklist:</span>
          <span id="progress-text-${index}" style="color:#2563EB;">0/0 ข้อ (0%)</span>
        </div>
        <div style="width:200px; max-width:100%; height:8px; background:#E2E8F0; border-radius:999px; overflow:hidden;">
          <div id="progress-bar-${index}" style="width:0%; height:100%; background:linear-gradient(90deg, #3B82F6, #10B981); border-radius:999px; transition:width 0.25s ease;"></div>
        </div>
      </div>
      ${sectionsHtml}
    </div>
  `;

  container.appendChild(card);
  showCoopLockNotice(index, cardCoopLock(index));
  renderCoopFields(index);
}

function addNewCompanyCard(name = '') {
  if (isDroppedStudent) return;
  const container = document.getElementById('companies-container');
  if (container) container.innerHTML = '';
  renderCompanyCard({ name: name, answers: [] }, 0);
}

window.toggleCompany = function(index) {
  const body = document.getElementById(`body-${index}`);
  const chevron = document.getElementById(`chevron-${index}`);
  if (body.style.display === 'none') {
    body.style.display = 'block';
    chevron.style.transform = 'rotate(0deg)';
  } else {
    body.style.display = 'none';
    chevron.style.transform = 'rotate(180deg)';
  }
};

document.getElementById('add-company-btn').addEventListener('click', async () => {
  if (isDroppedStudent) return;
  if (!confirm('ต้องการเคลียร์ฟอร์มเพื่อยื่น Checklist บริษัทแห่งใหม่ใช่หรือไม่? (ข้อมูลบริษัทเดิมที่ถูกปฏิเสธจะถูกเก็บไว้ใน Archive อัตโนมัติ)')) return;

  const rejected = (companiesData || []).find(c => c && c.id && c.checklistStatus === 'REJECTED');
  if (!rejected) {
    addNewCompanyCard('');
    return;
  }

  // เก็บบริษัทเดิมเข้า Archive ทันที แล้วโหลดหน้าใหม่ → ฟอร์มว่าง + ประวัติแสดงด้านล่าง
  const addBtn = document.getElementById('add-company-btn') as HTMLButtonElement | null;
  if (addBtn) addBtn.disabled = true;
  try {
    const res = await fetch(`/api/student/companies/${rejected.id}/archive`, { method: 'POST' });
    const data = await res.json();
    if (!data.success) {
      alert('⚠️ ' + (data.message || 'เก็บเข้าประวัติไม่สำเร็จ'));
      return;
    }
    window.location.href = '/checklist?new=1';
  } catch (err) {
    console.error('Error archiving rejected company:', err);
    alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
  } finally {
    if (addBtn) addBtn.disabled = false;
  }
});

// บันทึกข้อมูลบริษัท (ทีละ 1 แห่ง)
document.getElementById('save-all-btn').addEventListener('click', async () => {
  if (isDroppedStudent) {
    alert('บัญชีของคุณอยู่ในสถานะดรอปการฝึกงาน ไม่สามารถแก้ไขหรือบันทึก Checklist ได้');
    return;
  }
  const cards = document.querySelectorAll('.company-card');
  if (cards.length === 0) {
    alert('กรุณากรอกข้อมูลบริษัทอย่างน้อย 1 แห่ง');
    return;
  }

  const saveBtn = document.getElementById('save-all-btn');
  saveBtn.disabled = true;
  saveBtn.innerHTML = '<span class="material-icons text-3xl">hourglass_top</span> <span>กำลังบันทึกข้อมูล...</span>';

  try {
    const card = cards[0];
    const nameInput = card.querySelector('.company-name-input');
    const name = nameInput ? nameInput.value.trim() : '';
    if (!name || name === 'บริษัท...') {
      alert('กรุณาระบุชื่อสถานประกอบการให้เรียบร้อย');
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<span class="material-icons text-2xl">check_circle</span> <span>ยืนยันและส่งให้อาจารย์ที่ปรึกษาตรวจสอบ</span>';
      return;
    }

    // บริษัทในประกาศสหกิจ ยื่นเป็นฝึกงานไม่ได้ (BR-74.1) — API ตรวจซ้ำ
    const coopLock = cardCoopLock(0);
    if (coopLock) {
      showCoopLockNotice(0, coopLock);
      alert('🔒 ' + coopLock.message);
      if (nameInput) nameInput.focus();
      return;
    }

    const posInput = document.getElementById(`company-position-input-0`) as HTMLInputElement | null;
    const position = posInput ? posInput.value.trim() : '';
    const coopPosting = cardCoopPosting(0);
    if (cardProgramType(0) === 'COOP' && !coopPosting && coopBranches(0).length > 1) {
      alert('กรุณาเลือกจังหวัดของบริษัทสหกิจ');
      document.getElementById('company-province-select-0')?.focus();
      return;
    }
    if (!position) {
      alert('กรุณาระบุตำแหน่งที่เข้าฝึกงาน');
      if (posInput) posInput.focus();
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<span class="material-icons text-2xl">check_circle</span> <span>ยืนยันและส่งให้อาจารย์ที่ปรึกษาตรวจสอบ</span>';
      return;
    }

    const province = document.getElementById(`company-province-0`) ? document.getElementById(`company-province-0`).value.trim() : '';
    const contactPersonName = document.getElementById(`company-contact-name-0`) ? document.getElementById(`company-contact-name-0`).value.trim() : '';
    const contactPersonPosition = document.getElementById(`company-contact-pos-0`) ? document.getElementById(`company-contact-pos-0`).value.trim() : '';
    const companyAddress = document.getElementById(`company-address-0`) ? document.getElementById(`company-address-0`).value.trim() : '';
    const companyPhone1 = document.getElementById(`company-phone1-0`) ? document.getElementById(`company-phone1-0`).value.trim() : '';
    const companyPhone2 = document.getElementById(`company-phone2-0`) ? document.getElementById(`company-phone2-0`).value.trim() : '';
    const companyEmail = document.getElementById(`company-email-0`) ? document.getElementById(`company-email-0`).value.trim() : '';

    const answers = [];
    const checkboxes = card.querySelectorAll('.custom-checkbox');
    checkboxes.forEach(cb => {
      const itemId = cb.dataset.itemId;
      const detailInput = card.querySelector(`.detail-input[data-item-id="${itemId}"]`);
      answers.push({
        checklistItemId: itemId,
        checked: cb.checked,
        detail: detailInput ? detailInput.value.trim() : ''
      });
    });

    const companyId = card.dataset.companyId;
    const programType = card.dataset.programType === 'COOP' ? 'COOP' : 'INTERNSHIP';
    const coopPostingId = card.dataset.coopPostingId || '';
    if (!companyId && programType === 'COOP' && !coopPostingId) {
      alert('Checklist สหกิจศึกษา: กรุณาเลือกบริษัทจากรายการประกาศสหกิจ (พิมพ์ชื่อแล้วกดเลือก)');
      if (nameInput) nameInput.focus();
      return;
    }
    const payload = {
      name,
      programType,
      coopPostingId: coopPostingId || undefined,
      answers,
      position,
      province,
      contactPersonName,
      contactPersonPosition,
      companyAddress,
      companyPhone1,
      companyPhone2,
      companyEmail,
      ...getCompanyPin(0), // latitude / longitude จากหมุดบนแผนที่ (null = ไม่ได้ปัก)
      // รอบออกฝึก: ส่งเฉพาะกรณีมีให้เลือกหลายรอบ (รอบเดียว server ผูกให้อัตโนมัติ)
      internshipWindowId: (document.getElementById('internship-window-select') as HTMLSelectElement | null)?.value || undefined,
    };

    let res;
    if (companyId) {
      res = await fetch(`/api/student/companies/${companyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } else {
      res = await fetch(`${CHECKLIST_API}/companies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(STAFF_FILL ? { ...payload, staffFill: STAFF_FILL.meta } : payload)
      });
    }

    const data = await res.json();
    if (!data.success) {
      alert('⚠️ ' + (data.message || 'ไม่สามารถบันทึกได้'));
      if (data.needWindowSelection) {
        const sel = document.getElementById('internship-window-select') as HTMLSelectElement | null;
        if (sel) { sel.scrollIntoView({ behavior: 'smooth', block: 'center' }); sel.focus(); }
      }
      return;
    }

    alert('✅ ' + (data.message || 'บันทึกข้อมูล Checklist สถานประกอบการเรียบร้อยแล้ว'));
    if (STAFF_FILL) sessionStorage.removeItem('ict:staff-fill');
    window.location.href = STAFF_FILL ? `/admin-student-detail?id=${STAFF_FILL.id}&tab=checklist` : '/status-all';
  } catch (err) {
    console.error('Error saving companies:', err);
    alert('เกิดข้อผิดพลาดในการบันทึกข้อมูล');
  } finally {
    saveBtn.disabled = false;
    saveBtn.innerHTML = '<span class="material-icons text-2xl">check_circle</span> <span>ยืนยันและส่งให้อาจารย์ที่ปรึกษาตรวจสอบ</span>';
  }
});

// =====================================================================
// รอบออกฝึก: เปิดรอบเดียว = แสดงข้อความ (ผูกอัตโนมัติ) / หลายรอบ = dropdown ให้เลือก
// =====================================================================
function renderInternshipWindowBox(compData) {
  const saveBtn = document.getElementById('save-all-btn');
  const anchor = saveBtn ? saveBtn.parentElement : null;
  if (!anchor || !anchor.parentElement) return;

  let box = document.getElementById('internship-window-box');
  if (!box) {
    box = document.createElement('div');
    box.id = 'internship-window-box';
    box.style.cssText = 'max-width:720px; margin:24px auto 0;';
    anchor.parentElement.insertBefore(box, anchor);
  }

  const windows = Array.isArray(compData.openInternshipWindows) ? compData.openInternshipWindows : [];
  // รอบเดิมเลยกำหนดแล้ว แต่ยังมีรอบอื่นเปิด (SCRUM-189)
  const lateNote = compData.lateWindowNote
    ? `<div style="display:flex; gap:8px; align-items:flex-start; margin-bottom:10px; padding:12px 16px; background:#FEF2F2; border:1px solid #FECACA; border-radius:14px; color:#7F1D1D; font-size:13.5px; line-height:1.6;"><span class="material-icons" aria-hidden="true" style="font-size:20px;">info</span><span>${escapeHtml(compData.lateWindowNote)} หรือยื่นรอบถัดไปด้านล่าง</span></div>`
    : '';
  if (windows.length === 0) {
    box.innerHTML = '';
    box.style.display = 'none';
    return;
  }
  box.style.display = '';

  const closeText = (w) => w.closeDate ? ` • ยื่นได้ถึง ${new Date(w.closeDate + 'T00:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}` : '';
  const cohortText = (w) => (compData.isStraggler ? ` (รอบของรุ่น ${escapeHtml(w.cohortCode)})` : '') + (STAFF_FILL ? ` — ${escapeHtml(w.statusLabel || '')}` : '');

  if (windows.length === 1) {
    const w = windows[0];
    box.innerHTML = lateNote + `
      <div style="display:flex; align-items:center; gap:10px; padding:12px 16px; background:#EEF2FF; border:1px solid #C7D2FE; border-radius:14px;">
        <span class="material-icons" style="color:#4338CA;">event_available</span>
        <div style="font-size:13.5px; color:#1E1B4B;">
          ${STAFF_FILL ? 'รอบออกฝึกของนิสิต' : 'รอบออกฝึกของคุณ'}: <strong>${escapeHtml(w.label)}</strong>${cohortText(w)}
          <div style="font-size:12px; color:#4338CA; margin-top:2px;">ระบบเลือกให้อัตโนมัติ${closeText(w)}</div>
        </div>
      </div>`;
    return;
  }

  const assigned = windows.some(w => w.id === compData.assignedWindowId) ? compData.assignedWindowId : '';
  box.innerHTML = lateNote + `
    <div style="padding:14px 16px; background:#FFFBEB; border:1px solid #FCD34D; border-radius:14px;">
      <label for="internship-window-select" style="display:flex; align-items:center; gap:8px; font-size:13.5px; font-weight:800; color:#92400E; margin-bottom:6px;">
        <span class="material-icons" style="font-size:20px;">event</span>
        เลือกรอบออกฝึกงาน <span style="color:#DC2626;">*</span>
      </label>
      <div style="font-size:12px; color:#92400E; margin-bottom:8px;">
        ${STAFF_FILL
          ? 'เลือกรอบที่นิสิตจะออกฝึก — เลือกรอบที่เลยวันปิดแล้วได้'
          : compData.isStraggler
          ? 'คุณมีสิทธิ์เลือกรอบออกฝึกที่เปิดอยู่ของรุ่นถัดไปได้'
          : 'ขณะนี้เปิดรับหลายรอบพร้อมกัน — เลือกรอบที่คุณจะออกฝึก'}
      </div>
      <select id="internship-window-select" class="input-field" style="width:100%; padding:8px 10px; font-size:13px; border:1px solid #FCD34D; border-radius:10px; background:white;">
        <option value="">-- เลือกรอบออกฝึก --</option>
        ${windows.map(w => `<option value="${w.id}" ${w.id === assigned ? 'selected' : ''}>${escapeHtml(w.label)}${cohortText(w)}${closeText(w)}</option>`).join('')}
      </select>
    </div>`;
}

window.selectAllInSection = function(compIndex: number, sectionId: number) {
  const card = document.getElementById(`company-card-${compIndex}`);
  if (!card) return;
  const checkboxes = card.querySelectorAll(`input[type="checkbox"][data-section-id="${sectionId}"]`) as NodeListOf<HTMLInputElement>;
  
  // ตรวจสอบว่าถ้าติ๊กหมดแล้ว ให้เอาออก ถ้ายังไม่หมด ให้ติ๊กให้ครบ
  const allChecked = Array.from(checkboxes).every(cb => cb.checked);
  checkboxes.forEach(cb => {
    if (!cb.disabled) cb.checked = !allChecked;
  });

  if (window.updateChecklistProgress) window.updateChecklistProgress(compIndex);
};

window.updateChecklistProgress = function(compIndex: number) {
  const card = document.getElementById(`company-card-${compIndex}`);
  if (!card) return;
  const checkboxes = card.querySelectorAll('input.custom-checkbox') as NodeListOf<HTMLInputElement>;
  const total = checkboxes.length;
  if (total === 0) return;

  const checkedCount = Array.from(checkboxes).filter(cb => cb.checked).length;
  const pct = Math.round((checkedCount / total) * 100);

  const textEl = document.getElementById(`progress-text-${compIndex}`);
  const barEl = document.getElementById(`progress-bar-${compIndex}`);

  if (textEl) textEl.textContent = `ติ๊กแล้ว ${checkedCount}/${total} ข้อ (${pct}%)`;
  if (barEl) barEl.style.width = `${pct}%`;
};

// Auto update progress after render
const origRenderCompanyCard = renderCompanyCard;
renderCompanyCard = function(comp: any, index: number) {
  const card = origRenderCompanyCard(comp, index);
  setTimeout(() => {
    if (window.updateChecklistProgress) window.updateChecklistProgress(index);
  }, 50);
  return card;
};

loadData();



// =====================================================================
// แถบเลือกบริษัท: ยื่น Checklist ได้หลายบริษัท (แสดง/แก้ไขทีละ 1 บริษัท) + ปุ่มยื่นบริษัทเพิ่ม
// =====================================================================
const CKL_SWITCH_STATUS = {
  APPROVED: { text: 'อนุมัติแล้ว', bg: '#DCFCE7', fg: '#166534' },
  REJECTED: { text: 'ไม่อนุมัติ', bg: '#FEE2E2', fg: '#991B1B' },
  PENDING: { text: 'รอตรวจ', bg: '#FEF3C7', fg: '#92400E' },
};

function showFirstChecklistBlocked(text) {
  const box = document.getElementById('companies-container');
  if (box && box.parentElement && !document.getElementById('checklist-blocked-banner')) {
    const banner = document.createElement('div');
    banner.id = 'checklist-blocked-banner';
    banner.style.cssText = 'display:flex; align-items:flex-start; gap:10px; margin-bottom:24px; padding:14px 16px; background:#FEF2F2; border:1px solid #FECACA; border-left:4px solid #DC2626; border-radius:12px; color:#991B1B; font-size:13.5px; line-height:1.6;';
    banner.innerHTML = `<span class="material-icons" style="color:#DC2626;">lock</span><div><b>ยังยื่น Checklist ไม่ได้</b><br>${escapeHtml(text)}</div>`;
    box.parentElement.insertBefore(banner, box);
  }
  const saveBtn = document.getElementById('save-all-btn');
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.style.opacity = '0.55';
    saveBtn.style.cursor = 'not-allowed';
    saveBtn.innerHTML = '<span class="material-icons text-2xl">lock</span> <span>ยังยื่น Checklist ไม่ได้</span>';
  }
}

function setSubmitButtonLabel(text) {
  const saveBtn = document.getElementById('save-all-btn');
  if (saveBtn && !saveBtn.disabled) {
    saveBtn.innerHTML = `<span class="material-icons text-2xl">check_circle</span> <span>${escapeHtml(text)}</span>`;
  }
}

function renderCompanySwitcher(companies, shownId, compData) {
  const box = document.getElementById('company-switcher');
  if (!box) return;
  if (STAFF_FILL) { // กรอกแทน: ใบใหม่ใบเดียว ไม่ต้องสลับบริษัท
    box.style.display = 'none';
    return;
  }
  const canAdd = canAddCompanyFlag && !isDroppedStudent;
  // บริษัทเดียวและยื่นเพิ่มไม่ได้ → ไม่ต้องมีแถบ
  if (companies.length === 0 || (companies.length === 1 && !canAdd)) {
    box.style.display = 'none';
    return;
  }
  const chips = companies.map((c) => {
    const st = CKL_SWITCH_STATUS[c.checklistStatus] || CKL_SWITCH_STATUS.PENDING;
    const active = c.id === shownId;
    const chosen = compData.chosenCompanyId === c.id;
    const paused = Array.isArray(compData.pausedCompanyIds) && compData.pausedCompanyIds.includes(c.id);
    const isCoop = c.programType === 'COOP';
    return `
      <a href="/checklist?companyId=${c.id}" onclick="return window.switchChecklistCompany(${c.id})" aria-current="${active ? 'true' : 'false'}"
         style="display:inline-flex; align-items:center; gap:8px; padding:8px 12px; border-radius:10px; text-decoration:none;
                border:1.5px solid ${active ? '#4338CA' : '#E2E8F0'}; background:${active ? '#EEF2FF' : '#FFFFFF'}; color:#1E1B4B; font-size:13px; font-weight:${active ? 800 : 600};">
        <span class="material-icons" style="font-size:18px; color:${active ? '#4338CA' : '#94A3B8'};">business</span>
        <span style="max-width:260px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(c.name)}</span>
        ${isCoop ? '<span style="background:#EDE9FE; color:#5B21B6; font-size:10.5px; font-weight:700; padding:1px 7px; border-radius:999px;">สหกิจ</span>' : ''}
        ${chosen ? '<span style="background:#4338CA; color:#fff; font-size:10.5px; font-weight:700; padding:1px 7px; border-radius:999px;">ยื่นจริง</span>' : ''}
        ${paused ? '<span style="background:#F1F5F9; color:#475569; font-size:10.5px; font-weight:700; padding:1px 7px; border-radius:999px;">พักไว้</span>' : ''}
        <span style="background:${st.bg}; color:${st.fg}; font-size:10.5px; font-weight:700; padding:1px 7px; border-radius:999px;">${st.text}</span>
      </a>`;
  }).join('');
  const isNewForm = shownId === null;
  const addBtn = canAdd
    ? `<a href="/checklist?new=1" onclick="return window.switchChecklistCompany('new')" style="display:inline-flex; align-items:center; gap:6px; padding:8px 14px; border-radius:10px; text-decoration:none;
          border:1.5px dashed ${isNewForm ? '#16A34A' : '#86EFAC'}; background:${isNewForm ? '#F0FDF4' : '#FFFFFF'}; color:#166534; font-size:13px; font-weight:700;">
         <span class="material-icons" style="font-size:18px;">add_circle</span>ยื่นบริษัทเพิ่ม
       </a>`
    : '';
  const note = compData.needsCompanyChoice
    ? 'ยื่นหลายบริษัทอยู่ — เมื่ออาจารย์อนุมัติแล้ว ให้เลือกบริษัทฝึกงานที่ยื่นจริง 1 แห่งที่หน้า "สถานะทั้งหมด" (บริษัทอื่นจะพักไว้ ถ้าบริษัทที่ยื่นปฏิเสธ กลับมาเลือกได้)'
    : !canAdd && addCompanyBlockText
    ? addCompanyBlockText
    : 'ยื่น Checklist ได้ไม่จำกัด แต่ยื่นจริงได้ทีละ 1 ที่ (ฝึกงาน: เลือกบริษัทที่ยื่นจริง · สหกิจ: ส่งใบสมัครในแท็บสหกิจศึกษา)';
  box.style.display = 'block';
  box.innerHTML = `
    <div style="background:#FFFFFF; border:1px solid #E2E8F0; border-radius:16px; padding:14px 18px; margin-bottom:16px;">
      <div style="display:flex; align-items:center; gap:8px; margin-bottom:10px;">
        <span class="material-icons" style="color:#4338CA; font-size:20px;">apartment</span>
        <span style="font-size:14px; font-weight:800; color:#1E1B4B;">บริษัทที่ยื่น Checklist (${companies.length} แห่ง)</span>
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:8px;">${chips}${addBtn}</div>
      <p style="margin:10px 0 0; font-size:12px; color:#64748B; display:flex; gap:6px; align-items:flex-start;">
        <span class="material-icons" style="font-size:16px;">info</span><span>${escapeHtml(note)}</span>
      </p>
    </div>`;
}

const DEFAULT_SUBMIT_LABEL = 'ยืนยันและส่งให้อาจารย์ที่ปรึกษาตรวจสอบ';

// แสดงบริษัทในฟอร์ม (สลับบริษัทในหน้าเดิม ไม่โหลดหน้าใหม่) — target: id บริษัท / 'new' = ฟอร์มยื่นบริษัทเพิ่ม / 0 = ค่าเริ่มต้น
function showChecklistCompany(target) {
  const all = allCompaniesList || [];
  const container = document.getElementById('companies-container');
  if (!container) return;
  const activeList = all.filter(c => c.checklistStatus !== 'REJECTED');
  const shownComp = target === 'new'
    ? null
    : all.find(c => c.id === Number(target))
      || activeList[activeList.length - 1]
      || all[all.length - 1]
      || null;

  container.innerHTML = '';
  companiesData = [];
  checklistFormDirty = false;
  renderCompanySwitcher(all, shownComp ? shownComp.id : null, lastCompData);

  // คืนค่าปุ่มก่อน แล้วค่อยตั้งตามบริษัทที่แสดง
  const addBtn = document.getElementById('add-company-btn');
  if (addBtn) addBtn.style.display = 'none';
  const saveBtn = document.getElementById('save-all-btn') as HTMLButtonElement | null;
  if (saveBtn && !isDroppedStudent) {
    saveBtn.disabled = false;
    saveBtn.style.opacity = '';
    saveBtn.style.cursor = '';
    saveBtn.style.background = '';
    saveBtn.innerHTML = `<span class="material-icons text-2xl">check_circle</span> <span>${DEFAULT_SUBMIT_LABEL}</span>`;
  }

  if (shownComp) {
    companiesData = [shownComp];
    renderCompanyCard(shownComp, 0);
    // บริษัทที่ถูกอาจารย์ที่ปรึกษา REJECTED → ปุ่มปลดล็อกยื่นบริษัทใหม่
    if (addBtn && shownComp.checklistStatus === 'REJECTED' && !isDroppedStudent) {
      addBtn.style.display = 'inline-flex';
    }
    // อาจารย์ที่ปรึกษาอนุมัติแล้ว → ล็อกปุ่มบันทึก (ยกเว้นได้รับอนุญาตแก้ข้อมูลบริษัท/ผู้ติดต่อ)
    const infoEditAllowed = infoEditUnlockedIds.includes(shownComp.id);
    if (shownComp.checklistStatus === 'APPROVED' && saveBtn && infoEditAllowed && !isDroppedStudent) {
      saveBtn.innerHTML = '<span class="material-icons text-2xl">save</span> <span>บันทึกการแก้ไขข้อมูลบริษัท/ผู้ติดต่อ</span>';
    } else if (shownComp.checklistStatus === 'APPROVED' && saveBtn) {
      saveBtn.disabled = true;
      saveBtn.style.opacity = '0.85';
      saveBtn.style.cursor = 'default';
      saveBtn.style.background = '#10B981';
      saveBtn.innerHTML = '<span class="material-icons text-2xl">verified</span> <span>อาจารย์ที่ปรึกษาอนุมัติ Checklist แล้ว (ปิดการแก้ไขข้อมูล)</span>';
    }
  } else if (!isDroppedStudent) {
    addNewCompanyCard('');
    if (all.length > 0) setSubmitButtonLabel('ยื่น Checklist บริษัทนี้เพิ่ม (ส่งให้อาจารย์ที่ปรึกษาตรวจสอบ)');
  } else {
    container.innerHTML = '<div class="text-center text-gray-500 py-10 font-medium">ไม่มีข้อมูล Checklist บริษัทเดิมที่บันทึกไว้</div>';
  }
}

// คลิกแถบบริษัท → สลับในหน้าเดิม + อัปเดต URL (ปุ่มย้อนกลับของเบราว์เซอร์ใช้ได้)
window.switchChecklistCompany = function(target) {
  if (checklistFormDirty && !confirm('มีข้อมูลที่แก้ไขแต่ยังไม่บันทึก ต้องการสลับบริษัทหรือไม่? (ข้อมูลที่แก้จะหายไป)')) return false;
  const url = target === 'new' ? '/checklist?new=1' : `/checklist?companyId=${target}`;
  history.pushState({ checklistTarget: target }, '', url);
  showChecklistCompany(target);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  return false;
};

window.addEventListener('popstate', () => {
  const params = new URLSearchParams(window.location.search);
  showChecklistCompany(params.get('new') === '1' && canAddCompanyFlag ? 'new' : Number(params.get('companyId')) || 0);
});

// แก้ฟอร์มแล้ว → เตือนก่อนสลับบริษัท
document.getElementById('companies-container')?.addEventListener('input', () => { checklistFormDirty = true; });
document.getElementById('companies-container')?.addEventListener('change', () => { checklistFormDirty = true; });
