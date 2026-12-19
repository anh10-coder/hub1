/**
 * Radial Hemisphere Gear Dial — Unified floating navigation & inline micro-control wheel.
 * - Imports ONLY from ./core.js so web-exam stays strictly isolated (no audio/animation lib).
 * - GPU-only 60fps Pointer Events drag + momentum + magnetic snap along a 180° hemisphere arc.
 * - Mobile (< 900px): thumb-anchored bottom-right closed -> bottom-center upper 180° hemisphere open.
 * - Desktop (>= 900px): top-center closed -> top-center lower 180° hemisphere open.
 */

import {
  EXAM_SAFE_THEME_IDS,
  ICONS,
  THEME_OPTIONS,
  applyFontScale,
  applyTheme,
  escapeHtml,
  restoreAppearance,
} from "./core.js";

const NAV_LINKS = [
  { id: "portal", label: "Portal", href: "../web-portal/index.html", icon: "home" },
  { id: "study", label: "Luyện đề", href: "../web-study/index.html", icon: "book" },
  { id: "exam", label: "Phòng thi", href: "../web-exam/index.html", icon: "exam" },
  { id: "studio", label: "Studio", href: "../web-studio/index.html", icon: "studio" },
];

const SLOT_STEP_DEG = 38;
const HAPTIC_KEY = "hub_v2_haptic_sound";

// 2A: Lightweight SVG detent ring (single circle with dashed teeth)
const GEAR_TEETH_SVG = `<svg class="gear-teeth-ring" data-gear-ring viewBox="0 0 200 200" fill="none" aria-hidden="true">
  <circle cx="100" cy="100" r="94" stroke="currentColor" stroke-width="6" stroke-dasharray="3 9.25" stroke-linecap="butt"/>
  <circle cx="100" cy="100" r="86" stroke="currentColor" stroke-width="1" opacity="0.5"/>
</svg>`;

let hapticCtx = null;

function readHapticEnabled() {
  try {
    const raw = localStorage.getItem(HAPTIC_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

function playPenClick(enabled, examLocked) {
  if (!enabled || examLocked) return;
  if (document.documentElement.getAttribute("data-theme") === "focus") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!hapticCtx) hapticCtx = new AC();
    if (hapticCtx.state === "suspended") hapticCtx.resume().catch(() => {});
    const now = hapticCtx.currentTime;
    const len = Math.floor(hapticCtx.sampleRate * 0.016);
    const buf = hapticCtx.createBuffer(1, len, hapticCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
    }
    const src = hapticCtx.createBufferSource();
    src.buffer = buf;
    const filter = hapticCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 2600;
    filter.Q.value = 2.4;
    const gain = hapticCtx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.016);
    src.connect(filter).connect(gain).connect(hapticCtx.destination);
    src.start(now);
    src.stop(now + 0.018);
  } catch {}
}

export function mountGearDial({
  active = "portal",
  examSafe = false,
  examLocked = false,
  contextSlots = [],
  onSpringTap = null,
} = {}) {
  let root = document.getElementById("hub-gear-dial");
  if (!root) {
    root = document.createElement("div");
    root.id = "hub-gear-dial";
    document.body.appendChild(root);
  }

  const state = {
    open: false,
    examLocked: Boolean(examLocked),
    contextSlots: [...(contextSlots || [])],
    dialPos: 0,
    velocity: 0,
    dragging: false,
    dragStartX: 0,
    dragLastX: 0,
    dragMoved: false,
    rafId: null,
    audioActive: false,
    hapticEnabled: readHapticEnabled(),
    lastDetentIdx: 0,
    slots: [],
  };

  const { theme: activeTheme, scale: activeScale } = restoreAppearance({ examSafe });
  const themeChoices = examSafe
    ? THEME_OPTIONS.filter(([id]) => EXAM_SAFE_THEME_IDS.has(id))
    : THEME_OPTIONS;

  function buildSlotList() {
    const list = [];
    if (!state.examLocked) {
      list.push({ id: "nav", label: "Chuyển trang", icon: ICONS.home });
    }
    list.push({ id: "look", label: "Giao diện", icon: ICONS.palette });
    if (!examSafe && !state.examLocked) {
      list.push({ id: "audio", label: "Nhạc nền", icon: ICONS.audio });
    }
    for (const slot of state.contextSlots) {
      if (slot.onlyWhenLocked && !state.examLocked) continue;
      if (slot.hideWhenLocked && state.examLocked) continue;
      list.push(slot);
    }
    return list;
  }

  root.className = "gear-shell";
  root.setAttribute("data-open", "false");
  root.innerHTML = `
    <div class="gear-backdrop" data-gear-backdrop hidden></div>
    <div class="gear-dock" data-gear-dock>
      <div class="gear-panel" data-gear-panel hidden role="dialog" aria-label="Bảng điều khiển nhanh"></div>
      <div class="gear-arc-stage" data-gear-arc hidden>
        <div class="gear-arc-track" aria-hidden="true">${GEAR_TEETH_SVG}</div>
        <div class="gear-arc-items" data-gear-items></div>
      </div>
      <button type="button" class="gear-fab" data-gear-toggle aria-label="Mở thanh bánh răng điều khiển" aria-expanded="false">
        <span class="gear-cog" data-gear-cog>${ICONS.gear}</span>
        <span class="gear-dot" data-gear-dot hidden></span>
      </button>
    </div>
  `;

  const backdrop = root.querySelector("[data-gear-backdrop]");
  const panelHost = root.querySelector("[data-gear-panel]");
  const arcStage = root.querySelector("[data-gear-arc]");
  const arcItemsEl = root.querySelector("[data-gear-items]");
  const fabBtn = root.querySelector("[data-gear-toggle]");
  const cogEl = root.querySelector("[data-gear-cog]");
  const ringEl = root.querySelector("[data-gear-ring]");
  const dotEl = root.querySelector("[data-gear-dot]");

  const panelMap = new Map();

  function createBuiltInPanels() {
    if (!panelMap.has("nav")) {
      const div = document.createElement("div");
      div.className = "gear-slot-panel stack-sm";
      div.dataset.slotPanel = "nav";
      div.hidden = true;
      div.innerHTML = `
        <span class="customizer-label">Chuyển nhanh phân khu</span>
        <div class="gear-nav-grid">
          ${NAV_LINKS.map(
            (n) =>
              `<a class="gear-nav-link" href="${n.href}"${active === n.id ? ' aria-current="page"' : ""}>${ICONS[n.icon] || ""}<span>${n.label}</span></a>`
          ).join("")}
        </div>
      `;
      panelHost.appendChild(div);
      panelMap.set("nav", div);
    }

    if (!panelMap.has("look")) {
      const div = document.createElement("div");
      div.className = "gear-slot-panel stack-sm";
      div.dataset.slotPanel = "look";
      div.hidden = true;
      div.innerHTML = `
        <span class="customizer-label">Chủ đề (${themeChoices.length})</span>
        <div class="theme-chip-grid">
          ${themeChoices
            .map(
              ([id, label]) =>
                `<button type="button" data-theme-option="${id}" aria-pressed="${activeTheme === id}">${label}</button>`
            )
            .join("")}
        </div>
        <span class="customizer-label">Cỡ chữ</span>
        <div class="font-scale-group">
          <button type="button" data-font-option="sm" aria-pressed="${activeScale === "sm"}">A-</button>
          <button type="button" data-font-option="md" aria-pressed="${activeScale === "md"}">A</button>
          <button type="button" data-font-option="lg" aria-pressed="${activeScale === "lg"}">A+</button>
        </div>
        ${
          examSafe
            ? ""
            : `<button type="button" class="gear-sound-btn" data-haptic-toggle aria-pressed="${state.hapticEnabled}">
                 <span>Âm thanh "tách" nắp bút</span>
                 <span data-haptic-label>${state.hapticEnabled ? "Bật" : "Tắt"}</span>
               </button>`
        }
      `;
      div.addEventListener("click", (ev) => {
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
        const hapticBtn = ev.target.closest("[data-haptic-toggle]");
        if (hapticBtn) {
          state.hapticEnabled = !state.hapticEnabled;
          try { localStorage.setItem(HAPTIC_KEY, state.hapticEnabled ? "1" : "0"); } catch {}
          hapticBtn.setAttribute("aria-pressed", String(state.hapticEnabled));
          const lbl = hapticBtn.querySelector("[data-haptic-label]");
          if (lbl) lbl.textContent = state.hapticEnabled ? "Bật" : "Tắt";
          if (state.hapticEnabled) playPenClick(true, state.examLocked);
        }
      });
      panelHost.appendChild(div);
      panelMap.set("look", div);
    }

    if (!examSafe && !panelMap.has("audio")) {
      const div = document.createElement("div");
      div.className = "gear-slot-panel stack-sm";
      div.dataset.slotPanel = "audio";
      div.hidden = true;
      div.innerHTML = `<ambient-audio-bar></ambient-audio-bar>`;
      panelHost.appendChild(div);
      panelMap.set("audio", div);
    }

    for (const slot of state.contextSlots) {
      if (!panelMap.has(slot.id)) {
        const div = document.createElement("div");
        div.className = "gear-slot-panel stack-sm";
        div.dataset.slotPanel = slot.id;
        div.hidden = true;
        if (typeof slot.render === "function") {
          slot.render(div);
        } else if (typeof slot.html === "string") {
          div.innerHTML = slot.html;
        }
        panelHost.appendChild(div);
        panelMap.set(slot.id, div);
      }
    }
  }

  function rebuildArcButtons() {
    state.slots = buildSlotList();
    if (state.dialPos >= state.slots.length) state.dialPos = Math.max(0, state.slots.length - 1);
    arcItemsEl.innerHTML = state.slots
      .map(
        (slot, idx) => `
          <button type="button" class="gear-slot-btn" data-slot-idx="${idx}" data-slot-id="${escapeHtml(slot.id)}" aria-label="${escapeHtml(slot.label)}">
            <span class="gear-slot-icon">${slot.icon || ""}</span>
            <span class="gear-slot-label">${escapeHtml(slot.label)}</span>
          </button>`
      )
      .join("");
    renderPositions();
  }

  function isDesktop() {
    return window.innerWidth >= 900;
  }

  function activeIndex() {
    if (!state.slots.length) return 0;
    return Math.max(0, Math.min(state.slots.length - 1, Math.round(state.dialPos)));
  }

  function syncActivePanel() {
    const slot = state.slots[activeIndex()];
    const activeId = slot?.id || "";
    panelMap.forEach((el, id) => {
      el.hidden = id !== activeId;
    });
    if (slot && typeof slot.onFocus === "function") {
      slot.onFocus(panelMap.get(activeId));
    }
  }

  function renderPositions() {
    const desktop = isDesktop();
    const radius = desktop ? 124 : 112;
    const focusDeg = desktop ? 90 : -90;
    const buttons = arcItemsEl.querySelectorAll(".gear-slot-btn");
    const curIdx = activeIndex();

    buttons.forEach((btn, idx) => {
      const offset = idx - state.dialPos;
      const deg = focusDeg + (desktop ? -offset : offset) * SLOT_STEP_DEG;
      const rad = (deg * Math.PI) / 180;
      const x = Math.cos(rad) * radius;
      const y = Math.sin(rad) * radius;
      const dist = Math.abs(offset);
      const scale = Math.max(0.82, 1.15 - dist * 0.18);
      const opacity = Math.abs(deg - focusDeg) > 96 ? 0 : Math.max(0.45, 1 - dist * 0.28);
      btn.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      btn.style.opacity = opacity.toFixed(2);
      btn.style.pointerEvents = opacity < 0.1 ? "none" : "auto";
      btn.classList.toggle("is-focus", idx === curIdx && dist < 0.45);
      btn.setAttribute("aria-current", idx === curIdx ? "true" : "false");
    });

    const degRot = state.dialPos * 45 + (state.open ? 30 : 0);
    cogEl.style.transform = `rotate(${degRot.toFixed(1)}deg)`;
    if (ringEl) {
      ringEl.style.transform = `rotate(${(state.dialPos * SLOT_STEP_DEG * (desktop ? 1 : -1)).toFixed(1)}deg)`;
    }
    if (state.open) {
      if (curIdx !== state.lastDetentIdx) {
        state.lastDetentIdx = curIdx;
        playPenClick(state.hapticEnabled, state.examLocked);
      }
      syncActivePanel();
    }
  }

  function animateToTarget(targetIdx) {
    cancelAnimationFrame(state.rafId);
    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.getAttribute("data-theme") === "focus";
    if (reduced) {
      state.dialPos = targetIdx;
      renderPositions();
      return;
    }
    const tick = () => {
      const diff = targetIdx - state.dialPos;
      if (Math.abs(diff) < 0.008) {
        state.dialPos = targetIdx;
        renderPositions();
        state.rafId = null;
        return;
      }
      state.dialPos += diff * 0.24;
      renderPositions();
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }

  function runMomentum() {
    cancelAnimationFrame(state.rafId);
    const maxIdx = Math.max(0, state.slots.length - 1);
    const tick = () => {
      state.dialPos += state.velocity;
      state.velocity *= 0.88;
      if (state.dialPos < -0.25) { state.dialPos = -0.25; state.velocity = 0; }
      if (state.dialPos > maxIdx + 0.25) { state.dialPos = maxIdx + 0.25; state.velocity = 0; }
      renderPositions();
      if (Math.abs(state.velocity) > 0.015) {
        state.rafId = requestAnimationFrame(tick);
      } else {
        animateToTarget(activeIndex());
      }
    };
    state.rafId = requestAnimationFrame(tick);
  }

  function setOpen(nextOpen, focusSlotId = null) {
    state.open = Boolean(nextOpen);
    root.setAttribute("data-open", String(state.open));
    backdrop.hidden = !state.open;
    arcStage.hidden = !state.open;
    panelHost.hidden = !state.open;
    fabBtn.setAttribute("aria-expanded", String(state.open));
    fabBtn.setAttribute("aria-label", state.open ? "Đóng thanh bánh răng" : "Mở thanh bánh răng điều khiển");
    if (typeof onSpringTap === "function") onSpringTap(fabBtn);
    playPenClick(state.hapticEnabled, state.examLocked);

    if (state.open) {
      if (focusSlotId) {
        const found = state.slots.findIndex((s) => s.id === focusSlotId);
        if (found >= 0) state.dialPos = found;
      }
      state.lastDetentIdx = activeIndex();
      renderPositions();
      syncActivePanel();
    } else {
      cancelAnimationFrame(state.rafId);
      renderPositions();
    }
  }

  // Events
  fabBtn.addEventListener("click", () => setOpen(!state.open));
  backdrop.addEventListener("click", () => setOpen(false));

  arcStage.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    cancelAnimationFrame(state.rafId);
    state.dragging = true;
    state.dragMoved = false;
    state.dragStartX = ev.clientX;
    state.dragLastX = ev.clientX;
    state.velocity = 0;
    try { arcStage.setPointerCapture(ev.pointerId); } catch {}
  });

  arcStage.addEventListener("pointermove", (ev) => {
    if (!state.dragging) return;
    const dx = ev.clientX - state.dragLastX;
    state.dragLastX = ev.clientX;
    if (Math.abs(ev.clientX - state.dragStartX) > 6) state.dragMoved = true;
    const dir = isDesktop() ? 1 : -1;
    const deltaPos = (dx * dir) / 72;
    const maxIdx = Math.max(0, state.slots.length - 1);
    state.dialPos = Math.max(-0.35, Math.min(maxIdx + 0.35, state.dialPos + deltaPos));
    state.velocity = deltaPos;
    renderPositions();
  });

  const endDrag = (ev) => {
    if (!state.dragging) return;
    state.dragging = false;
    try { arcStage.releasePointerCapture(ev.pointerId); } catch {}
    if (state.dragMoved) {
      runMomentum();
    } else {
      const btn = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.(".gear-slot-btn");
      if (btn) animateToTarget(Number(btn.dataset.slotIdx));
    }
  };
  arcStage.addEventListener("pointerup", endDrag);
  arcStage.addEventListener("pointercancel", endDrag);

  arcStage.addEventListener("wheel", (ev) => {
    if (!state.open) return;
    ev.preventDefault();
    const step = ev.deltaY > 0 || ev.deltaX > 0 ? 1 : -1;
    const maxIdx = Math.max(0, state.slots.length - 1);
    const next = Math.max(0, Math.min(maxIdx, activeIndex() + step));
    animateToTarget(next);
  }, { passive: false });

  arcItemsEl.addEventListener("click", (ev) => {
    if (state.dragMoved) return;
    const btn = ev.target.closest(".gear-slot-btn");
    if (btn) animateToTarget(Number(btn.dataset.slotIdx));
  });

  document.addEventListener("keydown", (ev) => {
    if (!state.open) return;
    if (ev.key === "Escape") {
      setOpen(false);
      fabBtn.focus();
    } else if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
      if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
      ev.preventDefault();
      const maxIdx = Math.max(0, state.slots.length - 1);
      const next = Math.max(0, Math.min(maxIdx, activeIndex() + (ev.key === "ArrowRight" ? 1 : -1)));
      animateToTarget(next);
    }
  });

  window.addEventListener("resize", () => {
    if (state.open) renderPositions();
  });

  root.addEventListener("ambient-change", (ev) => {
    state.audioActive = Boolean(ev.detail?.active);
    dotEl.hidden = !state.audioActive;
  });

  createBuiltInPanels();
  rebuildArcButtons();

  return {
    open(slotId = null) { setOpen(true, slotId); },
    close() { setOpen(false); },
    isLocked() { return state.examLocked; },
    setLocked(locked) {
      state.examLocked = Boolean(locked);
      if (state.examLocked) {
        const bar = root.querySelector("ambient-audio-bar");
        if (bar && typeof bar._switchSource === "function") bar._switchSource("off");
      }
      rebuildArcButtons();
      if (state.open) syncActivePanel();
    },
    setActiveRoute(routeId) {
      const navPanel = panelMap.get("nav");
      if (!navPanel) return;
      navPanel.querySelectorAll(".gear-nav-link").forEach((a) => {
        const match = a.getAttribute("href")?.includes(`/web-${routeId}/`);
        if (match) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
      });
    },
    setContextSlots(nextSlots = []) {
      for (const [id, el] of Array.from(panelMap.entries())) {
        if (id !== "nav" && id !== "look" && id !== "audio") {
          el.remove();
          panelMap.delete(id);
        }
      }
      state.contextSlots = [...(nextSlots || [])];
      createBuiltInPanels();
      rebuildArcButtons();
      if (state.open) syncActivePanel();
    },
    getPanel(slotId) {
      return panelMap.get(slotId) || null;
    },
  };
}
