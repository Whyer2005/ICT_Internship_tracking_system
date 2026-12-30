// @ts-nocheck
// ===== หน้าต่าง "ใส่ชุดนิสิตให้รูป" (CR-089) =====
// หาใบหน้า → ตัดพื้นหลังและเสื้อเดิม → วางหลังชุดให้คอตรงปก → นิสิตปรับเอง → บันทึก
// ทำงานในเบราว์เซอร์ทั้งหมด (MediaPipe) รูปออกจากเครื่องเฉพาะตอนกด "ใช้รูปนี้"
// - เปิด: PhotoSuit.open({ currentUrl, onSave(file) → { ok, message?, url? } })
// - HTML และตำแหน่งวางของแต่ละชุด: src/components/pages/uniformTemplates.ts · CSS: main.css (.suit-*)
// - ไลบรารี: scripts/build-client.ts คัดลอกจาก node_modules · โมเดล: โหลดจาก Google ตอนเปิดครั้งแรก
(function () {
const W = 500, H = 631, CROP = 720;
const FACE_IN_CROP = CROP / 3; // ความสูงใบหน้า (หน้าผาก → คาง) ในภาพที่ตัดมา
const LIB = "/client-scripts/vendor/mediapipe";
const MODELS = "https://storage.googleapis.com/mediapipe-models";
const FACE_MODEL = `${MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`;
const PARTS_MODEL = `${MODELS}/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite`;
const MODELS_MB = 20;

const $ = (id) => document.getElementById(`photo-suit-${id}`);
const dialog = $("dialog");
if (!dialog) return;
const out = $("canvas").getContext("2d");
const DEFAULTS = { dx: 0, dy: 0, zoom: 1, rot: 0, hairFront: false, autoLight: true, bright: 0 };
const state = { suit: "", face: null, ...DEFAULTS };
const SUITS = {}, suits = {};
for (const b of $("list").children) SUITS[b.dataset.suit] = { ...JSON.parse(b.dataset.fit), src: b.dataset.src };
state.suit = Object.keys(SUITS)[0];
let landmarker, segmenter, background, engine = null, options = null, job = 0, shownUrl = "", saving = false;

const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const loadImage = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(`โหลดรูปไม่ได้: ${src}`)); i.src = src; });

// ---------- เตรียมเครื่องมือ (ครั้งแรกที่เปิดเท่านั้น) ----------
async function fetchModel(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`โหลดโมเดลไม่ได้ (${res.status})`);
  const parts = [], reader = res.body.getReader();
  let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); size += value.length; onBytes(value.length); }
  const all = new Uint8Array(size);
  let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}
function prepare() {
  if (engine) return engine;
  let bytes = 0;
  const progress = (n) => { bytes += n; if (!saving) status(`กำลังเตรียมเครื่องมือ (เฉพาะครั้งแรก) ${Math.min(99, Math.round(bytes / (MODELS_MB * 10486)))}%`); };
  status("กำลังเตรียมเครื่องมือ (เฉพาะครั้งแรก)...");
  engine = (async () => {
    const url = `${LIB}/vision_bundle.mjs`;
    const [vision, faceModel, partsModel, bg] = await Promise.all([
      import(url), fetchModel(FACE_MODEL, progress), fetchModel(PARTS_MODEL, progress), loadImage($("canvas").dataset.background),
      ...Object.keys(SUITS).map(async (k) => { suits[k] = await loadImage(SUITS[k].src); }),
    ]);
    const files = await vision.FilesetResolver.forVisionTasks(LIB);
    landmarker = await vision.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: faceModel, delegate: "CPU" }, runningMode: "IMAGE", numFaces: 2 });
    segmenter = await vision.ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetBuffer: partsModel, delegate: "CPU" }, runningMode: "IMAGE", outputConfidenceMasks: true, outputCategoryMask: false });
    background = bg;
    for (const k of Object.keys(SUITS)) if (SUITS[k].hole) SUITS[k].mask = holeMask(suits[k], SUITS[k].hole);
  })();
  engine.catch(() => { engine = null; });
  return engine;
}

// ช่องใบหน้าของชุดอิสลาม: ระบายจากกลางช่อง แล้วขยายเข้าใต้ผ้าเล็กน้อย
function holeMask(img, [sx, sy]) {
  const c = canvas(W, H), g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, W, H), a = d.data, seen = new Uint8Array(W * H), stack = [sy * W + sx];
  while (stack.length) {
    const p = stack.pop();
    if (seen[p] || a[p * 4 + 3] > 200) continue;
    seen[p] = 1;
    const x = p % W;
    if (x > 0) stack.push(p - 1);
    if (x < W - 1) stack.push(p + 1);
    if (p >= W) stack.push(p - W);
    if (p < W * (H - 1)) stack.push(p + W);
  }
  const m = canvas(W, H), mg = m.getContext("2d"), md = mg.createImageData(W, H);
  for (let i = 0; i < seen.length; i++) if (seen[i]) md.data[i * 4 + 3] = 255;
  mg.putImageData(md, 0, 0);
  const r = canvas(W, H), rg = r.getContext("2d");
  for (let k = 0; k < 16; k++) rg.drawImage(m, Math.round(4 * Math.cos(k * Math.PI / 8)), Math.round(4 * Math.sin(k * Math.PI / 8)));
  return r;
}

// ---------- ขอบภาพให้เนียนตามเส้นผมจริง (guided filter) ----------
function box(src, w, h, r) {
  const tmp = new Float32Array(w * h), dst = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0, n = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) { s += src[y * w + x + r]; n++; }
      if (x - r - 1 >= 0) { s -= src[y * w + x - r - 1]; n--; }
      if (x >= 0) tmp[y * w + x] = s / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) { s += tmp[(y + r) * w + x]; n++; }
      if (y - r - 1 >= 0) { s -= tmp[(y - r - 1) * w + x]; n--; }
      if (y >= 0) dst[y * w + x] = s / n;
    }
  }
  return dst;
}
function guided(I, p, w, h, r, eps) {
  const mul = (a, b) => a.map((v, i) => v * b[i]);
  const mI = box(I, w, h, r), mp = box(p, w, h, r), cII = box(mul(I, I), w, h, r), cIp = box(mul(I, p), w, h, r);
  const a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) { a[i] = (cIp[i] - mI[i] * mp[i]) / (cII[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i]; }
  const ma = box(a, w, h, r), mb = box(b, w, h, r);
  return ma.map((v, i) => v * I[i] + mb[i]);
}
function resize(mask, mw, mh, w, h) {
  if (mw === w && mh === h) return mask;
  const o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(mh - 1, Math.max(0, (y + .5) * mh / h - .5)), y0 = fy | 0, y1 = Math.min(mh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(mw - 1, Math.max(0, (x + .5) * mw / w - .5)), x0 = fx | 0, x1 = Math.min(mw - 1, x0 + 1), tx = fx - x0;
      o[y * w + x] = (mask[y0 * mw + x0] * (1 - tx) + mask[y0 * mw + x1] * tx) * (1 - ty) + (mask[y1 * mw + x0] * (1 - tx) + mask[y1 * mw + x1] * tx) * ty;
    }
  }
  return o;
}

// ---------- วิเคราะห์รูป ----------
async function process(source) {
  const warnings = [];
  const k0 = Math.min(1, 1800 / Math.max(source.width, source.height));
  const img = canvas(Math.round(source.width * k0), Math.round(source.height * k0));
  img.getContext("2d").drawImage(source, 0, 0, img.width, img.height);

  const found = landmarker.detect(img).faceLandmarks;
  if (!found.length) throw new PhotoError("ไม่พบใบหน้าในรูป ใช้รูปหน้าตรงที่เห็นหน้าชัด");
  if (found.length > 1) warnings.push("พบมากกว่า 1 ใบหน้า ระบบใช้ใบหน้าแรกที่พบ");
  const P = (i) => [found[0][i].x * img.width, found[0][i].y * img.height];
  const top = P(10), chin = P(152), eyeL = P(33), eyeR = P(263), cheekL = P(234), cheekR = P(454), nose = P(1);
  const roll = Math.atan2(eyeR[1] - eyeL[1], eyeR[0] - eyeL[0]);
  const faceH = Math.hypot(chin[0] - top[0], chin[1] - top[1]);
  const yaw = Math.hypot(nose[0] - cheekL[0], nose[1] - cheekL[1]) / Math.hypot(cheekR[0] - cheekL[0], cheekR[1] - cheekL[1]);
  if (yaw < .36 || yaw > .64) warnings.push("หน้าหันข้าง ใช้รูปหน้าตรงจะเนียนกว่า");
  if (faceH < 130) warnings.push("ใบหน้าในรูปเล็กเกินไป ภาพจะไม่คม");

  // ตัดเฉพาะช่วงหัว-คอ และหมุนให้หน้าตั้งตรงก่อนแยกส่วน (ตัวแยกส่วนทำงานที่ 256 px จึงต้องให้หน้าใหญ่ที่สุด)
  const k = FACE_IN_CROP / faceH, cx = (top[0] + chin[0]) / 2, cy = (top[1] + chin[1]) / 2;
  const place = (g) => { g.translate(CROP / 2, CROP / 2); g.rotate(-roll); g.scale(k, k); g.translate(-cx, -cy); };
  const crop = canvas(CROP, CROP), cg = crop.getContext("2d", { willReadFrequently: true });
  cg.fillStyle = "#808080"; cg.fillRect(0, 0, CROP, CROP); cg.save(); place(cg); cg.drawImage(img, 0, 0); cg.restore();
  const inside = canvas(CROP, CROP), ig = inside.getContext("2d"); ig.save(); place(ig); ig.fillRect(0, 0, img.width, img.height); ig.restore();
  const map = ([x, y]) => { const c = Math.cos(-roll), s = Math.sin(-roll), X = (x - cx) * k, Y = (y - cy) * k; return [CROP / 2 + X * c - Y * s, CROP / 2 + X * s + Y * c]; };
  const chinC = map(chin), jawL = map(P(172)), jawR = map(P(397)), jawY = Math.min(jawL[1], jawR[1]), faceW = Math.hypot(...[0, 1].map((i) => map(cheekR)[i] - map(cheekL)[i]));

  const masks = segmenter.segment(crop).confidenceMasks.map((m) => { const r = resize(m.getAsFloat32Array().slice(), m.width, m.height, CROP, CROP); m.close(); return r; });
  const [, hair, body, face, , other] = masks; // 0 พื้นหลัง · 1 ผม · 2 ผิวตัว · 3 ผิวหน้า · 4 เสื้อผ้า · 5 อื่น ๆ (แว่น ฯลฯ)
  const px = cg.getImageData(0, 0, CROP, CROP), rgb = px.data, inA = ig.getImageData(0, 0, CROP, CROP).data, n = CROP * CROP;
  const lum = new Float32Array(n), sum = new Float32Array(n);
  let faceLum = 0, faceN = 0;
  for (let i = 0; i < n; i++) {
    lum[i] = (rgb[i * 4] * .299 + rgb[i * 4 + 1] * .587 + rgb[i * 4 + 2] * .114) / 255;
    sum[i] = hair[i] + body[i] + face[i] + ((i / CROP | 0) < chinC[1] ? other[i] : 0);
    if (face[i] > .8) { faceLum += lum[i]; faceN++; }
  }
  if (faceN && faceLum / faceN < .32) warnings.push("รูปค่อนข้างมืด");
  const fine = guided(lum, sum, CROP, CROP, 7, 1e-3);
  // เก็บเฉพาะส่วนที่ต่อกับใบหน้า (ตัดเศษสีที่หลุดอยู่ข้าง ๆ)
  const keep = new Uint8Array(n), stack = [(CROP / 2 | 0) * CROP + (CROP / 2 | 0)];
  while (stack.length) {
    const i = stack.pop(); if (keep[i] || sum[i] < .4) continue;
    keep[i] = 1; const x = i % CROP;
    if (x > 0) stack.push(i - 1); if (x < CROP - 1) stack.push(i + 1); if (i >= CROP) stack.push(i - CROP); if (i < n - CROP) stack.push(i + CROP);
  }
  const near = box(Float32Array.from(keep), CROP, CROP, 5);
  const alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) alpha[i] = smooth(.35, .9, fine[i]) * smooth(0, .15, near[i]) * inA[i * 4 + 3] / 255;
  const layer = (weight) => {
    const c = canvas(CROP, CROP), g = c.getContext("2d"), d = g.createImageData(CROP, CROP);
    d.data.set(rgb);
    for (let i = 0; i < n; i++) d.data[i * 4 + 3] = 255 * (typeof weight === "function" ? alpha[i] * weight(i) : weight[i]);
    g.putImageData(d, 0, 0); return c;
  };
  const row = (i) => i / CROP | 0;
  const share = (v, i) => Math.min(1, v / Math.max(.001, sum[i]));
  // ไม่รวมผิวตัว (คอ/ไหล่) เพราะจะเหลือเป็นแง่งข้างกราม · หูอยู่ในชั้นผิวหน้าอยู่แล้ว
  const head = layer((i) => smooth(.3, .75, share(hair[i] + face[i] + (row(i) < chinC[1] ? other[i] : 0), i)));
  const skin = layer((i) => share(face[i] + body[i] + (row(i) < chinC[1] ? other[i] : 0), i));
  const hairOnly = layer((i) => row(i) < chinC[1] ? 0 : share(hair[i], i));

  // คอ: ใช้ผิวจริงเท่าที่เห็น แล้วค่อย ๆ กลืนกับสีผิวที่ระบบเติมลงไปถึงก้นคอเสื้อ (เสื้อเดิมปิดคอไว้ไม่เท่ากัน)
  let neckY = Math.round(chinC[1]);
  for (let y = neckY; y < Math.min(CROP, chinC[1] + FACE_IN_CROP * .55); y++) {
    let s = 0; for (let x = -25; x <= 25; x++) { const i = y * CROP + Math.round(chinC[0]) + x; s += (body[i] + face[i]) * keep[i] * inA[i * 4 + 3] / 255; }
    if (s / 51 < .75) break; neckY = y;
  }
  const fade = FACE_IN_CROP * .14, neckA = new Float32Array(n);
  for (let i = 0; i < n; i++) if (row(i) > jawY - 20) neckA[i] = alpha[i] * share(body[i] + face[i], i) * (1 - smooth(neckY - fade, neckY - 2, row(i)));
  const neck = layer(box(neckA, CROP, CROP, 11).map((v, i) => Math.min(smooth(.5, .98, v), neckA[i] * 1.2))); // ขอบข้างนุ่ม ไม่เห็นรอยต่อ
  const pick = (test) => { const v = [[], [], []]; for (let i = 0; i < n; i += 3) if (test(i, i % CROP - chinC[0], row(i) - chinC[1])) for (let c = 0; c < 3; c++) v[c].push(rgb[i * 4 + c]); return v[0].length > 150 ? v.map((q) => q.sort((x, y) => x - y)[q.length >> 1]) : null; };
  const cheek = pick((i, x, y) => y < -10 && y > -FACE_IN_CROP * .3 && Math.abs(x) < faceW * .35 && face[i] > .85) || [205, 165, 140];
  const under = pick((i, x, y) => y > 6 && row(i) < neckY && Math.abs(x) < faceW * .25 && body[i] + face[i] > .85 && inA[i * 4 + 3] > 250) || cheek.map((v) => v * .8);
  const tone = under.map((v, c) => v * .45 + cheek[c] * .55 * .93); // คอใต้คางมืดกว่าหน้า จึงผสมกับสีแก้มให้ใกล้กัน
  // แสงของรูป: ความสว่างวัดจากส่วนที่สว่างสุดของหน้า และสีเพี้ยนวัดจากตาขาว — ไม่ได้วัดจากสีผิว ผิวเข้มจึงไม่ถูกทำให้ขาว
  const bright = []; for (let i = 0; i < n; i += 2) if (face[i] > .85 && keep[i]) bright.push(lum[i]);
  const peak = bright.sort((x, y) => x - y)[Math.floor(bright.length * .98)] || .9;
  const eyes = [[33, 160, 158, 133, 153, 144], [362, 385, 387, 263, 373, 380]].flatMap((ids) => {
    const pts = ids.map((i) => map(P(i))), path = new Path2D(); pts.forEach((q, j) => path[j ? "lineTo" : "moveTo"](q[0], q[1])); path.closePath();
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), o = [];
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) if (cg.isPointInPath(path, x, y)) { const q = (y * CROP + x) * 4; o.push([rgb[q], rgb[q + 1], rgb[q + 2]]); }
    return o;
  }).sort((x, y) => y[0] + y[1] + y[2] - x[0] - x[1] - x[2]);
  const white = eyes.slice(Math.floor(eyes.length * .05), Math.floor(eyes.length * .3)).filter((q) => (Math.max(...q) - Math.min(...q)) / Math.max(...q) < .65);
  const light = { gain: Math.min(2.4, Math.max(.95, 1 + (.86 / peak - 1) * .8)), wb: [1, 1, 1] };
  if (white.length > 25) {
    const m = [0, 1, 2].map((c) => white.reduce((s, q) => s + q[c], 0) / white.length), g = (m[0] + m[1] + m[2]) / 3;
    // ตาขาวปกติอมอุ่นเล็กน้อย และต่างไม่เกิน 5% ถือว่าแสงปกติ ไม่ต้องแก้
    light.wb = m.map((v, c) => { const x = [1.055, 1, .945][c] * g / v - 1; return Math.min(1.2, Math.max(.85, 1 + Math.sign(x) * Math.max(0, Math.abs(x) - .05) * .7)); });
  }
  let hairTop = 0; while (hairTop < CROP / 2) { let c = 0; for (let x = 0; x < CROP; x++) if (alpha[hairTop * CROP + x] > .5) c++; if (c > 12) break; hairTop++; }

  // ผมชนขอบรูปต้นฉบับ = รูปถูกครอปชิดเกินไป
  let cut = 0, longHair = 0;
  for (let i = 3 * CROP + 3; i < n - 3 * CROP - 3; i++) if (hair[i] > .6 && keep[i]) {
    if (Math.min(inA[(i - 3 * CROP) * 4 + 3], inA[(i - 3) * 4 + 3], inA[(i + 3) * 4 + 3]) < 128) cut++;
    if (row(i) > chinC[1] + 20) longHair++;
  }
  if (cut > 60) warnings.push("รูปต้นฉบับครอปชิดเกินไป ผมบางส่วนขาด ใช้รูปที่เห็นทั้งศีรษะและไหล่จะดีกว่า");
  state.face = { light, head, skin, hairOnly, neck, tone, jawL, jawR, hairTop, chin: chinC, longHair: longHair > 2500 };
  return warnings;
}

// ---------- วาดผลลัพธ์ ----------
// ย่อหัวลงถ้าผมจะชนขอบบน (เว้นไว้ 22 px)
function scaleOf(suit) {
  const base = suit.faceH / FACE_IN_CROP, f = state.face;
  return (suit.mask ? base : Math.min(base, (suit.chin[1] - 22) / (f.chin[1] - f.hairTop))) * state.zoom;
}
function toOut([x, y], suit) {
  const f = state.face, s = scaleOf(suit), a = state.rot * Math.PI / 180, X = (x - f.chin[0]) * s, Y = (y - f.chin[1]) * s;
  return [suit.chin[0] + state.dx + X * Math.cos(a) - Y * Math.sin(a), suit.chin[1] + state.dy + X * Math.sin(a) + Y * Math.cos(a)];
}
// ปรับแสง/โทนสีเฉพาะตัวคน (ไม่แตะชุดและพื้นหลัง)
function relight(c) {
  const auto = state.autoLight ? state.face.light : { gain: 1, wb: [1, 1, 1] };
  const k = auto.wb.map((v) => v * auto.gain * (1 + state.bright / 200)); // แถบแสง ±25%
  if (k.every((v) => Math.abs(v - 1) < .01)) return c;
  const lut = k.map((v) => Uint8ClampedArray.from({ length: 256 }, (_, i) => { const x = i / 255 * v; return 255 * (x < .8 || v <= 1 ? x : .8 + .2 * Math.tanh((x - .8) / .2)); }));
  const g = c.getContext("2d"), d = g.getImageData(0, 0, W, H), a = d.data;
  for (let i = 0; i < a.length; i += 4) if (a[i + 3]) { a[i] = lut[0][a[i]]; a[i + 1] = lut[1][a[i + 1]]; a[i + 2] = lut[2][a[i + 2]]; }
  g.putImageData(d, 0, 0); return c;
}
function person(draw) { const c = canvas(W, H), g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; draw(g); return relight(c); }
function drawNeck(to, suit) {
  const f = state.face, c = canvas(W, H), g = c.getContext("2d"), L = toOut(f.jawL, suit), R = toOut(f.jawR, suit), chin = toOut(f.chin, suit);
  const inset = (R[0] - L[0]) * .04, tl = [suit.tipL[0] + 4, suit.tipL[1] + 7], tr = [suit.tipR[0] - 4, suit.tipR[1] + 7], bottom = suit.neckBottom + 12;
  g.imageSmoothingQuality = "high";
  g.beginPath(); g.moveTo(L[0] + inset, L[1]);
  g.quadraticCurveTo(L[0] + inset * 1.6, (L[1] + tl[1]) / 2 + 12, tl[0], tl[1]); g.lineTo(tl[0] + 12, bottom); g.lineTo(tr[0] - 12, bottom); g.lineTo(tr[0], tr[1]);
  g.quadraticCurveTo(R[0] - inset * 1.6, (R[1] + tr[1]) / 2 + 12, R[0] - inset, R[1]); g.closePath();
  const rgb = (k) => `rgb(${f.tone.map((v) => Math.round(Math.min(255, v * k))).join(",")})`;
  const v = g.createLinearGradient(0, chin[1], 0, bottom); v.addColorStop(0, rgb(.8)); v.addColorStop(.45, rgb(.98)); v.addColorStop(1, rgb(1.04));
  g.fillStyle = v; g.fill();
  g.globalCompositeOperation = "source-atop";
  drawLayer(g, f.neck, suit);
  const h = g.createLinearGradient(tl[0], 0, tr[0], 0); // เงาข้างคอ
  h.addColorStop(0, "rgba(40,15,5,.22)"); h.addColorStop(.28, "rgba(40,15,5,0)"); h.addColorStop(.72, "rgba(40,15,5,0)"); h.addColorStop(1, "rgba(40,15,5,.22)");
  g.fillStyle = h; g.fillRect(0, 0, W, H);
  to.drawImage(c, 0, 0);
}
function place(g, suit) {
  const f = state.face, s = scaleOf(suit);
  g.translate(suit.chin[0] + state.dx, suit.chin[1] + state.dy);
  g.rotate(state.rot * Math.PI / 180); g.scale(s, s); g.translate(-f.chin[0], -f.chin[1]);
}
function drawLayer(g, img, suit) { g.save(); place(g, suit); g.drawImage(img, 0, 0); g.restore(); }

function render() {
  if (!background) return;
  const suit = SUITS[state.suit], f = state.face;
  out.imageSmoothingQuality = "high";
  out.drawImage(background, 0, 0, W, H);
  if (f && suit.mask) {
    const c = canvas(W, H), g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.fillStyle = "#cfcbdd"; g.fillRect(0, 0, W, H); // ผ้ารองด้านใน กันเห็นพื้นหลังในช่องหน้า
    g.drawImage(person((q) => drawLayer(q, f.skin, suit)), 0, 0);
    g.globalCompositeOperation = "destination-in"; g.drawImage(suit.mask, 0, 0);
    out.drawImage(c, 0, 0);
  } else if (f) {
    out.drawImage(person((q) => { drawNeck(q, suit); drawLayer(q, f.head, suit); }), 0, 0);
  }
  out.drawImage(suits[state.suit], 0, 0);
  if (f && !suit.mask && state.hairFront) out.drawImage(person((q) => drawLayer(q, f.hairOnly, suit)), 0, 0);
}

// ---------- หน้าต่าง ----------
function status(text) { $("status").textContent = text; }
function warn(list, bad) { $("warnings").replaceChildren(...list.map((t) => Object.assign(document.createElement("li"), { textContent: t, className: bad ? "is-bad" : "" }))); }
function sync() {
  const show = (id, value, text) => { $(id).value = value; $(id).nextElementSibling.textContent = text; };
  show("zoom", Math.round(state.zoom * 100), `${Math.round(state.zoom * 100)}%`);
  show("rot", state.rot, `${state.rot}°`);
  show("bright", state.bright, state.bright > 0 ? `+${state.bright}` : String(state.bright));
  $("hair").checked = state.hairFront; $("auto").checked = state.autoLight;
  $("hair-row").hidden = !(state.face && state.face.longHair && !SUITS[state.suit].hole);
  $("pick").textContent = state.face ? "เปลี่ยนรูป" : "เลือกรูป";
  $("reset").disabled = !state.face; $("save").disabled = !state.face || saving;
  for (const b of $("list").children) b.setAttribute("aria-pressed", String(b.dataset.suit === state.suit));
  render();
}
function reset() { Object.assign(state, DEFAULTS); sync(); }

/** source = ไฟล์ที่นิสิตเลือก หรือ URL ของรูปประจำตัวปัจจุบัน */
async function useSource(source) {
  const mine = ++job, isUrl = typeof source === "string";
  warn([]);
  try { await prepare(); } catch (err) {
    console.error("photo suit prepare error:", err);
    if (mine === job) { status(""); warn(["เตรียมเครื่องมือไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วเลือกรูปอีกครั้ง หรือโหลดไฟล์ชุดไปแต่งเองด้านล่าง"], true); sync(); }
    return;
  }
  if (mine !== job) return;
  if (!source) { status("เลือกรูปหน้าตรงเพื่อเริ่ม"); sync(); return; }
  status("กำลังจัดรูป...");
  let bitmap;
  try {
    let blob = source;
    if (isUrl) { const res = await fetch(source); if (!res.ok) throw new Error(String(res.status)); blob = await res.blob(); }
    bitmap = await createImageBitmap(blob);
  } catch (err) {
    if (mine !== job) return;
    status(state.face ? "ยังแสดงรูปเดิมอยู่" : "");
    warn([isUrl ? "เปิดรูปประจำตัวปัจจุบันไม่ได้ กรุณาเลือกรูปใหม่" : "เปิดไฟล์รูปนี้ไม่ได้ ใช้ไฟล์ JPG หรือ PNG"], true);
    return;
  }
  await new Promise((r) => setTimeout(r, 30)); // ให้ข้อความ "กำลังจัดรูป" ขึ้นก่อน
  if (mine !== job) return;
  try {
    const list = await process(bitmap);
    status("ระบบจัดให้แล้ว ปรับต่อได้"); warn(list); reset();
  } catch (err) {
    if (!(err instanceof PhotoError)) console.error("photo suit error:", err);
    state.face = null; status(""); warn([err instanceof PhotoError ? err.message : "จัดรูปนี้ไม่สำเร็จ ลองใช้รูปอื่น"], true); reset();
  }
}
class PhotoError extends Error {}

function open(opts) {
  options = opts || {};
  dialog.showModal();
  const url = options.currentUrl || "";
  if (state.face && url === shownUrl) { sync(); return; } // เปิดซ้ำด้วยรูปเดิม: ทำต่อจากที่ค้างไว้
  shownUrl = url; state.face = null; Object.assign(state, DEFAULTS); sync();
  useSource(url || null);
}
function close() { if (!saving) dialog.close(); }

async function save() {
  if (!state.face || saving) return;
  saving = true; sync(); status("กำลังบันทึก..."); warn([]);
  let result;
  try {
    const blob = await new Promise((r) => $("canvas").toBlob(r, "image/jpeg", .93));
    result = await options.onSave(new File([blob], "profile-uniform.jpg", { type: "image/jpeg" }));
  } catch (err) { console.error("photo suit save error:", err); }
  saving = false; sync();
  if (result && result.ok) { shownUrl = result.url || shownUrl; status("ระบบจัดให้แล้ว ปรับต่อได้"); dialog.close(); return; }
  status(""); warn([(result && result.message) || "บันทึกรูปไม่สำเร็จ ลองใหม่อีกครั้ง"], true);
}

dialog.querySelectorAll("[data-suit-close]").forEach((b) => b.addEventListener("click", close));
dialog.addEventListener("cancel", (e) => { if (saving) e.preventDefault(); });
dialog.addEventListener("click", (e) => { if (e.target === dialog) close(); });
$("pick").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) useSource(f); });
$("list").addEventListener("click", (e) => { const b = e.target.closest("[data-suit]"); if (b) { state.suit = b.dataset.suit; sync(); } });
$("zoom").addEventListener("input", (e) => { state.zoom = e.target.value / 100; sync(); });
$("rot").addEventListener("input", (e) => { state.rot = Number(e.target.value); sync(); });
$("bright").addEventListener("input", (e) => { state.bright = Number(e.target.value); sync(); });
$("auto").addEventListener("change", (e) => { state.autoLight = e.target.checked; sync(); });
$("hair").addEventListener("change", (e) => { state.hairFront = e.target.checked; sync(); });
$("reset").addEventListener("click", reset);
$("save").addEventListener("click", save);

const view = $("canvas");
let drag = null;
view.addEventListener("pointerdown", (e) => { if (!state.face) return; drag = [e.clientX, e.clientY]; view.setPointerCapture(e.pointerId); });
view.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const k = W / view.getBoundingClientRect().width; // หน้าเว็บมี zoom จึงต้องใช้ขนาดที่แสดงจริง
  state.dx += (e.clientX - drag[0]) * k; state.dy += (e.clientY - drag[1]) * k; drag = [e.clientX, e.clientY]; render();
});
for (const type of ["pointerup", "pointercancel"]) view.addEventListener(type, () => { drag = null; });
view.addEventListener("wheel", (e) => { if (!state.face) return; e.preventDefault(); state.zoom = Math.min(1.4, Math.max(.7, state.zoom * (e.deltaY < 0 ? 1.02 : .98))); sync(); }, { passive: false });
view.addEventListener("keydown", (e) => {
  const step = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
  if (!step || !state.face) return;
  e.preventDefault(); state.dx += step[0]; state.dy += step[1]; render();
});

window.PhotoSuit = { open };
})();
