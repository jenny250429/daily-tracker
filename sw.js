/*
 * Daily Tracker Service Worker
 * Release: 1.3.0
 *
 * Cache Storage is disposable application cache.
 * User data is stored separately in IndexedDB.
 * This file must never delete or modify IndexedDB.
 */
const APP_VERSION = "1.3.0";
const CACHE_NAME = `daily-tracker-v${APP_VERSION}`;

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./app.js?v=1.1.0",
  "./manifest.webmanifest"
];

const OPTIONAL_ASSETS = [
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    // Core files must be available for offline startup.
    await cache.addAll(CORE_ASSETS);

    // Icons are optional. A missing icon must not block SW installation.
    await Promise.all(OPTIONAL_ASSETS.map(async asset => {
      try {
        await cache.add(asset);
      } catch (error) {
        console.warn("[Daily Tracker] Optional asset not cached:", asset, error);
      }
    }));

    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();

    // Only remove old caches belonging to this application.
    // Never delete IndexedDB: it contains the user's records.
    await Promise.all(
      keys
        .filter(key => key.startsWith("daily-tracker-v") && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    );

    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data === "GET_APP_VERSION") {
    event.ports?.[0]?.postMessage({
      app: "Daily Tracker",
      version: APP_VERSION
    });
  }
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);

    // Navigation: network-first to avoid serving stale HTML after deployment.
    // If offline, fall back to the cached application shell.
    if (request.mode === "navigate") {
      try {
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          await cache.put("./index.html", response.clone());
        }
        return response;
      } catch (error) {
        const cachedPage = await cache.match("./index.html");
        if (cachedPage) return cachedPage;

        return new Response(
          "Daily Tracker 当前离线，且本设备尚无离线页面缓存。请联网打开一次后再试。",
          {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          }
        );
      }
    }

    // Static assets: cache-first; URL query strings are respected.
    const cached = await cache.match(request, { ignoreSearch: false });
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      // Compatibility fallback for a previously cached equivalent resource.
      const fallback = await cache.match(request, { ignoreSearch: true });
      if (fallback) return fallback;
      throw error;
    }
  })());
});
