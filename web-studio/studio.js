/**
 * HUB v2 Studio 2FA Lock Gate (Single-Shell Router compatible).
 * Strictly NEVER preloads authoring workspace code or data until backend confirms
 * an authenticated HttpOnly 2FA session (`GET /api/studio/auth/session` or `POST /login`).
 */

import { ICONS, apiFetch, initSplash } from "../shared-ui/core.js?v=20261220e";
import { mountGearDial } from "../shared-ui/gear-dial.js?v=20261220e";
import { animateSpringTap } from "../shared-ui/motion.js?v=20261220e";
import { navigateTo, registerShell } from "../shared-ui/shell-router.js?v=20261220e";

export async function mountView({ gearDial } = {}) {
  let disposed = false;
  gearDial?.setContextSlots?.([]);
  gearDial?.setLocked?.(false);

  const lockScreen = document.getElementById("studio-lock-screen");
  const lockAlert = document.getElementById("lock-alert");
  const lockForm = document.getElementById("studio-2fa-form");
  const passwordInput = document.getElementById("lock-password");
  const totpInput = document.getElementById("lock-totp");
  const otpGroup = document.getElementById("lock-totp-group");
  const otpBoxes = Array.from(otpGroup?.querySelectorAll(".otp-box") || []);
  const submitBtn = document.getElementById("lock-submit-btn");
  const workspaceHost = document.getElementById("studio-workspace");
  const lockBadge = document.getElementById("lock-badge");
  if (lockBadge) lockBadge.innerHTML = `${ICONS.lock}<span>2FA</span>`;

  function syncOtpHidden() {
    if (!totpInput) return;
    totpInput.value = otpBoxes.map((b) => b.value).join("");
    otpBoxes.forEach((b) => b.classList.toggle("is-filled", Boolean(b.value)));
  }

  function clearOtpBoxes() {
    otpBoxes.forEach((b) => { b.value = ""; b.classList.remove("is-filled"); });
    if (totpInput) totpInput.value = "";
  }

  function shakeOtpGroup() {
    if (!otpGroup) return;
    otpGroup.classList.remove("is-shake");
    void otpGroup.offsetWidth;
    otpGroup.classList.add("is-shake");
  }

  function applyOtpPaste(rawText) {
    const digits = String(rawText || "").replace(/\D/g, "").slice(0, 6);
    otpBoxes.forEach((b, i) => { b.value = digits[i] || ""; });
    syncOtpHidden();
    const nextIdx = Math.min(digits.length, 5);
    otpBoxes[nextIdx]?.focus();
  }

  function showLockError(msg) {
    if (!lockAlert) return;
    lockAlert.hidden = !msg;
    lockAlert.textContent = msg || "";
  }

  function showLockScreen() {
    if (disposed) return;
    workspaceHost.hidden = true;
    workspaceHost.innerHTML = "";
    lockScreen.hidden = false;
    passwordInput.value = "";
    clearOtpBoxes();
    showLockError("");
  }

  async function unlockWorkspace(expiresAt) {
    if (disposed) return;
    try {
      const mod = await import("./studio-workspace.js?v=20261220e");
      if (disposed) return;
      lockScreen.hidden = true;
      workspaceHost.hidden = false;
      await mod.mountStudioWorkspace(workspaceHost, {
        expiresAt,
        onLogout: async () => {
          try { await apiFetch("/api/studio/auth/logout", { method: "POST" }); } catch {}
          showLockScreen();
        },
      });
    } catch (err) {
      workspaceHost.hidden = true;
      workspaceHost.innerHTML = "";
      lockScreen.hidden = false;
      showLockError(`Không mở được giao diện Studio: ${err.message || err}`);
    }
  }

  otpBoxes.forEach((box, idx) => {
    box.addEventListener("focus", () => box.select());
    box.addEventListener("input", () => {
      const raw = box.value;
      if (raw.length > 1) {
        applyOtpPaste(raw);
        showLockError("");
        return;
      }
      const digit = raw.replace(/\D/g, "");
      if (!digit && raw) {
        box.value = "";
        shakeOtpGroup();
        return;
      }
      box.value = digit;
      syncOtpHidden();
      showLockError("");
      if (digit) {
        box.classList.remove("is-pop");
        void box.offsetWidth;
        box.classList.add("is-pop");
        if (idx < 5) otpBoxes[idx + 1].focus();
      }
    });
    box.addEventListener("keydown", (ev) => {
      if (ev.key === "Backspace") {
        ev.preventDefault();
        if (box.value) {
          box.value = "";
          syncOtpHidden();
        } else if (idx > 0) {
          otpBoxes[idx - 1].value = "";
          syncOtpHidden();
          otpBoxes[idx - 1].focus();
        }
      } else if (ev.key === "ArrowLeft" && idx > 0) {
        ev.preventDefault();
        otpBoxes[idx - 1].focus();
      } else if (ev.key === "ArrowRight" && idx < 5) {
        ev.preventDefault();
        otpBoxes[idx + 1].focus();
      }
    });
    box.addEventListener("paste", (ev) => {
      ev.preventDefault();
      applyOtpPaste(ev.clipboardData?.getData("text") || "");
      showLockError("");
    });
  });
  passwordInput?.addEventListener("input", () => showLockError(""));

  lockForm?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    showLockError("");
    syncOtpHidden();
    const password = passwordInput.value;
    const totpCode = totpInput.value.trim();
    if (!password || totpCode.length !== 6) {
      showLockError("Vui lòng nhập đầy đủ Mật khẩu chủ và mã TOTP gồm đúng 6 chữ số.");
      if (totpCode.length !== 6) shakeOtpGroup();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Đang xác thực 2FA...";
    try {
      const res = await apiFetch("/api/studio/auth/login", {
        method: "POST",
        body: JSON.stringify({ password, totp_code: totpCode }),
      });
      if (res?.authenticated) {
        await unlockWorkspace(res.expires_at);
      } else {
        showLockError("Xác thực không thành công.");
        shakeOtpGroup();
      }
    } catch (err) {
      showLockError(err.message || "Sai mật khẩu chủ hoặc mã TOTP 6 số.");
      shakeOtpGroup();
      clearOtpBoxes();
      otpBoxes[0]?.focus();
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Mở khóa";
    }
  });

  try {
    const session = await apiFetch("/api/studio/auth/session");
    if (session?.authenticated) {
      await unlockWorkspace(session.expires_at);
    } else {
      showLockScreen();
    }
  } catch {
    showLockScreen();
  }

  return () => {
    disposed = true;
    if (workspaceHost) workspaceHost.innerHTML = "";
  };
}

if (typeof window !== "undefined" && !window.__HUB_SHELL_ACTIVE__ && window.location.pathname.includes("/web-studio/")) {
  window.__HUB_SHELL_ACTIVE__ = true;
  const gearDial = mountGearDial({ active: "studio", onSpringTap: animateSpringTap });
  initSplash();
  mountView({ gearDial, navigate: navigateTo }).then((unmount) => {
    registerShell({ routeKey: "studio", gearDial, unmount });
  });
}
