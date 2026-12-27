// ==========================================================
// WeatherNow — service worker (Week 4, installable PWA)
//
// Strategy: network-first for the app files, so updates are
// never stuck in cache. If the network fails (offline), the
// last cached copy of the app is served instead. Weather
// data itself is NOT cached here: script.js saves the last
// weather in localStorage and labels it clearly as offline.
// All paths are relative, so this works from a subfolder.
// ==========================================================

const CACHE_NAME = "weathernow-v4";
const APP_FILES = [
  "./",
  "index.html",
  "style.css",
  "script.js",
  "manifest.webmanifest",
  "icon.svg",
  "icon-192.png",
  "icon-512.png"
];

// Save a first copy of the app files when the worker installs.
self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // addAll would fail if one file is missing; add one by one.
      return Promise.all(APP_FILES.map(function (file) {
        return cache.add(file).catch(function () { /* skip missing file */ });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

// Delete caches from older versions, then take control.
self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        if (name !== CACHE_NAME) return caches.delete(name);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

// Network first: always try for fresh files. Only when the
// network fails do we answer from the cache.
self.addEventListener("fetch", function (event) {
  const request = event.request;

  // Only handle our own GET requests. API calls go straight
  // to the network so stale weather is never served as live.
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request).then(function (response) {
      // Keep the cached copy fresh for offline visits.
      const copy = response.clone();
      caches.open(CACHE_NAME).then(function (cache) {
        cache.put(request, copy);
      });
      return response;
    }).catch(function () {
      // Offline: serve the cached app, or the home page for
      // navigation requests like a shared ?city= link.
      return caches.match(request, { ignoreSearch: true }).then(function (cached) {
        if (cached) return cached;
        if (request.mode === "navigate") {
          return caches.match("index.html");
        }
        return Response.error();
      });
    })
  );
});
