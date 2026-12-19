const prefix = "yuntu-trial:" + self.registration.scope + ":";
const key = prefix + "{{version}}";
const files = [
  "./",
  "{{script}}",
  "{{style}}",
  "manifest.webmanifest",
  "airport.bin",
  "icon-192.png",
  "icon-512.png",
  "maskable-512.png",
  "apple-touch-icon.png",
];
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(key);
      await cache.addAll(
        files.map(
          (path) =>
            new Request(new URL(path, self.registration.scope), {
              cache: "reload",
            }),
        ),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith(prefix) && k !== key) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("message", (e) => {
  if (e.data === "check")
    e.waitUntil(
      (async () => {
        const cache = await caches.open(key);
        const urls = (await cache.keys()).map((req) => req.url);
        e.ports[0].postMessage(
          files.every((f) =>
            urls.includes(new URL(f, self.registration.scope).href),
          ),
        );
      })(),
    );
});
self.addEventListener("fetch", (e) => {
  if (
    e.request.method !== "GET" ||
    !e.request.url.startsWith(self.registration.scope)
  )
    return;
  const path =
    e.request.url.slice(self.registration.scope.length).split("?")[0] ||
    "index.html";
  const name = path === "index.html" ? "./" : path;
  if (!files.includes(name)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(key);
      const saved = await cache.match(new URL(name, self.registration.scope));
      // Keep the installed planner available offline without pinning a previous
      // release on the next scan. Never cache a session file or model request.
      if (name === "./" && e.request.mode === "navigate") {
        try {
          const abort = new AbortController();
          const timer = setTimeout(() => abort.abort(), 5500);
          try {
            const fresh = await fetch(e.request, {
              cache: "no-store",
              signal: abort.signal,
            });
            if (fresh.ok || !saved) return fresh;
          } finally {
            clearTimeout(timer);
          }
        } catch (e) {
          if (!saved) throw e;
        }
      }
      return saved || fetch(e.request);
    })(),
  );
});
