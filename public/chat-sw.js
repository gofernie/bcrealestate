// chat-pwa-v1: service worker for the Locus Chat app (/admin/chat). Shows push alerts for new chats; tapping one opens the chat.
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("push", function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    // the chat is open and on screen: it already beeps, so no alert (test alerts always show)
    if (d.tag !== "test" && list.some(function (c) { return c.visibilityState === "visible" && /\/admin\/chat/.test(c.url); })) return;
    return self.registration.showNotification(d.title || "New chat", {
      body: d.body || "", tag: d.tag || "chat", renotify: true,
      icon: "/chat-icons/icon-192.png", badge: "/chat-icons/icon-192.png", data: { url: d.url || "/admin/chat" }
    });
  }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || "/admin/chat";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if (/\/admin\/chat/.test(list[i].url) && "focus" in list[i]) return list[i].focus();
    return self.clients.openWindow(url);
  }));
});
