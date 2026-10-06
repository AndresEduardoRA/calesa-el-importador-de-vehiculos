# Repuestos

## Propósito

La sección **Repuestos**: el seguimiento de los repuestos que se compran para
cada vehículo (hoy un Excel). Diseño completo en
[`docs/repuestos-y-flujos.md`](../../../docs/repuestos-y-flujos.md); este
README describe **lo que existe** y se va completando paso a paso (§12, bloque B).

**Estado: B1–B12 completos; el plan de §12 está terminado** (B13, el importador del Excel, lo descartó el dueño; lo que
queda es deuda, en `docs/PLAN.md`, y desplegarlo, en `docs/despliegue-repuestos.md`). B4a: la hoja de pedidos y el alta de proyecto;
B4b: el detalle de un proyecto con su hoja editable, el drawer y la línea de tiempo;
B5: la llegada del vehículo; B6: los documentos de un repuesto; B7: las compras, los pagos del
cliente y el margen; B8: los contenedores y el stock; B9–B10b: el cotizador; B11: el aviso «repuestos en curso» de la
papelera; B12: la tarjeta «Repuestos» de la ficha del vehículo).
Existen la sección (`(repuestos)`, con layout, sidebar y nav móvil), los **cinco
catálogos propios** y su pantalla (`/repuestos/catalogos`), las claves de permiso
(`parts.project.read`, `parts.project.write`, `parts.item.advance`,
`parts.catalog.write` y `flows.parts.write`), el **flujo** (cuatro tablas, once
RPC y la pestaña Repuestos de `/configuracion/flujos?flujo=repuestos`, ver «El
flujo»), **la base de los proyectos y los ítems** (cuatro tablas, RLS por clave,
dos RPC de contactos y `delete_part_project`, ver «Proyectos e ítems»), **el cambio
de fase de un ítem** (`change_part_item_state(s)`, ver «Mover un repuesto de
fase»), **`/repuestos`: la hoja de pedidos** con sus filtros, el movimiento por
lote y el **alta de proyecto** (ver «Pedidos») y, desde B4b, **`/repuestos/proyectos/[id]`**
(ver «Detalle de un proyecto») y, desde B5, **la llegada del vehículo** (ver «La llegada del
vehículo (B5)») y, desde B6, **los documentos de un repuesto** (ver «Documentos de un repuesto
(B6)») y, desde B7, **las compras, los pagos del cliente y el margen** (ver «Compras y pagos (B7)») y,
desde B8, **`/repuestos/contenedores`** (la hoja de llegada marítima) y **`/repuestos/stock`** (los
sobrantes y sus dos salidas; ver «Contenedores (B8)» y «Stock y ventas sueltas (B8)»).
Del cotizador hay la configuración (B9), **la base de las cotizaciones y su motor** (B10, ver «Cotizaciones (B10, la base)») y **su pantalla** (B10b: `/cotizaciones-repuestos/nuevo` y `/[id]`, ver «El cotizador (B10b, la pantalla)»), con la bodega de origen elegida en cada cotización.

## Acceso: por clave, no por rol

A diferencia de `(logistica)` (que exige admin/owner), **la sección entra por
`getEffectivePermissions().has('parts.project.read')`**. Un rol aditivo sobre
asesor que tenga esa clave entra; owner y admin entran porque la migración
`20261002130000` se la concede (por `roles.key`), no por serlo.

| Clave                  | Qué hace hoy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parts.project.read`   | Entrar a la sección (`notFound()` en el layout si falta), mostrar el ítem «Repuestos» de la nav principal y leer los catálogos y, desde B3a, los proyectos, ítems, historial y notas (**incluido el celular del cliente**).                                                                                                                                                                                                                                                                                                                                                                                                     |
| `parts.project.write`  | Crear y editar proyectos, repuestos y notas (RLS), borrar un proyecto sin repuestos (`delete_part_project`) y un repuesto sin historial (`delete_part_item`). **B8:** pasar un repuesto a stock (`mark_part_item_surplus`) y sacarlo moviéndolo a otro proyecto —reasignar o vender suelto— (`move_part_item_to_project`); no pide `parts.item.advance` porque no toca la fase. **B4a:** el botón «Nuevo proyecto» de `/repuestos`. **B4b:** todo lo editable del detalle de un proyecto —las celdas, la fila de agregar, las notas, cerrar y reabrir, «Actualizar datos del vehículo»—; sin la clave, todo es de sólo lectura. |
| `parts.item.advance`   | Mover un repuesto de fase, solo o por lote (`change_part_item_state(s)`, 42501 sin la clave). Es la única puerta: nadie mueve por la API de otra forma. Si la fase destino restringe roles, hace falta además uno de ellos, **sin exención por dueño ni admin**. **B4a:** la selección y la barra de «Mover» de la hoja (sin la clave no hay checkboxes). **B4b:** la fase de la hoja del proyecto y el formulario de mover del drawer (sin la clave, la fase es sólo texto).                                                                                                                                                   |
| `parts.document.write` | **B6:** subir, aprobar, rechazar y borrar los archivos de un repuesto (RLS de `part_item_documents` y la RPC `delete_part_item_document`) **y** escribir en `parts/` del bucket `vehicle-files` (políticas de `storage.objects` por prefijo). No toca nada fuera de `parts/`, y `logistics.document.write` no toca nada dentro. Sin ella los documentos se ven y no se tocan.                                                                                                                                                                                                                                                   |
| `parts.cost.read`      | **B7:** ver las compras, los pagos del cliente y el margen (RLS de `part_purchases` y `part_project_payments`, y la RPC `part_projects_margin`): `/repuestos/compras`, la sección «Compras y pagos» del proyecto y el ítem «Compras» de la sidebar. **Sin ella ninguna llamada a la API devuelve un costo.** Se siembra **sólo en `owner`** (decisión #2): el admin no la recibe por migración.                                                                                                                                                                                                                                 |
| `parts.cost.write`     | **B7:** registrar, editar y borrar compras y pagos (RLS). Sólo `owner` por migración. Escribir sin poder leer no sirve de mucho a propósito: la RLS de lectura manda sobre el `WHERE`, así que quien sólo la tiene inserta y no ve, edita ni borra nada; las actions piden **las dos** claves.                                                                                                                                                                                                                                                                                                                                  |
| `parts.catalog.write`  | Crear, renombrar, ordenar, desactivar y borrar valores de los catálogos. Sin ella, `/repuestos/catalogos` es de solo lectura.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `flows.parts.write`    | Configurar el flujo de repuestos (módulo «Flujos» de la matriz): entrar y editar la pestaña Repuestos de `/configuracion/flujos`, y ver su enlace en la sidebar.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Sin `parts.project.read`: `notFound()` en **todas** las rutas del group (el
layout lo hace una vez) y el ítem de la nav principal no aparece (`NAV` lo
filtra por la misma clave, es el primer ítem que usa `NavItem.permission`). La
perspectiva simulada se aplica sola: `getEffectivePermissions()` viene
intersectada con ella. Es fidelidad de UI; el límite real es RLS y las RPC.

## Estructura de carpetas

```
repuestos/
├── actions/
│   ├── catalog-actions.ts          # create/update/setActive/swap/delete → RPC *_parts_catalog_* ('use server')
│   ├── item-actions.ts             # moveItemsToState (lote) y movePartItem (uno, con nota) → change_part_item_state(s)
│   ├── item-edit-actions.ts        # updatePartItemField (una celda), createPartItem (fase inicial), deletePartItem → delete_part_item (B4b)
│   ├── note-actions.ts             # addPartItemNote (con fecha propia) y deletePartItemNote (borrado suave, sólo el autor) (B4b)
│   ├── cost-actions.ts             # create/update(campos)/delete de compras y de pagos del cliente, con `denyUnlessCanWriteCosts` (B7)
│   ├── project-actions.ts          # createPartProject: inventario o externo, cliente propio, lead opcional (B4a)
│   ├── project-detail-actions.ts   # setPartProjectClosed, refreshPartProjectVehicle (B4b) y setPartProjectArrivalDate (B5)
│   ├── stock-actions.ts            # markPartItemSurplus, moveStockItem (→ move_part_item_to_project) y searchPartProjects (B8)
│   ├── wait-lift-actions.ts        # previewPartWaitLift: «¿a quién destraba cerrar este proyecto / pasar este repuesto a stock?» → part_wait_lift_preview, de sólo lectura (H10)
│   └── container-actions.ts        # confirmContainerArrival: el lote de «llegó» + las notas de los que no llegaron (B8)
├── queries/
│   ├── parts-permissions.ts        # getPartsPermissions (botones) + los deny* de las actions
│   ├── parts-catalogs.ts           # getPartsCatalogs: los 5 catálogos + referencias por valor (server-only)
│   ├── part-states.ts              # getPartStates (cache): las fases, para dibujar y para elegir destino; trae también la marca de contenedor de cada una (H9)
│   ├── part-transitions.ts         # getPartTransitionsFrom: el grafo (part_state_transitions) desde las fases de los repuestos de la página, para «Marcar llegó» (H9)
│   ├── project-container.ts        # getProjectVehicleContainer: el contenedor del vehículo/unidad del proyecto, para el aviso de «Viaja con el vehículo» (H9)
│   ├── pedidos.ts                  # getPedidosData: una página de vehículos con todos sus repuestos (B4a)
│   ├── pedidos-filter-options.ts   # fases, empresas por propósito (parts_contact_options) y vías
│   ├── project-detail.ts           # getProjectDetail: proyecto, vehículo, lead visible, repuestos crudos, fases y opciones (B4b)
│   ├── item-timeline.ts            # getItemTimeline: transiciones + notas + alta de un repuesto, con autores (B4b)
│   ├── vehicle-arrival.ts          # getVehicleArrivals: part_projects_vehicle_status acotada a los ids de la página (B5)
│   ├── vehicle-parts-card.ts       # getVehiclePartsCard: lo que necesita la tarjeta «Repuestos» de la ficha del vehículo (B12)
│   ├── project-costs.ts            # getProjectCosts: compras, pagos y margen (RPC) de UN proyecto — sólo con parts.cost.read (B7)
│   ├── compras.ts                  # getComprasData: una página de vehículos con sus compras, todo acotado a los ids de la página (B7)
│   ├── supplier-options.ts         # los proveedores elegibles de una compra (parts_contact_options/names) (B7)
│   ├── exchange-rate.ts            # getPartsExchangeRate: el tipo de cambio paralelo de app_settings, o null (B7)
│   ├── stock.ts                    # getStockData: los sobrantes con su proyecto y, sólo con parts.cost.read, el costo ligado (B8)
│   ├── containers.ts               # getContainersData: una página de contenedores (RPC part_container_groups) con sus repuestos (B8)
│   ├── item-documents.ts           # getProjectDocuments (acotada por el PROYECTO, no por ids), getDocumentRequirements/Types y la URL firmada por id (B6); getProjectWaits (E2)
│   └── item-documents.client.ts    # desde el navegador: subir (rollback + refcount), revisar, borrar suave, pedir la URL (B6)
├── lib/
│   ├── stock.ts                    # el formulario de sacar un sobrante del stock: validación y parámetros de la RPC (puro, B8)
│   ├── wait-lift.ts                # H10: WaitLiftLine, toWaitLiftLines (filas de part_wait_lift_preview → líneas) y waitLiftSentence («Destraba al vehículo X, que espera «A» para pasar a «B»: llegaron 0 de 2.») — puro, con tests
│   ├── containers.ts               # los filtros de la hoja de llegada, la nota «Llegó en contenedor X…» y el plan de un contenedor (puro, B8)
│   ├── part-stock.sql-parity.test.ts  # B8: pasar a stock, las dos salidas, el MARGEN ANTES Y DESPUÉS, los contenedores y el borrado de un proveedor, por sonda
│   ├── money.ts                    # la plata: USD | BOB, totales y margen POR MONEDA, total convertido aproximado (puro, B7)
│   ├── cost-fields.ts              # PURCHASE_FIELDS/PAYMENT_FIELDS (las columnas editables) y el total que sigue a cantidad × costo (puro, B7)
│   ├── part-costs.sql-parity.test.ts  # B7: sin parts.cost.read nada devuelve un costo (barrido), el margen y client_paid, por sonda
│   ├── pedidos-filters.ts          # params de la URL, esquema del panel y condiciones de la query (puro)
│   ├── pedidos-columns.ts          # PEDIDOS_COLUMNS: las columnas del Excel, en su orden real; `field` apunta al campo editable
│   ├── item-container-window.ts    # (el aviso de `ItemMoveForm` —la fase siguiente pide el contenedor y la actual no deja asignarlo— lo arma `ItemDrawer` con `containerAdvanceNotice` de `@/lib/container-window`) H9: la ventana de contenedor de la fase de un repuesto (itemContainerWindow) y por qué «Viaja con el vehículo» no se puede encender (travelsWithVehicleLockReason) — puro, con tests
│   ├── item-fields.ts              # ITEM_FIELDS: columna, tipo y opciones de cada campo editable + coerceItemFieldValue (cliente y servidor); INHERITED_TRANSPORT_FIELDS: los seis que un repuesto hereda de su vehículo (T2)
│   ├── item-transport.ts           # T2: el transporte EFECTIVO de un repuesto (withEffectiveTransport: lo del vehículo si viaja con él) — puro, con tests
│   ├── port-options.ts             # T1: las opciones de un selector de puerto (la oferta del flujo + lo guardado que salió de ella) — puro
│   ├── item-format.ts              # cómo se escribe un valor (precio, fecha, opción), igual en las tres pantallas
│   ├── date-input.ts               # dd/mm/aaaa ↔ ISO para las celdas de fecha
│   ├── sheet-grid.ts               # a dónde va el foco con Tab/Enter/flechas en la hoja editable (puro)
│   ├── project-status.ts           # estado derivado del proyecto: conteo por fase, más atrasada, completo, cerrado (§6.8)
│   ├── item-timeline.ts            # buildTimeline: transiciones y notas por fecha, lo más nuevo arriba (puro)
│   ├── vehicle-display.ts          # vivo vs. foto vs. externo (puro)
│   ├── vehicle-arrival.ts          # la fila de part_projects_vehicle_status → VehicleArrival, y cómo se dice (puro, B5)
│   ├── part-vehicle-arrival.sql-parity.test.ts  # B5: marca, regla de la fecha, requisito y política de transporte, por sonda
│   ├── item-documents.ts           # B6: la regla de documentos (espejo de la base), «PDF · 2 a 4», validar un archivo, el nombre del objeto (puro); E2: ProjectWait y waitsForNextPhases
│   ├── item-waits.sql-parity.test.ts # E2: el espejo de la espera a su vehículo contra lo que la base dejó mover
│   ├── part-item-documents.sql-parity.test.ts  # B6: la paridad con vehículos, la tabla, el refcount y la clave, por sonda
│   ├── part-storage.sql-parity.test.ts         # B6: la matriz de storage por prefijo, por sonda
│   ├── batch-move.ts               # el resultado del lote ítem por ítem y el PT409 (puro)
│   ├── sheet-keys.ts               # teclado de la hoja de pedidos (puro)
│   ├── parts-catalogs.ts           # PARTS_CATALOGS: clave, tabla, título y descripción de cada catálogo
│   ├── parts-catalogs.sql-parity.test.ts  # lista TS = lista cerrada de la base; gates de RPC y RLS
│   ├── catalog-entries.ts          # splitEntries / swapNeighborId / countLoadedCatalogs (puros, con tests)
│   └── parts-nav.ts                # PARTS_NAV ('Trabajo', 'Configuración'), isPartsNavActive, visiblePartsNav
├── quote/
│   └── lib/                        # B10: el motor del cotizador, PURO (sin I/O ni React) y sin tocar la configuración viva
│       ├── quote-engine.ts         #   resolveLine / computeTotal / suggestLogistics / suggestBox: importado y local, en centavos enteros
│       ├── quote-snapshot.ts       #   parseQuoteSnapshot: lee y valida el config_snapshot que arma create_part_quote
│       ├── quote-lines.ts          #   B10b: DraftLine → LineView (las columnas de la planilla), totales por bloque, validación y lo que se guarda (resolveForSave)
│       ├── quote-config-snapshot.ts  # B10b: la foto «viva» por moneda para armar una cotización nueva (la misma regla que create_part_quote)
│       ├── quote-reference.ts      #   B10b: la referencia lateral (tramos, tamaños, cajas por tipo) desde la foto
│       ├── quote-vehicle.ts        #   B10b: año, marca, modelo y versión del encabezado (la versión es lo que sobra del nombre)
│       ├── quote-fixtures.ts       #   las filas de la planilla como foto, para los tests (no es un test)
│       ├── *.test.ts               #   las filas reales de las planillas como números, los bordes de los tramos, el redondeo
│       └── part-quotes.sql-parity.test.ts  # B10: la foto no se mueve, aceptar sin duplicar, lo que no se escribe directo, quién lee — por sonda
├── types.ts                        # ActionResult, PartsCatalogEntry/Data, PartsPermissions, PedidoItemRow, ProjectDetail, ProjectItem…
└── components/
    ├── nav/                        # PartsSidebar (escritorio) · PartsMobileNav (cajón < lg) · PartsNavList
    ├── catalogos/                  # CatalogosScreen (dueña del estado) → CatalogCard → CatalogEntryRow/Form
    ├── pedidos/                    # PedidosScreen (dueña de la selección) → PedidosSheet → PedidoGroupHeader/PedidoCell;
    │                               # BatchMoveBar · MoveResultPanel · NewProjectButton/Modal · PedidosFilteredEmpty ·
    │                               # PedidosEmptyState (la guía cuando no hay nada cargado)
    └── proyecto/                   # B4b: ProjectHeader (server) · ProjectStatusPanel (server) · ProjectActionsBar ·
                                    # ProjectWorkspace (dueño del estado y de ?item=) → ItemsSheet → ItemFieldCell
                                    # (TextFieldCell · NumberFieldCell · SelectFieldCell) · StateCell · AddItemRow;
                                    # ItemDrawer → ItemMoveForm · ItemFieldsPanel · AddNoteForm · ItemTimelineList;
                                    # B5: VehicleArrivalCard (la tarjeta «Llegada del vehículo», con la fecha manual de un externo);
                                # B8: ItemStockSection (el stock en el drawer) · StockIndicator (la marca de la hoja)
    └── costos/                     # B7: ProjectCostsSection (la página espera sus datos, sin <Suspense>) → MarginPanel · PurchasesPanel (dueño del estado) → PurchasesSheet →
    │                               # AddPurchaseRow · PaymentsPanel → PaymentsSheet → AddPaymentForm · MoneyTotals
    └── compras/                    # B7: ComprasScreen (server): un bloque por vehículo con su PurchasesPanel y su total por moneda
    └── stock/                      # B8: StockScreen (dueña del modal) → MoveStockModal (reasignar | vender suelto) → PartProjectCombobox
    └── cotizador/                  # B9: PartQuoteConfigGate (deja pasar con configuración, si no muestra) → PartQuoteNotConfigured («Falta configurar el cotizador de repuestos»).
    │                               # B10b: QuoteScreen (dueña del estado) → QuoteHeaderCard · QuoteBlockSheet (uno por bloque, con useSheetGrid) → QuoteLineRow → QuoteTextCell · QuoteNumberCell (XCell) ·
    │                               # QuoteTypeSelect · QuoteSizeSelect · QuoteAddRow; QuoteReferenceAside → QuoteReferenceTables; QuoteAcceptDialog · QuoteCurrencyNotConfigured · QuoteProjectStep ·
    │                               # ProjectQuotesSection (la página espera sus datos) · CotizarRepuestosButton · QuoteStatusBadge
    └── contenedores/               # B8: ContainersScreen (dueña del resultado) → ContainerCard (+ el panel de llegada) · ContainersFilteredEmpty
    └── proyecto/documentos/        # B6: ItemDocumentsPanel (dueño del estado de la subida) → DocumentRequirementRow ·
                                    # DocumentFileRow · DocumentUploadForm; DocumentIndicator (el clip de la hoja)
```

Rutas (en `src/app/(repuestos)/`): `layout.tsx` (el gate), `repuestos/page.tsx`
(la hoja de pedidos), `repuestos/proyectos/[id]/page.tsx` (el detalle de un proyecto,
B4b), `repuestos/compras/page.tsx` (B7, sólo con `parts.cost.read`), `repuestos/contenedores/page.tsx` y `repuestos/stock/page.tsx` (B8) y `repuestos/catalogos/page.tsx`. Y, fuera del group, `api/repuestos/documento-url`
(B6: la URL firmada de un documento, por id).

## Flujo de datos

- `layout.tsx`: `requireProfile()` + `getEffectivePermissions()`; baja los
  **permisos como strings** a la sidebar y al cajón móvil, y cada lista resuelve
  sus grupos con `visiblePartsNav(permisos)`. No se pasan los grupos porque
  llevan el ícono de cada item como componente (`LucideIcon`) y Next no deja
  cruzar eso de Server a Client Component («Functions cannot be passed directly
  to Client Components»): lo encontró el e2e, no los tests de unidad. Monta
  `ProfileProvider` (el historial de «visitado» es por perfil) pero **no** el
  chrome del panel (`Sidebar`, `TopbarApp`, notificaciones, chat): la sección es
  su propia área de trabajo, como logística. El enlace de vuelta al panel vive
  en la sidebar y, en móvil, en el cajón.
- `/repuestos/catalogos`: `getPartsCatalogs(canWrite)` lee las 5 tablas (RLS:
  `parts.project.read`) y, solo si puede escribir, las referencias por valor
  (`get_parts_catalog_reference_counts`). `CatalogosScreen` corre las actions,
  muestra el error **en la tarjeta del catálogo donde ocurrió** y refresca con
  `toast` + `router.refresh()`.
- `/repuestos`: ver «Pedidos». Sin ningún proyecto cargado compone
  `PedidosEmptyState`, que manda a `/repuestos/catalogos` y a
  `/configuracion/flujos?flujo=repuestos` a quien puede, y dice quién lo hace a
  quien no (en vez de un enlace que daría 404).
- `/repuestos/proyectos/[id]`: ver «Detalle de un proyecto». `getProjectDetail(id)` lee
  todo por la RLS de quien mira (un proyecto que no existe o que no se ve es un 404) y
  `getItemTimeline` sólo cuando hay un `?item=` válido de **ese** proyecto.

## Los catálogos (§6.6)

Cinco tablas con la misma forma: `part_conditions` (condición),
`part_transport_modes` (vía), `part_types` (tipo de pieza, para el tamaño de
caja), `part_origin_countries` y `part_document_types` (aparte de
`document_types`, que es el de los vehículos). `id`, `name`, `description`,
`sort_order`, `is_active` y auditoría.

- **Ninguna migración inserta valores.** Los carga el dueño desde la UI, en
  cada ambiente.
- **Nombre único sin distinguir mayúsculas ni espacios** (índice único sobre
  `lower(btrim(name))`). Vacío o repetido da un mensaje legible desde la RPC,
  nunca el `23505` crudo — también cuando dos personas crean a la vez.
- **Desactivar** (`is_active = false`) oculta el valor de los selectores futuros
  sin borrarlo y sin romper lo que ya lo usa. Es reversible.
- **Borrar** sigue el patrón de `delete_document_type`: solo si nada lo
  referencia. La diferencia es que la lista de referencias sale de
  `pg_constraint` (toda FK de una columna hacia la tabla del catálogo, también
  las que cuentan filas con borrado suave), así que cuando `part_items` y
  compañía nazcan, el borrado se frena **solo**. La pantalla esconde «Eliminar»
  donde la base lo rechazaría y dice cuántas referencias hay.
- **Seis RPC genéricas** (`create_/update_/set_..._active/swap_.../delete_parts_catalog_entry`
  y `get_parts_catalog_reference_counts`), parametrizadas por `p_catalog`. La
  clave se resuelve contra una lista cerrada (`_parts_catalog_meta`) antes de
  tocar SQL dinámico; `PARTS_CATALOGS` es su espejo y el test de
  `sql-parity` los compara. Todas piden `parts.catalog.write` y auditan con
  `parts_catalog_created|updated|deleted` (visibles en `/actividad`).
- Además de las RPC hay políticas RLS de escritura por `parts.catalog.write`
  (defensa en profundidad, como `document_types`); una escritura directa pasa
  la RLS pero no deja auditoría — la UI usa siempre las RPC.

## El flujo (B2a la base, B2b la pantalla)

Cada repuesto (no el proyecto) recorrerá un flujo propio de fases (§1.1, §6.8).
Lo que existe hoy:

- **Cuatro tablas, sin ninguna fila** (el dueño carga las fases desde la UI):
  `part_states`, `part_state_transitions` (sin lista de roles propia),
  `part_state_requirements` (documento o dato, con la misma forma que
  `vehicle_state_requirements`) y `part_state_allowed_roles` (§4.3: roles que
  pueden mover un ítem hasta una fase; cualquier rol, también los de sistema).
- **Once RPC `*_part_state*`** con la misma firma y los mismos SQLSTATE que las
  de vehículos (`create/update/reorder/delete_part_state`,
  `add/remove_part_state_transition`, `add/remove_part_state_requirement`,
  `set_part_state_requirement_blocking`/`_shape`, `set_part_state_allowed_roles`),
  todas con `flows.parts.write`. Lo fija
  `configuracion/lib/flow-config-twins.sql-parity.test.ts`.
- **`part_state_allowed_roles` se escribe sólo por RPC**, con dominancia (§4.5),
  sin política de escritura: es el desvío de A7a.
- **Borrar una fase cascadea** transiciones, requisitos y roles concedidos,
  como vehículos (`20261002150000`, B2b): el diálogo cuenta lo que se va y la
  auditoría guarda los conteos. Rechaza la fase inicial y, desde B3a, una fase
  con repuestos parados en ella o con repuestos que la tienen en su historial
  (23514, en ese orden y con el mismo SQLSTATE que `delete_vehicle_state`); las
  FK de `part_items` y del historial hacia `part_states` son `RESTRICT`: un
  repuesto nunca se va con su fase.
- **El catálogo de datos evaluables** (`_part_state_requirement_fields()`, espejo
  `PART_FLOW_FIELDS` en `configuracion/lib/flow-fields.ts`) **nació vacío en B2a
  y B3b lo llenó** junto con su evaluador (`_part_item_field_is_set`): las 14
  claves `item.*` de §2.3 (proveedor, transportista, naviera, taller, bodega EEUU,
  tracking, contenedor, vía, puertos, salida, llegada estimada, llegada a taller y
  precio). La pantalla ya ofrece «Dato». **`project.vehicle_arrived` entró con B5** (la llegada
  del vehículo, ver «La llegada del vehículo (B5)») y **`project.client_paid` entró con B7**
  («El cliente pagó»: existe al menos un pago, ver «Compras y pagos (B7)»): una clave que
  depende de algo que todavía no existe no se ofrece (`docs/DECISIONES.md`, B3b).
- **La pantalla** es la pestaña **Repuestos** de `/configuracion/flujos`
  (`?flujo=repuestos`), de la feature `configuracion`: la misma pantalla que
  vehículos, con la tabla de capacidades por flujo (`FLOW_CAPABILITIES`). Sin
  logística, demora, vitrina, portal ni «cuenta como llegada»; roles sólo por
  fase y sin exención (§4.3), con el aviso «nadie puede mover hasta acá». Entra
  quien tiene `flows.parts.write` (o es dueño/admin, en solo lectura); el
  enlace «Flujo de fases» de la sidebar sólo aparece con esa clave. Los tipos de
  documento que piden las fases se siguen cargando acá, en `/repuestos/catalogos`.

**Una espera a una fase de USA (`kind = 'wait'`) se evalúa desde E2**
(`docs/flujos-por-origen.md` §3.2, §3.3): `part_state_requirements.wait_vehicle_state_id` es
la fase de USA a la que el vehículo del proyecto tiene que haber **llegado** para que el
repuesto entre a esa fase. `change_part_item_state` la evalúa (y el lote
`change_part_items_state`, que la llama por ítem) con la regla común de «llegó»
(`_vehicle_reached_state`: entró alguna vez, está en ella, o está más adelante en una fase no
final; terminar en una final sin pasar por ella **no** es llegar) y rechaza con «Faltan esperas
obligatorias para «X»: Vehículo en «En patio»» —y, si terminó sin llegar, dónde terminó—. **No
aplica** —se cumple sin mirar nada— si el proyecto es externo, de venta suelta, o su vehículo
no se puede leer (papelera o purgado). `part_projects_vehicle_status` (B5) se reescribió sobre
esa misma regla con las mismas columnas y las mismas fechas (el golden de B5 no cambió). La
pantalla pide `part_project_waits` (INVOKER: un lector de repuestos ya lee vehículos) con
`getProjectWaits` (`queries/item-documents.ts`), y el drawer del repuesto
(`ItemDocumentsPanel`) muestra, bajo «Documentos», «Espera para pasar a «X»» con cada una
«Cumplida», «Frena» o «Solo avisa» (`waitsForNextPhases` en `lib/item-documents.ts`; la regla es
de la base, esto sólo la dibuja). `delete_part_state` rechaza (23514) borrar una fase que una
fase de USA espera.

## Proyectos e ítems (B3a: la base)

Un **proyecto** es un vehículo para el que se compran repuestos; un **ítem** es
un repuesto (una fila del Excel) y **es el ítem el que recorre el flujo**, no el
proyecto (§6.8). Lo que existe hoy es la base de datos; no hay queries, actions
ni pantallas (B4).

- **Cuatro tablas, sin ninguna fila**: `part_projects`, `part_items`,
  `part_item_state_history` y `part_item_notes` (borrado suave). Migración
  `20261002190000`; el verbo `part_project_deleted` va en `20261002180000`.
- **RLS por clave** (§6.7): leer con `parts.project.read`, escribir con
  `parts.project.write`. Toda política es `TO authenticated`; `anon` no tiene
  ningún privilegio. **Ninguna de las cuatro tiene DELETE directo**, y el
  historial no tiene escritura alguna.
- **El cliente es un dato propio** (decisión #1, respondida por el dueño):
  `client_name` (obligatorio) y `client_phone` (opcional) viven en el proyecto;
  `lead_id` es un vínculo opcional (`ON DELETE SET NULL`). **Quién ve
  `client_phone`: cualquiera con `parts.project.read`** — hoy owner y admin, y
  cualquier rol aditivo que reciba la clave. La protección de teléfono por asesor
  de `leads` no se aplica a este dato. El lead vinculado se muestra **por la RLS
  de leads**: quien no lo ve, ve los datos propios; ninguna función de repuestos
  lee `leads` (lo mide la sonda).
- **Ningún costo en `part_items`** (§6.2): `price` es el precio **al cliente** (el total de la
  línea, con su `price_currency` desde B7). Los costos viven en `part_purchases` y
  `part_project_payments` (B7, «Compras y pagos»), con su propia política.
- **`parts.item.advance` no es decorativa**: `current_state_id`, `project_id` y
  `created_by` **no se pueden actualizar directo** (UPDATE por columna, el patrón
  de `tasks`), el alta sólo entra a una fase **inicial y activa** (política de
  INSERT) y el historial no se escribe por la API. La única puerta para mover de
  fase son las RPC de B3b (abajo). Consecuencia: **una columna nueva de `part_items` no es
  editable hasta que se le da su `GRANT UPDATE`**; el test nombra las que faltan.
- **Un proyecto por vehículo, con mensaje legible**: un trigger `SECURITY DEFINER`
  (`trg_part_projects_vehicle_unique`) da «Ese vehículo ya tiene un proyecto de
  repuestos…» (23505) sin decir cuál es; el índice único parcial es el respaldo
  ante dos altas simultáneas.
- **Borrar un proyecto: `delete_part_project`** (`parts.project.write`). Con
  repuestos rechaza con un mensaje legible (23514); la FK `part_items.project_id`
  es `RESTRICT` y es el respaldo, y la función traduce también el 23503 de los
  hijos futuros (compras, pagos, cotizaciones). Cerrar (`closed_at`) archiva.
- **Papelera (§7)**: `part_projects.vehicle_id` es `SET NULL` y está clasificada
  `queda` en `TRASH_FOREIGN_KEYS`. Un vehículo en la papelera **no esconde su
  proyecto**, que conserva la foto (`vehicle_label`, `vin`); restaurar no toca
  nada y al purgarlo `vehicle_id` pasa a `NULL`. `trash-readers.ts` no cambió:
  ninguna función nueva nombra una tabla de la papelera.
  **Aviso (B11)**: mandar a la papelera un vehículo con repuestos «en curso» (un ítem
  en una fase no final y fuera de stock; derivado, sin bandera) levanta la advertencia
  `repuestos_en_curso` en `_trash_preview`. El asesor no puede mandarlo (su mensaje
  nombra los repuestos), owner y admin sí, confirmando, y el borrado por lotes lo
  excluye y lo dice. Por rol y no por clave; no se mira `closed_at`. Las dos funciones
  son `DEFINER`: el mensaje del asesor trae descripción y fase de los repuestos sin que
  tenga `parts.project.read`. Detalle en `docs/papelera-vehiculos.md` §7.
- **RPC de contactos (§3.4)**: `parts_contact_options(p_purpose)` y
  `parts_contact_names(p_ids)`, gate `parts.project.read` (sin ella, 42501).
  Devuelven **sólo `id` y nombre** de empresas compartidas (nunca teléfono, email
  ni notas); `names` se acota a los ids de la página y a empresas que algún
  repuesto usa, y sigue nombrando una empresa que pasó a privada.
- **Transporte del repuesto (T1, §5.2 de `docs/flujos-por-origen.md`)**: los selectores
  de puerto de origen, puerto de destino y naviera del drawer salen de **la oferta del
  flujo de Repuestos** (`flow_transport_options('parts')`, con `parts.project.write`;
  la de USA si la comparte), no de `ports` entero ni de `parts_contact_options('naviera')`.
  `ItemOptionsSource` pasó de `'ports'` a `'originPorts'` y `'destinationPorts'`. Sin oferta
  configurada se ofrece lo de siempre **menos los puertos no disponibles**. **Lo guardado
  que salió de la oferta se re-agrega** (`portSelectOptions` en `lib/port-options.ts`; la
  naviera, por `parts_contact_names`): guardar sin tocar la celda no la pisa. Quien sólo
  lee no tiene selectores que alimentar, y lo guardado se nombra igual. El resto de los
  propósitos (proveedor, bodega, courier, taller) siguen en `parts_contact_options`.
- **Viajar juntos (T2, §5.4 de `docs/flujos-por-origen.md`)**: un repuesto de un proyecto con
  vehículo USA puede **viajar con él**: usa el transporte del vehículo —naviera, puerto de
  origen, puerto de destino, contenedor, salida y llegada estimada— y **lo lee, no lo copia**.
  `part_items.transport_follows` (`own | vehicle`, `own` por defecto, sin backfill); un CHECK
  exige que con `vehicle` las seis columnas propias estén **vacías** (hay una sola fuente); la vía,
  el transportista, el tracking y la bodega siguen siendo del repuesto (el tramo hasta el puerto es
  suyo). Un trigger (`enforce_part_item_transport_follows`) hace las transiciones, para que no
  dependan de quién escribe: **pasar a `vehicle`** exige un proyecto con vehículo («Este proyecto
  no tiene vehículo con el que viajar»: externo o venta suelta, `23514`) y vacía las seis columnas;
  **separarlo** (volver a `own`) copia el transporte vigente del vehículo como punto de partida;
  y **mover el repuesto a otro proyecto** (otro vehículo, o la venta suelta del stock: cada vehículo
  tiene un solo proyecto) lo separa con la misma copia.
  **El transporte efectivo** es la vista `part_item_transport` (`security_invoker`): por repuesto, las
  seis columnas resueltas y `source` (`own | usa | missing`; `china` llega con C6). `missing` = viaja
  con el vehículo y no hay de dónde leer: vínculo purgado, vehículo en la papelera, sin transporte
  cargado, o quien lee no lo puede ver. **El filtro de la papelera está escrito en la vista**: el
  evaluador de requisitos corre como postgres y una vista `security_invoker` no pasa por la RLS, así
  que la política RESTRICTIVE de `vehicle_transport` no lo protegería. Para leer el transporte del
  vehículo hace falta permiso: la política aditiva de B5 («leer desde repuestos»).
  **La leen todos los lectores de transporte del repuesto**: el evaluador `_part_item_field_is_set`
  (las seis claves `item.*`: un requisito `item.container_number` se cumple con el contenedor
  heredado), `part_container_groups` (un repuesto que viaja aparece en el contenedor del vehículo y
  sigue su llegada estimada), `parts_contact_names` (nombra la naviera heredada), y en TypeScript
  `project-detail.ts` (`readEffectiveTransport` + `withEffectiveTransport`), `containers.ts` y
  `pedidos.ts`/`lib/pedidos-filters.ts` (el contenedor, la salida y la llegada de la hoja y de sus
  filtros). Una **relación computada** `part_items → part_item_transport` (la función
  `part_item_transport(part_items)`) deja pedir y filtrar, del MISMO repuesto, sus datos y su
  transporte efectivo en una sola lectura (PostgREST no sigue una vista desde `part_items`).
  **En la pantalla**: el interruptor «Viaja con el vehículo» (`travels-with-vehicle.tsx`) abre el
  grupo «Transporte» del drawer; encendido, esas seis celdas se ven de sólo lectura con lo del
  vehículo (en el drawer y en la hoja), y `updatePartItemField` traduce el `23514` del CHECK a «Este
  repuesto viaja con su vehículo… separalo». `setPartItemTransportFollows` sólo escribe la columna.
- Lo que **no** está: `create_parts_contact`; ningún DELETE directo de ítems, notas o
  historial. Desde B4b un ítem **sin historial** se borra por `delete_part_item` (la única
  puerta); las notas se borran suavemente y el historial no se borra (el importador de B13 se descartó:
  los proyectos se cargan a mano, `docs/repuestos-y-flujos.md` §14 #3).
- **`deletePort` y la ficha de una empresa cuentan `part_items`** (desde B3b): las
  FK a puertos y empresas son `SET NULL`, como las de `vehicle_transport`, así
  que borrar sin avisar deja repuestos sin su puerto o su proveedor. Lo cuenta la
  RLS de `part_items`: quien no tenga `parts.project.read` ve 0 (el borrado nunca
  se frena, sólo se avisa).

## Mover un repuesto de fase (B3b)

El ítem recorre el flujo (§6.8). Dos RPC, ambas con `parts.item.advance`
(42501 sin ella), `SECURITY DEFINER`, y **la única puerta** de
`part_items.current_state_id` y del historial (migración `20261002210000`; el
verbo `part_item_state_changed` va en `20261002200000`):

- **`change_part_item_state(p_item_id, p_to_state_id, p_note, p_expected_state_id)`**
  mueve **un** ítem. La secuencia es la de `change_vehicle_state` (§2.2): sesión y
  bloqueo → la clave (42501) → el ítem `FOR UPDATE` → `p_expected_state_id` contra
  la fase actual (**PT409**) → destino existente y activo → transición actual →
  destino → roles de la fase → requisitos bloqueantes → `UPDATE` + historial con
  la nota + auditoría, **todo en una transacción**. Los mensajes de destino
  inexistente, inactivo, transición inexistente y requisitos son **los de
  vehículos, con las mismas palabras y en el mismo orden** (lo compara
  `lib/part-item-state-twins.sql-parity.test.ts`).
- **`change_part_items_state(p_item_ids, p_to_state_id, p_note, p_expected_state_ids)`**
  mueve **varios** a una misma fase y devuelve **una fila por ítem, en el orden de
  entrada**: `(item_id, ok, error_code, reason)` con el SQLSTATE y el mensaje.
  Cada ítem corre en su propio sub-bloque (savepoint) llamando a la RPC de arriba:
  es **atómico por sí mismo** y los que fallan no frenan a los demás. Los fallos
  de llamada (sin la clave, lista de esperadas de otra longitud) sí son una
  excepción. `p_expected_state_ids` es **paralelo** a los ítems (cada uno puede
  estar en una fase distinta).
- **Roles de la fase (§4.3)**: sin filas en `part_state_allowed_roles` = cualquiera
  con la clave; con filas = además uno de esos roles, **sin exención por dueño ni
  admin** (los roles reales de `auth.uid()`, también los de sistema). Es **42501**,
  no el P0001 de vehículos: es una falta de permiso.
- **Dos movimientos simultáneos del mismo ítem**: el candado de fila los
  serializa; el segundo relee el ítem ya movido y, si traía `p_expected_state_id`,
  da **PT409** — nunca un segundo historial. Sin fase esperada no hay chequeo
  optimista y la segunda se evalúa contra la fase nueva. Lo prueban dos
  conexiones de verdad (`e2e/repuestos-movimiento.spec.ts`), no la sonda.
- **El conflicto es `PT409`, no `40001`.** PostgREST reintenta toda transacción que
  termina en `40001` y un valor esperado viejo no se resuelve reintentando: la
  petición colgaba 60 s —«The upstream server is timing out»— y el mensaje nunca
  llegaba (medido en B3b, también con `update_part_state` de B2a y con las RPC de
  vehículos). Desde `20261002220000` el conflicto sale como `PT409`, que PostgREST
  devuelve como **HTTP 409 en milisegundos**, con el mensaje intacto. Se puede
  llamar `change_part_item_state` por `supabase.rpc()` y reconocer el conflicto con
  `isConflictError`/`conflictFlag` de `@/lib/db-conflict` (no leyendo la redacción);
  el lote, además, lo devuelve como dato (`error_code = 'PT409'`) sin levantarlo.
  Contrato y mediciones: `docs/repuestos-y-flujos.md` §1.1 y `docs/DECISIONES.md`,
  «Conflictos de edición concurrente».
- **Requisitos**: un requisito de **dato** bloquea hasta que `_part_item_field_is_set`
  lo ve cargado (no nulo; un texto en blanco no cuenta; un precio en 0 sí). Un
  requisito de **documento** se cumple con la cuenta de archivos aprobados, vivos y de
  formato admitido entre `min_files` y `max_files` (desde B6; antes de B6 esta rama
  «no se cumplía nunca» y decía `Factura (0 de 1)`). Ver «Documentos de un repuesto (B6)».
- **La papelera no interviene**: ninguna de las tres funciones lee vehículos, así
  que un vehículo en la papelera no esconde el proyecto ni impide mover sus ítems
  (lo mide la sonda con las RPC reales de la papelera).
- Sin notificación ni bandeja al mover (§13: fuera de alcance).

## Pedidos (`/repuestos`, B4a)

La hoja principal: **una página de vehículos con todos sus repuestos**, como el
Excel. Lo que tiene que reconocer quien hoy trabaja en la hoja de cálculo.

- **Filas y columnas.** Cada repuesto es una fila; cada vehículo, una **fila
  separadora** (vehículo con su lote y VIN, cliente con su teléfono, la marca «Cerrado»
  si se archivó y cuántos repuestos trae); el nombre del vehículo abre su proyecto. Las
  columnas salen de `PEDIDOS_COLUMNS` **en el orden real de la hoja de Excel** (lo
  confirmó quien la trabaja, B4b): Repuesto, Precio, Tracking, Estado, Fecha pedido,
  Taller destino, Bodega EEUU, Proveedor, Vía de transporte, N° contenedor, Fecha salida,
  Llegada estimada, Llegada a taller, Vencimiento AP, Orden de origen, Observaciones. El
  cliente, el celular, el vehículo y el VIN van en la fila separadora, **con la llegada del
  vehículo** (B5: «Llegó 12/09/2026», «Pasó, sin fecha registrada» o «Aún no llegó» con la
  estimada). **El tipo de pieza, la condición, la cantidad, el transportista,
  la naviera, los puertos y el país de origen no son columnas**: viven en el drawer del
  repuesto (donde se editan). B4a había inferido otro orden —con esas columnas— de §6.2
  porque el Excel no está en el repo; B4b lo reemplazó. El orden se cambia **sólo** en
  `pedidos-columns.ts`, y el e2e lo fija con la lista literal. La celda del repuesto es un
  enlace a su drawer en el detalle del proyecto (`?item=`), con `returnTo` (la URL de esta
  pantalla, filtros incluidos). Ningún costo (`price` es el precio al cliente; los costos
  son B7) y ninguna mención a embarques ni declaraciones.
- **Se pagina por vehículo, no por repuesto** (`PEDIDOS_PAGE_SIZE` = 25): un bloque
  nunca queda partido entre dos páginas. `getPedidosData` hace dos consultas y la
  segunda va **acotada a los ids de la primera** (CLAUDE.md, «Acotar una query de
  seguimiento…»): (1) los proyectos de la página, con un `part_items!inner` si hay
  filtros de repuesto —un vehículo entra sólo si tiene algún repuesto que los
  cumple—; sin filtros de repuesto el join es izquierdo y un proyecto recién creado,
  **sin repuestos todavía**, aparece igual; (2) los repuestos de **esos** proyectos
  con las mismas condiciones (la lista `ItemCondition` es una sola para las dos
  consultas, así que el conteo y las filas no discrepan). Después se resuelven
  nombres, todos acotados a la página: empresas por `parts_contact_names` (sólo id y
  nombre), puertos, catálogos y los vehículos vivos. Un error de la API **no** se
  disfraza de «no hay nada»: lo recoge `error.tsx`. Si la API devuelve tantas filas
  como su tope (1000), la página avisa que puede faltar alguna.
- **Filtros en la URL** (nuqs + `FilterShell`, `shallow: false`; `useFilterMemory`
  recuerda la última selección sólo si se entra sin query): **cliente** y **VIN**
  (las dos macros del Excel; son de **texto**, «contiene», sobre los datos propios
  del proyecto —con cientos de clientes y de VIN una lista de checkboxes no se
  recorre—), **fase**, **taller**, **proveedor**, **transportista**, **vía**,
  **contenedor** y cuatro rangos de **fechas** (pedido, salida, llegada estimada,
  llegada al taller), más el buscador (descripción, tracking, orden de origen) y, desde
  B5, **«Incluir cerrados»** (`?cerrados=1`): **los proyectos cerrados se ocultan por
  defecto** (`closed_at is null`) y vuelven con ese filtro; es un filtro del proyecto, no
  del repuesto (no cuenta como `hasItemFilters`). Todo valor de la URL se **valida** antes de tocar una query (`lib/pedidos-filters.ts`):
  las listas sólo conservan uuids, las fechas tienen que existir en el calendario, los
  textos se acotan y sus comodines `% _ * \` se toman literales. Para esto el panel
  compartido ganó un tipo de campo **`text`** (`ui/filters`, aditivo): se confirma al
  salir del campo o con Enter, como el rango.
- **Un filtro que no devuelve nada** muestra «Ningún repuesto coincide con estos
  filtros» y **Quitar filtros** (`PedidosFilteredEmpty`, que borra los params por
  nuqs; **no** es un `<Link href="/repuestos">`: sin query, `useFilterMemory`
  restauraría el filtro que se quería quitar; con los cerrados ocultos lo dice, porque puede
  ser la causa). Tres vacíos distintos: **nada
  cargado** (la guía de arranque), **el filtro no dejó nada** (quitar filtros) y un
  **proyecto sin repuestos** (su bloque se dibuja). Una página más allá del final
  vuelve a la primera.
- **El vehículo: vivo mientras se pueda leer, la foto cuando no** (§6.1, §7;
  `lib/vehicle-display.ts`). Se lee `vehicles` **por la RLS de quien mira**: uno en la
  papelera —o que esa persona no puede ver— no vuelve, y el proyecto se muestra con su
  foto (`vehicle_label`, `vin`) y la marca «Vehículo no disponible». **No se esconde**.
- **Mover de fase por lote** (sólo con `parts.item.advance`; sin ella la hoja no
  dibuja checkboxes ni barra). Se selecciona con checkboxes (por fila, por vehículo o
  toda la página) o con el teclado; la barra pide la **fase destino** (todas las
  activas: cuáles son alcanzables lo decide la base ítem por ítem) y una **nota** para
  el historial. `moveItemsToState` llama a `change_part_items_state` mandando, para
  cada repuesto, **la fase en la que la persona lo vio** (`p_expected_state_ids`: el
  bloqueo optimista). El panel de resultado muestra **ítem por ítem** cuáles se
  movieron y **por qué no los demás** —sin transición, falta un requisito, un rol que
  no alcanza…—, con el motivo de la base; el conflicto **PT409** («alguien lo movió
  antes que vos») se dice con su propio texto y ofrece recargar la hoja (se reconoce
  por el código, `@/lib/db-conflict`, no por la redacción). Los que se movieron salen
  de la selección y los que no se quedan para reintentar.
- **Teclado** (`lib/sheet-keys.ts`): cada repuesto es una fila enfocable con un solo
  punto de tabulación (`tabindex` itinerante); ↑ ↓ Inicio Fin Re Pág Av Pág se mueven
  entre repuestos —se saltan las filas separadoras, sin dar la vuelta en los bordes—,
  **Espacio** selecciona y **Esc** limpia la selección. Los checkboxes quedan fuera
  del orden de tabulación: el foco vive en la fila.
- **Densidad y tokens.** Una `<table>` propia y no `DataTable`/`TableCell` (que fijan
  `px-4 py-3`, el aire de un listado, y no pueden intercalar filas separadoras); el
  lenguaje visual es el de las tablas de logística (`docs/rediseno/TOKENS.md`: cabecera
  `paper-soft` en mayúsculas chicas, divisores `line/60`, `tabular` en los números,
  `-ink` en el texto de color). La primera columna y el checkbox quedan fijos
  (`sticky`) al desplazar de lado.
- **A 390 px la hoja se desplaza dentro de su contenedor, nunca la página**
  (`overflow-x-auto` en el contenedor y `min-w-0` hasta la raíz del layout; lo mide el
  e2e).

### Alta de proyecto

El botón **Nuevo proyecto** (sólo con `parts.project.write`) abre un modal:

- **Vehículo**: del inventario (`VehicleCombobox`) o **externo** (etiqueta
  obligatoria + VIN opcional). Del inventario se lee el vehículo **por la RLS de quien
  crea** (uno en la papelera o que no ve no vuelve) y se copia su foto
  (`vehicle_label` = «nombre · lote», `vin`) al proyecto. Un vehículo que ya tiene
  proyecto da el mensaje legible del trigger de B3a, también si dos altas chocan con el
  índice único.
- **Cliente**: dato propio —nombre obligatorio, teléfono opcional—. Elegir un lead
  rellena el nombre si está vacío; **no** copia el teléfono (la protección de teléfono de
  leads manda).
- **Lead** opcional. **El selector sólo ofrece los que la persona ve**
  (`LeadCombobox` → `searchLeads`, que lee `leads_safe` con su RLS) **y la base lo
  vuelve a exigir** (migración `20261002230000`): `trg_part_projects_lead_visible`,
  `SECURITY INVOKER`, consulta `leads` con la identidad de quien escribe, así que manda
  la RLS de leads y no una copia de ella. «No existe» y «existe pero no lo ves» dan el
  **mismo SQLSTATE (42501) y el mismo mensaje** —«No podés vincular ese lead: no existe
  o no tenés acceso a él.»—, así que la acción no es un oráculo de existencia (sin el
  trigger, la FK sí lo era: `23503` contra «entró»; lo mide `verify:leaks` F13). Sólo
  mira cuando `lead_id` cambia: quien no ve el lead que otro vinculó puede igual editar
  el teléfono o las notas; quitar el vínculo siempre se puede.
- **No cubre `vehicle_id`**: la misma pregunta («¿puede quien escribe ver ese
  vehículo?») no se hace en la base; la acción lo lee por RLS, pero quien llame a la API
  directo con un `vehicle_id` ajeno no es rechazado por un trigger. Anotado en
  `docs/DECISIONES.md` (B4a).

### Conteos por fase en `/configuracion/flujos`

La pestaña Repuestos muestra cuántos repuestos hay en cada fase (y en cuántos aparece
en el historial, lo que frena el borrado). Salen de **`part_flow_counts()`**
(`20261002240000`), una RPC `SECURITY DEFINER` de **agregados** (ningún id de repuesto,
ningún dato de cliente) con gate `flows.parts.write` **o** `parts.project.read`: un
`count` por la RLS de `part_items` le daría **ceros falsos** a quien abre la pestaña con
sólo `flows.parts.write` (un caso probado), y «no hay ningún repuesto acá» sobre una
fase que sí tiene es peor que no mostrar el número.

## Detalle de un proyecto (`/repuestos/proyectos/[id]`, B4b)

El vehículo-proyecto: su cabecera, su estado, **la hoja de sus repuestos editable como el
Excel** y el drawer de cada repuesto. La sección «Cotizaciones» (B10b) va debajo de la hoja,
con `parts.quote.write` o `parts.cost.read`. La llegada del vehículo (B5) es la tarjeta de
abajo de la cabecera, y los documentos (B6) van en el drawer de cada repuesto, con un indicador
en la hoja.

- **Cabecera** (`ProjectHeader`, Server Component). El **vehículo vinculado** con sus datos
  de hoy mientras se pueda leer (por la RLS de quien mira, y sin los de la papelera) y un
  enlace a su ficha; si está en la papelera o se purgó, **la foto** copiada al proyecto con
  «Vehículo no disponible»; un **externo**, su etiqueta y su VIN como dato. Si la foto ya no
  coincide con el vehículo vivo se avisa, y **«Actualizar datos del vehículo»**
  (`refreshPartProjectVehicle`, sólo con `parts.project.write`) la vuelve a copiar —se lee el
  vehículo por la RLS de quien actúa; sin vehículo legible el botón está deshabilitado y dice
  por qué—. El **cliente** son sus datos propios (nombre, celular); el **lead** vinculado
  sólo se nombra y se enlaza si quien mira lo ve (`leads_safe` por su RLS): si no, se dice
  que hay uno al que no tiene acceso, sin revelar cuál.
- **Estado derivado** (§6.8, `lib/project-status.ts`, `ProjectStatusPanel`): cuántos repuestos
  hay en cada fase, la **fase más atrasada** (la primera del flujo con un repuesto que no
  está en una fase final), **«Completo»** (hay repuestos y todos están en una fase final) y
  **«Cerrado»** (`closed_at`). Cerrar archiva —pide confirmación— y se puede reabrir; el
  proyecto cerrado **se oculta de `/repuestos` por defecto** (B5) y vuelve, con su marca,
  con el filtro «Incluir cerrados» (`?cerrados=1`). Cerrar no es lo mismo que completo.
- **La hoja** (`ItemsSheet`) tiene **las mismas columnas y en el mismo orden que la de
  `/repuestos`** (`PEDIDOS_COLUMNS`, una sola lista) y se edita **celda por celda**:
  Enter, F2 o un clic abren una celda; teclear un carácter también (texto, fecha y número);
  **Tab** pasa a la de al lado, **Enter** baja por la columna, las flechas se mueven
  (`lib/sheet-grid.ts`, con tests); **Esc** cancela; **se guarda al salir de la celda**
  y **una sola vez** (el Enter y el blur que le sigue no duplican el guardado: lo fija
  `text-field-cell.test.tsx`, probado mutando la guarda). Las fechas se teclean
  `dd/mm/aaaa` (`lib/date-input.ts`): una `<input type="date">` parte la fecha en
  segmentos que Tab recorre uno a uno y rompería el avance. Los **números** son el núcleo
  de `XCell` (`src/components/ui/x-cell.tsx`, el de los cotizadores) en su modo de hoja
  (`compact`, `empty`, `onClear`, `formatDisplay`, `typeToEdit`: props nuevas y opcionales,
  los cotizadores no cambian): el precio vacío se ve `—`, no `0`, y borrar el número lo deja
  sin valor. Los **selectores** salen de los catálogos propios, de los puertos y de los
  contactos por propósito (`parts_contact_options`: proveedor = `proveedor_repuestos`, bodega
  EEUU = `bodega_eeuu`, transportista = `courier`, naviera = `naviera`, taller = `taller`); una
  opción que un repuesto usa y que ya no está (catálogo inactivo, empresa fuera de la
  categoría) se sigue mostrando con su nombre (`parts_contact_names`, acotada a esos ids).
  **Un valor inválido** (una fecha que no existe, una cantidad de 0) **avisa y no guarda**;
  **si la action falla** (el repuesto ya no existe, sin permiso) avisa y la celda vuelve a lo
  que decía.
- **Guardar es optimista y gana la última.** `updatePartItemField` es un `UPDATE` de **esa
  columna** sin versión: se ve el valor al instante (`useOptimistic`) y, si falla, vuelve con
  un aviso. **No hay bloqueo**: si dos personas editan la misma celda queda el valor de quien
  guardó último, y la otra lo ve **al recargar** (la hoja no avisa en vivo; lo prueba el
  e2e con dos contextos). Dos personas que editan celdas **distintas** del mismo repuesto no
  se pisan (cada guardado toca una sola columna). Se vuelve a validar en el servidor con la
  misma `coerceItemFieldValue` que usa el cliente. **Un repuesto en una fase final sigue
  editable en sus datos**: la fase decide qué se puede mover, no qué se puede corregir.
- **La fase no es una celda que se edite.** `StateCell` ofrece las fases a las que hay una
  transición desde la actual y llama a `change_part_item_state` mandando la fase en que se vio
  el repuesto (`p_expected_state_id`); la base decide transición, roles y requisitos, y si
  rechaza, **el motivo queda a la vista** (`role="alert"` sobre la hoja, o dentro del drawer:
  «Faltan datos obligatorios…», «Falta: Naviera»…). Otra persona lo movió antes → `PT409`
  («cambió… recargá»), por el código y no por la redacción. Sin `parts.item.advance` la fase es
  sólo texto.
- **Una fila nueva al final** (`AddItemRow`): escribir la descripción y **Enter** crea el
  repuesto y deja el foco para el siguiente (tres repuestos = tres Enter; los altas se
  encolan y el campo nunca se bloquea). **Entra en la fase inicial** (§6.8): con una sola fase
  inicial activa no hay nada que elegir; **con más de una, el alta pide elegir** (y la action
  lo exige); sin ninguna, se explica y no se puede agregar.
- **El drawer** (`ItemDrawer`, `?item=` con nuqs, `shallow: false`): la **fase** con su
  formulario de mover **con nota**, **todos los campos** del repuesto agrupados —incluidos los
  que la hoja no muestra— con las mismas celdas (variante `field`), y **una sola línea de
  tiempo** (§6.3, `lib/item-timeline.ts`): los cambios de fase con su nota, las notas sueltas y
  el alta, por fecha, lo más nuevo arriba. **Abre al instante** con los datos de la hoja (sólo
  la línea de tiempo espera al servidor). Abrirlo anota una entrada en el historial del
  navegador (Atrás lo cierra); cerrarlo la reemplaza. **Esc cierra la celda abierta, no el
  drawer**; otro Esc, ya sin celda, lo cierra. Ocupa la pantalla en un teléfono.
- **Notas** (`addPartItemNote`, `deletePartItemNote`): se agregan **con su propia fecha**
  (`happened_on`; así se cargan los comentarios del Excel; sin fecha vale hoy en la hora de
  Bolivia y una futura se rechaza) y se borran **suavemente** (`deleted_at`) **sólo si sos el
  autor**: el botón sólo aparece en las propias, la action filtra por autor y **la base lo
  vuelve a exigir** (`trg_part_item_notes_author`, 42501: llamar a la API con la nota de otra
  persona tampoco la borra; no mira `created_by`, para no frenar el `ON DELETE SET NULL` de un
  perfil borrado).
- **Borrar un repuesto** (`delete_part_item`, migración `20261002260000`): **sólo si no dejó
  historial**. Cualquier fila de `part_item_state_history` o de `part_item_notes` (también una
  nota ya borrada: retirar una nota es un hecho) lo rechaza con un 23514 y la cuenta
  —«ya tiene historial (1 movimiento(s) de fase, 0 nota(s)). Movelo a una fase final»—; con
  historial no se borra, se mueve a una fase final. Es la única puerta (`part_items` no tiene
  DELETE directo), bloquea la fila antes de contar (serializa con `change_part_item_state`),
  audita `part_item_deleted` y traduce el 23503 de los hijos futuros (documentos, compras). La
  decisión —contra un borrado suave— está en `docs/DECISIONES.md` (B4b).
- **`returnTo`** (`@/lib/return-to`). La hoja de pedidos enlaza al proyecto y a cada repuesto
  con su propia URL como `?returnTo=` (filtros y página incluidos). **«Volver» en la ficha**
  lleva ahí (un `Link`, no `router.back()`: el historial tiene pasos del drawer); sin
  `returnTo`, a `/repuestos`. **Desde el drawer**: si era la entrada (se llegó con `?item=`
  desde la hoja) ofrece «Volver» a esa URL con los filtros intactos; si se abrió dentro de la
  ficha no lo ofrece, cerrarlo deja la ficha y el `returnTo` sigue en la URL. Un `returnTo` que
  sale del sitio se ignora (`sanitizeReturnTo`).
- **Permisos.** Sin `parts.project.write` **todo es de sólo lectura**: ni acciones del
  proyecto, ni fila de agregar, ni celdas que se abran; el drawer abre y muestra los valores,
  sin notas ni borrar. Sin `parts.item.advance` **no se mueve**: la fase de la hoja es texto y
  el drawer lo dice. Son claves independientes (quien sólo avanza mueve sin editar).
- **A 390 px la tabla se desplaza dentro de su contenedor, nunca la página**, y el drawer
  ocupa la pantalla (lo mide el e2e).

## La llegada del vehículo (B5)

§8 de `docs/repuestos-y-flujos.md`. Una fase del **flujo de vehículos** se marca como
«cuenta como llegada del vehículo para repuestos» (`vehicle_states.counts_as_parts_arrival`,
la casilla del inspector de `/configuracion/flujos`; a lo sumo **una**: marcar otra desmarca la
anterior en la misma transacción y se audita). De ahí sale la llegada de cada proyecto.

- **La regla es una sola y vive en la base**: `part_projects_vehicle_status(p_project_ids)`,
  `SECURITY INVOKER`, acotada a los ids de la página (`queries/vehicle-arrival.ts`). La
  hoja (`/repuestos`, fila separadora), la tarjeta del proyecto y el requisito
  `project.vehicle_arrived` la usan igual.
  - **Vehículo vinculado y legible** (existe y no está en la papelera): la fecha es la
    **primera entrada del historial a esa fase exacta** (`vehicle_state_history.to_state_id`),
    en el día de Bolivia. Nunca «esa o una posterior por `sort_order`»: reordenar fases no
    mueve la fecha. Sin esa entrada pero con el vehículo ya en la fase, o más adelante
    (`sort_order` mayor) **en una fase que no es final**: **«pasó, sin fecha registrada»**.
  - **Terminó sin llegar**: en una fase **final** (Subasta perdida, Cancelado) sin haber pisado
    nunca la de llegada, el estado es `ended` y se lee **«No llegó (terminó en X)»**; no cumple
    el requisito. Se decide por `is_final` y **antes** del orden (no importa si la final queda
    antes o después de la de llegada). Si pasó por la fase de llegada y después terminó en una
    final, llegó: manda la fecha. El esquema no distingue una final que es entrega (Entregado)
    de una que no: un vehículo entregado que se saltó la fase de llegada también se lee «no
    llegó» (falla del lado seguro; ver `docs/DECISIONES.md`, corrección de B5).
  - **La estimada** es `vehicle_transport.eta`, la fila que quien trabaja repuestos lee por la
    política aditiva `vehicle_transport: leer desde repuestos` (con `parts.project.read` **y** un
    proyecto que vincule ese vehículo; nunca escribe, nunca la papelera).
  - **Externo, purgado o ilegible (papelera)**: la fecha manual `part_projects.vehicle_arrived_on`,
    que se carga desde la tarjeta con `parts.project.write` (`setPartProjectArrivalDate`, que
    rechaza guardarla para un vehículo legible: nada la leería). La del historial se ignora.
  - **Sin fase marcada**: «Sin fase de llegada marcada», con la estimada si hay.
- **El requisito `project.vehicle_arrived`** («Llegó el vehículo») está en el catálogo de datos
  del flujo de repuestos: una fase puede pedirlo y bloquea hasta la llegada. Se cumple con fecha
  del historial, con «pasó, sin fecha» y con la fecha manual; **no** con «no llegó (terminó en
  X)», ni con el historial de un
  vehículo en la papelera. El evaluador corre como `postgres` dentro de `change_part_item_state`,
  por eso el filtro de la papelera está **escrito en el cuerpo** de la función y no se delega en
  la RLS.
- **Dónde se ve**: la fila separadora de `/repuestos` y la tarjeta «Llegada del vehículo» del
  proyecto (`VehicleArrivalCard`). La hoja del proyecto **no lleva una columna** «Llegada»: es un
  dato del proyecto, no de cada repuesto, y `PEDIDOS_COLUMNS` es la lista literal del Excel.
  - **Vehículo ilegible (H10)**: cuando el vínculo existe pero el vehículo no se puede leer
    (`vehicleMode === 'unavailable'`), la tarjeta agrega que, mientras esté en la papelera (o si ya se
    purgó), las esperas de los repuestos a una fase del vehículo **no aplican**
    (`docs/flujos-por-origen.md` §3.3): mandar un vehículo a la papelera apaga esas esperas, y
    la papelera lo avisa al confirmar (README de `vehiculos`, «Papelera: las esperas de Repuestos»).
    El texto habla de la papelera y no de «no se puede leer» a secas: quien no tiene acceso a un
    vehículo vivo también ve `unavailable`, y ahí la base sí aplica la espera.
- **Tests**: `lib/vehicle-arrival.test.ts` (el espejo TS), `lib/part-vehicle-arrival.sql-parity.test.ts`
  con su sonda `test/sql-parity/part-vehicle-arrival-probe.ts` (marcar/desmarcar, la regla en cada
  caso, el requisito, la política de transporte), `configuracion/lib/vehicle-state-arrival.test.ts`
  (el resto de `update_vehicle_state` no cambió) y `e2e/repuestos-llegada.spec.ts`.

## Documentos de un repuesto (B6)

Un repuesto puede tener archivos (un DUI, una factura, fotos de la pieza) y una fase puede
pedirlos como requisito bloqueante. Hasta B5 el requisito de documento de repuestos «no se
cumplía nunca» (no había dónde contar archivos); desde B6 se cuenta de verdad, **con las mismas
reglas que `change_vehicle_state`** (A5b).

- **La tabla `part_item_documents`**: mismo formato que `vehicle_documents` (estado
  `pending`/`uploaded`/`approved`/`rejected`, borrado suave, revisión), con `part_document_types`
  como catálogo. Sin `url`, `issued_at`, `received_at` ni `is_client_visible` (son de la
  logística aduanera y del portal del cliente). **Lee** `parts.project.read` (las borradas no se
  leen); **escribe** `parts.document.write`. El cliente sólo inserta lo del archivo y sólo
  modifica estado y notas (GRANT por columna): `uploaded_by`, `reviewed_by`/`reviewed_at` los
  sella un trigger con `auth.uid()`, y el borrado suave es la RPC `delete_part_item_document`.
  Sin `DELETE` directo.
- **El objeto vive en el bucket `vehicle-files`, bajo `parts/{proyecto}/{ítem}/{uuid}-{archivo}`.**
  No hay un bucket propio (sería una fila de datos en `storage.buckets`). Un `CHECK` exige el
  prefijo y que el tercer segmento sea el id del propio ítem. El nombre original se guarda en
  `filename`; el del objeto se limpia (`safeObjectName`) y lleva un uuid, así dos subidas del mismo
  archivo no comparten objeto.
- **Las políticas de `storage.objects` son por prefijo.** Tres nuevas (`vehicle_files_*_parts`:
  subir, modificar y borrar `parts/…` con `parts.document.write`) y las tres de logística —que ya
  existían— **acotadas a «no `parts/`»** con `ALTER POLICY` (no hay un instante sin política). La
  lectura sigue abierta por bucket. Resultado, medido por la sonda `part-storage-probe.ts` con
  cada actor y cada operación: con sólo `logistics.document.write` no se sube, no se modifica ni se
  borra en `parts/` (ni se mueve un objeto hacia o desde ahí); con sólo `parts.document.write` no
  se toca nada fuera; y **todo lo que logística podía hacer fuera de `parts/` se sigue pudiendo**
  (105 celdas idénticas antes y después). El encabezado de la migración trae la consulta de solo
  lectura que tiene que dar 0 en producción antes de desplegar (objetos de `vehicle-files` cuyo
  nombre empieza con `parts/`).
- **El evaluador** (`change_part_item_state`, y por lo tanto el lote): un requisito de documento
  se cumple si los archivos **aprobados, vivos, del tipo pedido y de un formato admitido** están
  entre `min_files` y `max_files`. Subido-sin-aprobar no cuenta; pasarse del tope tampoco; un
  `mime_type` nulo cuenta para cualquier lista. El bloque es el de vehículos con los nombres
  cambiados (un test de texto lo exige) y los mismos 21 casos dan **el mismo código y el mismo
  mensaje, byte a byte,** en los dos flujos (sonda). Los mensajes: `Faltan documentos obligatorios
para "X": Factura (1 de 2), Fotos (sólo application/pdf), DUI (hay 3, máx. 2)`.
- **`storage_object_refcount`** suma `part_item_documents.storage_path` a la rama de
  `vehicle-files` (cuenta también las filas borradas suave: conservador a propósito), y la
  columna está en `STORAGE_REFERENCE_COLUMNS` como `en-el-mapa`.
- **La subida y las cuatro capas contra huérfanos** (`queries/item-documents.client.ts`):
  (1) _commit diferido_: los `File` viven en el estado de `ItemDocumentsPanel` y se suben al
  apretar «Subir»; cancelar no deja nada. (2) _Rollback_: si la fila falla tras subir, se borra el
  objeto. (3) _Refcount_: antes de ese borrado se pregunta a la base (`storage_object_refcount`);
  si cuenta una referencia —la fila sí se escribió y se perdió la respuesta— o no se pudo contar,
  **el objeto se queda**. (4) _Cascada_: no existe, porque un repuesto con documentos no se puede
  borrar (FK `RESTRICT`; `delete_part_item` traduce el 23503) y borrar un documento es suave y no
  toca Storage —la fila y el objeto quedan: un archivo aprobado que habilitó una fase es
  evidencia—. **No se comprimen documentos**, sólo fotos.
- **Ver un archivo** pide una URL firmada **por id de documento** a `/api/repuestos/documento-url`
  (el patrón de `/api/logistica/file-url`): la política de lectura del bucket no discrimina por
  repuesto, así que el recorte lo hace la RLS de la fila y la ruta del objeto nunca llega al HTML.
- **En el drawer** (`ItemDocumentsPanel`, entre la fase y los campos): los requisitos de
  documento de **cada fase a la que el repuesto puede ir** (`requirementsForNextPhases`), cada
  uno con lo que pide —**«PDF · 2 a 4»**, «Imágenes · 1 o más»— y cuánto hay aprobado («1 de 2
  aprobados · 1 por revisar»); los archivos de cada tipo con su estado; y «Otros documentos» para
  los de un tipo que ninguna fase pide. El **tipo se fija antes de elegir el archivo** (desde su
  requisito, o eligiéndolo primero): elegir el archivo y para qué sirve en el mismo gesto es cómo
  un título de propiedad termina clasificado como factura. Los archivos elegidos se validan antes
  de subir (formato del bucket, 20 MB, el formato que pide el requisito) y la pantalla avisa si se
  pasarían del tope. Sin `parts.document.write` se ve todo y no se toca nada.
- **En la hoja** (`DocumentIndicator`): un clip junto al botón de abrir con cuántos requisitos
  bloqueantes de la próxima fase ya se cumplen («1/2»; verde si están todos, cobre si falta
  alguno, sin número si la próxima fase no pide archivos). No es una columna: `PEDIDOS_COLUMNS`
  sigue siendo la lista del Excel.
- **El espejo TS** (`lib/item-documents.ts`) no decide nada —la base manda—, pero dibuja lo que
  la base va a exigir; por eso `part-item-documents.sql-parity.test.ts` le pasa **los mismos
  casos que la sonda** y exige el mismo veredicto.

## Lo que la fase pide no se vacía (H2, migración `20261004180000`)

Mientras un repuesto está en una fase, la base rechaza (`23514`, con el repuesto —su descripción y su proyecto—, la fase y el requisito) dejar vacío un dato **`item.*`** que esa fase pide como
bloqueante, o quitar un documento que exige (`delete_part_item_document`, la única puerta del borrado suave). Cambiar el valor sigue permitido. El evaluador es el de `change_part_item_state`
(`_part_item_field_is_set` y la cuenta de documentos, textual).

- **«Viaja con el vehículo»** (T2): pasarlo cuando el vehículo no tiene el dato que la fase pide **se rechaza** —es el propio repuesto el que lo vacía—. Lo contrario no: que **el vehículo** vacíe su
  transporte (otro flujo, otra clave) deja al repuesto que viaja con él fuera de regla y no se bloquea (H3).
- **No se evalúa**: los `project.*` (`project.vehicle_arrived` y `project.client_paid` son hechos de otras tablas, no datos del repuesto), un repuesto **en stock** (`surplus_at`: fuera del flujo) y un documento
  rechazado en la revisión.
- **El drawer**: junto al campo que la fase pide **y que hoy tiene valor** dice «Lo pide la fase «X»: no se puede dejar vacío.» (`itemPhaseLock` en `lib/item-fields.ts`, con los datos bloqueantes por fase de
  `getBlockingFieldKeysByState`; `ITEM_REQUIREMENT_KEYS` mapea cada campo a su clave `item.*` y un test fija que sean exactamente las del catálogo). Al vaciarlo el valor vuelve y el mensaje se muestra entero
  (`toastError`); lo mismo al borrar el documento que la fase exige.
- **Reemplazar un documento** = subir el nuevo, **aprobarlo** y recién ahí borrar el viejo: un archivo «subido» sin aprobar no cuenta.

## Fuera de regla (H3, migración `20261005100000`)

Un repuesto en una fase sin cumplir lo que ésta pide de forma bloqueante está «fuera de regla»: un requisito agregado o vuelto bloqueante con él adentro, un
documento rechazado en la revisión, **el transporte heredado que vacía otro flujo** (el vehículo del que depende un repuesto que viaja con él) o una cantidad de
archivos por encima del tope. No se lo saca de la fase ni se frena nada. Lo evalúa la base con **el mismo evaluador que `change_part_item_state`**
(`part_item_out_of_rule`; sólo con `parts.project.read`) y con las mismas exclusiones que H2: los `project.*` no se evalúan y un repuesto en **stock** no figura.

- **El drawer**: `PhaseOutOfRuleNotice` debajo de la fase («Para cumplir «X» falta Naviera»). `getProjectDetail` trae `outOfRuleByItem` (acotado a los ids del proyecto;
  `queries/item-out-of-rule.ts`) y baja por `ProjectWorkspace` al `ItemDrawer`.
- **La pestaña Repuestos de `/configuracion/flujos`**: el inspector de la fase lista los repuestos con su enlace (`/repuestos/proyectos/[id]?item=…`) y lo que les falta.

## En qué fases se asigna contenedor (H9, migración `20261005120000`)

Un interruptor **por fase** —`part_states.allows_container_assignment`, `true` por defecto; se enciende y se apaga en el inspector de la fase de
`/configuracion/flujos`— dice en qué fases se puede asignar un contenedor, en los tres flujos. Con la marca apagada, la base rechaza (`23514`, con el repuesto
—su descripción y su proyecto— y la fase) **poner, cambiar o vaciar el contenedor EFECTIVO** del repuesto (`part_item_transport`: el propio, o el de su
vehículo o unidad si viaja con él) mientras esté en esa fase; lo que ya tenía se conserva. Lo hace cumplir `trg_part_items_window_container` y la pantalla
sólo lo **anticipa leyendo la fila de la fase**, no una copia de la regla (`lib/item-container-window.ts`, con `containerWindowHint` de `@/lib/container-window`).
La marca viaja con las fases (`getPartStates` pide la columna en la misma consulta: `PedidoState.allowsContainerAssignment`).

- **La hoja y el drawer**: con la marca apagada (y el repuesto fuera de stock) la celda «N° contenedor» de la hoja y el campo del drawer quedan **de sólo
  lectura** con el aviso «En «X» no se asigna contenedor…» (un candado con el texto; el drawer lo dice sobre el campo y manda sobre el de H2). Los demás campos
  del transporte siguen editables. Si el repuesto **viaja con el vehículo** el contenedor ya es el del vehículo (de sólo lectura) y no lleva este aviso; sin
  `parts.project.write` tampoco hay nada que explicar.
- **«Viaja con el vehículo»** (`setPartItemTransportFollows`): lo gobierna la fase **del repuesto**. **Separarlo** (`own`) copia el contenedor del vehículo, el
  efectivo no cambia: nunca se bloquea. **Pasarlo a `vehicle`** vacía las columnas propias y pasa a ver el del vehículo: el contenedor efectivo cambia si el propio
  y el del vehículo difieren (recortados; vacío = «ninguno»), y entonces, con la marca apagada, el interruptor queda **deshabilitado con un aviso** que nombra la fase
  y dice qué contenedor se perdería, se pondría o se cambiaría; si son iguales —incluido «ninguno» y «ninguno»— pasa (`travelsWithVehicleLockReason`). El contenedor del
  vehículo sale de `getProjectVehicleContainer` (`ProjectDetail.vehicleContainer`): la fila de `vehicle_transport` o `china_unit_transport` por la RLS de quien mira
  (la RESTRICTIVE de la papelera esconde la de un vehículo borrado, que es lo que la vista trata como «ninguno»).
- **Lo que no frena la fase del repuesto**: el transporte heredado que cambia el vehículo (otro flujo, otra clave) y un repuesto **en stock** (`surplusAt`: fuera del flujo).
- **El rechazo se lee entero**: si la configuración cambió después de cargar la pantalla y la base rechaza, `saveField` y `setTravelsWithVehicle` muestran el mensaje con
  `toastError` (la duración crece con el largo) y el valor vuelve al que tenía.

## Destrabar una espera (H10, migración `20261005180000`)

Una espera (`kind = 'wait'`) frena a un vehículo USA o a una unidad China en curso mientras sus repuestos no llegaron a una fase de Repuestos, y **deja de aplicar** cuando
el proyecto del repuesto se cierra (`part_projects.closed_at`) o cuando sus repuestos pasan a stock (`part_items.surplus_at`, por `mark_part_item_surplus`). Eso es diseño y no
cambia: quien tiene `parts.project.write` puede hacerlo sin ninguna clave del otro flujo. Lo que se agregó es que **la pantalla lo diga y pida confirmar antes**.

- **Qué pregunta**: `previewPartWaitLift({ projectId, itemId? })` (`actions/wait-lift-actions.ts`, de sólo lectura) llama a `part_wait_lift_preview(p_project_id, p_item_id)`.
  Sin `itemId` = «qué dejaría sin frenar CERRAR el proyecto»; con `itemId` = «qué dejaría sin frenar pasar a stock ESE repuesto» (sólo si era el que faltaba: pasar a stock uno
  que ya llegó, o uno de varios pendientes, no levanta nada). Devuelve una línea por espera —la entidad, la fase que la lleva y a la que quiere entrar, la fase de Repuestos
  esperada y los números de ahora— o `{ error }`. Cero líneas = no destraba a nadie. El candado de afuera es `denyUnlessCanEditParts`; el de adentro, `parts.project.read` de la RPC.
  La pantalla no evalúa ni filtra nada: lo calcula la base con el mismo cálculo que guarda al actuar.
- **«Cerrar proyecto»** (`ProjectActionsBar`): al **cerrar** —no al reabrir— consulta antes del `confirm`. Con líneas, el mismo diálogo («Cerrar proyecto») lleva una lista
  (`useConfirm({ details })`, `data-testid="confirm-details"` / `confirm-detail`) con la frase de cada una y el mensaje agrega «Esto destraba a los que están en la lista…».
  Sin líneas el diálogo es el de siempre. Si la consulta da error, `toast.error` y no sigue.
- **«Pasar a stock»** (`ItemStockSection`, que ahora recibe `projectId`): al **enviar** el formulario, con la nota ya válida, consulta con el repuesto; con líneas pide confirmar
  («Sí, pasar a stock», con la misma lista) y recién entonces llama a `onMark`; sin líneas, ningún diálogo extra. Si da error, `toast.error` y no se pasa a stock.
- **La frase** (`lib/wait-lift.ts`): «Destraba al vehículo X, que espera «Instalado» para pasar a «Embarcado»: llegaron 0 de 2.» y, en China, «Destraba a la unidad X, …».
- **La confirmación es de la pantalla**: la base no la exige. Cerrar el proyecto y pasar a stock se siguen permitiendo con `parts.project.write`, sin otra clave ni otro paso (una
  llamada directa a la API no pasa por ella). Lo que la base sí hace es **auditarlo**: un trigger deja en la bitácora de auditoría (`flow_wait_lifted`, una fila por entidad)
  quién lo hizo y qué espera dejó de frenar (cabecera de la migración `20261005180000`).

## Compras y pagos (B7)

Lo que se **pagó** por los repuestos y lo que **pagó el cliente**: la hoja «compras realizadas» del
Excel, el margen de cada proyecto y el dato `project.client_paid`. Migración `20261002300000`; las
decisiones, en `docs/DECISIONES.md` (B7). Es la parte **sensible** de la sección: todo lo que sigue se
puede leer **sólo con `parts.cost.read`**, y `parts.cost.read`/`parts.cost.write` se siembran **sólo en
`owner`** (decisión #2): el admin no recibe nada por migración, se le dan desde la matriz de
`/configuracion/roles`.

- **Dos tablas propias**, no columnas de `part_items` (la RLS no esconde una columna, F6):
  `part_purchases` (proyecto, repuesto **opcional** con `ON DELETE SET NULL`, proveedor, fecha,
  cantidad, costo unitario, **total**, moneda, notas) y `part_project_payments` (proyecto, fecha,
  monto > 0, moneda, notas). Leer: `parts.cost.read`; alta, edición y baja: `parts.cost.write`. Sin
  política de lectura con otra clave, y **ninguna** vista ni función las nombra salvo tres
  clasificadas (`test/sql-parity/cost-readers.ts`). Quién registró (`created_by`/`updated_by`) lo
  sella un trigger: el cliente no puede escribirlo ni mover una compra de proyecto (GRANT por
  columna). Un trigger exige que el repuesto ligado sea **del mismo proyecto**.
- **Cada monto lleva su moneda** (decisión #9): `USD` o `BOB`, `CHECK` en `part_items.price_currency`,
  `part_purchases.currency` y `part_project_payments.currency`, con `USD` por defecto en la base **y** en
  la UI. `part_items.price_currency` nació con `DEFAULT 'USD'` constante (sin `UPDATE`, sin backfill:
  las tablas de producción están vacías). La hoja de repuestos tiene una columna **«Moneda»** junto a
  «Precio».
- **`price` es el total de la línea**, no el unitario (§9.2): lo que cuenta de una compra es su **`total`**
  (lo pagado, con envío e impuestos); el costo unitario es informativo. Editar la cantidad o el costo
  unitario arrastra el total **mientras fuera el derivado**; un total escrito a mano no se pisa nunca
  (`totalAfterEdit`).
- **El margen es POR MONEDA**: `part_projects_margin(p_project_ids)` devuelve una fila por
  (proyecto, moneda) con `sales` (Σ precios), `purchases` (Σ totales), `payments` (Σ pagos) y
  `margin = sales − purchases`. **Nunca resta monedas distintas**, y un precio o un total sin cargar
  no suma (no cuenta como cero). Es `SECURITY INVOKER` con su gate escrito en el cuerpo: sin
  `parts.cost.read` **y** `parts.project.read` levanta `42501` (un margen de «precios menos cero» es
  peor que ninguno). Cuenta **todos** los repuestos del proyecto: no hay una fase «perdido» que se
  pueda distinguir, así que el precio de un repuesto perdido hay que vaciarlo a mano.
- **El total convertido** (`lib/money.ts`, `queries/exchange-rate.ts`) es **aparte, aproximado y con la
  tasa a la vista**: sólo existe si la app tiene un tipo de cambio configurado (usa el **paralelo** de
  `app_settings`, con el nombre que el dueño le puso: es la tasa que la app usa en todos los modos salvo
  «oficial») y sólo cuando hay **las dos monedas**. Sin tipo de cambio no se convierte nada y no se
  inventa una tasa. La base no convierte.
- **`project.client_paid`** («El cliente pagó») se cumple con **al menos un pago registrado**, de
  cualquier monto y moneda (`_part_item_field_is_set`, rama nueva). El evaluador corre como `DEFINER`
  (`change_part_item_state`), así que lee los pagos **aunque quien mueve el repuesto no tenga
  `parts.cost.read`**; y **su mensaje no filtra montos**: `Faltan datos obligatorios para "X": El
cliente pagó` —la etiqueta del catálogo y nada más—.
- **Dónde se ve y se edita**: la sección **«Compras y pagos»** del proyecto (margen por moneda, hoja
  de compras y lista de pagos; la página **espera** sus cinco lecturas, en paralelo con la línea de
  tiempo, sin `<Suspense>`: en streaming, la respuesta de una action a veces no llegaba a la pantalla
  en la app compilada —`docs/DECISIONES.md`, 2026-10-05—) y **`/repuestos/compras`** (la hoja agrupada por vehículo, con el
  total por moneda en cada bloque y el total de la página; una página de 20 vehículos con compras).
  **Sin `parts.cost.read` la sección no se dibuja (ni se piden sus datos) y la ruta es `notFound()`**;
  el ítem «Compras» de la sidebar tampoco. Se editan **como la hoja de repuestos**: celda por celda,
  con el mismo teclado (`useSheetGrid`) y las mismas celdas (`ItemFieldCell`: los números son `XCell`);
  cada edición es optimista y avisa si falla. **Borrar** pide confirmar. Sin `parts.cost.write` todo es
  de sólo lectura.
- **Lo que no hay**: auditoría por fila de las altas/ediciones/bajas (quedan `created_by`/`updated_by` y
  las fechas; un `log_action` por verbo sería otro paso); una vista
  consolidada de márgenes (§13, fuera de alcance); y los pagos en `/repuestos/compras` (viven en la
  sección del proyecto).

## Contenedores (`/repuestos/contenedores`, B8)

La hoja «llegada de repuestos marítima» (§10.2): los repuestos **agrupados por número de contenedor**, con su
salida y su llegada estimada, y **«Marcar llegó»**, que mueve por lote los que llegaron. Migración
`20261002320000`; las decisiones, en `docs/DECISIONES.md` (B8).

- **Qué contenedores se ven.** Los que tienen algún repuesto en una fase que **no** es final. No hay una marca
  «el contenedor llegó» en la base: «llegó» es el hecho de haber movido sus repuestos, y queda en el historial
  de cada uno; un contenedor cuyos repuestos terminaron sale solo. Filtros en la URL (`FilterShell`, nuqs):
  el buscador del número (`?q=`), la **fase** (`?fase=`, se respeta aunque sea final) y **«Incluir terminados»**
  (`?terminados=1`). El número se agrupa **sin distinguir mayúsculas ni espacios** (`msku100` y `MSKU100` son el
  mismo contenedor); la tarjeta muestra la primera escritura.
- **Paginada por contenedor** (20), con `part_container_groups` (RPC `SECURITY INVOKER`: manda la RLS de
  `part_items`; el gate `parts.project.read` está además escrito en el cuerpo). La segunda lectura trae los repuestos
  de **esos** contenedores (con sus escrituras reales) y de esas fases, con el proyecto embebido (un join, no una
  lista de ids). La salida y la llegada de un contenedor son la primera y la última de sus repuestos («10/11/2026
  – 12/11/2026» si difieren). El vehículo se nombra con la **foto** del proyecto.
- **Marcar «llegó»** (sólo con `parts.item.advance`; sin ella la hoja es de lectura). Abre un panel: todos los
  repuestos vienen **marcados**; **se desmarcan los que no llegaron** (con su propia nota si se quiere, «no
  venía»: queda como nota del repuesto, en su bitácora) y se elige **la fase** a la que pasan los demás. La nota de
  cada historial se propone —«Llegó en contenedor X, 03/10/2026»— y **se edita antes de confirmar**. Confirmar llama
  a `confirmContainerArrival`, que usa `change_part_items_state` (la misma RPC del lote de `/repuestos`): cada
  repuesto va en su propio sub-bloque con la fase en que se lo vio (`p_expected_state_ids`), así que **los que
  fallan no frenan a los demás**.
- **El selector «Pasan a la fase» ofrece sólo lo que el grafo deja** (docs/auditoria-coherencia.md, §1.b): las fases **activas** a las que
  `part_state_transitions` permite ir desde **alguna** de las fases en las que están los repuestos **marcados** —la unión: un contenedor con repuestos en dos
  fases ofrece lo que cualquiera de las dos alcanza (`arrivalDestinations` en `lib/containers.ts`, sobre `offeredTargetStates` de `@/lib/phase-targets`)—, y se
  **recalcula al marcar o desmarcar**; la fase ya elegida que deja de ser alcanzable se descarta. Si ninguna lo es, el selector queda deshabilitado, dice «Desde las
  fases de estos repuestos el flujo no deja ir a ninguna fase» y «Confirmar llegada» no se habilita. El grafo llega por props desde `getContainersData`
  (`getPartTransitionsFrom`, acotada con `.in()` a las fases de los repuestos de la página). El filtro es sólo el del **grafo**: roles y requisitos los sigue
  decidiendo `change_part_items_state`, repuesto por repuesto, y el resultado ítem por ítem no cambia.
- **El resultado se informa ítem por ítem** (`MoveResultPanel`, el del lote de B4a): qué se movió y por qué no los
  demás —«Transición no permitida…», un requisito, un rol—, y el conflicto **PT409** («alguien lo movió antes que
  vos») por el código, con «Recargar la hoja». Las notas de los que no llegaron se informan aparte y un fallo ahí no
  deshace lo movido (esas notas piden `parts.project.write`).
- **Los que no llegaron quedan donde están**: no se les escribe historial ni se les toca la fase.

## Stock y ventas sueltas (`/repuestos/stock`, B8)

Un **sobrante** es un repuesto con `surplus_at` y `surplus_note` (decisión #6 de §14, respondida por el dueño:
**las dos salidas**). Migración `20261002320000`; la forma elegida para «un proyecto sin vehículo» y el resto, en
`docs/DECISIONES.md` (B8).

- **Pasar a stock** es una acción del **drawer** del repuesto (`ItemStockSection`): pide una **nota obligatoria**
  (por qué sobra). `mark_part_item_surplus` (`parts.project.write`) pone `surplus_at`/`surplus_note`, deja una fila
  en el **historial del repuesto** (`from = to` = la fase actual: «Pasó a stock: …», sin cambio de fase; el historial
  no se borra nunca) y audita `part_item_surplus_marked`. **`surplus_at` y `surplus_note` no se escriben por la API**
  (sin `GRANT UPDATE`; el alta no puede nacer en stock; un `CHECK` exige la nota mientras esté en stock): la única
  puerta son las RPC.
- **Sale de la hoja principal por defecto.** `/repuestos` esconde los repuestos en stock (`surplus_at is null`) y el
  filtro **«Incluir stock»** (`?stock=1`) los devuelve, con su marca. Esconderlo **no decide qué proyectos
  entran**: uno con todos sus repuestos en stock sigue apareciendo, con «N en stock» en su fila separadora. En el
  proyecto el repuesto sigue en la hoja (con una caja y su nota en el drawer) pero **no cuenta en el estado derivado
  ni en «Completo»**. Su precio y sus compras **siguen contando en el margen del proyecto** hasta que se mueva o se
  vacíe el precio (como un repuesto «perdido»).
- **`/repuestos/stock`** lista los sobrantes (el más reciente primero, 25 por página): el repuesto y su fase, **de qué
  proyecto sale**, desde cuándo, por qué, el precio y —**sólo con `parts.cost.read`**— el **costo ligado** (lo que
  costaron las compras que viajan con él). Sin esa clave la columna no existe ni se piden las compras.
- **Las dos salidas son la misma operación: mover el repuesto a otro proyecto** (`move_part_item_to_project`, una RPC,
  `parts.project.write`; **no** pide `parts.item.advance` porque no toca la fase). El modal «Sacar del stock» tiene dos
  formas:
  - **Reasignar a un proyecto existente** (abierto, de un vehículo): el precio es opcional, vacío conserva el que tenía.
  - **Vender suelto**: a una **venta suelta** nueva (cliente y teléfono propios) o ya existente, con el **precio y la
    moneda de la venta** (obligatorios).
    Limpia `surplus_at`/`surplus_note`, deja en el historial «Salió del stock: reasignado al proyecto «…»» / «vendido suelto
    a …» (+ la nota), audita `part_item_project_moved`, y **las compras ligadas al repuesto (`part_purchases.item_id`) se mueven
    con él** —no los pagos del cliente, que son del proyecto— para que **el margen de los dos proyectos quede bien**
    (lo fija un test de margen antes y después; ver «Tests»). Todo en una transacción, con el repuesto bloqueado;
    `p_expected_project_id` viejo → **PT409**.
- **«Devolver»** saca un sobrante del stock **sin moverlo** (se pasó por error): es la misma RPC con el proyecto de origen
  como destino; no mueve compras.
- **Sin `parts.cost.read` la reasignación funciona igual y no muestra costos**: las compras viajan aunque quien mueve no
  tenga `parts.cost.*` (si no, el margen quedaría mal), pero la respuesta de la RPC cuenta cuántas se movieron **sólo con la
  clave** (`purchases_moved` es `NULL` sin ella) y la pantalla no dibuja ningún costo.
- **Una venta suelta** es un `part_projects` con `kind = 'loose_sale'`, **sin vehículo** (`vehicle_id`, `vin` y
  `vehicle_arrived_on` nulos: un `CHECK`; el tipo no cambia después de crear: un trigger). Su `vehicle_label` es el texto fijo
  «Venta suelta» y su cliente es un dato propio. Todas las pantallas dicen **«Venta suelta»** en vez del vehículo
  (`VehicleDisplay` ganó el modo `loose_sale`): la fila separadora de `/repuestos` (con «Sin vehículo» y sin llegada), la
  cabecera del proyecto (sin «Actualizar datos del vehículo» ni «Llegada del vehículo»), `/repuestos/compras` y las filas de
  stock. El requisito `project.vehicle_arrived` **se cumple siempre** en una venta suelta (no hay vehículo que llegue).
  Se compra, se cobra y se mueve de fase como cualquier proyecto.
- **Los documentos de un repuesto viajan con él**: su ruta en el bucket (`parts/{proyecto}/{ítem}/…`) conserva el proyecto
  de origen, pero el `CHECK` sólo exige el prefijo y el id del propio ítem, y el refcount cuenta por ruta.

### Borrar una empresa que es proveedor de compras (B8)

`part_purchases.supplier_company_id` era `ON DELETE SET NULL` (B7): borrar la empresa dejaba cada compra sin saber a quién se
le compró, **en silencio**. Ahora la FK es **`RESTRICT`**, un trigger `BEFORE DELETE` de `contact_companies` da un mensaje
legible con la cuenta —«No se puede eliminar «X»: es el proveedor de 2 compra(s) de repuestos. Cambiá el proveedor de esas
compras antes…»— en vez del 23503 crudo, y el mensaje de impacto de `/configuracion/contactos` cuenta las compras **antes de
confirmar** (`getContactCompanyUsage.partPurchases`, por `part_company_purchase_count`: una RPC `DEFINER` que devuelve sólo un
entero, con el gate de la empresa, porque quien borra empresas —admin/owner— puede no tener `parts.cost.read`). Quien resuelve
el bloqueo cambia el proveedor en la hoja de compras (`parts.cost.write`, hoy el dueño).

## Cotizaciones (B10, la base)

`docs/repuestos-y-flujos.md` §9.2 y §9.3; las decisiones (la moneda, la foto, aceptar, los costos) en
`docs/DECISIONES.md`, «B10 (base)». Esta sección es la base de datos y el motor; la pantalla
(`/cotizaciones-repuestos/nuevo` y `/[id]`, B10b) está abajo, en «El cotizador (B10b, la pantalla)».

| Pieza                                       | Qué es                                                                                                                                                                                                                                          |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `part_quotes`                               | Una cotización de un proyecto: **una moneda** (USD por defecto), estado `draft` \| `accepted` \| `cancelled`, notas y `config_snapshot` (la foto de TODO lo que usa el cálculo). Sin INSERT directo: `create_part_quote`.                       |
| `part_quote_lines`                          | Bloque (`import` \| `local`), descripción, tipo, condición, cantidad, costo, **logística y caja (sugerida y usada)**, total y el ítem que creó al aceptarse.                                                                                    |
| `create_part_quote(proyecto, moneda, nota)` | Arma el `config_snapshot` con la configuración vigente de esa moneda. Sin configuración: «Falta configurar el cotizador de repuestos»; sin nada en la moneda: «Falta configurar en BOB» (`55000`, el `HINT` los distingue).                     |
| `accept_part_quote(cotización, fase?)`      | Un `part_items` por línea en la fase inicial (precio = total, moneda de la cotización), guarda el ítem en la línea, audita `part_quote_accepted`. **Idempotente**: la segunda vez da `PT409`. Pide `parts.quote.write` y `parts.project.write`. |
| `quote/lib/`                                | El motor puro (abajo).                                                                                                                                                                                                                          |

- **La foto manda.** El motor calcula sobre el `config_snapshot` de la cotización
  (`parseQuoteSnapshot`), nunca sobre las tablas de configuración: cambiar los tramos, las cajas o los
  factores después no altera una cotización guardada. Una query o una action nueva de cotizaciones
  **no puede** leer `part_logistics_brackets` para recalcular una cotización existente.
- **El motor** (`quote-engine.ts`): `resolveLine(foto, línea)` devuelve lo sugerido, lo usado, si se pisó
  («modificado»), qué monto falta y el total (`null` mientras falte uno: la logística por encima del último
  tramo o con un costo 0, la caja de un tipo sin monto). Cuenta en **centavos enteros**; el redondeo
  `integer` sólo toca a los locales. Un valor pisado a mano se pasa como `logisticsOverride`/`boxOverride`.
- **Costos.** Las dos tablas llevan costos: se leen con `parts.quote.write` **o** `parts.cost.read`, con
  ninguna otra clave (F19 de `pnpm verify:leaks`). Quien cotiza ve lo que cotiza; no gana ninguna compra, pago ni margen.
- **Tests**: `quote-engine.test.ts`, `quote-snapshot.test.ts`, `part-quotes.sql-parity.test.ts` (con la sonda
  `test/sql-parity/part-quotes-probe.ts`) y F19 de `scripts/leak-guardrails-smoke.sql`.

## El cotizador (B10b, la pantalla)

`docs/repuestos-y-flujos.md` §9.2 y §10.2; las decisiones en `docs/DECISIONES.md`, «B10b». Tiene que verse y
usarse como la planilla `REPUESTO <vehículo>.xlsx`, para que nadie tenga que volver a aprender.

- **Rutas** (grupo `(repuestos)`, con su layout): `/cotizaciones-repuestos/nuevo?proyecto=…&returnTo=…` y
  `/cotizaciones-repuestos/[id]`. **Sin `parts.quote.write`, `/nuevo` es un 404** y no se ve «Cotizar repuestos»;
  `/[id]` se abre con `parts.quote.write` **o** `parts.cost.read` (las dos claves que abren los costos), y quien
  no tiene ninguna ve un 404 —**ni siquiera los totales**: la base no devuelve la cotización—. Quien sólo tiene
  `parts.cost.read` la ve de sólo lectura. El ítem «Cotizar repuestos» del menú (`PARTS_NAV`) pide `parts.quote.write`.
- **La hoja** (`QuoteBlockSheet`, uno por bloque). Encabezado (`QuoteHeaderCard`): año, marca, modelo, versión, VIN y
  origen. **El origen es la bodega elegida** (`part_quotes.warehouse_company_id`, una empresa de Contactos con
  propósito `bodega_eeuu`) y se muestra como la planilla, en mayúsculas («MIAMI»): un selector mientras la cotización
  se edita (con una sola bodega posible, ya viene elegida), texto cuando es de sólo lectura. Es **opcional**: sin elegir
  dice «Sin bodega elegida» en vez de inventar una. Las opciones salen de `parts_contact_options('bodega_eeuu')`
  (`queries/quote-warehouse.ts`); sin categoría marcada caen todas las compartidas y la pantalla avisa «Marcá qué
  categoría son las bodegas de EEUU en Contactos». Una bodega elegida que después pasó a privada o cambió de categoría
  se sigue nombrando (`parts_contact_names` tiene una rama para quien puede leer cotizaciones) y se sigue guardando
  (el trigger `enforce_part_quote_warehouse` sólo mira cuando la columna cambia, y exige una empresa compartida);
  si la empresa se borra, la FK `ON DELETE SET NULL` la deja sin elegir. **Importado**: Repuesto · Costo · Costo × factor · Logística · Tamaño de caja · Total.
  **Local** («En Arica o puesto en Santa Cruz»): Repuesto · Costo · Logística · Tamaño de caja · Total · Total +
  recargo. El total del bloque va abajo. Costo, logística y caja son `XCell`; logística y caja muestran lo
  **sugerido** y se pisan (queda «modificado · sugerido N» y el botón «Volver al sugerido»); por encima del último
  tramo la logística queda vacía y dice «pide el monto». **El tipo de pieza vive en la celda de la caja**: elegirlo
  sugiere su caja; si el tipo no tiene caja, aparece el selector de tamaños estándar.
- **Teclado como en el Excel**: la grilla es la de `useSheetGrid` (`focusSelector: 'button, select, input'`): Tab avanza
  descripción → costo → logística → tipo → caja (→ tamaño estándar, sólo si el tipo no tiene caja) y al terminar baja a
  la fila siguiente; Enter baja por la columna; Esc cancela. **Una fila de «agregar» cierra cada bloque**: nombre y
  Tab o Enter crean la línea y el foco cae en su costo (`flushSync`: la primera cifra no puede llegar antes que el foco).
- **La referencia lateral** (`QuoteReferenceAside`): los tramos, los tamaños y las cajas por tipo, de sólo lectura y
  **de la foto de la cotización**, en su moneda. En escritorio al costado; por debajo de `lg`, abajo y plegada (dos
  copias del contenido y CSS decide cuál se ve). A 390 px cada bloque scrollea dentro de su contenedor.
- **Qué se guarda**: la pantalla manda lo **tecleado** (descripción, tipo, costo y, si se pisan, logística y caja), nunca un
  total. `actions/part-quote-actions.ts` crea con `create_part_quote` (la foto la arma la base; la bodega se guarda justo
  después, porque `create_part_quote` no cambia de firma), **lee esa foto y calcula
  cada línea con el motor** (`resolveForSave`); el total de la pantalla es una vista previa. Una nueva se arma contra la
  configuración vigente de cada moneda (`queries/quote-config.ts`); un borrador, contra su foto. Guardar vuelve a
  `returnTo` (o al proyecto). Sin configuración, la tarjeta de B9; con una moneda sin nada cargado, «Falta configurar en
  BOB» (por moneda, sin salir de la pantalla).
- **Aceptar** (`QuoteAcceptDialog`): primero muestra qué repuestos se van a crear (descripción, precio, moneda) y en qué
  fase; después llama a `accept_part_quote` y lleva a `/repuestos/proyectos/[id]?resaltar=id,id` con los nuevos
  resaltados. Aceptar dos veces da el mensaje legible del **PT409** en el propio diálogo (`conflictFlag`) y la pantalla pasa
  a sólo lectura. Con más de una fase inicial activa pide cuál. **Una aceptada queda en sólo lectura** y no se borra.
- **Desde el proyecto**: la sección «Cotizaciones» (`ProjectQuotesSection`; la página espera sus datos) lista las del proyecto con
  su estado y el total por bloque (los **guardados**), y «Cotizar repuestos» abre `/nuevo` con el proyecto y `returnTo`.
  Sin proyecto, el primer paso es elegirlo o crearlo (`QuoteProjectStep`).
- **Lo que no hace**: no expone cantidad ni condición en la hoja (la línea guarda cantidad 1; se corrigen en el repuesto
  una vez aceptada); no tiene «descartar» (una cotización `cancelled` no tiene quién la cree); guardar un borrador no es
  atómico (insert, update y delete en ese orden; gana la última) porque son escrituras por la RLS, sin RPC.
- **Tests**: `quote-lines.test.ts`, `quote-reference.test.ts`, `quote-config-snapshot.test.ts`, `quote-vehicle.test.ts`,
  `quote-add-row.test.tsx`, `quote-number-cell.test.tsx` y `e2e/repuestos-cotizador.spec.ts` (el RAV4 de la planilla con
  sólo el teclado, guardar, aceptar, el PT409, el cambio de un tramo, los permisos, el teléfono).

## La tarjeta «Repuestos» en la ficha del vehículo (B12)

`docs/repuestos-y-flujos.md` §12. Una tarjeta en las **mismas fichas** donde A4 puso «Transporte»:
`/vehiculos/usa/[id]` (un `AccordionSection` plegado, como sus vecinos) y `/logistica/vehiculo/[id]`
(una `card`, que `VehicleLogisticsDetail` recibe como el slot `partsCard`, ya montada por la página:
`vehiculos` no importa nada de `repuestos`). Código: `queries/vehicle-parts-card.ts` y
`components/vehiculo/vehicle-parts-card.tsx` (`VehiclePartsCardBody` y `VehiclePartsCard`, igual
que el par de «Transporte»).

- **Qué muestra**: el estado **derivado** del proyecto (§6.8, `deriveProjectStatus`, con el mismo
  criterio que su página: un repuesto en stock no cuenta y se dice aparte), el conteo por fase, la fase más
  atrasada, «Completo», la llegada del vehículo (B5, `describeArrival`) y **«Cerrado»** si tiene
  `closed_at`: un proyecto cerrado se muestra, no se esconde. **Ningún costo**, ni con `parts.cost.read`:
  los costos viven en el proyecto. «Ver proyecto» enlaza con `returnTo` a la ficha (`useCurrentReturnTo`).
- **Quién la ve**: sólo con `parts.project.read`, por `getEffectivePermissions()` (ya intersectada con la
  perspectiva, así que un owner que simula «asesor» la ve como la vería un asesor). `getVehiclePartsCard`
  devuelve `null` sin la clave y la página no monta **nada**: ni marcador vacío ni aviso.
- **Sin proyecto**: con `parts.project.write`, «Crear proyecto de repuestos» abre el `NewProjectModal` de B4a
  con el vehículo ya elegido (`initialVehicle`; el cliente sigue siendo obligatorio) y al crear la página se
  refresca; sin la clave, el texto «Sin repuestos».
- **Un fallo de lectura no es «sin repuestos»** (la regla de `f264a38b`): las lecturas de la tarjeta pasan por
  `readWithRetry` (registra con `[supabase-read]`, reintenta una vez ante 502/503/504 o error de red, lanza si
  sigue) y lo atrapa el `error.tsx` de la ruta. Sólo un `maybeSingle` que de verdad no devuelve fila es «sin
  proyecto». Para eso `getPartStates` y `getVehicleArrivals` —que antes hacían `data ?? []` y tragaban el
  error— pasaron también a `readWithRetry` (lo ganan todas las pantallas que ya los usaban).
- **Acotada**: los repuestos se piden por `project_id` (uno por vehículo) con un tope de la API + 1; si lo
  rebasa, la tarjeta avisa que los números son parciales en vez de truncar en silencio.
- **Teléfono**: la columna principal de `/vehiculos/usa/[id]` no tenía `min-w-0` y la tira de pestañas ensanchaba
  la grilla de una sola columna, así que la tarjeta (y «Transporte») se cortaban a la derecha; se le agregó.
  El desborde de página a 390 px de esa ficha sigue siendo previo (la tira de pestañas), ajeno a la tarjeta.

## China y Repuestos (C6)

`docs/flujos-por-origen.md` §3 y §5.4; las decisiones, en «Precisiones que C6 cerró» y en `docs/DECISIONES.md`. Un proyecto se vincula a un
vehículo USA **o a una unidad China** (`part_projects.china_unit_id`, única, `RESTRICT`, excluyente con `vehicle_id`). **Para un proyecto con
vehículo USA nada cambia**: el golden de B5 da las mismas fechas, y los cuerpos de la base que se tocaron reciben una rama para China y nada más
(`china-parts-bodies.test.ts` fija, línea por línea, qué conserva cada uno).

- **Alta** (`NewProjectModal`): una tercera forma, «Unidad China», sólo si quien crea tiene `parts.project.write` **y** `china.unit.read`
  (`canLinkChinaUnits()` de `queries/parts-permissions.ts`, que la página pasa como `canLinkChinaUnit`; con `initialChinaUnit` —la tarjeta de la ficha de la
  unidad— se ofrece siempre). Elegir una unidad rellena el cliente si está vacío. `createPartProject` recibe `chinaUnitId` (excluyente con
  `vehicleId`); la base exige poder **ver** la unidad al vincularla (`42501`, el mismo mensaje exista o no) y que no tenga ya un proyecto (`23505`
  en castellano). El selector es `ChinaUnitCombobox` de `china`.
- **Cómo se muestra** (`lib/vehicle-display.ts`): modo `china`. Una unidad no va a la papelera ni se purga, así que no hay «no disponible»: el
  rótulo es la **foto** copiada al vincular («Unidad k de n», que quien sólo lee repuestos no podría recalcular) y el VIN de hoy cuando el detalle
  lo trae. El encabezado dice «Unidad China» y ofrece «Ver la unidad» sólo con `china.unit.read` (`canOpenChinaUnit`).
- **La llegada** (`VehicleArrivalCard`, título «Llegada de la unidad»): `part_projects_vehicle_status` gana la columna `flow` (`'usa'` | `'china'`)
  y `lib/vehicle-arrival.ts` la lleva como `flow` opcional. Los cinco estados son los mismos; la explicación nombra el flujo China y la fase
  marcada (`china_unit_states.counts_as_parts_arrival`). Una unidad no tiene fecha manual: no hay `external`.
- **Viaja con el vehículo**: `transport_follows = 'vehicle'` también significa la unidad (`source = 'china'` en `part_item_transport`); la
  tarjeta `TravelsWithVehicle` dice «Lo carga la ficha de la unidad China». Un repuesto así aparece en el contenedor de la unidad en
  `/repuestos/contenedores` **sin tocar esa pantalla** (lee la vista).
- **Esperas**: una fase de Repuestos puede esperar a una de China (`part_state_requirements.wait_china_state_id`; el `CHECK` exige exactamente una
  columna `wait_*`) y la RPC `add_part_state_wait` conserva su firma. Se arma en `/configuracion/flujos` (README de `configuracion`).
- **La tarjeta «Repuestos» de la ficha de la unidad**: `queries/unit-parts-card.ts` + `components/vehiculo/unit-parts-card.tsx`, gemela de la
  del vehículo (B12) y con el mismo resumen del proyecto (`PartsProjectSummary`, extraído de `VehiclePartsCardBody` sin cambiar su salida).
  La monta la página de `china` (`/china/unidades/[id]`), con `parts.project.read`.
- **Acceso**: quien tiene `parts.project.read` lee la unidad, su transporte y su historial **sólo si un proyecto la vincula** (tres políticas
  aditivas); `verify:leaks` F32 lo mide con roles de una clave. No entra a `/china`.

## Dependencias

- **De otras features**: `auth` (`requireProfile`, `getEffectivePermissions`,
  `ProfileProvider`), `configuracion` por enlace (`/configuracion/flujos`), desde B7 por **una
  lectura puntual de `queries/`** (`exchange-rates#getExchangeRates`: el tipo de cambio para el total
  convertido de compras, la misma lectura que hace el layout del panel para todo rol) y, desde B6, por
  **una utilidad de `lib/` sin estado**: `configuracion/lib/document-mime-groups` (los grupos «PDF» /
  «Imágenes» y el `accept` de un selector de archivos, fijados contra el bucket; la misma que usan
  `vehiculos` y `logistica`), y —el
  alta de proyecto, **composición de UI**, no una dependencia de datos— `leads`
  (`components/lead-combobox`, que llama a `searchLeads`) y `vehiculos`
  (`components/subs/vehicle-combobox`, que llama a `searchVehicles`). Ninguna
  importación contra el barrel de otra feature. Desde B12 las fichas del vehículo (`app/`) componen la
  tarjeta de `components/vehiculo/`; `vehiculos` sólo recibe un `ReactNode` y no importa de acá.
  Desde C6 el alta compone el selector de unidades de `china` (`components/pick`) y lee `china/queries/unit-for-project`
  (la unidad elegida de la tarjeta de su ficha); la ficha de `china` compone `UnitPartsCard` de acá: composición de UI en los
  dos sentidos, siempre por submódulo concreto y sin el barrel de la otra feature.
- **Lo que esta feature expone a propósito para otras** (`china`, desde C5): `lib/item-documents` (la
  cuenta de un requisito de documento, los textos y la validación de un archivo) y `lib/catalog-entries`,
  y lo presentacional de documentos (`DocumentFileRow` —genérica sobre `DocumentFileData`—,
  `DocumentRequirementRow`, `DocumentUploadForm`) y de catálogos (`CatalogEntryRow`, `CatalogEntryForm`).
  Se importan por **submódulo concreto**, nunca por el barrel; esta feature **no importa nada de `china`**
  para eso (lo de C6, arriba, es el selector de unidades y su lectura, no estas piezas). Cambiar una de estas
  piezas cambia también la ficha de una unidad China y la página de sus tipos de documento.
- **Compartido** (`src/components`, `src/lib`): `XCell` (el núcleo de `ui/x-cell.tsx`, B4b),
  `StatePill`, `hooks/use-return-to` y `lib/return-to` (B4b), `Drawer`, `Modal`/`useConfirm` (H10: con `details`, la lista bajo el mensaje),
  `Field`/`PageHeader`/`EmptyState`, `FilterShell` (con el tipo de campo `text`),
  `PaginationBar`, `SegmentedControl`, `navLinkClass`, `ThemeToggle`, `lib/db-conflict`,
  `lib/search-pattern`, `lib/layout/nav.ts` (el ítem «Repuestos» con
  `permission: 'parts.project.read'`).
- **B9**: la sección «Repuestos» de `/configuracion/cotizacion` es de `configuracion`
  (ver su README, «Cotizador de repuestos»): las tablas `part_quote_settings`,
  `part_logistics_brackets` y `part_type_box_rates` y la clave `parts.quote_config.write` son
  de repuestos en la base, pero su pantalla vive junto a las demás de configuración, como la
  de `/configuracion/flujos`. `configuracion` importa de acá una lib pura (`lib/money`); acá
  sólo vive la tarjeta «Falta configurar el cotizador de repuestos» (`components/cotizador/`),
  que recibe un booleano y no importa nada de `configuracion`.
- `configuracion` depende de `repuestos` por la **base de datos** (`part_flow_counts`),
  no por código. Y, desde B8, `contactos` también (`part_company_purchase_count`: la cuenta de compras
  de un proveedor para su mensaje de impacto), y por el mismo camino: una RPC, no un import.

## Tests

- `lib/part-stock.sql-parity.test.ts` (B8), apoyado en la sonda `test/sql-parity/part-stock-probe.ts` (actores reales,
  RPC reales, dentro de un `BEGIN … ROLLBACK`): pasar a stock (nota obligatoria, `42501`, ya en stock, la API no escribe el
  stock ni el alta nace en stock); las dos salidas (reasignar por el **admin sin `parts.cost.read`** y vender suelto por el
  dueño: compras que viajan, historial, auditoría, `PT409`, destino cerrado, precio y moneda); **el margen de los dos
  proyectos ANTES y DESPUÉS**, moneda por moneda (A: 160 − 65 = 95 USD y −70 BOB; B: 40 − 10 = 30 → tras reasignar 110 − 35
  = 75 y 90 − 40 = 50 USD y −70 BOB → tras vender suelto a C por 70 BOB, la compra de 15 USD viaja a C); los pagos que no
  viajan; `part_container_groups` (agrupa sin distinguir mayúsculas ni espacios, sólo las fases pedidas, orden por llegada,
  paginado por contenedor, `42501`); borrar un proveedor (FK `RESTRICT`, mensaje con la cuenta, la cuenta sin montos); el
  `CHECK` y el trigger de la venta suelta. Probada por **mutación**: sin el `UPDATE` de las compras la sonda y los dos e2e
  de margen fallan. Más `lib/containers.test.ts`, `lib/stock.test.ts` y las ampliaciones de `pedidos-filters`,
  `vehicle-display`, `item-timeline` y `parts-nav`.
- E2E (`e2e/repuestos-contenedores-stock.spec.ts`, B8): **marcar un contenedor con un repuesto desmarcado** (los marcados
  se mueven con la nota editada en cada historial, el desmarcado queda con la suya, y el resultado es ítem por ítem con la
  transición que no existe y el `PT409`); **pasar un ítem a stock y verlo salir de `/repuestos`** (nota obligatoria, vuelve
  con `?stock=1`, aparece en `/repuestos/stock`); **venderlo suelto y ver los márgenes de los dos proyectos**; reasignar a un
  proyecto existente; devolver a su proyecto; el admin reasigna sin ver un solo costo; la hoja de sólo lectura sin
  `parts.project.write` y sin `parts.item.advance`; borrar una empresa proveedor de compras; 390 px.
- `lib/part-costs.sql-parity.test.ts` (B7), apoyado en la sonda `test/sql-parity/part-cost-probe.ts`:
  **sin `parts.cost.read` ninguna llamada devuelve un costo** —un **barrido de todo el catálogo**
  (cada tabla y vista de `public` y `web`, leída como admin, un escritor y alguien sin claves, buscando
  valores centinela), cada función que nombra las tablas de costos (clasificada en `cost-readers.ts`),
  `part_projects_vehicle_status`, `parts_contact_names` y los joins—; el margen cuadra con compras y
  precios y **no resta monedas**; `project.client_paid` bloquea hasta registrar un pago, sin filtrar
  montos; y las claves son sólo de owner. Más `lib/money.test.ts` y `lib/cost-fields.test.ts`.
- `pnpm verify:leaks`, sección **F16**: el admin no lee ningún costo por la API.

- `lib/parts-catalogs.sql-parity.test.ts`: la lista de catálogos de la base es
  la de TypeScript; cada RPC pide candados de sesión y luego
  `parts.catalog.write`, es `SECURITY DEFINER` con `search_path` fijo y no deja
  llegar `p_catalog` al SQL dinámico sin pasar por la lista cerrada; las
  políticas leen con `parts.project.read` y escriben con `parts.catalog.write`.
- `lib/part-projects.sql-parity.test.ts` (B3a): un `describe` por caso del pedido,
  apoyado en la sonda `test/sql-parity/part-projects-probe.ts` (actores reales, RPC
  reales, dentro de un `BEGIN … ROLLBACK`): sin `parts.project.read` no se lee
  ninguna fila; con read pero sin write no se crea ni se edita; un segundo
  proyecto para el mismo vehículo; borrar con repuestos; el vehículo en la
  papelera (antes, dentro, restaurado y purgado); contactos sin teléfono, email ni
  notas; el lead vinculado por la RLS de leads.
- `lib/part-item-state.sql-parity.test.ts` y `lib/part-item-state-twins.sql-parity.test.ts`
  (B3b), apoyados en `test/sql-parity/part-item-state-probe.ts`: sin
  `parts.item.advance`, 42501 (las dos RPC, el ítem no se mueve); un requisito de
  documento y uno de dato bloquean; los roles de la fase sin exención por
  dueño/admin; el PT409 y que no escriba nada; el lote mueve los demás y reporta
  el bloqueado, con la atomicidad por ítem probada con una auditoría que revienta
  a propósito; el vehículo en la papelera; cada clave del catálogo tiene su rama
  en el evaluador. El segundo compara, caso por caso, `change_part_item_state`
  contra `change_vehicle_state` (código, mensaje y orden) y fija lo que difiere a
  propósito.
- `lib/part-lead-link.sql-parity.test.ts` (B4a), apoyado en
  `test/sql-parity/part-lead-link-probe.ts`: un asesor con un rol aditivo que lee y
  escribe repuestos vincula un lead que ve, no uno que no ve (ajeno o en borrado suave), ni
  uno que no existe —los dos rechazos son idénticos—; editar otro campo no se rechaza;
  quitar el vínculo siempre se puede; el trigger es `SECURITY INVOKER`; y `part_flow_counts`
  (candados, sólo agregados, sin papelera).
- `lib/part-item-crud.sql-parity.test.ts` (B4b), apoyado en
  `test/sql-parity/part-item-crud-probe.ts`: `delete_part_item` borra lo que no dejó rastro y
  deja su auditoría; rechaza (23514, con la cuenta) un repuesto con un cambio de fase, con una
  nota viva o con sólo una nota ya borrada; sin `parts.project.write`, 42501; un id inexistente,
  23503; un `DELETE` directo, 42501; los candados en orden. Y la autoría de las notas: otra
  persona no reescribe ni borra la de otra (42501), su autor sí, el `SET NULL` de un perfil no
  se frena y sin sesión no se aplica.
- `lib/pedidos-filters.test.ts`, `lib/vehicle-display.test.ts`, `lib/batch-move.test.ts`,
  `lib/sheet-keys.test.ts` (B4a), `lib/catalog-entries.test.ts`, `lib/parts-nav.test.ts`,
  `components/catalogos/catalog-card.test.tsx`; y el chip del campo `text` en
  `src/components/ui/filters/build-active-chips.test.ts`.
- B4b: `lib/item-fields.test.ts` (los campos y su validación), `lib/item-format.test.ts`,
  `lib/date-input.test.ts`, `lib/sheet-grid.test.ts` (Tab/Enter/flechas, saltando lo que no se
  enfoca), `lib/project-status.test.ts` (el estado derivado), `lib/item-timeline.test.ts`,
  `components/proyecto/text-field-cell.test.tsx` y `state-cell.test.tsx` (se guarda una sola
  vez, Esc descarta, lo inválido avisa) y las props nuevas de `ui/x-cell.test.tsx`.
- B6 (ver «Documentos de un repuesto»): `lib/part-item-documents.sql-parity.test.ts` y
  `lib/part-storage.sql-parity.test.ts` (sondas `part-item-documents-probe.ts` y
  `part-storage-probe.ts`), `lib/item-documents.test.ts`, `queries/item-documents.client.test.ts` y
  `components/proyecto/documentos/item-documents-panel.test.tsx`; E2E `e2e/repuestos-documentos.spec.ts`.
- E2E (`e2e/repuestos-seccion.spec.ts`): owner, asesor sin la clave y asesor con
  un rol aditivo que solo tiene `parts.project.read`; el cajón móvil a 390 px.
- E2E (`e2e/repuestos-movimiento.spec.ts`, B3b): **dos conexiones reales** — dos
  sesiones `psql` (la segunda espera el candado de la primera, comprobado en
  `pg_stat_activity`, y da PT409) y dos peticiones HTTP a la vez por la API (una
  mueve, la otra PT409, un solo historial); un valor esperado viejo por
  `supabase.rpc()` en las cinco RPC con bloqueo optimista vuelve en **menos de 2 s**
  (HTTP 409); sin la clave, 42501 por la API; un
  lote por la API mueve el que cumple el requisito de dato y reporta el otro.
- E2E (`e2e/repuestos-pedidos.spec.ts`, B4a): las columnas en su orden y un bloque por
  vehículo; el vehículo en la papelera con su foto y «no disponible»; **cliente y VIN en la
  URL sobreviven a recargar y a compartir el enlace (otra pestaña)**; un filtro vacío ofrece
  «Quitar filtros»; el teclado; **el lote ítem por ítem** (uno se mueve, uno no cumple el
  requisito, uno no tiene transición y uno lo movió otra persona → PT409); 390 px sin scroll
  de página; el alta (externo, duplicado, inventario); sin `parts.project.write` no hay
  botón y sin `parts.item.advance` no hay selección; el selector de leads no ofrece el
  ajeno y la base rechaza igual ante uno que existe y uno que no; la perspectiva de asesor
  no ve el ítem de nav ni la sección; y los conteos por fase en `/configuracion/flujos`
  (también para quien sólo tiene `flows.parts.write`).
- E2E (`e2e/repuestos-proyecto.spec.ts`, B4b): la cabecera (externo, vinculado vivo, en la
  papelera con la foto), el estado derivado y «Completo»; «Actualizar datos del vehículo»;
  cerrar y reabrir; las columnas en su orden real; **cargar un proyecto con tres repuestos
  sólo con el teclado**; Esc, fechas inválidas, selectores y un repuesto en fase final
  editable; **dos personas en la misma celda (gana la última, la otra lo ve al recargar)**;
  el alta que pide elegir entre dos fases iniciales; **mover un repuesto bloqueado por un
  requisito y ver el motivo** (hoja y drawer) y el conflicto; **una nota con fecha**, su
  borrado sólo por el autor y la protección de la base; borrar un repuesto con y sin
  historial; Esc en el drawer; **volver a `/repuestos` con los filtros intactos** (desde la
  ficha y desde el drawer) y un `returnTo` hostil; 390 px; los permisos (sólo lectura, sin
  advance, sin write) y el lead que sólo se enlaza si se ve.
- E2E (`e2e/repuestos-flujo.spec.ts`, B2b): el owner arma las doce fases con sus
  transiciones por el selector `?flujo=repuestos` y borra una viendo cuántas
  transiciones se van; un rol aditivo que solo tiene `flows.parts.write` entra,
  ve sólo la pestaña Repuestos y edita (390 px, sin scroll de lado); un asesor
  sin ninguna de las dos claves recibe 404.

### La marca de contenedor de la fase y «Marcar llegó» (H9)

Vitest, sin base: `lib/item-container-window.test.ts` (la ventana de la fase y la regla (c) del interruptor: propio = vehículo, propio ≠ vehículo, propio vacío o con
contenedor frente a un vehículo sin él o con él, ambos vacíos, separar, marca encendida y stock), `components/proyecto/items-sheet-container-window.test.tsx`,
`item-fields-container-window.test.tsx` e `item-drawer-container-window.test.tsx` (la celda y el campo de sólo lectura con el aviso, los demás campos editables, el
interruptor), `project-workspace-container-window.test.tsx` (el rechazo largo de la base se lee entero desde la hoja y desde el drawer),
`lib/containers-arrival-destinations.test.ts` y `components/contenedores/container-card.test.tsx` (los destinos de «Marcar llegó»: la unión del grafo, sólo activas,
el recálculo al desmarcar, el caso sin destinos) y los lectores de `queries/` (`part-states`, `part-transitions`, `project-container`, `containers`).

### Destrabar una espera (H10)

Vitest, sin base: `lib/wait-lift.test.ts` (la frase de un vehículo y de una unidad China, el mapeo de filas), `actions/wait-lift-actions.test.ts` (con y sin `itemId`, el candado de
afuera, los uuid, el error de la RPC), `components/proyecto/project-actions-bar.test.tsx` (con líneas muestra la lista y el aviso; sin líneas el texto de siempre; con error no cierra;
reabrir no consulta), `components/proyecto/item-stock-section.test.tsx` (con y sin líneas, cancelar, error) y `src/components/ui/use-confirm.test.tsx` (con y sin `details`).

### La tarjeta de la ficha (B12)

`e2e/repuestos-ficha-vehiculo.spec.ts`: como owner, crear el proyecto desde la ficha (el modal llega con el vehículo
elegido) y volver con el `returnTo`; un proyecto cerrado se ve cerrado, con sus fases y sin costos, en las dos fichas;
390 px; el asesor sin la clave no ve nada (ni «Sin repuestos»); el asesor con un rol aditivo sólo con
`parts.project.read` ve la tarjeta sin el botón de crear.

## Puntos de extensión

- **Un catálogo nuevo**: migración (tabla + RLS + fila en `_parts_catalog_meta`),
  entrada en `PARTS_CATALOGS` y en `getPartsCatalogs`; el test de paridad
  avisa si falta alguna.
- **Una columna nueva de la hoja**: un campo en `PedidoItemRow` (`types.ts`), su lectura
  en `queries/pedidos.ts` y una fila en `PEDIDOS_COLUMNS` (el orden de la lista es el de la
  tabla); si es un nombre de una tabla aparte, se resuelve en `resolveNames`, acotado a la
  página. Un filtro nuevo: un param en `PEDIDOS_FILTER_PARAMS`, su lectura validada en
  `parsePedidosFilters`, su condición en `buildItemConditions` (o un `.ilike` del proyecto
  en `readProjectsPage`) y su campo en `buildPedidosFilterGroups`.
- **Un campo nuevo de un repuesto**: la columna (con su `GRANT UPDATE`: una columna nueva de
  `part_items` no es editable hasta dársele), una entrada en `ITEM_FIELDS` (tipo, columna y, si
  es un selector, su `source`) y su lectura en `queries/project-detail.ts` (`readOptions` si
  trae opciones nuevas); si va en la hoja, una fila en `PEDIDOS_COLUMNS` con su `field`; si
  no, entra sola al drawer (`ITEM_FIELD_GROUPS` tiene que listarlo: el test avisa).
- **Un origen nuevo de vehículo** (como China en C6): una columna `*_id` en `part_projects` con su `CHECK` de exclusión, una rama en
  `part_projects_vehicle_status`/`part_item_transport`/`enforce_part_item_transport_follows`, un modo en `lib/vehicle-display.ts`, y su
  política aditiva de lectura si quien lee repuestos tiene que ver la entidad.
- **Una sección nueva del detalle de un proyecto** (las cotizaciones, B10b; la llegada del vehículo, B5,
  los documentos, B6, y las compras y pagos, B7, ya están): un componente en `components/proyecto/` compuesto en
  `proyectos/[id]/page.tsx`, con su gate por clave; no se agregan marcadores hasta que existan.
- **Una columna nueva de la hoja de compras o de pagos**: la columna (con su `GRANT UPDATE`, que el
  test de `part-costs` fija contra `PURCHASE_FIELDS`/`PAYMENT_FIELDS`) y una entrada en
  `lib/cost-fields.ts`. **Una función o vista nueva que lea `part_purchases` o `part_project_payments`**
  tiene que clasificarse en `test/sql-parity/cost-readers.ts` (el test falla hasta decidir cómo se cierra
  sin `parts.cost.read`); una vista o una política ajena que las nombre no tiene categoría y falla.
- **Un campo nuevo de la hoja de contenedores / un filtro**: un param en `CONTAINER_FILTER_PARAMS` (`lib/containers.ts`),
  su lectura validada en `parseContainerFilters`, su campo en `buildContainerFilterGroups` y, si filtra repuestos, su
  condición en `visibleStateIds` o en la RPC `part_container_groups`.
- **Otra salida del stock**: es otra forma de `StockMoveMode` (`lib/stock.ts`) que arma los mismos parámetros de
  `move_part_item_to_project`; no una RPC nueva (las dos salidas son _una_ operación).
- **Más rutas de la sección** (B3 en adelante): una página en
  `src/app/(repuestos)/` hereda el gate del layout; el ítem de nav va en
  `PARTS_NAV` (con `permission` si lleva clave propia). El enlace a
  `/configuracion/flujos?flujo=repuestos` ya está (con `flows.parts.write`, B2b);
  el de `/configuracion/cotizacion` ya está (B9, «Cotizador», con `parts.quote_config.write`).
- **`getPartsPermissions().canConfigureFlow`** es la clave `flows.parts.write`
  (desde B2b), la misma que gatea la pestaña Repuestos de
  `/configuracion/flujos`.
