/**
 * <ambient-audio-bar> Custom Element (DEFAULT OFF — never autoplays).
 * Streams ambient tracks from Supabase bucket `ambient-media` OR generates Rain / Brown Noise
 * procedurally via Web Audio API. NEVER imported by web-exam.
 */

import { STORAGE_CDN_URL } from "./config.js";
import { ICONS } from "./core.js";

const SOURCES = [
  { id: "off", label: "Tắt âm thanh", kind: "off" },
  { id: "rain", label: "Tiếng mưa dịu (Web Audio)", kind: "rain" },
  { id: "brown", label: "Brown Noise tập trung", kind: "brown" },
  { id: "cdn-lofi", label: "Lofi Study (ambient-media)", kind: "cdn", key: "music/lofi-study.mp3" },
  { id: "cdn-storm", label: "Sóng biển (ambient-media)", kind: "cdn", key: "videos/sea-storm.mp4" },
];

class AmbientAudioBar extends HTMLElement {
  constructor() {
    super();
    this._audioCtx = null;
    this._noiseNode = null;
    this._gainNode = null;
    this._mediaEl = null;
    this._activeId = "off";
    this._volume = 0.25;
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="audio-bar" role="region" aria-label="Âm thanh nền ôn tập">
        <span style="display:inline-flex;align-items:center;gap:6px;font-weight:600;">
          ${ICONS.audio}<span>Nền</span>
        </span>
        <label class="sr-only" for="hub-ambient-select">Chọn nguồn âm thanh nền</label>
        <select id="hub-ambient-select" class="select">
          ${SOURCES.map((s) => `<option value="${s.id}">${s.label}</option>`).join("")}
        </select>
        <label class="sr-only" for="hub-ambient-vol">Âm lượng</label>
        <input id="hub-ambient-vol" type="range" min="0" max="1" step="0.05" value="${this._volume}" aria-label="Âm lượng âm thanh nền" />
        <button type="button" class="btn btn-ghost" data-audio-toggle style="min-height:36px;padding:0 10px;font-size:0.8125rem;">
          Đang tắt
        </button>
      </div>
    `;

    this._select = this.querySelector("#hub-ambient-select");
    this._vol = this.querySelector("#hub-ambient-vol");
    this._btn = this.querySelector("[data-audio-toggle]");

    this._select.addEventListener("change", () => this._switchSource(this._select.value));
    this._vol.addEventListener("input", () => this._setVolume(Number(this._vol.value)));
    this._btn.addEventListener("click", () => {
      if (this._activeId === "off") {
        this._select.value = "brown";
        this._switchSource("brown");
      } else {
        this._select.value = "off";
        this._switchSource("off");
      }
    });
  }

  disconnectedCallback() {
    this._stopAll();
  }

  _stopAll() {
    if (this._noiseNode) {
      try { this._noiseNode.stop(); } catch {}
      this._noiseNode.disconnect();
      this._noiseNode = null;
    }
    if (this._mediaEl) {
      this._mediaEl.pause();
      this._mediaEl.src = "";
      this._mediaEl = null;
    }
  }

  _setVolume(vol) {
    this._volume = Math.max(0, Math.min(1, vol));
    if (this._gainNode) this._gainNode.gain.value = this._volume * 0.45;
    if (this._mediaEl) this._mediaEl.volume = this._volume;
  }

  _startProcedural(kind) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this._audioCtx) this._audioCtx = new AudioCtx();
    if (this._audioCtx.state === "suspended") this._audioCtx.resume();

    const sampleRate = this._audioCtx.sampleRate;
    const length = sampleRate * 4;
    const buffer = this._audioCtx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Brown noise integration (warm low-end) vs softer rain spectrum
      lastOut = (lastOut + (kind === "brown" ? 0.02 : 0.06) * white) / (kind === "brown" ? 1.02 : 1.06);
      data[i] = lastOut * (kind === "brown" ? 3.2 : 1.8);
    }

    const src = this._audioCtx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this._audioCtx.createBiquadFilter();
    filter.type = kind === "rain" ? "bandpass" : "lowpass";
    filter.frequency.value = kind === "rain" ? 950 : 320;
    if (kind === "rain") filter.Q.value = 0.55;

    const gain = this._audioCtx.createGain();
    gain.gain.value = this._volume * 0.45;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._audioCtx.destination);
    src.start();

    this._noiseNode = src;
    this._gainNode = gain;
  }

  _startCdn(key) {
    const url = `${STORAGE_CDN_URL}/ambient-media/${key}`;
    const audio = new Audio(url);
    audio.loop = true;
    audio.crossOrigin = "anonymous";
    audio.volume = this._volume;
    audio.play().catch(() => {
      this._btn.textContent = "Chưa có file CDN";
    });
    this._mediaEl = audio;
  }

  _switchSource(id) {
    this._stopAll();
    this._activeId = id;
    const chosen = SOURCES.find((s) => s.id === id) || SOURCES[0];
    if (chosen.kind === "off") {
      this._btn.textContent = "Đang tắt";
      return;
    }
    this._btn.textContent = "Tắt âm";
    if (chosen.kind === "rain" || chosen.kind === "brown") {
      this._startProcedural(chosen.kind);
    } else if (chosen.kind === "cdn") {
      this._startCdn(chosen.key);
    }
  }
}

if (!customElements.get("ambient-audio-bar")) {
  customElements.define("ambient-audio-bar", AmbientAudioBar);
}
