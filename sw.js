// Service worker ringkas: rangkaian dahulu (network-first), cache sebagai sandaran luar talian.
// Semua laluan adalah relatif kepada folder laman supaya berfungsi di GitHub Pages subfolder.

const CACHE_PREFIX = "perpustakaan-trial-spm-";
const CACHE_NAME = CACHE_PREFIX + "v15";

// Aset teras untuk paparan asas ketika luar talian. Senarai fail Drive (data/library.json)
// tidak disenaraikan di sini; ia dicache secara runtime melalui strategi network-first.
const APP_SHELL = [
  "./",
  "./index.html",
  "./css/style.css",
  "./js/app.js",
  "./js/calendar.js",
  "./js/countdown.js",
  "./js/insights.js",
  "./js/intro.js",
  "./js/kelas.js",
  "./js/library.js",
  "./js/metadata.js",
  "./js/pdf-viewer.js",
  "./js/recency.js",
  "./js/router.js",
  "./js/search.js",
  "./js/share.js",
  "./js/soalan.js",
  "./js/theme.js",
  "./js/storage.js",
  "./js/ui.js",
  "./js/viewer.js",
  "./js/views.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/favicon.svg",
  "./icons/favicon-32.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok && response.status === 200) {
      try {
        await cache.put(request, response.clone());
      } catch {
        // Cache penuh atau respons tidak boleh dicache: masih pulangkan respons rangkaian.
      }
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === "navigate") {
      const fallback = (await cache.match("./index.html")) || (await cache.match("./"));
      if (fallback) return fallback;
    }
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Permintaan rentas asal (contohnya Drive) dan permintaan julat PDF tidak disentuh.
  if (url.origin !== self.location.origin) return;
  if (request.headers.has("range")) return;

  event.respondWith(networkFirst(request));
});
