// ชุดสำหรับรูปประจำตัว — ใช้ทั้งหน้าต่าง "ใส่ชุดนิสิตให้รูป" (CR-089) และลิงก์โหลดไฟล์ชุดไปแต่งเอง (CR-088)
// ไฟล์อยู่ที่ public/documents/uniform : PNG พื้นใส 500x631 + ไฟล์ต้นฉบับ (Photoshop)
// เพิ่มชุดใหม่ = วางไฟล์ในโฟลเดอร์นั้น แล้วเพิ่มแถวใน UNIFORM_TEMPLATES
export const UNIFORM_DIR = "/documents/uniform";
export const UNIFORM_BACKGROUND = "background-purple.png";

/** ตำแหน่งวางหน้าบนชุด (พิกเซลในภาพ 500x631) วัดจากไฟล์ PNG ของชุดนั้น */
export interface UniformFit {
  /** จุดที่คางต้องอยู่ */
  chin: [number, number];
  /** ความสูงใบหน้า (หน้าผากถึงคาง) */
  faceH: number;
  /** ชุดมีปก: ปลายปกซ้าย / ขวา และจุดต่ำสุดของคอเสื้อ */
  tipL?: [number, number];
  tipR?: [number, number];
  neckBottom?: number;
  /** ชุดคลุมศีรษะ: จุดกลางช่องใบหน้า (ใช้แทนปก) */
  hole?: [number, number];
}

export interface UniformTemplate {
  /** ชื่อไฟล์ PNG (ไม่รวมนามสกุล) */
  key: string;
  name: string;
  original: string;
  /** ชื่อเลเยอร์ที่ต้องเปิดเอง เมื่อไฟล์ต้นฉบับมีหลายชุดในไฟล์เดียว */
  originalLayer?: string;
  fit: UniformFit;
}

export const UNIFORM_TEMPLATES: UniformTemplate[] = [
  { key: "student-male", name: "ชุดนิสิตชาย", original: "student-male.tif", fit: { chin: [247, 257], faceH: 180, tipL: [193, 263], tipR: [301, 265], neckBottom: 308 } },
  { key: "student-female", name: "ชุดนิสิตหญิง", original: "student-female.psd", fit: { chin: [246, 252], faceH: 176, tipL: [186, 254], tipR: [306, 254], neckBottom: 328 } },
  { key: "student-muslim", name: "ชุดนิสิตอิสลาม", original: "student-female.psd", originalLayer: "ชุดของนิสิตอิสลาม", fit: { chin: [249, 316], faceH: 228, hole: [249, 200] } },
  { key: "monk", name: "จีวรพระ", original: "monk.psd", fit: { chin: [240, 294], faceH: 188, tipL: [176, 308], tipR: [302, 305], neckBottom: 348 } },
];

function downloadItemHtml(t: UniformTemplate): string {
  const ext = t.original.split(".").pop()!;
  return `
          <li>
            <strong>${t.name}</strong>
            <a href="${UNIFORM_DIR}/${t.key}.png" download="${t.name}.png">PNG พื้นใส</a>
            <a href="${UNIFORM_DIR}/${t.original}" download="${t.name}.${ext}">Photoshop (.${ext})</a>
            ${t.originalLayer ? `<small>เปิดเลเยอร์ "${t.originalLayer}"</small>` : ""}
          </li>`;
}

/** รายการไฟล์ชุดให้โหลดไปแต่งเอง (อยู่ท้ายหน้าต่างใส่ชุด) */
const UNIFORM_DOWNLOADS_HTML = `
        <details class="suit-downloads">
          <summary>โหลดไฟล์ชุดไปแต่งเอง</summary>
          <p>วางรูปหน้าตรงไว้ด้านหลังชุดในแอปแต่งรูป เช่น Canva แล้วบันทึกเป็น JPG หรือ PNG ก่อนอัปโหลด</p>
          <ul>${UNIFORM_TEMPLATES.map(downloadItemHtml).join("")}
            <li><strong>พื้นหลังม่วง</strong> <a href="${UNIFORM_DIR}/${UNIFORM_BACKGROUND}" download="พื้นหลังม่วง.png">PNG</a></li>
          </ul>
        </details>`;

/** หน้าต่าง "ใส่ชุดนิสิตให้รูป" — การทำงานอยู่ที่ src/client/components/photo_suit.ts */
export const PHOTO_SUIT_DIALOG_HTML = `
  <dialog id="photo-suit-dialog" class="suit-dialog" aria-labelledby="photo-suit-title">
    <header class="suit-head">
      <h3 id="photo-suit-title">ใส่ชุดนิสิตให้รูป</h3>
      <button type="button" class="trn-icon-btn" data-suit-close aria-label="ปิด"><span class="material-icons">close</span></button>
    </header>
    <div class="suit-body">
      <div class="suit-result">
        <canvas id="photo-suit-canvas" width="500" height="631" tabindex="0" data-background="${UNIFORM_DIR}/${UNIFORM_BACKGROUND}" aria-label="ภาพผลลัพธ์ ลากหรือใช้ปุ่มลูกศรเพื่อเลื่อนใบหน้า"></canvas>
        <p id="photo-suit-status" class="suit-status" role="status"></p>
        <ul id="photo-suit-warnings" class="suit-warnings"></ul>
      </div>
      <div class="suit-controls">
        <section>
          <h4>1. รูปหน้าตรง</h4>
          <input type="file" id="photo-suit-file" accept="image/*" hidden />
          <button type="button" class="trn-btn trn-btn--ghost" id="photo-suit-pick">เลือกรูป</button>
          <small>ใช้รูปหน้าตรง แสงสว่าง เห็นทั้งศีรษะและไหล่</small>
        </section>
        <section>
          <h4>2. ชุด</h4>
          <div class="suit-list" id="photo-suit-list">${UNIFORM_TEMPLATES.map((t, i) => `
            <button type="button" data-suit="${t.key}" data-src="${UNIFORM_DIR}/${t.key}.png" data-fit='${JSON.stringify(t.fit)}' aria-pressed="${i === 0}"><img src="${UNIFORM_DIR}/${t.key}.png" alt="" loading="lazy" width="500" height="631" />${t.name.replace(/^ชุด/, "")}</button>`).join("")}
          </div>
        </section>
        <section>
          <h4>3. ปรับให้พอดี</h4>
          <small>ลากที่ภาพเพื่อเลื่อนใบหน้า</small>
          <label class="suit-slider">ขนาด <input type="range" id="photo-suit-zoom" min="70" max="140" value="100" /><output>100%</output></label>
          <label class="suit-slider">หมุน <input type="range" id="photo-suit-rot" min="-20" max="20" step="0.5" value="0" /><output>0°</output></label>
          <label class="suit-check" id="photo-suit-hair-row" hidden><input type="checkbox" id="photo-suit-hair" /> ให้ผมยาวอยู่หน้าเสื้อ</label>
          <details>
            <summary>ปรับแสงเพิ่มเติม</summary>
            <label class="suit-check"><input type="checkbox" id="photo-suit-auto" checked /> ปรับแสงและโทนสีให้อัตโนมัติ</label>
            <label class="suit-slider">แสง <input type="range" id="photo-suit-bright" min="-50" max="50" value="0" /><output>0</output></label>
          </details>
          <button type="button" class="suit-link" id="photo-suit-reset">กลับไปแบบที่ระบบจัดให้</button>
        </section>
${UNIFORM_DOWNLOADS_HTML}
      </div>
    </div>
    <footer class="suit-foot">
      <small>รูปถูกประมวลผลในเครื่องของคุณ และบันทึกเมื่อกด "ใช้รูปนี้" เท่านั้น</small>
      <button type="button" class="trn-btn trn-btn--ghost" data-suit-close>ยกเลิก</button>
      <button type="button" class="trn-btn trn-btn--primary" id="photo-suit-save" disabled>ใช้รูปนี้</button>
    </footer>
  </dialog>`;
