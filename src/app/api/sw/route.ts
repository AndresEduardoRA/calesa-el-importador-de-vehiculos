import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  const buildId = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
  const cacheName = `importadora-crm-${buildId}`;

  // Embedding the buildId in the cache name means every deploy produces a
  // byte-different sw.js, so the browser's update check triggers automatically.
  const script = `const CACHE = ${JSON.stringify(cacheName)};
const PRECACHE = ["/", "/manifest.json", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE))
  );
  // No skipWaiting — client signals when the user is ready.
});

self.addEventListener("message", (e) => {
  if (e.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request).then((cached) => {
      const network = fetch(e.request).then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, clone));
        }
        return res;
      });
      return cached || network;
    })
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
  if (ref_table === "vehicles" && ref_id) url = "/vehiculos/" + ref_id;
  else if (ref_table === "leads"    && ref_id) url = "/leads/"    + ref_id;
  else if (ref_table === "events")             url = "/agenda";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const existing = list.find((c) => c.url.includes(self.registration.scope));
      if (existing) { existing.focus(); existing.navigate(url); }
      else self.clients.openWindow(url);
    })
  );
});`;

  return new NextResponse(script, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
