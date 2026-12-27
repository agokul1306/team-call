// Shows notifications for the web version (iPhone, or any browser).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  const m = e.data.json();
  const options = JSON.parse(m.options);
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.title, {
      body: m.body, tag: m.qid, renotify: true, silent: false, vibrate: [700, 300, 700, 500, 700, 300, 700], requireInteraction: m.kind !== "info", icon: "./icon-192.png", data: m,
      actions: options.slice(0, 2).map((title, i) => ({ action: String(i), title })), // iPhone ignores these
    }),
    self.clients.matchAll({ type: "window" }).then((cs) => cs.forEach((c) => c.postMessage("alert"))),
  ]));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL("./", self.registration.scope);
  url.searchParams.set("qid", e.notification.data.qid);
  if (e.action) url.searchParams.set("pick", e.action);
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(async (cs) => {
    if (!cs[0]) return self.clients.openWindow(url.href);
    await cs[0].focus();
    return cs[0].navigate(url.href);
  }));
});
