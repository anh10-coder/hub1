/**
 * HUB v2 Web Studio controller:
 * - Parse pasted Vietnamese text or .txt / .docx / .pdf via svc_importer
 * - Inline red error line gutter + jump-to-line editing
 * - Live KaTeX preview, ADMIN_SECRET publish, and 6-char Exam Room creation.
 */

import {
  ICONS,
  apiFetch,
  bindFullscreen,
  escapeHtml,
  initSplash,
  initTheme,
  renderMath,
  renderPromptHtml,
} from "../shared-ui/core.js";
import { animatePopover, animateReveal } from "../shared-ui/motion.js";

const SECRET_SESSION_KEY = "hub_v2_admin_secret_session";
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

const state = {
  parsedQuestions: [],
  errors: [],
  errorLineSet: new Set(),
};

const el = {
  subject: document.getElementById("studio-subject"),
  chapter: document.getElementById("studio-chapter"),
  secret: document.getElementById("studio-secret"),
  editor: document.getElementById("raw-editor"),
  gutter: document.getElementById("line-gutter"),
  fileInput: document.getElementById("file-upload"),
  errorsPanel: document.getElementById("errors-panel"),
  errorCount: document.getElementById("error-count"),
  errorsList: document.getElementById("errors-list"),
  statusBox: document.getElementById("studio-status"),
  validCount: document.getElementById("valid-count"),
  publishBtn: document.getElementById("publish-btn"),
  previewList: document.getElementById("preview-list"),
  roomBox: document.getElementById("room-created-box"),
  roomCode: document.getElementById("created-room-code"),
  openRoomLink: document.getElementById("open-room-link"),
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
  for (let i = 0; i < Math.min(lineNumber - 1, lines.length); i++) {
    offset += lines[i].length + 1;
  }
  const lineLen = (lines[lineNumber - 1] || "").length;
  el.editor.focus();
  el.editor.setSelectionRange(offset, offset + lineLen);
  const lineHeight = 21;
  el.editor.scrollTop = Math.max(0, (lineNumber - 3) * lineHeight);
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
          .map(
            (o, i) =>
              `<li style="${i === q.correct_index ? "color:var(--ok);font-weight:700;" : ""}">${letters[i]}. ${escapeHtml(o)}</li>`
          )
          .join("")}</ul>`;
      } else if (q.question_type === "part2_tf4") {
        body = `<ul style="margin:0;padding-left:18px;">${q.statements
          .map(
            (s, i) =>
              `<li><strong>${tfLetters[i]}) [${q.correct_flags[i] ? "Đ" : "S"}]</strong> ${escapeHtml(s)}</li>`
          )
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
        </article>
      `;
    })
    .join("");

  await renderMath(el.previewList);
  el.previewList.querySelectorAll("article").forEach((c, i) => {
    if (i < 5) animateReveal(c, i * 0.03);
  });
}

function bindEvents() {
  el.editor.addEventListener("input", updateGutter);
  el.editor.addEventListener("scroll", () => { el.gutter.scrollTop = el.editor.scrollTop; });

  el.secret.addEventListener("input", () => {
    try { sessionStorage.setItem(SECRET_SESSION_KEY, el.secret.value); } catch {}
  });

  document.getElementById("load-sample-btn").addEventListener("click", () => {
    el.editor.value = SAMPLE_TEXT;
    state.errorLineSet.clear();
    updateGutter();
  });

  el.errorsList.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-err-line]");
    if (btn) jumpToEditorLine(Number(btn.dataset.errLine));
  });

  document.getElementById("parse-text-btn").addEventListener("click", async () => {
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
      showStatus(`Lỗi phân tích: ${err.message}`, "danger");
    }
  });

  document.getElementById("parse-file-btn").addEventListener("click", async () => {
    showStatus("");
    const file = el.fileInput.files?.[0];
    if (!file) { showStatus("Vui lòng chọn file .txt, .docx hoặc .pdf.", "warn"); return; }
    const fd = new FormData();
    fd.append("file", file);
    fd.append("subject_id", el.subject.value || "dia12");
    fd.append("default_chapter_tag", el.chapter.value.trim() || "Tổng hợp");
    try {
      const res = await apiFetch("/api/importer/parse-file", { method: "POST", body: fd });
      if (file.name.toLowerCase().endsWith(".txt")) {
        el.editor.value = await file.text();
      }
      await renderParseOutput(res);
      showStatus(`Đã đọc file "${file.name}": ${res.questions.length} câu hợp lệ, ${res.errors.length} lỗi.`, res.errors.length ? "warn" : "ok");
    } catch (err) {
      showStatus(`Không đọc được file: ${err.message}`, "danger");
    }
  });

  el.publishBtn.addEventListener("click", async () => {
    const secret = el.secret.value.trim();
    if (!secret) {
      showStatus("Vui lòng nhập ADMIN_SECRET trước khi xuất bản vào kho đề.", "warn");
      el.secret.focus();
      return;
    }
    el.publishBtn.disabled = true;
    let okCount = 0;
    try {
      for (const q of state.parsedQuestions) {
        await apiFetch("/api/admin/questions", {
          method: "POST",
          headers: { "X-Admin-Secret": secret },
          body: JSON.stringify(q),
        });
        okCount++;
        el.publishBtn.textContent = `Đang lưu ${okCount}/${state.parsedQuestions.length}...`;
      }
      showStatus(`Đã xuất bản thành công ${okCount} câu hỏi vào kho đề (${el.subject.value})!`, "ok");
    } catch (err) {
      showStatus(`Đã lưu ${okCount}/${state.parsedQuestions.length} câu thì gặp lỗi: ${err.message}`, "danger");
    } finally {
      el.publishBtn.textContent = "Xuất bản vào kho đề";
      el.publishBtn.disabled = state.parsedQuestions.length === 0;
    }
  });

  document.getElementById("create-room-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    showStatus("");
    try {
      const room = await apiFetch("/api/rooms", {
        method: "POST",
        body: JSON.stringify({
          subject_id: el.subject.value || "dia12",
          title: document.getElementById("room-title-input").value.trim(),
          duration_minutes: Number(document.getElementById("room-duration-input").value),
          matrix: {
            part1_mcq: Number(document.getElementById("mat-p1").value) || 0,
            part2_tf4: Number(document.getElementById("mat-p2").value) || 0,
            part3_short: Number(document.getElementById("mat-p3").value) || 0,
          },
        }),
      });
      el.roomCode.textContent = room.code;
      const roomUrl = new URL(`../web-exam/index.html?code=${encodeURIComponent(room.code)}`, window.location.href).href;
      el.openRoomLink.href = roomUrl;
      el.roomBox.hidden = false;

      document.getElementById("copy-room-link-btn").onclick = async () => {
        try {
          await navigator.clipboard.writeText(roomUrl);
          showStatus(`Đã sao chép link phòng thi ${room.code}!`, "ok");
        } catch {
          showStatus(`Link phòng thi: ${roomUrl}`, "ok");
        }
      };
    } catch (err) {
      showStatus(`Không tạo được phòng thi: ${err.message}`, "danger");
    }
  });
}

async function init() {
  initTheme("[data-theme-switcher]", { onPopoverOpen: animatePopover });
  initSplash();
  bindFullscreen();
  const fsBtn = document.querySelector("[data-fullscreen-btn]");
  if (fsBtn) fsBtn.innerHTML = ICONS.fullscreen;

  try { el.secret.value = sessionStorage.getItem(SECRET_SESSION_KEY) || ""; } catch {}
  bindEvents();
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

init();
