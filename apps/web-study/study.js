/**
 * HUB v2 Web Study controller:
 * - 2 modes on 1 data source: Outline Read (+ "15 phút trước giờ G") & Practice + Wrong-Bank (2-streak debt clear)
 * - Instant Vietnamese search, KaTeX math, Motion card-flip, 6-char device sync.
 */

import {
  ICONS,
  apiFetch,
  applyTheme,
  bindFullscreen,
  escapeHtml,
  getDeviceSessionId,
  initSplash,
  initTheme,
  renderMath,
  renderPromptHtml,
} from "../shared-ui/core.js";
import { animateCardFlip, animateDebtClear, animatePopover, animateReveal } from "../shared-ui/motion.js";

const deviceId = getDeviceSessionId();
const params = new URLSearchParams(window.location.search);
const queryCache = new Map();

const state = {
  mode: params.get("mode") === "practice" ? "practice" : "read",
  subjectSlug: params.get("subject") || "",
  chapter: "",
  questionType: "",
  q: "",
  page: 1,
  pageSize: 20,
  cramMode: false,
  themeBeforeCram: null,
  debtOnly: params.get("debt") === "1",
  shuffleQuestions: false,
  shuffleOptions: false,
  retryWrongOnly: false,
  subjects: [],
  items: [],
  practiceDeck: [],
  total: 0,
  chapters: [],
  wrongMap: new Map(), // question_id -> WrongBankItem
  sessionResults: new Map(), // question_id -> "right" | "wrong"
  practiceIndex: 0,
  practiceInput: { mcq: null, tf4: [null, null, null, null], short: "" },
  practiceFeedback: null,
  tocOpen: false,
  pendingScrollNum: null,
  highlightedNum: null,
};

const el = {
  subjectSelect: document.getElementById("subject-select"),
  chapterSelect: document.getElementById("chapter-select"),
  typeSelect: document.getElementById("type-select"),
  searchInput: document.getElementById("search-input"),
  cramToggle: document.getElementById("cram-toggle"),
  practiceControls: document.getElementById("practice-controls"),
  restartBtn: document.getElementById("restart-practice-btn"),
  shuffleQBtn: document.getElementById("shuffle-q-btn"),
  shuffleOptBtn: document.getElementById("shuffle-opt-btn"),
  retryWrongBtn: document.getElementById("retry-wrong-btn"),
  sessionWrongCount: document.getElementById("session-wrong-count"),
  sessionStatsBadge: document.getElementById("session-stats-badge"),
  debtToggle: document.getElementById("debt-only-toggle"),
  debtCount: document.getElementById("debt-count-label"),
  tocToggleBtn: document.getElementById("toc-toggle-btn"),
  tocTotalLabel: document.getElementById("toc-total-label"),
  tocGrid: document.getElementById("toc-grid"),
  jumpForm: document.getElementById("jump-form"),
  jumpNumInput: document.getElementById("jump-num-input"),
  mobileBar: document.getElementById("mobile-study-bar"),
  mobPrevBtn: document.getElementById("mob-prev-btn"),
  mobMainBtn: document.getElementById("mob-main-btn"),
  mobTocBtn: document.getElementById("mob-toc-btn"),
  resultMeta: document.getElementById("result-meta"),
  alert: document.getElementById("study-alert"),
  readView: document.getElementById("read-view"),
  practiceView: document.getElementById("practice-view"),
  pagination: document.getElementById("pagination-bar"),
  prevPage: document.getElementById("prev-page-btn"),
  nextPage: document.getElementById("next-page-btn"),
  pageIndicator: document.getElementById("page-indicator"),
  syncDialog: document.getElementById("sync-dialog"),
};

const TYPE_LABEL = {
  part1_mcq: "Phần I · Trắc nghiệm",
  part2_tf4: "Phần II · Đúng/Sai",
  part3_short: "Phần III · Trả lời ngắn",
};
const TF4_TIERS = { 0: 0, 1: 0.1, 2: 0.25, 3: 0.5, 4: 1.0 };

function normalizeShort(raw) {
  return String(raw ?? "")
    .trim()
    .replace(/[\u2212\u2013]/g, "-")
    .replace(/\s*([.,+-])\s*/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/,/g, ".")
    .toLowerCase();
}

function checkShortAnswer(raw, accepted, tol = 0) {
  const s = normalizeShort(raw);
  if (!s) return false;
  const sNum = Number(s);
  const sFinite = s !== "" && Number.isFinite(sNum);
  return (accepted || []).some((acc) => {
    const a = normalizeShort(acc);
    const aNum = Number(a);
    if (sFinite && a !== "" && Number.isFinite(aNum)) {
      return tol > 0 ? Math.abs(sNum - aNum) <= tol + 1e-9 : sNum === aNum;
    }
    return s === a;
  });
}

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function prepareDeckQuestion(q, shuffleOptions) {
  if (!shuffleOptions) return q;
  if (q.question_type === "part1_mcq" && Array.isArray(q.options) && q.options.length > 1) {
    const perm = shuffleArray(q.options.map((_, i) => i));
    return {
      ...q,
      options: perm.map((i) => q.options[i]),
      correct_index: perm.indexOf(q.correct_index),
    };
  }
  if (q.question_type === "part2_tf4" && Array.isArray(q.statements) && q.statements.length > 1) {
    const perm = shuffleArray(q.statements.map((_, i) => i));
    return {
      ...q,
      statements: perm.map((i) => q.statements[i]),
      correct_flags: perm.map((i) => Boolean(q.correct_flags[i])),
    };
  }
  return q;
}

function rebuildPracticeDeck() {
  let pool = state.items;
  if (state.debtOnly) {
    pool = pool.filter((q) => {
      const w = state.wrongMap.get(q.id);
      return w && !w.mastered;
    });
  }
  if (state.retryWrongOnly) {
    pool = pool.filter((q) => state.sessionResults.get(q.id) === "wrong");
  }
  if (state.shuffleQuestions) pool = shuffleArray(pool);
  state.practiceDeck = pool.map((q) => prepareDeckQuestion(q, state.shuffleOptions));
  if (state.practiceIndex >= state.practiceDeck.length) state.practiceIndex = 0;
}

function getPracticePool() {
  return state.practiceDeck;
}

function getSessionStats() {
  let right = 0;
  let wrong = 0;
  for (const status of state.sessionResults.values()) {
    if (status === "right") right++;
    else if (status === "wrong") wrong++;
  }
  return { right, wrong };
}

function renderToc() {
  const isRead = state.mode === "read";
  const count = isRead ? state.total : state.practiceDeck.length;
  el.tocTotalLabel.textContent = `${count} câu`;
  el.jumpNumInput.max = String(Math.max(1, count));
  el.tocGrid.hidden = !state.tocOpen;
  el.tocToggleBtn.setAttribute("aria-expanded", String(state.tocOpen));
  if (!state.tocOpen) return;

  if (!count) {
    el.tocGrid.innerHTML = `<span class="text-muted" style="grid-column: 1 / -1; font-size: 0.85rem;">Không có câu nào trong danh sách hiện tại.</span>`;
    return;
  }

  const readMap = new Map();
  if (isRead) {
    const startIdx = (state.page - 1) * state.pageSize;
    state.items.forEach((q, idx) => readMap.set(startIdx + idx + 1, q));
  }

  const btns = [];
  for (let i = 1; i <= count; i++) {
    const q = isRead ? readMap.get(i) : state.practiceDeck[i - 1];
    const cls = ["toc-btn"];
    if (isRead) {
      if (state.highlightedNum === i) cls.push("is-current");
    } else if (i - 1 === state.practiceIndex) {
      cls.push("is-current");
    }
    const res = q ? state.sessionResults.get(q.id) : null;
    if (res === "right") cls.push("is-right");
    else if (res === "wrong") cls.push("is-wrong");
    const debt = q ? state.wrongMap.get(q.id) : null;
    if (debt && !debt.mastered) cls.push("is-debt");
    const title = q?.chapter_tag ? `Câu ${i} · ${escapeHtml(q.chapter_tag)}` : `Đến câu ${i}`;
    btns.push(`<button type="button" class="${cls.join(" ")}" data-toc-num="${i}" title="${title}">${i}</button>`);
  }
  el.tocGrid.innerHTML = btns.join("");
}

function updateStudySummaryUI() {
  const { right, wrong } = getSessionStats();
  el.sessionWrongCount.textContent = String(wrong);
  el.retryWrongBtn.disabled = wrong === 0 && !state.retryWrongOnly;
  el.retryWrongBtn.setAttribute("aria-pressed", String(state.retryWrongOnly));
  el.shuffleQBtn.setAttribute("aria-checked", String(state.shuffleQuestions));
  el.shuffleOptBtn.setAttribute("aria-checked", String(state.shuffleOptions));
  el.debtToggle.setAttribute("aria-pressed", String(state.debtOnly));
  el.sessionStatsBadge.hidden = state.mode === "read" || (right === 0 && wrong === 0);
  el.sessionStatsBadge.textContent = `Đúng ${right} · Sai ${wrong}`;
  renderToc();
}

async function jumpToQuestionNumber(num) {
  const n = Number(num);
  const max = state.mode === "read" ? state.total : state.practiceDeck.length;
  if (!Number.isInteger(n) || n < 1 || n > max) {
    showAlert(max > 0 ? `Vui lòng nhập số câu từ 1 đến ${max}.` : "Chưa có câu hỏi để chuyển tới.", "warn");
    return;
  }
  showAlert("");
  if (state.mode === "practice") {
    state.practiceIndex = n - 1;
    resetPracticeInput();
    await renderPracticeMode(true);
    el.practiceView.scrollIntoView({ behavior: "smooth", block: "nearest" });
    return;
  }

  state.highlightedNum = n;
  state.pendingScrollNum = n;
  const targetPage = Math.floor((n - 1) / state.pageSize) + 1;
  if (state.page !== targetPage) {
    state.page = targetPage;
    await fetchQuestions();
  } else {
    await renderReadMode();
  }
}

function showAlert(msg, tone = "danger") {
  el.alert.hidden = !msg;
  el.alert.className = `callout callout-${tone}`;
  el.alert.textContent = msg || "";
}

function updateDebtBadge() {
  let count = 0;
  for (const w of state.wrongMap.values()) {
    if (!w.mastered && (!state.subjectSlug || w.subject_id === state.subjectSlug)) count++;
  }
  el.debtCount.textContent = String(count);
}

function restartPracticeSession() {
  state.sessionResults.clear();
  state.retryWrongOnly = false;
  state.practiceIndex = 0;
  resetPracticeInput();
  rebuildPracticeDeck();
  renderPracticeMode(true);
}

function syncModeUI() {
  const isRead = state.mode === "read";
  document.getElementById("tab-read").setAttribute("aria-selected", String(isRead));
  document.getElementById("tab-practice").setAttribute("aria-selected", String(!isRead));
  el.cramToggle.hidden = !isRead;
  el.practiceControls.hidden = isRead;
  el.readView.hidden = !isRead;
  el.practiceView.hidden = isRead;
  el.mobileBar.hidden = isRead;
  document.body.classList.toggle("has-mobile-bar", !isRead);
  el.pagination.hidden = !isRead || state.total <= state.pageSize;
  updateStudySummaryUI();
}

async function renderReadMode() {
  if (!state.items.length) {
    el.readView.innerHTML = `<div class="card empty-state">Không tìm thấy câu hỏi phù hợp với bộ lọc hiện tại.</div>`;
    return;
  }

  const letters = ["A", "B", "C", "D"];
  const tfLetters = ["a", "b", "c", "d"];

  el.readView.innerHTML = state.items
    .map((q, idx) => {
      const globalNum = (state.page - 1) * state.pageSize + idx + 1;
      const debt = state.wrongMap.get(q.id);
      const debtTag = debt && !debt.mastered
        ? `<span class="badge badge-warn">Đang nợ · đúng ${debt.consecutive_correct}/2</span>`
        : "";

      let bodyHtml = "";
      if (q.question_type === "part1_mcq") {
        if (state.cramMode) {
          bodyHtml = `<div class="opt-item is-correct">${ICONS.check}<span>Đáp án đúng: <strong>${letters[q.correct_index]}. ${escapeHtml(q.options[q.correct_index])}</strong></span></div>`;
        } else {
          bodyHtml = `<ul class="opt-list">${q.options
            .map((opt, oi) => {
              const ok = oi === q.correct_index;
              return `<li class="opt-item ${ok ? "is-correct" : ""}">${ok ? ICONS.check : `<span class="mono">${letters[oi]}.</span>`}<span>${ok ? `${letters[oi]}. ` : ""}${escapeHtml(opt)}</span></li>`;
            })
            .join("")}</ul>`;
        }
      } else if (q.question_type === "part2_tf4") {
        const rows = q.statements
          .map((st, si) => {
            const truth = Boolean(q.correct_flags[si]);
            return `<li class="opt-item ${truth ? "is-correct" : ""}">
              <span class="badge ${truth ? "badge-ok" : "badge-danger"}">${tfLetters[si]}) ${truth ? "ĐÚNG" : "SAI"}</span>
              <span>${escapeHtml(st)}</span>
            </li>`;
          })
          .join("");
        bodyHtml = `<ul class="opt-list">${rows}</ul>`;
      } else {
        bodyHtml = `<div class="opt-item is-correct">${ICONS.check}<span>Đáp án: <strong class="mono">${escapeHtml((q.accepted_answers || []).join(" | "))}${q.unit ? ` ${escapeHtml(q.unit)}` : ""}</strong></span></div>`;
      }

      const explainHtml = !state.cramMode && q.explanation
        ? `<p class="text-muted" style="font-size: 0.9rem;"><strong>Giải thích:</strong> ${escapeHtml(q.explanation)}</p>`
        : "";

      const isHighlighted = state.highlightedNum === globalNum;
      return `
        <article class="card stack-sm study-card ${isHighlighted ? "is-jump-highlight" : ""}" data-q-num="${globalNum}">
          <div class="row-between">
            <div class="row" style="gap: 8px;">
              <span class="badge badge-primary">Câu ${globalNum}</span>
              <span class="badge">${TYPE_LABEL[q.question_type] || q.question_type}</span>
              <span class="badge">${escapeHtml(q.chapter_tag)}</span>
            </div>
            ${debtTag}
          </div>
          <div class="stack-sm">${renderPromptHtml(q.prompt, state.cramMode ? [] : q.media_assets)}</div>
          ${bodyHtml}
          <div class="core-point-box">
            <strong>Ý cốt lõi:</strong> ${escapeHtml(q.core_point)}
          </div>
          ${explainHtml}
        </article>
      `;
    })
    .join("");

  const totalPages = Math.max(1, Math.ceil(state.total / state.pageSize));
  el.pageIndicator.textContent = `Trang ${state.page} / ${totalPages}`;
  el.prevPage.disabled = state.page <= 1;
  el.nextPage.disabled = state.page >= totalPages;
  el.pagination.hidden = state.total <= state.pageSize;

  await renderMath(el.readView);
  el.readView.querySelectorAll("article").forEach((card, i) => {
    if (i < 6) animateReveal(card, i * 0.03);
  });

  if (state.pendingScrollNum !== null) {
    const targetCard = el.readView.querySelector(`[data-q-num="${state.pendingScrollNum}"]`);
    state.pendingScrollNum = null;
    if (targetCard) targetCard.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  updateStudySummaryUI();
}

function resetPracticeInput() {
  state.practiceInput = { mcq: null, tf4: [null, null, null, null], short: "" };
  state.practiceFeedback = null;
}

async function renderPracticeMode(flip = false) {
  updateStudySummaryUI();
  const pool = getPracticePool();
  if (!pool.length) {
    const emptyMsg = state.retryWrongOnly
      ? "Chưa có câu làm sai nào trong phiên này."
      : state.debtOnly
        ? "Chúc mừng! Bạn đã dọn sạch Sổ nợ câu sai của môn này."
        : "Chưa có câu hỏi để luyện trong bộ lọc này.";
    el.practiceView.innerHTML = `
      <div class="card empty-state stack-sm">
        <p style="font-weight: 700; color: var(--text);">${emptyMsg}</p>
        ${state.retryWrongOnly ? `<div><button type="button" id="empty-restart-btn" class="btn btn-primary">Làm lại từ đầu</button></div>` : ""}
      </div>
    `;
    const emptyRestart = document.getElementById("empty-restart-btn");
    if (emptyRestart) emptyRestart.addEventListener("click", restartPracticeSession);
    return;
  }

  if (state.practiceIndex >= pool.length) state.practiceIndex = 0;
  const q = pool[state.practiceIndex];
  const debt = state.wrongMap.get(q.id);
  const letters = ["A", "B", "C", "D"];
  const tfLetters = ["a", "b", "c", "d"];
  const fb = state.practiceFeedback;

  let debtPill = "";
  if (debt && !debt.mastered) {
    debtPill = `<span class="badge badge-warn">Sổ nợ · Đúng liên tiếp ${debt.consecutive_correct}/2</span>`;
  } else if (debt && debt.mastered) {
    debtPill = `<span class="badge badge-ok">${ICONS.check} 2/2 Đã xóa nợ</span>`;
  }

  let interactiveHtml = "";
  if (q.question_type === "part1_mcq") {
    interactiveHtml = `<div class="opt-list">${q.options
      .map((opt, oi) => {
        let cls = "opt-item opt-btn";
        if (fb) {
          if (oi === q.correct_index) cls += " is-correct";
          else if (oi === state.practiceInput.mcq) cls += " is-wrong";
        }
        return `<button type="button" class="${cls}" data-pick-mcq="${oi}" aria-pressed="${state.practiceInput.mcq === oi}" ${fb ? "disabled" : ""}>
          <strong class="mono">${letters[oi]}.</strong><span>${escapeHtml(opt)}</span>
        </button>`;
      })
      .join("")}</div>`;
  } else if (q.question_type === "part2_tf4") {
    interactiveHtml = `<div class="stack-sm">${q.statements
      .map((st, si) => {
        const picked = state.practiceInput.tf4[si];
        let rowCls = "tf-row";
        if (fb) {
          const right = Boolean(q.correct_flags[si]);
          rowCls += picked === right ? " is-correct" : " is-wrong";
        }
        return `<div class="${rowCls}">
          <div><strong class="mono">${tfLetters[si]})</strong> ${escapeHtml(st)}</div>
          <div class="tf-toggle" role="group" aria-label="Chọn Đúng hoặc Sai cho ý ${tfLetters[si]}">
            <button type="button" data-tf-idx="${si}" data-tf-val="true" aria-pressed="${picked === true}" ${fb ? "disabled" : ""}>Đúng</button>
            <button type="button" data-tf-idx="${si}" data-tf-val="false" aria-pressed="${picked === false}" ${fb ? "disabled" : ""}>Sai</button>
          </div>
        </div>`;
      })
      .join("")}</div>`;
  } else {
    interactiveHtml = `
      <div class="stack-sm">
        <label for="practice-short-input" style="font-weight: 600;">Nhập đáp án ngắn ${q.unit ? `(${escapeHtml(q.unit)})` : ""}</label>
        <input id="practice-short-input" class="input mono" type="text" value="${escapeHtml(state.practiceInput.short)}" placeholder="VD: 1,5 hoặc 1.5" ${fb ? "disabled" : ""}>
      </div>
    `;
  }

  let feedbackHtml = "";
  if (fb) {
    feedbackHtml = `
      <div id="practice-feedback-box" class="callout ${fb.isCorrect ? "callout-ok" : "callout-danger"} stack-sm" role="status">
        <strong>${fb.headline}</strong>
        ${fb.streakNote ? `<span>${escapeHtml(fb.streakNote)}</span>` : ""}
        <div class="core-point-box"><strong>Ý cốt lõi:</strong> ${escapeHtml(q.core_point)}</div>
        ${q.explanation ? `<p style="font-size: 0.9rem;"><strong>Giải thích:</strong> ${escapeHtml(q.explanation)}</p>` : ""}
      </div>
    `;
  }

  const { right, wrong } = getSessionStats();
  const roundDone = fb && state.practiceIndex === pool.length - 1;
  const finishBoxHtml = roundDone
    ? `
      <div class="callout stack-sm">
        <strong>Đã đến câu cuối (${pool.length} câu) — Đúng ${right} · Sai ${wrong}</strong>
        <div class="row" style="gap: 8px;">
          ${wrong > 0 ? `<button type="button" class="btn btn-primary" id="finish-retry-wrong-btn">Làm lại câu sai (${wrong})</button>` : ""}
          <button type="button" class="btn" id="finish-restart-btn">Làm lại từ đầu</button>
        </div>
      </div>
    `
    : "";

  el.practiceView.innerHTML = `
    <article id="practice-card" class="card stack">
      <div class="row-between">
        <div class="row" style="gap: 8px;">
          <span class="badge badge-primary">Câu ${state.practiceIndex + 1} / ${pool.length}</span>
          <span class="badge">${TYPE_LABEL[q.question_type]}</span>
        </div>
        ${debtPill}
      </div>
      <div class="stack-sm">${renderPromptHtml(q.prompt, q.media_assets)}</div>
      ${interactiveHtml}
      ${feedbackHtml}
      ${finishBoxHtml}
      <div class="row-between" style="border-top: 1px solid var(--border); padding-top: var(--sp-3);">
        <button type="button" class="btn" id="practice-prev-btn" ${state.practiceIndex === 0 ? "disabled" : ""}>← Câu trước</button>
        ${
          fb
            ? `<button type="button" class="btn btn-primary" id="practice-next-btn">Câu tiếp theo →</button>`
            : `<button type="button" class="btn btn-primary" id="practice-check-btn">Kiểm tra đáp án</button>`
        }
      </div>
    </article>
  `;

  const card = document.getElementById("practice-card");
  await renderMath(card);
  if (flip) animateCardFlip(card, typeof flip === "number" ? flip : 1);
  if (fb?.debtCleared) {
    animateDebtClear(document.getElementById("practice-feedback-box"));
  }
  el.mobPrevBtn.disabled = state.practiceIndex === 0;
  el.mobMainBtn.textContent = fb ? "Câu tiếp →" : "Kiểm tra";

  card.querySelectorAll("[data-pick-mcq]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.practiceInput.mcq = Number(btn.dataset.pickMcq);
      renderPracticeMode(false);
    });
  });
  card.querySelectorAll("[data-tf-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.practiceInput.tf4[Number(btn.dataset.tfIdx)] = btn.dataset.tfVal === "true";
      renderPracticeMode(false);
    });
  });
  const shortInput = document.getElementById("practice-short-input");
  if (shortInput) {
    shortInput.addEventListener("input", () => { state.practiceInput.short = shortInput.value; });
  }

  const prevBtn = document.getElementById("practice-prev-btn");
  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      if (state.practiceIndex > 0) {
        state.practiceIndex--;
        resetPracticeInput();
        renderPracticeMode(true);
      }
    });
  }
  const nextBtn = document.getElementById("practice-next-btn");
  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      const nextPool = getPracticePool();
      if (nextPool.length) {
        state.practiceIndex = (state.practiceIndex + 1) % nextPool.length;
      }
      resetPracticeInput();
      renderPracticeMode(true);
    });
  }
  const checkBtn = document.getElementById("practice-check-btn");
  if (checkBtn) {
    checkBtn.addEventListener("click", () => handleCheckPractice(q));
  }
  const finishRetryWrong = document.getElementById("finish-retry-wrong-btn");
  if (finishRetryWrong) {
    finishRetryWrong.addEventListener("click", () => {
      state.retryWrongOnly = true;
      state.practiceIndex = 0;
      resetPracticeInput();
      rebuildPracticeDeck();
      renderPracticeMode(true);
    });
  }
  const finishRestart = document.getElementById("finish-restart-btn");
  if (finishRestart) {
    finishRestart.addEventListener("click", restartPracticeSession);
  }
}

async function handleCheckPractice(q) {
  let isCorrect = false;
  let headline = "";

  if (q.question_type === "part1_mcq") {
    isCorrect = state.practiceInput.mcq === q.correct_index;
    const letters = ["A", "B", "C", "D"];
    headline = isCorrect
      ? "Chính xác!"
      : `Chưa đúng. Đáp án đúng là ${letters[q.correct_index]}.`;
  } else if (q.question_type === "part2_tf4") {
    const rightCount = q.correct_flags.reduce(
      (acc, exp, i) => acc + (state.practiceInput.tf4[i] === exp ? 1 : 0),
      0
    );
    const pts = TF4_TIERS[rightCount];
    isCorrect = rightCount === 4;
    headline = `Đúng ${rightCount}/4 ý → ${pts} điểm (chuẩn lũy tiến THPT).`;
  } else {
    isCorrect = checkShortAnswer(state.practiceInput.short, q.accepted_answers, q.numeric_tolerance);
    headline = isCorrect
      ? "Chính xác!"
      : `Chưa đúng. Đáp án chấp nhận: ${(q.accepted_answers || []).join(" | ")}.`;
  }

  let streakNote = "";
  let debtCleared = false;
  try {
    const updatedList = await apiFetch("/api/progress/outcomes", {
      method: "POST",
      body: JSON.stringify({
        device_session_id: deviceId,
        subject_id: q.subject_id,
        outcomes: [{ question_id: q.id, chapter_tag: q.chapter_tag, is_correct: isCorrect }],
      }),
    });
    const updated = Array.isArray(updatedList) ? updatedList.find((x) => x.question_id === q.id) : null;
    if (updated) {
      state.wrongMap.set(q.id, updated);
      if (updated.mastered) {
        debtCleared = true;
        streakNote = "Xuất sắc! Đúng liên tiếp 2/2 lần — đã xóa khỏi Sổ nợ câu sai.";
      }
      else if (isCorrect) streakNote = `Tiến độ dọn nợ: ${updated.consecutive_correct}/2 lần đúng liên tiếp.`;
      else streakNote = `Đã ghi vào Sổ nợ câu sai (sai ${updated.wrong_count} lần; cần đúng liên tiếp 2 lần để xóa).`;
    }
    updateDebtBadge();
  } catch {
    streakNote = "Không đồng bộ được tiến độ với máy chủ lúc này.";
  }

  state.sessionResults.set(q.id, isCorrect ? "right" : "wrong");
  state.practiceFeedback = { isCorrect, headline, streakNote, debtCleared };
  renderPracticeMode(false);
}

async function fetchQuestions() {
  if (!state.subjectSlug) return;
  showAlert("");
  el.resultMeta.textContent = "Đang tải...";
  const qs = new URLSearchParams({
    page: String(state.page),
    page_size: String(state.mode === "practice" ? 200 : state.pageSize),
  });
  if (state.chapter) qs.set("chapter", state.chapter);
  if (state.questionType) qs.set("question_type", state.questionType);
  if (state.q.trim()) qs.set("q", state.q.trim());

  const cacheKey = `${state.subjectSlug}?${qs}`;
  try {
    let data = queryCache.get(cacheKey);
    if (!data) {
      data = await apiFetch(`/api/study/${encodeURIComponent(state.subjectSlug)}/questions?${qs}`);
      if (queryCache.size > 40) queryCache.clear();
      queryCache.set(cacheKey, data);
    }
    state.items = data.items || [];
    state.total = data.total || 0;
    state.chapters = data.chapters || [];

    const prevChap = state.chapter;
    el.chapterSelect.innerHTML =
      `<option value="">Tất cả chương (${state.chapters.length})</option>` +
      state.chapters
        .map((c) => `<option value="${escapeHtml(c)}" ${c === prevChap ? "selected" : ""}>${escapeHtml(c)}</option>`)
        .join("");

    el.resultMeta.textContent = `${state.total} câu hỏi`;
    state.practiceIndex = 0;
    resetPracticeInput();
    rebuildPracticeDeck();
    syncModeUI();
    if (state.mode === "read") await renderReadMode();
    else await renderPracticeMode(false);
  } catch (err) {
    showAlert(`Không tải được đề cương: ${err.message}`);
  }
}

async function loadWrongBank() {
  try {
    const list = await apiFetch(`/api/progress/${encodeURIComponent(deviceId)}/wrong-bank`);
    state.wrongMap.clear();
    for (const item of list || []) state.wrongMap.set(item.question_id, item);
  } catch {}
  updateDebtBadge();
}

function bindEvents() {
  document.querySelectorAll("[data-mode]").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.mode = tab.dataset.mode;
      state.page = 1;
      fetchQuestions();
    });
  });

  el.subjectSelect.addEventListener("change", () => {
    state.subjectSlug = el.subjectSelect.value;
    state.chapter = "";
    state.page = 1;
    state.sessionResults.clear();
    state.retryWrongOnly = false;
    state.highlightedNum = null;
    updateDebtBadge();
    fetchQuestions();
  });
  el.chapterSelect.addEventListener("change", () => {
    state.chapter = el.chapterSelect.value;
    state.page = 1;
    state.highlightedNum = null;
    fetchQuestions();
  });
  el.typeSelect.addEventListener("change", () => {
    state.questionType = el.typeSelect.value;
    state.page = 1;
    state.highlightedNum = null;
    fetchQuestions();
  });

  let searchTimer = null;
  el.searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    const val = el.searchInput.value.trim();
    const jumpMatch = val.match(/^(?:#|câu\s+)(\d+)$/i);
    if (jumpMatch) {
      jumpToQuestionNumber(Number(jumpMatch[1]));
      return;
    }
    searchTimer = setTimeout(() => {
      state.q = el.searchInput.value;
      state.page = 1;
      state.highlightedNum = null;
      fetchQuestions();
    }, 220);
  });

  el.cramToggle.addEventListener("click", () => {
    state.cramMode = !state.cramMode;
    el.cramToggle.setAttribute("aria-checked", String(state.cramMode));
    if (state.cramMode) {
      state.themeBeforeCram = document.documentElement.getAttribute("data-theme") || "paper";
      applyTheme("focus", { persist: false });
    } else if (state.themeBeforeCram) {
      applyTheme(state.themeBeforeCram, { persist: false });
      state.themeBeforeCram = null;
    }
    renderReadMode();
  });

  // Mobile 1-hand bottom bar & horizontal swipe in Practice mode
  el.mobPrevBtn.addEventListener("click", () => document.getElementById("practice-prev-btn")?.click());
  el.mobMainBtn.addEventListener("click", () => {
    const btn = document.getElementById("practice-next-btn") || document.getElementById("practice-check-btn");
    btn?.click();
  });
  el.mobTocBtn.addEventListener("click", () => {
    state.tocOpen = !state.tocOpen;
    renderToc();
    if (state.tocOpen) el.tocToggleBtn.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  let touchStartX = 0;
  let touchStartY = 0;
  el.practiceView.addEventListener("touchstart", (ev) => {
    const t = ev.changedTouches?.[0];
    if (!t) return;
    touchStartX = t.clientX;
    touchStartY = t.clientY;
  }, { passive: true });
  el.practiceView.addEventListener("touchend", (ev) => {
    const t = ev.changedTouches?.[0];
    if (!t || state.mode !== "practice") return;
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    if (Math.abs(dx) < 60 || Math.abs(dy) > 50) return;
    const pool = getPracticePool();
    if (!pool.length) return;
    if (dx < 0 && state.practiceIndex < pool.length - 1) {
      state.practiceIndex++;
      resetPracticeInput();
      renderPracticeMode(1);
    } else if (dx > 0 && state.practiceIndex > 0) {
      state.practiceIndex--;
      resetPracticeInput();
      renderPracticeMode(-1);
    }
  }, { passive: true });

  el.restartBtn.addEventListener("click", restartPracticeSession);

  el.shuffleQBtn.addEventListener("click", () => {
    state.shuffleQuestions = !state.shuffleQuestions;
    state.practiceIndex = 0;
    resetPracticeInput();
    rebuildPracticeDeck();
    renderPracticeMode(true);
  });

  el.shuffleOptBtn.addEventListener("click", () => {
    state.shuffleOptions = !state.shuffleOptions;
    resetPracticeInput();
    rebuildPracticeDeck();
    renderPracticeMode(false);
  });

  el.retryWrongBtn.addEventListener("click", () => {
    state.retryWrongOnly = !state.retryWrongOnly;
    state.practiceIndex = 0;
    resetPracticeInput();
    rebuildPracticeDeck();
    renderPracticeMode(true);
  });

  el.debtToggle.addEventListener("click", () => {
    state.debtOnly = !state.debtOnly;
    state.practiceIndex = 0;
    resetPracticeInput();
    rebuildPracticeDeck();
    renderPracticeMode(true);
  });

  el.tocToggleBtn.addEventListener("click", () => {
    state.tocOpen = !state.tocOpen;
    renderToc();
  });

  el.tocGrid.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-toc-num]");
    if (btn) jumpToQuestionNumber(Number(btn.dataset.tocNum));
  });

  el.jumpForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    jumpToQuestionNumber(el.jumpNumInput.value);
  });

  el.prevPage.addEventListener("click", () => {
    if (state.page > 1) { state.page--; fetchQuestions(); window.scrollTo(0, 0); }
  });
  el.nextPage.addEventListener("click", () => {
    state.page++;
    fetchQuestions();
    window.scrollTo(0, 0);
  });

  // 6-character transfer / claim sync dialog
  document.getElementById("open-sync-btn").addEventListener("click", () => el.syncDialog.showModal());
  document.getElementById("sync-close-btn").addEventListener("click", () => el.syncDialog.close());

  document.getElementById("gen-sync-code-btn").addEventListener("click", async () => {
    const box = document.getElementById("generated-code-box");
    try {
      const res = await apiFetch("/api/progress/transfer-code", {
        method: "POST",
        body: JSON.stringify({ device_session_id: deviceId }),
      });
      box.hidden = false;
      document.getElementById("generated-code-text").textContent = res.code;
      document.getElementById("generated-code-exp").textContent =
        `Hết hạn lúc ${new Date(res.expires_at).toLocaleTimeString("vi-VN")}`;
    } catch (err) {
      box.hidden = false;
      document.getElementById("generated-code-text").textContent = "Lỗi";
      document.getElementById("generated-code-exp").textContent = err.message;
    }
  });

  const claimInput = document.getElementById("claim-code-input");
  claimInput.addEventListener("input", () => {
    claimInput.value = claimInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  });
  document.getElementById("claim-sync-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const msg = document.getElementById("claim-status-msg");
    msg.hidden = false;
    try {
      const res = await apiFetch("/api/progress/claim-code", {
        method: "POST",
        body: JSON.stringify({ code: claimInput.value.trim(), target_device_session_id: deviceId }),
      });
      msg.style.color = "var(--ok)";
      msg.textContent = `Đồng bộ thành công! Đã nhận ${res.synced_wrong_items} câu trong Sổ nợ.`;
      await loadWrongBank();
      if (state.mode === "read") renderReadMode();
      else renderPracticeMode(false);
    } catch (err) {
      msg.style.color = "var(--danger)";
      msg.textContent = err.message;
    }
  });
}

async function init() {
  initTheme("[data-theme-switcher]", { onPopoverOpen: animatePopover });
  initSplash();
  bindFullscreen();

  const fsBtn = document.querySelector("[data-fullscreen-btn]");
  if (fsBtn) fsBtn.innerHTML = ICONS.fullscreen;
  document.getElementById("cram-icon").innerHTML = ICONS.clock;
  document.getElementById("open-sync-btn").innerHTML = `${ICONS.sync}<span>Đồng bộ 6 ký tự</span>`;

  bindEvents();

  try {
    const subjects = await apiFetch("/api/subjects");
    state.subjects = (subjects || []).filter((s) => s.has_content);
    if (!state.subjects.length) {
      el.subjectSelect.innerHTML = `<option value="">Chưa có môn có đề</option>`;
      el.resultMeta.textContent = "0 môn có dữ liệu";
      el.readView.innerHTML = `<div class="card empty-state">Ngân hàng đề chưa có môn học nào được xuất bản.</div>`;
      return;
    }
    if (!state.subjectSlug || !state.subjects.some((s) => s.slug === state.subjectSlug)) {
      state.subjectSlug = state.subjects[0].slug;
    }
    el.subjectSelect.innerHTML = state.subjects
      .map(
        (s) =>
          `<option value="${escapeHtml(s.slug)}" ${s.slug === state.subjectSlug ? "selected" : ""}>${escapeHtml(s.name)} (${s.question_count} câu)</option>`
      )
      .join("");
  } catch (err) {
    showAlert(`Không kết nối được API: ${err.message}`);
    return;
  }

  await loadWrongBank();
  await fetchQuestions();
}

init();
