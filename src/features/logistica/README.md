# Logística

## Propósito

Parte transversal del módulo de logística (documentos, gastos, estados
granulares de importación creado en sesiones anteriores, ver
`docs/logistica/00-diseno-modulo.md`): la fachada de permisos compartida, el
**tablero de operaciones por fase** (vehículos agrupados por estado
logístico, para detectar qué está trabado) y la **gestión de embarques**
(agrupar vehículos en un contenedor/booking y operar sobre todos a la vez:
prorratear flete, subir un documento común, cambiar de fase en lote). Lo que
es _por vehículo_ (documentos, gastos, timeline) sigue viviendo en
`features/vehiculos` — ver su README, sección "Tab Logística". Nacionalización
y reporte de márgenes son fases futuras, todavía no construidas.

## Estructura de carpetas

```
logistica/
├── types.ts                     # LogisticsPermissions, BoardVehicle, Shipment*, ActionResult
├── queries/
│   ├── logistics-permissions.ts #   getLogisticsPermissions (has_permission() ∩ perspectiva)
│   ├── operations-board.ts      #   getOperationsBoardData (vehículos por fase + bloqueos)
│   ├── board-states.ts          #   getBoardPhaseStates — compartida por tablero y cambio de fase en lote
│   ├── catalogs.ts              #   getLogisticsCatalogs (document_types/expense_categories/contact_companies)
│   ├── shipments.ts             #   getShipmentsListData/getShipmentDetail/getShipmentFormCatalogs/getVehicleActiveShipment
│   ├── shipment-detail.client.ts    #  fetchShipmentDetail (fetch on demand, al abrir el drawer)
│   ├── shipment-vehicles.client.ts  #  fetchActiveShipmentVehicleIds (exclusión del buscador al asignar)
│   └── shipment-documents.client.ts #  uploadShipmentDocument (documento común: 1 objeto Storage, N filas)
├── actions/
│   ├── actions.ts               #   changeVehicleStatePhase (drag&drop del tablero)
│   └── shipments-actions.ts     #   create/updateShipment, add/removeVehicleFromShipment,
│                                 #   prorateShipmentFreight, preview/applyShipmentTransition
├── lib/
│   ├── board-phases.ts          #   isBoardPhaseState — qué estados son columnas del tablero
│   └── state-transition.ts      #   computeTransitionBlock — compartido por tablero y embarques
└── components/
    ├── operations-board.tsx     #   OperationsBoard: kanban drag&drop
    ├── sub-nav.tsx               #   LogisticaSubNav: Tablero ⇄ Embarques
    ├── shipment-card.tsx · shipments-list-client.tsx · shipment-form-modal.tsx · new-shipment-button.tsx
    ├── shipment-drawer/          #   resumen-tab, vehiculos-tab, prorate-freight-modal,
    │                             #   common-document-modal, bulk-state-change-modal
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

El conjunto sale de **`vehicle_states.is_logistics_phase`** (columna agregada
en `20260801120002`), combinada en `lib/board-phases.ts` con otras dos
banderas **ortogonales**:

| Bandera              | Pregunta que responde                                     |
| -------------------- | --------------------------------------------------------- |
| `is_logistics_phase` | ¿es una fase del proceso de importación?                  |
| `is_active`          | ¿sigue vigente? (un estado jubilado no puede ser destino) |
| `!is_final`          | ¿queda algo por destrabar? (un estado final está cerrado) |

Que sean ortogonales importa: los tres estados jubilados que **sí** son
logística (`En tránsito`, `En aduana`, `Liberado de aduana`) están marcados
`is_logistics_phase = true` a propósito. Los filtra `is_active`, no la
bandera nueva — si algún día se reactivan, vuelven al tablero solos.
Conflatir ambas cosas en un único booleano haría que reactivar un estado lo
dejara fuera del tablero sin motivo aparente.

**ANTES** (hasta `20260801120002`) el conjunto se derivaba de un rango de
`sort_order` entre 30 y 85. Era un stand-in explícitamente provisorio y se
rompía en silencio apenas alguien reordenara o agregara un estado desde
configuración — que es justo lo que un catálogo editable invita a hacer. El
backfill de la migración reprodujo exactamente las 12 columnas que la
heurística mostraba, así que el cambio fue invisible para el usuario.

**Ojo con el seed**: `01_base.sql` hace `TRUNCATE` de `vehicle_states` y las
reinserta sin esta columna, y los seeds corren **después** de las
migraciones. El backfill tiene su espejo obligatorio en el bloque 6 de
`supabase/seed/03_logistica.sql`; sin él, un `supabase db reset` deja el
tablero sin ninguna columna.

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

## Embarques

`src/app/(dashboard)/logistica/embarques/page.tsx` → `getShipmentsListData` →
`ShipmentsListClient` (grid de `ShipmentCard` + un único `ShipmentDrawer`
fuera del `.map()`, con `selected` — mismo esqueleto que
`vehicle-list/vehicles-list-client.tsx`). El drawer usa `DetailTabs`
(Resumen/Vehículos) y el detalle se trae on-demand (`fetchShipmentDetail`,
patrón `vehicle-quotes.client.ts`), no en el bundle del listado.

**Principio no negociable, y por qué no hubo que tocar SQL**: el embarque es
una superficie de operación masiva, no dueño de datos. `shipments` no tiene
columna de flete ni de tipo (contenedor/RoRo) — se verificó la migración y el
diseño, ninguno de los dos las contempla, así que la card/el form solo
muestran lo que existe (referencia, naviera, puertos, ETD/ETA, estado). Cada
operación masiva **escribe filas a nivel vehículo**, nunca al embarque:

| Operación            | Qué genera                                                                                                                                                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prorratear flete     | N filas en `vehicle_expenses` (una por vehículo activo, `kind='external'`), monto editable por vehículo, nota con "Prorrateo de flete del embarque X" — `vehicle_expenses` no tiene columna para asociar un gasto a un embarque, así que la nota es el único rastro |
| Documento común      | 1 objeto en Storage + N filas en `vehicle_documents` (una por vehículo activo) apuntando al mismo `storage_path`                                                                                                                                                    |
| Cambiar fase en lote | N llamadas a `change_vehicle_state()`, una por vehículo elegible                                                                                                                                                                                                    |

Consecuencia: **este prompt no requirió ningún cambio de SQL.** La única
extensión de código NO propia de esta feature fue un prop opcional
(`excludeIds`) agregado a `VehicleCombobox` (`vehiculos`), aditivo y
retrocompatible.

### Asignación de vehículos

Un vehículo activo en un embarque no puede estar en otro a la vez — ya lo
garantiza el índice único parcial `shipment_vehicles_active_vehicle_uq
(vehicle_id) WHERE removed_at IS NULL` (migración de embarques). La UI lo
previene además: `fetchActiveShipmentVehicleIds()` trae los ids ya asignados
en cualquier embarque activo y `VehicleCombobox` los excluye de los
resultados de búsqueda (`excludeIds`, prop nueva y opcional). Si igual se
cuela una carrera, `addVehicleToShipment` traduce la violación de la
constraint (`error.code === '23505'`) a un mensaje legible.

**Regla de quitar/agregar vehículos**: solo mientras el embarque está
`planned`. Una vez `in_transit`/`arrived`/`closed` el contenedor ya salió: no
tiene sentido físico agregar un auto a un barco que ya partió, ni
desvincular uno que va físicamente adentro (eso falsearía el historial en
vez de corregir un error de carga). La regla está atada a `status`, no a
`departure_at` (puede estar vacío aunque el estado se haya avanzado a mano).

### Prorratear flete

Modal con monto total + moneda + tipo de cambio (si no es USD) + categoría +
proveedor, reparto **equitativo por defecto** (`splitEqually`, el resto del
redondeo lo absorbe el último vehículo) con montos editables por vehículo.
El botón de confirmar queda deshabilitado si la suma editada no coincide con
el total (tolerancia de un centavo) — validado en el cliente Y de nuevo en
`prorateShipmentFreight` (`targetTotal`), por si el cliente miente.

### Documento común

Sube el archivo **una vez** (mismos límites de tipo/tamaño que
`vehicle-documents.client.ts`, duplicados a propósito — ver Dependencias) y
crea una fila de `vehicle_documents` por vehículo activo, todas con el mismo
`storage_path`. Ruta propia `shipments/{id}/...` en vez de `{vehicleId}/...`:
la RLS de `storage.objects` para `vehicle-files` no depende de la carpeta
(solo de `bucket_id` + `has_permission('logistics.document.write')`), así
que no hace falta fingir que el archivo es de un vehículo en particular.

**✅ RESUELTO en `20260801120001`** (era el riesgo de referencias compartidas
que esta sección reportaba sin arreglar). El borrado de documentos pasó a ser
**suave** y **el objeto de Storage ya nunca se borra**:

- `vehicle_documents` tiene `deleted_at`/`deleted_by`; la política de lectura
  filtra los borrados, igual que `vehicle_expenses`.
- `deleteVehicleDocument` hace `UPDATE ... SET deleted_at`, no `DELETE`, y no
  llama a `storage.remove()`.
- `change_vehicle_state()` dejó de aceptar un documento borrado como evidencia
  de un requisito bloqueante. Esto **no** salía gratis de la RLS: la función es
  `SECURITY DEFINER` y adentro la RLS no se aplica, así que sin el filtro
  explícito en su `NOT EXISTS` un documento borrado habría seguido habilitando
  transiciones, invisible en la UI y sin error.

De las tres opciones que esta sección planteaba se tomó la (a) sin su segunda
mitad: se soft-deletea la fila **pero no se borra el objeto ni siquiera cuando
no queda ninguna fila viva apuntándolo**. Contar referencias antes de borrar
resolvería el bug pero deja el sistema a una condición de carrera de destruir
un archivo compartido; no borrar nunca lo elimina como clase entera de
problema, y Storage es barato. Limpiar huérfanos queda como tarea de
**mantenimiento** (un job que cruce `storage.objects` contra
`vehicle_documents`), nunca como parte del flujo de borrado del usuario.

Sigue valiendo la advertencia inversa: el botón "Eliminar" de `DocumentsPanel`
borra la fila **de ese vehículo**, no el documento del embarque. Para sacar un
documento común de todos los vehículos hay que borrarlo en cada ficha — no hay
acción masiva de borrado (a diferencia de la de subida).

### Cambio de fase en lote

Flujo de 3 pasos, nunca ejecuta parcialmente sin avisar:

1. **Preview** (`previewShipmentTransition`, sin mutar nada): para cada
   vehículo activo, `computeTransitionBlock` (compartido con el tablero, ver
   `lib/state-transition.ts`) dice si puede pasar a la fase elegida y por
   qué no si no puede.
2. El usuario ve cuántos pueden avanzar y cuántos no (con motivo por
   vehículo) y decide: avanzar solo con los elegibles, o cancelar.
3. **Apply** (`applyShipmentTransition`): una nota opcional para todo el
   lote (`usePrompt`, una sola vez), y una llamada a `change_vehicle_state()`
   por vehículo elegible — el rechazo del servidor sigue siendo la fuente de
   verdad aunque el preview haya dicho que sí (pudo cambiar algo entre
   medio). El resultado se reporta vehículo por vehículo, nunca un "listo"
   genérico.

Las fases ofrecidas como destino son las mismas `getBoardPhaseStates()` del
tablero (la cadena logística) — un embarque solo tiene sentido moviendo
vehículos a través de esas fases, no de las de venta.

### Vista del asesor

La RLS de `shipments` (ver migración de embarques) ya resuelve el alcance:
`EXISTS (... can_access_vehicle_logistics(sv.vehicle_id) ...) OR
get_my_role() IN ('admin','owner')`, así que `getShipmentsListData` no
repite ningún filtro de alcance — a diferencia de `getOperationsBoardData`,
que sí tiene que hacerlo porque lee `vehicles`, una tabla sin ese mismo
recorte en su propia RLS. Un asesor no tiene los 3 botones de operación
masiva ni "Editar"/"Agregar vehículo" (todo detrás de `canWriteShipments`,
que ya intersecta con la perspectiva).

**Límite heredado, no nuevo**: `contact_companies` (naviera) está gateada a
admin/owner por su propia RLS desde antes de este prompt — un asesor viendo
el resumen de un embarque con naviera asignada ve el campo en blanco (`—`),
mismo comportamiento ya documentado para `vehicle_expenses.contact_company_name`
en la ficha del vehículo.

## Nacionalización (solo modelo de datos, sin UI todavía)

`20260801120003` agregó `customs_declarations` + `customs_declaration_vehicles`.
**No hay queries, actions ni pantallas todavía** — eso es una fase aparte.

**Qué NO vive en esas tablas, y por qué son delgadas.** Casi toda la
nacionalización ya tenía dónde vivir: el archivo de la DUI y del MIC/DTA son
`vehicle_documents` (ambos tipos ya sembrados, y requisitos bloqueantes del
estado "En nacionalización"), los tributos / honorarios del despachante /
almacenaje en recinto son `vehicle_expenses` (las tres categorías ya
sembradas), y el avance del trámite son estados. Lo único sin hogar eran los
datos **estructurados** de la declaración: número de DUI, canal de aforo
(`green`/`yellow`/`red`), fecha de aceptación, **fecha límite de pago de
tributos**, despachante y recinto aduanero. Eso —y nada más— es la tabla. En
particular **no** se guarda ahí el monto de los tributos: sería el costo más
grande de la etapa viviendo fuera de `vehicle_expenses`, y
`get_vehicle_margin()` dejaría de verlo.

**Cardinalidad: N:M.** Una DUI puede amparar varios vehículos (confirmado con
el negocio). Rige el mismo principio que embarques — _la declaración es una
superficie de operación masiva, no dueña de datos_ — así que cuando se
construya la UI debe **reusar lo de embarques**, no duplicarlo: tributos como
N filas de `vehicle_expenses` (prorrateadas con el mismo modal), la DUI como N
filas de `vehicle_documents` apuntando al mismo objeto de Storage, y el avance
como N llamadas a `change_vehicle_state()`. Un vehículo se nacionaliza una vez
sola, así que hay un índice único parcial sobre `vehicle_id WHERE removed_at
IS NULL`, igual que en `shipment_vehicles`.

`customs_declarations.tax_due_date` es el insumo de la alerta de mayor valor
del módulo (3 días hábiles desde la aceptación; vencerla cuesta multas y
almacenaje) y ya tiene índice para eso. Se guarda como fecha, no se deriva de
`accepted_at`, porque los días hábiles dependen de feriados que el sistema no
modela.

Permiso propio: **`logistics.customs.write`** (`canWriteCustoms`), no se reusa
`logistics.shipment.write` — hoy coinciden en rol por casualidad, no por
definición.

## Dependencias

- **`@/features/vehiculos`**: `changeVehicleStatePhase` llama al mismo RPC
  `change_vehicle_state` que `vehiculos/actions/actions.ts`
  (`changeVehicleState`) — duplicado deliberadamente, no importado, porque
  cada action revalida su propia ruta. Mismo criterio que
  `changeOpportunityStage`/`changeOpportunityState` entre `oportunidades` y
  `leads` (ver README de `oportunidades`).
- **`@/features/vehiculos/components/subs/vehicle-combobox`** (`VehicleCombobox`)
  — usado para asignar vehículos a un embarque. Se le agregó un prop opcional
  `excludeIds` (aditivo, no rompe a `leads`/`oportunidades`, sus otros
  consumidores) para no ofrecer vehículos ya asignados a otro embarque activo.
- **`vehiculos/queries/vehicle-documents.client.ts`**: `MAX_FILE_BYTES`/
  `ALLOWED_MIME_TYPES`/la validación de archivo están **duplicadas** en
  `shipment-documents.client.ts` a propósito — importarlas invertiría el
  sentido real de la dependencia entre features (`vehiculos` depende de
  `logistica` para permisos, no al revés).
- **`@/features/auth`** (`requireProfile`), **`@/lib`** (supabase, layout/
  perspective, utils, dates).
- **`@/components/ui`**: `PageHeader`, `EmptyState`, `FilterBar`, `Drawer`,
  `Modal`, `DetailTabs`, `Field`, `use-confirm` (`useConfirm`/`usePrompt`).
- Consumida por `vehiculos`: `getLogisticsPermissions` se movió acá porque es
  la pieza compartida entre la ficha de vehículo y el tablero — `vehiculos`
  la importa desde `@/features/logistica/queries/logistics-permissions`.
  `vehicle-logistics.ts` también importa `getVehicleActiveShipment` de acá
  para mostrar, con link, el embarque activo de un vehículo en su tab
  Logística — mismo sentido de dependencia (`vehiculos` → `logistica`).

## Puntos de extensión

- **Agregar/quitar una fase del tablero**: marcar
  `vehicle_states.is_logistics_phase`. Nada de código. Si el estado es nuevo,
  acordarse del espejo en `supabase/seed/03_logistica.sql` para que sobreviva
  a un `db reset` (ver "Ojo con el seed" arriba).
- **Nuevo permiso de logística**: `CASE` de `has_permission()` (migración) →
  `ROLE_GATE` en `queries/logistics-permissions.ts` (para que la intersección
  con perspectiva lo cubra) → `LogisticsPermissions` en `types.ts` → usar el
  booleano nuevo, nunca comparar `role`. **Los tres pasos o ninguno**: una
  política que use una clave ausente del `CASE` deniega a todos —incluido
  `owner`— sin ningún error visible.
- **UI de nacionalización**: el modelo ya está (`20260801120003`); falta
  `queries/`/`actions/`/pantalla. Reusar las piezas de embarques, no
  duplicarlas (ver la sección de Nacionalización).
- **Filtro nuevo del tablero** (ej. por asesor): `OperationsBoardFilters` en
  `queries/operations-board.ts` → `FilterBar` en la página.
- **Borrado seguro de documento común de embarque**: ver el aviso de riesgo
  en "Documento común" arriba — pendiente de decisión, no de implementación
  (las tres opciones ya están descritas).
- **Nuevo campo de `shipments`** (ej. costo de flete propio, si el negocio
  decide que sí quiere guardarlo ahí): columna en BD → `pnpm gen:types` →
  `ShipmentDetail`/`ShipmentListItem` en `types.ts` → `queries/shipments.ts` +
  `shipment-detail.client.ts` (mismos campos en ambos) →
  `ShipmentFormModal`/`ResumenTab`. Pensarlo dos veces primero: es exactamente
  el tipo de campo que el principio "el embarque no es dueño de datos" de
  esta sesión desaconseja.
- **Nacionalización / reporte de márgenes**: próximas secciones de esta
  misma feature — no anticipadas todavía.
