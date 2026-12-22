/* Lightweight Service Worker for AIMERS static site offline resilience. */
const CACHE_NAME = "aimers-phase-c-v1";
const PRECACHE = [
  "./",
  "./index.html",
  "./tokens.css",
  "./styles.css",
  "./app.js",
  "./audio.js",
  "./offline.js",
  "./api-client.js",
  "./fixtures/catalog.json",
  "./fixtures/chapters/MATH-10-CH04.json",
  "./fixtures/question-bank.json",
  "./fixtures/tutor-mock.json",
  "./fixtures/teacher-data.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
