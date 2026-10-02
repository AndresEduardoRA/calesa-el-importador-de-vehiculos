# Repuestos

## Propósito

La sección **Repuestos**: el seguimiento de los repuestos que se compran para
cada vehículo (hoy un Excel). Diseño completo en
[`docs/repuestos-y-flujos.md`](../../../docs/repuestos-y-flujos.md); este
README describe **lo que existe** y se va completando paso a paso (§12, bloque B).

**Estado: B1 + B2 + B3 completos y B4a (la hoja de pedidos y el alta de proyecto).**
Existen la sección (`(repuestos)`, con layout, sidebar y nav móvil), los **cinco
catálogos propios** y su pantalla (`/repuestos/catalogos`), las claves de permiso
(`parts.project.read`, `parts.project.write`, `parts.item.advance`,
`parts.catalog.write` y `flows.parts.write`), el **flujo** (cuatro tablas, once
RPC y la pestaña Repuestos de `/configuracion/flujos?flujo=repuestos`, ver «El
flujo»), **la base de los proyectos y los ítems** (cuatro tablas, RLS por clave,
dos RPC de contactos y `delete_part_project`, ver «Proyectos e ítems»), **el cambio
de fase de un ítem** (`change_part_item_state(s)`, ver «Mover un repuesto de
fase») y, desde B4a, **`/repuestos`: la hoja de pedidos** con sus filtros, el
movimiento por lote y el **alta de proyecto** (ver «Pedidos»). **Todavía no hay**
el detalle de un proyecto ni el drawer de un repuesto (B4b), ni cotizador.

## Acceso: por clave, no por rol

A diferencia de `(logistica)` (que exige admin/owner), **la sección entra por
`getEffectivePermissions().has('parts.project.read')`**. Un rol aditivo sobre
asesor que tenga esa clave entra; owner y admin entran porque la migración
`20261002130000` se la concede (por `roles.key`), no por serlo.

| Clave                 | Qué hace hoy                                                                                                                                                                                                                                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parts.project.read`  | Entrar a la sección (`notFound()` en el layout si falta), mostrar el ítem «Repuestos» de la nav principal y leer los catálogos y, desde B3a, los proyectos, ítems, historial y notas (**incluido el celular del cliente**).                                                                                                                               |
| `parts.project.write` | Crear y editar proyectos, repuestos y notas (RLS), y borrar un proyecto sin repuestos (`delete_part_project`). **B4a:** el botón «Nuevo proyecto» de `/repuestos` (sin la clave no hay botón).                                                                                                                                                            |
| `parts.item.advance`  | Mover un repuesto de fase, solo o por lote (`change_part_item_state(s)`, 42501 sin la clave). Es la única puerta: nadie mueve por la API de otra forma. Si la fase destino restringe roles, hace falta además uno de ellos, **sin exención por dueño ni admin**. **B4a:** la selección y la barra de «Mover» de la hoja (sin la clave no hay checkboxes). |
| `parts.catalog.write` | Crear, renombrar, ordenar, desactivar y borrar valores de los catálogos. Sin ella, `/repuestos/catalogos` es de solo lectura.                                                                                                                                                                                                                             |
| `flows.parts.write`   | Configurar el flujo de repuestos (módulo «Flujos» de la matriz): entrar y editar la pestaña Repuestos de `/configuracion/flujos`, y ver su enlace en la sidebar.                                                                                                                                                                                          |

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
│   ├── item-actions.ts             # moveItemsToState → change_part_items_state, ítem por ítem (B4a)
│   └── project-actions.ts          # createPartProject: inventario o externo, cliente propio, lead opcional (B4a)
├── queries/
│   ├── parts-permissions.ts        # getPartsPermissions (botones) + los deny* de las actions
│   ├── parts-catalogs.ts           # getPartsCatalogs: los 5 catálogos + referencias por valor (server-only)
│   ├── part-states.ts              # getPartStates (cache): las fases, para dibujar y para elegir destino
│   ├── pedidos.ts                  # getPedidosData: una página de vehículos con todos sus repuestos (B4a)
│   └── pedidos-filter-options.ts   # fases, empresas por propósito (parts_contact_options) y vías
├── lib/
│   ├── pedidos-filters.ts          # params de la URL, esquema del panel y condiciones de la query (puro)
│   ├── pedidos-columns.ts          # PEDIDOS_COLUMNS: las columnas de la hoja, en orden (un solo lugar)
│   ├── vehicle-display.ts          # vivo vs. foto vs. externo (puro)
│   ├── batch-move.ts               # el resultado del lote ítem por ítem y el PT409 (puro)
│   ├── sheet-keys.ts               # teclado de la hoja (puro)
│   ├── parts-catalogs.ts           # PARTS_CATALOGS: clave, tabla, título y descripción de cada catálogo
│   ├── parts-catalogs.sql-parity.test.ts  # lista TS = lista cerrada de la base; gates de RPC y RLS
│   ├── catalog-entries.ts          # splitEntries / swapNeighborId / countLoadedCatalogs (puros, con tests)
│   └── parts-nav.ts                # PARTS_NAV ('Trabajo', 'Configuración'), isPartsNavActive, visiblePartsNav
├── types.ts                        # ActionResult, PartsCatalogEntry/Data, PartsPermissions
└── components/
    ├── nav/                        # PartsSidebar (escritorio) · PartsMobileNav (cajón < lg) · PartsNavList
    ├── catalogos/                  # CatalogosScreen (dueña del estado) → CatalogCard → CatalogEntryRow/Form
    └── pedidos/                    # PedidosScreen (dueña de la selección) → PedidosSheet → PedidoGroupHeader/PedidoCell;
                                    # BatchMoveBar · MoveResultPanel · NewProjectButton/Modal · PedidosFilteredEmpty ·
                                    # PedidosEmptyState (la guía cuando no hay nada cargado)
```

Rutas (en `src/app/(repuestos)/`): `layout.tsx` (el gate), `repuestos/page.tsx`
(la hoja) y `repuestos/catalogos/page.tsx`.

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
  precio). La pantalla ya ofrece «Dato». **`project.vehicle_arrived` entra con B5
  y `project.client_paid` con B7**: una clave que depende de algo que todavía no
  existe no se ofrece (`docs/DECISIONES.md`, B3b).
- **La pantalla** es la pestaña **Repuestos** de `/configuracion/flujos`
  (`?flujo=repuestos`), de la feature `configuracion`: la misma pantalla que
  vehículos, con la tabla de capacidades por flujo (`FLOW_CAPABILITIES`). Sin
  logística, demora, vitrina, portal ni «cuenta como llegada»; roles sólo por
  fase y sin exención (§4.3), con el aviso «nadie puede mover hasta acá». Entra
  quien tiene `flows.parts.write` (o es dueño/admin, en solo lectura); el
  enlace «Flujo de fases» de la sidebar sólo aparece con esa clave. Los tipos de
  documento que piden las fases se siguen cargando acá, en `/repuestos/catalogos`.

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
- **Ningún costo en `part_items`** (§6.2): `price` es el precio **al cliente**.
  Los costos son B7, con su propia política.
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
- **RPC de contactos (§3.4)**: `parts_contact_options(p_purpose)` y
  `parts_contact_names(p_ids)`, gate `parts.project.read` (sin ella, 42501).
  Devuelven **sólo `id` y nombre** de empresas compartidas (nunca teléfono, email
  ni notas); `names` se acota a los ids de la página y a empresas que algún
  repuesto usa, y sigue nombrando una empresa que pasó a privada.
- Lo que **no** está: `create_parts_contact`; cualquier DELETE de ítems, notas o
  historial (B8/B13 lo decidirán).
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
  requisito de **documento** **no se cumple nunca todavía**: `part_item_documents`
  nace en B6, y el mensaje lo dice con la cuenta —`Faltan documentos obligatorios
para "X": Factura (0 de 1)`—. **B6 reemplaza esa rama** por la cuenta real de
  archivos aprobados, vivos y de formato admitido.
- **La papelera no interviene**: ninguna de las tres funciones lee vehículos, así
  que un vehículo en la papelera no esconde el proyecto ni impide mover sus ítems
  (lo mide la sonda con las RPC reales de la papelera).
- Sin notificación ni bandeja al mover (§13: fuera de alcance).

## Pedidos (`/repuestos`, B4a)

La hoja principal: **una página de vehículos con todos sus repuestos**, como el
Excel. Lo que tiene que reconocer quien hoy trabaja en la hoja de cálculo.

- **Filas y columnas.** Cada repuesto es una fila; cada vehículo, una **fila
  separadora** (vehículo con su lote y VIN, cliente con su teléfono y cuántos
  repuestos trae). Las columnas salen de `PEDIDOS_COLUMNS` **en el orden de
  `docs/repuestos-y-flujos.md` §6.2** (repuesto, tipo, condición, cantidad, precio,
  fase, pedido, proveedor, bodega EEUU, transportista, tracking, vía, naviera,
  puertos, contenedor, país de origen, salida, llegada estimada, taller, llegada a
  taller, vencimiento AP, orden de origen, observaciones). ⚠ **El Excel no está en el
  repo**: ese orden es el del diseño, no una copia de la hoja. Si en la hoja real va
  otro, se cambia **sólo** en `pedidos-columns.ts`. Ningún costo (`price` es el
  precio al cliente; los costos son B7) y ninguna mención a embarques ni declaraciones.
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
  llegada al taller), más el buscador (descripción, tracking, orden de origen). Todo
  valor de la URL se **valida** antes de tocar una query (`lib/pedidos-filters.ts`):
  las listas sólo conservan uuids, las fechas tienen que existir en el calendario, los
  textos se acotan y sus comodines `% _ * \` se toman literales. Para esto el panel
  compartido ganó un tipo de campo **`text`** (`ui/filters`, aditivo): se confirma al
  salir del campo o con Enter, como el rango.
- **Un filtro que no devuelve nada** muestra «Ningún repuesto coincide con estos
  filtros» y **Quitar filtros** (`PedidosFilteredEmpty`, que borra los params por
  nuqs; **no** es un `<Link href="/repuestos">`: sin query, `useFilterMemory`
  restauraría el filtro que se quería quitar). Tres vacíos distintos: **nada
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

## Dependencias

- **De otras features**: `auth` (`requireProfile`, `getEffectivePermissions`,
  `ProfileProvider`), `configuracion` solo por enlace (`/configuracion/flujos`), y —el
  alta de proyecto, **composición de UI**, no una dependencia de datos— `leads`
  (`components/lead-combobox`, que llama a `searchLeads`) y `vehiculos`
  (`components/subs/vehicle-combobox`, que llama a `searchVehicles`). Ninguna
  importación contra el barrel de otra feature.
- **Compartido** (`src/components`, `src/lib`): `Drawer`, `Modal`/`useConfirm`,
  `Field`/`PageHeader`/`EmptyState`, `FilterShell` (con el tipo de campo `text`),
  `PaginationBar`, `SegmentedControl`, `navLinkClass`, `ThemeToggle`, `lib/db-conflict`,
  `lib/search-pattern`, `lib/layout/nav.ts` (el ítem «Repuestos» con
  `permission: 'parts.project.read'`).
- `configuracion` depende de `repuestos` por la **base de datos** (`part_flow_counts`),
  no por código.

## Tests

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
- `lib/pedidos-filters.test.ts`, `lib/vehicle-display.test.ts`, `lib/batch-move.test.ts`,
  `lib/sheet-keys.test.ts` (B4a), `lib/catalog-entries.test.ts`, `lib/parts-nav.test.ts`,
  `components/catalogos/catalog-card.test.tsx`; y el chip del campo `text` en
  `src/components/ui/filters/build-active-chips.test.ts`.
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
- E2E (`e2e/repuestos-flujo.spec.ts`, B2b): el owner arma las doce fases con sus
  transiciones por el selector `?flujo=repuestos` y borra una viendo cuántas
  transiciones se van; un rol aditivo que solo tiene `flows.parts.write` entra,
  ve sólo la pestaña Repuestos y edita (390 px, sin scroll de lado); un asesor
  sin ninguna de las dos claves recibe 404.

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
- **El detalle de un proyecto y el drawer de un repuesto** (B4b): cuelgan de
  `/repuestos/proyectos/[id]`; la fila separadora de la hoja ya tiene el `projectId` para
  enlazar y `returnTo` (`@/lib/return-to`) para volver.
- **Más rutas de la sección** (B3 en adelante): una página en
  `src/app/(repuestos)/` hereda el gate del layout; el ítem de nav va en
  `PARTS_NAV` (con `permission` si lleva clave propia). El enlace a
  `/configuracion/flujos?flujo=repuestos` ya está (con `flows.parts.write`, B2b);
  el de `/configuracion/cotizacion` se suma con `parts.quote_config.write` (B9).
- **`getPartsPermissions().canConfigureFlow`** es la clave `flows.parts.write`
  (desde B2b), la misma que gatea la pestaña Repuestos de
  `/configuracion/flujos`.
