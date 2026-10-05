import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export function GET() {
  const buildId = process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev'

  // No caching whatsoever: no precache, no fetch handler. The buildId is only
  // embedded as a comment so every deploy produces a byte-different sw.js,
  // which is what makes the browser's update check trigger automatically.
  const script = `// build: ${buildId}
// Service worker sin caché: únicamente instalación de la PWA y push.

self.addEventListener("install", () => {
  // No skipWaiting — client signals when the user is ready (ver UpdateBanner).
});

self.addEventListener("message", (e) => {
  if (e.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  // Elimina cualquier Cache Storage creado por versiones anteriores de este SW.
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// ── Push notifications ────────────────────────────────────────────────────
self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch {}
  const title = data.title || "Nueva notificación";
  const options = {
    body:  data.body  || undefined,
    icon:  "/icon-192.png",
    badge: "/icon-192.png",
    tag:   data.ref_id || "default",
    data:  { ref_table: data.ref_table, ref_id: data.ref_id },
  };
  e.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const { ref_table, ref_id } = e.notification.data || {};
  let url = "/notificaciones";
  if (ref_table === "vehicles" && ref_id) url = "/vehiculos/usa/" + ref_id;
  else if (ref_table === "leads"    && ref_id) url = "/leads/"    + ref_id;
  else if (ref_table === "events")             url = "/agenda";
  else if (ref_table === "customs_declarations" && ref_id) url = "/logistica/declaraciones/" + ref_id;
  else if (ref_table === "china_units" && ref_id) url = "/china/unidades/" + ref_id;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const existing = list.find((c) => c.url.includes(self.registration.scope));
      if (existing) { existing.focus(); existing.navigate(url); }
      else self.clients.openWindow(url);
    })
  );
});`

  return new NextResponse(script, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Service-Worker-Allowed': '/',
    },
  })
}
