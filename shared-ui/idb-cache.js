/**
 * RAM + IndexedDB Stale-While-Revalidate (SWR) Cache & Speculative Prefetcher.
 * Pure Web API (IndexedDB + Map) — zero dependencies, < 30ms warm reads.
 */

import { apiFetchWithMeta } from "./core.js?v=20261220e";

const DB_NAME = "hub_v2_cache";
const STORE_NAME = "kv";
const DB_VERSION = 1;

const ramCache = new Map();
const inflight = new Map();
let dbPromise = null;

function openDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export function getCachedSync(key) {
  return ramCache.get(key) || null;
}

export async function getCached(key) {
  const mem = ramCache.get(key);
  if (mem) return mem;
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const val = req.result || null;
        if (val) ramCache.set(key, val);
        resolve(val);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setCached(key, entry) {
  ramCache.set(key, entry);
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(entry, key);
  } catch {}
}

async function revalidateKey(key, apiPath, currentEtag) {
  const inflightKey = `${key}|${apiPath}`;
  if (inflight.has(inflightKey)) return inflight.get(inflightKey);

  const task = (async () => {
    const headers = {};
    if (currentEtag) headers["If-None-Match"] = currentEtag;
    const res = await apiFetchWithMeta(apiPath, { headers });
    if (res.status === 304) {
      return { changed: false, entry: ramCache.get(key) || null };
    }
    const entry = { data: res.data, etag: res.etag || "", savedAt: Date.now() };
    await setCached(key, entry);
    return { changed: true, entry };
  })().finally(() => {
    inflight.delete(inflightKey);
  });

  inflight.set(inflightKey, task);
  return task;
}

/**
 * Stale-While-Revalidate fetch:
 * - Returns cached data immediately (< 30ms from RAM / IndexedDB) if present,
 *   and revalidates silently in background via `If-None-Match`.
 * - Falls back to network fetch on cold miss.
 */
export async function fetchSWR(key, apiPath, { onRevalidated = null } = {}) {
  const cached = await getCached(key);
  if (cached && cached.data !== undefined) {
    revalidateKey(key, apiPath, cached.etag)
      .then(({ changed, entry }) => {
        if (changed && entry && typeof onRevalidated === "function") {
          onRevalidated(entry.data);
        }
      })
      .catch(() => {});
    return { data: cached.data, fromCache: true };
  }

  const { entry } = await revalidateKey(key, apiPath, "");
  return { data: entry?.data ?? null, fromCache: false };
}

export function prefetchSubjectBank(subjectSlug) {
  if (!subjectSlug) return;
  const key = `study:${subjectSlug}`;
  const existing = ramCache.get(key);
  if (existing && Date.now() - existing.savedAt < 30_000) return;
  const path = `/api/study/${encodeURIComponent(subjectSlug)}/questions?page=1&page_size=500`;
  getCached(key)
    .then((c) => revalidateKey(key, path, c?.etag || ""))
    .catch(() => {});
}

export function prefetchBootstrap(deviceSessionId) {
  const key = `bootstrap:${deviceSessionId || "anon"}`;
  const existing = ramCache.get(key);
  if (existing && Date.now() - existing.savedAt < 15_000) return;
  const qs = deviceSessionId ? `?device_session_id=${encodeURIComponent(deviceSessionId)}` : "";
  getCached(key)
    .then((c) => revalidateKey(key, `/api/bootstrap${qs}`, c?.etag || ""))
    .catch(() => {});
}
