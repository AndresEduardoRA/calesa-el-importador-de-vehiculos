# Notificaciones

## Propósito

Bandeja de notificaciones del usuario (subastas, cambios de estado, pagos,
recordatorios): una página de listado paginado (`/notificaciones`) y una
campanita en el topbar con vista rápida en tiempo real.

## Estructura de carpetas

```
notificaciones/
├── types.ts                          # ActionResult
├── actions.ts                        # markRead, markAllRead (RPC + revalidatePath)
├── queries/
│   ├── notifications-list.ts         # getNotificationsList (server-only, paginado)
│   └── notifications.client.ts       # fetchRecentNotifications + subscribeToNewNotifications (cliente)
├── hooks/
│   └── use-notifications-bell.ts     # useNotificationsBell: estado + fetch + realtime + marcar leídas
└── components/
    ├── notification-list.tsx         # NotificationList: listado completo de la página
    └── notifications-bell.tsx        # NotificationsBell: campanita del topbar (presentación pura)
```

## Flujo de datos

**Página** (`/notificaciones`): `getNotificationsList(from, to)`
(`queries/notifications-list.ts`) trae la página actual + el total, y la
página pasa `markRead`/`markAllRead` (`actions.ts`) directamente a
`NotificationList`. Cada mutación hace `revalidatePath('/notificaciones')` en
el servidor; el componente además llama `router.refresh()` tras cada acción.

**Campanita** (`NotificationsBell`, montada en `src/components/layout/topbar-app.tsx`,
fuera de esta feature): el hook `useNotificationsBell(userId)` hace el fetch
inicial (`fetchRecentNotifications`) y se suscribe a inserts en tiempo real
(`subscribeToNewNotifications`, canal Realtime de Supabase filtrado por
`recipient_id`) — ambos en `queries/notifications.client.ts` (cliente
browser, sin `'use server'`/`server-only`, mismo patrón que
`cotizaciones/queries/quote-comments.client.ts`). `markAll`/`markOne` del hook
llaman a las **mismas server actions** que usa la página
(`markRead`/`markAllRead` de `actions.ts`) y actualizan el estado local de
forma optimista — antes cada uno hacía su propia llamada RPC duplicada con el
cliente de browser; ahora hay un solo punto de mutación. El componente
`notifications-bell.tsx` solo retiene estado de presentación (`open` del
dropdown, click-outside, toggle de push vía `usePushSubscription`).

## Componentes/hooks principales

- **`notification-list.tsx` (`NotificationList`)** — listado paginado con
  botón "marcar todas" y "marcar leída" por ítem; agrupa el link de destino
  según `ref_table` (`vehicles`/`leads`/`events`).
- **`notifications-bell.tsx` (`NotificationsBell`)** — dropdown del topbar:
  últimas 15 notificaciones + contador de no leídas + toggle de
  notificaciones push.
- **`hooks/use-notifications-bell.ts`** — toda la lógica de datos de la
  campanita (fetch, realtime, marcar leídas), reutilizable independientemente
  del componente.

## Dependencias

- **`@/hooks/use-push-subscription`** (`usePushSubscription`) — toggle de
  push notifications, usado solo en `notifications-bell.tsx`.
- **`@/components/ui`** — `PageHeader`, `PaginationBar`.
- Montada desde `src/components/layout/topbar-app.tsx` (fuera de
  `src/features/`, con import relativo — no se tocó en este refactor por
  quedar fuera de la carpeta de la feature).
- No consume ni es consumida por otras features de `src/features/`.

## Puntos de extensión

- **Nuevo tipo de notificación**: el enum vive en BD
  (`Enums<'notification_type'>` vía `@/types/database`); en la feature solo
  hay que asegurarse de que `notificationTypeLabel` (en `@/lib/utils`,
  compartido) tenga la entrada correspondiente.
- **Nuevo destino de `ref_table`**: `refHref()` en `notification-list.tsx`.
- **Cambiar el límite de la campanita**: `BELL_LIMIT` en
  `queries/notifications.client.ts` (usado tanto por el fetch inicial como
  por el recorte al recibir un insert en tiempo real).
