/* ScanServe Offline Service Worker (caches app shell, icons & chimes; never caches /api or /ws) */
const CACHE_NAME = "shree-prasad-v3";
const PRECACHE_URLS = [
  "/",
  "/admin",
  "/kitchen",
  "/favicon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/sounds/new-order.wav",
  "/sounds/alert.wav",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)))
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never intercept live API, WebSocket, or dynamic QR/backup endpoints
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/ws/") ||
    url.pathname.startsWith("/qr_codes/") ||
    url.pathname.endsWith(".apk")
  ) {
    return;
  }

  // Network-first with cache fallback for fresh UI updates over LAN
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
