# Dashboard

## Propósito

Página de inicio (`/dashboard`): 4 contadores comunes a todos los roles más
una vista específica por perspectiva activa (asesor / admin / dueño). Cada
perspectiva muestra información distinta orientada al rol.

## Estructura de carpetas

```
dashboard/
├── queries/
│   ├── stats.ts                      # getDashboardStatsData: los 4 contadores del tope
│   ├── state-distribution.ts         # getVehicleCountsByState: conteo de vehículos por estado
│   ├── owner-dashboard.ts            # getOwnerDashboardData
│   └── admin-dashboard.ts            # getAdminDashboardData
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
de `queries/` (`getOwnerDashboardData`/`getAdminDashboardData`) y reparte los
datos a componentes presentacionales (`RecentVehiclesCard`, `RemindersCard`,
`StateDistribution`, `LeadsListClient` de `leads`). La excepción es
`advisor-view.tsx`, que reutiliza `getLeadsList` de `leads/queries/` (misma
query, filtros y paginación que `/leads`) en vez de tener una query propia.
Esta feature **no tiene mutaciones propias** —
es de solo lectura; los únicos widgets interactivos que renderiza
(`DollarInputs`, `ConfiguracionModal`→`ConfiguracionPanel`, `PortsMap`)
pertenecen a `configuracion` y traen sus propias acciones.

## Componentes/hooks principales

- **`views/*-view.tsx`** — una vista por rol, cada una dueña de su propia
  query agregada y de decidir qué componentes renderizar (excepto
  `advisor-view.tsx`, ver abajo).
- **`views/advisor-view.tsx`** — recibe `searchParams` de la página de ruta y
  llama a `getLeadsList` (`leads/queries/leads-list.ts`) para tener los mismos
  filtros (`FilterBar` + `buildLeadsFilters`), orden por defecto (más
  reciente agregado) y paginación (`PaginationBar`, `basePath="/dashboard"`)
  que `/leads`, en vez de una query propia con un límite fijo.
- **`components/stats.tsx`** / **`state-distribution.tsx`** — únicos
  componentes de esta feature que siguen siendo Server Components async (con
  su propia query), porque son piezas pequeñas y reutilizadas por más de una
  vista; el resto de componentes son presentacionales puros.

## Dependencias

- **`configuracion`** (solo lectura): `admin-view.tsx` importa `DollarInputs`,
  `ConfiguracionModal`, `ConfiguracionPanel`, `PortsMap`, y cada uno trae sus
  propias acciones desde `configuracion` (incluida `updateDollarRates`, que
  vive en `configuracion/actions/settings-actions.ts`).
- **`leads`** (solo lectura): `advisor-view.tsx` usa `getLeadsList` y
  `LEADS_LIST_PAGE_SIZE` (`leads/queries/leads-list`), `buildLeadsFilters`
  (`leads/lib/leads-filters`) y `LeadsListClient`
  (`leads/components/leads-list`).
- **`@/features/auth/lib/auth`** (`requireProfile`/`getPerspective`) en la
  página de ruta.
- **`@/components/ui`** — `Card`, `PageHeader`, `EmptyState`.

## Puntos de extensión

- **Nuevo contador en el tope**: `queries/stats.ts` (agregar query al
  `Promise.all` + campo en `DashboardStatsData`) → `components/stats.tsx`
  (nuevo `StatLink`).
- **Nuevo dato en una perspectiva**: agregar la query a
  `queries/<perspectiva>-dashboard.ts` y pasarlo a un componente nuevo o
  existente en `components/` desde `views/<perspectiva>-view.tsx`.
