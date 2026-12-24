/* ScanServe Offline Service Worker (caches app shell, icons, voice MP3s & chimes; never caches /api, /ws, version.json, or .apk) */
const CACHE_NAME = "shree-prasad-v8";
const PRECACHE_URLS = [
  "/",
  "/admin",
  "/owner",
  "/kitchen",
  "/favicon.svg",
  "/icons/favicon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/sounds/new-order.wav",
  "/sounds/alert.wav",
  "/sounds/voice/en_table_1.mp3",
  "/sounds/voice/en_table_2.mp3",
  "/sounds/voice/en_table_3.mp3",
  "/sounds/voice/en_table_4.mp3",
  "/sounds/voice/en_table_5.mp3",
  "/sounds/voice/en_generic.mp3",
  "/sounds/voice/mr_table_1.mp3",
  "/sounds/voice/mr_table_2.mp3",
  "/sounds/voice/mr_table_3.mp3",
  "/sounds/voice/mr_table_4.mp3",
  "/sounds/voice/mr_table_5.mp3",
  "/sounds/voice/mr_generic.mp3",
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

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never intercept live API, WebSocket, version manifest, dynamic QR, or APK downloads
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/ws/") ||
    url.pathname.startsWith("/qr_codes/") ||
    url.pathname === "/version.json" ||
    url.pathname.endsWith(".apk")
  ) {
    return;
  }

  // Network-first with cache fallback so updates apply immediately over local Wi-Fi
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
