/**
 * HUB v2 Web Study controller:
 * - 2 modes on 1 data source: Outline Read (+ "15 phút trước giờ G") & Practice + Wrong-Bank (2-streak debt clear)
 * - Instant Vietnamese search, KaTeX math, Motion card-flip, 6-char device sync.
 */

import {
  ICONS,
  apiFetch,
  applyTheme,
  attachAutoHideOmnibar,
  escapeHtml,
  getDeviceSessionId,
  initSplash,
  prewarmMath,
  recordStudyActivity,
  renderMath,
  renderPromptHtml,
  stripVietnameseAccents,
} from "../shared-ui/core.js?v=20261220e";
import { mountGearDial } from "../shared-ui/gear-dial.js?v=20261220e";
import { fetchSWR } from "../shared-ui/idb-cache.js?v=20261220e";
import { animateCardFlip, animateDebtClear, animateReveal, animateSpringTap, triggerClickSpark } from "../shared-ui/motion.js?v=20261220e";
import { navigateTo, registerShell } from "../shared-ui/shell-router.js?v=20261220e";
import { mountShortAnswer4Box } from "../shared-ui/short-answer-4box.js?v=20261220e";

const deviceId = getDeviceSessionId();
const el = {};

const state = {
  mode: "read",
  subjectSlug: "",
  loadedSubjectSlug: "",
  allSubjectItems: [],
  chapter: "",
  questionType: "",
  q: "",
  page: 1,
  pageSize: 20,
  cramMode: false,
  spoilerMode: false,
  revealedIds: new Set(),
  themeBeforeCram: null,
  debtOnly: false,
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

function refreshDomRefs() {
  Object.assign(el, {
    subjectSelect: document.getElementById("subject-select"),
    chapterSelect: document.getElementById("chapter-select"),
    typeSelect: document.getElementById("type-select"),
    searchInput: document.getElementById("search-input"),
    spoilerToggle: document.getElementById("spoiler-toggle"),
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
    drawerPopover: document.getElementById("study-drawer-popover"),
    omnibar: document.getElementById("study-omnibar"),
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
  });
}

const TYPE_LABEL = {
  part1_mcq: "Phần I",
  part2_tf4: "Phần II · Đ/S",
  part3_short: "Phần III · Ngắn",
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
  el.tocTotalLabel.textContent = String(count);
  el.jumpNumInput.max = String(Math.max(1, count));
  if (el.drawerPopover) el.drawerPopover.hidden = !state.tocOpen;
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
  el.sessionStatsBadge.textContent = `✓ ${right} · ✕ ${wrong}`;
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
    el.subjectSelect.style.viewTransitionName = "active-subject-morph";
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
  const tabsWrap = document.getElementById("mode-tabs");
  if (tabsWrap) tabsWrap.setAttribute("data-active-idx", isRead ? "0" : "1");
  document.getElementById("tab-read").setAttribute("aria-selected", String(isRead));
  document.getElementById("tab-practice").setAttribute("aria-selected", String(!isRead));
  if (el.spoilerToggle) el.spoilerToggle.hidden = !isRead;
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
    el.readView.innerHTML = `<div class="empty-state">Không tìm thấy câu hỏi phù hợp với bộ lọc hiện tại.</div>`;
    return;
  }

  const letters = ["A", "B", "C", "D"];
  const tfLetters = ["a", "b", "c", "d"];

  el.readView.innerHTML = state.items
    .map((q, idx) => {
      const globalNum = (state.page - 1) * state.pageSize + idx + 1;
      const debt = state.wrongMap.get(q.id);
      const debtTag = debt && !debt.mastered
        ? `<span class="badge badge-warn">Nợ · ${debt.consecutive_correct}/2</span>`
        : "";

      const isMasked = state.spoilerMode && !state.revealedIds.has(q.id);
      let bodyHtml = "";
      if (q.question_type === "part1_mcq") {
        if (state.cramMode) {
          bodyHtml = isMasked
            ? `<button type="button" class="reveal-pill-btn" data-reveal-q="${escapeHtml(q.id)}">${ICONS.eye}<span>Chạm hiện đáp án &amp; Ý cốt lõi</span></button>`
            : `<div class="opt-row-flat is-correct">${ICONS.springCheck}<span><strong>${letters[q.correct_index]}. ${escapeHtml(q.options[q.correct_index])}</strong></span></div>`;
        } else {
          bodyHtml = `<ul class="opt-list">${q.options
            .map((opt, oi) => {
              const ok = oi === q.correct_index;
              const showOk = ok && !isMasked;
              return `<li class="opt-row-flat ${showOk ? "is-correct" : ""} ${isMasked ? "is-spoiler-pick" : ""}" ${isMasked ? `data-reveal-q="${escapeHtml(q.id)}"` : ""}>${showOk ? ICONS.springCheck : `<span class="mono text-muted">${letters[oi]}.</span>`}<span>${showOk ? `${letters[oi]}. ` : ""}${escapeHtml(opt)}</span></li>`;
            })
            .join("")}</ul>`;
        }
      } else if (q.question_type === "part2_tf4") {
        const rows = q.statements
          .map((st, si) => {
            const truth = Boolean(q.correct_flags[si]);
            return `<li class="opt-row-flat ${!isMasked && truth ? "is-correct" : ""} ${isMasked ? "is-spoiler-pick" : ""}" ${isMasked ? `data-reveal-q="${escapeHtml(q.id)}"` : ""}>
              <span class="badge ${isMasked ? "" : truth ? "badge-ok" : "badge-danger"} ${isMasked ? "spoiler-mask is-hidden-ans" : ""}">${tfLetters[si]}) ${truth ? "ĐÚNG" : "SAI"}</span>
              <span>${escapeHtml(st)}</span>
            </li>`;
          })
          .join("");
        bodyHtml = `<ul class="opt-list">${rows}</ul>`;
      } else {
        const ansStr = `${escapeHtml((q.accepted_answers || []).join(" | "))}${q.unit ? ` ${escapeHtml(q.unit)}` : ""}`;
        bodyHtml = `<div class="opt-row-flat ${isMasked ? "is-spoiler-pick" : "is-correct"}" ${isMasked ? `data-reveal-q="${escapeHtml(q.id)}"` : ""}>${isMasked ? ICONS.eye : ICONS.springCheck}<span>Đáp án: <strong class="mono ${isMasked ? "spoiler-mask is-hidden-ans" : ""}">${ansStr}</strong></span></div>`;
      }

      const coreHtml = isMasked
        ? `<div class="core-point-flat" data-reveal-q="${escapeHtml(q.id)}" style="cursor:pointer;">
             <strong>Ý cốt lõi:</strong> <span class="spoiler-mask is-hidden-ans">${escapeHtml(q.core_point)}</span>
           </div>`
        : `<div class="core-point-flat">
             <strong>Ý cốt lõi:</strong> <span class="highlight-sweep">${escapeHtml(q.core_point)}</span>
           </div>`;

      // 3D: Fold long explanations cleanly by default
      const explainHtml = !state.cramMode && q.explanation
        ? `<details class="explain-fold">
             <summary>Xem giải thích ▾</summary>
             <div class="explain-body">${escapeHtml(q.explanation)}</div>
           </details>`
        : "";

      const isHighlighted = state.highlightedNum === globalNum;
      return `
        <article class="study-item stack-sm ${isHighlighted ? "is-jump-highlight" : ""}" data-q-num="${globalNum}" data-q-id="${escapeHtml(q.id)}">
          <div class="q-meta-line">
            <div class="row" style="gap: 6px;">
              <span class="q-num-pill">#${globalNum}</span>
              <span>${TYPE_LABEL[q.question_type] || q.question_type} · ${escapeHtml(q.chapter_tag)}</span>
            </div>
            ${debtTag}
          </div>
          <div class="q-prompt stack-xs">${renderPromptHtml(q.prompt, state.cramMode ? [] : q.media_assets)}</div>
          ${bodyHtml}
          ${coreHtml}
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
    if (i < 6) animateReveal(card, i * 0.025);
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
    interactiveHtml = `<div id="practice-4box-host"></div>`;
  }

  let feedbackHtml = "";
  if (fb) {
    feedbackHtml = `
      <div id="practice-feedback-box" class="callout ${fb.isCorrect ? "callout-ok" : "callout-danger"} stack-sm" role="status">
        <strong style="display:inline-flex;align-items:center;gap:6px;">${fb.isCorrect ? ICONS.springCheck : ""}${fb.headline}</strong>
        ${fb.streakNote ? `<span>${escapeHtml(fb.streakNote)}</span>` : ""}
        <div class="core-point-flat"><strong>Ý cốt lõi:</strong> <span class="highlight-sweep">${escapeHtml(q.core_point)}</span></div>
        ${q.explanation ? `<details class="explain-fold"><summary>Xem giải thích ▾</summary><div class="explain-body">${escapeHtml(q.explanation)}</div></details>` : ""}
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
            : q.question_type === "part1_mcq"
              ? `<span class="text-muted" style="font-size: 0.84rem;">Chạm 1 đáp án để chấm ngay</span>`
              : `<button type="button" class="btn btn-primary" id="practice-check-btn">Kiểm tra đáp án</button>`
        }
      </div>
    </article>
  `;

  const card = document.getElementById("practice-card");
  await renderMath(card);
  if (flip) animateCardFlip(card, typeof flip === "number" ? flip : 1);
  if (fb?.debtCleared) {
    const fbBox = document.getElementById("practice-feedback-box");
    animateDebtClear(fbBox);
    triggerClickSpark(fbBox, "var(--ok)");
  }
  el.mobPrevBtn.disabled = state.practiceIndex === 0;
  el.mobMainBtn.textContent = fb ? "Câu tiếp →" : (q.question_type === "part1_mcq" ? "Bỏ qua →" : "Kiểm tra");

  // Pre-warm KaTeX memo cache for adjacent questions (i + 1 and i - 1) during idle time
  const adjTexts = [];
  for (const adjIdx of [state.practiceIndex + 1, state.practiceIndex - 1]) {
    const aq = pool[adjIdx];
    if (!aq) continue;
    adjTexts.push(aq.prompt, aq.core_point, aq.explanation);
    if (Array.isArray(aq.options)) adjTexts.push(...aq.options);
    if (Array.isArray(aq.statements)) adjTexts.push(...aq.statements);
  }
  if (adjTexts.length) {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 60));
    idle(() => prewarmMath(adjTexts));
  }

  card.querySelectorAll("[data-pick-mcq]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.practiceFeedback) return;
      const pickedIdx = Number(btn.dataset.pickMcq);
      state.practiceInput.mcq = pickedIdx;
      if (pickedIdx === q.correct_index) triggerClickSpark(btn, "var(--ok)");
      handleCheckPractice(q);
    });
  });
  card.querySelectorAll("[data-tf-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.practiceFeedback) return;
      state.practiceInput.tf4[Number(btn.dataset.tfIdx)] = btn.dataset.tfVal === "true";
      if (state.practiceInput.tf4.every((v) => v !== null)) {
        handleCheckPractice(q);
      } else {
        renderPracticeMode(false);
      }
    });
  });
  const shortHost = document.getElementById("practice-4box-host");
  if (shortHost) {
    mountShortAnswer4Box(shortHost, {
      value: state.practiceInput.short,
      disabled: Boolean(fb),
      unit: q.unit || "",
      onChange: (val) => { state.practiceInput.short = val; },
      onEnter: () => { if (!state.practiceFeedback) handleCheckPractice(q); },
    });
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

  // Optimistic UI (0ms): update local state & render feedback immediately, then sync DB in background
  recordStudyActivity(q.subject_id, q.id);
  state.sessionResults.set(q.id, isCorrect ? "right" : "wrong");
  const feedbackObj = { isCorrect, headline, streakNote: "", debtCleared: false };
  state.practiceFeedback = feedbackObj;
  renderPracticeMode(false);

  apiFetch("/api/progress/outcomes", {
    method: "POST",
    body: JSON.stringify({
      device_session_id: deviceId,
      subject_id: q.subject_id,
      outcomes: [{ question_id: q.id, chapter_tag: q.chapter_tag, is_correct: isCorrect }],
    }),
  })
    .then((updatedList) => {
      const updated = Array.isArray(updatedList) ? updatedList.find((x) => x.question_id === q.id) : null;
      if (updated) {
        state.wrongMap.set(q.id, updated);
        if (updated.mastered) {
          feedbackObj.debtCleared = true;
          feedbackObj.streakNote = "Xuất sắc! Đúng liên tiếp 2/2 lần — đã xóa khỏi Sổ nợ câu sai.";
        } else if (isCorrect) {
          feedbackObj.streakNote = `Tiến độ dọn nợ: ${updated.consecutive_correct}/2 lần đúng liên tiếp.`;
        } else {
          feedbackObj.streakNote = `Đã ghi vào Sổ nợ câu sai (sai ${updated.wrong_count} lần; cần đúng liên tiếp 2 lần để xóa).`;
        }
      }
      updateDebtBadge();
      if (state.practiceFeedback === feedbackObj) renderPracticeMode(false);
    })
    .catch(() => {
      feedbackObj.streakNote = "Đã chấm cục bộ (chưa đồng bộ được máy chủ lúc này).";
      if (state.practiceFeedback === feedbackObj) renderPracticeMode(false);
    });
}

function matchesLocalVietnameseQuery(q, foldedTokens) {
  const parts = [q.prompt, q.chapter_tag, q.core_point, q.explanation];
  if (Array.isArray(q.options)) parts.push(...q.options);
  if (Array.isArray(q.statements)) parts.push(...q.statements);
  const haystack = stripVietnameseAccents(parts.join(" "));
  return foldedTokens.every((tok) => haystack.includes(tok));
}

async function applyLocalFiltersAndRender() {
  let filtered = state.allSubjectItems;
  if (state.chapter) {
    filtered = filtered.filter((item) => item.chapter_tag === state.chapter);
  }
  if (state.questionType) {
    filtered = filtered.filter((item) => item.question_type === state.questionType);
  }
  if (state.q.trim()) {
    const folded = stripVietnameseAccents(state.q);
    if (folded) {
      const tokens = folded.split(" ").filter(Boolean);
      filtered = filtered.filter((item) => matchesLocalVietnameseQuery(item, tokens));
    }
  }

  state.total = filtered.length;
  if (state.mode === "practice") {
    state.items = filtered;
  } else {
    const maxPage = Math.max(1, Math.ceil(state.total / state.pageSize));
    if (state.page > maxPage) state.page = maxPage;
    const start = (state.page - 1) * state.pageSize;
    state.items = filtered.slice(start, start + state.pageSize);
  }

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
}

async function fetchQuestions() {
  if (!state.subjectSlug) return;
  showAlert("");

  // Instant < 2ms local path once the subject bank is loaded in RAM
  if (state.loadedSubjectSlug === state.subjectSlug && state.allSubjectItems.length > 0) {
    await applyLocalFiltersAndRender();
    return;
  }

  el.resultMeta.textContent = "Đang tải...";
  if (state.mode === "read" && el.readView) {
    el.readView.innerHTML = `<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>`;
  }
  const slug = state.subjectSlug;
  const apiPath = `/api/study/${encodeURIComponent(slug)}/questions?page=1&page_size=500`;
  try {
    const applyBank = async (data) => {
      if (!data || state.subjectSlug !== slug) return;
      state.loadedSubjectSlug = slug;
      state.allSubjectItems = data.items || [];
      state.chapters = data.chapters || [];
      await applyLocalFiltersAndRender();
    };
    const { data } = await fetchSWR(`study:${slug}`, apiPath, {
      onRevalidated: (fresh) => { applyBank(fresh); },
    });
    await applyBank(data);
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
    try { localStorage.setItem("hub_v2_last_subject", state.subjectSlug); } catch {}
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

  // 3D: Active Recall spoiler toggle & per-question tap-to-reveal
  el.spoilerToggle?.addEventListener("click", () => {
    state.spoilerMode = !state.spoilerMode;
    state.revealedIds.clear();
    el.spoilerToggle.setAttribute("aria-checked", String(state.spoilerMode));
    const ic = document.getElementById("spoiler-icon");
    if (ic) ic.innerHTML = state.spoilerMode ? ICONS.eye : ICONS.eyeOff;
    renderReadMode();
  });

  el.readView.addEventListener("click", (ev) => {
    if (!state.spoilerMode) return;
    const hit = ev.target.closest("[data-reveal-q]");
    if (!hit) return;
    const qid = hit.dataset.revealQ;
    if (!qid || state.revealedIds.has(qid)) return;
    state.revealedIds.add(qid);
    renderReadMode();
  });

  // Mobile 1-hand bottom bar & horizontal swipe in Practice mode
  el.mobPrevBtn.addEventListener("click", () => document.getElementById("practice-prev-btn")?.click());
  el.mobMainBtn.addEventListener("click", () => {
    const btn = document.getElementById("practice-next-btn") || document.getElementById("practice-check-btn");
    if (btn) {
      btn.click();
      return;
    }
    const nextPool = getPracticePool();
    if (nextPool.length) {
      state.practiceIndex = (state.practiceIndex + 1) % nextPool.length;
      resetPracticeInput();
      renderPracticeMode(1);
    }
  });
  el.mobTocBtn.addEventListener("click", () => {
    state.tocOpen = !state.tocOpen;
    renderToc();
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
    if (btn) {
      state.tocOpen = false;
      renderToc();
      jumpToQuestionNumber(Number(btn.dataset.tocNum));
    }
  });

  el.jumpForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    state.tocOpen = false;
    renderToc();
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

export async function mountView({ params = new URLSearchParams(window.location.search), gearDial } = {}) {
  refreshDomRefs();
  state.mode = params.get("mode") === "practice" ? "practice" : "read";
  state.subjectSlug = params.get("subject") || "";
  state.debtOnly = params.get("debt") === "1";
  state.chapter = "";
  state.questionType = "";
  state.q = params.get("q") || "";
  state.page = 1;
  state.cramMode = false;
  state.spoilerMode = false;
  state.revealedIds.clear();
  state.tocOpen = false;
  const cleanupAutoHide = attachAutoHideOmnibar(el.omnibar, { isPinned: () => state.tocOpen });
  state.highlightedNum = null;
  state.pendingScrollNum = null;
  if (el.searchInput) el.searchInput.value = state.q;

  const studyContextSlots = [
    {
      id: "study-quick",
      label: "Ôn nhanh",
      icon: ICONS.bolt,
      render(panel) {
        panel.innerHTML = `
          <div class="gear-theme-strip">
            <button type="button" data-gear-mode="read">Đọc</button>
            <button type="button" data-gear-mode="practice">Luyện</button>
            <button type="button" data-gear-cram>15p</button>
            <button type="button" data-gear-debt>Nợ</button>
          </div>
        `;
        panel.querySelectorAll("[data-gear-mode]").forEach((b) => {
          b.addEventListener("click", () => {
            state.mode = b.dataset.gearMode;
            state.page = 1;
            gearDial?.close?.();
            fetchQuestions();
          });
        });
        panel.querySelector("[data-gear-cram]").addEventListener("click", () => {
          if (state.mode !== "read") {
            state.mode = "read";
            state.page = 1;
            fetchQuestions();
          }
          el.cramToggle.click();
          gearDial?.close?.();
        });
        panel.querySelector("[data-gear-debt]").addEventListener("click", () => {
          state.mode = "practice";
          state.debtOnly = true;
          state.page = 1;
          gearDial?.close?.();
          fetchQuestions();
        });
      },
      onFocus(panel) {
        if (!panel) return;
        const debtBtn = panel.querySelector("[data-gear-debt]");
        if (debtBtn) debtBtn.textContent = `Nợ ${el.debtCount?.textContent || "0"}`;
      },
    },
    {
      id: "study-search",
      label: "Tìm",
      icon: ICONS.search,
      render(panel) {
        panel.innerHTML = `
          <input type="search" class="omni-search" style="padding-left:10px;" data-gear-search placeholder="Từ khóa / #câu..." />
        `;
        const inp = panel.querySelector("[data-gear-search]");
        inp.addEventListener("input", () => {
          el.searchInput.value = inp.value;
          el.searchInput.dispatchEvent(new Event("input"));
        });
      },
      onFocus(panel) {
        const inp = panel?.querySelector("[data-gear-search]");
        if (inp && el.searchInput && inp.value !== el.searchInput.value) inp.value = el.searchInput.value;
      },
    },
  ];

  gearDial?.setLocked?.(false);
  gearDial?.setContextSlots?.(studyContextSlots);

  const setIcon = (id, svg) => {
    const node = document.getElementById(id);
    if (node) node.innerHTML = svg;
  };
  setIcon("study-search-icon", ICONS.search);
  setIcon("spoiler-icon", ICONS.eyeOff);
  setIcon("cram-icon", ICONS.bolt);
  setIcon("restart-practice-btn", ICONS.refresh);
  setIcon("shuffle-q-btn", ICONS.shuffle);
  setIcon("shuffle-opt-btn", ICONS.swap);
  setIcon("debt-icon", ICONS.flag);
  setIcon("toc-icon", ICONS.sliders);
  setIcon("open-sync-btn", ICONS.sync);

  bindEvents();

  // Close filter/TOC popover on outside click & handle fast study keyboard shortcuts
  const onDocClick = (ev) => {
    if (state.tocOpen && el.omnibar && !el.omnibar.contains(ev.target)) {
      state.tocOpen = false;
      renderToc();
    }
  };
  const onKeyDown = (ev) => {
    const tag = document.activeElement?.tagName || "";
    const inField = ["INPUT", "TEXTAREA", "SELECT"].includes(tag);
    if ((ev.key === "/" || ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k")) && !inField) {
      ev.preventDefault();
      el.searchInput?.focus();
      el.searchInput?.select();
      return;
    }
    if (ev.key === "Escape" && state.tocOpen) {
      state.tocOpen = false;
      renderToc();
      return;
    }
    if (inField || el.syncDialog?.open) return;
    if (ev.key.toLowerCase() === "m") {
      ev.preventDefault();
      state.tocOpen = !state.tocOpen;
      renderToc();
      return;
    }
    if (state.mode === "practice") {
      const keyMap = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };
      const pick = keyMap[ev.key.toLowerCase()];
      if (pick !== undefined && !state.practiceFeedback) {
        const btn = document.querySelector(`[data-pick-mcq="${pick}"]`);
        if (btn) { ev.preventDefault(); btn.click(); return; }
      }
      if (ev.key === "ArrowRight" || (ev.key === " " && state.practiceFeedback)) {
        const nextBtn = document.getElementById("practice-next-btn");
        if (nextBtn) { ev.preventDefault(); nextBtn.click(); }
        else if (ev.key === "ArrowRight") {
          const pool = getPracticePool();
          if (pool.length && state.practiceIndex < pool.length - 1) {
            ev.preventDefault();
            state.practiceIndex++;
            resetPracticeInput();
            renderPracticeMode(1);
          }
        }
      } else if (ev.key === "ArrowLeft") {
        const prevBtn = document.getElementById("practice-prev-btn");
        if (prevBtn && !prevBtn.disabled) { ev.preventDefault(); prevBtn.click(); }
      }
    }
  };
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onKeyDown);

  try {
    const bootPath = `/api/bootstrap?device_session_id=${encodeURIComponent(deviceId)}`;
    const { data: boot } = await fetchSWR(`bootstrap:${deviceId}`, bootPath);
    const subjects = boot?.subjects || [];
    state.subjects = subjects.filter((s) => s.has_content);
    state.wrongMap.clear();
    for (const item of boot?.wrong_bank || []) state.wrongMap.set(item.question_id, item);
    updateDebtBadge();

    if (!state.subjects.length) {
      el.subjectSelect.innerHTML = `<option value="">Chưa có môn có đề</option>`;
      el.resultMeta.textContent = "0 môn có dữ liệu";
      el.readView.innerHTML = `<div class="card empty-state">Ngân hàng đề chưa có môn học nào được xuất bản.</div>`;
      return () => {};
    }
    if (!state.subjectSlug || !state.subjects.some((s) => s.slug === state.subjectSlug)) {
      state.subjectSlug = state.subjects[0].slug;
    }
    try { localStorage.setItem("hub_v2_last_subject", state.subjectSlug); } catch {}
    el.subjectSelect.innerHTML = state.subjects
      .map(
        (s) =>
          `<option value="${escapeHtml(s.slug)}" ${s.slug === state.subjectSlug ? "selected" : ""}>${escapeHtml(s.name)} (${s.question_count})</option>`
      )
      .join("");
  } catch (err) {
    showAlert(`Không kết nối được API: ${err.message}`);
    return () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }

  el.subjectSelect.style.viewTransitionName = "active-subject-morph";
  const jumpOnMount = state.q.trim().match(/^(?:#|câu\s+)(\d+)$/i);
  await fetchQuestions();
  if (jumpOnMount) {
    state.q = "";
    if (el.searchInput) el.searchInput.value = "";
    await jumpToQuestionNumber(Number(jumpOnMount[1]));
  }
  return () => {
    cleanupAutoHide();
    document.removeEventListener("click", onDocClick);
    document.removeEventListener("keydown", onKeyDown);
    if (state.themeBeforeCram) {
      applyTheme(state.themeBeforeCram, { persist: false });
      state.themeBeforeCram = null;
    }
  };
}

if (typeof window !== "undefined" && !window.__HUB_SHELL_ACTIVE__ && window.location.pathname.includes("/web-study/")) {
  window.__HUB_SHELL_ACTIVE__ = true;
  const gearDial = mountGearDial({ active: "study", onSpringTap: animateSpringTap });
  initSplash();
  mountView({ params: new URLSearchParams(window.location.search), gearDial }).then((unmount) => {
    registerShell({ routeKey: "study", gearDial, unmount });
  });
}
