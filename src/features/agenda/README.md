# Agenda

## Propósito

Calendario de eventos del equipo (`/agenda`): reuniones, visitas y
compromisos, con visibilidad por evento (privado / todos los asesores /
asesores seleccionados) y estado (pendiente / completado / cancelado).

El listado se divide en dos pestañas —**Próximos** y **Pasados · cerrados**—
y cada item muestra solo nombre y fecha: el detalle completo y las acciones
viven en `EventQuickDrawer`, que se abre al pulsar el item.

## Estructura de carpetas

```
agenda/
├── types.ts                          # ActionResult, AgendaTab
├── actions.ts                        # createEvent, updateEventRecipients, setEventStatus
├── queries/
│   └── agenda-list.ts                # getAgendaData (server-only): advisors + eventos próximos/pasados
└── components/
    ├── agenda-tabs.tsx               # AgendaTabs: SegmentedControl sobre el searchParam ?tab=
    ├── agenda-list-client.tsx        # AgendaListClient: dueño del estado (qué evento abre el drawer)
    ├── event-card.tsx                # EventCard: item mínimo (nombre + fecha), clickable
    ├── event-quick-drawer/
    │   ├── event-quick-drawer.tsx    # EventQuickDrawer: cascarón sobre @/components/ui/drawer
    │   └── event-quick-drawer-body.tsx # Detalle: estado, visibilidad, fechas, lugar, descripción + acciones
    └── agenda-parts/
        ├── index.tsx                 # NewEventForm: modal de creación
        └── event-actions.tsx         # EventActions: completar/cancelar (`withLabels` en el drawer)
```

## Flujo de datos

`src/app/(dashboard)/agenda/page.tsx`: `requireProfile()` +
`getAgendaData(from, to)` (`queries/agenda-list.ts`) trae en paralelo la
lista de asesores activos (para el selector de destinatarios), los próximos
50 eventos no cancelados, y los eventos pasados/cancelados paginados. La
página elige qué lista renderizar según `?tab=` y pasa `createEvent` a
`NewEventForm` y `setEventStatus` a `AgendaListClient`→`EventQuickDrawer`→
`EventActions`. Las 3 actions de `actions.ts` hacen
`revalidatePath('/agenda')` en el servidor; los componentes cliente además
llaman `router.refresh()` tras éxito.

El tab vive en la URL, no en estado local: la paginación de "pasados" navega
por searchParams y un tab con estado interno se reiniciaría en cada página
(por eso `SegmentedControl` y no `DetailTabs`). `AgendaListClient` guarda el
**id** del evento abierto, no la fila, para que el drawer se re-derive de las
props frescas tras `router.refresh()`.

⚠️ Rarezas heredadas de `getAgendaData`, ahora más visibles con los tabs: un
evento futuro **cancelado** aparece en "Pasados" (por el `.or(...)`), uno futuro
**completado** sigue en "Próximos", y `upcoming` tiene un `.limit(50)` sin
paginación ni aviso. Corregirlo exige tocar la query.

`updateEventRecipients` (cambiar destinatarios de un evento ya creado) está
definida en `actions.ts` pero no tiene consumidor en la UI actual — solo
`createEvent` (alta, con destinatarios iniciales si `visibility === 'selected'`)
y `setEventStatus` se usan hoy.

## Componentes/hooks principales

- **`agenda-parts/index.tsx` (`NewEventForm`)** — modal de alta: título,
  fechas, lugar, descripción, visibilidad y (si `selected`) checklist de
  asesores destinatarios.
- **`agenda-tabs.tsx` (`AgendaTabs`)** — las dos pestañas; escribe `?tab=`.
- **`agenda-list-client.tsx` (`AgendaListClient`)** — renderiza los items y es
  dueño de qué evento tiene el drawer abierto.
- **`event-card.tsx` (`EventCard`)** — item mínimo: nombre + fecha de inicio.
- **`event-quick-drawer/`** — detalle completo (estado, visibilidad, rango de
  fechas, lugar, descripción) y las acciones del evento.
- **`agenda-parts/event-actions.tsx` (`EventActions`)** — marcar
  completado/cancelado. `withLabels` añade el texto junto al icono (drawer).

## Dependencias

- **`@/components/ui`** — `Field`, `Modal`, `PageHeader`, `EmptyState`,
  `PaginationBar`, `SegmentedControl`, `Drawer`.
- **`@/features/auth/lib/auth`** (`requireProfile`) en la página de ruta.
- No consume ni es consumida por otras features de `src/features/`.

## Puntos de extensión

- **Nuevo campo del evento**: `queries/agenda-list.ts` ya trae `select('*')`
  de `events` (no requiere tocar el SELECT); agregar el input a
  `agenda-parts/index.tsx` y leerlo en `createEvent` (`actions.ts`).
- **Nuevo estado de evento**: el enum de `status` vive en BD; agregar la
  etiqueta a `statusLabel` en `event-quick-drawer/event-quick-drawer-body.tsx`
  y el botón correspondiente en `event-actions.tsx` (`setEventStatus` ya acepta
  `'pending'`, así que un botón "Reabrir" no necesita tocar la action).
- **Usar `updateEventRecipients`**: ya existe la action, solo falta un punto
  de UI que la invoque (p. ej. editar destinatarios desde `EventCard`).
