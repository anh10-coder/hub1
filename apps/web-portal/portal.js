/**
 * HUB v2 Web Portal view: Single-Shell Router compatible, single-roundtrip /api/bootstrap
 * with IndexedDB SWR (< 30ms warm load), speculative prefetching, and Radial Gear Dial.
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

const CARD_HUES = [270, 30, 160, 220];
const RING_CIRC = 113.1;

export async function mountView({ gearDial, navigate = navigateTo } = {}) {
  let disposed = false;
  const deviceId = getDeviceSessionId();
  let allSubjects = [];
  let wrongItems = [];

  gearDial?.setContextSlots?.([]);
  gearDial?.setLocked?.(false);

  const subjectsContainer = document.getElementById("subjects-container");
  const portalAlert = document.getElementById("portal-alert");
  const statStreakEl = document.getElementById("stat-streak");
  const statPracticedEl = document.getElementById("stat-practiced");
  const statDebtEl = document.getElementById("stat-debt");
  const debtDescEl = document.getElementById("debt-desc");
  const clearDebtCtaEl = document.getElementById("clear-debt-cta");

  const setIcon = (id, svg) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = svg;
  };
  setIcon("stat-flame-icon", ICONS.flame);
  setIcon("stat-target-icon", ICONS.target);
  setIcon("stat-alert-icon", ICONS.alert);
  setIcon("join-exam-icon", ICONS.exam);

  function showAlert(message, tone = "warn") {
    if (!portalAlert) return;
    portalAlert.hidden = false;
    portalAlert.className = `callout callout-${tone}`;
    portalAlert.textContent = message;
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

    if (totalDebt > 0) {
      debtDescEl.textContent = `Bạn còn ${totalDebt} câu cần dọn — đúng 2 lần liên tiếp để xóa nợ.`;
      clearDebtCtaEl.textContent = "Dọn nợ ngay";
      clearDebtCtaEl.href = "../web-study/index.html?mode=practice&debt=1";
    } else {
      debtDescEl.textContent = "Sạch nợ! Giữ vững phong độ nhé.";
      clearDebtCtaEl.textContent = "Luyện thêm";
      clearDebtCtaEl.href = "../web-study/index.html";
    }

    const visible = allSubjects.filter((s) => s.has_content);
    subjectsContainer.setAttribute("aria-busy", "false");

    if (visible.length === 0) {
      subjectsContainer.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <p style="font-weight: 600; color: var(--text);">Chưa có môn học nào được xuất bản trong ngân hàng đề.</p>
          <p style="margin-top: 6px;">Hãy mở Thanh Bánh Răng → Studio để nạp đề cương mới.</p>
        </div>
      `;
      return;
    }

    subjectsContainer.innerHTML = visible
      .map((subj, idx) => {
        const hue = CARD_HUES[idx % CARD_HUES.length];
        const totalQ = Number(subj.question_count) || 0;
        const practiced = Math.min(totalQ, practicedBySubject[subj.slug] || 0);
        const pct = totalQ > 0 ? Math.min(1, practiced / totalQ) : 0;
        const pctLabel = Math.round(pct * 100);
        const offset = (RING_CIRC * (1 - pct)).toFixed(2);
        const debt = debtBySubject.get(subj.slug) || 0;
        const debtBadge = debt > 0
          ? `<span class="badge badge-warn">${debt} câu nợ</span>`
          : `<span class="badge badge-ok">${ICONS.check} Sạch nợ</span>`;
        return `
          <a class="subject-card lift" style="--hue: ${hue}" href="../web-study/index.html?subject=${encodeURIComponent(subj.slug)}">
            <div class="stack-sm">
              <div class="row-between" style="flex-wrap: nowrap; align-items: flex-start;">
                <div class="stack-xs">
                  <h3>${escapeHtml(subj.name)}</h3>
                  <p class="text-muted" style="font-size: 0.84rem;">${escapeHtml(subj.subtitle || "Đề cương THPT 2025+")}</p>
                </div>
                <div class="ring-wrap">
                  <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
                    <circle cx="22" cy="22" r="18" fill="none" stroke="var(--surface-alt)" stroke-width="5" />
                    <circle cx="22" cy="22" r="18" fill="none" stroke="oklch(0.62 var(--stripe-c) var(--hue))" stroke-width="5" stroke-linecap="round" stroke-dasharray="${RING_CIRC}" stroke-dashoffset="${offset}" style="transform: rotate(-90deg); transform-origin: 50% 50%;" />
                  </svg>
                  <span class="ring-pct mono">${pctLabel}%</span>
                  <span class="sr-only">Đã luyện ${pctLabel}%</span>
                </div>
              </div>
            </div>
            <div class="row-between" style="padding-top: 4px;">
              <div class="row" style="gap: 6px;">
                <span class="badge badge-primary mono">${practiced}/${totalQ} câu</span>
                ${debtBadge}
              </div>
              <span style="font-size: 0.85rem; font-weight: 700; color: var(--primary);">Ôn ngay →</span>
            </div>
          </a>
        `;
      })
      .join("");

    const cards = subjectsContainer.querySelectorAll(".subject-card");
    cards.forEach((card) => {
      card.classList.add("content-emerge");
      card.addEventListener("pointerdown", () => {
        animateSpringTap(card);
        // 3A: Mark only the clicked card for smooth View Transition morph into study header
        document.querySelectorAll("[data-vt-morph]").forEach((el) => {
          el.style.viewTransitionName = "";
          el.removeAttribute("data-vt-morph");
        });
        card.style.viewTransitionName = "active-subject-morph";
        card.setAttribute("data-vt-morph", "1");
      });
    });
    animateStagger(cards, 0.04);

    // Speculatively prefetch top active subject bank during idle time
    const firstSlug = visible[0]?.slug;
    if (firstSlug) {
      const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 180));
      idle(() => { if (!disposed) prefetchSubjectBank(firstSlug); });
    }
  }

  const codeInput = document.getElementById("room-code-input");
  const codeErr = document.getElementById("room-code-error");
  if (codeInput && codeErr) {
    codeInput.addEventListener("focus", () => animateSpringTap(codeInput));
    codeInput.addEventListener("input", () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
      codeErr.hidden = true;
    });

    document.getElementById("join-room-form")?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const code = codeInput.value.trim().toUpperCase();
      if (code.length !== 6) {
        codeErr.hidden = false;
        codeErr.textContent = "Vui lòng nhập đủ 6 ký tự mã phòng thi (chữ in hoa và số).";
        codeInput.focus();
        return;
      }
      navigate(`../web-exam/index.html?code=${encodeURIComponent(code)}`);
    });
  }

  animateStagger([...document.querySelectorAll(".hero > *")], 0.05);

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
    showAlert(`Không thể kết nối máy chủ API (${err.message}).`);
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
