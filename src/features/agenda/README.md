# Agenda

## Propósito

Calendario de eventos del equipo (`/agenda`): reuniones, visitas y
compromisos, con visibilidad por evento (privado / todos los asesores /
asesores seleccionados) y estado (pendiente / completado / cancelado).

La pantalla es un calendario con tres vistas —**Mes**, **Semana** y
**Día**— navegable con `‹`/`›`/`Hoy`. Cada evento se pinta como un chip
(Mes/Semana) o una `EventCard` (Día) coloreados por estado; el detalle
completo y las acciones siguen viviendo en `EventQuickDrawer`, que se abre
al pulsar cualquiera de los dos — **sin cambios**: el rediseño del drawer y
el alta de eventos son un prompt aparte, así que por ahora se reusan tal
cual.

## Estructura de carpetas

```
agenda/
├── types.ts                          # ActionResult
├── actions.ts                        # createEvent, updateEventRecipients, setEventStatus
├── lib/
│   ├── calendar-grid.ts              # cálculo puro de la grilla: mes/semana/día, navegación, formato de títulos
│   └── calendar-grid.test.ts
├── queries/
│   ├── agenda-list.ts                # getAgendaData (server-only) — intacta pero sin consumidor hoy, ver nota abajo
│   └── agenda-calendar.ts            # getAgendaCalendarData (server-only): asesores + eventos del rango visible
└── components/
    ├── event-card.tsx                # EventCard: item mínimo (nombre + fecha), clickable — usado por DayView
    ├── event-quick-drawer/
    │   ├── event-quick-drawer.tsx    # EventQuickDrawer: cascarón sobre @/components/ui/drawer
    │   └── event-quick-drawer-body.tsx # Detalle: estado, visibilidad, fechas, lugar, descripción + acciones
    ├── agenda-parts/
    │   ├── index.tsx                 # NewEventForm: modal de creación
    │   └── event-actions.tsx         # EventActions: completar/cancelar (`withLabels` en el drawer)
    └── agenda-calendar/
        ├── agenda-calendar-screen.tsx # AgendaCalendarScreen: único 'use client', dueño del estado
        ├── agenda-toolbar.tsx        # AgendaToolbar: ‹/›/Hoy + título + selector Mes/Semana/Día + NewEventForm
        ├── month-view.tsx            # MonthView: grilla 7×N
        ├── month-cell.tsx            # MonthCell: una celda (chips+"+N más" en desktop, puntos en mobile)
        ├── week-view.tsx             # WeekView: gutter de horas + 7 columnas, eventos posicionados por hora
        ├── day-view.tsx              # DayView: lista cronológica del día
        └── event-chip.tsx            # EventChip: versión compacta de EventCard para Mes/Semana
```

`queries/agenda-list.ts` (`getAgendaData`) queda **intacta y sin
consumidor**: paginaba por índice de fila (`.range()`), un mecanismo que no
tiene sentido para un calendario acotado por rango de fechas. Se dejó así a
propósito en vez de borrarla o refactorizarla — si en el futuro hace falta
un listado plano (ver "Qué se perdió" abajo), ya está.

## Flujo de datos

`src/app/(dashboard)/agenda/page.tsx` lee `?vista=` (`mes`/`semana`/`dia`,
default `mes`) y `?fecha=` (`YYYY-MM-DD`, default `boliviaToday()`) de
`searchParams` **crudos** — sin `nuqs`, mismo criterio que ya usaba
`?tab=` antes del calendario. Con eso calcula el rango de días visible
(`computeVisibleRange` de `lib/calendar-grid.ts` — en vista Mes es la
grilla completa con arrastre, no solo el mes calendario), lo convierte a
instantes UTC (`zonedInputToInstant(parseDateOnly(key)!, 'America/La_Paz')`
de `@/lib/dates`) y llama `getAgendaCalendarData(startISO, endISOExclusive)`.
Todo baja como props a `AgendaCalendarScreen`, que:

- Calcula la grilla de Mes (`computeMonthGrid`) y los días de Semana
  (`computeWeekDays`) una sola vez con `useMemo`, y arma el título del
  período (`formatMonthTitle`/`formatWeekTitle`/`formatDayTitle`).
- Navega con `router.push('/agenda?vista=…&fecha=…')` — `AgendaToolbar` solo
  invoca callbacks, no toca el router directamente.
- Es dueño de qué evento tiene el drawer abierto (`selectedId`, mismo patrón
  que usaba `AgendaListClient`: guarda el id, no la fila, para que el
  drawer se re-derive de las props frescas tras un `router.refresh()`).

La query no filtra por `status` (a diferencia de la vieja `upcoming`, que
excluía `cancelled` en silencio): el estado se comunica visualmente en la
grilla (color + tachado vía `EventChip`/`EVENT_STATUS_TOKENS`), no
recortando filas. Tampoco hay `.limit()` — el rango ya acota el volumen.

Las fechas nunca cruzan el borde Server→Client como `Date`, solo como
strings `"YYYY-MM-DD"`: un `Date` armado con getters locales en el
servidor daría componentes distintos si se releyera en el navegador (otra
zona/SO). Cada lado reconstruye su propio `Date` con `parseDateOnly` cuando
necesita hacer aritmética. Ubicar un evento en su celda usa
`boliviaDateKey(event.starts_at)` (`@/lib/dates`) — nunca la hora del
navegador ni la del servidor.

## Componentes principales

- **`agenda-calendar/agenda-calendar-screen.tsx` (`AgendaCalendarScreen`)**
  — dueño del estado; compone el toolbar, la vista activa y el drawer.
- **`agenda-calendar/agenda-toolbar.tsx` (`AgendaToolbar`)** — `‹/›/Hoy` +
  título + `SegmentedControl` Mes/Semana/Día + `NewEventForm`.
- **`agenda-calendar/month-view.tsx` + `month-cell.tsx`** — grilla 7×N con
  arrastre; hasta 3 chips por celda + "+N más" en desktop, hasta 3 puntos de
  color sin título en mobile.
- **`agenda-calendar/week-view.tsx`** — gutter de horas (07:00–19:00) + 7
  columnas, eventos posicionados por hora real (Bolivia), línea de "ahora"
  en la columna de hoy.
- **`agenda-calendar/day-view.tsx`** — lista cronológica simple del día
  (`EventCard`, sin modificar), con el vacío "Nada agendado este día".
- **`agenda-calendar/event-chip.tsx`** — versión compacta de `EventCard`
  para Mes/Semana, coloreada por estado.
- **`event-card.tsx` (`EventCard`)** — item mínimo: nombre + fecha de
  inicio. Usado hoy por `DayView` y por `AdvisorReminders` (dashboard).
- **`event-quick-drawer/`** — detalle completo y acciones del evento, sin
  cambios.
- **`agenda-parts/index.tsx` (`NewEventForm`)** — modal de alta, sin
  cambios.
- **`agenda-parts/event-actions.tsx` (`EventActions`)** — marcar
  completado/cancelado, sin cambios.

## Dependencias

- **`@/components/ui`** — `Field`, `Modal`, `PageHeader`, `EmptyState`,
  `SegmentedControl`, `Drawer`.
- **`@/hooks/use-media-query`** — degradación Mes → puntos en mobile
  (`<767px`).
- **`@/lib/dates`** — `boliviaToday`, `boliviaDateKey`, `parseDateOnly`,
  `serializeDateOnly`, `instantToZonedInput`, `zonedInputToInstant`.
- **`@/features/auth/lib/auth`** (`requireProfile`) en la página de ruta.
- Sin librerías nuevas: la grilla (`lib/calendar-grid.ts`) es aritmética de
  `Date` vanilla, sin `date-fns`/`date-fns-tz` — solo `@/lib/dates` (que ya
  dependía de ambas) resuelve las conversiones de zona horaria.
- No consume ni es consumida por otras features de `src/features/`.

## Qué se perdió al reemplazar el listado por el calendario

La pestaña "Pasados" daba una vista plana, sin límite de mes, de **todos**
los eventos pasados/cancelados a la vez (paginada de a 20). Navegar con
`‹`/`›` obliga a revisar período por período — ya no hay una forma de ver
"todo lo cancelado en los últimos 6 meses" de un vistazo. No se reemplazó
por nada: es un trade-off deliberado de pasar a una UI de calendario, no un
descuido. `queries/agenda-list.ts` sigue intacta si en algún momento hace
falta reconstruir algo parecido.

## Puntos de extensión

- **Nuevo campo del evento**: `queries/agenda-calendar.ts` ya trae
  `select('*')` de `events` (no requiere tocar el SELECT); agregar el input
  a `agenda-parts/index.tsx` y leerlo en `createEvent` (`actions.ts`).
- **Nuevo estado de evento**: el enum de `status` vive en BD; agregar el
  color a `EVENT_STATUS_TOKENS` (`agenda-calendar/event-chip.tsx`), la
  etiqueta a `statusLabel` en `event-quick-drawer-body.tsx` y el botón
  correspondiente en `event-actions.tsx`.
- **Resolución de solapamiento en Semana**: dos eventos simultáneos hoy se
  superponen visualmente (`computeWeekEventLayout` no reparte columnas) —
  no se resolvió a propósito, mismo comportamiento que el prototipo.
- **Filtro por asesor**: no existe hoy en ningún lado (ni en la query ni en
  el toolbar) — si el negocio lo pide, la lista de `advisors` que ya trae
  `getAgendaCalendarData` es el punto de partida.
- **Detalle inline en Día**: cuando llegue el rediseño del drawer, `DayView`
  es un candidato natural para absorberlo inline en vez de abrir un panel
  lateral, dado que ya es una lista vertical.
- **Usar `updateEventRecipients`**: ya existe la action, solo falta un punto
  de UI que la invoque.
