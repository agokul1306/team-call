// Shows notifications for the web version (iPhone, or any browser).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  const m = e.data.json();
  const options = JSON.parse(m.options);
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.title, {
      body: m.body, tag: m.qid, renotify: true, silent: false, vibrate: m.kind === "info" || m.kind === "update" ? [90] : [700, 300, 700, 500, 700, 300, 700], requireInteraction: m.kind !== "info", icon: "./icon-192.png", data: m,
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

// Opens the app without signal, from the last copy. The network is always tried first.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const key = e.request.mode === "navigate" ? new Request(self.registration.scope) : e.request;
  e.respondWith((async () => {
    const box = await caches.open("app");
    try {
      const r = await fetch(e.request, { signal: AbortSignal.timeout(8000) });
      if (r.ok) await box.put(key, r.clone());
      return r;
    } catch (err) {
      const old = await box.match(key);
      if (old) return old;
      throw err;
    }
  })());
});
