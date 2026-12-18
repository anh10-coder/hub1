/**
 * HUB v2 Studio Authoring Workspace (dynamically imported ONLY after 2FA unlock).
 * Uses the authenticated HttpOnly JWT session cookie (`credentials: "include"`).
 */

import {
  ICONS,
  apiFetch,
  escapeHtml,
  renderMath,
  renderPromptHtml,
} from "../shared-ui/core.js";
import { animateReveal } from "../shared-ui/motion.js";

const SAMPLE_TEXT = `Bài 7: Dân số & Công thức mẫu

Câu 1: Tính đạo hàm của hàm số $f(x) = x^3 - 3x + 2$:
A. $f'(x) = 3x^2 + 3$
*B. $f'(x) = 3x^2 - 3$
C. $f'(x) = x^2 - 3$
D. $f'(x) = 3x - 3$
Ý cốt lõi: Áp dụng quy tắc $(x^n)' = n x^{n-1}$.
Giải thích: $(x^3)' = 3x^2$, $(-3x)' = -3$, $(2)' = 0$.

Câu 2: Xét các nhận định về dân số Việt Nam:
a) Dân số nước ta vượt mốc 100 triệu người (Đ)
b) Phân bố dân cư đồng đều giữa đồng bằng và miền núi (S)
c) Cơ cấu dân số đang có xu hướng già hóa (Đ)
d) Tỉ lệ dân thành thị giảm liên tục (S)
Ý cốt lõi: Dân số đông, đang già hóa, tập trung chủ yếu ở đồng bằng và đô thị tăng dần.

Câu 3: Giá trị tích phân $I = \\int_0^1 3x^2 \\, dx + 0.5$ bằng bao nhiêu?
Đáp án: 1,5
Ý cốt lõi: Nguyên hàm của $3x^2$ là $x^3$, cộng thêm $0.5$ được $1,5$.
`;

export async function mountStudioWorkspace(container, { expiresAt = null, onLogout } = {}) {
  const expText = expiresAt ? `Phiên hết hạn lúc ${new Date(expiresAt).toLocaleTimeString("vi-VN")}` : "Đã mở khóa 2FA";

  container.innerHTML = `
    <div class="row-between">
      <div class="stack-xs">
        <span class="badge badge-ok">${ICONS.lock}<span>${escapeHtml(expText)}</span></span>
        <h1>Xưởng Soạn Đề &amp; Tạo Phòng Thi</h1>
        <p class="text-muted">Dán đề hoặc tải file .txt / .docx / .pdf → sửa lỗi theo số dòng → xuất bản &amp; mở phòng thi.</p>
      </div>
      <button type="button" id="studio-logout-btn" class="btn btn-danger">${ICONS.logout}<span>Đăng xuất</span></button>
    </div>

    <div class="studio-grid">
      <section class="card stack" aria-labelledby="import-title">
        <h2 id="import-title">1. Nhập đề cương (svc_importer)</h2>

        <div class="grid-2">
          <div class="stack-sm">
            <label for="studio-subject" style="font-size: 0.82rem; font-weight: 600;">Môn học</label>
            <select id="studio-subject" class="select"></select>
          </div>
          <div class="stack-sm">
            <label for="studio-chapter" style="font-size: 0.82rem; font-weight: 600;">Chương mặc định</label>
            <input id="studio-chapter" class="input" value="Tổng hợp">
          </div>
        </div>

        <div class="stack-sm">
          <div class="row-between">
            <label for="raw-editor" style="font-size: 0.82rem; font-weight: 600;">Dán văn bản đề cương (hỗ trợ KaTeX $...$)</label>
            <button type="button" id="load-sample-btn" class="btn btn-ghost" style="min-height: 36px; font-size: 0.82rem;">Chèn mẫu 3 phần</button>
          </div>
          <div class="editor-frame">
            <div id="line-gutter" class="line-gutter" aria-hidden="true"><div>1</div></div>
            <textarea id="raw-editor" class="textarea code-editor" spellcheck="false" placeholder="Câu 1: ...&#10;A. ...&#10;*B. ...&#10;C. ...&#10;D. ...&#10;Ý cốt lõi: ..."></textarea>
          </div>
        </div>

        <div class="row-between">
          <button type="button" id="parse-text-btn" class="btn btn-primary">Phân tích văn bản</button>
          <div class="row" style="gap: 8px;">
            <label for="file-upload" class="sr-only">Chọn file .txt, .docx hoặc .pdf</label>
            <input id="file-upload" type="file" accept=".txt,.docx,.pdf" style="max-width: 210px; font-size: 0.82rem;">
            <button type="button" id="parse-file-btn" class="btn">Tải file</button>
          </div>
        </div>

        <div id="errors-panel" class="stack-sm" hidden>
          <h3 style="color: var(--danger);">Lỗi cú pháp cần sửa (<span id="error-count">0</span>)</h3>
          <div id="errors-list" class="stack-sm"></div>
        </div>

        <div id="studio-status" role="status" aria-live="polite" hidden></div>

        <div class="stack" style="border-top: 1px solid var(--border); padding-top: var(--sp-4);">
          <h2>2. Tạo mã phòng thi trực tuyến</h2>
          <form id="create-room-form" class="stack-sm">
            <div class="grid-2">
              <div class="stack-sm">
                <label for="room-title-input" style="font-size: 0.82rem; font-weight: 600;">Tên phòng thi</label>
                <input id="room-title-input" class="input" value="Kiểm tra 15 phút THPT" required>
              </div>
              <div class="stack-sm">
                <label for="room-duration-input" style="font-size: 0.82rem; font-weight: 600;">Thời lượng (phút)</label>
                <input id="room-duration-input" class="input mono" type="number" min="1" max="300" value="15" required>
              </div>
            </div>
            <div class="matrix-grid">
              <div class="stack-sm">
                <label for="mat-p1" style="font-size: 0.78rem; font-weight: 600;">Số câu Phần I</label>
                <input id="mat-p1" class="input mono" type="number" min="0" max="100" value="10">
              </div>
              <div class="stack-sm">
                <label for="mat-p2" style="font-size: 0.78rem; font-weight: 600;">Số câu Phần II</label>
                <input id="mat-p2" class="input mono" type="number" min="0" max="50" value="2">
              </div>
              <div class="stack-sm">
                <label for="mat-p3" style="font-size: 0.78rem; font-weight: 600;">Số câu Phần III</label>
                <input id="mat-p3" class="input mono" type="number" min="0" max="50" value="2">
              </div>
            </div>
            <button type="submit" id="create-room-btn" class="btn btn-ok" style="width: 100%; margin-top: 4px;">
              Tạo mã phòng 6 ký tự cho lớp
            </button>
          </form>

          <div id="room-created-box" class="callout callout-ok stack-sm" hidden>
            <div class="row-between">
              <span>Mã phòng đã mở:</span>
              <strong id="created-room-code" class="mono" style="font-size: 1.5rem; letter-spacing: 0.2em;"></strong>
            </div>
            <div class="row">
              <button type="button" id="copy-room-link-btn" class="btn">Sao chép link phòng thi</button>
              <a id="open-room-link" class="btn btn-primary" href="../web-exam/index.html" target="_blank" rel="noopener">Mở phòng thi →</a>
            </div>
          </div>
        </div>
      </section>

      <section class="card stack" aria-labelledby="preview-title">
        <div class="row-between">
          <h2 id="preview-title">Xem trước KaTeX (<span id="valid-count">0</span> câu hợp lệ)</h2>
          <button type="button" id="publish-btn" class="btn btn-primary" disabled>Xuất bản vào kho đề</button>
        </div>
        <div id="preview-list" class="stack">
          <div class="empty-state">Dán văn bản hoặc tải file rồi bấm <strong>Phân tích</strong> để xem trước câu hỏi kèm công thức KaTeX.</div>
        </div>
      </section>
    </div>
  `;

  const state = { parsedQuestions: [], errors: [], errorLineSet: new Set() };
  const el = {
    subject: container.querySelector("#studio-subject"),
    chapter: container.querySelector("#studio-chapter"),
    editor: container.querySelector("#raw-editor"),
    gutter: container.querySelector("#line-gutter"),
    fileInput: container.querySelector("#file-upload"),
    errorsPanel: container.querySelector("#errors-panel"),
    errorCount: container.querySelector("#error-count"),
    errorsList: container.querySelector("#errors-list"),
    statusBox: container.querySelector("#studio-status"),
    validCount: container.querySelector("#valid-count"),
    publishBtn: container.querySelector("#publish-btn"),
    previewList: container.querySelector("#preview-list"),
    roomBox: container.querySelector("#room-created-box"),
    roomCode: container.querySelector("#created-room-code"),
    openRoomLink: container.querySelector("#open-room-link"),
  };

  const handleAuthExpiry = (err) => {
    if (err?.status === 401 && typeof onLogout === "function") {
      onLogout();
      return true;
    }
    return false;
  };

  function showStatus(msg, tone = "ok") {
    el.statusBox.hidden = !msg;
    el.statusBox.className = `callout callout-${tone}`;
    el.statusBox.textContent = msg || "";
  }

  function updateGutter() {
    const lineCount = Math.max(1, el.editor.value.split(/\r?\n/).length);
    const rows = [];
    for (let i = 1; i <= lineCount; i++) {
      rows.push(`<div class="${state.errorLineSet.has(i) ? "has-error" : ""}">${i}</div>`);
    }
    el.gutter.innerHTML = rows.join("");
    el.gutter.scrollTop = el.editor.scrollTop;
  }

  function jumpToEditorLine(lineNumber) {
    const lines = el.editor.value.split(/\r?\n/);
    let offset = 0;
    for (let i = 0; i < Math.min(lineNumber - 1, lines.length); i++) offset += lines[i].length + 1;
    const lineLen = (lines[lineNumber - 1] || "").length;
    el.editor.focus();
    el.editor.setSelectionRange(offset, offset + lineLen);
    el.editor.scrollTop = Math.max(0, (lineNumber - 3) * 21);
    el.gutter.scrollTop = el.editor.scrollTop;
  }

  async function renderParseOutput(result) {
    state.parsedQuestions = result.questions || [];
    state.errors = result.errors || [];
    state.errorLineSet = new Set(state.errors.map((e) => e.line));
    updateGutter();

    el.errorCount.textContent = String(state.errors.length);
    el.errorsPanel.hidden = state.errors.length === 0;
    el.errorsList.innerHTML = state.errors
      .map(
        (err) => `
          <button type="button" class="error-btn" data-err-line="${err.line}">
            <span class="badge badge-danger mono">Dòng ${err.line}</span>
            <span><strong>${escapeHtml(err.message)}</strong>${err.snippet ? ` — <span class="text-muted">${escapeHtml(err.snippet)}</span>` : ""}</span>
          </button>`
      )
      .join("");

    el.validCount.textContent = String(state.parsedQuestions.length);
    el.publishBtn.disabled = state.parsedQuestions.length === 0;

    if (!state.parsedQuestions.length) {
      el.previewList.innerHTML = `<div class="empty-state">Chưa có câu hỏi hợp lệ nào. Hãy kiểm tra các dòng lỗi màu đỏ ở bên trái.</div>`;
      return;
    }

    const letters = ["A", "B", "C", "D"];
    const tfLetters = ["a", "b", "c", "d"];
    el.previewList.innerHTML = state.parsedQuestions
      .map((q, idx) => {
        let body = "";
        if (q.question_type === "part1_mcq") {
          body = `<ul style="margin:0;padding-left:18px;">${q.options
            .map((o, i) => `<li style="${i === q.correct_index ? "color:var(--ok);font-weight:700;" : ""}">${letters[i]}. ${escapeHtml(o)}</li>`)
            .join("")}</ul>`;
        } else if (q.question_type === "part2_tf4") {
          body = `<ul style="margin:0;padding-left:18px;">${q.statements
            .map((s, i) => `<li><strong>${tfLetters[i]}) [${q.correct_flags[i] ? "Đ" : "S"}]</strong> ${escapeHtml(s)}</li>`)
            .join("")}</ul>`;
        } else {
          body = `<p><strong>Đáp án:</strong> <span class="mono" style="color:var(--ok);font-weight:700;">${escapeHtml(q.accepted_answers.join(" | "))}</span></p>`;
        }
        return `
          <article class="card stack-sm" style="background: var(--surface-alt);">
            <div class="row-between">
              <span class="badge badge-primary">Câu ${idx + 1} · ${q.question_type}</span>
              <span class="badge">${escapeHtml(q.chapter_tag)}</span>
            </div>
            ${renderPromptHtml(q.prompt, q.media_assets)}
            ${body}
            <div class="callout callout-ok" style="font-size: 0.875rem;">
              <strong>Ý cốt lõi:</strong> ${escapeHtml(q.core_point)}
            </div>
          </article>`;
      })
      .join("");

    await renderMath(el.previewList);
    el.previewList.querySelectorAll("article").forEach((c, i) => {
      if (i < 5) animateReveal(c, i * 0.03);
    });
  }

  container.querySelector("#studio-logout-btn").addEventListener("click", () => {
    if (typeof onLogout === "function") onLogout();
  });
  el.editor.addEventListener("input", updateGutter);
  el.editor.addEventListener("scroll", () => { el.gutter.scrollTop = el.editor.scrollTop; });
  container.querySelector("#load-sample-btn").addEventListener("click", () => {
    el.editor.value = SAMPLE_TEXT;
    state.errorLineSet.clear();
    updateGutter();
  });
  el.errorsList.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-err-line]");
    if (btn) jumpToEditorLine(Number(btn.dataset.errLine));
  });

  container.querySelector("#parse-text-btn").addEventListener("click", async () => {
    showStatus("");
    const raw = el.editor.value;
    if (!raw.trim()) { showStatus("Vui lòng dán văn bản đề cương trước khi phân tích.", "warn"); return; }
    try {
      const res = await apiFetch("/api/importer/parse-text", {
        method: "POST",
        body: JSON.stringify({
          subject_id: el.subject.value || "dia12",
          default_chapter_tag: el.chapter.value.trim() || "Tổng hợp",
          raw_text: raw,
        }),
      });
      await renderParseOutput(res);
    } catch (err) {
      if (!handleAuthExpiry(err)) showStatus(`Lỗi phân tích: ${err.message}`, "danger");
    }
  });

  container.querySelector("#parse-file-btn").addEventListener("click", async () => {
    showStatus("");
    const file = el.fileInput.files?.[0];
    if (!file) { showStatus("Vui lòng chọn file .txt, .docx hoặc .pdf.", "warn"); return; }
    const fd = new FormData();
    fd.append("file", file);
    fd.append("subject_id", el.subject.value || "dia12");
    fd.append("default_chapter_tag", el.chapter.value.trim() || "Tổng hợp");
    try {
      const res = await apiFetch("/api/importer/parse-file", { method: "POST", body: fd });
      if (file.name.toLowerCase().endsWith(".txt")) el.editor.value = await file.text();
      await renderParseOutput(res);
      showStatus(`Đã đọc file "${file.name}": ${res.questions.length} câu hợp lệ, ${res.errors.length} lỗi.`, res.errors.length ? "warn" : "ok");
    } catch (err) {
      if (!handleAuthExpiry(err)) showStatus(`Không đọc được file: ${err.message}`, "danger");
    }
  });

  el.publishBtn.addEventListener("click", async () => {
    el.publishBtn.disabled = true;
    let okCount = 0;
    try {
      for (const q of state.parsedQuestions) {
        await apiFetch("/api/admin/questions", {
          method: "POST",
          body: JSON.stringify(q),
        });
        okCount++;
        el.publishBtn.textContent = `Đang lưu ${okCount}/${state.parsedQuestions.length}...`;
      }
      showStatus(`Đã xuất bản thành công ${okCount} câu hỏi vào kho đề (${el.subject.value})!`, "ok");
    } catch (err) {
      if (!handleAuthExpiry(err)) showStatus(`Đã lưu ${okCount}/${state.parsedQuestions.length} câu thì gặp lỗi: ${err.message}`, "danger");
    } finally {
      el.publishBtn.textContent = "Xuất bản vào kho đề";
      el.publishBtn.disabled = state.parsedQuestions.length === 0;
    }
  });

  container.querySelector("#create-room-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    showStatus("");
    try {
      const room = await apiFetch("/api/rooms", {
        method: "POST",
        body: JSON.stringify({
          subject_id: el.subject.value || "dia12",
          title: container.querySelector("#room-title-input").value.trim(),
          duration_minutes: Number(container.querySelector("#room-duration-input").value),
          matrix: {
            part1_mcq: Number(container.querySelector("#mat-p1").value) || 0,
            part2_tf4: Number(container.querySelector("#mat-p2").value) || 0,
            part3_short: Number(container.querySelector("#mat-p3").value) || 0,
          },
        }),
      });
      el.roomCode.textContent = room.code;
      const roomUrl = new URL(`../web-exam/index.html?code=${encodeURIComponent(room.code)}`, window.location.href).href;
      el.openRoomLink.href = roomUrl;
      el.roomBox.hidden = false;

      container.querySelector("#copy-room-link-btn").onclick = async () => {
        try {
          await navigator.clipboard.writeText(roomUrl);
          showStatus(`Đã sao chép link phòng thi ${room.code}!`, "ok");
        } catch {
          showStatus(`Link phòng thi: ${roomUrl}`, "ok");
        }
      };
    } catch (err) {
      if (!handleAuthExpiry(err)) showStatus(`Không tạo được phòng thi: ${err.message}`, "danger");
    }
  });

  updateGutter();
  const fallback = [
    { slug: "dia12", name: "Địa Lí 12", question_count: 0 },
    { slug: "toan12", name: "Toán Học 12", question_count: 0 },
    { slug: "ly12", name: "Vật Lí 12", question_count: 0 },
    { slug: "hoa12", name: "Hóa Học 12", question_count: 0 },
  ];
  let subjects = fallback;
  try {
    const remote = await apiFetch("/api/subjects");
    if (Array.isArray(remote) && remote.length) subjects = remote;
  } catch {}
  el.subject.innerHTML = subjects
    .map((s) => `<option value="${escapeHtml(s.slug)}">${escapeHtml(s.name)} (${s.question_count || 0} câu)</option>`)
    .join("");
}
