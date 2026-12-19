/**
 * Lightweight Motion (WAAPI mini build) wrapper with prefers-reduced-motion
 * AND `data-theme="focus"` guards (GPU-only transform/opacity, < 300ms).
 * NEVER imported by web-exam to keep live exam room lightweight on low-end phones.
 *
 * Source: https://motion.dev/docs/animate
 */

const MOTION_MINI_CDN = "https://cdn.jsdelivr.net/npm/motion@12/mini/+esm";

let motionModulePromise = null;

function isMotionDisabled() {
  if (typeof window === "undefined") return true;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
  return document.documentElement.getAttribute("data-theme") === "focus";
}

async function getAnimate() {
  if (isMotionDisabled()) return null;
  if (!motionModulePromise) {
    motionModulePromise = import(MOTION_MINI_CDN)
      .then((mod) => mod.animate || null)
      .catch(() => null);
  }
  return motionModulePromise;
}

export async function animateReveal(el, delay = 0) {
  if (!el || isMotionDisabled()) return;
  const animate = await getAnimate();
  if (!animate) return;
  animate(
    el,
    { opacity: [0, 1], transform: ["translateY(8px)", "translateY(0px)"] },
    { duration: 0.22, delay, easing: [0.22, 1, 0.36, 1] }
  );
}

export async function animateStagger(elements, step = 0.04) {
  if (!elements?.length || isMotionDisabled()) return;
  const animate = await getAnimate();
  if (!animate) return;
  Array.from(elements).forEach((el, idx) => {
    animate(
      el,
      { opacity: [0, 1], transform: ["translateY(10px)", "translateY(0px)"] },
      { duration: 0.22, delay: Math.min(idx * step, 0.24), easing: [0.22, 1, 0.36, 1] }
    );
  });
}

export async function animateSpringTap(el) {
  if (!el || isMotionDisabled()) return;
  const animate = await getAnimate();
  if (!animate) return;
  animate(
    el,
    { transform: ["scale(0.97)", "scale(1)"] },
    { duration: 0.18, easing: [0.22, 1, 0.36, 1] }
  );
}

export async function animateCardFlip(el, direction = 1) {
  if (!el || isMotionDisabled()) return;
  const animate = await getAnimate();
  if (!animate) return;
  const startX = direction >= 0 ? 12 : -12;
  animate(
    el,
    { opacity: [0.35, 1], transform: [`translateX(${startX}px)`, "translateX(0px)"] },
    { duration: 0.2, easing: [0.22, 1, 0.36, 1] }
  );
}

export async function animatePopover(el) {
  if (!el || isMotionDisabled()) return;
  const animate = await getAnimate();
  if (!animate) return;
  animate(
    el,
    { opacity: [0, 1], transform: ["translateY(-4px) scale(0.97)", "translateY(0px) scale(1)"] },
    { duration: 0.16, easing: [0.22, 1, 0.36, 1] }
  );
}

export async function animateDebtClear(el) {
  if (!el || isMotionDisabled()) return;
  const animate = await getAnimate();
  if (!animate) return;
  animate(
    el,
    { opacity: [0.8, 1], transform: ["scale(0.96)", "scale(1.02)", "scale(1)"] },
    { duration: 0.24, easing: [0.22, 1, 0.36, 1] }
  );
}

export function animateCountUp(el, to) {
  if (!el) return;
  const target = Math.max(0, Math.round(Number(to) || 0));
  if (isMotionDisabled() || target === 0) {
    el.textContent = String(target);
    return;
  }
  const duration = 280;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = String(Math.round(target * eased));
    if (t < 1) requestAnimationFrame(step);
    else el.textContent = String(target);
  };
  requestAnimationFrame(step);
}

/**
 * 6B: Lightweight Click Spark / Debt-clear burst (6–8 GPU particles, 280ms).
 * Respects prefers-reduced-motion and data-theme="focus".
 */
export function triggerClickSpark(targetEl, color = "var(--ok)") {
  if (!targetEl || isMotionDisabled()) return;
  const rect = targetEl.getBoundingClientRect?.();
  if (!rect || (rect.width === 0 && rect.height === 0)) return;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const count = 7;

  for (let i = 0; i < count; i++) {
    const dot = document.createElement("span");
    dot.className = "hub-spark";
    dot.style.left = `${cx - 3}px`;
    dot.style.top = `${cy - 3}px`;
    dot.style.background = i % 2 === 0 ? color : "var(--highlight)";
    document.body.appendChild(dot);

    const angle = (Math.PI * 2 * i) / count + (i % 2 ? 0.2 : -0.15);
    const dist = 22 + (i % 3) * 10;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;

    if (typeof dot.animate === "function") {
      dot.animate(
        [
          { transform: "translate3d(0,0,0) scale(1)", opacity: 1 },
          { transform: `translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0) scale(0.25)`, opacity: 0 },
        ],
        { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
      ).onfinish = () => dot.remove();
    } else {
      dot.remove();
    }
  }
}
