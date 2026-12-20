/**
 * Precision Rotary Gear Crown — Tactile Hardware-Inspired Radial Dock.
 * - Imports ONLY from ./core.js so web-exam stays 100% isolated (0 external libs).
 * - Machined CNC concentric dial plate + circular 44px icon pucks + center readout pill.
 * - Critically-damped spring physics + Pointer Events drag + Web Audio pen-click detent.
 */

import {
  EXAM_SAFE_THEME_IDS,
  ICONS,
  THEME_OPTIONS,
  applyFontScale,
  applyTheme,
  escapeHtml,
  restoreAppearance,
} from "./core.js?v=20261220";

const NAV_LINKS = [
  { id: "portal", label: "Cổng", href: "../web-portal/index.html", icon: "home" },
  { id: "study", label: "Ôn đề", href: "../web-study/index.html", icon: "book" },
  { id: "exam", label: "Phòng thi", href: "../web-exam/index.html", icon: "exam" },
  { id: "studio", label: "Studio", href: "../web-studio/index.html", icon: "studio" },
];

const ROUTE_SHORT = { portal: "Cổng", study: "Ôn đề", exam: "Thi", studio: "Studio" };
const SLOT_STEP_DEG = 38;
const HAPTIC_KEY = "hub_v2_haptic_sound";

// Precision CNC Concentric Rotor SVG (60 fine ticks + 24 machined teeth + inner bezel)
const CNC_ROTOR_SVG = `<svg class="gear-teeth-ring" data-gear-ring viewBox="0 0 240 240" fill="none" aria-hidden="true">
  <circle cx="120" cy="120" r="114" stroke="currentColor" stroke-width="1" opacity="0.28"/>
  <circle cx="120" cy="120" r="108" stroke="currentColor" stroke-width="5" stroke-dasharray="2 7.42" opacity="0.65"/>
  <circle cx="120" cy="120" r="98" stroke="currentColor" stroke-width="1.5" stroke-dasharray="1 5.41" opacity="0.4"/>
  <circle cx="120" cy="120" r="76" stroke="currentColor" stroke-width="1" opacity="0.25"/>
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
    const len = Math.floor(hapticCtx.sampleRate * 0.014);
    const buf = hapticCtx.createBuffer(1, len, hapticCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.2));
    }
    const src = hapticCtx.createBufferSource();
    src.buffer = buf;
    const filter = hapticCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 2800;
    filter.Q.value = 2.6;
    const gain = hapticCtx.createGain();
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.014);
    src.connect(filter).connect(gain).connect(hapticCtx.destination);
    src.start(now);
    src.stop(now + 0.016);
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
    activeRoute: active,
    examLocked: Boolean(examLocked),
    contextSlots: [...(contextSlots || [])],
    dialPos: 0,
    velocity: 0,
    springVel: 0,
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
      list.push({ id: "nav", label: "Phân khu", icon: ICONS.home });
    }
    list.push({ id: "look", label: "Hiển thị", icon: ICONS.palette });
    if (!examSafe && !state.examLocked) {
      list.push({ id: "audio", label: "Âm nền", icon: ICONS.audio });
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
      <div class="gear-unified-sheet" data-gear-sheet hidden role="dialog" aria-label="Điều khiển nhanh">
        <div class="gear-panel" data-gear-panel></div>
        <div class="gear-arc-stage" data-gear-arc>
          <div class="gear-arc-track" aria-hidden="true">
            ${CNC_ROTOR_SVG}
            <span class="gear-index-notch" aria-hidden="true"></span>
          </div>
          <div class="gear-readout-pill" data-gear-readout aria-live="polite"></div>
          <div class="gear-arc-items" data-gear-items></div>
        </div>
      </div>
      <button type="button" class="gear-fab" data-gear-toggle aria-label="Mở núm xoay điều khiển" aria-expanded="false">
        <span class="gear-cog" data-gear-cog>${ICONS.gear}</span>
        <span class="gear-fab-label" data-gear-route>${escapeHtml(ROUTE_SHORT[active] || "Menu")}</span>
        <span class="gear-dot" data-gear-dot hidden></span>
      </button>
    </div>
  `;

  const backdrop = root.querySelector("[data-gear-backdrop]");
  const sheetHost = root.querySelector("[data-gear-sheet]");
  const panelHost = root.querySelector("[data-gear-panel]");
  const arcStage = root.querySelector("[data-gear-arc]");
  const arcItemsEl = root.querySelector("[data-gear-items]");
  const readoutEl = root.querySelector("[data-gear-readout]");
  const fabBtn = root.querySelector("[data-gear-toggle]");
  const cogEl = root.querySelector("[data-gear-cog]");
  const routeLblEl = root.querySelector("[data-gear-route]");
  const ringEl = root.querySelector("[data-gear-ring]");
  const dotEl = root.querySelector("[data-gear-dot]");

  const panelMap = new Map();

  function createBuiltInPanels() {
    if (!panelMap.has("nav")) {
      const div = document.createElement("div");
      div.className = "gear-slot-panel";
      div.dataset.slotPanel = "nav";
      div.hidden = true;
      div.innerHTML = `
        <div class="gear-nav-strip">
          ${NAV_LINKS.map(
            (n) =>
              `<a class="gear-nav-link" href="${n.href}"${state.activeRoute === n.id ? ' aria-current="page"' : ""}>${ICONS[n.icon] || ""}<span>${n.label}</span></a>`
          ).join("")}
        </div>
      `;
      panelHost.appendChild(div);
      panelMap.set("nav", div);
    }

    if (!panelMap.has("look")) {
      const div = document.createElement("div");
      div.className = "gear-slot-panel stack-xs";
      div.dataset.slotPanel = "look";
      div.hidden = true;
      div.innerHTML = `
        <div class="gear-theme-strip" role="group" aria-label="Chủ đề">
          ${themeChoices
            .map(
              ([id, label]) =>
                `<button type="button" data-theme-option="${id}" aria-pressed="${activeTheme === id}">${label}</button>`
            )
            .join("")}
        </div>
        <div class="gear-look-subrow">
          <div class="font-scale-group" role="group" aria-label="Cỡ chữ">
            <button type="button" data-font-option="sm" aria-pressed="${activeScale === "sm"}">A-</button>
            <button type="button" data-font-option="md" aria-pressed="${activeScale === "md"}">A</button>
            <button type="button" data-font-option="lg" aria-pressed="${activeScale === "lg"}">A+</button>
          </div>
          ${
            examSafe
              ? ""
              : `<button type="button" class="gear-sound-chip" data-haptic-toggle aria-pressed="${state.hapticEnabled}" title="Âm thanh tách khi xoay núm">
                   <span data-haptic-icon>${state.hapticEnabled ? ICONS.audio : ICONS.volumeOff}</span>
                   <span>Tách</span>
                 </button>`
          }
        </div>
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
          const ic = hapticBtn.querySelector("[data-haptic-icon]");
          if (ic) ic.innerHTML = state.hapticEnabled ? ICONS.audio : ICONS.volumeOff;
          if (state.hapticEnabled) playPenClick(true, state.examLocked);
        }
      });
      panelHost.appendChild(div);
      panelMap.set("look", div);
    }

    if (!examSafe && !panelMap.has("audio")) {
      const div = document.createElement("div");
      div.className = "gear-slot-panel";
      div.dataset.slotPanel = "audio";
      div.hidden = true;
      div.innerHTML = `<ambient-audio-bar></ambient-audio-bar>`;
      panelHost.appendChild(div);
      panelMap.set("audio", div);
    }

    for (const slot of state.contextSlots) {
      if (!panelMap.has(slot.id)) {
        const div = document.createElement("div");
        div.className = "gear-slot-panel stack-xs";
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
          <button type="button" class="gear-slot-btn" data-slot-idx="${idx}" data-slot-id="${escapeHtml(slot.id)}" aria-label="${escapeHtml(slot.label)}" title="${escapeHtml(slot.label)}">
            <span class="gear-slot-icon">${slot.icon || ""}</span>
          </button>`
      )
      .join("");
    renderPositions();
  }

  function activeIndex() {
    if (!state.slots.length) return 0;
    return Math.max(0, Math.min(state.slots.length - 1, Math.round(state.dialPos)));
  }

  function syncActivePanel() {
    const slot = state.slots[activeIndex()];
    const activeId = slot?.id || "";
    if (readoutEl) readoutEl.textContent = slot?.label || "";
    panelMap.forEach((el, id) => {
      el.hidden = id !== activeId;
    });
    if (slot && typeof slot.onFocus === "function") {
      slot.onFocus(panelMap.get(activeId));
    }
  }

  function renderPositions() {
    const radius = 92;
    const focusDeg = -90;
    const buttons = arcItemsEl.querySelectorAll(".gear-slot-btn");
    const curIdx = activeIndex();

    buttons.forEach((btn, idx) => {
      const offset = idx - state.dialPos;
      const deg = focusDeg + offset * SLOT_STEP_DEG;
      const rad = (deg * Math.PI) / 180;
      const x = Math.cos(rad) * radius;
      const y = Math.sin(rad) * radius;
      const dist = Math.abs(offset);
      const scale = Math.max(0.78, 1.16 - dist * 0.2);
      const opacity = Math.abs(deg - focusDeg) > 94 ? 0 : Math.max(0.38, 1 - dist * 0.3);
      btn.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      btn.style.opacity = opacity.toFixed(2);
      btn.style.pointerEvents = opacity < 0.1 ? "none" : "auto";
      btn.classList.toggle("is-focus", idx === curIdx && dist < 0.45);
      btn.setAttribute("aria-current", idx === curIdx ? "true" : "false");
    });

    const degRot = state.dialPos * 42 + (state.open ? 90 : 0);
    cogEl.style.transform = `rotate(${degRot.toFixed(1)}deg)`;
    if (ringEl) {
      ringEl.style.transform = `rotate(${(-state.dialPos * SLOT_STEP_DEG).toFixed(1)}deg)`;
    }
    if (state.open) {
      if (curIdx !== state.lastDetentIdx) {
        state.lastDetentIdx = curIdx;
        playPenClick(state.hapticEnabled, state.examLocked);
      }
      syncActivePanel();
    }
  }

  // Critically-damped spring snap for tactile hardware precision
  function animateToTarget(targetIdx) {
    cancelAnimationFrame(state.rafId);
    const reduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.getAttribute("data-theme") === "focus";
    if (reduced) {
      state.dialPos = targetIdx;
      state.springVel = 0;
      renderPositions();
      return;
    }
    const tick = () => {
      const force = (targetIdx - state.dialPos) * 0.24;
      state.springVel = (state.springVel + force) * 0.68;
      state.dialPos += state.springVel;
      renderPositions();
      if (Math.abs(targetIdx - state.dialPos) < 0.004 && Math.abs(state.springVel) < 0.004) {
        state.dialPos = targetIdx;
        state.springVel = 0;
        renderPositions();
        state.rafId = null;
        return;
      }
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }

  function runMomentum() {
    cancelAnimationFrame(state.rafId);
    const maxIdx = Math.max(0, state.slots.length - 1);
    const tick = () => {
      state.dialPos += state.velocity;
      state.velocity *= 0.86;
      if (state.dialPos < -0.25) { state.dialPos = -0.25; state.velocity = 0; }
      if (state.dialPos > maxIdx + 0.25) { state.dialPos = maxIdx + 0.25; state.velocity = 0; }
      renderPositions();
      if (Math.abs(state.velocity) > 0.016) {
        state.rafId = requestAnimationFrame(tick);
      } else {
        state.springVel = state.velocity;
        animateToTarget(activeIndex());
      }
    };
    state.rafId = requestAnimationFrame(tick);
  }

  function setOpen(nextOpen, focusSlotId = null) {
    state.open = Boolean(nextOpen);
    root.setAttribute("data-open", String(state.open));
    document.body.classList.toggle("gear-dial-open", state.open);
    backdrop.hidden = !state.open;
    sheetHost.hidden = !state.open;
    fabBtn.setAttribute("aria-expanded", String(state.open));
    fabBtn.setAttribute("aria-label", state.open ? "Đóng núm xoay" : "Mở núm xoay điều khiển");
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
    state.springVel = 0;
    try { arcStage.setPointerCapture(ev.pointerId); } catch {}
  });

  arcStage.addEventListener("pointermove", (ev) => {
    if (!state.dragging) return;
    const dx = ev.clientX - state.dragLastX;
    state.dragLastX = ev.clientX;
    if (Math.abs(ev.clientX - state.dragStartX) > 5) state.dragMoved = true;
    const deltaPos = -dx / 64;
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
    animateToTarget(Math.max(0, Math.min(maxIdx, activeIndex() + step)));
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
      animateToTarget(Math.max(0, Math.min(maxIdx, activeIndex() + (ev.key === "ArrowRight" ? 1 : -1))));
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
      state.activeRoute = routeId;
      if (routeLblEl) routeLblEl.textContent = ROUTE_SHORT[routeId] || "Menu";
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
