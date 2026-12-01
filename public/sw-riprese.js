// Avvisi della pagina della modella (01/12/2026). Registrato solo da /riprese/[token], con scope /riprese/.
// Non tiene in memoria pagine né file: riceve l'avviso e apre la sua pagina quando lo tocca.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { /* testo non letto: si mostra l'avviso generico */ }
  e.waitUntil(self.registration.showNotification(d.title || "Le tue riprese", {
    body: d.body || "C'è una novità nella tua pagina.", icon: "/icon.png", badge: "/icon.png", tag: d.tag, renotify: Boolean(d.tag), data: { url: d.url || "/" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  // solo pagine nostre
  const to = new URL(String(e.notification.data?.url || "/"), self.location.origin);
  const url = to.origin === self.location.origin ? to.href : self.location.origin;
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const mine = open.find((c) => new URL(c.url).pathname === to.pathname);
    if (mine) return mine.focus();
    return self.clients.openWindow(url);
  })());
});
