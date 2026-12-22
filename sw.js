'use strict';
/* Jalali Editor service worker v17 — resilient cache, network-first pages. */
var CACHE = 'jalali-editor-v21';
var ASSETS = [
  './',
  './index.html',
  './styles-v21.css',
  './app-v21.js',
  './manifest.webmanifest',
  './icon-v21.svg'
];
self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* cache one by one: a single missing file must not fail install */
      return Promise.all(ASSETS.map(function (url) {
        return cache.add(url).catch(function () { /* keep going */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE) return caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});
self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  var url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  var isPage = event.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  if (isPage) {
    /* network-first so a new version is picked up immediately */
    event.respondWith(
      fetch(event.request).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
        return res;
      }).catch(function () {
        return caches.match(event.request).then(function (hit) {
          return hit || caches.match('./index.html');
        });
      })
    );
  } else {
    /* cache-first for versioned assets */
    event.respondWith(
      caches.match(event.request).then(function (hit) {
        return hit || fetch(event.request).then(function (res) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
          return res;
        });
      })
    );
  }
});
