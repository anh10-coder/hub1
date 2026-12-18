/**
 * HUB v2 Frontend Public Runtime Config (GitHub Pages — ES Module).
 * Contains ONLY public URLs. Never place secrets, service keys, or exam answers here.
 */
const runtimeOverride = (typeof window !== "undefined" && window.__HUB_CONFIG__) || {};
const isLocalHost =
  typeof window !== "undefined" &&
  (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost");

export const API_BASE_URL = (
  runtimeOverride.API_BASE_URL ||
  (isLocalHost ? `http://${window.location.hostname}:8000` : "https://hub1-zeta.vercel.app")
).replace(/\/+$/, "");

export const STORAGE_CDN_URL = (
  runtimeOverride.STORAGE_CDN_URL ||
  "https://qtueudcgikkqlhtqpvyl.supabase.co/storage/v1/object/public"
).replace(/\/+$/, "");

// shortcut: V1 exam leaderboard polls HTTP every 4000ms instead of WebSocket;
// replace with WebSocket / Supabase Realtime when concurrent rooms grow.
export const LEADERBOARD_POLL_INTERVAL_MS = 4000;
