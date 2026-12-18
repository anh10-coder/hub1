/**
 * HUB v2 Studio 2FA Lock Gate (Single-Shell Router compatible).
 * Strictly NEVER preloads authoring workspace code or data until backend confirms
 * an authenticated HttpOnly 2FA session (`GET /api/studio/auth/session` or `POST /login`).
 */

import { ICONS, apiFetch, initSplash } from "../shared-ui/core.js";
import { mountGearDial } from "../shared-ui/gear-dial.js";
import { animateSpringTap } from "../shared-ui/motion.js";
import { navigateTo, registerShell } from "../shared-ui/shell-router.js";

export async function mountView({ gearDial } = {}) {
  let disposed = false;
  gearDial?.setContextSlots?.([]);
  gearDial?.setLocked?.(false);

  const lockScreen = document.getElementById("studio-lock-screen");
  const lockAlert = document.getElementById("lock-alert");
  const lockForm = document.getElementById("studio-2fa-form");
  const passwordInput = document.getElementById("lock-password");
  const totpInput = document.getElementById("lock-totp");
  const submitBtn = document.getElementById("lock-submit-btn");
  const workspaceHost = document.getElementById("studio-workspace");
  const lockBadge = document.getElementById("lock-badge");
  if (lockBadge) lockBadge.innerHTML = `${ICONS.lock}<span>Studio Owner 2FA</span>`;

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
    totpInput.value = "";
    showLockError("");
  }

  async function unlockWorkspace(expiresAt) {
    if (disposed) return;
    lockScreen.hidden = true;
    workspaceHost.hidden = false;
    const mod = await import("./studio-workspace.js");
    if (disposed) return;
    await mod.mountStudioWorkspace(workspaceHost, {
      expiresAt,
      onLogout: async () => {
        try { await apiFetch("/api/studio/auth/logout", { method: "POST" }); } catch {}
        showLockScreen();
      },
    });
  }

  totpInput?.addEventListener("input", () => {
    totpInput.value = totpInput.value.replace(/\D/g, "").slice(0, 6);
    showLockError("");
  });
  passwordInput?.addEventListener("input", () => showLockError(""));

  lockForm?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    showLockError("");
    const password = passwordInput.value;
    const totpCode = totpInput.value.trim();
    if (!password || totpCode.length !== 6) {
      showLockError("Vui lòng nhập đầy đủ Mật khẩu chủ và mã TOTP gồm đúng 6 chữ số.");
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
      }
    } catch (err) {
      showLockError(err.message || "Sai mật khẩu chủ hoặc mã TOTP 6 số.");
      totpInput.value = "";
      totpInput.focus();
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Xác thực 2 lớp & Mở khóa";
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

if (typeof window !== "undefined" && window.location.pathname.includes("/web-studio/")) {
  const gearDial = mountGearDial({ active: "studio", onSpringTap: animateSpringTap });
  initSplash();
  mountView({ gearDial, navigate: navigateTo }).then((unmount) => {
    registerShell({ routeKey: "studio", gearDial, unmount });
  });
}
