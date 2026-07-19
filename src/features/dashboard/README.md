# Dashboard

## Propósito

Página de inicio (`/dashboard`): 4 contadores comunes a todos los roles más
una vista específica por perspectiva activa (asesor / admin / dueño). Cada
perspectiva muestra información distinta orientada al rol.

## Estructura de carpetas

```
dashboard/
├── actions.ts                        # updateDollarRates (mutación de app_settings, ver Dependencias)
├── queries/
│   ├── stats.ts                      # getDashboardStatsData: los 4 contadores del tope
│   ├── state-distribution.ts         # getVehicleCountsByState: conteo de vehículos por estado
│   ├── owner-dashboard.ts            # getOwnerDashboardData
│   ├── admin-dashboard.ts            # getAdminDashboardData
│   └── advisor-dashboard.ts          # getAdvisorDashboardData (la más pesada: leads + previews)
├── components/
│   ├── stats.tsx                     # DashboardStats: los 4 StatLink de arriba
│   ├── state-distribution.tsx        # StateDistribution: barras por estado (admin/owner)
│   ├── recent-vehicles-card.tsx      # RecentVehiclesCard: presentacional puro (owner)
│   └── reminders-card.tsx            # RemindersCard: presentacional puro (advisor/admin)
└── views/
    ├── owner-view.tsx                 # OwnerDashboard: vehículos recientes + inventario
    ├── admin-view.tsx                 # AdminDashboard: mapa de puertos + recordatorios + dólar + config
    └── advisor-view.tsx               # AdvisorDashboard: leads recientes + recordatorios
```

## Flujo de datos

`src/app/(dashboard)/dashboard/page.tsx` es una página delgada:
`requireProfile()` + `getPerspective()` (rol activo, puede diferir del rol real
si hay "vista como") y renderiza `DashboardStats` más una de las 3 vistas
según `role`. Cada vista es un Server Component que llama a su propia función
de `queries/` (`getOwnerDashboardData`/`getAdminDashboardData`/
`getAdvisorDashboardData`) y reparte los datos a componentes presentacionales
(`RecentVehiclesCard`, `RemindersCard`, `StateDistribution`,
`LeadsListClient` de `leads`). No hay mutaciones propias en las vistas — solo
lectura; los únicos widgets interactivos que renderiza (`DollarInputs`,
`ConfiguracionModal`→`ConfiguracionPanel`, `PortsMap`) pertenecen a
`configuracion` y traen sus propias acciones.

`actions.ts` (`updateDollarRates`) es la única mutación propia de esta
feature, usada por `DollarInputs` (que vive en `configuracion`, ver
Dependencias).

## Componentes/hooks principales

- **`views/*-view.tsx`** — una vista por rol, cada una dueña de su propia
  query agregada y de decidir qué componentes renderizar.
- **`queries/advisor-dashboard.ts`** — la query más compleja: trae hasta 20
  leads recientes y, si hay alguno, 5 sub-queries en paralelo (oportunidades
  abiertas, últimos 3 seguimientos, últimas 3 cotizaciones, tags) que agrega
  en memoria a `Map<leadId, ...>` para pasarle previews a `LeadsListClient`
  sin queries N+1 en el cliente.
- **`components/stats.tsx`** / **`state-distribution.tsx`** — únicos
  componentes de esta feature que siguen siendo Server Components async (con
  su propia query), porque son piezas pequeñas y reutilizadas por más de una
  vista; el resto de componentes son presentacionales puros.

## Dependencias

- **`configuracion`** (solo lectura): `admin-view.tsx` importa `DollarInputs`,
  `ConfiguracionModal`, `ConfiguracionPanel`, `PortsMap`. `DollarInputs` a su
  vez llama `updateDollarRates`, que está definida **en esta feature**
  (`dashboard/actions.ts`) pese a mutar un dato de `configuracion`
  (`app_settings.quote_official_dollar`/`quote_blue_dollar`) — dependencia
  invertida conocida, no resuelta en este refactor por cruzar dos features.
- **`leads`** (solo lectura): `advisor-view.tsx` usa `LeadsListClient` y los
  tipos `LeadFollowUpPreview`/`LeadQuotePreview` de
  `leads/components/leads-list`.
- **`@/features/auth/lib/auth`** (`requireRole`) en `actions.ts`;
  `requireProfile`/`getPerspective` en la página de ruta.
- **`@/components/ui`** — `Card`, `PageHeader`, `EmptyState`.

## Puntos de extensión

- **Nuevo contador en el tope**: `queries/stats.ts` (agregar query al
  `Promise.all` + campo en `DashboardStatsData`) → `components/stats.tsx`
  (nuevo `StatLink`).
- **Nuevo dato en una perspectiva**: agregar la query a
  `queries/<perspectiva>-dashboard.ts` y pasarlo a un componente nuevo o
  existente en `components/` desde `views/<perspectiva>-view.tsx`.
- **Mover `updateDollarRates` a `configuracion`**: candidato ya identificado
  (ver Dependencias); implica actualizar el import en
  `configuracion/components/subs/dollar-inputs.tsx` — cruza dos features, no
  se ejecutó aquí.
