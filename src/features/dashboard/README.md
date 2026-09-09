# Dashboard

## Propósito

Página de inicio (`/dashboard`): una vista específica por perspectiva activa
(admin / dueño), cada una mostrando información distinta orientada al rol.

⚠️ **La vista del asesor ya no se renderiza.** El asesor no tiene "Inicio" en
el nav y `/dashboard` hace `redirect('/leads')` cuando la perspectiva activa
no es admin ni owner. `views/advisor-view.tsx`,
`components/advisor-reminders.tsx` y `queries/advisor-reminders.ts` quedan en
el repo pero **sin consumidor**: o se les da un punto de montaje nuevo (el
candidato natural es una pestaña en `/agenda`, que ya comparte
`EventCard`/`EventQuickDrawer`/`NewEventForm`) o se borran. `lib/reminder-bucket.ts`
sí sigue vivo: lo usa `lib/admin-alert-display.ts`.

## Estructura de carpetas

```
dashboard/
├── queries/
│   ├── advisor-reminders.ts          # getAdvisorReminders: recordatorios (eventos + follow_ups)
│   ├── admin-operations.ts           # getAdminOperations: vehículos en fase logística con señales
│   ├── admin-queue-notifications.ts  # getAdminQueueNotifications: notificaciones operativas sin leer
│   ├── owner-margins.ts              # getOwnerMargins: cerrados del mes (vía RPC get_vehicle_margin)
│   └── owner-committed.ts            # getOwnerCommittedMoney: plata comprometida (proxy) + desglose
├── lib/
│   ├── reminder-bucket.ts            # reminderBucket: vencido/hoy/próximo (hora Bolivia)
│   ├── bolivia-month.ts              # aritmética de meses en La Paz (shiftMonth, rangos, etiquetas)
│   ├── admin-work-queue.ts           # buildAdminWorkQueue: REGLA DE DEDUPLICACIÓN de los 3 bloques
│   └── admin-alert-display.ts        # etiquetas de señal + hrefs de los CTA (puro)
├── components/
│   ├── advisor-reminders.tsx         # AdvisorReminders: feed de recordatorios (asesor)
│   ├── operations-panel.tsx          # OperationsPanel: cola + tercero + alertas (admin + owner)
│   ├── admin-vehicle-queue.tsx       # AdminVehicleQueue: un bloque accionable (se usa 2 veces)
│   ├── admin-vehicle-card.tsx        # AdminVehicleCard: tarjeta de vehículo con señales + CTA
│   ├── admin-notifications-queue.tsx # AdminNotificationsQueue: notificaciones sin leer
│   ├── admin-alerts-table.tsx        # AdminAlertsTable: objeto/viaje/antigüedad/depende-de
│   ├── owner-month-margins.tsx       # OwnerMonthMargins: tabla de cerrados del mes
│   ├── owner-margin-columns.tsx      # MARGIN_COLUMNS + tone: columnas compartidas sección/drawer
│   ├── owner-margins-summary.tsx     # OwnerMarginsSummary: total del mes + advertencias
│   ├── owner-margins-detail.tsx      # OwnerMarginsDetail: la tabla con buscador y paginador
│   ├── owner-committed-card.tsx      # OwnerCommittedCard: plata comprometida
│   ├── owner-committed-detail.tsx    # OwnerCommittedDetail: desglose por vehículo
│   └── section-drawer/               # SectionDrawer + SectionDrawerButton: detalle por sección
└── views/
    ├── owner-view.tsx                 # OwnerDashboard: lo de admin + márgenes + plata comprometida
    ├── admin-view.tsx                 # AdminDashboard: cola de trabajo + tercero + alertas
    └── advisor-view.tsx               # AdvisorDashboard: recordatorios
```

## Flujo de datos

`src/app/(dashboard)/dashboard/page.tsx` es una página delgada:
`requireProfile()` + `getPerspective()` (rol activo, puede diferir del rol
real si hay "vista como") y renderiza una de las 3 vistas según `role`. Cada
vista es un Server Component que llama a sus propias funciones de `queries/` y
reparte los datos a componentes presentacionales. Esta feature **no tiene
mutaciones propias** — es de solo lectura; el único widget interactivo que
renderiza (`NewEventForm`/`EventQuickDrawer` de `agenda` en `advisor-view.tsx`)
pertenece a otra feature y trae sus propias acciones.

⚠ **El tipo de cambio ya no vive acá.** Era `ExchangeRateCard` (un `Card` a
ancho completo con `DollarInputs` en escala `hero`) y su query
`getAdminDashboardData`; ambos se borraron. Ahora es `ExchangeRateWidget` en el
topbar (`src/components/layout/`), alimentado por `getExchangeRates()` de
`configuracion` desde `app/(dashboard)/layout.tsx`: es un dato que se consulta
desde cualquier pantalla, y como tarjeta de una sola página obligaba a entrar al
panel para verlo. El formulario es el mismo `DollarInputs` de `configuracion`,
ahora dentro de un `Modal`; lo que cambió es dónde está el disparador, no el
guardado.

Los inicios de **admin** y **owner** comparten `OperationsPanel` y por lo tanto
las mismas dos queries (`getAdminOperations`, `getAdminQueueNotifications`).
Owner suma encima sus dos bloques propios. La composición de datos se repite en
cada vista a propósito: cada vista sigue siendo dueña de qué pide, que es el
patrón del resto de la feature.

## Alto fijo y drawer por sección

Las secciones del panel tienen **alto fijo en desktop y scroll interno**, para
que el panel se lea de un vistazo en vez de scrollear la página. El alto no lo
decide el componente: la sección recibe `fill` (que la vuelve una columna flex
de alto completo con el cuerpo scrolleable) y el alto concreto llega del wrapper
de grilla. Admin lo reparte con `grid-rows` sobre un contenedor de
`calc(100dvh-10rem)` — 10rem = topbar + padding del main + padding del card— y
entra entero en el viewport; owner fija el alto bloque por bloque
(`queueHeight`/`alertsHeight` en `OperationsPanel`) porque con cinco secciones
repartir una sola pantalla dejaría cada tabla en cuatro filas. **Todo con
prefijo `lg:`**: apilado en móvil, un alto fijo solo escondería contenido.

Cada sección lleva un `SectionDrawerButton` en su header que abre un
`SectionDrawer` (el `Drawer` compartido, `side="left"`, con el id de sección en
el param `panel` de la URL). El botón va en el header y no envuelve al bloque:
las tarjetas y tablas ya están llenas de links propios. El contenido del drawer
es un Server Component que la vista le pasa como `children` — para cola, tercero
y alertas es **el mismo componente de la sección** sin recorte de alto
(`hideTitle`, porque el header del drawer ya dice el nombre), no una segunda
implementación.

Las tres secciones de operación tienen página propia (`/logistica`) y por eso el
drawer lleva el pie "Ver más detalles". Los dos bloques de plata del dueño
**también la tienen desde que existe `/finanzas`**: sus drawers apuntan a
`/finanzas` y `/finanzas?panel=comprometida`. Hasta entonces no había listado de
ventas ni de gastos en la app y el desglose vivía únicamente adentro del drawer;
ahora la cifra de un vistazo se queda acá —es el inicio del dueño y su titular
lidera con la plata— y el detalle tiene un solo dueño. No hay riesgo de deriva:
`/finanzas` consume **las mismas** `getOwnerMargins`/`getOwnerCommittedMoney`,
no una segunda definición.

El detalle ampliado sigue montado adentro del drawer (con `ListSearch` +
`SimplePagination` filtrando **en memoria** sobre lo que ya llegó por props), y
las columnas de márgenes viven en `owner-margin-columns.tsx` y el total en
`owner-margins-summary.tsx` justamente para que la sección y el drawer no puedan
desincronizarse.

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
  mismo patrón que `AgendaToolbar`) y de qué evento tiene el drawer abierto
  (mismo patrón id-based que `AgendaCalendarScreen`). Para `pending` agrupa en
  secciones Vencidos/Hoy/Próximos (`reminderBucket`). Cada item usa
  `EventCard` de `agenda` (generalizado con props opcionales de origen —
  ver abajo): los eventos abren el `EventQuickDrawer` de agenda tal cual
  (reusado, con `setEventStatus`); los follow_ups navegan al drawer que ya
  existe en `/leads` (`?lead=&ltab=seguimientos`) o `/vehiculos`
  (`?vehiculo=&vtab=seguimientos`) — no hay mutación de estado nueva para
  follow_ups.

### Inicio de admin

`views/admin-view.tsx` invierte la jerarquía que tenía antes (mapa de puertos
grande + dólar lateral + inventario por estado): el **tipo de cambio** es el
elemento principal y arriba, y abajo van tres bloques de operación. `PortsMap` y
`StateDistribution` salieron de esta vista; `PortsMap` se reubica aparte,
`StateDistribution` sobrevivió en `owner-view` hasta que ese rediseño también
la sacó, y el componente y su query se terminaron borrando.

Lo que comparte con owner vive en `OperationsPanel`, no en línea en la vista.
(El tipo de cambio, que era el hero de esta vista, se mudó al topbar — ver
"Flujo de datos".)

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
  `/logistica/embarques/{id}` (la página del embarque, desde G7) y
  `/logistica/nacionalizacion?open={id}`, que todavía abre `CustomsDrawer` vía
  su prop `initialSelectedId` hasta que G8 lo convierta en página. Montar `VehicleQuickDrawer` acá se descartó: exige el
  `Vehicle` completo en memoria y su tab "Logística" está comentada.
  ⚠ Por lo mismo, **hoy no hay UI para aprobar documentos de vehículo** (la tab
  "Logística" está comentada en `vehiculos/[id]/page.tsx` y en el quick
  drawer): el CTA de la cola lleva a la página del vehículo, donde se ve el
  motivo del bloqueo pero no se puede revisar el documento. Descomentar esa tab
  destraba el flujo completo.

- **Fechas**: `fmtDate` de `@/lib/dates` (horario Bolivia, con el ajuste de
  `parseMaybeDate` para las columnas `date`) y `reminderBucket` reusado para
  vencido/hoy/próximo de `tax_due_date` y de la ETA.

### Inicio de owner

Owner ve **lo mismo que admin** (`OperationsPanel`, el mismo componente, no una
reimplementación) **más dos bloques propios**. Los que tenía antes —"Vehículos
recientes" e "Inventario por estado"— salieron.

- **`queries/owner-margins.ts`** — `getOwnerMargins(month?)`: los vehículos con
  venta registrada en un mes —por defecto el **mes en curso**, que es como lo
  llama este panel—, con cotizado, costo real, desviación y margen. El
  parámetro lo usa `/finanzas` para mirar meses cerrados y armar su serie de
  ganancia; **la fórmula no cambia con él**, solo se mueve la ventana de
  `sale_date`.

  **Los montos salen del RPC `get_vehicle_margin`, no de una fórmula propia**:
  se reusa `getVehicleMargin()` de `vehiculos/queries/vehicle-margin.ts` tal
  cual. Derivar los mismos números desde `quotes`/`sales`/`vehicle_expenses`
  habría costado 3 queries en lote en vez de 1+N, pero con dos precios que no
  valían la pena: la definición de margen pasaría a vivir en dos lugares (deriva
  contra `margin-card.tsx`), y **`logistics.margin.read` dejaría de ser un
  límite real** — ninguna de las RLS de esas tres tablas exige ese permiso, vive
  únicamente dentro del RPC, que levanta `'Sin permisos'`. El N está acotado por
  las ventas de un mes, que son pocas por naturaleza.

  Detalle de corrección: **`sales` no tiene unique en `vehicle_id`**, así que un
  vehículo puede tener dos ventas en el mes. La query dedupe por vehículo con el
  **mismo desempate del RPC** (`sale_date DESC`, luego `created_at DESC`); sin
  eso el margen quedaría atribuido a la venta equivocada.

  Límites: `CLOSED_SALES_LIMIT = 40` (red de seguridad, no recorte esperado; el
  orden hace que sobrevivan las más recientes) y `MARGIN_BATCH_SIZE = 10`
  (40 vehículos son 4 viajes, no 40 secuenciales ni 40 simultáneos).

  Mapeo de columnas de la tabla, con su fórmula en el encabezado a propósito:
  **Margen** = `cost_variance_usd` (cotizado − costo real) y **Ganancia** =
  `margin_usd` (venta − costo real). `margin-card.tsx` los llama "Desviación
  presupuestaria" y "Margen real" y advierte contra una etiqueta genérica
  "margen"; acá se usan los nombres de este panel y la fórmula debajo evita la
  confusión. Los nulos se escriben explícitos ("Sin cotización activa" / "Sin
  precio de venta") y nunca caen en el `'—'` de `fmtUsd` ni en `$0` — un cero
  se leería como "no ganamos nada", que es otra afirmación.

- **`queries/owner-committed.ts`** — `getOwnerCommittedMoney()`: suma de
  `vehicle_expenses.amount_usd` vivos de vehículos **sin fila en `sales`**.
  `EXPENSE_SCAN_LIMIT = 5000` (PostgREST no hace `GROUP BY`, la suma va en JS).

  ⚠ **Es un proxy** y la UI lo dice, no solo el comentario. Tres razones:
  (a) "sin fila en `sales`" ≠ "no vendido" — no existe UI que registre ventas
  (cero `.from('sales')` en el resto de `src/`), así que hoy el número equivale
  a la totalidad de los gastos vivos; (b) los gastos son costos ya incurridos,
  no compromisos futuros; (c) no descuenta `vehicle_payments`, y no se pueden
  sumar sin decidir algo antes — ahí `amount_usd` es **cruda y nullable**, con
  `amount_bob` como alternativa y **sin columna de TC en la fila**, así que
  cualquier total en USD de pagos es incompleto por diseño del schema.

  El gate `logistics.read.all` no es cosmético: la RLS de `vehicle_expenses` es
  **por vehículo**, así que sin ese permiso la suma volvería parcial y
  silenciosamente baja en vez de vacía.

- **Permisos**: los dos bloques se **omiten enteros** si falta su clave
  (`logistics.margin.read` / `logistics.read.all`), nunca se renderizan vacíos
  ni en cero. El chequeo usa `getEffectivePermissions()`, que intersecta el rol
  real con la perspectiva simulada — es restricción de UI; el candado real sigue
  siendo la RLS y el gate interno del RPC.

- **`lib/bolivia-month.ts`** — es el **único dueño de la aritmética de meses**
  del repo: `shiftMonth`, `boliviaMonthRange`, `monthsEndingAt`, `monthLabel` y
  `shortMonthLabel`, más `currentBoliviaMonth()`, que deriva el rango del mes de
  `boliviaToday()`. Todo avanza el mes con **aritmética de enteros sobre el
  string**, no con `Date` (ni con `parseDateOnly`, que usa los componentes
  locales del _servidor_). Como `sales.sale_date` es una columna `date`, el
  filtro compara `YYYY-MM-DD` contra `YYYY-MM-DD`: exacto, sin zona en juego.

- **Moneda**: `fmtUsd` de `@/lib/utils` en toda la vista — el canónico del repo,
  el mismo que usa `margin-card.tsx`. No se creó ningún helper nuevo.

### Código muerto tras los rediseños

`recent-vehicles-card.tsx`, `state-distribution.tsx` (componente + query) y
`owner-dashboard.ts`, que los rediseños de `admin-view`/`owner-view` habían
dejado sin consumidor, se borraron.

En situación parecida quedó `PortsMap` (`configuracion/components/ports-map.tsx`)
tras el rediseño de admin: sin punto de montaje, y con él el CRUD de
`actions/port-actions.ts`, mientras `ports` se sigue leyendo desde `logistica` y
`vehiculos`. Se dejó intacto a propósito — se va a reubicar, no a borrar.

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
  `vehiculos`); `getOwnerMargins` **sí** reutiliza `getVehicleMargin()`
  (`queries/vehicle-margin.ts`) tal cual, y es hoy su **único llamador vivo**:
  la tab "Logística" que lo consumía está comentada en `vehiculos/[id]/page.tsx`.
- **`logistica`** (solo lectura): `getAdminOperations` importa
  `getBoardPhaseStates` (`queries/board-states.ts`) y `computeTransitionBlock`
  (`lib/state-transition.ts`) — la definición de "fase del tablero" y la de
  "qué bloquea una transición" siguen teniendo un solo dueño. Los CTA navegan a
  `/logistica`, `/logistica/embarques/{id}` y
  `/logistica/nacionalizacion?open=`.
- **`configuracion`**: ya no es dependencia de esta feature. `DollarInputs` y su
  acción (`updateDollarRates`) los consume ahora el topbar, no el panel. La prop
  `scale` que se le había agregado para el hero del dashboard quedó sin uso en
  `'hero'`; el modal del topbar usa la escala `'panel'` de siempre.
- **`@/features/auth`** — `requireProfile`/`getPerspective` en la página de
  ruta; `getEffectivePermissions()` en `getAdminOperations`, `getOwnerMargins` y
  `getOwnerCommittedMoney` para gatear por `logistics.read.all` y
  `logistics.margin.read` (simulación de UI: el candado real es la RLS y el gate
  interno del RPC de margen).
- **`@/components/ui`** — `Card`, `PageHeader`, `EmptyState`, `StatePill`,
  `SegmentedControl`, `DataTable`/`Column` (`ui/table`).

## Puntos de extensión

- **Nuevo dato en una perspectiva**: agregar la query a
  `queries/<perspectiva>-*.ts` (o crear una nueva) y pasarlo a un componente
  nuevo o existente en `components/` desde `views/<perspectiva>-view.tsx`. Si el
  dato es plata, gatearlo por su clave de permiso y **omitir el bloque** cuando
  falte, en vez de renderizarlo vacío o en cero.
- **Un bloque de admin que owner también deba ver** (o al revés): extraerlo a un
  componente de nombre neutro que reciba todo por props, como se hizo con
  `OperationsPanel`. No duplicar el JSX entre vistas.
- **Una sección nueva en el panel**: darle `fill` + `headerAction` como las
  demás, el alto desde el wrapper de grilla de la vista, y un `SectionDrawer`
  montado fuera de la grilla. Si la sección tiene página propia, el drawer lleva
  `href`; si no, muestra el detalle adentro. Ojo con la altura de owner: cada
  bloque nuevo suma scroll de página.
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
