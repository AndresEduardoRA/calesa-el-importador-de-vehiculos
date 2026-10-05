# Notificaciones

## Propósito

Bandeja de notificaciones del usuario (subastas, cambios de estado, pagos,
recordatorios): una página de listado paginado (`/notificaciones`) y una
campanita en el topbar con vista rápida en tiempo real.

## Estructura de carpetas

```
notificaciones/
├── types.ts                          # ActionResult
├── actions.ts                        # markRead, markAllRead, confirmWebContact, linkWebContactToLead (RPC + revalidatePath)
├── lib/
│   ├── notification-visibility.ts    # política común: oculta el legado (shipment_eta_due, ref_table shipments)
│   └── notification-href.ts          # refHref(): a dónde lleva una notificación del listado, según su ref_table
├── queries/
│   ├── notifications-list.ts         # getNotificationsList (server-only, paginado)
│   ├── notifications.client.ts       # fetchRecentNotifications + subscribeToNewNotifications (cliente)
│   └── web-contact-requests.client.ts # fetchWebContactRequests (cliente, por lote de ids)
├── hooks/
│   ├── use-notifications-bell.ts     # useNotificationsBell: estado + fetch + realtime + marcar leídas
│   └── use-web-contact-requests.ts   # useWebContactRequests: resuelve ref_code/status/lead_id por lote de ids
└── components/
    ├── notifications-provider.tsx    # NotificationsProvider + useNotificationsContext (montado en el layout)
    ├── notification-list.tsx         # NotificationList: listado completo de la página
    ├── notifications-bell.tsx        # NotificationsBell: campanita del topbar (presentación pura)
    ├── push-status.tsx               # PushStatus: estado legible de push + prueba, en la campanita
    ├── web-contact-actions.tsx       # WebContactActions: botón «Contacté» + vincular a lead, por notificación
    └── link-web-contact-lead-modal.tsx # LinkWebContactLeadModal: LeadCombobox + linkWebContactToLead
```

## Flujo de datos

**Estado compartido**: `NotificationsProvider` se monta en
`src/app/(dashboard)/layout.tsx`, envolviendo `Sidebar` y `TopbarApp`. Llama a
`useNotificationsBell(userId)` **una sola vez** y expone `{ items, unread,
markAll, markOne }` por contexto. Los tres consumidores —campanita del topbar,
badge del sidebar y listado de la página— comparten un único fetch, un único
canal de realtime y un único estado, así que marcar leído en cualquiera se
refleja de inmediato en los demás.

El hook hace el fetch inicial (`fetchRecentNotifications`) y se suscribe a
inserts en tiempo real (`subscribeToNewNotifications`, canal Realtime filtrado
por `recipient_id`) — ambos en `queries/notifications.client.ts` (cliente
browser, mismo patrón que `cotizaciones/queries/quote-comments.client.ts`).
`markAll`/`markOne` llaman a las server actions de `actions.ts` y solo
actualizan el estado local si el RPC fue bien.

**Legado oculto en la UI**: la página, el fetch de la campanita y los
inserts de Realtime aplican la misma política de
`lib/notification-visibility.ts`. Se excluye el tipo `shipment_eta_due` (el aviso de llegada
estimada de embarque, retirado el 2026-10-05: su función y su cron se borraron, pero Postgres no quita un valor de un
enum y las filas viejas siguen en la base) y cualquier fila cuyo `ref_table` sea `shipments`
(la entidad congelada). El aviso de plazo de tributos (`customs_tax_due`, `ref_table`
`customs_declarations`) **vuelve a verse** con la revocación de la política del 2026-09-23 y
abre la declaración (`refHref` y los dos service workers). El webhook de Web Push aplica el mismo
helper antes de buscar suscripciones.

**Página** (`/notificaciones`): `getNotificationsList(from, to)`
(`queries/notifications-list.ts`) trae la página actual + el total.
`NotificationList` marca leído **a través del contexto** (no llamando a las
actions directamente) y luego hace `router.refresh()` para refrescar su propia
lista, que es server-side y paginada.

⚠️ `unread` se deriva de las últimas `BELL_LIMIT` (15) filas, no de un `count`
de la BD: con más de 15 no leídas el badge se queda corto. Si hiciera falta un
conteo exacto, el patrón está en `dashboard/queries/stats.ts:29`.

**Notificación accionable `web_contact_assigned`**: `notifications` no tiene
columna `payload`/`data` — solo `ref_table`/`ref_id`, y para este tipo
`ref_id` es el `id` (uuid) de la fila en `web_contact_requests`, no su
`ref_code` humano. `useWebContactRequests` (usado por separado en
`NotificationsBell` sobre `items` del contexto y en `NotificationList` sobre
su página) resuelve `ref_code`/`status`/`lead_id` con un `.in('id', ids)`
acotado a los ids ya en pantalla — nunca una consulta sin cota. `advisor_id`
en `web_contact_requests` solo tiene policy de `SELECT` para el dueño: si la
solicitud ya fue reasignada a otro asesor, esa consulta devuelve cero filas
(no error) para el asesor original, y `WebContactActions` lo muestra como
"Reasignada a otro asesor" en vez de ocultarlo en silencio.

## Componentes/hooks principales

- **`notification-list.tsx` (`NotificationList`)** — listado paginado con
  botón "marcar todas" y "marcar leída" por ítem; agrupa el link de destino
  según `ref_table` (`vehicles`/`leads`/`events`).
- **`notifications-bell.tsx` (`NotificationsBell`)** — dropdown del topbar:
  últimas 15 notificaciones + contador de no leídas + `PushStatus`.
- **`push-status.tsx` (`PushStatus`)** — panel de estado de push (ver sección
  dedicada más abajo). Presentación pura sobre `usePushSubscription`.
- **`hooks/use-notifications-bell.ts`** — toda la lógica de datos (fetch,
  realtime, marcar leídas). Se consume **solo** desde `NotificationsProvider`;
  ningún componente lo llama directamente, o habría fetches y canales
  duplicados.
- **`notifications-provider.tsx`** — el contexto compartido (ver arriba).
- **`web-contact-actions.tsx` (`WebContactActions`)** — botón «Contacté»
  (`confirmWebContact`) y «Vincular a lead» (abre `LinkWebContactLeadModal`)
  para notificaciones `web_contact_assigned`; no renderiza nada para el resto
  de los tipos. Se usa una instancia por notificación (`key={n.id}`), así que
  dos asignaciones seguidas al mismo asesor no comparten estado.
- **`link-web-contact-lead-modal.tsx` (`LinkWebContactLeadModal`)** — `Modal`
  con `LeadCombobox` (de `leads`) que llama a `linkWebContactToLead`. Mismo
  patrón que `chat/components/message-timeline/chat-reference-modal.tsx`.
- **`hooks/use-web-contact-requests.ts`** — ver nota en "Flujo de datos".

## Dependencias

- **`@/hooks/use-push-subscription`** (`usePushSubscription`, `isIOS`) —
  estado + acciones de push notifications, usado solo en `push-status.tsx`.
- **`@/components/ui`** — `PageHeader`, `PaginationBar`, `Modal`, `Field`.
- **`@/features/leads/components/lead-combobox`** (`LeadCombobox`) — usado
  desde `link-web-contact-lead-modal.tsx` para elegir el lead a vincular;
  submódulo concreto, no el barrel de `leads` (regla de dirección de
  dependencias del CLAUDE.md raíz).
- Montada desde `src/app/(dashboard)/layout.tsx` (provider),
  `src/components/layout/topbar-app.tsx` (campanita) y
  `src/components/layout/sidebar.tsx` (badge) — los tres fuera de
  `src/features/`.

## Push notifications (infra fuera de la feature)

El envío no lo dispara la app: un **Database Webhook** de Supabase sobre
`INSERT` en `notifications` (trigger `my_notifications`) llama a
`/api/push/webhook`, que usa `web-push` con el cliente admin y limpia las
suscripciones muertas (410). El alta/baja de suscripción vive en
`/api/push/subscribe` (tabla `push_subscriptions`), y el service worker
—`public/sw.js` en desarrollo, `/api/sw` en producción vía rewrite— maneja
`push` y `notificationclick`. **Ambos deben mantenerse equivalentes.**

`/api/push/test` es un tercer endpoint, aparte del webhook real: autenticado
por sesión (no por `x-push-secret`), le manda al propio usuario una push de
prueba a todas sus suscripciones. Existe para que alguien pueda confirmar que
le llega sin esperar a que ocurra un evento real — antes de esto, esa
confirmación no existía (ver `docs/diagnostico-push.md`).

Requisitos de entorno: `NEXT_PUBLIC_ENABLE_SW=true` (sin él nadie registra el
SW y el push es inalcanzable), `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (se inlinea en
build → cambiarla exige redeploy), `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`,
`PUSH_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, y la tabla `notifications`
publicada en `supabase_realtime` (si no, el canal se suscribe pero nunca
recibe).

**Estado visible en la campanita** (`components/push-status.tsx`,
`hooks/use-push-subscription.ts`): siete estados excluyentes, cada uno con su
propio texto renderizado en el panel (nunca en un `title` — en un teléfono no
hay hover) — navegador sin soporte, iOS/Safari sin la PWA instalada (con los
pasos para instalarla), permiso todavía no pedido, permiso denegado (texto
distinto en iOS vs. el resto, según dónde se revierte), suscripción activa
(con el botón de prueba), error al suscribirse (de nuestro lado, con botón
Reintentar) y el navegador sin poder hablar con su propio push service (sin
botón: reintentar no cambia nada). El caso de iPhone sin instalar se detecta
con `isIOS()` (UA sniffing) combinado con la ausencia de `PushManager` —
Safari no lo expone fuera de una PWA agregada a la pantalla de inicio, así
que no hace falta comprobar el modo standalone por separado.

El séptimo estado (`browser-error`) es Chromium empaquetado sin las claves de
Google API (Snap, Flatpak, algunos repos de distro Linux): `subscribe()`
falla con un `DOMException` `name: 'AbortError'` y `message: "Registration
failed - push service error"` aunque permiso, service worker y VAPID estén
perfectos — comprobado en producción con los cuatro puntos verificados uno
por uno, y la misma cuenta suscribiendo sin problema desde el teléfono y
desde otro navegador. `isBrowserPushServiceError()` en el hook distingue esto
de un fallo de servidor mirando `name`/`message` reales: los errores de
nuestro código siempre son `new Error(...)`, nunca `DOMException`, así que no
hay confusión posible entre ambos.

## Puntos de extensión

- **Nuevo tipo de notificación**: el enum vive en BD
  (`Enums<'notification_type'>` vía `@/types/database`); en la feature solo
  hay que asegurarse de que `notificationTypeLabel` (en `@/lib/utils`,
  compartido) tenga la entrada correspondiente. Si proyecta algo que no debe verse (legado
  o una agrupación que se oculte), también debe agregarse a `notification-visibility.ts`.
- **Nuevo destino de `ref_table`**: `refHref()` en `lib/notification-href.ts` **y** la rama de `notificationclick` en **los dos**
  service workers (`public/sw.js` y `src/app/api/sw/route.ts`); `src/app/api/sw/service-workers.test.ts` ejecuta los dos y fija el
  destino de cada `ref_table` (`china_units` → `/china/unidades/[id]`, `customs_declarations`, `leads`, `events` y `vehicles` →
  `/vehiculos/usa/[id]`, el mismo que `refHref`: `public/sw.js` abría `/vehiculos/[id]`, una ruta que no existe, hasta 2026-10-05).
- **Cambiar el límite de la campanita**: `BELL_LIMIT` en
  `queries/notifications.client.ts` (usado tanto por el fetch inicial como
  por el recorte al recibir un insert en tiempo real).
