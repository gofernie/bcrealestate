// ski-alerts-v2: service worker for Fernie ski alerts (scope /fernie/ski-conditions). Shows pushes; tapping one opens the conditions page.
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("push", function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Fernie ski alert", {
    body: d.body || "", tag: d.tag || "ski", renotify: true,
    icon: "/ski-icons/icon-192.png", badge: "/ski-icons/badge-96.png", data: { url: d.url || "/ski-conditions" }
  }));
});
self.addEventListener("notificationclick", function (e) {
  // ski-alerts-v2: tapping an alert always shows the page fresh from the top (reloads the open tab, or opens a new one)
  e.notification.close();
  var url = ((e.notification.data && e.notification.data.url) || "/ski-conditions").split("?")[0] + "?from=alert";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf("/ski-conditions") > -1 && "focus" in c) {
        return c.focus().then(function (f) { var w = f || c; return w.navigate ? w.navigate(url).catch(function () { return self.clients.openWindow(url); }) : self.clients.openWindow(url); });
      }
    }
    return self.clients.openWindow(url);
  }));
});

// ski-prefs-keep-v2: if the browser renews this device's push registration, re-subscribe and carry the saved picks over
self.addEventListener("pushsubscriptionchange", function (e) {
  var old = e.oldSubscription;
  e.waitUntil((e.newSubscription ? Promise.resolve(e.newSubscription)
    : self.registration.pushManager.subscribe(old && old.options ? old.options : { userVisibleOnly: true }))
    .then(function (s) {
      if (!old) return;
      return fetch("/api/ski-alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "renew", old: old.endpoint, sub: s.toJSON() }) });
    }).catch(function () {}));
});
