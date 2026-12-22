/**
 * AIMERS Service Worker (v2) — static shell & public learner fixture caching only.
 *
 * Security invariants:
 * - NEVER precaches or intercepts `teacher-data.json` or any teacher endpoint.
 * - NEVER caches authenticated Supabase RPC / REST / auth requests.
 * - Stale-while-revalidate for static assets so offline reload keeps the app shell working.
 */

const CACHE_NAME = "aimers-shell-v2";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./tokens.css",
  "./styles.css",
  "./app.js",
  "./components.js",
  "./activity-help.mjs",
  "./supabase-client.js",
  "./audio.js",
  "./offline.js",
  "./fixtures/catalog-v2.json",
  "./fixtures/chapters/MATH-10-CH04-v2.json",
  "./fixtures/chapters/SCI-10-CH01-v1.json",
  "./fixtures/chapters/SST-10-H02-v1.json",
  "./fixtures/chapters/ENG-10-CH01-v1.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never touch cross-origin requests (Supabase, auth, tutor APIs).
  if (url.origin !== self.location.origin) return;

  // Never cache teacher fixtures or private API paths.
  if (url.pathname.includes("teacher-data") || url.pathname.includes("/teacher")) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === "basic") {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
