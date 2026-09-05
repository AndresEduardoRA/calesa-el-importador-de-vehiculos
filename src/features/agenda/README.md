# Agenda

## Propósito

Calendario de eventos del equipo (`/agenda`): reuniones, visitas y
compromisos, con visibilidad por evento (privado / todos los asesores /
asesores seleccionados) y estado (pendiente / completado / cancelado).

⚠️ Desde `20260904060000`, **`visibility`/`event_recipients` ya no son los
únicos que deciden quién lee un evento** — hay una quinta rama en
`"events: leer"`. Lo que sí siguen decidiendo, y en exclusiva, es qué entra
en esta pantalla: ver
[Quién ve un evento](#️-quién-ve-un-evento-la-policy-es-compartida-la-agenda-no).

La pantalla es un calendario con tres vistas —**Mes**, **Semana** y
**Día**— navegable con `‹`/`›`/`Hoy`. Cada evento se pinta coloreado por
estado: un chip (Mes/Semana) o una fila (`DayEventRow`, Día). El detalle, la
edición y el alta viven todos en un único drawer (`event-quick-drawer/`,
export `EventQuickDrawer`) que se abre al pulsar un evento, una celda de
Mes (botón "+" en hover, solo desktop) o "Nuevo evento" — mismo panel
lateral en tres modos (ver/editar/crear), no tres UIs distintas.

## Estructura de carpetas

```
agenda/
├── types.ts                          # ActionResult
├── actions.ts                        # createEvent, updateEventRecipients, setEventStatus, updateEvent, deleteEvent + createAgendaTask, reassignAgendaTask, updateAgendaTask, setTaskStatus (tareas)
├── hooks/
│   └── use-now.ts                    # useNow(): instante ISO vivo (tick cada 60s) — decide si una tarea pendiente está vencida
├── lib/
│   ├── calendar-grid.ts              # cálculo puro de la grilla: mes/semana/día, navegación, formato de títulos y de subtítulo de período, posicionamiento en Semana (bloques de evento y puntos de tarea)
│   ├── calendar-grid.test.ts
│   ├── event-permissions.ts          # canManageEvent, resolveStatusActions — puro, con test
│   ├── event-permissions.test.ts
│   ├── event-status.ts               # EVENT_STATUS_TREATMENT (label+bg+fg+dot+dotOpacity), EVENT_STATUS_ORDER, eventChipDimOpacity — puro, único origen del tratamiento visual por estado
│   ├── event-status.test.ts
│   ├── event-visibility.ts           # EVENT_VISIBILITY_TREATMENT (label+description), EVENT_VISIBILITY_ORDER — único origen de la etiqueta de visibilidad
│   ├── event-visibility.test.ts
│   ├── task-permissions.ts           # canManageTask (3 ramas de "tasks: editar", la 3ª certificada por el caller), resolveTaskStatusActions — hermano de event-permissions.ts, sin rama admin/owner
│   ├── task-permissions.test.ts
│   ├── task-status.ts                # TaskVisualStatus ('overdue'|FollowUpStatus), TASK_STATUS_TREATMENT, resolveTaskVisualStatus, taskChipDimOpacity — hermano de event-status.ts
│   └── task-status.test.ts
├── queries/
│   ├── agenda-calendar.ts            # getAgendaCalendarData (rango visible) + getAgendaHeaderCounts (hoy/esta semana reales, para el chip del header) — solo eventos
│   └── agenda-tasks.ts               # getAgendaTasksData: tareas del responsable+creador en el rango visible, + conversationIdByTask
└── components/
    ├── event-card.tsx                # EventCard: item mínimo (nombre + fecha), clickable — genérica, la usa AdvisorReminders (no DayView)
    ├── event-quick-drawer/           # el drawer único de eventos: ve, edita, crea, borra
    │   ├── event-quick-drawer.tsx    # EventQuickDrawer: shell — decide view/edit/create, useConfirm() para "Eliminar"
    │   ├── event-drawer-view.tsx     # Solo lectura: estado, visibilidad, fecha, lugar, responsable, notas
    │   ├── event-drawer-form.tsx     # Alta/edición embebida — botón submit vive en el footer del Drawer (form={id})
    │   └── event-actions-row.tsx     # Footer en modo vista: primaria a ancho completo + Editar + menú "⋯" (Cancelar/Duplicar/Eliminar), gate de permisos visible
    ├── task-quick-drawer/            # el drawer único de tareas: ve, edita, crea, marca hecha — sin duplicar/borrar/reasignar
    │   ├── task-quick-drawer.tsx     # TaskQuickDrawer: shell, mismo patrón que EventQuickDrawer, sin useConfirm() (no hay borrar)
    │   ├── task-drawer-view.tsx      # Solo lectura: vence, responsable, creado por (si difiere), notas, enlace "Volver a la conversación" si aplica
    │   ├── task-drawer-form.tsx      # Alta/edición embebida — "Para quién" solo al crear (GRANT UPDATE no incluye assignee_id)
    │   └── task-actions-row.tsx      # Footer en modo vista: una sola acción de estado + Editar, sin kebab
    ├── agenda-parts/
    │   ├── index.tsx                 # NewEventForm: modal de alta standalone (usado hoy solo por /dashboard), sin cambios de API
    │   ├── event-form-fields.tsx     # EventFormFields: campos del form, extraídos para reusar en NewEventForm y en el drawer
    │   └── task-form-fields.tsx      # TaskFormFields: título/vence(requerido)/notas — sin campo de responsable
    └── agenda-calendar/
        ├── agenda-calendar-screen.tsx # AgendaCalendarScreen: único 'use client', dueño del estado de AMBOS drawers (evento y tarea, independientes) — también monta PageHeader
        ├── agenda-header-actions.tsx # AgendaHeaderActions: chip "N hoy · N esta semana" (solo eventos) + botones "Nueva tarea"/"Nuevo evento"
        ├── agenda-toolbar.tsx        # AgendaToolbar: primera fila de la card — título de período + subtítulo (conteo) + ‹/›/Hoy + selector Mes/Semana/Día
        ├── month-view.tsx            # MonthView: grilla 7×N, agrupa eventos y tareas por día
        ├── month-cell.tsx            # MonthCell: chips+"+N más" en desktop (+ botón "+" en hover), puntos en mobile — eventos y tareas mezclados, ordenados por hora
        ├── week-view.tsx             # WeekView: gutter de horas + 7 columnas, eventos posicionados por hora (bloque) y tareas por instante (punto, altura fija)
        ├── day-view.tsx              # DayView: lista cronológica del día, filas DayEventRow/TaskRow mezcladas por hora
        ├── day-event-row.tsx         # DayEventRow: fila rica (barra de estado, hora, título+badge, meta, chevron) — hermana de EventChip, no de EventCard
        ├── task-row.tsx              # TaskRow: hermana de DayEventRow para tareas — hora+"Vence" en vez de duración, checkbox en vez de visibilidad
        ├── event-chip.tsx            # EventChip: versión compacta de EventCard para Mes/Semana, coloreada por estado
        ├── task-chip.tsx             # TaskChip: hermana de EventChip — glifo de checkbox, borde punteado en Semana (altura fija, no proporcional a duración)
        └── status-legend.tsx         # StatusLegend: leyenda de los 3 estados DE EVENTO, debajo de la card — sin cambios, ver "Tareas en el calendario" abajo
```

`agenda-parts/index.tsx` (`NewEventForm`) sigue siendo un modal
autocontenido (trigger + `Modal`) con su API pública sin cambios — hoy solo
lo usa `src/features/dashboard/components/advisor-reminders.tsx`. La
pantalla `/agenda` ya no lo monta: su botón "Nuevo evento" abre el drawer
en modo alta.

## Flujo de datos

`src/app/(dashboard)/agenda/page.tsx` lee `?vista=` (`mes`/`semana`/`dia`,
default `mes`) y `?fecha=` (`YYYY-MM-DD`, default `boliviaToday()`) de
`searchParams` **crudos** — sin `nuqs`. Con eso calcula el rango de días
visible (`computeVisibleRange`), lo convierte a instantes UTC
(`zonedInputToInstant(parseDateOnly(key)!, 'America/La_Paz')`) y llama
`getAgendaCalendarData(startISO, endISOExclusive)`. En paralelo calcula el
rango de "hoy" (`computeVisibleRange('dia', ...)`) y de la semana real que
contiene hoy (`computeVisibleRange('semana', ...)`, **no** la vista/fecha
que esté navegando el usuario) y llama `getAgendaHeaderCounts(...)` para el
chip del header — dos `count`-only queries independientes del rango visible
de `events`, necesarias porque ese rango está acotado a la vista activa (en
Día es un solo día, insuficiente para "esta semana"; y si el usuario navegó
a otro mes/semana, "hoy" ni siquiera cae dentro). También captura
`profile = await requireProfile()` (antes se descartaba) para el gate de
permisos. Todo baja como props a `AgendaCalendarScreen`, que:

- Monta `PageHeader` (título "Agenda" + `AgendaHeaderActions` como
  `action`) — vive acá y no en `page.tsx` porque el botón "Nuevo evento"
  del header tiene que disparar el mismo `openCreate` que el resto de la
  pantalla, y `page.tsx` (Server Component) no puede compartir estado de
  React con un client component hermano.
- Calcula la grilla de Mes/Semana con `useMemo`, arma el título del período
  y su subtítulo (conteo de eventos vía `formatPeriodSubtitle` — en Mes,
  excluyendo el arrastre de meses vecinos con `inCurrentMonthDateKeys`).
- Navega con `router.push('/agenda?vista=…&fecha=…')`.
- Es dueño de **qué** mostrarle al drawer: `selectedId` (ver/editar un
  evento existente) o `createDateKey` (alta, con la fecha por defecto ya
  resuelta — hoy desde la barra o Día, la de la celda desde un "+" de Mes).
  El drawer en sí decide internamente si está en modo vista o edición.

La query no filtra por `status`: el estado se comunica visualmente en la
grilla (color + tachado), no recortando filas. Tampoco hay `.limit()` — el
rango ya acota el volumen. Además de `events`/`advisors`,
`getAgendaCalendarData` trae dos queries de seguimiento **acotadas a los
ids de los eventos ya traídos** (nunca un fetch sin acotar, mismo criterio
que documenta `CLAUDE.md`): `creators` (nombre de quien creó cada evento,
para "Responsable" — acotado a los `created_by` distintos presentes) y
`recipientsByEvent` (destinatarios por evento, para precargar el checklist
al editar — acotado a los eventos con `visibility === 'selected'`).

Las fechas nunca cruzan el borde Server→Client como `Date`, solo como
strings `"YYYY-MM-DD"`. Ubicar un evento en su celda usa
`boliviaDateKey(event.starts_at)` — nunca la hora del navegador ni la del
servidor.

## Componentes principales

- **`agenda-calendar/agenda-calendar-screen.tsx` (`AgendaCalendarScreen`)**
  — dueño del estado; monta `PageHeader` + `AgendaHeaderActions`, compone la
  card (toolbar + vista activa) y el drawer.
- **`agenda-calendar/agenda-header-actions.tsx` (`AgendaHeaderActions`)** —
  vive en el `action` de `PageHeader`, no en la card: chip "N hoy · N esta
  semana" (siempre real, ver `getAgendaHeaderCounts`) + el único botón
  primario de la pantalla, "Nuevo evento" (abre el drawer en modo alta, ya
  no monta `NewEventForm`).
- **`agenda-calendar/agenda-toolbar.tsx` (`AgendaToolbar`)** — primera fila
  de la card del calendario (no una fila suelta por encima): título del
  período + subtítulo con el conteo de eventos de esa vista, `‹/›/Hoy`, y
  `SegmentedControl` Mes/Semana/Día empujado a la derecha (`ml-auto`).
- **`agenda-calendar/month-view.tsx` + `month-cell.tsx`** — grilla 7×N con
  arrastre; hasta 3 chips por celda + "+N más" en desktop (clic en la celda
  navega a Día; botón "+" en hover abre alta con esa fecha), hasta 3 puntos
  de color sin título en mobile — los puntos leen `EVENT_STATUS_TREATMENT`
  directo (`dot`+`dotOpacity`), sin pasar por `EventChip`. Ya no envuelve su
  propio borde de card — lo da el wrapper compartido de
  `AgendaCalendarScreen` (mismo card que `AgendaToolbar`).
- **`agenda-calendar/event-chip.tsx` (`EventChip`)** — versión compacta para
  Mes (chip con punto + título) y Semana (bloque con borde izquierdo +
  rango horario), coloreada por estado vía `EVENT_STATUS_TREATMENT`
  (`lib/event-status.ts`, único origen — ver más abajo). `dim` (celda de
  arrastre en Mes) atenúa el chip entero con `eventChipDimOpacity`, que
  **no** sale de esa misma función pura por diseño: un evento cancelado ya
  llega atenuado por sus propios tokens, sumarle la atenuación del arrastre
  lo dejaba ilegible — la función corta esa doble atenuación devolviendo 1
  cuando el estado es `cancelled`.
- **`agenda-calendar/status-legend.tsx` (`StatusLegend`)** — leyenda de los
  tres estados debajo de la card (no dentro), sin props: itera
  `EVENT_STATUS_ORDER` y pinta un cuadrado (`dot`+`dotOpacity`) + `label` de
  `EVENT_STATUS_TREATMENT`. Se monta siempre, sin togglear por vista (Mes/
  Semana/Día) — el prototipo tampoco la esconde en Día.
- **`agenda-calendar/week-view.tsx`** — gutter de horas dinámico (piso
  07:00–20:00, se estira hacia arriba/abajo si hay eventos de la semana
  fuera de esa franja vía `computeWeekViewHourRange`) + 7 columnas, eventos
  posicionados por hora real (Bolivia), línea de "ahora". Conserva su propio
  `overflow-x-auto` (scroll horizontal de la grilla de horas), pero ya no su
  borde de card — mismo motivo que `month-view.tsx`.
- **`agenda-calendar/day-view.tsx`** — lista cronológica del día, una
  `DayEventRow` por evento (ya no `EventCard`, que se queda sin tocar y sin
  consumidores acá — sigue viva solo en `AdvisorReminders`). Vacío "Sin
  eventos este día" con la fecha (`formatDayTitle`, primera letra en
  minúscula) y un botón secundario "Agendar evento" que abre el alta con
  esa fecha (`EmptyState` ya soportaba `description`/`action`, no hizo
  falta tocarlo). `AgendaCalendarScreen` la envuelve en un
  `<div className="p-4">` para que respire dentro de la card compartida.
- **`agenda-calendar/day-event-row.tsx` (`DayEventRow`)** — fila rica de la
  vista Día: barra de color por estado a la izquierda (`dot`+`dotOpacity`
  de `EVENT_STATUS_TREATMENT`, igual criterio que `EventChip`), bloque de
  hora (`formatEventClockTime`/`formatEventTimeMeta`, `calendar-grid.ts`),
  título + badge de estado, línea de meta (lugar · responsable ·
  visibilidad) y chevron. El color del título **no** sale de `tokens.fg`
  (ese es el contraste del badge) — es `--color-ink` normal, o
  `--color-ink-faint` + tachado si `cancelled`, mismo criterio que el
  prototipo (que también separa `titleColor` de `ev.fg`). La línea de meta
  arma sus partes como array y filtra las ausentes antes de intercalar
  separadores — un `responsibleName` en `null` (creador fuera de
  `creators`) no imprime ni "undefined" ni un separador colgando; sin lugar
  dice "Sin lugar". Recibe `responsibleName` ya resuelto por `DayView`
  desde `creatorsById` (el mismo Map que arma `AgendaCalendarScreen` para
  "Responsable" en el drawer — sin query nueva).
- **`event-quick-drawer/event-quick-drawer.tsx` (`EventQuickDrawer`)** —
  shell del drawer único: decide vista/edición/alta, dueño de `useConfirm()`
  para "Eliminar". Todas las capacidades nuevas (`onCreate`/`onUpdate`/
  `onDelete`/`currentProfile`/`creatorName`/`recipientsByEvent`) son props
  **opcionales y aditivas** — `advisor-reminders.tsx` (dashboard) sigue
  pasando solo `event`/`onClose`/`onStatus` y se comporta exactamente igual
  que antes (ver/estado, sin editar/eliminar/responsable/alta, sin gate de
  permisos). El nombre de carpeta/export se mantuvo (`EventQuickDrawer`) a
  propósito, aunque "Quick" ya describe menos: renombrar hubiese tocado
  `advisor-reminders.tsx` sin necesidad real.
- **`event`/`task` tipados como `Pick<>`, no la fila completa (2026-09-05,
  para que `chat` los reuse)** — `EventQuickDrawer` acepta
  `EventQuickDrawerEvent` (`Pick<EventRow, ...>` con exactamente los campos
  que `EventDrawerView`/`canManageEvent`/`eventInitialValues` tocan, no
  `EventRow` entero) y `TaskQuickDrawer` acepta `TaskQuickDrawerTask`
  (ídem sobre `Task`, con `due_at: string | null`, ver "Tareas en el
  calendario"). Cambio puramente de tipos, backward-compatible: `EventRow`/
  `AgendaTask` completos siguen siendo asignables (son un subconjunto), así
  que `AgendaCalendarScreen` no cambió una línea. También ganaron
  `viewExtra?: React.ReactNode` — slot opcional tras la vista, que `chat`
  usa para "Ver en agenda" (no tendría sentido en `/agenda`, que no lo pasa).
- **Rediseño visual del drawer (siguiendo `docs/rediseno-v2/Agenda
Rediseño.dc.html`)** — el calendario (Mes/Semana/Día, `EventChip`,
  `DayEventRow`) ya tenía el lenguaje visual del prototipo de un trabajo
  previo; el drawer de detalle/edición era lo único que le faltaba. Cambios,
  todos visuales — ninguno toca `event-permissions.ts`/`event-status.ts`/
  `event-visibility.ts`, que se siguen consumiendo tal cual:
  - **`Drawer` (`@/components/ui/drawer.tsx`)** — `title` pasó de `string` a
    `React.ReactNode` (cambio de tipo aditivo, cero riesgo para sus ~20
    consumidores) para poder tachar el título cuando el evento está
    `cancelled`, sin agregar un slot nuevo.
  - **La pill de estado se mudó al header del `Drawer`** (`headerExtra` de
    `EventQuickDrawer`, mismo slot que ya usa `vehicle-quick-drawer.tsx` para
    su `OriginTag`) — con color real (`EVENT_STATUS_TREATMENT[...].bg/fg`,
    igual criterio que `DayEventRow`/`EventChip`), no el `badge` gris plano
    de antes. La pill de visibilidad **no** entró al header: dos pills +
    título + botón de cerrar amontona a 380px, así que la visibilidad se
    dobló en la línea de meta de la tarjeta "Cuándo" (ver abajo) — sigue a
    un vistazo, solo que no compite por espacio en la franja fija.
  - **`event-quick-drawer/event-drawer-view.tsx`** — las filas sueltas con
    ícono (`CalendarClock`/`MapPin`/`User`) se reemplazaron por una tarjeta
    "Cuándo" (borde, sin sombra): rango horario grande en mono
    (`formatEventClockTime`, `lib/calendar-grid.ts`) + una línea de meta
    (`formatDayTitle(boliviaDateKey(...))` · duración vía
    `formatDurationShort` · `EVENT_VISIBILITY_TREATMENT[...].label`), y
    debajo Lugar/Responsable como filas de grilla independientes (cada una
    su propio `grid grid-cols-[88px_1fr]`, no una grilla compartida — así
    omitir "Responsable" cuando no hay `creatorName` no deja huecos). Lugar
    y Notas siguen siempre visibles con texto de respaldo si están vacíos;
    Notas perdió la caja con borde que tenía (el prototipo la muestra como
    texto plano). Sin íconos en el cuerpo — el prototipo tampoco los usa ahí.
- **`event-quick-drawer/event-actions-row.tsx`** — footer en modo vista, con
  jerarquía real: una sola acción primaria a ancho completo
  (`resolveStatusActions(status).primary` — "Marcar completado" en
  `pending`, "Reabrir evento" en `completed`/`cancelled`), "Editar" como
  secundaria al lado (si hay `onEdit`), y un botón "⋯" que abre un menú con
  "Cancelar evento" (solo si `resolveStatusActions(status).menu` lo ofrece —
  hoy solo en `pending`), "Duplicar" (solo si hay `onDuplicate`) y, tras un
  separador, "Eliminar evento" en rojo (solo si hay `onDelete`). El "⋯" en sí
  **solo se renderiza si el menú tiene al menos un ítem** — en
  `advisor-reminders.tsx` (sin `onDuplicate` ni `onDelete`) un evento
  `completed`/`cancelled` no ofrece nada y el kebab desaparece, en vez de
  mostrar un menú de un solo ítem deshabilitado. El menú es casero
  (`<div role="menu">` + hook compartido, no un primitivo del proyecto — ver
  más abajo). Gate de permisos visible (`canManageEvent`) aplicado al botón
  primario/"Editar"/"⋯" — deshabilitado con motivo, nunca oculto sin
  explicar; "Duplicar" no lo respeta a propósito (crea un evento nuevo,
  nunca toca el original, así que no hace falta poder "gestionar" este para
  duplicarlo). Su `STATUS_ICON` (Check/X/RotateCcw) **no** sale de
  `lib/event-status.ts` — a propósito: mapea el _estado destino_ de la
  acción (`primary.target`, qué ícono lleva el botón), no el estado _actual_
  del evento mostrado. Es un concepto distinto de `EVENT_STATUS_TREATMENT`
  (tratamiento visual de un estado ya asignado), así que no cuenta como una
  copia duplicada de la etiqueta de estado. El botón primario ya no es
  siempre `btn-copper` (azul): distingue por `primary.target` — "Marcar
  completado" (`target: 'completed'`) sigue azul, pero "Reabrir evento"
  (`target: 'pending'`, cuando el evento ya está `completed`/`cancelled`)
  pasa a `btn-secondary` (neutro, la misma clase que "Editar") — reabrir no
  es la acción más "primaria" posible sobre un evento ya cerrado, a
  diferencia de completarlo.
- **"Duplicar"** reabre el drawer en modo alta (`creating`, el mismo que
  "Nuevo evento") con `EventFormInitialValues` precargado desde el evento
  abierto — título tal cual (sin prefijo), lugar, notas, visibilidad,
  destinatarios (`recipientsByEvent[event.id]`) y misma fecha/hora. No es un
  cuarto modo del drawer: `event-quick-drawer.tsx` arma ese `initial` con la
  misma transformación que ya usaba para editar (`eventInitialValues`, único
  cálculo compartido por ambos), y `agenda-calendar-screen.tsx` lo guarda en
  `createDraft.initial` — `EventDrawerForm` lo fusiona con el default de
  `defaultDateKey` (gana el de duplicar si está presente). El nuevo evento
  nace siempre `pending`: `EventFormInitialValues` no tiene campo de estado
  y `createEvent` nunca lo lee, así que es estructuralmente imposible
  heredar `completed`/`cancelled`. Guardar llama `onCreate` (nunca
  `onUpdate`/`onStatus` sobre el original); cancelar la alta solo cierra el
  drawer, sin invocar ningún server action.
- **`event-quick-drawer/event-drawer-form.tsx`** — alta/edición embebida:
  mismos campos que `NewEventForm` vía `EventFormFields`, botón de submit
  en el `footer` del `Drawer` asociado por `form={id}` (atributo HTML, no
  anidamiento de React — `Drawer` renderiza `children` y `footer` como
  hermanos). El título del `Drawer` en modo edición pasó de mostrar
  `event.title` a decir "Editar evento" (alta ya decía "Nuevo evento"),
  siguiendo al prototipo; y el body arranca con "Los campos con * son
  obligatorios." — el prototipo lo pone en el header fijo del drawer, pero
  como `Drawer` no tiene un slot de subtítulo, va como primera línea del
  body en vez de forzar uno nuevo en un componente compartido por ~20
  consumidores.
- **`agenda-parts/event-form-fields.tsx` (`EventFormFields`)** — campos del
  formulario, extraídos de `NewEventForm` para reusar en el drawer.
  `starts_at`/`ends_at` se eligen con `DateTimePicker`
  (`@/components/ui/date-time-picker`, controlado); `ends_at` vive detrás de
  un `Switch` "Definir hora de fin" con 4 atajos de duración (30 min/1h/1h30/
  2h, "activo" = coincidencia exacta de minutos — la cuenta la hace
  `formatDurationShort` de `lib/calendar-grid.ts`, antes duplicada local
  como `formatDuration`). La visibilidad se elige con
  tres tarjetas radio (Privado/Todo el equipo/Seleccionados) en vez de un
  `<select>` — `VISIBILITY_OPTIONS` se arma desde
  `EVENT_VISIBILITY_ORDER`/`EVENT_VISIBILITY_TREATMENT` (`lib/
event-visibility.ts`) en vez de tener sus propios literales; la etiqueta de
  "seleccionados" pasó de "Asesores seleccionados" a "Seleccionados" al
  consolidar (coincidía con `event-drawer-view.tsx` salvo por esa palabra de
  más). Ninguno de los dos primitivos (`DateTimePicker`, `Switch`)
  emite un `<input>` nativo, así que cada campo viaja al `FormData` por un
  `<input>` puente propio (mismo string local `"YYYY-MM-DDTHH:mm"` de
  siempre) — ver el gotcha de abajo antes de tocar esos puentes. El campo
  "Descripción" pasó a llamarse "Notas" en la UI (coincide con el heading
  del drawer de detalle); el `name="description"` del `<input>` puente no
  cambió. Tres separadores de sección uppercase ("Cuándo"/"Detalles"/"Quién
  lo ve", mismo look que ya usaba el label "Notas" del drawer de detalle)
  parten el formulario largo; el checklist de asesores (visibilidad
  "Seleccionados") pasó de checkboxes nativos en lista a filas con checkbox
  cuadrado propio + hover, siguiendo al prototipo — pero **sin** el rol de
  cada asesor que sí muestra el prototipo ("Asesor"/"Logística"...): el prop
  `advisors: {id, full_name}[]` no trae ese dato, y agregarlo es un cambio de
  query (fuera de un rediseño solo visual del drawer).
  Como `EventFormFields` también la usa `NewEventForm`
  (`agenda-parts/index.tsx`, el modal de alta de `/dashboard`), estos
  cambios visuales se ven ahí también — efecto colateral esperado
  (consistencia), no una regresión.
- **`event-card.tsx` (`EventCard`)** — item mínimo: nombre + fecha de
  inicio. Usada por `AdvisorReminders` (dashboard) — **ya no** por
  `DayView`, que pasó a `DayEventRow` (ver arriba). Sin cambios: sigue
  siendo genérica (sin estado/lugar/responsable), la reusa el feed de
  recordatorios del asesor para follow-ups de leads/vehículos.
- **`agenda-parts/index.tsx` (`NewEventForm`)** — modal de alta standalone,
  API pública sin cambios (usado hoy solo desde `/dashboard`).

## Dependencias

- **`@/components/ui`** — `Field`, `Modal`, `PageHeader`, `EmptyState`,
  `SegmentedControl`, `Drawer` (con su prop `footer`), `use-confirm`.
- **`@/hooks/use-media-query`** — degradación Mes → puntos en mobile.
- **`@/lib/dates`** — `boliviaToday`, `boliviaDateKey`, `parseDateOnly`,
  `serializeDateOnly`, `instantToZonedInput`, `zonedInputToInstant`,
  `instantToLocalInput`, `localInputToISO`.
- **`@/features/auth/lib/auth`** (`requireProfile`) en la página de ruta —
  el `Profile` devuelto ahora se usa también para el gate de permisos.
- Sin librerías nuevas.
- Consumida por `dashboard` (`EventCard`, `EventQuickDrawer`, `NewEventForm`,
  `createEvent`, `setEventStatus`) y por `chat` (ver el bullet siguiente y
  su propio README, sección "Fichas operables") — nunca al revés, y nunca
  contra el barrel raíz de esta feature (siempre submódulos concretos,
  `components/event-quick-drawer`, `lib/personal-agenda`, etc., regla de
  `CLAUDE.md`).
- **`chat` comparte la tabla `events` y su policy de lectura**, sin que haya
  un import entre las dos **para eso** (la lectura de la ficha sigue siendo
  100% RLS, no TS): un evento creado desde el chat es una fila normal de
  `events` (`create_chat_event`, `20260904060000`) y el chat le agregó una
  quinta rama a `"events: leer"`. Es la dependencia menos visible que tiene
  esta feature y la que ya causó una fuga — ver
  [Quién ve un evento](#️-quién-ve-un-evento-la-policy-es-compartida-la-agenda-no).
  Mismo criterio para tareas: `getAgendaTasksData` lee `chat_messages`
  (columnas `task_id`/`conversation_id`, sin importar nada de `chat/`) solo
  para saber a qué conversación volver — una lectura acotada a los ids de
  tareas ya traídas, nunca al revés.
- **`chat` sí importa código de acá, a propósito** (agregado al abrir el
  drawer de una ficha desde el chat, ver su README): los componentes
  `event-quick-drawer`/`task-quick-drawer` completos (`event`/`task` ahora
  tipados como el `Pick<>` mínimo que sus vistas tocan, no `EventRow`/
  `AgendaTask` enteros — así una ficha más angosta como la del chat encaja
  sin traer columnas de más; `AgendaCalendarScreen` sigue pasando la fila
  completa sin cambios, es un superconjunto), las actions `setEventStatus`/
  `setTaskStatus`, el hook `useNow`, y dos módulos nuevos expuestos
  puntualmente para ese caso: `lib/personal-agenda.ts`
  (`isEventInPersonalAgenda`/`isTaskInPersonalAgenda`, espeja en TS las
  mismas 4 ramas no-chat de `can_see_event_directly` — para que "Ver en
  agenda" desde el chat no linkee a un día vacío) y
  `queries/event-recipients.client.ts` (`amIEventRecipient`, envuelve el RPC
  `is_event_recipient` ya otorgado a `authenticated`). `/agenda` también
  ganó `?evento=`/`?tarea=` como params opcionales (`page.tsx` +
  `AgendaCalendarScreen`) para que ese link abra el drawer ya seleccionado,
  no solo la fecha correcta.
- **`canManageTask` gana un tercer parámetro, `canAccessViaChat`
  (2026-09-05)** — la tercera rama de `"tasks: editar"`
  (`can_access_task(id)`), que la función no puede recalcular por sí sola
  (depende de membresía de conversación, no de `task`) y que el caller
  certifica explícitamente. Corrige un diseño previo donde `chat` evitaba
  el gate real omitiendo `currentProfile` en vez de pasarle esta
  información — `TaskQuickDrawer` ahora exige `currentProfile` siempre
  (dejó de ser opcional: los dos consumidores que existen, éste y `chat`,
  siempre lo tienen) y ambos le pasan exactamente las mismas props.
  `lib/task-permissions.sql-parity.test.ts` fija la equivalencia entre las
  tres ramas de `canManageTask` y las de `"tasks: editar"` contra las
  migraciones reales.

## ⚠️ Quién ve un evento: la policy es compartida, la agenda no

`"events: leer"` **no es una policy de esta feature aunque `events` sea su
tabla**. Hoy tiene cinco ramas, y la quinta no la puso agenda:

```sql
deleted_at IS NULL AND (
  created_by = auth.uid()                                  -- 1
  OR get_my_role() = ANY (ARRAY['admin','owner'])          -- 2
  OR visibility = 'public'                                 -- 3
  OR (visibility = 'selected' AND is_event_recipient(id))  -- 4
  OR can_access_event(id)                                  -- 5  ← chat
)
```

La rama 5 (`can_access_event`, `20260904060000`) da lectura a cualquier
miembro de una conversación donde se posteó la **ficha** de ese evento, sin
mirar `visibility`. Existe para que un evento creado desde el chat abra su
tarjeta para los demás miembros; es correcta para ese uso.

**El problema fue delegarle también el filtrado de esta pantalla.**
`getAgendaCalendarData` hacía `.select('*')` sobre `events` confiando el 100%
del recorte a la policy, así que un evento `private` creado en un grupo de
chat aparecía en el calendario de todos los miembros de esa conversación —
contra `'Solo vos lo ves en tu agenda.'`, que es literalmente el texto que
esta feature muestra en `lib/event-visibility.ts`. Dos piezas defendibles por
separado componiendo una fuga; es el mismo patrón que ya había obligado a
sacarle la rama admin/owner a `"tasks: leer"`.

Cerrado en `20260904080000` con la vista **`events_agenda`**
(`security_invoker = true`), que aplica las cuatro ramas históricas y deja
afuera la quinta. **Toda lectura de esta feature va por ahí**
(`AgendaEventRow`, no `EventRow`); una lectura nueva contra `events` a secas
vuelve a abrir el agujero en silencio. Quien quiera el alcance completo —el
chat, para resolver su ficha— consulta `events` directo, y eso es correcto.

Regla general que deja el incidente: **una query que delega todo su filtrado
en una policy compartida hereda cualquier rama que otra feature le agregue
después.** El feed del dashboard (`dashboard/queries/advisor-reminders.ts`)
no se vio afectado justamente porque replica las ramas a mano en vez de
delegar. Cobertura automatizada: bloque `CHAT` de
`scripts/leak-guardrails-smoke.sql` (`pnpm verify:leaks`) — los tests de
`lib/` de esta feature son de etiquetas y de permisos de gestión, ninguno
afirma nada sobre quién ve un evento.

## ⚠️ Borrado suave de `events` y RLS — gotcha real, no solo teórico

Un `.update({ deleted_at: now() })` directo sobre `events` **siempre** falla
con `42501 new row violates row-level security policy`, para el creador y
para un admin por igual — verificado contra la base local, no solo
inferido. Postgres combina con `AND` la policy de `SELECT` de la tabla
(`"events: leer"`, que exige `deleted_at IS NULL`) con la de `UPDATE`
(`"events: editar"`) y la aplica también a la fila **nueva** de un UPDATE
`authenticated`, sin importar que esta última ya traiga su propio (implícito)
`WITH CHECK`. Mismo patrón que ya resolvió `20260828070000` para
`vehicle_documents`/`vehicle_expenses` (documentado en `docs/PLAN.md`,
sección de RLS): la única forma real de escribir `deleted_at` es no pasar
por RLS. `deleteEvent()` (`actions.ts`) llama a la RPC `SECURITY DEFINER`
`delete_event(p_event_id)` (migración `20260902040000`), que repite el
mismo chequeo que `"events: editar"` (creador, o admin/owner) y escribe sin
RLS. **Si algún día se agrega otra ruta de escritura a `events.deleted_at`,
tiene que pasar por esta misma RPC o por una nueva del mismo patrón — un
`.update()` directo desde `authenticated` no puede funcionar.**

## ⚠️ `readOnly` en un puente de `FormData` mata su propia validación nativa

Gotcha real, encontrado al verificar en navegador (no solo teórico): en
`EventFormFields`, los `<input>` puente que le pasan `starts_at`/`ends_at` al
`FormData` (porque `DateTimePicker` es controlado y no emite ningún input
nativo) se armaron primero con `readOnly` — parecía inofensivo, ya que React
los controla por completo y nunca deberían recibir tecleo directo. Pero un
`<input type="text" readOnly>` queda **excluido de la validación nativa de
restricciones del navegador** (regla HTML poco conocida: `readonly` barra a
un input de texto de `willValidate`/`checkValidity()`, igual que
`disabled`). Con `readOnly` puesto, `required` y `setCustomValidity('El fin
debe ser posterior al inicio.')` no hacían nada — el navegador nunca
bloqueaba el submit, y un fin anterior al inicio llegaba al servidor y lo
rechazaba recién el `CHECK` de Postgres (`event_dates`), mostrando un error
crudo de base de datos en vez del mensaje pensado. Arreglo: sacar `readOnly`
y poner `onChange={() => {}}` — sigue siendo 100% controlado por React (el
valor nunca se aparta del estado), pero ya no está barrado de la validación.
**Si se agrega otro puente de `FormData` para un campo controlado (mismo
patrón que `DateTimePicker`/`Switch`), no usar `readOnly` si ese puente
necesita `required` o `setCustomValidity` — usar `onChange={() => {}}`.**

## ⚠️ Un `submit` fallido resetea los campos no controlados — y un `checked` controlado tampoco alcanza

Dos bugs reales de la misma familia, encontrados verificando en navegador con
el `FormData` real (no solo mirando el DOM), no solo teóricos.

**El primero**: React 19 resetea los campos **no controlados** de un
`<form action={fn}>` en cuanto esa función termina — sin mirar si el
resultado fue `{ok:true}` o `{error: '...'}` (nuestras `actions.ts` nunca
tiran; para React ambos son "la promesa se resolvió", y eso alcanza para
resetear). `title`/`location`/`description`/`recipientIds` usaban
`defaultValue`/`defaultChecked` y se vaciaban solos tras cualquier error del
servidor, aunque el usuario no hubiera hecho nada mal. Arreglo: los cuatro
pasaron a ser estado de React, mismo patrón que ya tenían
`startsAt`/`endsAt`/`visibility`/`hasEnd`.

**El segundo, más serio**: controlar `visibility` (radio) y `recipients`
(checkboxes) con `checked`/`onChange` **no alcanza**. Un `value` de texto
controlado sobrevive al reset porque React lo reescribe en cada render; un
`checked` controlado no se resincroniza igual, y el reset nativo los
revertía en silencio a como estaban al **montar** el formulario. El bug no
se veía a simple vista — la tarjeta de visibilidad seguía "marcada" porque
el resaltado lo pinta `active` (estado de React), no el `checked` nativo del
radio — solo aparecía inspeccionando el `FormData` real reenviado en un
reintento: `visibility=private` y **sin ningún `recipients`**, es decir
perdía datos de verdad, no solo cosméticamente. Arreglo: el mismo puente de
`<input type="text">` controlado que ya usan `starts_at`/`ends_at`. Los
radios/checkboxes visibles siguen siendo la UI real pero ya no llevan el
`name` que lee el servidor (los radios pasaron a `name="visibility-option"`;
los checkboxes se quedaron sin `name`); un `<input type="text" sr-only">`
aparte —uno para `visibility`, uno por cada id seleccionado de
`recipients`— es quien alimenta el `FormData` de verdad.
**Regla general para este archivo: cualquier campo que dependa de
sobrevivir a un error de `action` tiene que viajar al `FormData` por un
puente de texto controlado (`value`/`onChange={() => {}}`), nunca por
`checked`/`defaultChecked`/`defaultValue` directos — sin importar que el
control visible siga siendo un radio, un checkbox o lo que haga falta para
la interacción.**

## ⚠️ Un menú casero dentro de un `Drawer` necesita registrarse contra su Escape

Gotcha real, encontrado al verificar en navegador el menú "⋯" de
`event-actions-row.tsx` (no solo teórico). El proyecto no tiene un
primitivo de menú compartido, así que ese menú se armó a mano: un
`<div role="menu">` posicionado con `useClickOutside(menuRef, ..., {escape:
true})`, igual que ya hacen `date-time-picker.tsx` y `quote-card.tsx`. Pero
`Drawer` (`@/components/ui/drawer.tsx`) **también** escucha Escape sobre
`document`, y solo se frena a sí mismo si `hasOpenModal()`
(`@/components/ui/modal.tsx`) da `true` — una pila que hoy alimentan
`Modal` y `PhotoSwipeViewer`. El menú del kebab no se registraba ahí, así
que un solo Escape disparaba **dos** cierres a la vez: el del menú (por su
propio `useClickOutside`) y el del drawer entero (por el suyo) — el usuario
perdía el drawer completo por accidente al querer cerrar solo el menú.
Arreglo: registrar el menú en la misma pila mientras está abierto
(`registerOpenModal(id)`/`unregisterOpenModal(id)` en un `useEffect` atado a
`menuOpen`), exactamente el mismo mecanismo que ya usa `PhotoSwipeViewer`
para el mismo problema (un overlay que cierra por su cuenta pero no es un
`Modal`). **Regla general: cualquier overlay casero dentro de un `Drawer`
que cierre con su propio Escape tiene que registrarse con
`registerOpenModal`/`unregisterOpenModal` mientras esté abierto — si no,
comparte el mismo Escape con el `Drawer` que lo contiene.**

## Qué se perdió al reemplazar el listado por el calendario

La pestaña "Pasados" daba una vista plana, sin límite de mes, de **todos**
los eventos pasados/cancelados a la vez (paginada de a 20). Navegar con
`‹`/`›` obliga a revisar período por período — ya no hay una forma de ver
"todo lo cancelado en los últimos 6 meses" de un vistazo. No se reemplazó
por nada: es un trade-off deliberado de pasar a una UI de calendario, no un
descuido. `queries/agenda-list.ts` (`getAgendaData`, paginaba por índice de
fila) se borró por no tener consumidor — si en algún momento hace falta
reconstruir un listado plano parecido, es la referencia en el historial de
git.

## Tareas en el calendario

Desde el 2026-09-05 las tareas sueltas se ven, crean, editan y completan
desde `/agenda`, mezcladas con los eventos en las tres vistas — no en un
carril aparte ni en un panel lateral. `lib/task-permissions.ts` y
`lib/task-status.ts` son **hermanos** de `event-permissions.ts`/
`event-status.ts`, no parches sobre ellos: una tarea no tiene `visibility`,
no tiene `event_recipients`, y no tiene rama admin/owner (el título de una
tarea nacida en el chat puede ser el texto de un mensaje directo).

Lo que hay que saber:

- **`assignee_id` no es una columna cualquiera: OTORGA LECTURA.** Es rama de
  `"tasks: leer"`, así que salió del `GRANT UPDATE` en `20260904090000` y un
  `.update({ assignee_id })` directo falla siempre con `42501`. El único
  camino es la RPC `reassign_task`, que envuelve `reassignAgendaTask`
  (`actions.ts`) — **fuera de alcance de esta UI**: el formulario de edición
  de una tarea (`task-drawer-form.tsx`) no muestra ningún campo de
  responsable, sólo al crear (`TaskDrawerForm` con `mode="create"`). Las
  nuevas `updateAgendaTask`/`setTaskStatus` solo tocan `title`/
  `description`/`due_at`/`status` — exactamente las columnas del GRANT.
- **Quién ve una tarea suelta: su responsable y su creador. Nadie más.**
  `"tasks: leer"` tiene tres ramas y la tercera (`can_access_task`, la del
  chat) es más amplia que eso — confiarle todo el filtrado a RLS mostraría
  acá una tarea ajena, visible solo por chat (mismo tipo de fuga que ya
  obligó a la vista `events_agenda` para eventos, ver arriba). Por eso
  `getAgendaTasksData` (`queries/agenda-tasks.ts`) agrega un
  `.or('assignee_id.eq.<uid>,created_by.eq.<uid>')` explícito — a diferencia
  de eventos, acá no hace falta una vista nueva: las dos ramas válidas son
  columnas simples, no joins/roles.
- **Reasignar, cancelar y eliminar quedan fuera de esta UI, a propósito.**
  El pedido era crear/ver/editar/completar; no hay ningún selector de
  responsable post-alta, ni un "cancelar tarea", ni un "eliminar tarea" —
  `TaskActionsRow` no tiene kebab, solo el botón de estado y "Editar".
- **`due_at` es obligatorio en `createAgendaTask`/`updateAgendaTask` pero la
  columna es `nullable`.** No es una inconsistencia: las tareas del chat
  pueden no tener fecha, y `due_at` no aparece en ninguna policy, así que no
  otorga permisos — su regla es de producto y por eso vive en las actions.
  `getAgendaTasksData` filtra `due_at IS NOT NULL`: una tarea sin fecha no
  tiene dónde ir en un calendario que posiciona por instante. Esta regla es
  de **esta pantalla**, no del componente: `TaskQuickDrawer`/`TaskDrawerView`
  se relajaron (2026-09-05, para que `chat` los reuse tal cual desde su
  propio drawer de ficha) a aceptar `due_at: string | null` — allá una tarea
  sin vencimiento es real y `TaskDrawerView` muestra "Sin vencimiento." en
  vez de romper. `AgendaTask` (`due_at` forzado no-nulo) sigue siendo
  asignable sin cambios: es un subconjunto del tipo más ancho que ahora
  acepta el drawer.
- **"Vencida" es un estado 100% visual, nunca de BD.** `tasks.status` sigue
  siendo solo pending/completed/cancelled (reusa `follow_up_status`, sin
  enum nuevo). `overdue` (`TaskVisualStatus` en `task-status.ts`) es
  `resolveTaskVisualStatus(task, nowISO)`: pending + `due_at` ya pasado.
  `nowISO` viene de `useNow()` (`hooks/use-now.ts`, tick cada 60s vía
  `useSyncExternalStore`) para que una tarea se vea vencida apenas pasa su
  hora, sin esperar a que el usuario navegue a otra fecha. **Gotcha real,
  encontrado en la primera verificación en navegador**: el primer intento de
  `useNow()` hacía `getSnapshot = () => new Date().toISOString()` — un
  string que cambia en cada milisegundo, así que dos lecturas sucesivas casi
  siempre difieren y `useSyncExternalStore` interpreta eso como "la store
  cambió", forzando otro render, que vuelve a leer otro string distinto:
  loop infinito (`Maximum update depth exceeded`). El snapshot tiene que ser
  estable entre notificaciones de `subscribe`: se cachea en un `ref` y solo
  se recalcula dentro del propio `setInterval`.
- **Una tarea completada sigue visible en su fecha**, atenuada con badge
  "Hecha" — mismo criterio que eventos completados/cancelados (`agenda-
calendar.ts`: "el estado se comunica visualmente... no recortando filas").
- **El problema de fondo — un evento es un rango, una tarea es un punto**:
  Mes no posiciona por hora (agrupa por `boliviaDateKey`, sin problema). Día
  tampoco — `day-view.tsx` ya era una lista cronológica plana, y ya toleraba
  un "punto" (un evento sin `ends_at` se muestra como "hora puntual" en vez
  de fabricar un rango): una tarea es ese mismo caso degenerado, sin cambio
  estructural. **Semana es el caso real**: `computeWeekEventLayout` fabrica
  un bloque de 30 min para un evento sin `ends_at`, y estirar así una tarea
  la volvería indistinguible de una cita real. Se resolvió con
  `computeWeekPointLayout` (`lib/calendar-grid.ts`): misma fórmula de
  `topPx` que `computeWeekEventLayout` (compartida por un helper privado, no
  duplicada — evita que las dos posiciones se desalineen si cambia
  `WEEK_VIEW_ROW_HEIGHT_PX`), pero altura FIJA
  (`WEEK_VIEW_TASK_MARKER_HEIGHT_PX`, no proporcional a duración) y sin
  rango fabricado en la etiqueta. `computeWeekViewHourRange` ganó un segundo
  parámetro opcional (`pointInstants`) para que el riel también se estire
  por una tarea fuera de la franja 07-20, sin el padding de +60min que sí
  lleva un evento sin fin.
- **El enlace "Volver a la conversación"** (`task-drawer-view.tsx`) solo
  aparece si `chat_messages.task_id` tiene una fila para esa tarea
  (`conversationIdByTask` en `getAgendaTasksData`, sin filtrar `deleted_at`
  — pero no por imitar `is_standalone_task()`, que es `SECURITY DEFINER` y
  corre sin RLS: acá `"chat_messages: leer"` ya exige `deleted_at IS NULL`
  en su propia policy, así que el filtro sería un no-op). Si la ficha ya no
  es accesible, la query simplemente no trae esa fila — el enlace no
  aparece, nunca queda roto ni vacío. Verificado en navegador contra el seed:
  una tarea suelta no muestra el enlace, una tarea con ficha en "Comercial"
  enlaza exactamente a `/chat?c=<esa conversación>`.
- **El chip del header ("N hoy · N esta semana") sigue siendo solo de
  eventos** — límite deliberado, no se sumaron tareas para no mezclar dos
  conteos distintos en un mismo número.

## Puntos de extensión

- **Reasignar/cancelar/eliminar una tarea desde la agenda**: no existe hoy,
  a propósito (fuera del alcance pedido). El backend ya soporta reasignar
  (`reassignAgendaTask` → RPC `reassign_task`, ver "Tareas en el
  calendario") — si se pide una UI para eso, el punto de partida es
  `task-drawer-form.tsx` en modo edición, que hoy no toca `assignee_id` para
  nada.
- **Nuevo campo del evento**: `queries/agenda-calendar.ts` ya trae
  `select('*')` de `events`; agregar el input a `EventFormFields` y leerlo
  en `createEvent`/`updateEvent` (`actions.ts`).
- **Vehículo/lead vinculado a un evento**: no existe ninguna columna que lo
  soporte (`events` no tiene `vehicle_id`/`lead_id`, ni hay FK inversa desde
  `leads`/`vehicles`) — requeriría una migración nueva. Fuera de alcance
  hoy, ver el reporte de la tarea que rediseñó el drawer para el detalle.
- **Resolución de solapamiento en Semana**: dos eventos simultáneos hoy se
  superponen visualmente (`computeWeekEventLayout` no reparte columnas) —
  no se resolvió a propósito, mismo comportamiento que el prototipo.
- **El riel de horas de Semana ya no es fijo**: `computeWeekViewHourRange`
  (`lib/calendar-grid.ts`) deriva el rango del riel a partir de los eventos
  de la semana visible, con 07:00–20:00 como piso — un evento fuera de esa
  franja ya no queda oculto por el `overflow-hidden` de `week-view.tsx`. Si
  se agrega otra fuente de eventos a esa vista, tiene que pasar por la misma
  función para seguir cubriéndolos.
- **Filtro por asesor**: no existe hoy en ningún lado (ni en la query ni en
  el toolbar) — si el negocio lo pide, la lista de `advisors` que ya trae
  `getAgendaCalendarData` es el punto de partida.
- **Avatar en "Responsable"**: hoy es texto plano — no existe un primitivo
  de Avatar compartido en el proyecto; construir uno para esta sola fila
  sería alcance de más.
- **"Nuevo evento" de `/dashboard` es inalcanzable hoy**: encontrado
  verificando el rediseño del formulario (2026-09-03), no arreglado —
  `AdvisorReminders` (dueño de `NewEventForm`) solo lo monta
  `dashboard/views/advisor-view.tsx`, y `src/app/(dashboard)/dashboard/page.tsx`
  nunca lo usa: redirige a los asesores a `/leads` y arma
  `AdminDashboard`/`OwnerDashboard` para los demás roles, ninguno de los
  cuales monta `AdvisorReminders`. Gap de ruteo de `dashboard`, no de
  `agenda` — anotado acá porque es donde vive `NewEventForm`.
