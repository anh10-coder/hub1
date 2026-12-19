/**
 * GSAP Core ESM Motion Engine for HUB v2 (GPU transform/autoAlpha only, < 320ms).
 * Respects `prefers-reduced-motion` AND `data-theme="focus"`.
 * NEVER imported by `web-exam` so live exam rooms remain 100% isolated.
 *
 * Source: https://gsap.com/docs/v3/GSAP/
 */

const GSAP_ESM_CDN = "https://cdn.jsdelivr.net/npm/gsap@3.12.7/+esm";

let gsapPromise = null;

function isMotionDisabled() {
  if (typeof window === "undefined") return true;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
  return document.documentElement.getAttribute("data-theme") === "focus";
}

async function getGsap() {
  if (isMotionDisabled()) return null;
  if (!gsapPromise) {
    gsapPromise = import(GSAP_ESM_CDN)
      .then((mod) => mod.gsap || mod.default || null)
      .catch(() => null);
  }
  return gsapPromise;
}

export async function animateReveal(el, delay = 0) {
  if (!el || isMotionDisabled()) return;
  const gsap = await getGsap();
  if (!gsap) return;
  gsap.fromTo(
    el,
    { opacity: 0, y: 8 },
    { opacity: 1, y: 0, duration: 0.22, delay, ease: "power2.out", overwrite: "auto", clearProps: "transform" }
  );
}

export async function animateStagger(elements, step = 0.04) {
  const list = elements ? Array.from(elements) : [];
  if (!list.length || isMotionDisabled()) return;
  const gsap = await getGsap();
  if (!gsap) return;
  gsap.fromTo(
    list,
    { opacity: 0, y: 10, scale: 0.985 },
    {
      opacity: 1,
      y: 0,
      scale: 1,
      duration: 0.26,
      stagger: { each: step, from: "start" },
      ease: "back.out(1.35)",
      overwrite: "auto",
      clearProps: "transform",
    }
  );
}

export async function animateSpringTap(el) {
  if (!el || isMotionDisabled()) return;
  const gsap = await getGsap();
  if (!gsap) return;
  gsap.fromTo(
    el,
    { scale: 0.95 },
    { scale: 1, duration: 0.22, ease: "back.out(2.2)", overwrite: "auto", clearProps: "transform" }
  );
}

export async function animateCardFlip(el, direction = 1) {
  if (!el || isMotionDisabled()) return;
  const gsap = await getGsap();
  if (!gsap) return;
  gsap.fromTo(
    el,
    { opacity: 0.4, x: direction >= 0 ? 12 : -12 },
    { opacity: 1, x: 0, duration: 0.2, ease: "power2.out", overwrite: "auto", clearProps: "transform" }
  );
}

export async function animatePopover(el) {
  if (!el || isMotionDisabled()) return;
  const gsap = await getGsap();
  if (!gsap) return;
  gsap.fromTo(
    el,
    { opacity: 0, y: -5, scale: 0.97 },
    { opacity: 1, y: 0, scale: 1, duration: 0.18, ease: "back.out(1.5)", overwrite: "auto", clearProps: "transform" }
  );
}

export async function animateDebtClear(el) {
  if (!el || isMotionDisabled()) return;
  const gsap = await getGsap();
  if (!gsap) return;
  gsap.fromTo(
    el,
    { scale: 0.96 },
    { scale: 1, duration: 0.28, ease: "back.out(2)", overwrite: "auto", clearProps: "transform" }
  );
}

export function animateCountUp(el, to) {
  if (!el) return;
  const target = Math.max(0, Math.round(Number(to) || 0));
  if (isMotionDisabled() || target === 0) {
    el.textContent = String(target);
    return;
  }
  const duration = 260;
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
