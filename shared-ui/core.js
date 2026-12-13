/**
 * HUB v2 Shared Core (Theme, Fullscreen, Device Session, API Fetch, KaTeX, Safe Markdown).
 * Intentionally contains ZERO audio or study/studio-specific code so web-exam stays isolated & fast.
 *
 * Sources:
 * - KaTeX Auto-Render CDN: https://katex.org/docs/autorender.html
 */

import { API_BASE_URL, STORAGE_CDN_URL } from "./config.js";

const THEME_KEY = "hub_v2_theme";
const DEVICE_KEY = "hub_v2_device_session_id";
const VALID_THEMES = ["paper", "night", "focus"];

const KATEX_VERSION = "0.16.11";
const KATEX_CSS = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/katex.min.css`;
const KATEX_JS = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/katex.min.js`;
const KATEX_AUTO = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/contrib/auto-render.min.js`;

export const ICONS = {
  book: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`,
  exam: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h6M7 16h4"/></svg>`,
  studio: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  fullscreen: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>`,
  check: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  alert: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  flag: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`,
  sync: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
  download: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  audio: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  clock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
};

export function applyTheme(theme) {
  const next = VALID_THEMES.includes(theme) ? theme : "paper";
  document.documentElement.setAttribute("data-theme", next);
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  document.querySelectorAll("[data-theme-option]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.themeOption === next));
  });
  return next;
}

export function initTheme(containerSelector = "[data-theme-switcher]") {
  let saved = "paper";
  try { saved = localStorage.getItem(THEME_KEY) || "paper"; } catch {}
  applyTheme(saved);

  document.querySelectorAll(containerSelector).forEach((el) => {
    el.innerHTML = [
      ["paper", "Giấy thi"],
      ["night", "Ôn đêm"],
      ["focus", "Tập trung"],
    ]
      .map(
        ([id, label]) =>
          `<button type="button" data-theme-option="${id}" aria-pressed="${saved === id}">${label}</button>`
      )
      .join("");
    el.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-theme-option]");
      if (btn) applyTheme(btn.dataset.themeOption);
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

export function bindFullscreen(buttonSelector = "[data-fullscreen-btn]") {
  const btn = document.querySelector(buttonSelector);
  if (!btn) return;
  if (!document.documentElement.requestFullscreen) {
    btn.hidden = true;
    return;
  }
  const sync = () => {
    const active = Boolean(document.fullscreenElement);
    btn.setAttribute("aria-pressed", String(active));
    btn.title = active ? "Thoát toàn màn hình" : "Toàn màn hình";
  };
  btn.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {}
  });
  document.addEventListener("fullscreenchange", sync);
  sync();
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

export async function apiFetch(path, options = {}) {
  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(url, { ...options, headers });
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
  return data;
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
      .then(() => loadScript(KATEX_AUTO))
      .then(() => resolve(true))
      .catch(() => resolve(false));
  });
  return katexLoaderPromise;
}

const MATH_DELIMITER_RE = /\$\$[\s\S]+?\$\$|\$[^$\n]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]/;

export async function renderMath(rootEl) {
  if (!rootEl) return;
  if (!MATH_DELIMITER_RE.test(rootEl.textContent || "")) return;
  const loaded = await ensureKatexLoaded();
  if (!loaded || typeof window.renderMathInElement !== "function") return;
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
