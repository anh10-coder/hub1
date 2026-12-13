/**
 * Lightweight Motion (WAAPI mini build) wrapper with prefers-reduced-motion guard.
 * NEVER imported by web-exam to keep live exam room lightweight on low-end phones.
 *
 * Source: https://motion.dev/docs/animate
 */

const MOTION_MINI_CDN = "https://cdn.jsdelivr.net/npm/motion@12/mini/+esm";

let motionModulePromise = null;

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

async function getAnimate() {
  if (prefersReducedMotion()) return null;
  if (!motionModulePromise) {
    motionModulePromise = import(MOTION_MINI_CDN)
      .then((mod) => mod.animate || null)
      .catch(() => null);
  }
  return motionModulePromise;
}

export async function animateReveal(el, delay = 0) {
  if (!el || prefersReducedMotion()) return;
  const animate = await getAnimate();
  if (!animate) return;
  animate(
    el,
    { opacity: [0, 1], transform: ["translateY(8px)", "translateY(0px)"] },
    { duration: 0.24, delay, easing: [0.22, 1, 0.36, 1] }
  );
}

export async function animateCardFlip(el) {
  if (!el || prefersReducedMotion()) return;
  const animate = await getAnimate();
  if (!animate) return;
  animate(
    el,
    { opacity: [0.35, 1], transform: ["translateX(10px)", "translateX(0px)"] },
    { duration: 0.2, easing: [0.22, 1, 0.36, 1] }
  );
}
