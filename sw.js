
const CACHE = "daily-tracker-v1.2.1";

const CORE_ASSETS = [
  "/",
  "/index.html",
  "/app.js",
  "/manifest.webmanifest"
];

const OPTIONAL_ASSETS = [
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png"
];

// Install: cache core files first
self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);

      // Core files must be available for offline startup.
      await cache.addAll(CORE_ASSETS);

      // Icons are optional for application functionality.
      await Promise.all(
        OPTIONAL_ASSETS.map(async path => {
          try {
            await cache.add(path);
          } catch (error) {
            console.warn("Optional asset not cached:", path);
          }
        })
      );

      await self.skipWaiting();
    })()
  );
});

// Activate: remove old application caches
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key =>
              key.startsWith("daily-tracker-") &&
              key !== CACHE
            )
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Fetch: cache-first for offline application use
self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);

      // Navigation: use cached application entry point.
      if (request.mode === "navigate") {
        const cachedPage = await cache.match("/index.html");

        if (cachedPage) return cachedPage;

        return fetch(request);
      }

      // Static resources: ignore version query parameters.
      const cached = await cache.match(request, {
        ignoreSearch: true
      });

      if (cached) return cached;

      // Network fallback for resources not yet cached.
      const response = await fetch(request);

      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone());
      }

      return response;
    })()
  );
});
