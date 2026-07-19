# Agenda

## Propósito

Calendario de eventos del equipo (`/agenda`): reuniones, visitas y
compromisos, con visibilidad por evento (privado / todos los asesores /
asesores seleccionados) y estado (pendiente / completado / cancelado).

## Estructura de carpetas

```
agenda/
├── types.ts                          # ActionResult
├── actions.ts                        # createEvent, updateEventRecipients, setEventStatus
├── queries/
│   └── agenda-list.ts                # getAgendaData (server-only): advisors + eventos próximos/pasados
└── components/
    ├── event-card.tsx                # EventCard: tarjeta de un evento (presentación)
    └── agenda-parts/
        ├── index.tsx                 # NewEventForm: modal de creación
        └── event-actions.tsx         # EventActions: completar/cancelar
```

## Flujo de datos

`src/app/(dashboard)/agenda/page.tsx`: `requireProfile()` +
`getAgendaData(from, to)` (`queries/agenda-list.ts`) trae en paralelo la
lista de asesores activos (para el selector de destinatarios), los próximos
50 eventos no cancelados, y los eventos pasados/cancelados paginados. La
página pasa `createEvent` a `NewEventForm` y `setEventStatus` a
`EventCard`→`EventActions`. Las 3 actions de `actions.ts` hacen
`revalidatePath('/agenda')` en el servidor; los componentes cliente además
llaman `router.refresh()` tras éxito.

`updateEventRecipients` (cambiar destinatarios de un evento ya creado) está
definida en `actions.ts` pero no tiene consumidor en la UI actual — solo
`createEvent` (alta, con destinatarios iniciales si `visibility === 'selected'`)
y `setEventStatus` se usan hoy.

## Componentes/hooks principales

- **`agenda-parts/index.tsx` (`NewEventForm`)** — modal de alta: título,
  fechas, lugar, descripción, visibilidad y (si `selected`) checklist de
  asesores destinatarios.
- **`event-card.tsx` (`EventCard`)** — tarjeta de un evento con badges de
  estado/visibilidad; delega los botones de acción a `EventActions`.
- **`agenda-parts/event-actions.tsx` (`EventActions`)** — marcar
  completado/cancelado.

## Dependencias

- **`@/components/ui`** — `Field`, `Modal`, `PageHeader`, `EmptyState`,
  `PaginationBar`.
- **`@/features/auth/lib/auth`** (`requireProfile`) en la página de ruta.
- No consume ni es consumida por otras features de `src/features/`.

## Puntos de extensión

- **Nuevo campo del evento**: `queries/agenda-list.ts` ya trae `select('*')`
  de `events` (no requiere tocar el SELECT); agregar el input a
  `agenda-parts/index.tsx` y leerlo en `createEvent` (`actions.ts`).
- **Nuevo estado de evento**: el enum de `status` vive en BD; agregar la
  etiqueta a `statusLabel` en `event-card.tsx` y el botón correspondiente en
  `event-actions.tsx`.
- **Usar `updateEventRecipients`**: ya existe la action, solo falta un punto
  de UI que la invoque (p. ej. editar destinatarios desde `EventCard`).
