// หน้าต่างรายละเอียดประกาศสหกิจ (แท็บสหกิจศึกษา + หน้า Checklist) — เนื้อหาเติมโดย src/client/components/coop_posting_detail.ts
export const COOP_DETAIL_MODAL_HTML = `        <div id="coop-detail-modal" role="dialog" aria-modal="true" aria-labelledby="coop-detail-title" style="display:none; position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:1000; justify-content:center; align-items:center; backdrop-filter:blur(4px);">
          <div style="background:#FFFFFF; border-radius:20px; padding:22px 24px; width:620px; max-width:94%; max-height:88vh; overflow-y:auto; box-shadow:0 20px 50px rgba(15,23,42,0.25);">
            <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px;">
              <div style="min-width:0;">
                <h3 id="coop-detail-title" style="font-size:17px; font-weight:800; margin:0; color:#1E1B4B;"></h3>
                <div id="coop-detail-subtitle" style="font-size:12.5px; color:#64748B; margin-top:2px;"></div>
              </div>
              <button type="button" id="coop-detail-close" aria-label="ปิดหน้าต่าง" style="background:none; border:none; color:#64748B; cursor:pointer; display:flex; align-items:center;">
                <span class="material-icons" style="font-size:22px;">close</span>
              </button>
            </div>
            <div id="coop-detail-body" style="margin-top:12px;"></div>
          </div>
        </div>`;
