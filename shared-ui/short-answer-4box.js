/**
 * THPT Quốc Gia 4-Box Short Answer Input Component (`[ ] [ ] [ ] [ ]`).
 * Pure DOM, zero external dependencies, shared by web-study & web-exam.
 *
 * Rules (Bộ GD&ĐT THPT 2025+):
 * - Maximum 4 characters (1 character per square cell), JetBrains Mono `tabular-nums`.
 * - Allowed characters: digits `0-9`, minus `-` (ONLY cell 0), decimal `,` or `.`
 *   (max 1 decimal separator, NEVER in cell 0, NEVER in cell 3/last, NEVER immediately after `-`).
 * - Normalized display uses `,` consistently; matches backend `normalize_short_answer()`.
 * - Auto-advance on typing, Backspace deletes & steps back, ArrowLeft/ArrowRight navigation,
 *   and Paste automatically sanitizes & distributes up to 4 valid characters across the 4 boxes.
 */

function sanitizeSequence(rawText) {
  const cleaned = String(rawText ?? "")
    .replace(/[\u2212\u2013]/g, "-")
    .replace(/\s+/g, "");
  const out = [];
  let hasDecimal = false;

  for (const ch of cleaned) {
    if (out.length >= 4) break;
    if (ch >= "0" && ch <= "9") {
      out.push(ch);
    } else if (ch === "-" && out.length === 0) {
      out.push("-");
    } else if ((ch === "," || ch === ".") && !hasDecimal) {
      const idx = out.length;
      if (idx >= 1 && idx <= 2 && !(idx === 1 && out[0] === "-")) {
        out.push(",");
        hasDecimal = true;
      }
    }
  }
  return out;
}

function isValidCellChar(chars, index, rawChar) {
  const ch = rawChar === "\u2212" || rawChar === "\u2013" ? "-" : rawChar === "." ? "," : rawChar;
  if (ch >= "0" && ch <= "9") return ch;
  if (ch === "-") {
    if (index !== 0) return null;
    if (chars[1] === ",") return null;
    return "-";
  }
  if (ch === ",") {
    if (index < 1 || index > 2) return null;
    if (index === 1 && chars[0] === "-") return null;
    const hasOtherDecimal = chars.some((c, i) => i !== index && c === ",");
    if (hasOtherDecimal) return null;
    return ",";
  }
  return null;
}

export function mountShortAnswer4Box(
  container,
  { value = "", disabled = false, unit = "", onChange = null, onEnter = null } = {}
) {
  if (!container) return null;
  const initial = sanitizeSequence(value);
  const chars = [initial[0] || "", initial[1] || "", initial[2] || "", initial[3] || ""];

  container.innerHTML = `
    <div class="thpt-4box-wrap stack-sm">
      <div class="row-between">
        <span style="font-weight: 600; font-size: 0.92rem;">
          Phiếu trả lời ngắn (tối đa 4 ô)${unit ? ` · ${unit}` : ""}
        </span>
        <span class="text-muted mono" style="font-size: 0.78rem;">0-9 · dấu - (ô 1) · dấu ,</span>
      </div>
      <div class="thpt-4box-row" role="group" aria-label="4 ô trả lời ngắn chuẩn THPT">
        ${[0, 1, 2, 3]
          .map(
            (i) =>
              `<input type="text" class="thpt-box mono" data-box-idx="${i}" inputmode="decimal" maxlength="1" autocomplete="off" spellcheck="false" aria-label="Ô ${i + 1} trên 4" value="${chars[i]}" ${disabled ? "disabled" : ""} />`
          )
          .join("")}
      </div>
    </div>
  `;

  const rowEl = container.querySelector(".thpt-4box-row");
  const inputs = Array.from(container.querySelectorAll(".thpt-box"));

  function pulseBox(inp) {
    if (!inp) return;
    inp.classList.remove("is-pop");
    void inp.offsetWidth;
    inp.classList.add("is-pop");
  }

  function shakeRow() {
    if (!rowEl) return;
    rowEl.classList.remove("is-shake");
    void rowEl.offsetWidth;
    rowEl.classList.add("is-shake");
  }

  function getValue() {
    return chars.join("");
  }

  function syncDom() {
    inputs.forEach((inp, i) => {
      inp.value = chars[i];
      inp.classList.toggle("is-filled", Boolean(chars[i]));
    });
  }

  function emitChange() {
    syncDom();
    if (typeof onChange === "function") onChange(getValue());
  }

  function applyPasted(text) {
    const seq = sanitizeSequence(text);
    for (let i = 0; i < 4; i++) chars[i] = seq[i] || "";
    emitChange();
    if (seq.length) pulseBox(inputs[Math.min(seq.length - 1, 3)]);
    else shakeRow();
    const nextFocus = Math.min(seq.length, 3);
    inputs[nextFocus]?.focus();
  }

  inputs.forEach((inp, idx) => {
    inp.addEventListener("focus", () => inp.select());

    inp.addEventListener("input", () => {
      const raw = inp.value;
      if (!raw) {
        chars[idx] = "";
        emitChange();
        return;
      }
      if (raw.length > 1) {
        applyPasted(raw);
        return;
      }
      const valid = isValidCellChar(chars, idx, raw);
      if (!valid) {
        inp.value = chars[idx];
        shakeRow();
        return;
      }
      chars[idx] = valid;
      emitChange();
      pulseBox(inp);
      if (idx < 3) inputs[idx + 1].focus();
    });

    inp.addEventListener("keydown", (ev) => {
      if (ev.key === "Backspace") {
        ev.preventDefault();
        if (chars[idx]) {
          chars[idx] = "";
          emitChange();
        } else if (idx > 0) {
          chars[idx - 1] = "";
          emitChange();
          inputs[idx - 1].focus();
        }
      } else if (ev.key === "ArrowLeft" && idx > 0) {
        ev.preventDefault();
        inputs[idx - 1].focus();
      } else if (ev.key === "ArrowRight" && idx < 3) {
        ev.preventDefault();
        inputs[idx + 1].focus();
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (typeof onEnter === "function") onEnter(getValue());
      }
    });

    inp.addEventListener("paste", (ev) => {
      ev.preventDefault();
      const text = ev.clipboardData?.getData("text") || "";
      applyPasted(text);
    });
  });

  syncDom();
  return {
    getValue,
    setValue(v) {
      const seq = sanitizeSequence(v);
      for (let i = 0; i < 4; i++) chars[i] = seq[i] || "";
      syncDom();
    },
    focus() { inputs[0]?.focus(); },
  };
}
