// Tillegg til den genererte sw.js (next-pwa): tar imot varsler og åpner riktig side når noen trykker på dem.
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data?.json() ?? {}; } catch { /* tomt varsel */ }
  event.waitUntil(self.registration.showNotification(d.title || "Heim", {
    body: d.body || "",
    icon: "/heim-192.png",
    badge: "/varsel-96.png",   // Android viser bare formen, i én farge
    tag: d.tag,                // samme avtale gir ett varsel, ikke to
    lang: "nb",
    data: { url: d.url || "/app" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/app", self.location.origin).href;
  event.waitUntil((async () => {
    const vinduer = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const v of vinduer) {
      try { await v.focus(); if (v.url !== url) await v.navigate(url); return; } catch { /* prøv neste */ }
    }
    await self.clients.openWindow(url);
  })());
});

// Nettleseren kan bytte adresse på egen hånd. Da må Heim få den nye, ellers slutter varslene å komme.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    const nokkel = event.oldSubscription?.options?.applicationServerKey;
    const sub = event.newSubscription ?? (nokkel && await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: nokkel }));
    if (!sub) return;
    const { endpoint, keys } = sub.toJSON();
    await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint, p256dh: keys.p256dh, auth: keys.auth }) });
  })());
});
