/**
 * Draggable 3-Layer Glass Gear Orb & Radial Thumb Orbit Fan (D1 + Rolling Physics + M2).
 * - Imports ONLY from ./core.js so `web-exam` stays 100% isolated (0 external libs).
 * - Free 60fps Pointer Events drag with real wheel-rolling math (`Δθ = Δs / r`),
 *   lift scale (1.08 + deep shadow), throw inertia, magnetic Left/Right edge snap + cushion bounce,
 *   and 3-second idle auto-dim (65% opacity) persisted across pages in `localStorage`.
 * - M2 Open State: Circular glass pucks fan out directly around the orb in a smart
 *   viewport-clamped arc (auto-mirrors Left/Right & tilts away from Top/Bottom corners),
 *   paired with a slim floating satellite capsule (zero bulky outer box).
 */

import {
  EXAM_SAFE_THEME_IDS,
  ICONS,
  THEME_OPTIONS,
  applyFontScale,
  applyTheme,
  escapeHtml,
  restoreAppearance,
} from "./core.js?v=20261220d";

const NAV_LINKS = [
  { id: "portal", label: "Cổng", href: "../web-portal/index.html", icon: "home" },
  { id: "study", label: "Ôn đề", href: "../web-study/index.html", icon: "book" },
  { id: "exam", label: "Thi", href: "../web-exam/index.html", icon: "exam" },
  { id: "studio", label: "Studio", href: "../web-studio/index.html", icon: "studio" },
];

const HAPTIC_KEY = "hub_v2_haptic_sound";
const POS_KEY = "hub_v2_gear_pos";

const FAB_SIZE = 48;
const EDGE_MARGIN = 14;
const TOP_SAFE = 64;
const BOTTOM_SAFE = 18;
const DRAG_THRESHOLD_PX = 6;
const IDLE_DIM_MS = 3000;

// Build a crisp 12-tooth chamfered CNC gear SVG path once
const CNC_GEAR_SVG = (() => {
  const teeth = 12;
  const rOuter = 19.6;
  const rRoot = 15.8;
  const pts = [];
  for (let i = 0; i < teeth; i++) {
    const base = (i * 2 * Math.PI) / teeth;
    const step = (2 * Math.PI) / teeth;
    const a0 = base;
    const a1 = base + step * 0.16;
    const a2 = base + step * 0.42;
    const a3 = base + step * 0.58;
    pts.push(
      `${i === 0 ? "M" : "L"}${(24 + Math.cos(a0) * rRoot).toFixed(2)},${(24 + Math.sin(a0) * rRoot).toFixed(2)}`,
      `L${(24 + Math.cos(a1) * rOuter).toFixed(2)},${(24 + Math.sin(a1) * rOuter).toFixed(2)}`,
      `L${(24 + Math.cos(a2) * rOuter).toFixed(2)},${(24 + Math.sin(a2) * rOuter).toFixed(2)}`,
      `L${(24 + Math.cos(a3) * rRoot).toFixed(2)},${(24 + Math.sin(a3) * rRoot).toFixed(2)}`
    );
  }
  pts.push("Z");
  return `<svg class="gear-cnc-svg" width="30" height="30" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <path d="${pts.join(" ")}" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>
    <circle cx="24" cy="24" r="11.2" stroke="currentColor" stroke-width="1.6" opacity="0.72"/>
    <line x1="24" y1="12.8" x2="24" y2="17.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.55"/>
    <line x1="24" y1="30.8" x2="24" y2="35.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.55"/>
    <line x1="12.8" y1="24" x2="17.2" y2="24" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.55"/>
    <line x1="30.8" y1="24" x2="35.2" y2="24" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.55"/>
  </svg>`;
})();

let hapticCtx = null;

function isReducedMotion() {
  if (typeof window === "undefined") return true;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
  return document.documentElement.getAttribute("data-theme") === "focus";
}

function readHapticEnabled() {
  try {
    const raw = localStorage.getItem(HAPTIC_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

function readSavedPos() {
  try {
    const parsed = JSON.parse(localStorage.getItem(POS_KEY) || "null");
    if (parsed && (parsed.side === "left" || parsed.side === "right") && Number.isFinite(parsed.yRatio)) {
      return { side: parsed.side, yRatio: Math.max(0, Math.min(1, parsed.yRatio)) };
    }
  } catch {}
  return { side: "right", yRatio: 0.86 };
}

function writeSavedPos(side, yRatio) {
  try {
    localStorage.setItem(POS_KEY, JSON.stringify({ side, yRatio: Number(yRatio.toFixed(4)) }));
  } catch {}
}

function playPenClick(enabled, examLocked, pitch = 2800) {
  if (!enabled || examLocked || isReducedMotion()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!hapticCtx) hapticCtx = new AC();
    if (hapticCtx.state === "suspended") hapticCtx.resume().catch(() => {});
    const now = hapticCtx.currentTime;
    const len = Math.floor(hapticCtx.sampleRate * 0.013);
    const buf = hapticCtx.createBuffer(1, len, hapticCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.2));
    }
    const src = hapticCtx.createBufferSource();
    src.buffer = buf;
    const filter = hapticCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = pitch;
    filter.Q.value = 2.6;
    const gain = hapticCtx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.013);
    src.connect(filter).connect(gain).connect(hapticCtx.destination);
    src.start(now);
    src.stop(now + 0.015);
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

  const saved = readSavedPos();
  const state = {
    open: false,
    activeRoute: active,
    examLocked: Boolean(examLocked),
    contextSlots: [...(contextSlots || [])],
    slots: [],
    selectedIdx: 0,
    side: saved.side,
    yRatio: saved.yRatio,
    posX: 0,
    posY: 0,
    velX: 0,
    velY: 0,
    gearDeg: 0,
    rollAccumPx: 0,
    pointerDown: false,
    draggingOrb: false,
    dragStartX: 0,
    dragStartY: 0,
    dragLastX: 0,
    dragLastY: 0,
    snapRaf: null,
    fanScrubbing: false,
    idleTimer: null,
    audioActive: false,
    hapticEnabled: readHapticEnabled(),
    fanAnglesDeg: [],
    fanRadius: 76,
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
    <div class="gear-satellite" data-gear-satellite hidden role="dialog" aria-label="Tùy chọn nhanh">
      <div class="gear-sat-head">
        <span class="gear-sat-title" data-gear-readout></span>
      </div>
      <div class="gear-sat-body" data-gear-panel></div>
    </div>
    <div class="gear-dock" data-gear-dock data-idle="false">
      <svg class="gear-orbit-svg" data-gear-orbit width="220" height="220" viewBox="-110 -110 220 220" fill="none" aria-hidden="true" hidden>
        <path data-gear-orbit-path stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 5" stroke-linecap="round"/>
      </svg>
      <div class="gear-fan-host" data-gear-items hidden></div>
      <button type="button" class="gear-fab" data-gear-toggle aria-label="Núm xoay điều khiển (chạm để mở, kéo để di chuyển)" aria-expanded="false">
        <span class="gear-glass-dome" aria-hidden="true"></span>
        <span class="gear-cog" data-gear-cog>${CNC_GEAR_SVG}</span>
        <span class="gear-core-jewel" data-gear-jewel aria-hidden="true"></span>
      </button>
    </div>
  `;

  const backdrop = root.querySelector("[data-gear-backdrop]");
  const dockEl = root.querySelector("[data-gear-dock]");
  const satelliteEl = root.querySelector("[data-gear-satellite]");
  const panelHost = root.querySelector("[data-gear-panel]");
  const readoutEl = root.querySelector("[data-gear-readout]");
  const orbitSvgEl = root.querySelector("[data-gear-orbit]");
  const orbitPathEl = root.querySelector("[data-gear-orbit-path]");
  const fanHostEl = root.querySelector("[data-gear-items]");
  const fabBtn = root.querySelector("[data-gear-toggle]");
  const cogEl = root.querySelector("[data-gear-cog]");
  const jewelEl = root.querySelector("[data-gear-jewel]");

  const panelMap = new Map();

  function safeBounds() {
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 844;
    const minX = EDGE_MARGIN;
    const maxX = Math.max(minX, vw - FAB_SIZE - EDGE_MARGIN);
    const minY = TOP_SAFE;
    const maxY = Math.max(minY, vh - FAB_SIZE - BOTTOM_SAFE);
    return { vw, vh, minX, maxX, minY, maxY };
  }

  function syncOrbTransform() {
    dockEl.style.transform = `translate3d(${state.posX.toFixed(1)}px, ${state.posY.toFixed(1)}px, 0)`;
    cogEl.style.transform = `rotate(${state.gearDeg.toFixed(1)}deg)`;
  }

  function syncJewelState() {
    jewelEl.classList.toggle("is-audio", state.audioActive && !state.examLocked);
    jewelEl.classList.toggle("is-locked", state.examLocked);
  }

  function resetIdleTimer() {
    clearTimeout(state.idleTimer);
    dockEl.setAttribute("data-idle", "false");
    if (!state.open && !state.pointerDown) {
      state.idleTimer = setTimeout(() => {
        if (!state.open && !state.pointerDown) {
          dockEl.setAttribute("data-idle", "true");
        }
      }, IDLE_DIM_MS);
    }
  }

  function applySavedCoords() {
    const { minX, maxX, minY, maxY } = safeBounds();
    state.posX = state.side === "left" ? minX : maxX;
    state.posY = minY + state.yRatio * (maxY - minY);
    syncOrbTransform();
  }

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
              : `<button type="button" class="gear-sound-chip" data-haptic-toggle aria-pressed="${state.hapticEnabled}" title="Âm thanh tách cơ khí">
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

  /**
   * Smart Quadrant Arc Solver (M2):
   * Ensures all circular pucks fan inward into the screen regardless of which edge/corner the orb sits in.
   */
  function computeFanGeometry() {
    const count = state.slots.length;
    const { vw, vh } = safeBounds();
    const cx = state.posX + FAB_SIZE / 2;
    const cy = state.posY + FAB_SIZE / 2;
    const onRight = cx >= vw / 2;
    const nearTop = cy < 136;
    const nearBottom = cy > vh - 136;
    const radius = count >= 5 ? 84 : 74;

    let startDeg;
    let endDeg;
    if (onRight) {
      if (nearBottom) { startDeg = 186; endDeg = 264; }
      else if (nearTop) { startDeg = 96; endDeg = 174; }
      else if (count <= 3) { startDeg = 138; endDeg = 222; }
      else { startDeg = 118; endDeg = 242; }
    } else {
      if (nearBottom) { startDeg = -84; endDeg = -6; }
      else if (nearTop) { startDeg = 6; endDeg = 84; }
      else if (count <= 3) { startDeg = -42; endDeg = 42; }
      else { startDeg = -62; endDeg = 62; }
    }

    const angles = [];
    if (count === 1) {
      angles.push((startDeg + endDeg) / 2);
    } else {
      for (let i = 0; i < count; i++) {
        angles.push(startDeg + ((endDeg - startDeg) * i) / (count - 1));
      }
    }
    state.fanAnglesDeg = angles;
    state.fanRadius = radius;

    // Update subtle SVG orbit guide arc
    if (count > 1 && orbitPathEl) {
      const a0 = (angles[0] * Math.PI) / 180;
      const a1 = (angles[angles.length - 1] * Math.PI) / 180;
      const x0 = Math.cos(a0) * radius;
      const y0 = Math.sin(a0) * radius;
      const x1 = Math.cos(a1) * radius;
      const y1 = Math.sin(a1) * radius;
      const sweep = angles[angles.length - 1] >= angles[0] ? 1 : 0;
      orbitPathEl.setAttribute(
        "d",
        `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${radius} ${radius} 0 0 ${sweep} ${x1.toFixed(1)} ${y1.toFixed(1)}`
      );
    } else if (orbitPathEl) {
      orbitPathEl.setAttribute("d", "");
    }
  }

  function positionSatelliteCapsule() {
    if (!state.open || satelliteEl.hidden) return;
    const { vw, vh } = safeBounds();
    const cx = state.posX + FAB_SIZE / 2;
    const cy = state.posY + FAB_SIZE / 2;
    const onRight = cx >= vw / 2;
    const clearance = state.fanRadius + 32;
    const satRect = satelliteEl.getBoundingClientRect();
    const satW = satRect.width || Math.min(268, vw - 24);
    const satH = satRect.height || 86;

    let sx;
    let sy;
    if (vw >= 460) {
      // Side-by-side inward from the orbit fan on tablet/desktop
      sx = onRight ? cx - clearance - satW : cx + clearance;
      sy = cy - satH / 2;
    } else {
      // Compact mobile: place cleanly above or below the fan, aligned to active edge
      sx = onRight ? vw - satW - 12 : 12;
      sy = cy > vh / 2 ? cy - clearance - satH + 8 : cy + clearance - 8;
    }
    sx = Math.max(12, Math.min(vw - satW - 12, sx));
    sy = Math.max(12, Math.min(vh - satH - 12, sy));
    satelliteEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
  }

  function syncActivePanel(animateSwitch = false) {
    if (!state.slots.length) return;
    state.selectedIdx = Math.max(0, Math.min(state.slots.length - 1, state.selectedIdx));
    const slot = state.slots[state.selectedIdx];
    const activeId = slot?.id || "";
    if (readoutEl) readoutEl.textContent = slot?.label || "";

    panelMap.forEach((el, id) => {
      const match = id === activeId;
      el.hidden = !match;
      if (match && animateSwitch && !isReducedMotion()) {
        el.classList.remove("is-switching");
        void el.offsetWidth;
        el.classList.add("is-switching");
      }
    });
    if (slot && typeof slot.onFocus === "function") {
      slot.onFocus(panelMap.get(activeId));
    }

    const buttons = fanHostEl.querySelectorAll(".gear-slot-btn");
    buttons.forEach((btn, idx) => {
      const focused = idx === state.selectedIdx;
      btn.classList.toggle("is-focus", focused);
      btn.setAttribute("aria-current", focused ? "true" : "false");
      if (state.open) {
        const deg = state.fanAnglesDeg[idx] ?? 180;
        const rad = (deg * Math.PI) / 180;
        const x = Math.cos(rad) * state.fanRadius;
        const y = Math.sin(rad) * state.fanRadius;
        btn.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${focused ? "1.14" : "1"})`;
      }
    });

    if (state.open) {
      requestAnimationFrame(positionSatelliteCapsule);
    }
  }

  function rebuildFanButtons() {
    state.slots = buildSlotList();
    if (state.selectedIdx >= state.slots.length) {
      state.selectedIdx = Math.max(0, state.slots.length - 1);
    }
    fanHostEl.innerHTML = state.slots
      .map(
        (slot, idx) => `
          <button type="button" class="gear-slot-btn" style="--slot-i:${idx}" data-slot-idx="${idx}" data-slot-id="${escapeHtml(slot.id)}" aria-label="${escapeHtml(slot.label)}" title="${escapeHtml(slot.label)}">
            <span class="gear-slot-icon">${slot.icon || ""}</span>
          </button>`
      )
      .join("");
    if (state.open) {
      computeFanGeometry();
      syncActivePanel(false);
    }
  }

  function selectSlotIndex(nextIdx) {
    const clamped = Math.max(0, Math.min(state.slots.length - 1, nextIdx));
    if (clamped === state.selectedIdx) return;
    const delta = clamped - state.selectedIdx;
    state.selectedIdx = clamped;
    state.gearDeg += delta * 30;
    syncOrbTransform();
    playPenClick(state.hapticEnabled, state.examLocked);
    syncActivePanel(true);
  }

  function setOpen(nextOpen, focusSlotId = null) {
    state.open = Boolean(nextOpen);
    root.setAttribute("data-open", String(state.open));
    document.body.classList.toggle("gear-dial-open", state.open);
    backdrop.hidden = !state.open;
    fanHostEl.hidden = !state.open;
    orbitSvgEl.hidden = !state.open || state.slots.length <= 1;
    satelliteEl.hidden = !state.open;
    fabBtn.setAttribute("aria-expanded", String(state.open));
    fabBtn.setAttribute(
      "aria-label",
      state.open ? "Đóng cánh quạt điều khiển" : "Núm xoay điều khiển (chạm để mở, kéo để di chuyển)"
    );
    state.gearDeg += state.open ? 60 : -60;
    syncOrbTransform();
    if (typeof onSpringTap === "function") onSpringTap(fabBtn);
    playPenClick(state.hapticEnabled, state.examLocked);
    resetIdleTimer();

    if (state.open) {
      if (focusSlotId) {
        const found = state.slots.findIndex((s) => s.id === focusSlotId);
        if (found >= 0) state.selectedIdx = found;
      }
      computeFanGeometry();
      const buttons = fanHostEl.querySelectorAll(".gear-slot-btn");
      if (!isReducedMotion()) {
        // Start pucks at orb center (0,0), then spring outward along radial angles
        buttons.forEach((btn) => {
          btn.style.transition = "none";
          btn.style.transform = "translate3d(0px, 0px, 0) scale(0.4)";
          btn.style.opacity = "0";
        });
        requestAnimationFrame(() => {
          buttons.forEach((btn, idx) => {
            btn.style.transition = `transform 260ms cubic-bezier(0.34, 1.48, 0.64, 1) ${idx * 20}ms, opacity 180ms ease-out ${idx * 16}ms, background 150ms ease-out, color 150ms ease-out`;
            btn.style.opacity = "1";
          });
          syncActivePanel(false);
        });
      } else {
        buttons.forEach((btn) => { btn.style.opacity = "1"; });
        syncActivePanel(false);
      }
    }
  }

  /**
   * Spring snap to nearest Left/Right screen edge with real rolling rotation & cushion bounce.
   */
  function snapOrbToNearestEdge() {
    cancelAnimationFrame(state.snapRaf);
    const { vw, minX, maxX, minY, maxY } = safeBounds();
    const projectedX = state.posX + state.velX * 9;
    const targetSide = projectedX + FAB_SIZE / 2 < vw / 2 ? "left" : "right";
    const targetX = targetSide === "left" ? minX : maxX;
    const targetY = Math.max(minY, Math.min(maxY, state.posY + state.velY * 6));

    state.side = targetSide;
    state.yRatio = maxY > minY ? (targetY - minY) / (maxY - minY) : 0.86;
    writeSavedPos(state.side, state.yRatio);

    if (isReducedMotion()) {
      state.posX = targetX;
      state.posY = targetY;
      state.velX = 0;
      state.velY = 0;
      syncOrbTransform();
      resetIdleTimer();
      return;
    }

    let vx = state.velX;
    let vy = state.velY;
    let bounced = false;
    const tick = () => {
      const fx = (targetX - state.posX) * 0.22;
      const fy = (targetY - state.posY) * 0.22;
      vx = (vx + fx) * 0.72;
      vy = (vy + fy) * 0.74;
      state.posX += vx;
      state.posY += vy;
      // Continue subtle wheel roll as orb glides into the edge magnet
      state.gearDeg += ((vx + (targetSide === "right" ? -vy : vy) * 0.6) / 24) * (180 / Math.PI);
      syncOrbTransform();

      if (!bounced && Math.abs(targetX - state.posX) < 3) {
        bounced = true;
        playPenClick(state.hapticEnabled, state.examLocked, 2200);
      }

      if (
        Math.abs(targetX - state.posX) < 0.35 &&
        Math.abs(targetY - state.posY) < 0.35 &&
        Math.abs(vx) < 0.2 &&
        Math.abs(vy) < 0.2
      ) {
        state.posX = targetX;
        state.posY = targetY;
        syncOrbTransform();
        state.snapRaf = null;
        resetIdleTimer();
        return;
      }
      state.snapRaf = requestAnimationFrame(tick);
    };
    state.snapRaf = requestAnimationFrame(tick);
  }

  // Pointer Events on Orb: Tap (< 6px) -> Toggle Fan | Drag (>= 6px) -> Lift + Roll + Edge Snap
  fabBtn.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    cancelAnimationFrame(state.snapRaf);
    state.pointerDown = true;
    state.draggingOrb = false;
    state.dragStartX = ev.clientX;
    state.dragStartY = ev.clientY;
    state.dragLastX = ev.clientX;
    state.dragLastY = ev.clientY;
    state.velX = 0;
    state.velY = 0;
    state.rollAccumPx = 0;
    fabBtn.classList.add("is-pressed");
    resetIdleTimer();
    try { fabBtn.setPointerCapture(ev.pointerId); } catch {}
  });

  fabBtn.addEventListener("pointermove", (ev) => {
    if (!state.pointerDown) return;
    const totalDist = Math.hypot(ev.clientX - state.dragStartX, ev.clientY - state.dragStartY);
    if (!state.draggingOrb && totalDist >= DRAG_THRESHOLD_PX) {
      state.draggingOrb = true;
      fabBtn.classList.remove("is-pressed");
      fabBtn.classList.add("is-dragging");
      if (state.open) {
        state.open = false;
        root.setAttribute("data-open", "false");
        document.body.classList.remove("gear-dial-open");
        backdrop.hidden = true;
        fanHostEl.hidden = true;
        orbitSvgEl.hidden = true;
        satelliteEl.hidden = true;
        fabBtn.setAttribute("aria-expanded", "false");
      }
    }
    if (!state.draggingOrb) return;

    const dx = ev.clientX - state.dragLastX;
    const dy = ev.clientY - state.dragLastY;
    state.dragLastX = ev.clientX;
    state.dragLastY = ev.clientY;
    state.velX = dx;
    state.velY = dy;

    const { vw, vh } = safeBounds();
    state.posX = Math.max(4, Math.min(vw - FAB_SIZE - 4, state.posX + dx));
    state.posY = Math.max(8, Math.min(vh - FAB_SIZE - 8, state.posY + dy));

    // Real physical wheel-rolling rotation along screen surface (`Δθ = Δs / r`)
    const onRightHalf = state.posX + FAB_SIZE / 2 >= vw / 2;
    const signedArcPx = dx + (onRightHalf ? -dy : dy);
    state.gearDeg += (signedArcPx / (FAB_SIZE * 0.48)) * (180 / Math.PI);
    state.rollAccumPx += Math.hypot(dx, dy);
    if (state.rollAccumPx >= 54) {
      state.rollAccumPx = 0;
      playPenClick(state.hapticEnabled, state.examLocked, 3100);
    }
    syncOrbTransform();
  });

  const finishOrbPointer = (ev) => {
    if (!state.pointerDown) return;
    state.pointerDown = false;
    fabBtn.classList.remove("is-pressed", "is-dragging");
    try { fabBtn.releasePointerCapture(ev.pointerId); } catch {}
    if (state.draggingOrb) {
      state.draggingOrb = false;
      snapOrbToNearestEdge();
    } else {
      setOpen(!state.open);
    }
  };
  fabBtn.addEventListener("pointerup", finishOrbPointer);
  fabBtn.addEventListener("pointercancel", finishOrbPointer);
  dockEl.addEventListener("pointerenter", resetIdleTimer);

  // Orbit Fan interactions: 1-tap puck selection + thumb arc scrubbing + mouse wheel
  fanHostEl.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".gear-slot-btn");
    if (!btn) return;
    resetIdleTimer();
    selectSlotIndex(Number(btn.dataset.slotIdx));
  });

  fanHostEl.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse") return;
    state.fanScrubbing = true;
  });
  fanHostEl.addEventListener("pointermove", (ev) => {
    if (!state.fanScrubbing || !state.open) return;
    const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.(".gear-slot-btn");
    if (hit) selectSlotIndex(Number(hit.dataset.slotIdx));
  });
  window.addEventListener("pointerup", () => { state.fanScrubbing = false; });

  dockEl.addEventListener(
    "wheel",
    (ev) => {
      if (!state.open) return;
      ev.preventDefault();
      resetIdleTimer();
      selectSlotIndex(state.selectedIdx + (ev.deltaY > 0 || ev.deltaX > 0 ? 1 : -1));
    },
    { passive: false }
  );

  backdrop.addEventListener("click", () => setOpen(false));
  satelliteEl.addEventListener("pointerdown", resetIdleTimer);

  document.addEventListener("keydown", (ev) => {
    if (!state.open) return;
    if (ev.key === "Escape") {
      setOpen(false);
      fabBtn.focus();
    } else if (ev.key === "ArrowLeft" || ev.key === "ArrowRight" || ev.key === "ArrowUp" || ev.key === "ArrowDown") {
      if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
      ev.preventDefault();
      const step = ev.key === "ArrowRight" || ev.key === "ArrowDown" ? 1 : -1;
      selectSlotIndex(state.selectedIdx + step);
    }
  });

  window.addEventListener("resize", () => {
    applySavedCoords();
    if (state.open) {
      computeFanGeometry();
      syncActivePanel(false);
    }
  });

  root.addEventListener("ambient-change", (ev) => {
    state.audioActive = Boolean(ev.detail?.active);
    syncJewelState();
  });

  applySavedCoords();
  syncJewelState();
  createBuiltInPanels();
  rebuildFanButtons();
  resetIdleTimer();

  return {
    open(slotId = null) { setOpen(true, slotId); },
    close() { setOpen(false); },
    isLocked() { return state.examLocked; },
    setLocked(locked) {
      state.examLocked = Boolean(locked);
      syncJewelState();
      if (state.examLocked) {
        const bar = root.querySelector("ambient-audio-bar");
        if (bar && typeof bar._switchSource === "function") bar._switchSource("off");
      }
      rebuildFanButtons();
    },
    setActiveRoute(routeId) {
      state.activeRoute = routeId;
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
      rebuildFanButtons();
    },
    getPanel(slotId) {
      return panelMap.get(slotId) || null;
    },
  };
}
