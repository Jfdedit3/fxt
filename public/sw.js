/* Network-first navigation only. Never persist user posts, videos or API responses. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  if (event.request.mode !== "navigate" || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).catch(() => new Response("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Fxt offline</title><body style='background:#11121b;color:white;font:18px system-ui;padding:24px'><h1>Fxt</h1><p>Connexion indisponible / Offline</p><p>Reconnectez-vous puis réessayez.</p><a style='color:#70e1f5' href='/'>Accueil / Home</a></body>", { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
