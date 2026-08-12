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
│   ├── state-distribution.ts         # getVehicleCountsByState: conteo de vehículos por estado
│   ├── owner-dashboard.ts            # getOwnerDashboardData
│   └── admin-dashboard.ts            # getAdminDashboardData
├── lib/
│   └── reminder-bucket.ts            # reminderBucket: vencido/hoy/próximo (hora Bolivia)
├── components/
│   ├── advisor-reminders.tsx         # AdvisorReminders: feed de recordatorios (asesor)
│   ├── state-distribution.tsx        # StateDistribution: barras por estado (admin/owner)
│   └── recent-vehicles-card.tsx      # RecentVehiclesCard: presentacional puro (owner)
└── views/
    ├── owner-view.tsx                 # OwnerDashboard: vehículos recientes + inventario
    ├── admin-view.tsx                 # AdminDashboard: mapa de puertos + dólar + inventario
    └── advisor-view.tsx               # AdvisorDashboard: recordatorios + accesos rápidos
```

## Flujo de datos

`src/app/(dashboard)/dashboard/page.tsx` es una página delgada:
`requireProfile()` + `getPerspective()` (rol activo, puede diferir del rol
real si hay "vista como") y renderiza una de las 3 vistas según `role`. Cada
vista es un Server Component que llama a su propia función de `queries/`
(`getOwnerDashboardData`/`getAdminDashboardData`/`getAdvisorReminders`) y
reparte los datos a componentes presentacionales. Esta feature **no tiene
mutaciones propias** — es de solo lectura; los únicos widgets interactivos
que renderiza (`DollarInputs`, `PortsMap` en `admin-view.tsx`;
`NewEventForm`/`EventQuickDrawer` de `agenda` en `advisor-view.tsx`; el modal
de `NewLeadButton` de `leads`) pertenecen a otras features y traen sus
propias acciones.

## Componentes/hooks principales

- **`views/*-view.tsx`** — una vista por rol, cada una dueña de su propia
  query agregada y de decidir qué componentes renderizar.
- **`views/advisor-view.tsx`** — lee `searchParams.estado` (filtro de
  `follow_up_status`, default `pending`) y llama a `getAdvisorReminders`.
  Renderiza los accesos rápidos (nuevo lead, nueva cotización, ver
  cotizaciones) y `AdvisorReminders` con el resultado.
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
- **`components/state-distribution.tsx`** — único componente de esta
  feature que sigue siendo un Server Component async (con su propia query),
  reutilizado por `admin-view.tsx` y `owner-view.tsx`.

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
- **`leads`** (solo lectura): `advisor-view.tsx` usa `NewLeadButton`
  (`leads/components/new-lead-button`); `getAdvisorReminders` lee
  `follow_ups`/`leads` directamente (no reutiliza queries de `leads`).
- **`vehiculos`** (solo lectura): `getAdvisorReminders` lee
  `vehicle_follow_ups`/`vehicles` directamente (no reutiliza queries de
  `vehiculos`).
- **`configuracion`** (solo lectura): `admin-view.tsx` importa
  `DollarInputs`, `PortsMap`, y cada uno trae sus propias acciones.
- **`@/features/auth/lib/auth`** (`requireProfile`/`getPerspective`) en la
  página de ruta.
- **`@/components/ui`** — `Card`, `PageHeader`, `EmptyState`,
  `SegmentedControl`.

## Puntos de extensión

- **Nuevo dato en una perspectiva**: agregar la query a
  `queries/<perspectiva>-dashboard.ts` (o crear una nueva) y pasarlo a un
  componente nuevo o existente en `components/` desde
  `views/<perspectiva>-view.tsx`.
- **Nuevo origen de recordatorio**: agregar el caso al discriminated union
  `AdvisorReminder` en `queries/advisor-reminders.ts`, la query
  correspondiente (con su propia ventana/tope), y el mapeo de
  título/subtítulo/href en `components/advisor-reminders.tsx`.
