/* Network-first navigation only. Never persist user posts, videos or API responses. */
const CACHE_NAME = "fxt-assets-v2";
const STATIC_ASSETS = [
  "/",
  "/manifest.js",
  "/globals.css",
  "/favicon.ico"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
    ])
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  // Versioned build assets never change: cache-first
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      }))
    );
    return;
  }

  // Unversioned static files: serve cached copy but refresh it in the background
  if (STATIC_ASSETS.includes(url.pathname) && url.pathname !== "/") {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => cache.match(event.request).then((cached) => {
        const refresh = fetch(event.request).then((response) => {
          if (response.ok) cache.put(event.request, response.clone());
          return response;
        });
        return cached || refresh;
      }))
    );
    return;
  }

  // Navigation: network-first with offline fallback
  if (event.request.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches.match("/").then((cached) => cached || new Response(
          "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Fxt offline</title><body style='background:#11121b;color:white;font:18px system-ui;padding:24px'><h1>Fxt</h1><p>Connexion indisponible / Offline</p><p>Reconnectez-vous puis réessayez.</p><a style='color:#70e1f5' href='/'>Accueil / Home</a></body>",
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
        ))
      )
    );
    return;
  }

  // API / other: network only, no cache
  event.respondWith(fetch(event.request));
});
