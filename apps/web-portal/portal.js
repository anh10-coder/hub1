/**
 * HUB v2 Web Portal — Study-First Workbench:
 * - Instant outline search/jump from top omnibar, 1-tap resume banner,
 *   high-density Kokuyo subject cards (direct Đọc / Luyện / Nợ actions),
 *   and unobtrusive secondary 6-char exam room capsule.
 */

import {
  ICONS,
  escapeHtml,
  getDeviceSessionId,
  getStudyStats,
  initSplash,
} from "../shared-ui/core.js";
import { mountGearDial } from "../shared-ui/gear-dial.js";
import { fetchSWR, prefetchSubjectBank } from "../shared-ui/idb-cache.js";
import { animateCountUp, animateSpringTap, animateStagger } from "../shared-ui/motion.js";
import { navigateTo, registerShell } from "../shared-ui/shell-router.js";

const CARD_HUES = [252, 162, 34, 215];
const LAST_SUBJECT_KEY = "hub_v2_last_subject";

export async function mountView({ gearDial, navigate = navigateTo } = {}) {
  let disposed = false;
  const deviceId = getDeviceSessionId();
  let allSubjects = [];
  let wrongItems = [];

  gearDial?.setContextSlots?.([]);
  gearDial?.setLocked?.(false);

  const subjectsContainer = document.getElementById("subjects-container");
  const resumeStrip = document.getElementById("resume-strip");
  const portalAlert = document.getElementById("portal-alert");
  const statStreakEl = document.getElementById("stat-streak");
  const statPracticedEl = document.getElementById("stat-practiced");
  const statDebtEl = document.getElementById("stat-debt");
  const clearDebtCtaEl = document.getElementById("clear-debt-cta");

  const setIcon = (id, svg) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = svg;
  };
  setIcon("portal-search-icon", ICONS.search);
  setIcon("stat-flame-icon", ICONS.flame);
  setIcon("stat-target-icon", ICONS.target);
  setIcon("stat-alert-icon", ICONS.flag);
  setIcon("join-exam-icon", ICONS.arrowRight);

  function showAlert(message, tone = "warn") {
    if (!portalAlert) return;
    portalAlert.hidden = !message;
    portalAlert.className = `callout callout-${tone}`;
    portalAlert.textContent = message || "";
  }

  function resolvePrimarySubject(visible) {
    if (!visible.length) return null;
    try {
      const saved = localStorage.getItem(LAST_SUBJECT_KEY);
      const hit = visible.find((s) => s.slug === saved);
      if (hit) return hit;
    } catch {}
    return visible[0];
  }

  function renderSubjects() {
    if (disposed || !subjectsContainer) return;
    const debtBySubject = new Map();
    for (const item of wrongItems) {
      debtBySubject.set(item.subject_id, (debtBySubject.get(item.subject_id) || 0) + 1);
    }

    const { streak, practicedBySubject, practicedTotal } = getStudyStats();
    const totalDebt = wrongItems.length;
    animateCountUp(statStreakEl, streak);
    animateCountUp(statPracticedEl, practicedTotal);
    animateCountUp(statDebtEl, totalDebt);

    if (clearDebtCtaEl) {
      clearDebtCtaEl.href = totalDebt > 0
        ? "../web-study/index.html?mode=practice&debt=1"
        : "../web-study/index.html?mode=practice";
      clearDebtCtaEl.style.borderColor = totalDebt > 0 ? "var(--warn-border)" : "";
      clearDebtCtaEl.style.background = totalDebt > 0 ? "var(--warn-soft)" : "";
      clearDebtCtaEl.style.color = totalDebt > 0 ? "var(--warn)" : "";
    }

    const visible = allSubjects.filter((s) => s.has_content);
    subjectsContainer.setAttribute("aria-busy", "false");

    if (visible.length === 0) {
      if (resumeStrip) resumeStrip.hidden = true;
      subjectsContainer.innerHTML = `
        <div class="card empty-state" style="grid-column: 1 / -1;">
          <p style="font-weight: 700; color: var(--text);">Chưa có đề cương nào trong kho.</p>
          <p style="margin-top: 4px; font-size: 0.85rem;">Mở núm xoay → Studio để nạp đề.</p>
        </div>
      `;
      return;
    }

    const primary = resolvePrimarySubject(visible);
    if (resumeStrip && primary) {
      const pTotal = Number(primary.question_count) || 0;
      const pDone = Math.min(pTotal, practicedBySubject[primary.slug] || 0);
      const pDebt = debtBySubject.get(primary.slug) || 0;
      resumeStrip.hidden = false;
      resumeStrip.innerHTML = `
        <div class="resume-meta">
          <span class="resume-mark">${ICONS.book}</span>
          <div class="stack-xs" style="min-width:0;">
            <strong style="font-family:var(--font-ui);font-size:0.96rem;">${escapeHtml(primary.name)}</strong>
            <span class="text-muted mono" style="font-size:0.78rem;">${pDone}/${pTotal} câu${pDebt > 0 ? ` · ${pDebt} nợ` : ""}</span>
          </div>
        </div>
        <div class="row" style="gap:6px;">
          <a class="card-act-btn is-primary" href="../web-study/index.html?subject=${encodeURIComponent(primary.slug)}&mode=read">${ICONS.book}<span>Đọc tiếp</span></a>
          <a class="card-act-btn" href="../web-study/index.html?subject=${encodeURIComponent(primary.slug)}&mode=practice">Luyện</a>
          ${pDebt > 0 ? `<a class="card-act-btn is-debt" href="../web-study/index.html?subject=${encodeURIComponent(primary.slug)}&mode=practice&debt=1">Nợ ${pDebt}</a>` : ""}
        </div>
      `;
    }

    subjectsContainer.innerHTML = visible
      .map((subj, idx) => {
        const hue = CARD_HUES[idx % CARD_HUES.length];
        const totalQ = Number(subj.question_count) || 0;
        const practiced = Math.min(totalQ, practicedBySubject[subj.slug] || 0);
        const pct = totalQ > 0 ? Math.round(Math.min(1, practiced / totalQ) * 100) : 0;
        const debt = debtBySubject.get(subj.slug) || 0;
        const slugEnc = encodeURIComponent(subj.slug);
        return `
          <article class="subject-card content-emerge" style="--hue: ${hue}" data-subject-card="${escapeHtml(subj.slug)}">
            <div class="stack-xs">
              <div class="row-between" style="flex-wrap:nowrap;gap:8px;">
                <a class="subject-title-link" href="../web-study/index.html?subject=${slugEnc}&mode=read">${escapeHtml(subj.name)}</a>
                <span class="mono text-muted" style="font-size:0.76rem;font-weight:700;">${practiced}/${totalQ} · ${pct}%</span>
              </div>
              <div class="prog-track" aria-hidden="true"><div class="prog-fill" style="width:${pct}%"></div></div>
            </div>
            <div class="card-actions">
              <a class="card-act-btn is-primary" href="../web-study/index.html?subject=${slugEnc}&mode=read">${ICONS.book}<span>Đọc</span></a>
              <a class="card-act-btn" href="../web-study/index.html?subject=${slugEnc}&mode=practice">Luyện</a>
              ${debt > 0 ? `<a class="card-act-btn is-debt mono" href="../web-study/index.html?subject=${slugEnc}&mode=practice&debt=1" title="Dọn câu nợ">Nợ ${debt}</a>` : ""}
            </div>
          </article>
        `;
      })
      .join("");

    const cards = subjectsContainer.querySelectorAll(".subject-card");
    cards.forEach((card) => {
      card.addEventListener("pointerdown", () => {
        animateSpringTap(card);
        document.querySelectorAll("[data-vt-morph]").forEach((el) => {
          el.style.viewTransitionName = "";
          el.removeAttribute("data-vt-morph");
        });
        card.style.viewTransitionName = "active-subject-morph";
        card.setAttribute("data-vt-morph", "1");
      });
    });
    animateStagger(cards, 0.04);

    if (primary?.slug) {
      const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 160));
      idle(() => { if (!disposed) prefetchSubjectBank(primary.slug); });
    }
  }

  // Instant search/jump directly from Portal omnibar into Study
  const searchForm = document.getElementById("portal-search-form");
  const searchInput = document.getElementById("portal-search-input");
  searchForm?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const q = (searchInput?.value || "").trim();
    const visible = allSubjects.filter((s) => s.has_content);
    const primary = resolvePrimarySubject(visible);
    const params = new URLSearchParams();
    if (primary?.slug) params.set("subject", primary.slug);
    if (q) params.set("q", q);
    navigate(`../web-study/index.html${params.toString() ? `?${params}` : ""}`);
  });

  // Compact secondary exam code capsule
  const codeInput = document.getElementById("room-code-input");
  if (codeInput) {
    codeInput.addEventListener("input", () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
      codeInput.classList.remove("is-invalid");
    });
    document.getElementById("join-room-form")?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const code = codeInput.value.trim().toUpperCase();
      if (code.length !== 6) {
        codeInput.classList.add("is-invalid");
        codeInput.focus();
        return;
      }
      navigate(`../web-exam/index.html?code=${encodeURIComponent(code)}`);
    });
  }

  const applyBootstrap = (boot) => {
    if (disposed || !boot) return;
    allSubjects = Array.isArray(boot.subjects) ? boot.subjects : [];
    wrongItems = Array.isArray(boot.wrong_bank) ? boot.wrong_bank : [];
    renderSubjects();
  };

  try {
    const bootPath = `/api/bootstrap?device_session_id=${encodeURIComponent(deviceId)}`;
    const { data } = await fetchSWR(`bootstrap:${deviceId}`, bootPath, {
      onRevalidated: applyBootstrap,
    });
    applyBootstrap(data);
  } catch (err) {
    allSubjects = [];
    showAlert(`Không kết nối được API (${err.message}).`);
    renderSubjects();
  }

  return () => {
    disposed = true;
  };
}

if (typeof window !== "undefined" && window.location.pathname.includes("/web-portal/")) {
  const gearDial = mountGearDial({ active: "portal", onSpringTap: animateSpringTap });
  initSplash();
  mountView({ gearDial, navigate: navigateTo }).then((unmount) => {
    registerShell({ routeKey: "portal", gearDial, unmount });
  });
}
