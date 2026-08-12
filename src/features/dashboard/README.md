# Dashboard

## Propósito

Página de inicio (`/dashboard`): una vista específica por perspectiva activa
(asesor / admin / dueño), cada una mostrando información distinta orientada
al rol.

## Estructura de carpetas

```
dashboard/
├── queries/
│   ├── advisor-reminders.ts          # getAdvisorReminders: recordatorios (eventos + follow_ups)
│   ├── admin-operations.ts           # getAdminOperations: vehículos en fase logística con señales
│   ├── admin-queue-notifications.ts  # getAdminQueueNotifications: notificaciones operativas sin leer
│   ├── state-distribution.ts         # getVehicleCountsByState: conteo de vehículos por estado
│   ├── owner-dashboard.ts            # getOwnerDashboardData
│   └── admin-dashboard.ts            # getAdminDashboardData (solo el tipo de cambio)
├── lib/
│   ├── reminder-bucket.ts            # reminderBucket: vencido/hoy/próximo (hora Bolivia)
│   ├── admin-work-queue.ts           # buildAdminWorkQueue: REGLA DE DEDUPLICACIÓN de los 3 bloques
│   └── admin-alert-display.ts        # etiquetas de señal + hrefs de los CTA (puro)
├── components/
│   ├── advisor-reminders.tsx         # AdvisorReminders: feed de recordatorios (asesor)
│   ├── admin-vehicle-queue.tsx       # AdminVehicleQueue: un bloque accionable (se usa 2 veces)
│   ├── admin-vehicle-card.tsx        # AdminVehicleCard: tarjeta de vehículo con señales + CTA
│   ├── admin-notifications-queue.tsx # AdminNotificationsQueue: notificaciones sin leer
│   ├── admin-alerts-table.tsx        # AdminAlertsTable: objeto/viaje/antigüedad/depende-de
│   ├── state-distribution.tsx        # StateDistribution: barras por estado (solo owner)
│   └── recent-vehicles-card.tsx      # RecentVehiclesCard: presentacional puro (owner)
└── views/
    ├── owner-view.tsx                 # OwnerDashboard: vehículos recientes + inventario
    ├── admin-view.tsx                 # AdminDashboard: tipo de cambio + cola de trabajo + alertas
    └── advisor-view.tsx               # AdvisorDashboard: recordatorios
```

## Flujo de datos

`src/app/(dashboard)/dashboard/page.tsx` es una página delgada:
`requireProfile()` + `getPerspective()` (rol activo, puede diferir del rol
real si hay "vista como") y renderiza una de las 3 vistas según `role`. Cada
vista es un Server Component que llama a sus propias funciones de `queries/` y
reparte los datos a componentes presentacionales. Esta feature **no tiene
mutaciones propias** — es de solo lectura; el único widget interactivo que
renderiza (`DollarInputs` en `admin-view.tsx`;
`NewEventForm`/`EventQuickDrawer` de `agenda` en `advisor-view.tsx`) pertenece
a otra feature y trae sus propias acciones.

## Componentes/hooks principales

- **`views/*-view.tsx`** — una vista por rol, cada una dueña de su propia
  query agregada y de decidir qué componentes renderizar.
- **`views/advisor-view.tsx`** — lee `searchParams.estado` (filtro de
  `follow_up_status`, default `pending`), llama a `getAdvisorReminders` y
  renderiza `AdvisorReminders` con el resultado. (Los accesos rápidos que esta
  vista tenía se movieron a la navegación en `3672a1f`.)
- **`queries/advisor-reminders.ts`** — `getAdvisorReminders(profileId,
status)` unifica tres fuentes en un tipo normalizado (`AdvisorReminder`,
  discriminated union por `origin`): eventos de `events` (con la misma
  lógica de pertenencia que la política RLS `events: leer`, pero sin el
  bypass de admin/owner — este feed es "mis recordatorios", no la agenda
  completa), follow_ups de `follow_ups` (leads) y de `vehicle_follow_ups`
  (vehículos, con su propia query server-only — la existente en
  `vehiculos/queries/vehicle-follow-ups.client.ts` es deliberadamente
  client-side y no se reutiliza). `pending` no tiene ventana de fecha (tope
  de 80 filas combinadas); `completed`/`cancelled` se acotan a los últimos
  30 días (tope de 50).
- **`components/advisor-reminders.tsx`** — `AdvisorReminders`, dueño del
  filtro de estado (`SegmentedControl`, estado en la URL vía `router.push`,
  mismo patrón que `AgendaTabs`) y de qué evento tiene el drawer abierto
  (mismo patrón id-based que `AgendaListClient`). Para `pending` agrupa en
  secciones Vencidos/Hoy/Próximos (`reminderBucket`). Cada item usa
  `EventCard` de `agenda` (generalizado con props opcionales de origen —
  ver abajo): los eventos abren el `EventQuickDrawer` de agenda tal cual
  (reusado, con `setEventStatus`); los follow_ups navegan al drawer que ya
  existe en `/leads` (`?lead=&ltab=seguimientos`) o `/vehiculos`
  (`?vehiculo=&vtab=seguimientos`) — no hay mutación de estado nueva para
  follow_ups.
- **`components/state-distribution.tsx`** — Server Component async con su
  propia query. Desde el rediseño del inicio de admin lo usa **solo**
  `owner-view.tsx`.

### Inicio de admin

`views/admin-view.tsx` invierte la jerarquía que tenía antes (mapa de puertos
grande + dólar lateral + inventario por estado): el **tipo de cambio** es el
elemento principal y arriba, y abajo van tres bloques de operación. `PortsMap`
y `StateDistribution` salieron de esta vista; ninguno se borró (`PortsMap` se
reubica aparte y `StateDistribution` sigue vivo en `owner-view`).

- **`queries/admin-operations.ts`** — `getAdminOperations()` devuelve una fila
  por vehículo en fase logística (`isBoardPhaseState`, vía
  `getBoardPhaseStates()` de `logistica`) con las cuatro dimensiones que se
  muestran: **objeto** (vehículo + estado), **viaje** (embarque activo +
  declaración de aduana activa), **antigüedad** (`daysInState`) y
  **depende-de** (`blockedReasons`), más las `signals` que se encendieron.
  Solo devuelve vehículos con al menos una señal.

  **No llama a `getOperationsBoardData`** a propósito: esa query no tiene
  ningún `.limit()` (trae todos los vehículos de todas las fases más todo su
  `vehicle_state_history` y filtra por antigüedad en JS después). Acá se
  replica la lectura acotada, **importando** `computeTransitionBlock` de
  `logistica/lib/state-transition` en vez de copiarlo. El único cálculo
  duplicado es `daysInState`, documentado como espejo en los dos archivos.

  Los umbrales de las señales de fecha espejan exactamente las funciones de
  pg_cron que emiten las notificaciones equivalentes, para que el panel y la
  campanita nunca se contradigan:

  | Señal     | Regla                                                                                                              | Espejo de                             |
  | --------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
  | `blocked` | `blockedReasons` no vacío                                                                                          | `computeTransitionBlock()`            |
  | `stale`   | `daysInState > coalesce(stale_after_days, logistics_stale_days_default ?? 15)`, y ese umbral `> 0` (`0` = opt-out) | `notify_stalled_logistics_vehicles()` |
  | `eta_due` | `eta` entre `now - 30d` y `now + logistics_eta_warn_days`, con `status in ('planned','in_transit')`                | `notify_shipment_eta_due()`           |
  | `tax_due` | `tax_due_date` entre `hoy - 30d` y `hoy + logistics_tax_due_warn_days` (calendario Bolivia)                        | `notify_customs_tax_due()`            |

  Límites y ventanas: `VEHICLE_SCAN_LIMIT = 200` (universo escaneado, orden
  `updated_at DESC`; si se excede, `scanTruncated` y la UI remite a
  `/logistica`), `ALERT_LIMIT = 40` (filas devueltas tras ordenar por
  severidad). La antigüedad **no** tiene ventana temporal: un vehículo trabado
  hace 90 días sigue siendo relevante, mismo criterio que `PENDING_LIMIT` en
  `advisor-reminders.ts`.

- **`queries/admin-queue-notifications.ts`** — notificaciones **operativas**
  (`vehicle_stalled`, `customs_tax_due`, `shipment_eta_due`,
  `expense_over_budget`, `auction_ending_soon`) **sin leer** del admin actual:
  `NOTIF_LIMIT = 25`, ventana de 30 días. No usa ni modifica
  `getNotificationsList()` (paginación cruda de `/notificaciones`, sin filtros):
  replica la lectura con los filtros de esta cola. Los demás valores de
  `notification_type` son avisos y viven en la campanita.

- **`lib/admin-work-queue.ts`** — **la regla de deduplicación**, y el único
  lugar donde vive. Cola de trabajo, "esperando a un tercero" y la tabla de
  alertas comparten `blockedReasons` como fuente; sin regla explícita el mismo
  vehículo aparecería tres veces sin criterio. La regla:

  1. **Una fuente, una fila por vehículo.** Los tres bloques son _vistas_ del
     array de `getAdminOperations()`, no consultas independientes.
  2. **Partición mutuamente excluyente** de las filas bloqueadas
     (`workBucket`): `pendingDocsCount > 0` → `cola` (hay documentos en
     `uploaded` por revisar, la pelota está de nuestro lado — verificable, no
     aproximado); `pendingDocsCount === 0` → `tercero`. Sin `blockedReasons`,
     ninguno de los dos.
     ⚠ **`tercero` es un proxy**: `blockedReasons` no sabe si el bloqueo es
     externo, solo que falta un documento aprobado. Se asume externo cuando no
     hay nada que revisar acá. Si `vehicle_state_requirements` gana algún día
     un campo de responsable, ese `else` es el único lugar a cambiar.
  3. **La tabla de alertas no es un tercer conjunto de vehículos**: es el
     detalle de todas las filas con señal. Que un bloqueado salga arriba como
     tarjeta y abajo como fila es deliberado y jerárquico —arriba _qué hacer_,
     abajo _el estado completo_— y la columna "Depende de" marca su bucket.
  4. **Las notificaciones se colapsan contra las filas**: una con
     `ref_table = 'vehicles'` cuyo `ref_id` ya está en las filas no se lista
     como ítem propio, suma a `notifCountByVehicle` y se muestra como badge.
     Las demás sobreviven como ítems propios, en su propia sección.
  5. **Orden determinista**: `severity` desc → `daysInState` desc → `lot` asc.
     Pesos sumados: `blocked` 4, `tax_due` 3, `eta_due` 2, `stale` 1.

- **CTAs: no se construye ningún drawer nuevo.** Todos los enlaces
  (`lib/admin-alert-display.ts`) van a superficies que ya existen:
  `/vehiculos/{id}` (su `StateChanger` de cabecera ya muestra los motivos de
  bloqueo), `/logistica?q={lote}` (tablero filtrado), y
  `/logistica/embarques?open={id}` y `/logistica/nacionalizacion?open={id}`,
  que abren `ShipmentDrawer`/`CustomsDrawer` vía su prop
  `initialSelectedId`. Montar `VehicleQuickDrawer` acá se descartó: exige el
  `Vehicle` completo en memoria y su tab "Logística" está comentada.
  ⚠ Por lo mismo, **hoy no hay UI para aprobar documentos de vehículo** (la tab
  "Logística" está comentada en `vehiculos/[id]/page.tsx` y en el quick
  drawer): el CTA de la cola lleva a la página del vehículo, donde se ve el
  motivo del bloqueo pero no se puede revisar el documento. Descomentar esa tab
  destraba el flujo completo.

- **Fechas**: `fmtDate` de `@/lib/dates` (horario Bolivia, con el ajuste de
  `parseMaybeDate` para las columnas `date`) y `reminderBucket` reusado para
  vencido/hoy/próximo de `tax_due_date` y de la ETA.

## Dependencias

- **`agenda`** (lectura + acciones reusadas tal cual): `advisor-view.tsx` →
  `advisor-reminders.tsx` usa `EventCard`, `EventQuickDrawer`,
  `NewEventForm` (`components/agenda-parts`), y las server actions
  `createEvent`/`setEventStatus` (`agenda/actions.ts`). `EventCard` se
  generalizó con props opcionales (`originLabel`, `originIcon`, `subtitle`,
  `note`, `external`, `urgent`) que solo usa este feed — sin ellas el
  render es idéntico al de `/agenda`. `NewEventForm` recibe `advisors` como
  prop opcional (default `[]`): desde el inicio del asesor el recordatorio
  siempre se crea privado para uno mismo, sin selector de destinatarios.
- **`leads`** (solo lectura): `getAdvisorReminders` lee `follow_ups`/`leads`
  directamente (no reutiliza queries de `leads`).
- **`vehiculos`** (solo lectura): `getAdvisorReminders` lee
  `vehicle_follow_ups`/`vehicles` directamente (no reutiliza queries de
  `vehiculos`).
- **`logistica`** (solo lectura): `getAdminOperations` importa
  `getBoardPhaseStates` (`queries/board-states.ts`) y `computeTransitionBlock`
  (`lib/state-transition.ts`) — la definición de "fase del tablero" y la de
  "qué bloquea una transición" siguen teniendo un solo dueño. Los CTA navegan a
  `/logistica`, `/logistica/embarques?open=` y
  `/logistica/nacionalizacion?open=`.
- **`configuracion`** (solo lectura): `admin-view.tsx` importa `DollarInputs`,
  que trae su propia acción (`updateDollarRates`). Se le agregó una prop
  opcional `scale` (`'panel'` por defecto, `'hero'` para el inicio de admin)
  que **solo** cambia tipografía y tamaño de controles: los `name` de los
  inputs, el submit y el contrato con la acción son idénticos en ambas escalas.
- **`@/features/auth`** — `requireProfile`/`getPerspective` en la página de
  ruta; `getEffectivePermissions()` en `getAdminOperations` para gatear por
  `logistics.read.all` (simulación de UI: el candado real es la RLS).
- **`@/components/ui`** — `Card`, `PageHeader`, `EmptyState`, `StatePill`,
  `SegmentedControl`, `DataTable`/`Column` (`ui/table`).

## Puntos de extensión

- **Nuevo dato en una perspectiva**: agregar la query a
  `queries/<perspectiva>-dashboard.ts` (o crear una nueva) y pasarlo a un
  componente nuevo o existente en `components/` desde
  `views/<perspectiva>-view.tsx`.
- **Nuevo origen de recordatorio**: agregar el caso al discriminated union
  `AdvisorReminder` en `queries/advisor-reminders.ts`, la query
  correspondiente (con su propia ventana/tope), y el mapeo de
  título/subtítulo/href en `components/advisor-reminders.tsx`.
- **Nueva señal en el inicio de admin**: agregar el caso a `AdminAlertSignal`
  (`queries/admin-operations.ts`) con su peso en `SEVERITY_WEIGHT`, su lectura
  en el `Promise.all` y su umbral —**espejando la función SQL que emite la
  notificación equivalente**, si existe—, más su etiqueta en
  `lib/admin-alert-display.ts` y su icono en `admin-vehicle-card.tsx`. Si la
  señal implica un bloqueo, revisar antes la regla de deduplicación en
  `lib/admin-work-queue.ts`.

### Pendiente: intentos de duplicado de lead

El inicio de admin **no** muestra los intentos de registrar un lead duplicado,
aunque sería su lugar natural. Falta soporte en la base, no en la UI:

- **No hay un `notification_type` dedicado.** `notify_duplicate_lead_attempt()`
  inserta `type = 'general'`, compartido con `notify_reservation_win()` y
  `report_quote()`. El único discriminador hoy es el título literal
  `'Alguien intentó registrar tu lead'` + `ref_table = 'leads'` — demasiado
  frágil para construir un bloque encima.
- **El admin no puede leer esas filas.** El `recipient_id` es el **asesor**
  dueño del lead, y la única política SELECT de `notifications` es
  `recipient_id = auth.uid()`, sin bypass para admin/owner.
- **No hay histórico.** `check_lead_phone()` no persiste nada, `audit_logs` no
  tiene acción para intentos fallidos, y el anti-spam de 30 minutos de la
  función descarta intentos repetidos (si tres asesores prueban el mismo
  teléfono en media hora, queda constancia de uno).

Para habilitarlo hace falta una migración: un valor de enum dedicado más una
política SELECT para admin/owner, o bien una tabla de histórico de intentos
(que además resolvería el problema de "quién intentó", hoy solo embebido en el
texto libre de `notifications.body`).
