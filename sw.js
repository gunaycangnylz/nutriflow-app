// NutriFlow service worker: caches the app shell so the installed web app (iPhone/Android "add to home screen")
// opens offline, and picks up new builds. The build stamp below is replaced at build time (vite.config.ts), so
// every deploy changes this file; the browser then installs the new worker next to the running one. It waits
// until the user taps "Yenile" (SKIP_WAITING) or until the app is fully closed, then takes over.
const BUILD = "0.6.0-mx1y7rjo";
const CACHE = `nutriflow-${BUILD}`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Fetch the new index.html past the HTTP cache and precache the hashed bundles it references,
      // so the new version is complete before it is offered.
      const response = await fetch("./index.html", { cache: "no-store" });
      if (!response.ok) throw new Error("index.html unavailable");
      const html = await response.clone().text();
      await cache.put("./index.html", response);
      const assets = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g)].map((match) => `./${match[1]}`);
      await cache.addAll([...new Set([...assets, "./manifest.webmanifest", "./icons/icon-192.png?v=2", "./icons/icon-512.png?v=2"])]);
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("nutriflow-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Update manifests, installers and the download page always come from the network.
  if (url.pathname.includes("/updates/") || url.pathname.endsWith("/indir.html") || url.pathname.endsWith("/sw.js")) return;

  if (request.mode === "navigate") {
    // The page belongs to the build this worker cached; a newer build arrives through a new worker.
    event.respondWith(caches.match("./index.html").then((cached) => cached ?? fetch(request)));
    return;
  }

  // Bundles have content-hashed names: cache first.
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ??
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
