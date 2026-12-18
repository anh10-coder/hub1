/**
 * HUB v2 Isolated Live Exam Controller.
 * Strictly imports ONLY config.js, core.js, gear-dial.js (examSafe), and short-answer-4box.js.
 * Zero audio, zero external animation library, zero study/studio code.
 */

import { LEADERBOARD_POLL_INTERVAL_MS } from "../shared-ui/config.js";
import {
  ICONS,
  apiFetch,
  escapeHtml,
  getDeviceSessionId,
  initSplash,
  renderMath,
  renderPromptHtml,
} from "../shared-ui/core.js";
import { mountGearDial } from "../shared-ui/gear-dial.js";
import { mountShortAnswer4Box } from "../shared-ui/short-answer-4box.js";

const deviceId = getDeviceSessionId();
const el = {};

const state = {
  stage: "lobby", // lobby | active | result
  roomCode: "",
  attemptId: "",
  title: "",
  studentName: "",
  serverEndsAtMs: 0,
  serverOffsetMs: 0,
  questions: [],
  currentIndex: 0,
  answers: new Map(), // question_id -> { question_type, selected_index?, tf4_answers?, short_answer? }
  flags: new Set(),
  tabSwitches: 0,
  submitting: false,
  timerHandle: null,
  pollHandle: null,
  pollStartedAt: 0,
  roomClosed: false,
  result: null,
  leaderboard: null,
};

function refreshExamDomRefs() {
  Object.assign(el, {
    liveStrip: document.getElementById("exam-live-strip"),
    headerTitle: document.getElementById("header-room-title"),
    tabBadge: document.getElementById("live-tab-badge"),
    timer: document.getElementById("live-timer"),
    tabWarn: document.getElementById("tab-warning-banner"),
    errBox: document.getElementById("exam-error"),
    lobbyView: document.getElementById("lobby-view"),
    activeView: document.getElementById("active-view"),
    resultView: document.getElementById("result-view"),
    lobbyCode: document.getElementById("lobby-code"),
    lobbyName: document.getElementById("lobby-name"),
    lobbyBtn: document.getElementById("lobby-submit-btn"),
    stage: document.getElementById("question-stage"),
    map: document.getElementById("question-map"),
    progress: document.getElementById("answered-progress"),
    flagBtn: document.getElementById("flag-q-btn"),
    prevBtn: document.getElementById("prev-q-btn"),
    nextBtn: document.getElementById("next-q-btn"),
    submitBtn: document.getElementById("submit-exam-btn"),
  });
}

const TYPE_LABEL = {
  part1_mcq: "Phần I · Trắc nghiệm",
  part2_tf4: "Phần II · Đúng/Sai",
  part3_short: "Phần III · Trả lời ngắn",
};

function showError(msg) {
  el.errBox.hidden = !msg;
  el.errBox.textContent = msg || "";
}

function isQuestionAnswered(q) {
  const ans = state.answers.get(q.id);
  if (!ans) return false;
  if (q.question_type === "part1_mcq") return ans.selected_index !== null && ans.selected_index !== undefined;
  if (q.question_type === "part2_tf4") return Array.isArray(ans.tf4_answers) && ans.tf4_answers.some((v) => v !== null);
  return Boolean(ans.short_answer && ans.short_answer.trim());
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

let gearDial = null;

function buildMapButtonsHtml() {
  let done = 0;
  const html = state.questions
    .map((q, idx) => {
      const answered = isQuestionAnswered(q);
      if (answered) done++;
      const flagged = state.flags.has(q.id);
      const current = idx === state.currentIndex;
      const cls = [
        "q-map-btn",
        answered ? "is-answered" : "",
        flagged ? "is-flagged" : "",
        current ? "is-current" : "",
      ].filter(Boolean).join(" ");
      return `<button type="button" class="${cls}" data-jump="${idx}" aria-label="Câu ${idx + 1}${answered ? ", đã làm" : ", chưa làm"}${flagged ? ", đã cắm cờ" : ""}">${idx + 1}</button>`;
    })
    .join("");
  return { html, done };
}

function renderMap() {
  const { html, done } = buildMapButtonsHtml();
  el.map.innerHTML = html;
  el.progress.textContent = `${done}/${state.questions.length}`;

  const gearMapHost = gearDial?.getPanel("exam-map")?.querySelector("[data-gear-exam-map]");
  if (gearMapHost) gearMapHost.innerHTML = html;
  const gearSubmitMeta = gearDial?.getPanel("exam-submit")?.querySelector("[data-gear-submit-meta]");
  if (gearSubmitMeta) gearSubmitMeta.textContent = `Đã hoàn thành ${done} / ${state.questions.length} câu`;
}

async function renderActiveQuestion() {
  const q = state.questions[state.currentIndex];
  if (!q) return;
  const ans = state.answers.get(q.id) || {};
  const letters = ["A", "B", "C", "D"];
  const tfLetters = ["a", "b", "c", "d"];

  let inputHtml = "";
  if (q.question_type === "part1_mcq") {
    inputHtml = `<div class="stack-sm">${q.options
      .map(
        (opt, i) => `
          <button type="button" class="opt-btn" data-mcq="${i}" aria-pressed="${ans.selected_index === i}">
            <strong class="mono">${letters[i]}.</strong>
            <span>${escapeHtml(opt)}</span>
          </button>`
      )
      .join("")}</div>`;
  } else if (q.question_type === "part2_tf4") {
    const flags = Array.isArray(ans.tf4_answers) ? ans.tf4_answers : [null, null, null, null];
    inputHtml = `<div class="stack-sm">${q.statements
      .map(
        (st, i) => `
          <div class="tf-row">
            <div><strong class="mono">${tfLetters[i]})</strong> ${escapeHtml(st)}</div>
            <div class="tf-group" role="group" aria-label="Mệnh đề ${tfLetters[i]}">
              <button type="button" data-tf="${i}" data-val="true" aria-pressed="${flags[i] === true}">Đúng</button>
              <button type="button" data-tf="${i}" data-val="false" aria-pressed="${flags[i] === false}">Sai</button>
            </div>
          </div>`
      )
      .join("")}</div>`;
  } else {
    inputHtml = `<div id="exam-4box-host"></div>`;
  }

  el.stage.innerHTML = `
    <div class="row-between">
      <div class="row" style="gap: 8px;">
        <span class="badge badge-primary">Câu ${state.currentIndex + 1} / ${state.questions.length}</span>
        <span class="badge">${TYPE_LABEL[q.question_type]}</span>
        <span class="badge">${escapeHtml(q.chapter_tag)}</span>
      </div>
      ${state.flags.has(q.id) ? `<span class="badge badge-warn">${ICONS.flag} Đã cắm cờ</span>` : ""}
    </div>
    <div class="stack-sm">${renderPromptHtml(q.prompt, q.media_assets)}</div>
    ${inputHtml}
  `;

  el.prevBtn.disabled = state.currentIndex === 0;
  el.nextBtn.disabled = state.currentIndex >= state.questions.length - 1;
  el.flagBtn.setAttribute("aria-pressed", String(state.flags.has(q.id)));
  el.flagBtn.innerHTML = `${ICONS.flag}<span>${state.flags.has(q.id) ? "Bỏ cờ" : "Cắm cờ"}</span>`;

  renderMap();
  await renderMath(el.stage);

  el.stage.querySelectorAll("[data-mcq]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.answers.set(q.id, { question_type: "part1_mcq", selected_index: Number(btn.dataset.mcq) });
      renderActiveQuestion();
    });
  });
  el.stage.querySelectorAll("[data-tf]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cur = state.answers.get(q.id)?.tf4_answers || [null, null, null, null];
      const next = [...cur];
      next[Number(btn.dataset.tf)] = btn.dataset.val === "true";
      state.answers.set(q.id, { question_type: "part2_tf4", tf4_answers: next });
      renderActiveQuestion();
    });
  });
  const shortHost = document.getElementById("exam-4box-host");
  if (shortHost) {
    mountShortAnswer4Box(shortHost, {
      value: ans.short_answer || "",
      unit: q.unit || "",
      onChange: (val) => {
        state.answers.set(q.id, { question_type: "part3_short", short_answer: val });
        renderMap();
      },
    });
  }
}

function startServerTimer() {
  clearInterval(state.timerHandle);
  el.timer.hidden = false;
  const tick = () => {
    const serverNow = Date.now() + state.serverOffsetMs;
    const remSec = Math.ceil((state.serverEndsAtMs - serverNow) / 1000);
    el.timer.textContent = formatDuration(remSec);
    el.timer.classList.toggle("is-urgent", remSec <= 60);
    if (remSec <= 0 && !state.submitting) {
      clearInterval(state.timerHandle);
      submitExam(true);
    }
  };
  tick();
  state.timerHandle = setInterval(tick, 1000);
}

async function handleVisibilityChange() {
  if (state.stage === "result") {
    if (document.hidden) {
      clearInterval(state.pollHandle);
      state.pollHandle = null;
    } else if (!state.roomClosed && Date.now() - state.pollStartedAt < 5 * 60 * 1000) {
      startLeaderboardPolling(false);
    }
    return;
  }
  if (state.stage !== "active" || !state.attemptId) return;
  if (document.hidden) {
    state.tabSwitches += 1;
    el.tabBadge.hidden = false;
    el.tabBadge.textContent = `Rời tab: ${state.tabSwitches}`;
    try {
      const res = await apiFetch(`/api/attempts/${encodeURIComponent(state.attemptId)}/telemetry`, {
        method: "POST",
        body: JSON.stringify({ tab_switches_delta: 1, device_session_id: deviceId }),
      });
      state.tabSwitches = res.tab_switch_count;
      el.tabBadge.textContent = `Rời tab: ${state.tabSwitches}`;
    } catch {}
  } else if (state.tabSwitches > 0) {
    el.tabWarn.hidden = false;
    el.tabWarn.innerHTML = `${ICONS.alert} <strong>Cảnh báo giám sát:</strong> Hệ thống đã ghi nhận bạn rời khỏi màn hình thi <strong>${state.tabSwitches} lần</strong>.`;
  }
}

async function submitExam(autoSubmit = false) {
  if (state.submitting) return;
  if (!autoSubmit) {
    const unanswered = state.questions.filter((q) => !isQuestionAnswered(q)).length;
    const promptMsg = unanswered > 0
      ? `Còn ${unanswered} câu chưa làm. Bạn chắc chắn muốn nộp bài ngay?`
      : "Xác nhận nộp bài thi?";
    if (!window.confirm(promptMsg)) return;
  }

  state.submitting = true;
  el.submitBtn.disabled = true;
  el.submitBtn.textContent = "Đang chấm bài...";
  showError("");

  const answersPayload = [];
  for (const q of state.questions) {
    const a = state.answers.get(q.id);
    if (!a) continue;
    if (q.question_type === "part1_mcq" && a.selected_index !== undefined && a.selected_index !== null) {
      answersPayload.push({ question_id: q.id, question_type: "part1_mcq", selected_index: a.selected_index });
    } else if (q.question_type === "part2_tf4" && Array.isArray(a.tf4_answers)) {
      answersPayload.push({ question_id: q.id, question_type: "part2_tf4", tf4_answers: a.tf4_answers });
    } else if (q.question_type === "part3_short" && a.short_answer) {
      answersPayload.push({ question_id: q.id, question_type: "part3_short", short_answer: a.short_answer });
    }
  }

  try {
    const res = await apiFetch(`/api/attempts/${encodeURIComponent(state.attemptId)}/submit`, {
      method: "POST",
      body: JSON.stringify({ device_session_id: deviceId, answers: answersPayload }),
    });
    clearInterval(state.timerHandle);
    state.stage = "result";
    state.result = res;
    el.activeView.hidden = true;
    el.liveStrip.hidden = true;
    el.timer.hidden = true;
    el.tabWarn.hidden = true;
    el.resultView.hidden = false;
    gearDial?.setLocked(false);
    await renderResults();
    startLeaderboardPolling();
  } catch (err) {
    state.submitting = false;
    el.submitBtn.disabled = false;
    el.submitBtn.textContent = "Nộp bài thi";
    showError(`Không thể nộp bài: ${err.message}`);
  }
}

function summarizeThreeParts(details) {
  const parts = {
    part1_mcq: { label: "Phần I · Trắc nghiệm", earned: 0, max: 0, count: 0 },
    part2_tf4: { label: "Phần II · Đúng/Sai", earned: 0, max: 0, count: 0 },
    part3_short: { label: "Phần III · Trả lời ngắn", earned: 0, max: 0, count: 0 },
  };
  for (const d of details || []) {
    const bucket = parts[d.question_type];
    if (!bucket) continue;
    bucket.earned += Number(d.earned_score || 0);
    bucket.max += Number(d.max_score || 0);
    bucket.count += 1;
  }
  return parts;
}

function drawScoreCardCanvas(result, parts, rankText) {
  const canvas = document.getElementById("score-canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;

  // Clean high-contrast academic poster palette (no cluttered gradients)
  ctx.fillStyle = "#0D1420";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#141E2E";
  ctx.fillRect(56, 56, W - 112, H - 112);
  ctx.strokeStyle = "#3A4F6E";
  ctx.lineWidth = 3;
  ctx.strokeRect(56, 56, W - 112, H - 112);

  // Header badge
  ctx.fillStyle = "#60A5FA";
  ctx.fillRect(104, 108, 264, 52);
  ctx.fillStyle = "#0A101B";
  ctx.font = "bold 28px monospace";
  ctx.fillText("HUB v2 · THPT", 124, 144);

  ctx.fillStyle = "#9EB0C7";
  ctx.font = "600 26px sans-serif";
  ctx.fillText(`MÃ PHÒNG: ${result.room_code}`, W - 360, 144);

  // Title & Student
  ctx.fillStyle = "#E8EEF7";
  ctx.font = "bold 46px sans-serif";
  ctx.fillText(result.student_name.slice(0, 28), 104, 240);

  ctx.fillStyle = "#9EB0C7";
  ctx.font = "500 28px sans-serif";
  ctx.fillText((state.title || "Bài thi trực tuyến").slice(0, 42), 104, 290);

  // Big Score Panel
  ctx.fillStyle = "#1B283D";
  ctx.fillRect(104, 340, W - 208, 220);
  ctx.fillStyle = "#34D399";
  ctx.font = "bold 116px monospace";
  ctx.fillText(`${result.score.toFixed(2)}`, 144, 480);

  ctx.fillStyle = "#9EB0C7";
  ctx.font = "600 40px monospace";
  ctx.fillText(`/ ${result.max_score.toFixed(2)} điểm`, 480, 480);

  ctx.fillStyle = "#E8EEF7";
  ctx.font = "600 26px sans-serif";
  ctx.fillText(
    `Thời gian: ${formatDuration(result.duration_seconds)}   ·   Rời tab: ${result.tab_switch_count}   ·   ${rankText}`,
    144,
    532
  );

  // 3-Part Breakdown Bars
  let y = 630;
  for (const key of ["part1_mcq", "part2_tf4", "part3_short"]) {
    const p = parts[key];
    ctx.fillStyle = "#E8EEF7";
    ctx.font = "bold 30px sans-serif";
    ctx.fillText(p.label, 104, y);
    ctx.fillStyle = "#60A5FA";
    ctx.font = "bold 30px monospace";
    const scoreTxt = `${p.earned.toFixed(2)} / ${p.max.toFixed(2)}đ`;
    ctx.fillText(scoreTxt, W - 340, y);

    const barW = W - 208;
    const ratio = p.max > 0 ? Math.min(1, p.earned / p.max) : 0;
    ctx.fillStyle = "#26354C";
    ctx.fillRect(104, y + 20, barW, 24);
    ctx.fillStyle = key === "part2_tf4" ? "#34D399" : "#60A5FA";
    ctx.fillRect(104, y + 20, Math.round(barW * ratio), 24);
    y += 140;
  }

  // Footer
  ctx.fillStyle = "#9EB0C7";
  ctx.font = "500 24px monospace";
  const stamp = new Date(result.submitted_at).toLocaleString("vi-VN");
  ctx.fillText(`Chấm tự động phía máy chủ · ${stamp}`, 104, H - 110);
}

async function renderResults() {
  const r = state.result;
  if (!r) return;
  const parts = summarizeThreeParts(r.details);

  document.getElementById("res-headline").textContent = `${r.student_name} — Phòng ${r.room_code}`;
  document.getElementById("res-meta").textContent =
    `Thời gian làm bài: ${formatDuration(r.duration_seconds)} · Số lần rời tab: ${r.tab_switch_count}`;
  document.getElementById("res-total-score").textContent = `${r.score.toFixed(2)} / ${r.max_score.toFixed(2)}`;

  document.getElementById("res-parts").innerHTML = ["part1_mcq", "part2_tf4", "part3_short"]
    .map((key) => {
      const p = parts[key];
      return `
        <div class="card stack-sm" style="background: var(--surface-alt);">
          <span class="text-muted" style="font-size: 0.82rem; font-weight: 600;">${p.label}</span>
          <strong class="mono" style="font-size: 1.35rem;">${p.earned.toFixed(2)} / ${p.max.toFixed(2)}đ</strong>
          <span class="text-muted" style="font-size: 0.8rem;">${p.count} câu</span>
        </div>
      `;
    })
    .join("");

  drawScoreCardCanvas(r, parts, "Xếp hạng: ...");

  const qById = new Map(state.questions.map((q) => [q.id, q]));
  const letters = ["A", "B", "C", "D"];
  const tfLetters = ["a", "b", "c", "d"];

  const detailsEl = document.getElementById("details-list");
  detailsEl.innerHTML = r.details
    .map((d, idx) => {
      const q = qById.get(d.question_id);
      let keyHtml = "";
      if (d.question_type === "part1_mcq" && d.correct_display_index !== null) {
        const optText = q?.options?.[d.correct_display_index] || "";
        keyHtml = `<strong>Đáp án đúng:</strong> ${letters[d.correct_display_index]}. ${escapeHtml(optText)}`;
      } else if (d.question_type === "part2_tf4" && Array.isArray(d.correct_display_flags)) {
        keyHtml = `<strong>Đáp án đúng:</strong> ${d.correct_display_flags
          .map((f, i) => `${tfLetters[i]}-${f ? "Đ" : "S"}`)
          .join(", ")}`;
      } else if (Array.isArray(d.accepted_answers)) {
        keyHtml = `<strong>Đáp án đúng:</strong> <span class="mono">${escapeHtml(d.accepted_answers.join(" | "))}</span>`;
      }
      return `
        <article class="card stack-sm" style="background: var(--surface-alt);">
          <div class="row-between">
            <span class="badge ${d.is_correct ? "badge-ok" : "badge-danger"}">
              Câu ${idx + 1} · ${d.earned_score.toFixed(2)} / ${d.max_score.toFixed(2)}đ
            </span>
            <span class="badge">${escapeHtml(d.chapter_tag)}</span>
          </div>
          ${q ? renderPromptHtml(q.prompt, q.media_assets) : ""}
          <p>${keyHtml}</p>
          <div class="callout callout-ok"><strong>Ý cốt lõi:</strong> ${escapeHtml(d.core_point)}</div>
          ${d.explanation ? `<p class="text-muted" style="font-size: 0.9rem;"><strong>Giải thích:</strong> ${escapeHtml(d.explanation)}</p>` : ""}
        </article>
      `;
    })
    .join("");

  await renderMath(detailsEl);
}

async function fetchLeaderboard() {
  if (!state.roomCode || document.hidden) return;
  try {
    const lb = await apiFetch(`/api/rooms/${encodeURIComponent(state.roomCode)}/leaderboard`);
    state.leaderboard = lb;

    const lbBody = document.getElementById("lb-body");
    lbBody.innerHTML = (lb.leaderboard || [])
      .map(
        (row) => `
          <tr>
            <td class="mono"><strong>#${row.rank}</strong></td>
            <td>${escapeHtml(row.student_name)}</td>
            <td class="mono"><strong>${row.score.toFixed(2)}</strong></td>
            <td class="mono">${formatDuration(row.duration_seconds)}</td>
            <td class="mono">${row.tab_switch_count}</td>
          </tr>`
      )
      .join("") || `<tr><td colspan="5" class="text-muted">Chưa có thí sinh nộp bài.</td></tr>`;

    const myRow = (lb.leaderboard || []).find((x) => x.student_name === state.studentName);
    if (state.result) {
      const rankTxt = myRow ? `Hạng #${myRow.rank}/${lb.total_submitted}` : `Tổng ${lb.total_submitted} bài`;
      drawScoreCardCanvas(state.result, summarizeThreeParts(state.result.details), rankTxt);
    }

    const topWrongEl = document.getElementById("top-wrong-list");
    if (!lb.top_wrong_questions?.length) {
      topWrongEl.innerHTML = `<p class="text-muted">Chưa có câu sai nổi bật trong lớp.</p>`;
    } else {
      topWrongEl.innerHTML = lb.top_wrong_questions
        .map(
          (w, i) => `
            <div class="callout callout-warn stack-sm">
              <div class="row-between">
                <strong>#${i + 1} · ${escapeHtml(w.chapter_tag)}</strong>
                <span class="badge badge-danger">${w.wrong_count}/${w.attempt_count} sai (${Math.round(w.wrong_rate * 100)}%)</span>
              </div>
              <p style="font-size: 0.9rem;">${escapeHtml(w.prompt.slice(0, 180))}${w.prompt.length > 180 ? "…" : ""}</p>
            </div>`
        )
        .join("");
      await renderMath(topWrongEl);
    }
    if (lb.room_status === "closed") {
      state.roomClosed = true;
      clearInterval(state.pollHandle);
      state.pollHandle = null;
      const badge = document.getElementById("lb-poll-badge");
      if (badge) badge.textContent = "Phòng thi đã đóng";
    }
  } catch {}
}

function startLeaderboardPolling(resetClock = true) {
  clearInterval(state.pollHandle);
  state.pollHandle = null;
  if (state.roomClosed || document.hidden) return;
  if (resetClock) state.pollStartedAt = Date.now();
  fetchLeaderboard();
  // shortcut: dùng polling 4s trên Vercel Serverless thay WebSocket;
  // nâng cấp sang Supabase Realtime / WebSocket khi nhiều lớp thi đồng thời.
  state.pollHandle = setInterval(() => {
    if (state.roomClosed || document.hidden || Date.now() - state.pollStartedAt >= 5 * 60 * 1000) {
      clearInterval(state.pollHandle);
      state.pollHandle = null;
      const badge = document.getElementById("lb-poll-badge");
      if (badge && !state.roomClosed && !document.hidden) {
        badge.textContent = "Đã dừng tự cập nhật";
      }
      return;
    }
    fetchLeaderboard();
  }, LEADERBOARD_POLL_INTERVAL_MS);
}

function bindEvents() {
  el.lobbyCode.value = state.roomCode;
  el.lobbyCode.addEventListener("input", () => {
    el.lobbyCode.value = el.lobbyCode.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  });

  document.getElementById("lobby-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    showError("");
    const code = el.lobbyCode.value.trim().toUpperCase();
    const name = el.lobbyName.value.trim();
    if (code.length !== 6) { showError("Mã phòng phải gồm đúng 6 ký tự."); return; }
    if (!name) { showError("Vui lòng nhập Họ và tên thí sinh."); return; }

    el.lobbyBtn.disabled = true;
    el.lobbyBtn.textContent = "Đang vào phòng...";
    try {
      const joined = await apiFetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
        method: "POST",
        body: JSON.stringify({ student_name: name, device_session_id: deviceId }),
      });
      state.stage = "active";
      state.roomCode = joined.room_code;
      state.attemptId = joined.attempt_id;
      state.title = joined.title;
      state.studentName = joined.student_name;
      state.questions = joined.questions || [];
      state.serverEndsAtMs = Date.parse(joined.server_ends_at);
      state.serverOffsetMs = Date.parse(joined.server_now) - Date.now();
      state.currentIndex = 0;

      el.headerTitle.textContent = `${joined.title} (${joined.room_code})`;
      el.liveStrip.hidden = false;
      el.lobbyView.hidden = true;
      el.activeView.hidden = false;
      el.tabBadge.hidden = false;
      gearDial?.setLocked(true);
      startServerTimer();
      await renderActiveQuestion();
    } catch (err) {
      el.lobbyBtn.disabled = false;
      el.lobbyBtn.textContent = "Bắt đầu làm bài";
      showError(err.message);
    }
  });

  el.prevBtn.addEventListener("click", () => {
    if (state.currentIndex > 0) { state.currentIndex--; renderActiveQuestion(); }
  });
  el.nextBtn.addEventListener("click", () => {
    if (state.currentIndex < state.questions.length - 1) { state.currentIndex++; renderActiveQuestion(); }
  });
  el.flagBtn.addEventListener("click", () => {
    const q = state.questions[state.currentIndex];
    if (!q) return;
    if (state.flags.has(q.id)) state.flags.delete(q.id);
    else state.flags.add(q.id);
    renderActiveQuestion();
  });
  const mapPanel = document.getElementById("exam-map-panel");
  const mobileMapBtn = document.getElementById("mobile-map-toggle");
  if (mobileMapBtn && mapPanel) {
    mobileMapBtn.addEventListener("click", () => {
      const open = mapPanel.classList.toggle("is-open");
      mobileMapBtn.setAttribute("aria-expanded", String(open));
      mobileMapBtn.textContent = open ? "Thu gọn Bản đồ câu hỏi" : "Mở Bản đồ câu hỏi & Nộp bài";
    });
  }
  el.map.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-jump]");
    if (!btn) return;
    state.currentIndex = Number(btn.dataset.jump);
    if (mapPanel?.classList.contains("is-open")) {
      mapPanel.classList.remove("is-open");
      if (mobileMapBtn) {
        mobileMapBtn.setAttribute("aria-expanded", "false");
        mobileMapBtn.textContent = "Mở Bản đồ câu hỏi & Nộp bài";
      }
    }
    renderActiveQuestion();
  });
  el.submitBtn.addEventListener("click", () => submitExam(false));

  document.getElementById("download-card-btn").addEventListener("click", () => {
    const canvas = document.getElementById("score-canvas");
    const link = document.createElement("a");
    link.download = `HUB-v2-Diem-${state.roomCode || "exam"}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  });

  document.addEventListener("visibilitychange", handleVisibilityChange);
  const stopTimers = () => {
    clearInterval(state.timerHandle);
    clearInterval(state.pollHandle);
    state.pollHandle = null;
  };
  window.addEventListener("pagehide", stopTimers);
  window.addEventListener("beforeunload", stopTimers);
  return () => {
    stopTimers();
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("pagehide", stopTimers);
    window.removeEventListener("beforeunload", stopTimers);
  };
}

export async function mountView({ params = new URLSearchParams(window.location.search), gearDial: sharedDial = null } = {}) {
  refreshExamDomRefs();
  state.stage = "lobby";
  state.roomCode = (params.get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  state.attemptId = "";
  state.questions = [];
  state.answers.clear();
  state.flags.clear();
  state.tabSwitches = 0;
  state.submitting = false;
  state.roomClosed = false;
  state.result = null;
  state.leaderboard = null;

  const examContextSlots = [
    {
      id: "exam-map",
      label: "Bản đồ câu",
      icon: ICONS.map,
      onlyWhenLocked: true,
      render(panel) {
        panel.innerHTML = `
          <span class="customizer-label">Chạm 1 lần để nhảy câu</span>
          <div class="q-map-grid" data-gear-exam-map></div>
        `;
        panel.addEventListener("click", (ev) => {
          const btn = ev.target.closest("[data-jump]");
          if (!btn) return;
          state.currentIndex = Number(btn.dataset.jump);
          gearDial?.close?.();
          renderActiveQuestion();
        });
      },
    },
    {
      id: "exam-submit",
      label: "Nộp bài",
      icon: ICONS.send,
      onlyWhenLocked: true,
      render(panel) {
        panel.innerHTML = `
          <span class="customizer-label">Kết thúc &amp; chấm điểm</span>
          <p class="text-muted" data-gear-submit-meta style="font-size:0.85rem;"></p>
          <button type="button" class="btn btn-ok" data-gear-do-submit style="width:100%;">Nộp bài thi ngay</button>
        `;
        panel.querySelector("[data-gear-do-submit]").addEventListener("click", () => {
          gearDial?.close?.();
          submitExam(false);
        });
      },
    },
  ];

  if (sharedDial) {
    gearDial = sharedDial;
    gearDial.setLocked?.(false);
    gearDial.setContextSlots?.(examContextSlots);
  } else {
    gearDial = mountGearDial({
      active: "exam",
      examSafe: true,
      examLocked: false,
      contextSlots: examContextSlots,
    });
  }

  document.getElementById("download-card-btn").innerHTML = `${ICONS.download}<span>Tải ảnh (.png)</span>`;
  const cleanupListeners = bindEvents();
  return () => {
    cleanupListeners();
    gearDial?.setLocked?.(false);
  };
}

if (typeof window !== "undefined" && window.location.pathname.includes("/web-exam/")) {
  initSplash();
  mountView({ params: new URLSearchParams(window.location.search) });
}
