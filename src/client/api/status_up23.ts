// =====================================================================
// ตรวจสอบโครงสร้างหลักสูตร (UP23) ฝั่งนิสิต — SCRUM-159 · ประชุม 15 ธ.ค. 2569
// อยู่ในหน้าข้อมูลส่วนตัว (/status-all) card "ข้อมูลการศึกษา / ทะเบียนประวัติ" ต่อจากชั้นปี / GPAX
// server: GET / PUT /api/student/curriculum-check · กติกา src/utils/curriculumCheck.ts
// ส่งสถานะให้ sidebar (status_all_tabs.js) ผ่าน event "status-all:up23-state"
// =====================================================================
(function () {
  type Course = { code: string; name: string; grade: string; term: string };
  type CheckView = {
    round: number;
    hasFailed: boolean;
    failedCourses: Course[];
    fileUrl: string | null;
    fileName: string | null;
    updatedAt: string;
    allowedAt?: string | null; // อาจารย์ที่ปรึกษาอนุญาตให้ทำต่อแม้ติดวิชา
    allowedBy?: string | null;
  };
  type Payload = {
    success: boolean;
    message?: string;
    noStudent?: boolean;
    round: number;
    check: CheckView | null;
    locked: boolean; // แก้เองไม่ได้: ติดวิชา หรือยื่น Checklist แล้ว
    lockedMessage?: string;
    editUnlocked?: boolean; // อาจารย์ที่ปรึกษาเปิดให้แก้ 1 ครั้ง
    blocked?: boolean; // ติดวิชา รออาจารย์ที่ปรึกษาอนุญาต → ยื่น Checklist / สมัครสหกิจไม่ได้
    blockedMessage?: string;
    needsConfirm: boolean;
    history: CheckView[];
    grades: Array<{ code: string; label: string }>;
    yearOptions?: number[]; // ปีการศึกษาที่เลือกได้ (ปีที่เข้าเรียน–ปัจจุบัน) เรียงปีล่าสุดก่อน
    maxCourses: number;
    regUrl: string;
    regPath: string;
  };

  let data: Payload | null = null;
  let loadError = "";
  let editing = false; // ตรวจแล้วและยังแก้ได้: กด "แก้ไข" เพื่อเปิดฟอร์ม
  let draftFailed: boolean | null = null;
  let draftCourses: Course[] = [];
  let draftFile: File | null = null;
  let saving = false;
  let flash = "";
  // ต้องกดปุ่ม "ตรวจสอบโครงสร้างหลักสูตร" (เปิด REG) ก่อน ตัวเลือกติด/ไม่ติดวิชาจึงจะขึ้น — บังคับกดทุกครั้ง (รีเซ็ตหลังบันทึก / โหลดหน้าใหม่)
  let regOpened = false;

  const esc = (v: unknown) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
  const el = (id: string) => document.getElementById(id);
  const emptyCourse = (): Course => ({ code: "", name: "", grade: "", term: "" });
  // เกรดที่เลิกใช้แล้ว (W / ยังไม่ได้ลงทะเบียน) ไม่อยู่ในรายการ แต่ข้อมูลเดิมยังต้องแสดงได้
  const gradeLabel = (code: string) =>
    data?.grades.find((g) => g.code === code)?.label || (code === "NOT_REGISTERED" ? "ยังไม่ได้ลงทะเบียน" : code) || "-";
  // ภาคเรียนเก็บรวมเป็น "1/2568" — แยกเป็น 2 ช่องตอนแสดงและกรอก (3 = ภาคฤดูร้อน)
  const SEMESTERS = [{ code: "1", label: "1" }, { code: "2", label: "2" }, { code: "3", label: "ฤดูร้อน" }];
  const splitTerm = (term: string): [string, string] => {
    const [semester = "", year = ""] = String(term || "").split("/");
    return [semester, year];
  };
  const semesterLabel = (code: string) => SEMESTERS.find((s) => s.code === code)?.label || code || "-";

  function emitState(): void {
    const c = data?.check || null;
    window.dispatchEvent(
      new CustomEvent("status-all:up23-state", {
        detail: { done: Boolean(c), hasFailed: Boolean(c?.hasFailed), failedCount: c?.failedCourses?.length || 0, blocked: Boolean(data?.blocked) },
      })
    );
  }

  function pill(bg: string, fg: string, text: string): string {
    return `<span style="display:inline-flex; align-items:center; gap:4px; font-size:11.5px; font-weight:700; padding:2px 10px; border-radius:999px; background:${bg}; color:${fg};">${text}</span>`;
  }

  function statusPill(): string {
    if (!data) return "";
    const c = data.check;
    if (!c) return pill("#FEE2E2", "#B91C1C", "ยังไม่ตรวจสอบ");
    const lock = data.locked ? " · 🔒 ล็อกแล้ว" : "";
    if (c.hasFailed) {
      return data.blocked
        ? pill("#FEE2E2", "#B91C1C", `ติดวิชา ${c.failedCourses.length} วิชา · รออาจารย์ที่ปรึกษาอนุญาต`)
        : pill("#FFEDD5", "#C2410C", `ติดวิชา ${c.failedCourses.length} วิชา · อาจารย์ที่ปรึกษาอนุญาตแล้ว${lock}`);
    }
    return pill("#DCFCE7", "#15803D", `ไม่มีวิชาติด${lock}`);
  }

  function coursesTable(courses: Course[]): string {
    const th = (t: string) => `<th style="padding:6px 8px; text-align:left; color:#475569; font-weight:700; white-space:nowrap;">${t}</th>`;
    return `<div style="overflow-x:auto; border:1px solid #E2E8F0; border-radius:10px;">
      <table style="width:100%; border-collapse:collapse; font-size:12.5px;">
        <thead style="background:#F8FAFC;"><tr>${th("รหัสวิชา")}${th("ชื่อวิชา")}${th("เกรด")}${th("ภาคเรียน")}${th("ปีการศึกษา")}</tr></thead>
        <tbody>${courses
          .map(
            (c) => `<tr style="border-top:1px solid #F1F5F9;">
              <td style="padding:6px 8px; font-weight:600; color:#1E293B; white-space:nowrap;">${esc(c.code)}</td>
              <td style="padding:6px 8px; color:#334155;">${esc(c.name)}</td>
              <td style="padding:6px 8px; color:#B91C1C; font-weight:700; white-space:nowrap;">${esc(gradeLabel(c.grade))}</td>
              <td style="padding:6px 8px; color:#475569; white-space:nowrap;">${esc(semesterLabel(splitTerm(c.term)[0]))}</td>
              <td style="padding:6px 8px; color:#475569; white-space:nowrap;">${esc(splitTerm(c.term)[1] || "-")}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </div>`;
  }

  // ปุ่มชื่อไฟล์ (กดแล้วเปิด popup ดูตัวอย่างในหน้านี้)
  function previewButton(url: string, name: string): string {
    return `<button type="button" data-action="preview-url" data-url="${esc(url)}" data-name="${esc(name)}" title="ดูตัวอย่างไฟล์" style="display:inline-flex; align-items:center; gap:3px; border:none; background:none; padding:0; color:#1541D2; font-weight:600; cursor:pointer; text-decoration:underline; font:inherit;"><span class="material-icons" style="font-size:15px;">visibility</span>${esc(name)}</button>`;
  }

  function fileChip(label: string, name: string, action: string, url = ""): string {
    return `<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:0 0 6px; padding:6px 10px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; font-size:12.5px; color:#334155;">
      <span class="material-icons" style="font-size:17px; color:#64748B;">${/\.pdf$/i.test(name) ? "picture_as_pdf" : "image"}</span>
      <span>${label}: <b>${esc(name)}</b></span>
      <button type="button" data-action="${action}" ${url ? `data-url="${esc(url)}" data-name="${esc(name)}"` : ""} class="btn btn-tonal btn-sm" style="margin-left:auto; display:inline-flex; align-items:center; gap:4px;">
        <span class="material-icons" style="font-size:16px;">visibility</span> ดูตัวอย่าง
      </button>
    </div>`;
  }

  function summaryHtml(c: CheckView): string {
    const file = c.fileUrl ? previewButton(c.fileUrl, c.fileName || "ไฟล์ UP23") : "-";
    if (!c.hasFailed) {
      return `<p style="margin:0; font-size:13px; color:#166534;">✓ ไม่มีวิชาติด · หลักฐาน: ${file}</p>`;
    }
    return `<p style="margin:0 0 6px; font-size:13px; color:#C2410C; font-weight:600;">ติดวิชา ${c.failedCourses.length} วิชา <span style="font-weight:400; color:#475569;">· หลักฐาน: ${file}</span></p>${coursesTable(c.failedCourses)}`;
  }

  function noteBox(bg: string, border: string, fg: string, html: string): string {
    return `<div style="margin-top:10px; padding:8px 12px; background:${bg}; border:1px solid ${border}; border-radius:10px; font-size:12.5px; color:${fg}; line-height:1.6;">${html}</div>`;
  }

  // ผลการพิจารณาของอาจารย์ที่ปรึกษา (เฉพาะคนที่ติดวิชา)
  function reviewNote(c: CheckView): string {
    if (!c.hasFailed || !data) return "";
    if (data.blocked) {
      return noteBox("#FEF2F2", "#FECACA", "#991B1B", `🔒 <b>ยื่น Checklist และสมัครสหกิจยังไม่ได้</b><br>${esc(data.blockedMessage || "")}`);
    }
    const when = c.allowedAt ? new Date(c.allowedAt).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" }) : "";
    return noteBox("#F0FDF4", "#BBF7D0", "#166534", `✓ อาจารย์ที่ปรึกษาอนุญาตให้ทำขั้นตอนต่อไปได้${c.allowedBy ? ` · ${esc(c.allowedBy)}` : ""}${when ? ` · ${esc(when)}` : ""}`);
  }

  function radioCard(value: "false" | "true", title: string, sub: string): string {
    const checked = draftFailed === (value === "true");
    // .student-profile-field label ตั้ง justify-content: space-between ไว้ (ดันป้าย REG ไปขวา) → บังคับชิดซ้าย
    return `<label style="flex:1; min-width:220px; display:flex; justify-content:flex-start !important; text-align:left; gap:8px; align-items:flex-start; padding:10px 12px; border:2px solid ${checked ? "#1541D2" : "#E2E8F0"}; background:${checked ? "#EEF2FF" : "#fff"}; border-radius:10px; cursor:pointer;">
      <input type="radio" name="up23-result" value="${value}" ${checked ? "checked" : ""} style="margin-top:3px; accent-color:#1541D2;" />
      <span><span style="display:block; font-size:13px; font-weight:700; color:#1E293B;">${title}</span><span style="display:block; font-size:11.5px; color:#64748B;">${sub}</span></span>
    </label>`;
  }

  function fileArea(): string {
    const c = data?.check;
    const old = c && c.fileUrl ? c : null; // ใช้ไฟล์เดิมได้แม้เปลี่ยนคำตอบ ติด ↔ ไม่ติด
    const chips = draftFile
      ? fileChip("ไฟล์ที่เลือก (ยังไม่อัปโหลด)", draftFile.name, "preview-draft")
      : old
        ? `${fileChip("ไฟล์เดิม", old.fileName || "ไฟล์ UP23", "preview-url", old.fileUrl || "")}<p class="student-profile-hint" style="margin:-2px 0 6px;">ไม่ต้องแนบใหม่ถ้าไม่เปลี่ยนไฟล์</p>`
        : "";
    return `<div style="margin-top:10px;">
      <div style="font-size:12.5px; font-weight:700; color:#334155; margin-bottom:6px;">แนบไฟล์ UP23 เป็นหลักฐาน <span class="student-profile-required">*</span></div>
      ${chips}
      <input type="file" id="up23-file" accept=".pdf,.jpg,.jpeg,.png" hidden />
      <button type="button" data-action="pick-file" class="btn btn-outline btn-sm" style="display:inline-flex; align-items:center; gap:4px;">
        <span class="material-icons" style="font-size:16px;">attach_file</span> ${draftFile || old ? "เปลี่ยนไฟล์" : "เลือกไฟล์"}
      </button>
      <p class="student-profile-hint" style="margin:4px 0 0;">บันทึกหน้า UP23 จาก REG: กด Ctrl+P → เลือก "บันทึกเป็น PDF" หรือแคปหน้าจอก็ได้ (PDF / JPG / PNG ไม่เกิน 10MB)</p>
    </div>`;
  }

  function courseRows(): string {
    const max = data?.maxCourses || 30;
    const grades = data?.grades || [];
    const years = data?.yearOptions || [];
    // หัวคอลัมน์กับแถวใช้ grid เดียวกัน → ตรงแนวกันทุกขนาดจอ (จอแคบเลื่อนซ้าย-ขวาได้)
    const grid = "display:grid; grid-template-columns:120px minmax(170px,1fr) 96px 124px 116px 36px; gap:6px; align-items:center; min-width:700px;";
    const selectStyle = `style="padding-right:30px !important; background-position:right 10px center;"`;
    const options = (list: Array<{ code: string; label: string }>, value: string) =>
      `<option value="">เลือก</option>${list.map((o) => `<option value="${esc(o.code)}" ${value === o.code ? "selected" : ""}>${esc(o.label)}</option>`).join("")}`;
    const head = `<div aria-hidden="true" style="${grid} font-size:12px; font-weight:700; color:#475569;">
        ${["รหัสวิชา", "ชื่อวิชา", "เกรด", "ภาคเรียน", "ปีการศึกษา", ""].map((t) => `<span style="padding-left:2px;">${t}</span>`).join("")}
      </div>`;
    const rows = draftCourses
      .map(
        (c, i) => `<div class="up23-course-row" data-idx="${i}" style="${grid}">
          <input class="input-field" data-field="code" value="${esc(c.code)}" placeholder="เช่น 205311" maxlength="20" aria-label="รหัสวิชา" />
          <input class="input-field" data-field="name" value="${esc(c.name)}" placeholder="ชื่อวิชา" maxlength="200" aria-label="ชื่อวิชา" />
          <select class="input-field" data-field="grade" aria-label="เกรด" ${selectStyle}>${options(grades, c.grade)}</select>
          <select class="input-field" data-field="semester" aria-label="ภาคเรียน" ${selectStyle}>${options(SEMESTERS, splitTerm(c.term)[0])}</select>
          <select class="input-field" data-field="year" aria-label="ปีการศึกษา" ${selectStyle}>${options(years.map((y) => ({ code: String(y), label: String(y) })), splitTerm(c.term)[1])}</select>
          <button type="button" data-action="remove" title="ลบวิชานี้" aria-label="ลบวิชานี้" style="width:36px; height:36px; border:1px solid #FECACA; background:#FEF2F2; color:#DC2626; border-radius:8px; cursor:pointer; display:flex; align-items:center; justify-content:center;" ${draftCourses.length <= 1 ? "disabled" : ""}>
            <span class="material-icons" style="font-size:18px;">delete</span>
          </button>
        </div>`
      )
      .join("");
    return `<div style="margin-top:10px;">
      <div style="font-size:12.5px; font-weight:700; color:#334155; margin-bottom:4px;">รายวิชาที่ติด <span class="student-profile-required">*</span></div>
      <div style="overflow-x:auto; padding-bottom:2px;"><div style="display:flex; flex-direction:column; gap:6px;">${head}${rows}</div></div>
      <div style="display:flex; align-items:center; gap:10px; margin-top:6px; flex-wrap:wrap;">
        <button type="button" data-action="add" class="btn btn-tonal btn-sm" ${draftCourses.length >= max ? "disabled" : ""} style="display:inline-flex; align-items:center; gap:4px;">
          <span class="material-icons" style="font-size:16px;">add</span> เพิ่มวิชา
        </button>
        <span class="student-profile-hint" style="margin:0;">ภาคเรียนและปีการศึกษา = เทอมที่เรียนวิชานั้น · ข้อมูลดูได้จาก UP23 ใน REG</span>
      </div>
    </div>`;
  }

  function formHtml(): string {
    const hasCheck = Boolean(data?.check);
    const notes: string[] = [];
    if (data?.needsConfirm && !draftFailed) notes.push(`⚠️ คุณยื่น Checklist ไปแล้ว — บันทึกครั้งนี้แล้วจะ<strong>แก้ไขไม่ได้</strong> ตรวจข้อมูลให้ถูกต้องก่อนกดบันทึก`);
    if (data?.editUnlocked) notes.push(`🔓 อาจารย์ที่ปรึกษาเปิดให้แก้ได้ <strong>1 ครั้ง</strong> — บันทึกแล้วจะล็อกอีกครั้ง ตรวจข้อมูลให้ถูกต้องก่อนกดบันทึก`);
    if (draftFailed === true) {
      notes.push(
        data?.check?.allowedAt
          ? "ถ้าแก้รายวิชาหรือเกรดที่ติด ต้องให้อาจารย์ที่ปรึกษา<strong>อนุญาตใหม่</strong>"
          : "⚠️ บันทึกว่าติดวิชาแล้วจะ<strong>แก้เองไม่ได้</strong> และยื่น Checklist / สมัครสหกิจไม่ได้จนกว่า<strong>อาจารย์ที่ปรึกษาจะอนุญาต</strong> (ระบบแจ้งอาจารย์ให้หลังบันทึก)"
      );
    }
    const confirmNote = notes.map((n) => noteBox("#FFFBEB", "#FDE68A", "#92400E", n)).join("");
    return `<div style="display:flex; gap:10px; flex-wrap:wrap;">
        ${radioCard("false", "ทุกวิชาปกติ", "ไม่มีวิชาที่มีปัญหา")}
        ${radioCard("true", "มีวิชาที่ต้องแก้หรือตามเกรด", "ไม่ผ่าน (F, U) · ผลยังไม่สมบูรณ์ (I) · เกรดยังไม่ออกหรือผิดพลาด — กรอกรายวิชา")}
      </div>
      ${draftFailed === true ? courseRows() : ""}
      ${draftFailed !== null ? fileArea() : ""}
      ${confirmNote}
      <div style="display:flex; gap:8px; justify-content:flex-end; margin-top:12px;">
        ${hasCheck ? `<button type="button" data-action="cancel" class="btn btn-outline btn-sm">ยกเลิก</button>` : ""}
        <button type="button" data-action="save" class="btn btn-primary btn-sm" ${saving || draftFailed === null ? "disabled" : ""} style="display:inline-flex; align-items:center; gap:4px;">
          <span class="material-icons" style="font-size:16px;">${saving ? "hourglass_top" : "save"}</span> ${saving ? "กำลังบันทึก..." : "บันทึกผลตรวจสอบ"}
        </button>
      </div>`;
  }

  function regGateHtml(): string {
    return `<div style="display:flex; gap:10px; align-items:flex-start; padding:12px 14px; border:1px dashed #93C5FD; background:#EFF6FF; border-radius:10px;">
      <span class="material-icons" style="color:#1541D2; font-size:20px;">touch_app</span>
      <div style="font-size:13px; color:#1E3A8A; line-height:1.6;">
        กดปุ่ม <b>"ตรวจสอบโครงสร้างหลักสูตร"</b> ด้านบนเพื่อเปิด REG ดูผล UP23 ของคุณก่อน แล้วกลับมาตอบที่นี่
        <div style="font-size:12px; color:#64748B;">ตัวเลือก "ทุกวิชาปกติ / มีวิชาที่ต้องแก้หรือตามเกรด" จะขึ้นหลังกดปุ่ม · ต้องกดทุกครั้งก่อนบันทึกหรือแก้ไข</div>
      </div>
    </div>`;
  }

  function historyHtml(): string {
    const list = (data?.history || []).filter(Boolean);
    if (!list.length) return "";
    return `<details style="margin-top:10px;">
      <summary style="cursor:pointer; font-size:12.5px; color:#475569; font-weight:600;">ผลตรวจรอบก่อน (${list.length})</summary>
      <div style="display:flex; flex-direction:column; gap:8px; margin-top:6px;">
        ${list.map((h) => `<div><div style="font-size:12px; font-weight:700; color:#334155; margin-bottom:2px;">รอบที่ ${esc(h.round)}</div>${summaryHtml(h)}</div>`).join("")}
      </div>
    </details>`;
  }

  function render(): void {
    const statusEl = el("up23-status");
    const body = el("up23-body");
    if (!body) return;
    if (statusEl) statusEl.innerHTML = statusPill();
    if (data) {
      const link = el("up23-reg-link") as HTMLAnchorElement | null;
      if (link && data.regUrl) link.href = data.regUrl;
      const path = el("up23-path");
      if (path && data.regPath) path.textContent = `วิธีดู: ${data.regPath}`;
    }

    if (loadError) {
      body.innerHTML = `<p class="student-profile-hint" style="color:#B91C1C;">${esc(loadError)} <button type="button" data-action="reload" class="btn btn-outline btn-sm">ลองใหม่</button></p>`;
      return;
    }
    if (!data) {
      body.innerHTML = `<p class="student-profile-hint">กำลังโหลด…</p>`;
      return;
    }
    if (data.noStudent) {
      body.innerHTML = `<p class="student-profile-hint">กรอกและบันทึกข้อมูลส่วนตัว (เบอร์โทร / อีเมล) ก่อน แล้วจึงตรวจสอบโครงสร้างหลักสูตร</p>`;
      return;
    }

    const flashHtml = flash ? `<p style="margin:0 0 8px; font-size:12.5px; color:#15803D; font-weight:600;">✓ ${esc(flash)}</p>` : "";
    const c = data.check;
    if (c && (data.locked || !editing)) {
      const action = data.locked
        ? `<p class="student-profile-hint" style="margin:8px 0 0;">🔒 ${esc(data.lockedMessage || "ล็อกแล้ว — ถ้าต้องแก้ ให้ติดต่ออาจารย์ที่ปรึกษาเปิดให้แก้")}</p>`
        : `<div style="display:flex; justify-content:flex-end; margin-top:8px;"><button type="button" data-action="edit" class="btn btn-outline btn-sm" style="display:inline-flex; align-items:center; gap:4px;"><span class="material-icons" style="font-size:16px;">edit</span> แก้ไข</button></div>
           <p class="student-profile-hint" style="margin:4px 0 0;">${data.editUnlocked ? "🔓 อาจารย์ที่ปรึกษาเปิดให้แก้ได้ 1 ครั้ง" : "แก้ไขได้จนกว่าจะยื่น Checklist ใบแรกของรอบนี้"}</p>`;
      body.innerHTML = `${flashHtml}${summaryHtml(c)}${reviewNote(c)}${action}${historyHtml()}`;
      return;
    }
    body.innerHTML = `${flashHtml}${regOpened ? formHtml() : regGateHtml()}${historyHtml()}`;
  }

  // ---------- ดูตัวอย่างไฟล์ใน popup (ใช้ lightbox เดียวกับรูป Certificate: TrainingView.openLightbox) ----------
  const isPdf = (name: string) => /\.pdf($|[?#])/i.test(name);
  let localPreviewUrl: string | null = null;

  async function pdfToImageUrls(buf: ArrayBuffer): Promise<string[]> {
    // renderPdfPagesAsImages อยู่ใน status_all.js (โหลดก่อนไฟล์นี้) — วาด PDF สูงสุด 5 หน้าเป็นรูป
    if (typeof renderPdfPagesAsImages !== "function") return [];
    // วาดละเอียด 2 เท่าของความกว้างที่แสดง → ซูมใน popup แล้วตัวหนังสือยังคม
    const width = Math.min(1100, Math.round(window.innerWidth * 0.94)) * 2;
    const pages = await renderPdfPagesAsImages(new Uint8Array(buf), width);
    return pages ? Array.from(pages.querySelectorAll("canvas")).map((c) => (c as HTMLCanvasElement).toDataURL("image/jpeg", 0.92)) : [];
  }

  function openLightbox(srcs: string | string[]): void {
    const tv = (window as any).TrainingView;
    // fitWidth: เอกสารหน้าเดียวก็เปิดเต็มความกว้าง (UP23 ตัวหนังสือเล็ก) · ซูมต่อได้ด้วยปุ่มใน popup
    if (tv && typeof tv.openLightbox === "function") tv.openLightbox(srcs, { fitWidth: true, label: "ไฟล์ UP23" });
    else window.open(Array.isArray(srcs) ? srcs[0] : srcs, "_blank", "noopener");
  }

  // วาด PDF เป็นรูปไม่ได้ → popup กรอบ PDF viewer ของเบราว์เซอร์
  function openFrameModal(url: string, title: string): void {
    let box = document.getElementById("up23-frame-modal");
    if (!box) {
      box = document.createElement("div");
      box.id = "up23-frame-modal";
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-modal", "true");
      box.style.cssText = "position:fixed; inset:0; z-index:1100; display:flex; align-items:center; justify-content:center; padding:24px; background:rgba(15,23,42,0.85);";
      box.addEventListener("click", (e) => {
        if (e.target === box || (e.target as HTMLElement).closest("[data-close]")) box!.style.display = "none";
      });
      document.body.appendChild(box);
    }
    box.innerHTML = `<button type="button" data-close aria-label="ปิด" style="position:absolute; top:16px; right:16px; width:42px; height:42px; border-radius:50%; border:none; background:rgba(255,255,255,0.15); color:#fff; cursor:pointer; display:flex; align-items:center; justify-content:center;"><span class="material-icons">close</span></button>
      <iframe src="${esc(url)}" title="${esc(title)}" style="width:min(1000px,94vw); height:90vh; border:none; border-radius:8px; background:#fff;"></iframe>`;
    box.style.display = "flex";
  }

  async function withBusy<T>(fn: () => Promise<T>): Promise<T> {
    document.body.style.cursor = "progress";
    try {
      return await fn();
    } finally {
      document.body.style.cursor = "";
    }
  }

  async function previewLocal(file: File): Promise<void> {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    localPreviewUrl = URL.createObjectURL(file);
    if (!isPdf(file.name) && file.type !== "application/pdf") {
      openLightbox(localPreviewUrl);
      return;
    }
    const url = localPreviewUrl;
    const images = await withBusy(async () => pdfToImageUrls(await file.arrayBuffer()).catch(() => [] as string[]));
    if (images.length) openLightbox(images);
    else openFrameModal(url, file.name);
  }

  async function previewRemote(url: string, name: string): Promise<void> {
    if (!url) return;
    if (!isPdf(url) && !isPdf(name)) {
      openLightbox(url);
      return;
    }
    const images = await withBusy(async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return [] as string[];
        return await pdfToImageUrls(await res.arrayBuffer());
      } catch {
        return [] as string[];
      }
    });
    if (images.length) {
      openLightbox(images);
      return;
    }
    // ดึง PDF มาวาดไม่ได้ → หน้าแรกเป็นรูปจาก Cloudinary (.jpg) · ไม่ได้อีก → กรอบ PDF viewer
    const tv = (window as any).TrainingView;
    const jpg = tv && typeof tv.certImageUrl === "function" ? tv.certImageUrl(url) : "";
    if (jpg) openLightbox(jpg);
    else openFrameModal(url, name);
  }

  // อ่านค่าที่พิมพ์ในแถวรายวิชากลับเข้า draft ก่อนวาดใหม่ (กันค่าหาย)
  function syncCoursesFromDom(): void {
    const rows = document.querySelectorAll<HTMLElement>("#up23-body .up23-course-row");
    if (!rows.length) return;
    draftCourses = Array.from(rows).map((row) => {
      const v = (f: string) => (row.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-field="${f}"]`)?.value || "").trim();
      return { code: v("code"), name: v("name"), grade: v("grade"), term: `${v("semester")}/${v("year")}` };
    });
  }

  function resetDraftFromCheck(): void {
    const c = data?.check || null;
    draftFailed = c ? c.hasFailed : null;
    draftCourses = c && c.hasFailed && c.failedCourses.length ? c.failedCourses.map((x) => ({ ...x })) : [emptyCourse()];
    draftFile = null;
  }

  async function load(): Promise<void> {
    try {
      const res = await fetch("/api/student/curriculum-check");
      const json = (await res.json()) as Payload;
      if (!json.success) throw new Error(json.message || "โหลดไม่สำเร็จ");
      data = json;
      loadError = "";
      editing = false;
      resetDraftFromCheck();
      emitState();
    } catch (err) {
      console.error("load UP23 error:", err);
      loadError = "โหลดผลตรวจสอบโครงสร้างหลักสูตรไม่สำเร็จ";
    }
    render();
  }

  function clientError(): string {
    if (draftFailed === null) return "กรุณาเลือกผลการตรวจสอบ (ทุกวิชาปกติ / มีวิชาที่ต้องแก้หรือตามเกรด)";
    if (draftFailed) {
      if (!draftCourses.length) return "กรุณากรอกรายวิชาที่ติดอย่างน้อย 1 วิชา";
      for (let i = 0; i < draftCourses.length; i++) {
        const c = draftCourses[i];
        if (!c.code || !c.name || !c.grade || !/^[123]\/25\d{2}$/.test(c.term)) return `วิชาที่ ${i + 1}: กรุณากรอกให้ครบทุกช่อง`;
      }
    }
    if (!draftFile && !data?.check?.fileUrl) return "กรุณาแนบไฟล์ UP23 เป็นหลักฐาน";
    if (draftFile && draftFile.size > 10 * 1024 * 1024) return "ไฟล์ต้องไม่เกิน 10MB";
    return "";
  }

  async function save(): Promise<void> {
    if (saving || !data) return;
    syncCoursesFromDom();
    const error = clientError();
    if (error) {
      alert(error);
      return;
    }
    // บันทึกแล้วแก้เองไม่ได้ใน 3 กรณี → ถามยืนยันครั้งเดียว
    const lockReason = draftFailed
      ? "คุณกำลังแจ้งว่าติดวิชา — บันทึกแล้วจะแก้เองไม่ได้ ต้องให้อาจารย์ที่ปรึกษาเปิดให้แก้"
      : data.needsConfirm
        ? "คุณยื่น Checklist ไปแล้ว — บันทึกผล UP23 ครั้งนี้แล้วจะแก้ไขไม่ได้"
        : data.editUnlocked
          ? "อาจารย์ที่ปรึกษาเปิดให้แก้ได้ 1 ครั้ง — ตรวจให้แน่ใจก่อนบันทึก"
          : "";
    if (lockReason && !confirm(`${lockReason}\nตรวจข้อมูลถูกต้องแล้ว ยืนยันบันทึก?`)) return;

    const fd = new FormData();
    fd.append("hasFailed", draftFailed ? "true" : "false");
    if (draftFailed) fd.append("courses", JSON.stringify(draftCourses));
    if (draftFile) fd.append("up23", draftFile);

    saving = true;
    render();
    try {
      const res = await fetch("/api/student/curriculum-check", { method: "PUT", body: fd });
      const json = (await res.json()) as Payload;
      if (!json.success) {
        alert(json.message || "บันทึกไม่สำเร็จ");
        if (res.status === 409) await load();
        return;
      }
      data = json;
      editing = false;
      regOpened = false; // แก้ไขครั้งถัดไปต้องกดเปิด REG ใหม่
      resetDraftFromCheck();
      flash = json.message || "บันทึกแล้ว";
      setTimeout(() => {
        flash = "";
        render();
      }, 4000);
      emitState();
    } catch (err) {
      console.error("save UP23 error:", err);
      alert("เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์");
    } finally {
      saving = false;
      render();
    }
  }

  function bind(): void {
    const body = el("up23-body");
    if (!body) return;
    // กดปุ่ม "ตรวจสอบโครงสร้างหลักสูตร" (คลิกซ้าย / ปุ่มกลาง / คีย์บอร์ด) → เปิด REG แท็บใหม่ แล้วแสดงตัวเลือก
    const regLink = el("up23-reg-link");
    const onRegOpen = () => {
      if (regOpened) return;
      syncCoursesFromDom();
      regOpened = true;
      render();
    };
    if (regLink) {
      regLink.addEventListener("click", onRegOpen);
      regLink.addEventListener("auxclick", onRegOpen);
    }
    body.addEventListener("change", (e) => {
      const t = e.target as HTMLInputElement;
      if (t.name === "up23-result") {
        syncCoursesFromDom();
        draftFailed = t.value === "true";
        render();
      } else if (t.id === "up23-file") {
        const f = t.files && t.files[0] ? t.files[0] : null;
        if (f && !/\.(pdf|jpe?g|png)$/i.test(f.name)) {
          alert("รองรับเฉพาะไฟล์ PDF / JPG / PNG");
          return;
        }
        if (f && f.size > 10 * 1024 * 1024) {
          alert("ไฟล์ต้องไม่เกิน 10MB");
          return;
        }
        if (f) draftFile = f;
        syncCoursesFromDom();
        render();
      }
    });
    body.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-action]");
      if (!btn || (btn as HTMLButtonElement).disabled) return;
      const action = btn.dataset.action;
      if (action === "pick-file") {
        (el("up23-file") as HTMLInputElement | null)?.click();
      } else if (action === "preview-draft") {
        if (draftFile) previewLocal(draftFile);
      } else if (action === "preview-url") {
        previewRemote(btn.dataset.url || "", btn.dataset.name || "");
      } else if (action === "add") {
        syncCoursesFromDom();
        draftCourses.push(emptyCourse());
        render();
      } else if (action === "remove") {
        syncCoursesFromDom();
        const idx = Number(btn.closest<HTMLElement>(".up23-course-row")?.dataset.idx);
        if (Number.isInteger(idx) && draftCourses.length > 1) draftCourses.splice(idx, 1);
        render();
      } else if (action === "save") {
        save();
      } else if (action === "edit") {
        editing = true;
        resetDraftFromCheck();
        render();
      } else if (action === "cancel") {
        editing = false;
        resetDraftFromCheck();
        render();
      } else if (action === "reload") {
        load();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (!el("up23-section")) return;
    bind();
    load();
  });
})();
