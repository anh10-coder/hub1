/**
 * Single-Shell Client Router with View Transitions API & Speculative Prefetching.
 * - Keeps `#hub-gear-dial` (and playing audio) permanently mounted across route swaps.
 * - Swaps ONLY `<main id="main-content">`, page `<style>`, and `<title>` with 0 full page reloads.
 * - Uses `document.startViewTransition()` when supported & motion enabled (< 220ms).
 *
 * Source:
 * - MDN View Transitions API: https://developer.mozilla.org/en-US/docs/Web/API/Document/startViewTransition
 */

import { prefetchSubjectBank } from "./idb-cache.js?v=20261220e";

const ROUTE_MAP = {
  portal: { path: "../web-portal/index.html", module: "../web-portal/portal.js?v=20261220e" },
  study: { path: "../web-study/index.html", module: "../web-study/study.js?v=20261220e" },
  exam: { path: "../web-exam/index.html", module: "../web-exam/exam.js?v=20261220e" },
  studio: { path: "../web-studio/index.html", module: "../web-studio/studio.js?v=20261220e" },
};

const templateCache = new Map();
const moduleCache = new Map();
const shellState = {
  initialized: false,
  activeRoute: null,
  activeUnmount: null,
  gearDial: null,
  navigating: false,
};

export function resolveRouteKey(urlLike) {
  try {
    const u = new URL(urlLike, window.location.href);
    if (u.origin !== window.location.origin) return null;
    if (u.pathname.includes("/web-portal/")) return { key: "portal", url: u };
    if (u.pathname.includes("/web-study/")) return { key: "study", url: u };
    if (u.pathname.includes("/web-exam/")) return { key: "exam", url: u };
    if (u.pathname.includes("/web-studio/")) return { key: "studio", url: u };
  } catch {}
  return null;
}

function captureCurrentDocumentTemplate(routeKey) {
  if (templateCache.has(routeKey)) return;
  const mainEl = document.getElementById("main-content");
  if (!mainEl) return;
  const styleEl = document.querySelector("head style:not([data-shell-ignore])");
  const extraDialogs = Array.from(document.querySelectorAll("body > dialog"))
    .map((d) => d.outerHTML)
    .join("");
  const extraMobileBars = Array.from(document.querySelectorAll("body > nav.mobile-study-bar"))
    .map((n) => n.outerHTML)
    .join("");
  templateCache.set(routeKey, {
    title: document.title,
    styleCss: styleEl ? styleEl.textContent : "",
    mainHtml: mainEl.innerHTML,
    mainClass: mainEl.className,
    extrasHtml: extraDialogs + extraMobileBars,
  });
}

async function loadTemplate(routeKey) {
  if (templateCache.has(routeKey)) return templateCache.get(routeKey);
  const spec = ROUTE_MAP[routeKey];
  if (!spec) throw new Error(`Unknown route: ${routeKey}`);
  const absUrl = new URL(spec.path, import.meta.url).href;
  const res = await fetch(absUrl, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Failed to fetch route ${routeKey}`);
  const html = await res.text();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const mainEl = doc.getElementById("main-content");
  const styleEl = doc.querySelector("head style");
  const extraDialogs = Array.from(doc.querySelectorAll("body > dialog"))
    .map((d) => d.outerHTML)
    .join("");
  const extraMobileBars = Array.from(doc.querySelectorAll("body > nav.mobile-study-bar"))
    .map((n) => n.outerHTML)
    .join("");
  const tpl = {
    title: doc.title || "HUB v2",
    styleCss: styleEl ? styleEl.textContent : "",
    mainHtml: mainEl ? mainEl.innerHTML : "",
    mainClass: mainEl ? mainEl.className : "container stack",
    extrasHtml: extraDialogs + extraMobileBars,
  };
  templateCache.set(routeKey, tpl);
  return tpl;
}

async function loadRouteModule(routeKey) {
  if (moduleCache.has(routeKey)) return moduleCache.get(routeKey);
  const spec = ROUTE_MAP[routeKey];
  if (!spec) throw new Error(`Unknown route module: ${routeKey}`);
  const mod = await import(spec.module);
  moduleCache.set(routeKey, mod);
  return mod;
}

export function prefetchRoute(urlLike) {
  const resolved = resolveRouteKey(urlLike);
  // Never SPA-prefetch web-exam so exam room stays strictly isolated on its own clean page load
  if (!resolved || resolved.key === "exam") return;
  loadTemplate(resolved.key).catch(() => {});
  loadRouteModule(resolved.key).catch(() => {});
  if (resolved.key === "study") {
    const subj = resolved.url.searchParams.get("subject");
    if (subj) prefetchSubjectBank(subj);
  }
}

function shouldUseViewTransition() {
  if (typeof document.startViewTransition !== "function") return false;
  if (document.documentElement.getAttribute("data-theme") === "focus") return false;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  return true;
}

function applyTemplateToDom(tpl) {
  document.title = tpl.title;
  let pageStyle = document.querySelector("head style[data-shell-page-style]");
  if (!pageStyle) {
    // Reuse initial inline <style> on first swap so no duplicate rules linger
    pageStyle = document.querySelector("head style");
    if (!pageStyle) {
      pageStyle = document.createElement("style");
      document.head.appendChild(pageStyle);
    }
    pageStyle.setAttribute("data-shell-page-style", "true");
  }
  pageStyle.textContent = tpl.styleCss || "";

  // Remove previous view's body-level extras (dialogs, mobile-study-bar)
  document.querySelectorAll("body > dialog, body > nav.mobile-study-bar").forEach((el) => el.remove());
  document.body.classList.remove("has-mobile-bar");

  const mainEl = document.getElementById("main-content");
  if (mainEl) {
    mainEl.className = tpl.mainClass;
    mainEl.innerHTML = tpl.mainHtml;
  }

  if (tpl.extrasHtml) {
    const frag = document.createElement("div");
    frag.innerHTML = tpl.extrasHtml;
    const gear = document.getElementById("hub-gear-dial");
    while (frag.firstElementChild) {
      if (gear) document.body.insertBefore(frag.firstElementChild, gear);
      else document.body.appendChild(frag.firstElementChild);
    }
  }
}

export async function navigateTo(urlLike, { replace = false, push = true } = {}) {
  const resolved = resolveRouteKey(urlLike);
  // Always use full-page navigation when entering/leaving web-exam to guarantee strict memory & theme isolation
  if (!resolved || resolved.key === "exam" || shellState.activeRoute === "exam") {
    window.location.href = resolved ? resolved.url.href : urlLike;
    return;
  }
  if (shellState.navigating) return;
  shellState.navigating = true;

  try {
    const [tpl, mod] = await Promise.all([
      loadTemplate(resolved.key),
      loadRouteModule(resolved.key),
    ]);

    const performSwap = () => {
      if (typeof shellState.activeUnmount === "function") {
        try { shellState.activeUnmount(); } catch {}
        shellState.activeUnmount = null;
      }
      applyTemplateToDom(tpl);
      if (push) {
        if (replace) history.replaceState({ route: resolved.key }, "", resolved.url.href);
        else history.pushState({ route: resolved.key }, "", resolved.url.href);
      }
      shellState.activeRoute = resolved.key;
      shellState.gearDial?.setActiveRoute?.(resolved.key);
      shellState.gearDial?.close?.();
      window.scrollTo(0, 0);
    };

    if (shouldUseViewTransition()) {
      const vt = document.startViewTransition(() => performSwap());
      await vt.updateCallbackDone;
    } else {
      performSwap();
    }

    if (typeof mod.mountView === "function") {
      const cleanup = await mod.mountView({
        params: resolved.url.searchParams,
        gearDial: shellState.gearDial,
        navigate: navigateTo,
      });
      shellState.activeUnmount = typeof cleanup === "function" ? cleanup : null;
    }
  } catch {
    // Graceful fallback to standard navigation if anything unexpected occurs
    window.location.href = resolved.url.href;
  } finally {
    shellState.navigating = false;
  }
}

export function registerShell({ routeKey, gearDial, unmount = null } = {}) {
  if (typeof window !== "undefined") window.__HUB_SHELL_ACTIVE__ = true;
  if (gearDial) shellState.gearDial = gearDial;
  if (routeKey) {
    shellState.activeRoute = routeKey;
    captureCurrentDocumentTemplate(routeKey);
  }
  if (typeof unmount === "function") shellState.activeUnmount = unmount;
  if (shellState.initialized) return;
  shellState.initialized = true;

  // Intercept internal link clicks for 0-reload SPA swaps
  document.addEventListener("click", (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const link = ev.target.closest("a[href]");
    if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
    const resolved = resolveRouteKey(link.href);
    if (!resolved) return;
    // Block navigation if active exam has locked the shell
    if (shellState.gearDial?.isLocked?.()) {
      ev.preventDefault();
      return;
    }
    ev.preventDefault();
    navigateTo(link.href);
  });

  // Speculative prefetch on pointerenter over internal links & subject cards
  document.addEventListener("pointerenter", (ev) => {
    const link = ev.target?.closest?.("a[href]");
    if (!link || link.target === "_blank") return;
    prefetchRoute(link.href);
  }, true);

  window.addEventListener("popstate", () => {
    if (shellState.gearDial?.isLocked?.()) return;
    navigateTo(window.location.href, { push: false });
  });
}

export function getShellGearDial() {
  return shellState.gearDial;
}
