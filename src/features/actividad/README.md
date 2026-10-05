# Actividad

## Propósito

Bitácora de auditoría del sistema (`/actividad`, solo owner/admin): qué
cambió, quién lo hizo y sobre qué registro, leyendo `audit_logs` (66 valores
de `log_action`, escritos por triggers SQL en casi todas las tablas de
negocio). La lista agrupa por día; cada fila abre un drawer con el detalle
completo — antes/después campo por campo — que hasta ahora quedaba oculto
detrás de un resumen de una línea.

## Estructura de carpetas

```
actividad/
├── lib/
│   ├── action-labels.ts          # ACTION_LABEL/ACTION_TONE: Record<LogAction,_> exhaustivos
│   ├── target-table-labels.ts    # targetTableLabel/TargetTableIcon/targetRecordRoute
│   ├── field-labels.ts           # fieldLabel(): mapa + fallback al valor crudo
│   ├── audit-summary.ts          # summarize()/changedKeys() — mismo algoritmo que la page original
│   ├── flow-wait-lift.ts         # H10: la fila `flow_wait_lifted` (causa y esperas) en español para el detalle
│   ├── audit-summary.test.ts
│   ├── date-range.ts             # rangoStartISO('hoy'|'7d'|'30d'), en America/La_Paz
│   ├── group-by-day.ts           # groupAuditLogsByDay(), dayLabel()
│   ├── group-by-day.test.ts
│   └── pagination.ts             # PAGE_SIZE/SEARCH_CAP (fuera de queries/, ver nota abajo)
├── queries/
│   └── audit-log.ts              # getAuditLogPage() — server-only
└── components/
    └── actividad/
        ├── index.ts                    # barrel (ActividadScreen, RangoSelect)
        ├── actividad-screen.tsx        # 'use client', dueño de qué fila está abierta
        ├── rango-select.tsx            # <select> de rango sincronizado con ?rango=
        ├── day-group.tsx
        ├── audit-row.tsx
        └── audit-detail-drawer.tsx     # usa el Drawer genérico de @/components/ui/drawer
```

`lib/pagination.ts` existe separado de `queries/audit-log.ts` (que importa
`'server-only'`) porque `ActividadScreen` ('use client') necesita `SEARCH_CAP`
para el aviso de tope de búsqueda — importar un _valor_ (no un tipo) desde un
módulo `server-only` rompe el build de Turbopack, aunque el import sea
correcto en tiempo de ejecución.

## Flujo de datos

`src/app/(dashboard)/actividad/page.tsx`: `requireRole('owner','admin')` →
`getAuditLogPage(searchParams)` (`queries/audit-log.ts`) → pasa el resultado

- `searchParams` a `ActividadScreen`. El `FilterBar` (con `extraFilters` para
  "Acción") y el `RangoSelect` viven en `page.tsx`, no en el screen.

`getAuditLogPage()` conserva las dos ramas que ya existían antes de esta
pantalla (ver git history): con `q`, trae hasta `SEARCH_CAP` (500) filas y
filtra client-side (incluye `actor.full_name`, un campo de join no filtrable
en SQL), sin paginación real; sin `q`, `range()` real con `PAGE_SIZE=10`.
Ambas ramas aceptan `accion` (`log_action` real, vía `asEnum`) y `rango`
(`.gte('created_at', rangoStartISO(rango))`) — default de `rango`: sin
filtro ("todo"), no un rango nuevo.

El filtro de "Acción" **no** es una lista de pills escrita a mano (como en
el prototipo de referencia): las opciones se generan iterando
`Constants.public.Enums.log_action` (66 valores reales) mapeadas a español
vía `ACTION_LABEL`, reusando el `extraFilters` que `FilterBar` ya soportaba
sin necesidad de tocarlo.

## Componentes principales

- **`actividad-screen.tsx` (`ActividadScreen`)** — único estado propio:
  `selectedId`. La fila abierta se deriva de `rows` (la página actual —a
  diferencia de `equipo`, acá la paginación es server-side real, no hay una
  "lista completa" separada de la filtrada). Agrupa con
  `groupAuditLogsByDay()` y renderiza los `DayGroup` + `PaginationBar` (oculta
  mientras hay búsqueda) + `AuditDetailDrawer`.
- **`audit-row.tsx`** — presentacional: hora + relativo, avatar de iniciales
  (gris si `actor == null` = "Sistema"), pill de tono de acción
  (`badge-pine`/`badge-copper`/`badge-rust`; el tono `warn` —para acciones
  sensibles de seguridad/acceso— usa `--viz-status-warn` inline, no existe
  `badge-amber`), chip de entidad, `summarize()` + pills mono de los campos
  cambiados.
- **`audit-detail-drawer.tsx`** — `Drawer` genérico sin tocarlo. Tres
  tratamientos de la tarjeta "Cambios" según el caso: diff antes/después
  (update con ambos lados), "Datos del registro" de un solo lado (creación,
  sin `old_data`), "Datos eliminados" de un solo lado (borrado, sin
  `new_data`). El CTA "Ir al registro" solo aparece para `target_table` con
  ruta determinística (`leads`, `quotes`) — `vehicles` queda afuera porque la
  ruta real depende del origen (usa/china/oficina) y ni `target_table` ni
  `action` lo dicen; resolverlo pediría una query adicional fuera de alcance.
  Guarda el último `row` no-nulo en estado local para no vaciar el contenido
  durante los ~300ms de animación de cierre del `Drawer`.
- **La fila `flow_wait_lifted` (H10)** — una espera «a otro flujo» dejó de frenar sin que llegara lo esperado (se cerró el
  proyecto de repuestos, pasó a stock el repuesto que faltaba, o el vehículo se mandó a la papelera). Una fila por
  entidad, `target_table = 'vehicles' | 'china_units'`; no termina en `_updated`, así que la lista muestra el nombre
  de la entidad (`label`) y el detalle no dibuja un diff: `audit-detail-drawer.tsx` pasa `cause` y `waits` a español
  con `lib/flow-wait-lift.ts` («Para entrar a «Chapería finalizada» esperaba repuestos en «Instalado»: llegaron 0 de 2»).
  La fila no se fabrica por la API (`audit_logs` no admite `INSERT` directo): la escriben tres triggers de la base
  (migración `20261005180000`).
- **`target-table-labels.tsx` (`TargetTableIcon`)** — un componente con
  `switch` sobre `target_table`, no una función que devuelve un `LucideIcon`
  seleccionado dinámicamente: esto último dispara la regla
  `react-hooks/static-components` del compilador de React (lo trata como si
  "creara un componente" en cada render).

## Mapas de traducción

Tres mapas independientes, todos con el mismo criterio de CLAUDE.md
("mapa explícito + fallback al valor crudo, nunca regex"):

- **`ACTION_LABEL`/`ACTION_TONE`** (`action-labels.ts`) — `Record<LogAction,
_>` **exhaustivos** (TS obliga a cubrir las 66 claves; agregar un valor al
  enum sin su label no compila). Varios valores del enum (`login`, `logout`,
  `follow_up_*`, `event_*`, `state_*`, `transition_*`, `lead_viewed_profile`)
  no los emite ningún trigger SQL hoy — reservados para código de aplicación
  futuro — pero igual están traducidos, para no dejarlos sin etiqueta el día
  que se usen.
- **`TARGET_TABLE_LABEL`** (`target-table-labels.tsx`) — `Record<string,
string>` + fallback: `target_table` es texto libre (nombre real de tabla
  postgres), no un enum, así que no se puede ser exhaustivo. Cubre los
  valores confirmados grepeando las migraciones que escriben `audit_logs`.
- **`FIELD_LABEL`** (`field-labels.ts`) — `Record<string, string>` + fallback,
  deliberadamente no exhaustivo (son columnas de decenas de tablas
  distintas); cubre los campos más comunes vistos en `supabase/seed/
07_actividad.sql`. La mayoría de los campos cae al fallback crudo, y es lo
  esperado (verificado en el navegador: `public_highlight`, `lead_id`, etc.
  salen tal cual, sin traducir, y se leen bien igual).

## Dependencias

- **`@/components/ui`** — `PageHeader`, `Card`, `EmptyState`, `Drawer`,
  `FilterBar` (su prop `extraFilters`, ya existente), `PaginationBar`.
- **`@/lib/dates`** — `fmtDateTime`, `relativeTime`, `boliviaDateKey`,
  `boliviaToday`, `parseDateOnly`, `serializeDateOnly`.
- **`@/lib/utils`** — `asEnum`, `normalizeSearch`, `initials`, `cn`.
- Sin librerías nuevas (`date-fns`/`date-fns-tz` ya eran dependencias).
- No consume ni es consumida por otras features de `src/features/`.

## Puntos de extensión

- **CTA "Ir al registro" para `vehicles`**: hoy omitido por la ambigüedad de
  origen (usa/china/oficina). Si el negocio lo pide, `targetRecordRoute()`
  en `lib/target-table-labels.tsx` es el único lugar a tocar — probablemente
  leyendo un campo de origen del propio `new_data`/`old_data` si está
  presente, en vez de una query adicional.
- **Agrupar el filtro de Acción por entidad** (como las 5 pills del
  prototipo: Vehículos/Leads/Cotizaciones/Sistema): se decidió no hacerlo —
  el pedido explícito era derivar las opciones del enum real, no agrupar a
  mano — pero si hiciera falta, viviría como una capa sobre `ACTION_LABEL`
  en `lib/action-labels.ts`, no reemplazándolo.
