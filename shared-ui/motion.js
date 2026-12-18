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
