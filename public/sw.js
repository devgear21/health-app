// Health Leaderboard service worker.
// Privacy rule: the only thing ever stored on the device is the offline page.
// Every other request goes straight to the network, untouched.
const CACHE_NAME = "offline-v1";
const OFFLINE_PAGE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll([OFFLINE_PAGE])).then(() => self.skipWaiting()));
});

// A new version takes over immediately and clears out any older caches.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate") return;
  event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE_PAGE))
    ?? new Response("You're offline. Reconnect and try again.", { headers: { "Content-Type": "text/plain; charset=utf-8" } })));
});
