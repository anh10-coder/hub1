/* Study Hub Service Worker — Network-First for fresh GitHub updates + Offline fallback */
const CACHE_NAME = "studyhub-shell-v11";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./subjects/catalog.js",
  "./shared/themes.js",
  "./shared/music-orbit.css",
  "./shared/music-orbit.js",
  "./shared/subject-app.css",
  "./shared/subject-app.js",
  "./assets/cr7/roar.png",
  "./assets/cr7/hero.png",
  "./assets/cr7/sig.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Let browser stream heavy media (mp3/mp4) normally
  if (url.pathname.endsWith(".mp3") || url.pathname.endsWith(".mp4")) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
