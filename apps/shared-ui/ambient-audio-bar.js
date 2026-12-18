/**
 * <ambient-audio-bar> Custom Element (DEFAULT OFF — never autoplays).
 * Zero preloaded tracks! Supports:
 * - Procedural Web Audio API focus sounds (Rain / Brown Noise)
 * - User's local audio file via URL.createObjectURL(file)
 * - User's external stream URL (http/https)
 * NEVER imported by web-exam.
 */

import { ICONS } from "./core.js";

const SOURCES = [
  { id: "off", label: "Tắt âm thanh", kind: "off" },
  { id: "rain", label: "Tiếng mưa dịu (Web Audio)", kind: "rain" },
  { id: "brown", label: "Brown Noise tập trung", kind: "brown" },
  { id: "local", label: "Chọn file nhạc trên máy...", kind: "local" },
  { id: "url", label: "Dán link stream ngoài...", kind: "url" },
];

class AmbientAudioBar extends HTMLElement {
  constructor() {
    super();
    this._audioCtx = null;
    this._noiseNode = null;
    this._gainNode = null;
    this._mediaEl = null;
    this._objectUrl = null;
    this._activeId = "off";
    this._volume = 0.25;
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="audio-bar stack-sm" role="region" aria-label="Âm thanh nền tùy chọn">
        <div class="row-between" style="width: 100%; gap: 8px;">
          <span style="display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:0.85rem;">
            ${ICONS.audio}<span>Nhạc nền</span>
          </span>
          <button type="button" class="btn btn-ghost" data-audio-toggle style="min-height:36px;padding:0 10px;font-size:0.8125rem;">
            Đang tắt
          </button>
        </div>
        <label class="sr-only" for="hub-ambient-select">Chọn nguồn âm thanh nền</label>
        <select id="hub-ambient-select" class="select" style="width: 100%;">
          ${SOURCES.map((s) => `<option value="${s.id}">${s.label}</option>`).join("")}
        </select>
        <div data-local-box hidden style="width: 100%;">
          <label class="sr-only" for="hub-ambient-file">Chọn file nhạc từ máy</label>
          <input id="hub-ambient-file" type="file" accept="audio/*" style="width: 100%; font-size: 0.8rem;" />
        </div>
        <form data-url-form hidden class="row" style="width: 100%; gap: 6px; flex-wrap: nowrap;">
          <label class="sr-only" for="hub-ambient-url">Link stream audio</label>
          <input id="hub-ambient-url" class="input" type="url" placeholder="https://... (mp3/ogg/stream)" style="min-height: 36px; font-size: 0.8rem; flex: 1;" />
          <button type="submit" class="btn btn-primary" style="min-height: 36px; padding: 0 12px; font-size: 0.8rem;">Phát</button>
        </form>
        <div class="row-between" style="width: 100%; gap: 8px;">
          <label for="hub-ambient-vol" class="text-muted" style="font-size: 0.78rem;">Âm lượng</label>
          <input id="hub-ambient-vol" type="range" min="0" max="1" step="0.05" value="${this._volume}" aria-label="Âm lượng âm thanh nền" style="flex: 1;" />
        </div>
        <p data-audio-status class="text-muted" style="font-size: 0.75rem;" hidden></p>
      </div>
    `;

    this._select = this.querySelector("#hub-ambient-select");
    this._vol = this.querySelector("#hub-ambient-vol");
    this._btn = this.querySelector("[data-audio-toggle]");
    this._localBox = this.querySelector("[data-local-box]");
    this._fileInput = this.querySelector("#hub-ambient-file");
    this._urlForm = this.querySelector("[data-url-form]");
    this._urlInput = this.querySelector("#hub-ambient-url");
    this._statusEl = this.querySelector("[data-audio-status]");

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
    this._fileInput.addEventListener("change", () => {
      const file = this._fileInput.files?.[0];
      if (!file) return;
      this._playLocalFile(file);
    });
    this._urlForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      this._playExternalUrl(this._urlInput.value.trim());
    });
  }

  disconnectedCallback() {
    this._stopAll();
  }

  _setStatus(msg) {
    this._statusEl.hidden = !msg;
    this._statusEl.textContent = msg || "";
  }

  _emitState(active) {
    this.dispatchEvent(new CustomEvent("ambient-change", { bubbles: true, detail: { active } }));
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
    if (this._objectUrl) {
      URL.revokeObjectURL(this._objectUrl);
      this._objectUrl = null;
    }
  }

  _setVolume(vol) {
    this._volume = Math.max(0, Math.min(1, vol));
    if (this._gainNode) this._gainNode.gain.value = this._volume * 0.45;
    if (this._mediaEl) this._mediaEl.volume = this._volume;
  }

  _startProcedural(kind) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      this._setStatus("Trình duyệt không hỗ trợ Web Audio API.");
      return;
    }
    if (!this._audioCtx) this._audioCtx = new AudioCtx();
    if (this._audioCtx.state === "suspended") this._audioCtx.resume();

    const sampleRate = this._audioCtx.sampleRate;
    const length = sampleRate * 4;
    const buffer = this._audioCtx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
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
    this._btn.textContent = "Tắt âm";
    this._setStatus(kind === "rain" ? "Đang phát tiếng mưa (Web Audio)." : "Đang phát Brown Noise.");
    this._emitState(true);
  }

  _playLocalFile(file) {
    this._stopAll();
    const objUrl = URL.createObjectURL(file);
    this._objectUrl = objUrl;
    const audio = new Audio(objUrl);
    audio.loop = true;
    audio.volume = this._volume;
    this._mediaEl = audio;
    this._activeId = "local";
    this._btn.textContent = "Tắt âm";
    this._setStatus(`Đang phát file: ${file.name}`);
    audio.play().then(() => this._emitState(true)).catch(() => {
      this._setStatus("Không phát được file âm thanh này.");
      this._emitState(false);
    });
  }

  _playExternalUrl(rawUrl) {
    if (!/^https?:\/\//i.test(rawUrl)) {
      this._setStatus("Link stream phải bắt đầu bằng http:// hoặc https://");
      return;
    }
    this._stopAll();
    const audio = new Audio(rawUrl);
    audio.loop = true;
    audio.crossOrigin = "anonymous";
    audio.volume = this._volume;
    this._mediaEl = audio;
    this._activeId = "url";
    this._btn.textContent = "Tắt âm";
    this._setStatus("Đang kết nối stream ngoài...");
    audio.play().then(() => {
      this._setStatus("Đang phát stream ngoài.");
      this._emitState(true);
    }).catch(() => {
      this._setStatus("Không phát được link này (CORS hoặc định dạng không hỗ trợ).");
      this._emitState(false);
    });
  }

  _switchSource(id) {
    this._stopAll();
    this._activeId = id;
    this._localBox.hidden = id !== "local";
    this._urlForm.hidden = id !== "url";
    this._setStatus("");

    if (id === "off") {
      this._btn.textContent = "Đang tắt";
      this._emitState(false);
      return;
    }
    if (id === "rain" || id === "brown") {
      this._startProcedural(id);
      return;
    }
    if (id === "local") {
      this._btn.textContent = "Đang chờ file";
      this._emitState(false);
      if (this._fileInput.files?.[0]) this._playLocalFile(this._fileInput.files[0]);
      return;
    }
    if (id === "url") {
      this._btn.textContent = "Đang chờ link";
      this._emitState(false);
    }
  }
}

if (!customElements.get("ambient-audio-bar")) {
  customElements.define("ambient-audio-bar", AmbientAudioBar);
}
