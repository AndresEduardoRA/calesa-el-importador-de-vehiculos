# Logística

## Propósito

Parte transversal del módulo de logística (documentos, gastos, estados
granulares de importación creado en sesiones anteriores, ver
`docs/logistica/00-diseno-modulo.md`): la fachada de permisos compartida, el
**tablero de operaciones por fase** (vehículos agrupados por estado
logístico, para detectar qué está trabado), la **gestión de embarques** y la
**gestión de nacionalización** (agrupar vehículos en un embarque o una
declaración aduanera y operar sobre todos a la vez: prorratear/asignar un
gasto, subir un documento común, cambiar de fase en lote — las tres
operaciones masivas están extraídas a `components/shared/`, ver más abajo).
Lo que es _por vehículo_ (documentos, gastos, timeline, margen real) sigue
viviendo en `features/vehiculos` — ver su README, secciones "Tab Logística" y
"Margen real". Las **alertas** del módulo son SQL puro (ver sección propia más
abajo): no tienen código en esta carpeta. El reporte consolidado de márgenes
entre vehículos es la única fase que queda sin construir.

## Estructura de carpetas

```
logistica/
├── types.ts                     # LogisticsPermissions, BoardVehicle, EntityVehicleRow,
│                                 #   BulkTransition*, Shipment*, CustomsDeclaration*, ActionResult
├── queries/
│   ├── logistics-permissions.ts #   getLogisticsPermissions (proyecta getEffectivePermissions)
│   ├── logistics-drawer-context.ts # getLogisticsDrawerContext — sesión, permisos y tipo de
│   │                             #   cambio que el drawer operativo baja por props
│   ├── logistics-vehicle-drawer.client.ts # fetchLogisticsVehicleDrawer (fetch on demand al abrir)
│   ├── vehicle-phase.client.ts  #   fetchVehiclePhases — la fase de N vehículos para los drawers de
│   │                             #   leads y cotizaciones (lee `vehicles`, no la vista con permisos)
│   ├── operations-board.ts      #   getOperationsBoardData/getBoardColumnPage/fetchBoardColumn/
│   │                             #   getBoardTransitionContext/getBoardVehicleScope — datos del tablero
│   ├── board-column.client.ts   #   fetchBoardColumnPage — "Cargar más" de una columna, vía
│   │                             #   /api/logistica/board-column (no PostgREST directo, ver Tablero)
│   ├── logistics-vehicles-list.ts # getLogisticsVehiclesList — lista paginada, mismo esquema de
│   │                             #   filtros que el tablero (parseLogisticsFilters)
│   ├── logistics-folders.ts     #   el explorador por fase/embarque/DUI (`/logistica/fase/[stateId]`):
│   │                             #   getLogisticsPhaseFolders/getLogisticsGroupFolders + metadata de breadcrumb
│   ├── logistics-filter-options.ts # getLogisticsFilterOptions — catálogos (fases + embarques) del panel de filtros
│   ├── logistics-files.ts       #   el explorador de archivos: carpetas, hojas paginadas y
│   │                             #   getLogisticsFileUrl (firma on-demand) — ver sección de abajo
│   ├── logistics-file-url.client.ts # fetchLogisticsFileUrl — pide la firma a /api/logistica/file-url
│   ├── board-states.ts          #   getBoardPhaseStates — compartida por tablero y cambio de fase en lote
│   ├── logistics-metrics.ts     #   getAvgDaysByPhase (vistas de F6) + getStalledCount/
│   │                             #   getDocumentCoverage/getUpcomingDeadlines/getThroughputByMonth — el panel
│   ├── catalogs.ts              #   getLogisticsCatalogs (document_types/expense_categories/contact_companies)
│   ├── common-document-upload.client.ts # uploadCommonDocument — compartida por embarques y nacionalización
│   ├── shipments.ts             #   getShipmentsListData/getShipmentDetail/getShipmentFormCatalogs/getVehicleActiveShipment
│   ├── shipment-vehicles.client.ts  #  fetchActiveShipmentVehicleIds (exclusión del buscador al asignar)
│   ├── shipment-documents.client.ts #  uploadShipmentDocument (envoltorio delgado de uploadCommonDocument)
│   ├── customs.ts               #   getCustomsDeclarationsListData/getCustomsDeclarationDetail/getVehicleActiveCustomsDeclaration
│   ├── customs-detail.client.ts     #  fetchCustomsDeclarationDetail (fetch on demand)
│   ├── customs-vehicles.client.ts   #  fetchActiveCustomsVehicleIds (exclusión del buscador al asignar)
│   └── customs-documents.client.ts  #  uploadCustomsDocument (envoltorio delgado de uploadCommonDocument)
├── actions/
│   ├── actions.ts               #   changeVehicleStatePhase (drag&drop del tablero)
│   ├── shipments-actions.ts     #   create/updateShipment, add/removeVehicleFromShipment,
│   │                             #   prorateShipmentFreight, preview/applyShipmentTransition
│   └── customs-actions.ts       #   create/updateCustomsDeclaration, add/removeVehicleFromCustomsDeclaration,
│                                 #   allocateCustomsExpense, preview/applyCustomsTransition
├── hooks/
│   └── use-vehicle-phases.ts    #   useVehiclePhases — una lectura por lote de ids, no una por fila
├── lib/
│   ├── board-pagination.ts      #   BOARD_COLUMN_PAGE_SIZE (25) / BOARD_COLUMN_MAX (100) / BOARD_COLUMN_LAST_PAGE
│   ├── board-phases.ts          #   isBoardPhaseState — qué estados son columnas del tablero
│   ├── document-progress.ts     #   computeDocumentProgress + approvedDocumentTypeIds — REGLA ÚNICA
│   │                             #   de aprobados/esperados hasta la fase actual (detalle, lista, drawer)
│   ├── days-in-state.ts         #   daysInCurrentState/daysSince/formatDaysInState — días en la fase actual
│   ├── files-filters.ts         #   esquema de filtros del explorador de archivos + FILES_PAGE_SIZE
│   ├── logistics-filters.ts     #   LOGISTICS_FILTER_PARAMS/parseLogisticsFilters/resolveBoardStates/
│   │                             #   buildLogisticsFilterGroups — esquema compartido por tablero, lista y carpetas
│   ├── stepper-status.ts        #   deriveLogisticsSteps — fuente única del flujo por pasos
│   ├── state-transition.ts      #   computeTransitionBlock — compartido por tablero, embarques y nacionalización
│   └── vehicle-scope.ts         #   logisticsRelationFor/getAdvisorVehicleScope — elige entre
│                                 #   `logistics_vehicles` y `logistics_vehicles_scoped` según el rol real
└── components/
    ├── operations-board.tsx     #   OperationsBoard: kanban drag&drop
    ├── logistics-list-client.tsx #   lista + drawer, con la selección en la URL (`?v=`)
    ├── logistics-vehicles-table.tsx # tabla de la lista (usada por logistics-list-client)
    ├── logistics-view-switch.tsx #  tablero ⇄ lista dentro de una misma fase
    ├── logistics-groupby-switch.tsx # agrupar por embarque/DUI en el explorador de carpetas
    ├── folder-grid.tsx · logistics-breadcrumb.tsx # el explorador por fase/embarque/DUI
    ├── vehicle-drawer/           #   LogisticsVehicleDrawer: el drawer operativo, ver sección de abajo
    │                             #   resumen-tab/relaciones-tab + relations/(lead-view, quote-view)
    ├── stepper/                  #   LogisticsStepper (recorrido horizontal, página del vehículo)
    │                             #   + LogisticsStepList (acordeón vertical, tab Flujo del drawer)
    │                             #   + LogisticsMiniStepper (tira, ficha comercial)
    │                             #   — presentacionales, sobre deriveLogisticsSteps
    ├── vehicle-page/             #   Antes/Ahora/Después, fila de fase, Pertenece a,
    │                             #   aviso de fase jubilada y la sección Relaciones (G5)
    ├── nav/                      #   LogisticsSidebar + LogisticsMobileNav: la nav de la sección (G0)
    ├── where-is-it/              #   ¿Dónde está?: búsqueda + tarjeta de respuesta
    ├── sub-nav.tsx               #   ⚠ LogisticaSubNav: ya no se renderiza; lo borra G11
    ├── file-card.tsx · files-grid-client.tsx · file-preview-modal.tsx · files-groupby-switch.tsx
    │                             #   el explorador de archivos, ver sección de abajo
    ├── panel/                    #   primitivas (StatTile, BarChart, LineChart, Meter, PanelCard, viz-tone) +
    │                             #   las 6 tarjetas (Stalled/PhaseCount/PhaseDuration/DocumentCoverage/
    │                             #   Deadlines/Throughput) — ver sección de abajo
    ├── shipment-card.tsx · shipments-list-client.tsx · shipment-form-modal.tsx · new-shipment-button.tsx
    ├── shipment-page/            #   shipment-detail-client (dueño de selección y modales),
    │                             #   shipment-data-card, next-action-card, prorate-freight-modal
    ├── customs-table.tsx · customs-form-modal.tsx · new-customs-button.tsx
    ├── customs-page/             #   customs-detail-client (dueño de selección y modales),
    │                             #   customs-data-card, next-action-card, allocate-expense-modal
    ├── customs-card.tsx · customs-open-drawer.tsx · customs-drawer/
    │                             #   ⚠ los tres mueren juntos en la retirada de ?open= (ver abajo).
    │                             #   `customs-card.tsx` ya no se renderiza; sigue en el árbol solo
    │                             #   porque exporta TaxDueBadge, que consume el drawer del vehículo
    ├── shared/                   #   BulkStateChangeModal, CommonDocumentModal, EntityVehiclesPanel —
    │                             #   usados por shipment-page/ Y customs-page/, ver sección de abajo
    │                             #   + entity-vehicles-selection (useEntitySelection, la selección múltiple)
    │                             #   + VehiclePhaseLine — fase + días, que consumen leads y cotizaciones
    └── index.ts
```

### Rutas

Grupo propio **`(logistica)`**, no `(dashboard)`: `layout.tsx` no monta
`Sidebar`/`TopbarApp` —los del panel— y hace `notFound()` salvo que la
perspectiva **efectiva** (real ∩ simulada, ver abajo) sea `admin`/`owner`: un
asesor no ve esta sección ni siquiera simulando otro rol.

Desde **G0** el chrome es una **sidebar propia de tres grupos** con los siete
destinos de la nav nueva (`LogisticsSidebar`, más `LogisticsMobileNav` por
debajo de `lg`), montada en el layout. Antes cada página montaba su propia fila
de pestañas (`LogisticaSubNav`), que ya no se renderiza.

| Grupo             | Destinos                                   |
| ----------------- | ------------------------------------------ |
| **Trabajo**       | Bandeja del día · La cadena · ¿Dónde está? |
| **Se agrupan en** | Embarques · Declaraciones                  |
| **Respaldo**      | Archivos · Medición                        |

```
(logistica)/layout.tsx                                          gate + sidebar + chrome mínimo
(logistica)/logistica/page.tsx                                  Bandeja del día (?vista=tablero todavía rinde el tablero, hasta G11)
(logistica)/logistica/cadena/page.tsx                            La cadena (vehículos agrupados por fase)
(logistica)/logistica/donde-esta/page.tsx                        ¿Dónde está? (búsqueda + respuesta)
(logistica)/logistica/embarques/page.tsx                         lista de embarques
(logistica)/logistica/declaraciones/page.tsx                     tabla de declaraciones
(logistica)/logistica/declaraciones/[id]/page.tsx                detalle de una declaración
(logistica)/logistica/medicion/page.tsx                          panel de métricas (lo reescribe G10)
(logistica)/logistica/vehiculo/[id]/page.tsx                     detalle completo de un vehículo — sin ítem de nav, es detalle
(logistica)/logistica/fase/[stateId]/page.tsx                    carpeta nivel 2 (drill-down del tablero)
(logistica)/logistica/fase/[stateId]/embarque/[shipmentId]/page.tsx  hoja nivel 3, por embarque
(logistica)/logistica/fase/[stateId]/dui/[declarationId]/page.tsx    hoja nivel 3, por declaración
(logistica)/logistica/archivos/page.tsx                          explorador de archivos, raíz
(logistica)/logistica/archivos/vehiculo/[vehicleId]/page.tsx     hoja por vehículo
(logistica)/logistica/archivos/tipo/[documentTypeId]/page.tsx    hoja por tipo de documento

(logistica)/logistica/panel/page.tsx                             308 → /logistica/medicion
(logistica)/logistica/nacionalizacion/page.tsx                   308 → /logistica/declaraciones (preserva ?open=, que todavía abre el drawer)

api/logistica/board-column/route.ts   GET — pagina una columna del tablero ("Cargar más")
api/logistica/chain/route.ts          GET — pagina La cadena ("Cargar 20 más")
api/logistica/file-url/route.ts       GET — firma un documento del explorador de archivos on-demand
```

### La nav de la sección

Tres cosas de `LogisticsSidebar` que no son cosméticas:

- **El activo no sale de `isNavItemActive`** (`lib/layout/nav.ts`), que hace
  prefix match: con `/logistica` como ítem, encendería también en las otras
  seis rutas. `isLogisticsNavActive` (`lib/logistics-nav.ts`) usa igualdad
  estricta para `/logistica` y prefijo para el resto, que es lo que hace falta
  para que `/logistica/archivos/tipo/<id>` siga encendiendo Archivos.
- **No reusa el `Sidebar` del panel**: ese llama `useNotificationsContext()` y
  `useChatContext()`, y este grupo no monta esos providers a propósito. Reusa el
  idioma (`navLinkClass`, rótulo de sección, marcado del badge), no el archivo.
- **`LogisticsMobileNav` no es un extra.** La sidebar es `lg:` y la sección no
  tiene `TopbarApp`, así que sin su cajón quedaría sin ninguna navegación en un
  teléfono — peor que la fila de pestañas que reemplaza, que al menos scrolleaba.

**Los badges** salen de `getLogisticsNavBadges()`, envuelto en `React.cache()`
porque el layout corre en cada página de la sección. Ninguno filtra nada en
TypeScript: el de la cadena es `logistics_chain_summary()` (`SECURITY INVOKER`)
y los otros dos son `count: 'exact', head: true` sobre tablas cuya RLS ya
recorta por `can_access_vehicle_logistics()`. Un asesor ve sus números sin que
haya una línea que lo decida.

**El badge de la Bandeja es la partición misma**: sale de `getDailyInboxCounts()`
y es la suma de sus cuatro grupos visibles, o sea literalmente el mismo número
que el subtítulo de la pantalla que abre — no puede desincronizarse porque no
hay una segunda cuenta.

**Un badge del prototipo sigue yendo sin número, con `null` y no con `0`**: el
`14` de Archivos es «falta y bloquea», que hoy no existe (ver «Nada de conteos
sobre el universo»). Un cero inventado se leería como «no hay nada que hacer»,
que es lo contrario de lo que ese badge quiere decir — y por eso el de la
Bandeja también cae a `null`, y no a `0`, si el agregado falla.

## Permisos × perspectiva

`getLogisticsPermissions()` vivía en `vehiculos` y era **independiente** de la
perspectiva simulada (`getPerspective()`): resolvía siempre contra el rol
REAL, así que un owner en perspectiva "asesor" veía las secciones viejas de
la app restringidas pero los controles de logística seguían habilitados. Se
corrigió acá:

```
permisos_efectivos = permisos(rol_real) ∩ permisos(perspectiva_activa)
```

La perspectiva **solo puede restringir, nunca ampliar**.

> **Actualizado por la Fase 3 del RBAC.** Esa intersección se calculaba acá,
> en TypeScript, con un mapa `ROLE_GATE` que espejaba a mano el `CASE` de
> `has_permission()` porque SQL no tenía concepto de perspectiva. **`ROLE_GATE`
> ya no existe**: la intersección la calcula
> `my_effective_permissions(p_perspective_role)` en SQL y el frontend la pide
> por una sola puerta, `getEffectivePermissions()` de
> `@/features/auth/lib/permissions`. Este archivo pasó a ser una **proyección**
> de ese conjunto a los 7 booleanos que ya consumían los componentes: no
> decide nada. El invariante ahora se cumple por construcción —una cookie
> manipulada devuelve como mucho los permisos propios— en vez de depender de
> que este mapa estuviera sincronizado.

**Importante, y documentado también en el README de `vehiculos`**: la
perspectiva sigue siendo una simulación de UI, no un límite de seguridad.
RLS evalúa el rol REAL, no la perspectiva — un owner en perspectiva "asesor"
podría escribir igual llamando el RPC directo (`change_vehicle_state`,
`has_permission`-gated inserts, etc.). Es aceptable y deliberado: la
perspectiva existe para _ver_ lo que ve otro rol, no para _restringir_ al
usuario real.

## El drawer operativo del vehículo

`components/vehicle-drawer/` — lo montan la lista y el tablero, una sola vez
fuera del `.map()`. Cinco tabs: **Resumen** (fase, antigüedad, embarque/DUI
activos, semáforo documental, próximas fases) · **Flujo** (`LogisticsStepList`)
· **Documentos** (`DocumentChecklistPanel`, con subida y revisión) ·
**Costos** (`MarginCard`, solo si el RPC de margen devolvió algo) ·
**Relaciones**.

Hasta F9 era **de solo lectura** y mandaba fuera del módulo para cualquier
acción. Hoy lo único que navega afuera es **editar una cotización**.

### Nada se apila

Un solo `Drawer`. Las sub-vistas de Relaciones (ficha comercial, cliente,
cotización) **reemplazan el contenido** con `QuoteMasterDetail` y su botón
"Volver". Es la regla del repo: `Drawer` no tiene pila de z-index ni foco
anidado, así que dos drawers superpuestos romperían Escape y el foco de los
dos. Lo que sí se apila son `Modal`es (confirmar, editar vehículo, fotos), que
tienen su propia pila de Escape.

Se montan los `*Body` de `VehicleQuickDrawer`, `LeadQuickDrawer` y
`QuoteQuickDrawer` —que ya vienen separados de su cascarón justamente para
esto— sin extenderlos.

### Estado en la URL

`useUrlState` (nuqs, `shallow: true`) con prefijo `v`:

| param              | qué guarda                                                 |
| ------------------ | ---------------------------------------------------------- |
| `v`                | vehículo abierto                                           |
| `vtab`             | tab del drawer                                             |
| `vrel`             | sub-vista de Relaciones (`vehiculo` \| `lead` \| `q:<id>`) |
| `vftab` · `vfcot`  | tabs internas de la ficha comercial                        |
| `vltab`            | tab interna del lead                                       |
| `vqtab` · `vqhist` | tabs internas de la cotización                             |

Siete niveles, así que se derivan de un prefijo en vez de pasarse uno por uno.
Todo con `clearOnDefault`, de modo que la URL solo lleva lo que está en uso.

Esto es lo que hace que la única salida sea de ida y vuelta:
`QuoteQuickDrawerFooter` calcula su `returnTo` con `useCurrentReturnTo()`, y
como el drawer entero vive en la query, "Editar" vuelve a la misma tab y la
misma sub-vista. No hizo falta ninguna prop nueva.

### Por qué una cotización China no aparece por vehículo

`logistics_vehicles` es una proyección de `vehicles`, y las cotizaciones China
y Oficina se ligan por `catalog_vehicle_id` / `office_vehicle_id`, nunca por
`vehicle_id` (ni `ChinaLinks` ni `OfficeLinks` lo declaran siquiera). Así que
"Cotizaciones del vehículo" (`fetchVehicleQuotes`, `.eq('vehicle_id')`) es USA
**por construcción**, no por un filtro.

La vía a los otros dos orígenes es el **cliente**: la tab Cotizaciones de
`LeadQuickDrawerBody` usa `fetchLeadQuoteHistory`, que filtra solo por
`lead_id`. Nada de esto bifurca acá: `quotes` es una sola tabla,
`fetchQuoteDetailById` una sola consulta y `QuoteDetail` un producto plano. El
render sí cambia por origen, pero adentro de `QuoteQuickDrawerBody`, que se
monta verbatim — hay un solo camino, no tres.

### De dónde salen los datos

Todo de `fetchLogisticsVehicleDrawer`, que además de fase/embarque/DUI/margen
devuelve `steps` (con `deriveLogisticsSteps`, la **misma** función que alimenta
el detalle completo), `documents` con URL firmada y `requirementsByState`.
`getVehicleFlow` es `server-only` y no se puede importar desde el browser: se
rehace el ensamblado, nunca la derivación.

Sesión y permisos llegan por props desde `getLogisticsDrawerContext()` — ningún
componente del drawer consulta permisos ni compara `role` por su cuenta.

## Tres steppers, un derivador

`deriveLogisticsSteps` (`lib/stepper-status.ts`) es el único que decide en qué
estado está cada fase —`completo` · `en_curso` · `bloqueado` · `sin_registro`—
y los tres componentes que lo dibujan son presentacionales puros. La diferencia
entre ellos es **cuánto ancho tienen**, no qué saben:

| Componente             | Dónde                                          | Forma                                   |
| ---------------------- | ---------------------------------------------- | --------------------------------------- |
| `LogisticsStepper`     | página del vehículo                            | recorrido horizontal de 12 nodos        |
| `LogisticsStepList`    | tab «Flujo» del drawer operativo               | acordeón vertical, con fecha por paso   |
| `LogisticsMiniStepper` | ficha comercial (`vehiculos`), columna angosta | tira de 12 segmentos + la fase en texto |

Se separaron en G5, cuando el de la página pasó a horizontal: 12 nodos en un
panel de ~440 px son ilegibles, porque las etiquetas son el `name` completo de
`vehicle_states` —el catálogo no tiene nombres cortos, y §B.9 del rediseño ya
decidió que gana el catálogo— y porque el acordeón muestra por paso cosas que
el recorrido no tiene lugar para mostrar. `LogisticsStepList` muere con el
drawer, en G11.

Los tres comparten el vocabulario (`STEP_STATUS_LABEL`, `StepIcon`, en
`logistics-step-row.tsx`) para que «En curso» y «Bloqueado» signifiquen y se
vean lo mismo en las tres superficies. El horizontal usa las mismas cuatro
formas de icono a 10 px heredando el color del nodo, porque ahí el color lo
pone el relleno.

**Ningún nodo `en_curso` no es un bug.** Un vehículo en fase jubilada o fuera
de la cadena (§E.1 del rediseño v2) tiene los 12 nodos entre `completo` y
`sin_registro`; quien lo explica es `RetiredPhaseNotice`, por fuera del
recorrido. Dejar los 12 en gris sin decir nada leería «no arrancó», que es
falso para un vehículo que recorrió media cadena.

## Progreso documental: una regla, un medidor

`aprobados/esperados` aparece en cuatro superficies —el header de
`DocumentChecklistPanel` (detalle logístico y tab Documentos del drawer), la
columna "Documentación" de la lista, el tab Resumen del drawer y el meter por
etapa del panel—. Hasta F12 había **dos implementaciones** de la regla y **dos
medidores**, y el drawer llegaba a mostrar dos números distintos para el mismo
vehículo en dos pestañas.

- **La regla** vive en `lib/document-progress.ts` y en ningún otro lado:
  `computeDocumentProgress` (qué se espera) + `approvedDocumentTypeIds` (qué
  cuenta como aprobado). `vehiculos` la importa desde acá, igual que ya
  importaba `deriveLogisticsSteps`.
- **El medidor** es `@/components/ui/documents-progress-meter`, con dos
  densidades (`inline` para celda y fila, `header` para encabezado de sección).
  Está en `@/components/ui` porque lo consumen dos features.
- `getDocumentCoverage` (panel) no puede llamar a la función —agrega por etapa,
  no por vehículo— pero usa el mismo predicado y su comentario apunta acá.

Dos decisiones que estaban implícitas y ahora son explícitas:

1. **"Aprobado" = existe algún `vehicle_document` aprobado y no borrado de ese
   tipo**, no "el documento más reciente de ese tipo está aprobado". Una
   re-subida encima de un aprobado no des-aprueba lo ya revisado. La variante
   descartada además obligaría a la lista y al panel a traer todos los
   documentos en vez de solo los aprobados (el panel escanea 500 vehículos).
2. **Un vehículo cuyo estado actual no es una fase del tablero** ("Reservado",
   "Entregado") da `0/0`, que la UI pinta como "—" o "Sin fase logística: nada
   que medir". No tiene etapas "hasta la actual" que medir; contarle los
   requisitos de las 12 fases era un bug del medidor viejo del checklist.

El **candado** de cada fila del checklist es aparte y sigue usando el
`sort_order` real del estado: un vehículo fuera de la cadena tiene que poder
subir documentos igual.

## La Bandeja del día (`/logistica`)

Fase **G6** del rediseño v2 (`docs/logistica-redesign-v2.md` §B.1). Reemplaza a
`Carpetas` como raíz de la sección: en vez de doce carpetas por fase, **cuatro
grupos por tipo de causa**, con la fila ya accionable. `?vista=tablero` sigue
rindiendo el tablero, que G11 se lleva recién cuando G6 y G7 hayan demostrado
sus dos reemplazos.

**Sin filtros, sin drawer, sin orden y sin paginación** — el único «más» es la
fila de desborde de cada grupo. Por eso, y a diferencia del resto de la sección,
esta pantalla **no monta `FilterShell`**: un panel de filtros sobre una pantalla
que promete «esto es todo lo que espera algo tuyo» invita a esconder trabajo sin
querer.

### La regla de precedencia, en un solo lugar

> Un vehículo del alcance cae en el **primer** grupo cuya condición cumple,
> recorriendo `INBOX_BUCKETS` de arriba abajo: fuera de la cadena → bloqueado
> por un documento → vencido en aduana → embarque por cerrar → listo para
> avanzar → sin pendientes.

Ese array (`lib/inbox-buckets.ts`) es **el único lugar donde la precedencia
existe**, y es a la vez el orden de render (filtrando por `visible`): no puede
haber una pantalla que dibuje un orden y una regla que decida otro. Los
conteos, el badge de la sidebar, el subtítulo, el estado vacío y las filas
consumen `assignInboxBucket()`; ninguno repite el `if`.

Por qué ese orden: los cuatro grupos visibles **co-ocurren de verdad** (un
vehículo en «En tránsito terrestre» al que le falta el DUI y cuya declaración ya
venció cumple A y B), y en cada choque gana el que nombra la **acción
concreta**. «Falta el DUI» dice qué hacer; «vencido» solo dice que se llegó
tarde. `fuera-de-la-cadena` va primero y no cuarto porque §E.1 no es una
preferencia de orden: un vehículo en fase jubilada no entra a ningún grupo,
tenga el vencimiento que tenga.

### Seis buckets, cuatro visibles

| id                    | visible | condición                                              |
| --------------------- | ------- | ------------------------------------------------------ |
| `fuera-de-la-cadena`  | **no**  | fase jubilada (§E.1)                                   |
| `bloqueado`           | sí      | falta un requisito **bloqueante** del destino          |
| `vencido-aduana`      | sí      | declaración activa con `tax_due_date <= hoy`           |
| `embarque-por-cerrar` | sí      | embarque activo sin `arrived_at` y con la ETA en plazo |
| `listo-para-avanzar`  | sí      | tiene destino y nada lo frena                          |
| `sin-pendientes`      | **no**  | en la cadena, sin destino y sin vencimiento            |

Los dos silenciosos **no son un descuido, son lo que hace la partición
demostrable**: sin ellos la suma de los cuatro visibles no cerraría contra el
total de la cadena y un vehículo podría desaparecer sin que nadie lo note.
`sin-pendientes` además no es un hueco — es el contenido del estado vacío
(«Nada espera algo tuyo hoy. N vehículos siguen su curso sin esperar nada»).

`lib/inbox-buckets.test.ts` agota las 2⁵ combinaciones de hechos y prueba que la
regla es total y excluyente. Lo que un test de unidad no puede probar —que los
hechos sean los correctos, que el alcance del asesor recorte, que avanzar saque
la fila del grupo— lo prueba **`pnpm verify:inbox`** contra Postgres, incluido
un oráculo SQL independiente que recalcula los seis conteos sin pasar por el
RPC ni por la regla de TypeScript.

### Los hechos se derivan en SQL, la regla vive en TypeScript

`logistics_inbox_facts()` / `logistics_inbox_summary()` / `logistics_inbox_rows()`
(migración `20260907180000`), las tres `SECURITY INVOKER` sobre
`logistics_chain_scope()` — el mismo universo que La cadena, y el mismo patrón
que G4 (Decisión 7). **Ninguna decide un grupo**: contestan si le falta un
requisito bloqueante del destino, si venció su declaración, si su embarque
sigue sin arribo confirmado, si tiene destino y si su fase está jubilada.

Por qué no se clasifica en TypeScript: los conteos son sobre **todo el
alcance**, y «bloqueado» exige mirar los documentos de cada vehículo. Eso sería
un `.in('vehicle_id', <todo el alcance>)`, o sea el `414` de §E.5 —techo de
~8 KiB en la línea de request, 208 uuids pasan y 209 no—. `verify:inbox` lo
comprueba fabricando 2.000 vehículos: la forma vieja da 414 con ~76 KB de URL,
y el RPC sigue exacto con 74 bytes de body.

El resumen agrupa por **combinación de hechos** (cinco booleanos ⇒ 32
combinaciones, 16 alcanzables) y no por grupo, justamente para que el reparto lo
haga la única regla que hay. Las filas se acotan igual, con
`row_number() over (partition by <los cinco> order by state_entered_at, id)`:
alcanza porque el bucket es **función** de esos cinco booleanos, así que el
top-N de un grupo está contenido en la unión de los top-N de sus combinaciones.

### Dos desvíos declarados del prototipo

- **La fila es un vehículo en los cuatro grupos.** En el prototipo, «Vencido en
  aduana» y «Embarque por cerrar» tienen filas de ENTIDAD (`DUI 2026-C-105012 ·
Aduanera del Sur · 3 veh.`) y el `18` del subtítulo suma 5 vehículos + 3 DUI +
  2 embarques + 8 vehículos. Con dos unidades distintas la partición sobre
  vehículos que pide §D/G6 no se puede ni enunciar, y un vehículo bloqueado
  dentro de un DUI vencido quedaría representado en dos grupos. La entidad no se
  pierde: viaja en la columna «qué falta» y el botón lleva a ella.
- **El subtítulo no promete un orden que no existe.** El prototipo dice
  «ordenadas por lo que cuesta dejarlas para mañana»; §B.1 marca ⚠ que no hay
  ningún campo de costo por día ni de severidad. Se dice lo que la pantalla hace
  de verdad: agrupar por causa, y dentro de cada grupo, por antigüedad.

`AdvanceButton` es **el único componente de la pantalla con una action**. Subir
un documento, registrar un pago y marcar un arribo son escrituras que viven en
la ficha del vehículo, en Declaraciones (G8) y en Embarques (G7): los otros tres
grupos navegan. Sin `canWriteDocuments`, el grupo bloqueado se sigue viendo
—es diagnóstico— y su botón no se renderiza (§E.4).

`getUpcomingDeadlines` **no se reusa** aunque §B.1 lo proponga: lo gatea
`canReadPanel()`, devuelve filas de entidad y no de vehículo, y sus `href`
apuntan a los `?open=` que G7/G8 retiran. Se comparte el **umbral**
(`getEtaWarnDays()`, el mismo `app_settings.logistics_eta_warn_days`), no la
query.

## La cadena (`/logistica/cadena`)

Primera pantalla del rediseño v2 (`docs/logistica-redesign-v2.md` §B.2, fase
G4). Los vehículos en importación **agrupados por la fase donde están
parados**, con las filas ya desplegadas: es lo que reemplaza al `FolderGrid` en
su uso «vehículos por fase» (§A.4). `FolderGrid` **no se borró** — sigue
sirviendo al explorador de archivos, y lo retira G11.

Tres piezas, y cada una contesta algo distinto:

- **La cinta** (`ChainRibbon`) — las **12 fases siempre, con su cero**. Acá el
  cero es información: dice por dónde NO está pasando el flujo.
- **Los encabezados de grupo** (`ChainGroupHeader`) — **no se renderizan sin
  filas**. Es la decisión opuesta a la de la cinta y no es una incoherencia: un
  `0 veh.` encima de nada, con 12 grupos posibles, es ruido. El conteo es el
  **total de la fase**, no el de la página; cuando la página trae menos, se
  dice («14 de 24 veh.»), que es lo mismo que evita el tablero.
- **Las filas** — `Vehículo · En la fase · Documentos · Pertenece a ·
Siguiente`, 20 por página con «Cargar 20 más».

### La barra de días se normaliza contra el promedio REAL de la fase

Decisión 5 del rediseño. `vehicle_states.stale_after_days` está en NULL en las
12 fases, así que un umbral compararía todo contra el mismo número; el promedio
sale de `logistics_state_durations`, que ya lo calcula. **Una fase sin estadías
cerradas no dibuja barra** — mismo criterio que el panel: cero afirmaría que la
etapa es instantánea, y lo que pasa es que no se sabe.

El cuello de botella se marca con la misma regla que Medición, y por eso el Δ
contra el umbral vive ahora en `lib/phase-bottleneck.ts` y no inline en
`panel/phase-duration-card.tsx`: con dos copias las dos pantallas podían
señalar fases distintas sobre los mismos datos.

### `Avanzar` desde la fila, y `StateChanger` para todo lo demás

Desvío declarado del prototipo, que deja esta columna en solo texto. La celda
`Siguiente` es la acción, con tres finales distintos y ninguno silencioso:
destino disponible → botón (sin modal ni nota, §A.3); bloqueado → **qué falta**,
con el texto de `computeTransitionBlock`; sin destino → «Fin de la cadena», que
no es lo mismo que estar trabado.

El destino lo elige `lib/next-phase.ts`: la fase de tablero alcanzable con el
menor `sort_order` mayor al actual. Hace falta una regla porque **el grafo no es
una línea** — «En patio» tiene 6 salidas. Todo lo que no es el camino feliz
—retroceder, saltar, cancelar, dejar una nota— sigue siendo de `StateChanger`,
que se alcanza desde el nombre del vehículo.

⚠ **No hay clave de `has_permission()` para «transicionar de estado»**, y acá no
se inventó una: `change_vehicle_state()` lo gobierna con `allowed_roles`, donde
owner y admin siempre pueden. `canAdvance` espeja esa regla, igual que el
`canDrag` del tablero, y contra el rol REAL.

### Los estados jubilados aparecen, en un grupo al final

`Fuera de la cadena` junta los vehículos cuyo estado actual es fase logística
pero **no** de tablero (los tres jubilados: `En tránsito`, `En aduana`,
`Liberado de aduana`). Sin él, un vehículo jubilado no aparecería en ninguna
parte de una pantalla que promete mostrarlos todos, y el total del encabezado
dejaría de cerrar. Su columna `Documentos` muestra «—» (`computeDocumentProgress`
da `0/0` a propósito) y `Siguiente`, su transición real.

Van **al final** aunque su `sort_order` sea 40/50/60 —o sea, en el medio—: por
eso el par de vistas proyecta `state_is_active` además de `state_sort_order`, y
el `ORDER BY` de la lista empieza por ahí.

### El conteo por fase se agrega en SQL, y por qué

`logistics_chain_summary()` (`20260907170000`) devuelve una fila por fase con
`vehicle_count`, `blocked_count` y el `expected/approved` documental.

**El motivo no es rendimiento, es que la alternativa no funcionaba.** El cruce
«requisitos por etapa × documentos por vehículo» se resolvía en la app pidiendo
los documentos con `.in('vehicle_id', <hasta 500 uuids>)`. Medido contra este
stack, el techo está en la **línea de request**: ~8 KiB del buffer de nginx
dentro de Kong, o sea ~220 uuids según el largo del path. 500 uuids son ~18,5 KB
— el tope era **inalcanzable** y el aviso `scanTruncated` que lo acompañaba no
podía dispararse nunca, porque el `414` llegaba primero. Un `.rpc()` viaja por
**POST con los argumentos en el body**: la request pasa a ser de tamaño
constante y el techo deja de estar en el camino.

Tres consecuencias que importan más que la velocidad:

- **La cifra es exacta a cualquier N.** `COVERAGE_SCAN_LIMIT` y `scanTruncated`
  desaparecieron; el panel dejó de tener que avisar de un recorte.
- **El alcance del asesor sale gratis y sin una segunda definición.** El RPC es
  `SECURITY INVOKER` sobre `logistics_vehicles(_scoped)`, así que la MISMA vista
  que recorta las filas recorta los conteos. Con `SECURITY DEFINER` pasaría lo
  contrario: `logistics_vehicles_scoped` avisa en su propio `COMMENT` que leída
  sin la identidad del llamante degenera en «todo vehículo con lead vivo». Y es
  la regla del repo: DEFINER nunca para devolver un conjunto que el llamante no
  nombró.
- **El predicado de filtros existe ahora en los dos lados.** Es el costo real, y
  la red no es un comentario: `pnpm verify:chain-scale` compara el conteo por
  fase del RPC contra el `count: 'exact', head: true` de PostgREST en varias
  combinaciones de filtros, fabricando 1.500 vehículos en una sola fase y
  borrándolos después.

⚠ **Asimetría fila↔documento, sin arreglar a propósito.** La fila la recorta
`logistics_vehicles_scoped` (`created_by = auth.uid()` **o** lead accesible); el
documento lo recorta la RLS de `vehicle_documents`, o sea
`can_access_vehicle_logistics()`, que **no tiene la rama `created_by`**. Un
vehículo en esa diferencia entraría en las filas del asesor y no en sus
documentos, y contaría 0 aprobados sin decirlo. Hoy es inalcanzable (el layout
no deja entrar a ningún asesor) y unificar los dos conjuntos es una decisión de
proyecto, no un parche en una pantalla; el script lo **mide** y falla si crece.

## El tablero de operaciones

`src/app/(logistica)/logistica/page.tsx` → `getOperationsBoardData(filters)`
→ `OperationsBoard` (mismo patrón que
`oportunidades/components/opportunities-board.tsx`: drag & drop nativo
HTML5 sin librería, espejo optimista que revierte si la action falla).

### Paginación por columna (F10)

Cada columna trae su primera página con `getOperationsBoardData` (todas en
paralelo). `fetchBoardColumn` —compartida por la carga inicial y "Cargar
más"— ordena por `state_entered_at, created_at, id` (orden determinístico
completo: sin desempate por `id`, dos filas con el mismo `created_at`
alternarían de página y `.range()` duplicaría o saltearía filas), pagina con
`.range()` y `count: 'exact'`, `BOARD_COLUMN_PAGE_SIZE = 25`
(`lib/board-pagination.ts`), y recién ahí batch-resuelve documentos
aprobados y asesor dueño **solo para los ids de esa página** (nunca del
universo completo) para calcular `blockedReasons` (ver "Drag & drop con
requisitos" abajo).

"Cargar más" es la única llamada de `*.client.ts` de esta feature que **no**
pega directo a PostgREST desde el browser: `board-column.client.ts` llama a
`GET /api/logistica/board-column`, porque la elección de relación
(`logistics_vehicles` vs. `logistics_vehicles_scoped`) tiene que resolverse
en servidor contra el rol real, no dejarse al cliente. El handler valida
`1 ≤ page ≤ BOARD_COLUMN_LAST_PAGE` (`BOARD_COLUMN_MAX = 100`, es decir 4
páginas por columna); pasado ese tope el tablero deja de crecer y remite a
la lista paginada (`Ver todos`) — un techo de diseño, no una optimización.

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
`supabase/seed/02_catalogos.sql`; sin él, un `supabase db reset` deja el
tablero sin ninguna columna.

### La tarjeta

Mínima, como en `oportunidades`: lote + nombre, **días en el estado actual**
(la señal operativa — de qué vehículo hay que ocuparse), documentos
pendientes de revisión si los hay, asesor responsable si el vehículo tiene
un lead vinculado con un asesor "owner" (`lead_advisors.access_type =
'owner'`). Clic **abre el drawer operativo**, no navega a `/vehiculos/{id}`:
la ficha comercial completa está adentro, en la tab Relaciones.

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
registró. El recorte NO es RLS: la policy de `vehicles` es
`vehicles: leer todos autenticado`. Lo que recorta es **de qué relación se
lee** — `logistics_vehicles_scoped` en vez de `logistics_vehicles`
(migración `20260823120000`) —, y esa vista aplica el mismo predicado en SQL:
lee `leads` y `vehicle_leads` bajo la RLS del que consulta y los cruza con
`created_by`. La decisión de rol vive en `lib/vehicle-scope.ts`
(`logisticsRelationFor`), no en la vista.

Hasta esa migración, el recorte era un `.or()` armado en TypeScript con todos
los ids de los leads y vínculos del asesor. Sin cota: a partir de 218 uuids
PostgREST devolvía `414 URI Too Long` (o sea, tablero vacío, no lista corta),
y por encima de `db-max-rows` las lecturas que lo alimentaban truncaban en
silencio. Era el último rincón del módulo con ese patrón.

No se reusa `can_access_vehicle_logistics()` a propósito: define **otro
conjunto** (usa `can_access_lead()`, que no tiene la rama
`created_by = auth.uid()` de la policy `leads: leer`).

El criterio es deliberadamente **perspective-blind**, igual que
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

## Componentes compartidos entre embarques y nacionalización

Una declaración aduanera (`customs_declarations`) y un embarque
(`shipments`) son estructuralmente casi idénticos: un grupo N:M de vehículos
con soft-removal (`shipment_vehicles`/`customs_declaration_vehicles`, mismo
índice único parcial "activo en una sola entidad a la vez"), sobre el que se
hacen las mismas tres operaciones masivas. Al construir la UI de
nacionalización se evaluó honestamente el solapamiento contra copiar
`shipment-drawer/` (hoy `shipment-page/`) y renombrar, y se decidió **extraer lo genuinamente
idéntico, no todo**:

**Extraído a `components/shared/` (mecánica 100% idéntica, cero diferencia de
comportamiento):**

- **`EntityVehiclesPanel`** — lista de vehículos consolidados + asignar/quitar
  vía `VehicleCombobox`. Recibe `EntityVehicleRow[]` (forma común, con
  `entityVehicleId` en vez de `shipmentVehicleId`/`declarationVehicleId`
  hardcodeado) y le entrega a cada feature los puntos donde sí difieren:
  textos de confirmación/toast (género y sustantivo — "del embarque" vs. "de
  la declaración"), el fetcher de ids excluidos propio de cada entidad, y la
  barra de operaciones masivas (`toolbar`, contenido de cada feature).
- **`BulkStateChangeModal`** — cambio de fase en lote de 3 pasos
  (preview → elegir elegibles → aplicar y reportar). Recibe `onPreview`/
  `onApply` ya resueltos por la feature (`previewShipmentTransition`/
  `previewCustomsTransition`, que a su vez comparten
  `lib/state-transition.ts` → `computeTransitionBlock`). El componente no
  sabe de qué entidad viene `vehicles`.
- **`CommonDocumentModal`** + `queries/common-document-upload.client.ts`
  (`uploadCommonDocument`) — sube un archivo una vez y crea N filas de
  `vehicle_documents`. Lo único que cambia entre features es el prefijo de
  ruta de Storage (`shipments/{id}/...` vs. `customs/{id}/...`, ninguno de
  los dos con significado para la RLS — ver "Documento común" más abajo);
  `shipment-documents.client.ts`/`customs-documents.client.ts` quedaron como
  envoltorios delgados de una línea sobre la función compartida.

`shipment-drawer/` se refactorizó para usar los tres — **no quedó con la
copia vieja**: `vehiculos-tab.tsx` ahora es un `EntityVehiclesPanel` con la
barra de embarques como `toolbar`, y `bulk-state-change-modal.tsx`/
`common-document-modal.tsx` propios se borraron.

**Deliberadamente NO extraído (duplicado con justificación):**

- **Prorratear flete (`shipment-page/prorate-freight-modal.tsx`) vs.
  cargar tributos (`customs-drawer/allocate-expense-modal.tsx`)**. Mismo
  esqueleto visual (lista de vehículos + monto editable + suma vs. total),
  pero el **default de reparto difiere a propósito** y es la parte que
  importa: un flete se reparte razonablemente en partes iguales
  (`splitEqually` + botón "Repartir equitativamente"), pero GA/IVA/ICE se
  calculan por vehículo según CIF, cilindrada y antigüedad — repartir en
  partes iguales ahí es el default **incorrecto**. `AllocateExpenseModal` no
  tiene ese botón; carga individual por vehículo es el único modo. Fusionar
  ambos modales en uno parametrizado (`showEqualSplitButton?: boolean`)
  técnicamente funciona, pero esconde justo la decisión de negocio que este
  prompt pide dejar visible — dos componentes de 200 líneas con un `if`
  jamás compartido es más honesto que un flag.
- **Resumen (`resumen-tab.tsx` de cada drawer) y alta/edición
  (`shipment-form-modal.tsx`/`customs-form-modal.tsx`)**. Campos totalmente
  distintos (referencia/naviera/puertos/ETD/ETA vs.
  DUI/aforo/aceptación/plazo de pago/despachante/recinto): no hay mecánica
  compartida más allá del patrón visual `Row`+badge+botón "Editar", que ya
  es lo bastante chico (~30 líneas) como para que extraerlo sea más
  indirección que ahorro.

## Embarques

`src/app/(logistica)/logistica/embarques/page.tsx` → `getShipmentsListData` →
`ShipmentsListClient` (grid de `ShipmentCard`). **La lista se conserva**
(Decisión 4 del rediseño v2); lo que cambió en G7 es que la tarjeta es un
`Link` a `/logistica/embarques/[id]` en vez de abrir un drawer.

El detalle es una **página** (`embarques/[id]/page.tsx` → `ShipmentDetailClient`),
no un drawer: `getShipmentDetail` corre en el servidor, así que el detalle ya
no se pide desde el browser al abrir. El drawer de embarque y su
`fetchShipmentDetail` se retiraron en el mismo commit, con el redirect 308 de
`?open=<id>`, que sigue vivo en `embarques/page.tsx` para los enlaces ya
emitidos.

La página es un grid de dos columnas: a la izquierda `EntityVehiclesPanel` con
la tabla de vehículos (checkbox · vehículo · fase · nota · flete) y las tres
operaciones masivas; a la derecha `NextActionCard` (`Siguiente acción`, con
`Marcar arribo real`) y `ShipmentDataCard` (`Datos del embarque`, con `Editar`).
La columna **Nota** la calcula `getShipmentVehiclesReadiness`, que compone
`nextBoardPhase` + `computeTransitionBlock` igual que `nextFor()` en
`logistics-vehicles-list.ts`: así el motivo que muestra la fila es el mismo que
devolvería el servidor si se intentara avanzar.

**`canManageVehicles` son dos reglas, no una** (§B.5). _Asignar o quitar_
vehículos solo tiene sentido mientras el barco no zarpó (`status === 'planned'`);
_avanzar de fase_ es justamente lo que se hace con un embarque en tránsito. La
página los separa en `canManageComposition` y `canBulkAdvance`.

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

Opera sobre **la selección**, no sobre "todos los activos". `useEntitySelection`
(en `shared/`, entidad-agnóstico, lo hereda Declaraciones) mantiene el `Set` de
ids y **deriva la selección efectiva intersectando con las filas actuales**: sin
eso, un vehículo quitado del embarque seguiría contando en «3 seleccionados» sin
fila que lo muestre, y lo mismo pasaría tras un `router.refresh()`. El pie no se
renderiza con selección vacía, y se limpia tras un avance exitoso.

Si los seleccionados comparten el mismo `nextBoardPhase`, el pie nombra el
destino (`Avanzar los 2 a «Arribado a puerto Chile»`) y el modal salta directo
al preview con esa fase ya elegida. Si difieren, el pie dice `Avanzar los N` y
el modal pide el destino: prometer una fase que vale para la mitad sería peor
que preguntarla.

Flujo de 3 pasos, nunca ejecuta parcialmente sin avisar:

1. **Preview** (`previewShipmentTransition`, sin mutar nada): para cada
   vehículo, `computeTransitionBlock` (compartido con el tablero, ver
   `lib/state-transition.ts`) dice si puede pasar a la fase elegida y por
   qué no si no puede. La fase de origen se **relee de la BD**, no se toma del
   insumo del cliente, que puede tener minutos.
2. El usuario ve cuántos pueden avanzar y cuántos no (con motivo por
   vehículo) y decide: avanzar solo con los elegibles, o cancelar.
3. **Apply** (`applyShipmentTransition`): una nota opcional para todo el
   lote (`usePrompt`, una sola vez), y una llamada a `change_vehicle_state()`
   por vehículo elegible — el rechazo del servidor sigue siendo la fuente de
   verdad aunque el preview haya dicho que sí (pudo cambiar algo entre
   medio). El resultado se reporta vehículo por vehículo, nunca un "listo"
   genérico.

**El lote es parcial a propósito, y la pantalla lo dice antes de confirmar.**
No hay transacción: `change_vehicle_state()` se llama una vez por vehículo, así
que "o todos o ninguno" sería una promesa que el servidor no puede sostener. Lo
que sí se puede es anticiparla, y se hace dos veces — en la columna «Nota» de
cada fila mientras se selecciona, y en el preview («2 pueden avanzar, 2 no» +
«Los 2 bloqueados no se tocan: se quedan en su fase, con lo que les falta»).

⚠ **Los requisitos `is_blocking = false` no pueden rechazar a nadie en el lote.**
Tanto el preview como `getShipmentVehiclesReadiness` filtran
`.eq('is_blocking', true)`, así que los 5 requisitos que sembró G3 —todos no
bloqueantes— cuentan para el medidor documental y para nada más. Es la
asimetría de §C.4 del rediseño: bloqueante es precondición para **entrar** a una
fase, esperado es checklist de las **ya alcanzadas**.

**Dos pestañas sobre el mismo vehículo.** `change_vehicle_state()` no tiene
token de concurrencia optimista: valida contra el estado que encuentra, no
contra el que el llamante creía. Si otra pestaña ya lo movió, el segundo intento
falla con «Transición no permitida entre esos estados» —cierto pero
indescifrable— o, cuando la arista inversa existe en el grafo (que no es una
línea: «En patio» tiene 6 salidas), **acepta y lo mueve hacia atrás en
silencio**. Por eso `applyShipmentTransition` arrastra el `fromStateId` que vio
el preview y lo reverifica contra la BD antes de llamar al RPC:
`Otro usuario ya lo movió a «X». No se tocó.` Es una comprobación de UI, no un
candado —entre el `select` y el `rpc` sigue habiendo una ventana—, y cierra el
caso real, que es una persona con dos pestañas.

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

## Declaraciones (nacionalización)

`src/app/(logistica)/logistica/declaraciones/page.tsx` →
`getCustomsDeclarationsListData` → `CustomsTable` (server component, 6
columnas), y `declaraciones/[id]/page.tsx` → `CustomsDetailClient`, sobre
`components/shared/` — mismo esqueleto que la página de embarque de G7.

⚠ **`?open=` todavía abre el drawer viejo.** La retirada de `CustomsDrawer`,
`customs-card.tsx` y `queries/customs-detail.client.ts` está pendiente de un
commit propio, porque hay **cuatro** productores del deep link fuera de esta
pantalla y migrarlos hay que contarlos de nuevo en el commit que retira, no
heredarlos: `dashboard/lib/admin-alert-display.ts:129` (`customsHref()`, con 3
call sites), `queries/logistics-metrics.ts:625` (`DeadlinesCard`),
`components/vehicle-page/belongs-to-card.tsx:56` y
`lib/inbox-buckets.ts:340` (este último lo agregó G6 y ya apunta a la ruta
nueva, pero sigue usando `?open=`). Mientras tanto `CustomsOpenDrawer`
mantiene el drawer alcanzable y **no dibuja ninguna lista**.

**Por qué es una pantalla propia y no el tablero filtrado.** El diseño
original (`docs/logistica/00-diseno-modulo.md`, §7) describía el "panel de
nacionalización" como una vista filtrada del tablero de operaciones (fases
"En nacionalización"/"RUAT en trámite"). Esa idea seguía siendo válida para
el _tablero_, pero este prompt pide otra cosa: gestionar `customs_declarations`
como entidad propia (número de DUI, canal de aforo, plazo de pago,
despachante), que **no es un estado de `vehicle_states`** — es un dato
estructurado sobre un grupo de vehículos, igual que un embarque. El tablero
(`/logistica`) sigue existiendo tal cual y sigue siendo el lugar para ver
_en qué fase_ está un vehículo; `/logistica/declaraciones` es donde se
opera la DUI en sí. No se construyó un tablero nuevo — se reusaron los
componentes compartidos, que es la parte del diseño original que sí seguía
aplicando ("no otro tablero").

### La tabla

Seis columnas —`Declaración` (con el recinto de sub-línea) · `Despachante` ·
`Aforo` · `Vehículos` · `Plazo de tributos` · `Siguiente`— y **una acción
contextual por fila**, que decide `customsRowAction()` en
`lib/tax-payment.ts`, en este orden de precedencia:

| Estado de la fila             | Acción           | Variante     | Permiso            |
| ----------------------------- | ---------------- | ------------ | ------------------ |
| sin `dui_number`              | `Cargar número`  | secundaria   | `canWriteCustoms`  |
| tributos `pagado`             | `Cerrar DUI`     | secundaria   | `canWriteCustoms`  |
| plazo vencido o venciendo hoy | `Registrar pago` | **primaria** | `canWriteExpenses` |
| el resto                      | `Ver plazos`     | secundaria   | ninguno            |

Sin el permiso que la acción pide, la celda queda **vacía** y la tabla se
mantiene (§E.4). `Ver plazos` sobrevive siempre porque es navegación, no una
escritura. Las cuatro son enlaces al detalle; el verbo lo cumple la tarjeta
`Siguiente acción` de esa página, igual que en embarques.

El aforo se dibuja con `lib/aforo.ts` (`badge badge-pine|badge-copper|
badge-rust`, o `badge` pelado sin canal) y **no** con el `AFORO_STYLE`
copiado que tenía el bug de contraste.

**El orden es fijo**: `tax_due_date ASC NULLS LAST, id`. El desempate por
`id` no es decorativo — sin un ORDER BY total, dos filas empatadas alternan
de página y el «Ver 20 más» duplica o saltea (§E.5). Nota: el prototipo dibuja
la DUI pagada quinta, pero su propio subtítulo dice «ordenadas por el plazo de
tributos» y esa DUI tiene el plazo más antiguo de las seis; **gana la regla
escrita**, así que acá sale primera.

El plazo se redacta con `taxDueLabel()`, que comparte con el detalle los
umbrales de `TaxDueBadge` (rojo si vencido o vence mañana, aviso hasta 3 días,
gris después) y agrega una sub-línea para los casos que el prototipo no
dibuja: `Parcial: 2 de 3 pagados`, `Falta el comprobante en N de M`,
`Sin vehículos amparados`.

### Alta, edición y asignación

`CustomsDeclarationFormModal` con los campos reales de la tabla (DUI, canal
de aforo, fecha de aceptación, plazo de pago, despachante vía combobox sobre
`contact_companies` — mismo catálogo que navieras en embarques, sin filtrar
por categoría —, recinto como texto libre porque no hay catálogo de
recintos). Asignar vehículos vía `EntityVehiclesPanel` (compartido) +
`VehicleCombobox` con `excludeIds` (`fetchActiveCustomsVehicleIds`).

**Hasta qué punto se puede tocar la composición de vehículos — decisión de
esta sesión, no estaba en el modelo de datos**: solo mientras
`aforo_channel IS NULL`. Una vez que la Aduana asignó canal, la DUI ya quedó
presentada ante la Aduana con una composición de vehículos específica;
cambiarla después es un trámite de rectificación real, no una edición
dentro de la app. Es el mismo criterio de fondo que embarques (atado a un
hito real del proceso), pero `customs_declarations` no tiene columna
`status` como `shipments` — el hito disponible es el aforo, así que la regla
vive en `addVehicleToCustomsDeclaration`/`removeVehicleFromCustomsDeclaration`
(`actions/customs-actions.ts`) y se refleja en la UI vía
`VehiculosTab.canManageVehicles` (`customs-drawer/vehiculos-tab.tsx`).

### Operaciones masivas

**Registrar pago / Cargar gasto (`customs-page/allocate-expense-modal.tsx`)**:
un solo modal con dos modos. Genera N filas de `vehicle_expenses`, monto
**individual por vehículo**, sin reparto equitativo por defecto — ver la
justificación completa en "Componentes compartidos", arriba. Precarga el
proveedor con el despachante de la declaración si tiene uno asignado (sigue
editable: el pago de tributos en sí a veces va directo a la Aduana). Valida
que la suma cuadre con el total antes de permitir confirmar, cliente y
servidor.

En modo `tributos` la categoría queda fijada en «Tributos aduaneros» y se
puede adjuntar el comprobante — ver "El pago de tributos" abajo.

### El pago de tributos, y por qué no hay columna de pago

`customs_declarations` **no tiene** columna de pago, y la Decisión 6 del
rediseño v2 decidió que no la tenga: los tributos se calculan **por vehículo**
(GA, IVA e ICE según CIF, cilindrada y antigüedad), así que un total por DUI
es una **suma derivada**. Guardarlo lo duplicaría y lo dejaría
desincronizado en cuanto cambie la lista de vehículos amparados. Es lo que el
`COMMENT` de la tabla venía diciendo: «los tributos y honorarios del
despachante en `vehicle_expenses`».

| Dato        | Dónde vive                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Monto       | `vehicle_expenses.amount`, categoría «Tributos aduaneros» (`e2000000-…-011`)                                                                |
| Fecha       | `vehicle_expenses.expense_date`                                                                                                             |
| Comprobante | `vehicle_documents` tipo «Comprobante de pago de tributos aduaneros» (`e1000000-…-010`), que ya era requisito **esperado** de la fase `023` |

**La condición de «pagada» vive en UN solo lugar**, y ese lugar es SQL: el
`case` de `logistics_customs_tax_status()`
(`20260908100000_customs_tax_status.sql`).

> Una DUI cuenta como **pagada** cuando **cada uno** de sus vehículos activos
> visibles tiene al menos un `vehicle_expenses` vivo (`deleted_at IS NULL`) de
> esa categoría. La fecha es la **máxima** `expense_date` de esos gastos: el
> día en que el último vehículo quedó cubierto.

Está en SQL por dos razones, y la segunda es la que obliga: **escala** (en
TypeScript sería un `.in()` de seguimiento sin cota, el 414 de §E.5) y **una
sola definición** — la tabla, el detalle y el badge de la sidebar leen
`status`; ninguno lo recalcula. Por eso el badge no puede decir «3 vencidas»
mientras una de esas tres filas muestra `Pagado el 12 jul`. El TypeScript solo
mapea `status` a copy, en `lib/tax-payment.ts`.

Los tres bordes, resueltos en el `case` y no en la UI:

- **Cobertura parcial** (2 de 3) → `parcial`, **nunca** `pagado`: la DUI sigue
  expuesta a mora y la fila sigue ofreciendo `Registrar pago`.
- **DUI sin vehículos** → `sin-vehiculos`, nunca `pagado`. El guard
  (`active_vehicles > 0`) es explícito porque un «para todo» sobre el conjunto
  vacío es verdadero por vacuidad: sin él una DUI vacía se pintaría pagada y
  **saldría del conteo de vencidas en silencio**.
- **Monto sin comprobante** → pagada igual (lo que mueve el plazo es la plata,
  y es el único de los dos que tiene fecha y monto); la falta se dice en la
  sub-línea. **Comprobante sin monto** → NO pagada: `vehicle_documents` no
  tiene ni monto ni fecha de pago.

Dos pagos sobre el mismo vehículo se agrupan primero por vehículo: cuentan una
vez para la cobertura, suman monto, y la fecha es la mayor.

`SECURITY INVOKER` no es decorativo: la RLS de `customs_declaration_vehicles`
y la de `vehicle_expenses` recortan solas, así que un asesor con alcance
parcial ve **su** denominador y **su** monto, con la misma definición que
recorta las filas — el monto nunca delata vehículos que no le tocan.
Consecuencia declarada: con visibilidad parcial «pagado» significa «lo tuyo
está pagado». Hoy es inalcanzable, el layout no deja entrar asesores (§E.3).

**El camino de escritura** (`registerCustomsTaxPayment`, en
`actions/customs-actions.ts`): el `File` vive en el estado del modal hasta
confirmar (capa 1 de las cuatro de `CLAUDE.md`: cancelar no deja nada en el
bucket); al confirmar el browser sube **solo el objeto**
(`uploadCustomsTaxReceipt`, porque el `bodySizeLimit` de las server actions es
2 MB) y la action escribe las dos tablas en orden —documentos, después
gastos— y borra los documentos recién creados si los gastos fallan,
devolviendo el `path` para que el cliente saque el objeto (capa 2). No hay
transacción entre las dos tablas: la única garantía posible es no dejar el
comprobante cargado sin la plata que lo respalda.

**Dos permisos, no uno**: el gasto pide `logistics.expense.write` y el
comprobante `logistics.document.write`. Sin el segundo el campo de archivo no
se ofrece y el pago se registra igual.

La red es **`pnpm verify:customs-tax`** (`scripts/verify-customs-tax.ts`):
compara el `status` del RPC contra un oráculo SQL escrito a mano, registra un
pago por el mismo camino que la action bajo el JWT del owner, y ejerce los
cinco bordes —parcial, dos pagos, DUI vacía, monto sin comprobante,
comprobante sin monto— más owner vs. asesor. Restaura todo y verifica que las
tres tablas vuelven a la línea de base.

**Documento común (la DUI o el MIC/DTA)**: igual que embarques —
`CommonDocumentModal` compartido, sube una vez, genera N filas de
`vehicle_documents` con el mismo `storage_path` (prefijo
`customs/{declarationId}/...`). El borrado es suave desde `20260801120001`,
así que no hay riesgo de romper referencias compartidas.

**Cambio de fase en lote, y `Cerrar DUI`**: idéntico a embarques
(`BulkStateChangeModal` compartido) — preview sin mutar, elegir elegibles,
aplicar y reportar vehículo por vehículo, una sola nota para el lote. Las
fases ofrecidas son las mismas `getBoardPhaseStates()` del tablero.

`Cerrar DUI` **es esa misma puerta**: cerrar una declaración es sacar sus
vehículos de «En nacionalización». No hay columna de cierre en
`customs_declarations` y la Decisión 6 dejó escrito que si alguna vez hace
falta un «cerrado el …» que no sea derivable, se decide entonces. El destino
no se cablea a la fase `023`: sale de `nextBoardPhase()`, así que sigue al
grafo de transiciones. Con los tributos sin pagar el modal **avisa y no
bloquea** —el comprobante es requisito `is_blocking = false` de `023`
(`02_catalogos.sql:152`), así que `change_vehicle_state()` deja pasar el lote
igual—; fabricar acá un bloqueo que la BD no tiene sería mentir sobre lo que
va a ocurrir (§C.4). Ese aviso es la prop `warning` de `BulkStateChangeModal`.

**La guarda de concurrencia optimista** la comparten las dos features desde
G8: `queries/bulk-transition.ts` tiene la relectura del estado vivo
(`readLiveVehicleStates`), el comparador (`concurrencyConflict`) y el cuerpo
del preview (`buildBulkTransitionPreview`). Antes estaba copiada, y las copias
divergieron: G7 le agregó a embarques la relectura de la fase actual y la de
declaraciones siguió tomando `fromStateId` del insumo del cliente, con el
mismo nombre y el mismo comentario en los dos lados. Las dos actions quedan
como envoltorios que solo difieren en su `revalidatePath`.

### Permisos

Todo lo de escritura detrás de `canWriteCustoms`
(`has_permission('logistics.customs.write')`, agregada en `20260801120003`,
ya estaba en `LogisticsPermissions` desde esa migración — esta sesión solo la
consumió). Ningún componente compara `role`. Un asesor
ve en solo lectura las declaraciones que amparan vehículos a los que tiene
acceso — la RLS de `customs_declarations` (idéntica en forma a la de
`shipments`) lo resuelve; `getCustomsDeclarationsListData` no repite ningún
filtro de alcance, mismo criterio que `getShipmentsListData`.

**Límite heredado, no nuevo**: `contact_companies` (despachante) está
gateada a admin/owner por su propia RLS — un asesor viendo el resumen de una
declaración con despachante asignado ve el campo en blanco (`—`), mismo
comportamiento ya documentado para navieras en embarques.

### Modelo de datos (sin cambios en esta sesión)

`20260801120003` agregó `customs_declarations` + `customs_declaration_vehicles`
— **no se tocó SQL en esta sesión**, la tabla ya traía todo lo necesario.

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
superficie de operación masiva, no dueña de datos_ — y así quedó construida
la UI (sección de arriba): tributos como N filas de `vehicle_expenses`
(monto individual por vehículo, sin el default de reparto equitativo de
embarques), la DUI como N filas de `vehicle_documents` apuntando al mismo
objeto de Storage, y el avance como N llamadas a `change_vehicle_state()`.
Un vehículo se nacionaliza una vez sola, así que hay un índice único parcial
sobre `vehicle_id WHERE removed_at
IS NULL`, igual que en `shipment_vehicles`.

`customs_declarations.tax_due_date` es el insumo de la alerta de mayor valor
del módulo (3 días hábiles desde la aceptación; vencerla cuesta multas y
almacenaje) y ya tiene índice para eso — es lo que pinta `TaxDueBadge` en la
card. Se guarda como fecha, no se deriva de `accepted_at`, porque los días
hábiles dependen de feriados que el sistema no modela.

## El panel (`/logistica/panel`)

Cuarta pestaña del `LogisticaSubNav`. Es la única superficie del módulo que **no
opera sobre objetos**: agrega. Siete tarjetas que responden siete preguntas, sin
ninguna acción de escritura — lo más parecido a una acción son las filas de
vencimientos, que enlazan al drawer que ya existe con `?open=<id>`.

### Sin librería de gráficos

Cuatro primitivas propias en `components/panel/`, HTML/CSS y un SVG:

| Primitiva   | Forma                  | Por qué                                                             |
| ----------- | ---------------------- | ------------------------------------------------------------------- |
| `StatTile`  | cifra hero             | cuando la historia ES un número, un gráfico la diluye               |
| `BarChart`  | barras horizontales    | 12 categorías con nombres largos; en vertical se rotan o se truncan |
| `LineChart` | línea de una serie     | tendencia; sin leyenda, el título nombra la serie                   |
| `Meter`     | razón contra un límite | una razón no es una torta                                           |

`BarChart` y `Meter` son HTML/CSS a propósito: la etiqueta y la cifra quedan
como texto real, así que no hay colisión de labels que resolver, el gráfico ya
es su propia tabla accesible y se puede copiar y pegar. Solo `LineChart` es SVG,
y su tooltip es un `<title>` nativo — cero JavaScript en el cliente, todo
renderiza en el servidor.

### Color: `--viz-*`, y por qué no los de `vehicle_states`

Los colores del catálogo de estados **no pasan el validador como paleta de
gráfico**: "En tránsito terrestre" (`#f59e0b`) y "En nacionalización"
(`#eab308`) son indistinguibles incluso con visión normal, y "RUAT en trámite"
(`#a3a3a3`) no tiene croma. En el panel el color de estado se usa solo como
punto de identidad junto a la etiqueta; el relleno de la marca lo pone su ROL
(magnitud, énfasis o estado), con los tokens `--viz-*` de `globals.css`.

Tope de **3 series categóricas**, medido: con más, ninguna combinación de los
hues del proyecto pasa el piso de separación CVD en los dos modos. El detalle,
con los números del validador, está en el comentario de `--viz-*`.

Regla dura en las cuatro primitivas: **la identidad nunca depende del color**.
Cada barra, punto y meter lleva etiqueta y cifra en texto, y el cuello de
botella se marca además con la palabra "Cuello de botella".

### Qué puede y qué no puede recortar el filtro

El panel monta el mismo `FilterShell` de la lista (con su `storageKey`, así que
el filtro viaja entre pestañas). Cinco tarjetas honran todos los filtros. Dos no:

- **Días promedio por etapa** lee `logistics_state_durations`, que viene
  pre-agregada por estado. Recortarla por embarque, aforo o documentos exigiría
  consultar `logistics_state_spans` desde la app —que la migración prohíbe,
  porque devuelve el historial entero— o una vista nueva.
- **Avances en la cadena** agrega `vehicle_state_history`, que no proyecta
  ninguna columna del vehículo.

Las dos honran `fase` y **lo dicen en la tarjeta** cuando hay algún filtro de
vehículo activo. Se prefirió decirlo a esconder los controles: esconderlos daría
a entender que el filtro no aplica a nada, y sí aplica a las otras cinco.

### Cero no es lo mismo que "no sé"

Una fase sin estadías cerradas **no dibuja una barra en cero**: cero afirmaría
que la etapa es instantánea. Va con "Sin datos suficientes" y una pista punteada
vacía, que se distingue a simple vista de una barra corta. Lo mismo con la
cobertura documental: "ningún vehículo entra en este filtro" y "esta etapa no
pide documentos" son mensajes distintos.

Junto al promedio se muestran **mediana y p90**, no de adorno: el promedio de una
duración es justo el estadístico que un outlier destruye, y esta tarjeta es la
que decide cuál es el cuello de botella. El cuello se elige por Δ contra el
umbral, no por magnitud pura.

### Umbrales

`vehicle_states.stale_after_days` está en NULL en las 12 fases, así que hoy todo
cae en `app_settings.logistics_stale_days_default`. La UI lo dice con esas
palabras —"el valor por defecto de configuración, no un umbral propio de cada
fase"— y el texto cambia solo el día que alguna fase defina el suyo.

## Alertas

**Viven enteramente en SQL** (`20260802130000`–`20260802130003`): no hay
queries, actions ni componentes de esta feature involucrados. Escriben en
`public.notifications`, que ya tiene el trigger `my_notifications` → webhook
de push. Lo único que toca el front es `notificationTypeLabel`
(`src/lib/utils.ts`), que es exhaustivo sobre el enum.

| Alerta                | Disparador                            | Destinatario | Ventana anti-spam | Umbral                                                                         |
| --------------------- | ------------------------------------- | ------------ | ----------------- | ------------------------------------------------------------------------------ |
| `expense_over_budget` | trigger en `vehicle_expenses` (I/U)   | admin, owner | 24 h              | —(compara contra venta o cotización)                                           |
| `customs_tax_due`     | cron diario 08:00 Bolivia (12:00 UTC) | admin, owner | 24 h              | `app_settings.logistics_tax_due_warn_days` (2)                                 |
| `shipment_eta_due`    | cron diario 08:10 Bolivia             | admin, owner | 24 h              | `app_settings.logistics_eta_warn_days` (3)                                     |
| `vehicle_stalled`     | cron diario 08:20 Bolivia             | admin, owner | 72 h              | `vehicle_states.stale_after_days`, si NULL `logistics_stale_days_default` (15) |

### Por qué estas cuatro y no más

- **`expense_over_budget`** es la de mayor costo evitado: avisa en el momento
  en que alguien todavía puede actuar (frenar el gasto, renegociar, ajustar
  el precio). Compara el costo real acumulado contra **el precio de venta si
  hay venta registrada, y contra lo cotizado si no** — las dos métricas que
  `get_vehicle_margin()` expone por separado (`margin_usd` y
  `cost_variance_usd`), unificadas acá porque para quien recibe la alerta el
  hecho es el mismo; el mensaje dice cuál se usó. Sin venta ni cotización
  activa no dispara: no hay contra qué comparar.
- **`customs_tax_due`**: plazo legal de 3 días hábiles, y vencerlo cuesta
  multa, almacenaje y la aceptación misma de la DUI.
- **`vehicle_stalled`**: la señal operativa del módulo — dónde se frenó la
  operación, sin que nadie tenga que mirar el tablero.
- **`shipment_eta_due`**: anticipa almacenaje en destino. Cuando la ETA ya
  pasó y el embarque sigue sin marcarse arribado, cambia de tono: o el barco
  se demoró o el dato está podrido, y las dos cosas hay que mirarlas.

**Descartada: "documento bloqueante faltante".** Estaba en §8.1 del diseño y
no se implementó, por tres razones. (a) La UI ya lo muestra en los tres
lugares donde importa —`StateChanger` con `blockedReasons`, el atenuado de
columnas del tablero, y el preview del cambio de fase en lote— justo en el
momento en que alguien intenta avanzar. (b) "Bloqueante" solo tiene sentido
respecto de un estado destino _pretendido_, y el sistema no conoce esa
intención: un vehículo legítimamente parado en "En chapería" no tiene ningún
problema documental. (c) Dispararía sobre todos los vehículos de todos los
estados con requisitos, permanentemente, hasta que alguien cargue el
documento: es la definición de la alerta que se aprende a ignorar.
`vehicle_stalled` ya cubre el síntoma real (el vehículo no se mueve) sin
adivinar la causa.

**Ya existía, no se construyó nada**: el asesor se entera del avance de "su"
vehículo porque `notify_vehicle_state_change()` ya notifica al `created_by`
cuando no es admin/owner (§8.5 del diseño).

### Destinatarios: por qué ningún asesor

Las cuatro van solo a admin/owner. Ninguna es accionable por quien vende:
pagar tributos, coordinar un retiro, destrabar un vehículo y cortar un gasto
son responsabilidades operativas o financieras. Y el costo/margen es dato
sensible — `logistics.margin.read` es admin/owner, así que mandarle
`expense_over_budget` a un asesor filtraría por push exactamente lo que la
ficha del vehículo le oculta.

### Anti-spam

Obligatorio en las cuatro, con el patrón de `notify_auctions_ending_soon()`:
antes de insertar se verifica que no exista ya una notificación con el mismo
`(recipient_id, type, ref_id)` dentro de la ventana. Las ventanas difieren
porque las alertas difieren: 24 h donde el hecho cambia de un día al otro
(una ETA se mueve, un plazo se acerca), y **72 h para `vehicle_stalled`**,
que es el caso más peligroso — un vehículo trabado está por definición sin
cambios, así que recordarlo a diario es ruido puro y enterraría a las otras
tres. Recordar que `notifications` dispara push: una alerta ruidosa acá no es
una molestia en pantalla, es un teléfono sonando.

El caso que el diseño ya marcaba como riesgoso —notificar en **cada** gasto
mientras el margen siga en rojo— lo resuelve la ventana de 24 h de
`expense_over_budget`: un prorrateo de flete sobre diez vehículos o una tanda
de tributos genera una notificación por vehículo, no diez por vehículo.

`20260802130002` agrega `idx_notifications_antispam
(recipient_id, type, ref_id, created_at DESC)` para que ese `EXISTS` no
escanee la tabla que más crece del proyecto.

### Umbrales: dónde viven y por qué

Ningún número está hardcodeado, con **una excepción deliberada**. Los
globales (anticipación de tributos y de ETA, default de "trabado") van en
`app_settings`, que ya es la configuración global singleton del proyecto. El
de "trabado" además admite override **por estado** en
`vehicle_states.stale_after_days`, porque el diseño lo pide "configurable por
estado" y con razón: una grúa a patio USA que tarda 10 días está trabada, una
chapería que tarda 10 días es normal. Semántica de esa columna: `NULL` = usar
el default global (el caso normal — no hay que configurar 24 estados para que
la alerta funcione), `0` = nunca alertar por este estado, `N` = umbral propio.

**No se creó ninguna tabla nueva**, y era la alternativa obvia: una
`logistics_alert_settings` con una fila por estado sería una tabla puente 1:1
contra `vehicle_states`, con su RLS, su CRUD y su riesgo de filas huérfanas,
para guardar un entero. La columna hereda el permiso que ya existe
(`logistics.state_config.write`, owner-only) y el acceso que ya se hace (el
tablero lee `vehicle_states` entera en cada carga).

Consecuencia útil de que `NULL` signifique "usar el default": como no se
siembra ningún valor por estado, **esta tanda no necesitó espejo en el seed**,
a diferencia de `is_logistics_phase` (`01_base.sql` trunca `vehicle_states`,
pero truncar una columna que queremos en `NULL` no rompe nada).

La excepción: las alertas de fecha dejan de emitirse **30 días después** del
vencimiento, y ese 30 sí está en el código. No es un umbral de negocio sino
el punto donde la alerta deja de ser accionable — a un mes de vencido el
plazo el daño ya está hecho y pasó a ser un problema contable. Sin ese corte,
un registro viejo mal cargado notificaría todos los días para siempre.

### `pg_cron`: el hallazgo

`cron.job` estaba **vacío**. La extensión estaba instalada y su worker
cargado, pero no había ni un job: `process_ended_auctions()` y
`notify_auctions_ending_soon()` —automatismos de **subastas**, fuera de este
módulo— nunca se ejecutaron, aunque el proyecto los trata como activos.
`20260802130003` versiona las cinco programaciones, pero deja **inactivas**
las dos de subastas: encenderlas procesaría de golpe todo el backlog
acumulado (cambios de estado reales + un push por vehículo), y esa es una
decisión del dueño del producto. La cabecera de esa migración trae la query
para medir el backlog y el `cron.alter_job(..., active := true)` para
activarlas. Ver también `supabase/migrations/README.md`.

## El explorador de archivos (`/logistica/archivos`)

Segunda superficie tipo explorador de la sección: la primera recorre
**vehículos** por fase, esta recorre **archivos**. Solo lectura — la subida
sigue viviendo en el checklist de documentos del vehículo y en el documento
común de embarque/declaración.

Su índice es **`vehicle_documents`, nunca `storage.objects`**: listar Storage
directamente saltearía la RLS de la tabla, que es lo único que recorta los
documentos por vehículo.

### Rutas

```
/logistica/archivos                          raíz — ?por=vehiculo (default) | tipo
/logistica/archivos/vehiculo/[vehicleId]     hoja — agrupada por tipo de documento
/logistica/archivos/tipo/[documentTypeId]    hoja — cruza vehículos, paginada
```

Mismo vocabulario de URL que `/logistica/fase/[stateId]` (`?por=` el criterio,
`?page=` la página): un solo nivel de carpeta, hoja = grilla. La ubicación vive
entera en la URL, así que un enlace profundo se comparte y se refresca.

**Embarque y DUI no son criterios.** `vehicle_documents` no tiene `shipment_id`
ni `declaration_id`: el vínculo es el prefijo de `storage_path`
(`shipments/{id}/…`, `customs/{id}/…`) y un documento común inserta **N filas
que apuntan al mismo objeto**, una por vehículo — contar filas no es contar
archivos. Agregarlos pide decidir primero cómo se deduplica sin mentirle a la
paginación.

### Dos filtros, no uno

La raíz por vehículo filtra **vehículos**: reusa `getLogisticsVehiclesList` y el
mismo esquema y `storageKey` que el resto de `/logistica`. Las hojas filtran
**archivos**: esquema propio en `lib/files-filters.ts` (estado, tipo, rango de
fecha), `storageKey="logistica-archivos"`, y nombres de param que no colisionan
con los de vehículos (`archivo` en vez de `q`, `ordenar` en vez de `orden`) para
que un enlace que cruza de una pantalla a la otra arrastre los dos juegos sin
pisarse.

La raíz por tipo no filtra nada: es un catálogo de decenas de filas al que solo
le aplica el buscador. Monta el shell igualmente por el buscador y el selector
de criterio, y por eso `FilterShell` con `groups: []` ya no ofrece el panel — un
botón que abre un panel vacío es peor que no tenerlo.

### Nada de conteos sobre el universo

- Carpetas por vehículo: un `count: 'exact', head: true` por cada vehículo **de
  la página** (≤20 en paralelo, ninguno trae filas), sobre la lista que ya
  pagina `getLogisticsVehiclesList`. Un vehículo sin archivos se muestra igual,
  con "Sin archivos": descartarlo después de contar dejaría páginas de tres
  tarjetas y un total que miente.
- Carpetas por tipo: **sin conteo**, a propósito. Serían N `count: 'exact'`
  sobre toda la tabla, y el único índice es `(vehicle_id, document_type_id)` —
  no hay uno por `document_type_id` solo. La cifra aparece dentro de la carpeta,
  donde es un solo `count` de una query ya acotada, y la pantalla lo dice.
- Hoja por tipo: es la única vista sin cota natural (un "todos los DUI" cruza
  vehículos). `.eq()` + `.range()` + `count: 'exact'` desde el primer día, con
  desempate por `id` — misma lección que `fetchBoardColumn`: sin orden total,
  dos filas con el mismo `created_at` alternan de página y la paginación duplica
  o saltea. El vehículo de cada tarjeta viene por **embed en la misma query**,
  nunca por un `.in('id', …)` con los ids de la página.
- **Límite conocido**: sin índice por `document_type_id`, esa hoja es un scan
  filtrado con la tabla muy grande. Es el primer candidato a índice si se pone
  lenta; F11 fue sin migración.

### La firma de URLs

`vehicle-files` es privado y las URLs firmadas caducan. Tres reglas:

1. **Se firma al abrir la previsualización, no al renderizar la grilla.** Una
   página de 24 tarjetas hace **cero** requests de firma; por eso la tarjeta
   lleva un icono por tipo MIME y no una miniatura.
2. **El `storage_path` no sale al servidor.** La policy del bucket
   (`vehicle_files_select_auth`) es `bucket_id = 'vehicle-files'` a secas: con
   un path en la mano, cualquier autenticado firma cualquier objeto del bucket.
   El único recorte por vehículo lo hace la RLS de `vehicle_documents`, de donde
   sale el path. Por eso `LogisticsFileRow` no lo lleva y la firma se pide por
   `id` a `/api/logistica/file-url` — el mismo motivo de alcance por el que
   existe `/api/logistica/board-column`.
3. **Una preview caducada se recupera sola.** TTL de 1 h (el mismo que
   `getVehicleLogisticsData` y el checklist del drawer) y tres capas:
   `fetchLogisticsFileUrl` solo reusa una URL cacheada si le quedan más de 5
   minutos; mientras el modal está abierto, un temporizador al 90 % del tiempo
   restante refirma y actualiza el `src`; y si aun así el navegador falla al
   cargar, `onError` invalida el caché, refirma y reintenta una vez, con error
   visible y botón de reintento si vuelve a fallar.

`FilePreviewModal` **no** usa `PhotoSwipeViewer` (que sí abre las fotos de
catálogo): su `useEffect` tiene deps `[]` y no expone hook de error, así que no
puede cambiar de `src` ni recuperarse de una URL vencida. Renderiza imágenes en
un `<img>`, PDF en un `<iframe>`, y para cualquier otro formato —el bucket
admite `image/heic` y `heif`, que Chrome y Firefox no pintan— una tarjeta con el
nombre, el tipo, el tamaño y "abrir en pestaña nueva", en vez de una pantalla en
blanco.

### Borrado suave

Las dos hojas y los conteos llevan `deleted_at IS NULL` **y**
`storage_path NOT NULL`. Lo primero es redundante con la policy de SELECT y
deliberado (el borrado suave no debería depender de una sola capa); lo segundo
es lo que separa "documento" de "archivo": una fila `pending` existe como
requisito, pero no hay nada que abrir.

## Dependencias

- **`@/features/vehiculos`**: `changeVehicleStatePhase` llama al mismo RPC
  `change_vehicle_state` que `vehiculos/actions/actions.ts`
  (`changeVehicleState`) — duplicado deliberadamente, no importado, porque
  cada action revalida su propia ruta. Mismo criterio que
  `changeOpportunityStage`/`changeOpportunityState` entre `oportunidades` y
  `leads` (ver README de `oportunidades`).
- **`@/features/vehiculos/components/subs/vehicle-combobox`** (`VehicleCombobox`)
  — usado por `EntityVehiclesPanel` para asignar vehículos a un embarque o
  una declaración. Se le agregó un prop opcional `excludeIds` (aditivo, no
  rompe a `leads`/`oportunidades`, sus otros consumidores) para no ofrecer
  vehículos ya asignados a otra entidad activa.
- **`vehiculos/queries/vehicle-documents.client.ts`**: `MAX_FILE_BYTES`/
  `ALLOWED_MIME_TYPES`/la validación de archivo están **duplicadas** en
  `common-document-upload.client.ts` a propósito — importarlas invertiría el
  sentido real de la dependencia entre features (`vehiculos` depende de
  `logistica` para permisos, no al revés).
- **`@/features/auth`** (`requireProfile`), **`@/lib`** (supabase, layout/
  perspective, utils, dates).
- **`@/components/ui`**: `PageHeader`, `EmptyState`, `FilterBar`, `Drawer`,
  `Modal`, `DetailTabs`, `Field`, `use-confirm` (`useConfirm`/`usePrompt`).
- Consumida por `vehiculos`: `getLogisticsPermissions` se movió acá porque es
  la pieza compartida entre la ficha de vehículo y el tablero — `vehiculos`
  la importa desde `@/features/logistica/queries/logistics-permissions`.
  `vehicle-logistics.ts` también importa `getVehicleActiveShipment` y
  `getVehicleActiveCustomsDeclaration` de acá para mostrar, con link, el
  embarque/declaración activos de un vehículo en su tab Logística — mismo
  sentido de dependencia (`vehiculos` → `logistica`). El margen real
  (`get_vehicle_margin()`) vive del lado de `vehiculos`
  (`queries/vehicle-margin.ts`), no acá: es un dato _del vehículo_, no de
  ninguna entidad de agrupación — ver README de `vehiculos`.

## Pendientes conocidos

Tres límites aceptados a propósito, no descuidos — ninguno se implementa acá,
quedan anotados para quien decida atacarlos:

- **Índice de `document_type_id` (F11)**: la hoja "por tipo" del explorador
  de archivos (`/logistica/archivos/tipo/[id]`) es un scan filtrado sobre
  `vehicle_documents` — los índices existentes son compuestos
  (`vehicle_id, document_type_id`), no hay uno standalone por tipo. F11 se
  entregó sin migración a propósito (ver "Nada de conteos sobre el
  universo" arriba); es el primer candidato a índice si esa hoja se pone
  lenta con la tabla más grande.
- **8 de las 12 fases logísticas sin documento esperado (F3/F4)**: F3 solo
  agregó `vehicle_state_requirements` para las 4 fases de los tipos de
  documento huérfanos (RUAT, factura de compra, póliza de transporte,
  comprobante de tributos), todas `is_blocking = false`. El resto del flujo
  sigue sin un requisito documental definido — es la pregunta de negocio que
  el plan original (`docs/logistica-redesign.md`) dejó abierta y nunca se
  resolvió más allá del default no-bloqueante. Sin eso, `computeDocumentProgress`
  da `0/0` ("nada que medir") en esas 8 fases, no porque el vehículo esté al
  día sino porque nadie definió qué se espera ahí.
- **Techo de escala del scan RLS de `leads` (F13)**: `logistics_vehicles_scoped`
  (migración `20260823120000`) resolvió el límite duro de uuids del `.or()`
  viejo, pero el predicado sigue evaluando la RLS de `leads` por cada fila
  visible del asesor — medido en ~10µs por lead visible por sentencia (con
  40k leads, ~410ms de 433ms en una columna del tablero es ese scan). No es
  indexable (`= ANY (hashed SubPlan)`): si se vuelve cuello de botella real,
  la vía es optimizar `can_access_lead()` en sí, no un índice acá.
- **~~Bug de contraste de `AFORO_STYLE`~~ — corregido en G8.** El mapa de
  colores del aforo estaba copiado en **cuatro** archivos y las cuatro copias
  pintaban el TEXTO con el hue base del tema (`var(--color-pine)`,
  `var(--color-rust)`, `var(--color-copper-dark)`) en vez del token `-ink`:
  el hue base no conmuta con el modo oscuro y cae por debajo de 4.5:1. Ahora
  hay una sola fuente, `lib/aforo.ts` (`aforoLabel` / `aforoBadgeClass` /
  `aforoTextClass` / `aforoDotVar`), y la consumen la tabla nueva,
  `logistics-vehicles-table.tsx`, `vehicle-drawer/resumen-tab.tsx` y
  `customs-drawer/resumen-tab.tsx`. La quinta copia,
  `dashboard/lib/admin-alert-display.ts:23`, **no** se unificó a propósito:
  sus etiquetas son otras («Aforo verde», no «Verde») porque van dentro de
  una frase. La única copia que queda con el bug es la de `customs-card.tsx`,
  que ya no se renderiza y muere con la retirada.

## Puntos de extensión

- **Agregar/quitar una fase del tablero**: marcar
  `vehicle_states.is_logistics_phase`. Nada de código. Si el estado es nuevo,
  acordarse del espejo en `supabase/seed/02_catalogos.sql` para que sobreviva
  a un `db reset` (ver "Ojo con el seed" arriba).
- **Nuevo permiso de logística** (desde la Fase 3 del RBAC): sembrar la clave
  en `public.permissions` y asignarla a los roles que la reciben en
  `role_permissions` (una migración) → agregarla a `PermissionKey` en
  `src/types/database.ts` → `LogisticsPermissions` en `types.ts` → proyectarla
  en `queries/logistics-permissions.ts` → usar el booleano nuevo, **nunca
  comparar `role`**. Ya no hay `CASE` ni `ROLE_GATE` que tocar. **Todos los
  pasos o ninguno**: una política que use una clave que ningún rol tiene
  deniega a todos —incluido `owner`— sin ningún error visible.
- **Filtro nuevo del tablero** (ej. por asesor): el esquema vive en
  `lib/logistics-filters.ts` (`LOGISTICS_FILTER_PARAMS` +
  `parseLogisticsFilters` + `buildLogisticsFilterGroups`), compartido por el
  tablero, la lista y el explorador de carpetas → se consume con `FilterShell`
  en la página. (`OperationsBoardFilters` ya no existe.)
- **Criterio `embarque`/`dui` en el explorador de archivos**: primero hay que
  decidir cómo se deduplica un documento común —N filas, un solo objeto— sin
  que `count: 'exact'` mienta sobre cuántos archivos hay. Ver la sección del
  explorador.
- **Borrado seguro de documento común de embarque/declaración**: ver el
  aviso de riesgo en "Documento común" (sección Embarques) — pendiente de
  decisión, no de implementación (las tres opciones ya están descritas).
- **Nuevo campo de `shipments`/`customs_declarations`** (ej. costo de flete
  propio, si el negocio decide que sí quiere guardarlo ahí): columna en BD →
  `pnpm gen:types` → `ShipmentDetail`/`CustomsDeclarationDetail` en
  `types.ts` → `queries/shipments.ts`/`queries/customs.ts` +
  su `*-detail.client.ts` (mismos campos en ambos) →
  `ShipmentFormModal`/`CustomsDeclarationFormModal` + `ResumenTab` de cada
  drawer. Pensarlo dos veces primero: es exactamente el tipo de campo que el
  principio "la entidad no es dueña de datos" de esta sesión desaconseja.
- **Tercera entidad de operación masiva** (si aparece una): candidata
  directa a `components/shared/` desde el día uno — ya hay dos consumidores
  probando que la mecánica generaliza (`EntityVehicleRow`,
  `BulkTransition*` en `types.ts`).
- **Reporte consolidado de márgenes entre vehículos**: próxima fase de esta
  misma feature — no anticipada todavía. El dato ya está expuesto por
  vehículo (`get_vehicle_margin()`, ver README de `vehiculos`); lo que falta
  es la vista agregada.
- **Alerta nueva**: función `notify_*` en una migración, siguiendo el patrón
  de `20260802130002` (`SECURITY DEFINER`, mensajes en español, anti-spam
  obligatorio por `(recipient_id, type, ref_id)` dentro de una ventana
  justificada). Si necesita un `notification_type` nuevo, el `ALTER TYPE` va
  en **su propia migración** (ver `supabase/migrations/README.md`) y hay que
  sumar su label a `notificationTypeLabel`. Si es por tiempo, agendarla en una
  migración de `cron.schedule`, escalonada respecto de las tres que ya corren.
- **Ajustar cuándo avisa una alerta**: los umbrales son datos, no código —
  `app_settings.logistics_*` (globales) y `vehicle_states.stale_after_days`
  (por estado). No hace falta migración.
- **Activar los automatismos de subastas**: siguen `active = false` en
  `cron.job` a la espera de una decisión de negocio (ver "pg_cron: el
  hallazgo" arriba).
