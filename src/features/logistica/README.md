# Logística

## Propósito

Parte transversal del módulo de logística (documentos, gastos, estados
granulares de importación creado en sesiones anteriores, ver
`docs/logistica/00-diseno-modulo.md`): la fachada de permisos compartida y el
**tablero de operaciones por fase**, donde el equipo ve todos los vehículos
agrupados por estado logístico y detecta qué está trabado. Lo que es _por
vehículo_ (documentos, gastos, timeline) sigue viviendo en
`features/vehiculos` — ver su README, sección "Tab Logística". Embarques,
nacionalización y reporte de márgenes son fases futuras, todavía no
construidas.

## Estructura de carpetas

```
logistica/
├── types.ts                     # LogisticsPermissions, BoardVehicle, ActionResult
├── queries/
│   ├── logistics-permissions.ts #   getLogisticsPermissions (has_permission() ∩ perspectiva)
│   └── operations-board.ts      #   getOperationsBoardData (vehículos por fase + bloqueos)
├── actions/
│   └── actions.ts               #   changeVehicleStatePhase (drag&drop del tablero)
├── lib/
│   └── board-phases.ts          #   isBoardPhaseState — qué estados son columnas del tablero
└── components/
    ├── operations-board.tsx     #   OperationsBoard: kanban drag&drop
    └── index.ts
```

## Permisos × perspectiva (corrección de esta sesión)

`getLogisticsPermissions()` vivía en `vehiculos` y era **independiente** de la
perspectiva simulada (`getPerspective()`): resolvía siempre contra el rol
REAL, así que un owner en perspectiva "asesor" veía las secciones viejas de
la app restringidas pero los controles de logística seguían habilitados. Se
corrigió acá:

```
permisos_efectivos = permisos(rol_real) ∩ permisos(perspectiva_activa)
```

La perspectiva **solo puede restringir, nunca ampliar** — `ROLE_GATE` en
`logistics-permissions.ts` espeja el `CASE` de `has_permission()` en SQL
únicamente para poder aplicar esa intersección (SQL no tiene concepto de
perspectiva). Es la única duplicación de esa fuente de verdad en el
proyecto: si el `CASE` de `has_permission()` cambia, `ROLE_GATE` hay que
actualizarlo a mano.

**Importante, y documentado también en el README de `vehiculos`**: la
perspectiva sigue siendo una simulación de UI, no un límite de seguridad.
RLS evalúa el rol REAL, no la perspectiva — un owner en perspectiva "asesor"
podría escribir igual llamando el RPC directo (`change_vehicle_state`,
`has_permission`-gated inserts, etc.). Es aceptable y deliberado: la
perspectiva existe para _ver_ lo que ve otro rol, no para _restringir_ al
usuario real.

## El tablero de operaciones

`src/app/(dashboard)/logistica/page.tsx` → `getOperationsBoardData(filters)`
→ `OperationsBoard` (mismo patrón que
`oportunidades/components/opportunities-board.tsx`: drag & drop nativo
HTML5 sin librería, espejo optimista que revierte si la action falla).

### Qué columnas se muestran

**Decisión: solo la cadena logística**, no los 24 estados de `vehicle_states`
ni los estados de venta. Un tablero de 21+ columnas es inusable, y mezclar
"vehículo recién comprado" con "vehículo entregado y cobrado" no ayuda a ver
qué está trabado en el _proceso de importación_, que es lo que este tablero
resuelve.

No existe hoy una columna en `vehicle_states` que distinga estado logístico
de estado de venta, así que el conjunto se **deriva de `sort_order`**
(`lib/board-phases.ts`, `isBoardPhaseState`): rango `[30, 85]` — desde
"Subasta ganada" (entrada al flujo tras el remate) hasta "Alistamiento /
preparación final" (última parada antes de la etapa comercial, que arranca
en 90 con "Reservado") — excluyendo además `is_final` (para no incluir
"Subasta perdida", que cae en el rango numérico pero es un callejón sin
salida, no una fase con algo que destrabar) e `is_active = false` (estados
jubilados, que tampoco pueden ser destino de ninguna transición).

**Esto es un punto de extensión pendiente de aprobación, no una decisión
cerrada**: se propuso agregar `vehicle_states.is_logistics_phase boolean` (o
similar) para reemplazar el rango numérico por un flag explícito y
configurable por el negocio — no se agregó sin más porque es una decisión de
negocio (qué entra, qué pasa con un estado nuevo) y no correspondía tomarla
sola. Si se agrega esa columna, `isBoardPhaseState` es el único lugar a
tocar.

### La tarjeta

Mínima, como en `oportunidades`: lote + nombre, **días en el estado actual**
(la señal operativa — de qué vehículo hay que ocuparse), documentos
pendientes de revisión si los hay, asesor responsable si el vehículo tiene
un lead vinculado con un asesor "owner" (`lead_advisors.access_type =
'owner'`). Clic **linkea a `/vehiculos/{id}`** en vez de reusar
`VehicleQuickDrawer`: el drawer necesita la fila `Vehicle` completa,
`creatorName`, `exchangeMode` y el estado de `ShareModal`/`PhotoSwipeViewer`
que hoy solo administra `vehicles-list-client.tsx` — replicar ese estado acá
para una tarjeta que ya es deliberadamente mínima no valía el costo. La
página completa ya tiene la tab Logística, `StateChanger` y todo lo demás.

### Drag & drop con requisitos

Antes de soltar, el tablero ya sabe (viene resuelto del servidor en
`getOperationsBoardData`) qué columnas son destino válido para la tarjeta
que se está arrastrando: combina el grafo de `vehicle_state_transitions`
(¿existe la transición?) con `vehicle_state_requirements` (¿hay un
documento bloqueante sin aprobar?). Las columnas no válidas se atenúan
(`opacity-40 grayscale`) con candado y `title` con el motivo — mismo
criterio `blockedReasons` de `StateChanger`. El rechazo de
`change_vehicle_state()` sigue siendo la fuente de verdad si igual se
intenta soltar ahí (no debería poder pasar: sin `preventDefault()` en
`onDragOver` para una columna inválida, el navegador no dispara `onDrop`).

**Sin permiso, el tablero no es arrastrable en absoluto** (`canDrag`). No
hay una clave de `has_permission()` para "transicionar estado de vehículo"
— `change_vehicle_state()` lo gobierna con `vehicle_states.allowed_roles` /
`vehicle_state_transitions.allowed_roles`, donde owner/admin siempre pueden.
`canDrag` espeja esa misma regla (`profile.role === 'admin' || 'owner'`),
resuelta una vez en `getOperationsBoardData` con el rol REAL (no la
perspectiva — ver más abajo).

### Alcance por vehículo (vista del asesor)

Un asesor solo ve vehículos de leads a los que tiene acceso o que él mismo
registró — mismo criterio que `can_access_vehicle_logistics()`, pero
resuelto sin llamar esa función una vez por vehículo: se lee `leads` (RLS ya
lo filtra por el rol REAL) y se cruza con `vehicle_leads`/`created_by`. Esto
es deliberadamente **perspective-blind**, igual que
`can_access_vehicle_logistics()` en sí: un owner en perspectiva "asesor" ve
igual el tablero completo, porque la función que esto reemplaza tampoco mira
la perspectiva. Solo los **permisos de escritura** (`getLogisticsPermissions`)
respetan la perspectiva — la _visibilidad_ de filas siempre fue, y sigue
siendo, del rol real.

`hasAnyAccessibleVehicle` distingue "sin acceso a ningún vehículo" (mensaje
de candado) de "sin vehículos en esta fase todavía" (mensaje neutro) —
mismo criterio que `LogisticaResumenTab` en el drawer de `vehiculos`.

### Filtros

`FilterBar` + `searchParams` (`q` para lote/nombre/VIN, `dias` para
antigüedad en el estado — 7+/15+/30+, aplicado en el servidor sobre el
`daysInState` ya calculado). Se evaluó agregar un filtro por asesor y se
descartó por ahora: "asesor responsable" es un campo derivado (join a
`lead_advisors`, no una columna propia) y añadir un selector sobre un campo
opcional/derivado sumaba complejidad por un beneficio incierto en esta
primera versión del tablero — puede agregarse más adelante si el negocio lo
pide.

## Dependencias

- **`@/features/vehiculos`**: `changeVehicleStatePhase` llama al mismo RPC
  `change_vehicle_state` que `vehiculos/actions/actions.ts`
  (`changeVehicleState`) — duplicado deliberadamente, no importado, porque
  cada action revalida su propia ruta. Mismo criterio que
  `changeOpportunityStage`/`changeOpportunityState` entre `oportunidades` y
  `leads` (ver README de `oportunidades`).
- **`@/features/auth`** (`requireProfile`), **`@/lib`** (supabase, layout/
  perspective, utils).
- **`@/components/ui`**: `PageHeader`, `EmptyState`, `FilterBar`,
  `use-confirm` (`usePrompt`).
- Consumida por `vehiculos`: `getLogisticsPermissions` se movió acá porque es
  la pieza compartida entre la ficha de vehículo y el tablero — `vehiculos`
  la importa desde `@/features/logistica/queries/logistics-permissions`.

## Puntos de extensión

- **Columnas del tablero**: ver "Qué columnas se muestran" arriba —
  `lib/board-phases.ts` es el único lugar a tocar, hoy o cuando exista
  `vehicle_states.is_logistics_phase`.
- **Nuevo permiso de logística**: `CASE` de `has_permission()` (SQL, fase
  aparte) → `ROLE_GATE` en `queries/logistics-permissions.ts` (para que la
  intersección con perspectiva lo cubra) → `LogisticsPermissions` en
  `types.ts` → usar el booleano nuevo, nunca comparar `role`.
- **Filtro nuevo del tablero** (ej. por asesor): `OperationsBoardFilters` en
  `queries/operations-board.ts` → `FilterBar` en la página.
- **Embarques / nacionalización / márgenes**: próximas features o
  secciones de esta misma feature — no anticipadas todavía.
