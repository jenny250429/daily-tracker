/* Daily Tracker Service Worker — v1.3.1
 * Cache Storage only. User records remain in IndexedDB and are never touched here.
 */
const APP_VERSION = "1.3.1";
const CACHE_NAME = `daily-tracker-v${APP_VERSION}`;
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./app.js?v=1.3.1",
  "./manifest.webmanifest",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Cache the application shell atomically. A missing optional icon should not
    // prevent installation, so cache icons separately and tolerate failures.
    await cache.addAll(CORE_ASSETS.slice(0, 4));
    await Promise.all(CORE_ASSETS.slice(4).map(async path => {
      try { await cache.add(path); }
      catch (error) { console.warn("[Daily Tracker] Optional icon not cached:", path, error); }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith("daily-tracker-v") && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    // Deliberately do not open, delete, or modify IndexedDB.
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data === "GET_APP_VERSION") {
    event.ports?.[0]?.postMessage({ app: "Daily Tracker", version: APP_VERSION });
  }
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);

    // Navigation is network-first so deployed HTML is not trapped in a stale
    // cache. Offline navigation falls back to the cached application shell.
    if (request.mode === "navigate") {
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put("./index.html", response.clone());
        return response;
      } catch (error) {
        const fallback = await cache.match("./index.html");
        if (fallback) return fallback;
        return new Response("Daily Tracker 当前离线，请联网打开一次以准备离线缓存。", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    }

    // Cache-first for versioned static assets; fetch and cache on a miss.
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === "basic") {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const fallback = await cache.match(request, { ignoreSearch: true });
      if (fallback) return fallback;
      throw error;
    }
  })());
});
