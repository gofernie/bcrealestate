// ski-alerts-v1: service worker for Fernie ski alerts (scope /fernie/ski-conditions). Shows pushes; tapping one opens the conditions page.
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("push", function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Fernie ski alert", {
    body: d.body || "", tag: d.tag || "ski", renotify: true,
    icon: "/ski-icons/icon-192.png", badge: "/ski-icons/badge-96.png", data: { url: d.url || "/fernie/ski-conditions" }
  }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || "/fernie/ski-conditions";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if (list[i].url.indexOf("/fernie/ski-conditions") > -1 && "focus" in list[i]) return list[i].focus();
    return self.clients.openWindow(url);
  }));
});
