/**
 * HUB v2 Shared Core (Theme, Fullscreen, Device Session, API Fetch, KaTeX, Safe Markdown).
 * Intentionally contains ZERO audio or study/studio-specific code so web-exam stays isolated & fast.
 *
 * Sources:
 * - KaTeX Auto-Render CDN: https://katex.org/docs/autorender.html
 */

import { API_BASE_URL, STORAGE_CDN_URL } from "./config.js?v=20261220d";

const THEME_KEY = "hub_v2_theme";
const FONT_SCALE_KEY = "hub_v2_font_scale";
const DEVICE_KEY = "hub_v2_device_session_id";
const ACTIVITY_KEY = "hub_v2_activity";

export const THEME_OPTIONS = [
  ["paper", "Giấy"],
  ["night", "Đêm"],
  ["sepia", "Ấm"],
  ["focus", "Tập trung"],
];
export const EXAM_SAFE_THEME_IDS = new Set(["paper", "night", "focus"]);
const VALID_FONT_SCALES = ["sm", "md", "lg"];

const KATEX_VERSION = "0.16.11";
const KATEX_CSS = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/katex.min.css`;
const KATEX_JS = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/katex.min.js`;
const KATEX_MHCHEM = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/contrib/mhchem.min.js`;
const KATEX_AUTO = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/contrib/auto-render.min.js`;

export const ICONS = {
  book: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`,
  exam: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h6M7 16h4"/></svg>`,
  studio: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  gear: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.2" stroke="currentColor" stroke-width="2.4" stroke-dasharray="2.1 2.2"/><circle cx="12" cy="12" r="5.2" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/></svg>`,
  bolt: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 3 14h8l-1 8 10-12h-8l1-8z"/></svg>`,
  refresh: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
  shuffle: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/></svg>`,
  swap: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>`,
  sliders: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/><circle cx="9" cy="6" r="2" fill="var(--surface)"/><circle cx="15" cy="12" r="2" fill="var(--surface)"/><circle cx="10" cy="18" r="2" fill="var(--surface)"/></svg>`,
  key: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3"/></svg>`,
  arrowRight: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>`,
  volumeOff: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/></svg>`,
  eye: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`,
  eyeOff: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>`,
  springCheck: `<svg class="spring-check-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.75 9.5 17.75 19.5 6.75"/></svg>`,
  eye: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`,
  eyeOff: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`,
  springCheck: `<svg class="spring-check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline class="spring-check-path" points="20 6 9 17 4 12"/></svg>`,
  search: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
  map: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>`,
  send: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>`,
  lock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  logout: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  check: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  alert: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  flag: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`,
  sync: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
  download: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  audio: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  clock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  palette: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>`,
  home: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  flame: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
  target: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`,
};

export function applyFontScale(scale) {
  const next = VALID_FONT_SCALES.includes(scale) ? scale : "md";
  document.documentElement.setAttribute("data-font-scale", next);
  try { localStorage.setItem(FONT_SCALE_KEY, next); } catch {}
  document.querySelectorAll("[data-font-option]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.fontOption === next));
  });
  return next;
}

export function applyTheme(theme, { examSafe = false, persist = true, origin = null } = {}) {
  const allowedIds = examSafe ? EXAM_SAFE_THEME_IDS : new Set(THEME_OPTIONS.map(([id]) => id));
  const next = allowedIds.has(theme) ? theme : "paper";
  const current = document.documentElement.getAttribute("data-theme") || "paper";

  const commit = () => {
    document.documentElement.setAttribute("data-theme", next);
    if (persist) {
      try { localStorage.setItem(THEME_KEY, next); } catch {}
    }
    document.querySelectorAll("[data-theme-option]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.themeOption === next));
    });
  };

  // 4A: Circular clip-path View Transition reveal from tap/click origin
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const canReveal =
    origin &&
    next !== current &&
    next !== "focus" &&
    !reduced &&
    typeof document.startViewTransition === "function" &&
    typeof document.documentElement.animate === "function";

  if (!canReveal) {
    commit();
    return next;
  }

  const x = Number.isFinite(origin.x) ? origin.x : window.innerWidth / 2;
  const y = Number.isFinite(origin.y) ? origin.y : window.innerHeight / 2;
  const maxR = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );
  const root = document.documentElement;
  root.classList.add("theme-vt-active");
  const vt = document.startViewTransition(commit);
  vt.ready
    .then(() => {
      root.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${Math.ceil(maxR)}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 340,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          pseudoElement: "::view-transition-new(root)",
        }
      );
    })
    .catch(() => {});
  vt.finished.finally(() => root.classList.remove("theme-vt-active"));
  return next;
}

export function restoreAppearance({ examSafe = false } = {}) {
  let savedTheme = "paper";
  let savedScale = "md";
  try {
    savedTheme = localStorage.getItem(THEME_KEY) || "paper";
    savedScale = localStorage.getItem(FONT_SCALE_KEY) || "md";
  } catch {}
  return {
    theme: applyTheme(savedTheme, { examSafe, persist: false }),
    scale: applyFontScale(savedScale),
  };
}

export function initTheme(containerSelector = "[data-theme-switcher]", options = {}) {
  const examSafe = Boolean(options.examSafe);
  const onPopoverOpen = typeof options.onPopoverOpen === "function" ? options.onPopoverOpen : null;
  const { theme: activeTheme, scale: activeScale } = restoreAppearance({ examSafe });
  const themeChoices = examSafe
    ? THEME_OPTIONS.filter(([id]) => EXAM_SAFE_THEME_IDS.has(id))
    : THEME_OPTIONS;

  document.querySelectorAll(containerSelector).forEach((el) => {
    el.innerHTML = `
      <button type="button" class="btn customizer-trigger" data-customizer-toggle aria-expanded="false" aria-haspopup="true">
        ${ICONS.palette}<span>Giao diện</span>
      </button>
      <div class="customizer-popover" data-customizer-panel hidden>
        <div class="stack-sm">
          <span class="customizer-label">Chủ đề (${themeChoices.length})</span>
          <div class="theme-chip-grid">
            ${themeChoices
              .map(
                ([id, label]) =>
                  `<button type="button" data-theme-option="${id}" aria-pressed="${activeTheme === id}">${label}</button>`
              )
              .join("")}
          </div>
        </div>
        <div class="stack-sm">
          <span class="customizer-label">Cỡ chữ</span>
          <div class="font-scale-group">
            <button type="button" data-font-option="sm" aria-pressed="${activeScale === "sm"}">A-</button>
            <button type="button" data-font-option="md" aria-pressed="${activeScale === "md"}">A</button>
            <button type="button" data-font-option="lg" aria-pressed="${activeScale === "lg"}">A+</button>
          </div>
        </div>
      </div>
    `;
    const toggleBtn = el.querySelector("[data-customizer-toggle]");
    const panel = el.querySelector("[data-customizer-panel]");
    const closePanel = () => {
      panel.hidden = true;
      toggleBtn.setAttribute("aria-expanded", "false");
    };
    toggleBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const willOpen = panel.hidden;
      panel.hidden = !willOpen;
      toggleBtn.setAttribute("aria-expanded", String(willOpen));
      if (willOpen && onPopoverOpen) onPopoverOpen(panel);
    });
    panel.addEventListener("click", (ev) => {
      const themeBtn = ev.target.closest("[data-theme-option]");
      if (themeBtn) {
        const rect = themeBtn.getBoundingClientRect();
        applyTheme(themeBtn.dataset.themeOption, {
          examSafe,
          origin: {
            x: ev.clientX || rect.left + rect.width / 2,
            y: ev.clientY || rect.top + rect.height / 2,
          },
        });
      }
      const fontBtn = ev.target.closest("[data-font-option]");
      if (fontBtn) applyFontScale(fontBtn.dataset.fontOption);
    });
    document.addEventListener("click", (ev) => {
      if (!panel.hidden && !el.contains(ev.target)) closePanel();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && !panel.hidden) closePanel();
    });
  });
}

export function initSplash(splashId = "hub-splash") {
  const el = document.getElementById(splashId);
  if (!el) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hide = () => {
    el.classList.add("is-hidden");
    setTimeout(() => el.remove(), reduced ? 0 : 200);
  };
  setTimeout(hide, reduced ? 0 : 180);
}

/**
 * 1A: Auto-hide top omnibar on downward scroll, reveal immediately on upward scroll.
 * GPU transform only (`is-hidden` class), stays visible if a popover or input is active.
 */
export function attachAutoHideOmnibar(barEl, { isPinned = null } = {}) {
  if (!barEl) return () => {};
  let lastY = window.scrollY || 0;
  let hidden = false;
  let ticking = false;

  const setHidden = (next) => {
    if (hidden === next) return;
    hidden = next;
    barEl.classList.toggle("is-hidden", hidden);
  };

  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = window.scrollY || 0;
      const focusedInside = barEl.contains(document.activeElement);
      const pinned = typeof isPinned === "function" && isPinned();
      if (y < 56 || focusedInside || pinned) {
        setHidden(false);
      } else if (y > lastY + 10) {
        setHidden(true);
      } else if (y < lastY - 6) {
        setHidden(false);
      }
      lastY = y;
    });
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    window.removeEventListener("scroll", onScroll);
    barEl.classList.remove("is-hidden");
  };
}

/**
 * 1A: Auto-hide top omnibar on scroll down, reveal immediately on slight scroll up.
 * Pure GPU transform via CSS class; stays visible when a child input/popover is active.
 */
export function bindAutoHideOmnibar(barEl, { isPinned = null } = {}) {
  if (!barEl) return () => {};
  let lastY = window.scrollY || 0;
  let ticking = false;

  const update = () => {
    ticking = false;
    const y = Math.max(0, window.scrollY || 0);
    const dy = y - lastY;
    lastY = y;
    const pinned =
      (typeof isPinned === "function" && isPinned()) ||
      barEl.contains(document.activeElement);
    if (pinned || y < 56) {
      barEl.classList.remove("is-scroll-hidden");
      return;
    }
    if (dy > 8) barEl.classList.add("is-scroll-hidden");
    else if (dy < -6) barEl.classList.remove("is-scroll-hidden");
  };

  const onScroll = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    window.removeEventListener("scroll", onScroll);
    barEl.classList.remove("is-scroll-hidden");
  };
}

export function getDeviceSessionId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id || id.length < 8) {
      id = (crypto.randomUUID ? crypto.randomUUID() : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return `dev-ephemeral-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export async function apiFetchWithMeta(path, options = {}) {
  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(url, { credentials: "include", ...options, headers });
  const etag = res.headers.get("etag") || "";
  if (res.status === 304) {
    return { status: 304, data: null, etag };
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { detail: text }; }
  if (!res.ok) {
    const msg = (data && (data.detail || data.message)) || `Lỗi máy chủ (${res.status})`;
    const err = new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return { status: res.status, data, etag };
}

export async function apiFetch(path, options = {}) {
  const { data } = await apiFetchWithMeta(path, options);
  return data;
}

export function stripVietnameseAccents(text) {
  return String(text ?? "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function escapeHtml(raw) {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Safe HTML-escaped Markdown renderer supporting GFM tables, **bold**, *italic*, and line breaks.
 * Leaves KaTeX delimiters ($...$, $$...$$, \(...\), \[...\]) intact for renderMath().
 */
export function renderPromptHtml(rawText, mediaAssets = []) {
  const lines = String(rawText ?? "").split(/\r?\n/);
  const out = [];
  let i = 0;

  const inlineFmt = (s) =>
    escapeHtml(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) { i++; continue; }

    // Markdown pipe table block
    if (line.startsWith("|") && line.endsWith("|")) {
      const tblLines = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tblLines.push(lines[i].trim());
        i++;
      }
      if (tblLines.length >= 2) {
        const parseRow = (r) => r.slice(1, -1).split("|").map((c) => c.trim());
        const headers = parseRow(tblLines[0]);
        const isSep = /^[\s|:-]+$/.test(tblLines[1]);
        const bodyRows = tblLines.slice(isSep ? 2 : 1).map(parseRow);
        out.push(
          `<div class="md-table-wrap"><table class="md-table"><thead><tr>${headers
            .map((h) => `<th>${inlineFmt(h)}</th>`)
            .join("")}</tr></thead><tbody>${bodyRows
            .map((r) => `<tr>${r.map((c) => `<td>${inlineFmt(c)}</td>`).join("")}</tr>`)
            .join("")}</tbody></table></div>`
        );
        continue;
      }
    }

    out.push(`<p>${inlineFmt(line)}</p>`);
    i++;
  }

  for (const asset of mediaAssets || []) {
    if (!asset?.bucket || !asset?.asset_key) continue;
    const safeKey = String(asset.asset_key)
      .split("/")
      .map(encodeURIComponent)
      .join("/");
    const src = `${STORAGE_CDN_URL}/${encodeURIComponent(asset.bucket)}/${safeKey}`;
    out.push(
      `<img class="question-media" src="${escapeHtml(src)}" alt="Hình minh họa câu hỏi" loading="lazy" />`
    );
  }
  return out.join("");
}

let katexLoaderPromise = null;

function ensureKatexLoaded() {
  if (typeof window.renderMathInElement === "function") return Promise.resolve(true);
  if (katexLoaderPromise) return katexLoaderPromise;

  katexLoaderPromise = new Promise((resolve) => {
    if (!document.querySelector(`link[href="${KATEX_CSS}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = KATEX_CSS;
      link.crossOrigin = "anonymous";
      document.head.appendChild(link);
    }
    const loadScript = (src) =>
      new Promise((res, rej) => {
        const s = document.createElement("script");
        s.src = src;
        s.defer = true;
        s.crossOrigin = "anonymous";
        s.onload = res;
        s.onerror = rej;
        document.head.appendChild(s);
      });

    loadScript(KATEX_JS)
      .then(() => loadScript(KATEX_MHCHEM).catch(() => {}))
      .then(() => loadScript(KATEX_AUTO))
      .then(() => resolve(true))
      .catch(() => resolve(false));
  });
  return katexLoaderPromise;
}

const MATH_DELIMITER_RE = /\$\$[\s\S]+?\$\$|\$[^$\n]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]/;
const MATH_TOKEN_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+\$|\\\([\s\S]+?\\\))/g;
const katexMemo = new Map();

function renderMathTokenMemoized(token) {
  const hit = katexMemo.get(token);
  if (hit !== undefined) return hit;
  if (typeof window.katex?.renderToString !== "function") return null;

  let displayMode = false;
  let expr = token;
  if (token.startsWith("$$") && token.endsWith("$$")) {
    displayMode = true;
    expr = token.slice(2, -2);
  } else if (token.startsWith("\\[") && token.endsWith("\\]")) {
    displayMode = true;
    expr = token.slice(2, -2);
  } else if (token.startsWith("\\(") && token.endsWith("\\)")) {
    expr = token.slice(2, -2);
  } else if (token.startsWith("$") && token.endsWith("$")) {
    expr = token.slice(1, -1);
  }

  try {
    const html = window.katex.renderToString(expr, { displayMode, throwOnError: false });
    if (katexMemo.size > 1500) katexMemo.clear();
    katexMemo.set(token, html);
    return html;
  } catch {
    return null;
  }
}

export async function prewarmMath(texts = []) {
  const joined = texts.filter(Boolean).join("\n");
  if (!MATH_DELIMITER_RE.test(joined)) return;
  const loaded = await ensureKatexLoaded();
  if (!loaded || typeof window.katex?.renderToString !== "function") return;
  for (const m of joined.matchAll(MATH_TOKEN_RE)) {
    renderMathTokenMemoized(m[0]);
  }
}

export async function renderMath(rootEl) {
  if (!rootEl) return;
  if (!MATH_DELIMITER_RE.test(rootEl.textContent || "")) return;
  const loaded = await ensureKatexLoaded();
  if (!loaded) return;

  // Fast memoized path using katex.renderToString (avoids re-parsing cached formulas)
  if (typeof window.katex?.renderToString === "function") {
    const skipTags = new Set(["SCRIPT", "NOSCRIPT", "STYLE", "TEXTAREA", "PRE", "CODE"]);
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || skipTags.has(parent.tagName) || parent.closest(".katex")) continue;
      if (MATH_DELIMITER_RE.test(node.nodeValue || "")) textNodes.push(node);
    }
    for (const tn of textNodes) {
      const raw = tn.nodeValue || "";
      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      let changed = false;
      for (const match of raw.matchAll(MATH_TOKEN_RE)) {
        const start = match.index ?? 0;
        const token = match[0];
        const rendered = renderMathTokenMemoized(token);
        if (!rendered) continue;
        if (start > lastIdx) frag.appendChild(document.createTextNode(raw.slice(lastIdx, start)));
        const span = document.createElement("span");
        span.innerHTML = rendered;
        while (span.firstChild) frag.appendChild(span.firstChild);
        lastIdx = start + token.length;
        changed = true;
      }
      if (changed) {
        if (lastIdx < raw.length) frag.appendChild(document.createTextNode(raw.slice(lastIdx)));
        tn.parentNode?.replaceChild(frag, tn);
      }
    }
    return;
  }

  if (typeof window.renderMathInElement === "function") {
    window.renderMathInElement(rootEl, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
        { left: "\\(", right: "\\)", display: false },
        { left: "\\[", right: "\\]", display: true },
      ],
      ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code"],
      throwOnError: false,
    });
  }
}

// shortcut: streak & số câu đã luyện lưu localStorage theo thiết bị; chuyển sang endpoint tổng hợp progress.study_events khi cần đồng bộ thống kê đa thiết bị.
function localIsoDay(date = new Date()) {
  return date.toLocaleDateString("en-CA");
}

function readActivity() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || "{}");
    return {
      days: Array.isArray(parsed.days) ? parsed.days : [],
      practiced: parsed.practiced && typeof parsed.practiced === "object" ? parsed.practiced : {},
    };
  } catch {
    return { days: [], practiced: {} };
  }
}

export function recordStudyActivity(subjectId, questionId) {
  if (!subjectId || !questionId) return;
  try {
    const data = readActivity();
    const today = localIsoDay();
    if (!data.days.includes(today)) {
      data.days.push(today);
      if (data.days.length > 60) data.days = data.days.slice(-60);
    }
    const list = Array.isArray(data.practiced[subjectId]) ? data.practiced[subjectId] : [];
    if (!list.includes(questionId)) {
      list.push(questionId);
      if (list.length > 2000) list.splice(0, list.length - 2000);
      data.practiced[subjectId] = list;
    }
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify(data));
  } catch {}
}

export function getStudyStats() {
  try {
    const data = readActivity();
    const daySet = new Set(data.days);
    const cursor = new Date();
    if (!daySet.has(localIsoDay(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    let streak = 0;
    while (daySet.has(localIsoDay(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    const practicedBySubject = {};
    let practicedTotal = 0;
    for (const [slug, ids] of Object.entries(data.practiced)) {
      const count = Array.isArray(ids) ? ids.length : 0;
      practicedBySubject[slug] = count;
      practicedTotal += count;
    }
    return { streak, practicedBySubject, practicedTotal };
  } catch {
    return { streak: 0, practicedBySubject: {}, practicedTotal: 0 };
  }
}
