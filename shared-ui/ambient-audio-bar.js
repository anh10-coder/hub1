/**
 * <ambient-audio-bar> Custom Element (DEFAULT OFF — compact 1-tap chips + volume).
 * Zero preloaded tracks! Procedural Rain / Brown Noise, local file, or external URL.
 * NEVER imported by web-exam.
 */

import { ICONS } from "./core.js?v=20261220e";

const CHIPS = [
  { id: "off", label: "Tắt" },
  { id: "rain", label: "Mưa" },
  { id: "brown", label: "Brown" },
  { id: "local", label: "File" },
  { id: "url", label: "Link" },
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
      <div class="audio-bar stack-xs" role="region" aria-label="Âm nền">
        <div class="audio-chip-row" role="group" aria-label="Nguồn âm">
          ${CHIPS.map(
            (c) =>
              `<button type="button" class="audio-chip" data-src="${c.id}" aria-pressed="${c.id === "off"}">${c.label}</button>`
          ).join("")}
        </div>
        <div data-local-box hidden>
          <input id="hub-ambient-file" type="file" accept="audio/*" style="width:100%;font-size:0.76rem;" aria-label="Chọn file âm thanh" />
        </div>
        <form data-url-form hidden class="row" style="gap:4px;flex-wrap:nowrap;">
          <input id="hub-ambient-url" class="input" type="url" placeholder="https://..." style="min-height:32px;padding:2px 8px;font-size:0.78rem;flex:1;" aria-label="Link stream" />
          <button type="submit" class="btn btn-primary" style="min-height:32px;padding:0 10px;font-size:0.78rem;">Phát</button>
        </form>
        <div class="row" style="gap:8px;flex-wrap:nowrap;width:100%;">
          <span class="text-muted" style="display:inline-flex;">${ICONS.audio}</span>
          <input id="hub-ambient-vol" type="range" min="0" max="1" step="0.05" value="${this._volume}" aria-label="Âm lượng" style="flex:1;height:28px;" />
        </div>
        <p data-audio-status class="text-muted" style="font-size:0.72rem;" hidden></p>
      </div>
    `;

    this._chips = Array.from(this.querySelectorAll("[data-src]"));
    this._vol = this.querySelector("#hub-ambient-vol");
    this._localBox = this.querySelector("[data-local-box]");
    this._fileInput = this.querySelector("#hub-ambient-file");
    this._urlForm = this.querySelector("[data-url-form]");
    this._urlInput = this.querySelector("#hub-ambient-url");
    this._statusEl = this.querySelector("[data-audio-status]");

    this._chips.forEach((btn) => {
      btn.addEventListener("click", () => this._switchSource(btn.dataset.src));
    });
    this._vol.addEventListener("input", () => this._setVolume(Number(this._vol.value)));
    this._fileInput.addEventListener("change", () => {
      const f = this._fileInput.files?.[0];
      if (f) this._playLocalFile(f);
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

  _syncChips(id) {
    this._chips?.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.src === id)));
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
      this._setStatus("Không hỗ trợ Web Audio.");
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

    src.connect(filter).connect(gain).connect(this._audioCtx.destination);
    src.start();

    this._noiseNode = src;
    this._gainNode = gain;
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
    this._setStatus(file.name.slice(0, 32));
    audio.play().then(() => this._emitState(true)).catch(() => {
      this._setStatus("Lỗi đọc file.");
      this._emitState(false);
    });
  }

  _playExternalUrl(rawUrl) {
    if (!/^https?:\/\//i.test(rawUrl)) {
      this._setStatus("Cần http:// hoặc https://");
      return;
    }
    this._stopAll();
    const audio = new Audio(rawUrl);
    audio.loop = true;
    audio.crossOrigin = "anonymous";
    audio.volume = this._volume;
    this._mediaEl = audio;
    this._activeId = "url";
    audio.play().then(() => this._emitState(true)).catch(() => {
      this._setStatus("Không phát được link.");
      this._emitState(false);
    });
  }

  _switchSource(id) {
    this._stopAll();
    this._activeId = id;
    this._syncChips(id);
    this._localBox.hidden = id !== "local";
    this._urlForm.hidden = id !== "url";
    this._setStatus("");

    if (id === "off") {
      this._emitState(false);
    } else if (id === "rain" || id === "brown") {
      this._startProcedural(id);
    } else if (id === "local") {
      this._emitState(false);
      if (this._fileInput.files?.[0]) this._playLocalFile(this._fileInput.files[0]);
    } else {
      this._emitState(false);
    }
  }
}

if (!customElements.get("ambient-audio-bar")) {
  customElements.define("ambient-audio-bar", AmbientAudioBar);
}
