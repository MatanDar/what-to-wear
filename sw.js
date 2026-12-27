/* מה ללבוש היום — service worker.
   Keeps the app installable and openable offline, without ever serving a
   stale page when the network is available: navigations and the manifest
   are network-first, icons are cache-first, and live weather requests
   (cross-origin) always go straight to the network. */
var CACHE = "what-to-wear-v2";
var SHELL = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(url).catch(function () { /* one missing file must not block install */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;

  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; /* live weather etc.: network only */

  var isPage = req.mode === "navigate" ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith("/index.html") ||
    url.pathname.endsWith("/manifest.json");

  if (isPage) {
    /* network-first so updates on GitHub Pages show up immediately */
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match("./index.html");
        });
      })
    );
    return;
  }

  /* icons and other same-origin files: cache-first */
  event.respondWith(
    caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        return res;
      });
    })
  );
});

/* Push notifications from the app server (07:00, 16:00, 20:00 Israel time). */
self.addEventListener("push", function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { /* plain text push */ }
  var title = data.title || "מה ללבוש היום 👕";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "פתח את האפליקציה לראות מה ללבוש לפי מזג האוויר.",
      icon: "icon-192.png",
      badge: "icon-192.png",
      dir: "rtl",
      lang: "he",
      tag: "what-to-wear",
      data: { url: data.url || "./" }
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || "./";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].url.indexOf("what-to-wear") >= 0 && "focus" in list[i]) return list[i].focus();
      }
      return clients.openWindow(url);
    })
  );
});
