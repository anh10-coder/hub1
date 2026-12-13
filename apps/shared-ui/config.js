/**
 * HUB v2 Frontend Public Runtime Config (GitHub Pages — ES Module).
 * Contains ONLY public URLs. Never place secrets, service keys, or exam answers here.
 */
const runtimeOverride = (typeof window !== "undefined" && window.__HUB_CONFIG__) || {};

export const API_BASE_URL = (
  runtimeOverride.API_BASE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/+$/, "");

export const STORAGE_CDN_URL = (
  runtimeOverride.STORAGE_CDN_URL ||
  "https://qtueudcgikkqlhtqpvyl.supabase.co/storage/v1/object/public"
).replace(/\/+$/, "");

// shortcut: V1 exam leaderboard polls HTTP every 4000ms instead of WebSocket;
// replace with WebSocket / Supabase Realtime when concurrent rooms grow.
export const LEADERBOARD_POLL_INTERVAL_MS = 4000;
