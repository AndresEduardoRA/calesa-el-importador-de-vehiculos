# Repuestos

Seguimiento de los repuestos que se compran para un vehículo o una unidad China: fases, documentos, compras, cotizador y stock.

Un **proyecto** (`part_projects`) es el vehículo, la unidad o la venta suelta; un **ítem** (`part_items`) es un repuesto, y es el ítem el que recorre el flujo de fases. Las reglas de negocio con su porqué están en [`DECISIONES.md`](../../../docs/DECISIONES.md) › «Repuestos» y «Flujos por origen»; acá va lo que hay que saber para tocar el código.

## Mapa

- Rutas en `src/app/(repuestos)/` (`repuestos/…` y `cotizaciones-repuestos/…`); fuera del group, `api/repuestos/documento-url`.
- `quote/lib/` es el motor del cotizador: puro (sin I/O ni React). El resto sigue la forma común (`actions/`, `queries/`, `lib/`, `components/`).

## Acceso: por clave, no por rol

La sección entra con `getEffectivePermissions().has('parts.project.read')`. `(repuestos)/layout.tsx` hace `requireProfile()` y `notFound()` **por todo el group**: las páginas no repiten la autenticación (el gate de `proxy.ts` se salta con un header de prefetch), así que sacarla del layout deja las rutas abiertas. La perspectiva simulada se aplica sola; el límite real es RLS y las RPC. Las claves de los botones salen de `queries/parts-permissions.ts`.

Sembradas en owner y admin, salvo `parts.cost.*` (sólo owner):

- `parts.project.read`: entrar y leer (incluido el celular del cliente).
- `parts.project.write`: proyectos, ítems, notas, borrar y stock. `parts.item.advance`: mover de fase, única puerta.
- `parts.document.write`: archivos (tabla y `parts/` del bucket). `parts.catalog.write`: catálogos. `flows.parts.write`: el flujo.
- `parts.cost.read` / `parts.cost.write`: compras, pagos y margen. Las actions de escritura exigen las dos.
- `parts.quote.write`: cotizar (aceptar pide además `project.write`). `parts.quote_config.write`: su configuración.

La navegación (`lib/parts-nav.ts`) recibe los permisos como **strings** desde el layout y cada lista resuelve sus grupos: los ítems llevan íconos (componentes) y Next no deja cruzarlos de Server a Client; los tests de unidad no lo detectan.

## Catálogos

Sin valores sembrados. Se escriben **sólo por las RPC** `*_parts_catalog_*` (espejo TS: `PARTS_CATALOGS`): la RLS también deja escribir directo, pero sin auditoría. Desactivar oculta sin romper lo ya usado; borrar lo frena cualquier FK, también una nueva.

## Proyectos e ítems

- **Vínculo**: `vehicle_id` (USA) **o** `china_unit_id`, nunca ambos y un proyecto por vehículo o unidad (triggers con mensaje legible; índice único de respaldo). `kind = 'loose_sale'` (venta suelta) no lleva ninguno, es inmutable y su `vehicle_label` es el texto fijo «Venta suelta». Un «externo» es un proyecto de vehículo sin vínculo, con etiqueta y VIN propios.
- **Lead**: elegirlo rellena el nombre del cliente y no copia el teléfono. Sólo se vincula uno que quien escribe ve (`trg_part_projects_lead_visible`, `SECURITY INVOKER`; «no existe» y «no lo ves» dan el mismo 42501). `vehicle_id` **no** tiene un guardián así: lo cubre sólo la action, leyendo por RLS (la unidad China sí lo tiene).
- **Vivo mientras se pueda leer, la foto cuando no** (`lib/vehicle-display.ts`): el proyecto guarda `vehicle_label` y `vin`. Un vehículo en la papelera (o que no se ve) no esconde el proyecto: se muestra la foto con «Vehículo no disponible». «Actualizar datos del vehículo» vuelve a copiarla. En una unidad China el rótulo es siempre la foto («Unidad k de n»).
- **Qué no se escribe directo**: `current_state_id`, `project_id`, `created_by` y `surplus_at`/`surplus_note` no tienen `GRANT UPDATE`; el alta sólo entra a una fase inicial y activa. **Una columna nueva de `part_items` no es editable hasta darle su grant.** Ningún DELETE directo de ítems, notas ni historial.
- **Borrar**: `delete_part_item` sólo sin historial ni notas (cuenta también las notas borradas); `delete_part_project` sólo sin ítems (cerrar, `closed_at`, archiva). Las dos traducen el 23503 de documentos, compras, pagos o cotizaciones.
- `price` es el total de la línea **al cliente**; ningún costo vive en `part_items`.
- **Contactos**: selectores por `parts_contact_options(propósito)` (puertos y naviera, por la oferta del flujo, `lib/port-options.ts`) y nombres por `parts_contact_names`. Lo guardado que salió de la oferta o del catálogo se sigue mostrando y no se pisa.
- Las FK de `part_items` a puertos y empresas son `SET NULL`: el aviso de impacto al borrarlos los cuenta bajo la RLS de `part_items` (quien no lee repuestos ve 0).

## Flujo y cambio de fase

Las fases son datos que se arman en `/configuracion/flujos?flujo=repuestos` (pantalla de `configuracion`); las RPC `*_part_state*` son gemelas de las de vehículos (`flow-config-twins.sql-parity.test.ts`). `part_state_allowed_roles` se escribe sólo por RPC.

- `change_part_item_state(item, destino, nota, fase_esperada)` es la única puerta; `change_part_items_state` la llama por ítem en un savepoint y devuelve `(item_id, ok, error_code, reason)` en el orden de entrada: los que fallan no frenan al resto. `p_expected_state_ids` es paralelo a los ítems.
- El conflicto es `PT409` (se reconoce con `@/lib/db-conflict`, no por el texto). Sin fase esperada no hay chequeo optimista.
- Los roles de la fase fallan con 42501, sin exención. Los mensajes de destino, transición y requisitos son los de vehículos, palabra por palabra y en el mismo orden (`part-item-state-twins.sql-parity.test.ts`).
- **Requisitos**: `document` (aprobados, vivos, del tipo y formato, entre `min_files` y `max_files`), `field` (claves `item.*` y `project.*`, catálogo `_part_state_requirement_fields()` con espejo `PART_FLOW_FIELDS`, evaluador `_part_item_field_is_set`; texto en blanco no cuenta, precio 0 sí) y `wait`.
  - `project.client_paid` es «existe al menos un pago». El evaluador corre como `DEFINER`, así que lee pagos que quien mueve no ve; su mensaje no puede llevar montos.
  - `project.vehicle_arrived` se cumple siempre en una venta suelta.
- **Esperas** (`wait_vehicle_state_id` o `wait_china_state_id`, exactamente una): «el vehículo o la unidad del proyecto llegó a esa fase», con la regla común de «llegó». No aplica en externo, venta suelta o vehículo ilegible. La pantalla las pide con `part_project_waits` y sólo las dibuja. Del sentido contrario (un vehículo o unidad que espera repuestos), ver «Destrabar una espera».
- La fase inicial y una fase con ítems, con historial o esperada desde otro flujo no se borran (23514).
- Los conteos de `/configuracion/flujos` salen de `part_flow_counts()` (`DEFINER`, sólo agregados): un `count` por RLS daría ceros falsos a quien sólo tiene `flows.parts.write`.

### Lo que la fase ya pide

- **No se vacía** (23514): mientras el ítem está en una fase, no se puede dejar vacío un `item.*` bloqueante que ella pide ni borrar un documento que exige. Tampoco pasarlo a «viaja con el vehículo» si el vehículo no tiene ese dato. No se evalúan los `project.*` ni los ítems en stock. El drawer lo anticipa (`itemPhaseLock`, `ITEM_REQUIREMENT_KEYS`). Para reemplazar un documento: subir, aprobar y recién borrar.
- **Fuera de regla**: lo que quede incumplido (requisito agregado, documento rechazado, transporte heredado que el vehículo vació, exceso de archivos) se lista con `part_item_out_of_rule` en el drawer y en el inspector de la fase; no mueve ni frena a nadie.
- **Ventana de contenedor** (`part_states.allows_container_assignment`): apagada, `trg_part_items_window_container` rechaza poner, cambiar o vaciar el contenedor **efectivo**. La pantalla lee la marca de la fase (`lib/item-container-window.ts`), no copia la regla: deja la celda de sólo lectura y deshabilita «Viaja con el vehículo» si encenderlo cambiaría el contenedor. Separarlo copia el del vehículo y nunca se bloquea. No frenan ni el stock ni un cambio hecho en el vehículo.

## Transporte: viajar con el vehículo

`transport_follows = 'vehicle'` hace que naviera, puertos, contenedor, salida y llegada estimada se **lean** del vehículo o la unidad, sin copiarlos: las seis columnas propias quedan vacías (CHECK). El trigger `enforce_part_item_transport_follows` vacía al encender, copia el vigente al separar o al mover a otro proyecto, y rechaza proyectos sin vehículo ni unidad. Vía, courier, tracking y bodega siguen siendo del ítem.

- **Todo lector del transporte de un ítem usa la vista `part_item_transport`** (`source`: `own | usa | china | missing`), nunca las columnas crudas: evaluador de requisitos, `part_container_groups`, `parts_contact_names`, `project-detail.ts`, `containers.ts` y `pedidos.ts`. La relación computada `part_item_transport(part_items)` permite pedirla junto al ítem (PostgREST no sigue la vista desde la tabla).
- **El filtro de la papelera está escrito en el cuerpo de la vista** (y en `part_projects_vehicle_status`): los evaluadores corren como `postgres` y la policy RESTRICTIVE no los alcanza.
- Quien lee repuestos ve el transporte, la unidad China y su historial **sólo si un proyecto los vincula** (policies aditivas «leer desde repuestos»).

## Hoja de pedidos (`/repuestos`)

- **`PEDIDOS_COLUMNS`** (`lib/pedidos-columns.ts`) es la lista y el orden del Excel del negocio; la usan esta hoja y la del proyecto, y un e2e la fija literal. No se agregan columnas como «Llegada» (dato del proyecto: va en la fila separadora) ni de documentos (indicador junto al botón de abrir).
- **Pagina por vehículo** (`PEDIDOS_PAGE_SIZE`), para que un bloque no se parta. Las dos consultas comparten la lista de `ItemCondition`, así conteo y filas no discrepan. Con filtros de ítem el join es `!inner`; sin ellos un proyecto sin repuestos aparece.
- Cerrados y stock se esconden salvo `?cerrados=1` / `?stock=1`. Ninguno cuenta como `hasItemFilters`: un proyecto con todo en stock sigue saliendo. Todo parámetro se valida en `lib/pedidos-filters.ts` antes de la query.
- «Quitar filtros» borra los params por nuqs: un `<Link href="/repuestos">` sin query haría que `useFilterMemory` restaure el filtro (igual en contenedores).
- El lote manda por ítem la fase en que se lo vio; el resultado se informa ítem por ítem (`MoveResultPanel`, `lib/batch-move.ts`).

## Detalle de un proyecto

- El estado del proyecto se deriva (`lib/project-status.ts`); el stock no cuenta.
- **Celdas**: se guarda al salir y una sola vez (Enter + blur no duplica); optimista, gana la última escritura por columna, sin aviso en vivo. `coerceItemFieldValue` valida en cliente y action. Un ítem en fase final sigue editable. Fechas como texto `dd/mm/aaaa`. Los números usan `XCell` en modo hoja: vacío es `—`, no `0`.
- **Drawer** (`?item=`, nuqs `shallow: false`): abrir y cerrar son navegaciones. La respuesta de una action que revalida trae la URL de antes y puede pisarlas, por eso `ProjectWorkspace` no llama a `router.refresh()` mientras navega y reintenta si el drawer queda sin línea de tiempo (`repuestos-drawer-carrera.spec.ts`). Los e2e esperan `data-item-state` con `e2e/fixtures/drawer.ts`.
- «Volver» usa `returnTo` con un `Link`, no `router.back()` (el historial tiene pasos del drawer).

## Llegada del vehículo

La regla es una sola, `part_projects_vehicle_status(ids)` (`SECURITY INVOKER`, columna `flow`), y la comparten la hoja, las tarjetas y el requisito `project.vehicle_arrived`.

- El esquema no distingue «Entregado» de otra fase final: quien terminó sin pisar la de llegada se lee «No llegó».
- La fecha manual (`vehicle_arrived_on`) vale para un externo o un vehículo ilegible; `setPartProjectArrivalDate` la rechaza para uno legible. Una unidad China no la tiene.
- El modo `unavailable` junta papelera y «sin acceso»: en la primera las esperas no aplican; en la segunda la base **sí** las aplica. El texto de la tarjeta habla de la papelera por eso.

## Destrabar una espera

Un vehículo USA o una unidad China puede esperar repuestos; la espera deja de aplicar al cerrar el proyecto o pasar los ítems a stock, con sólo `parts.project.write`. La pantalla lo lista y pide confirmar antes: `previewPartWaitLift({ projectId, itemId? })` → `part_wait_lift_preview` (sin `itemId`, cerrar; con él, ese ítem a stock), frase en `lib/wait-lift.ts`. No evalúa nada en TS. La base **no** exige la confirmación (la API la saltea); sí audita `flow_wait_lifted`. Si el preview falla, no se cierra ni se pasa a stock.

## Documentos

- `part_item_documents` espeja `vehicle_documents` con `part_document_types`. `uploaded_by` y la revisión los sella un trigger; el borrado suave es `delete_part_item_document`. No toca Storage (es evidencia).
- Objetos en `vehicle-files` bajo `parts/{proyecto}/{ítem}/…`; las policies de Storage separan por prefijo y las de logística excluyen `parts/`. Si el ítem cambia de proyecto, la ruta conserva el de origen (el CHECK sólo exige prefijo e id de ítem).
- Huérfanos (`queries/item-documents.client.ts`): los archivos se suben recién al confirmar; si falla la fila, se borra el objeto sólo si `storage_object_refcount` confirma cero referencias.
- La URL firmada se pide **por id de documento** (`/api/repuestos/documento-url`): la lectura del bucket no discrimina por ítem y la ruta no debe llegar al HTML.
- `lib/item-documents.ts` sólo dibuja lo que la base va a exigir; `part-item-documents.sql-parity.test.ts` le pasa los casos de la sonda.

## Compras, pagos y margen

- Tablas aparte (`part_purchases`, `part_project_payments`) porque la RLS no esconde una columna. **Una función o vista nueva que las lea se clasifica en `test/sql-parity/cost-readers.ts`** (el test falla hasta entonces).
- `created_by`/`updated_by` los sella un trigger; el ítem ligado a una compra es del mismo proyecto.
- El margen es **por moneda** (`part_projects_margin`, 42501 sin `cost.read` y `project.read`) y suma todos los ítems, en la fase que sea o en stock. El total de una compra sigue a cantidad × costo sólo mientras sea el derivado (`totalAfterEdit`).
- La página del proyecto **espera** las lecturas de costos, sin `<Suspense>`: en streaming la respuesta de una action a veces no llegaba a la pantalla compilada.
- Sin `cost.read` no se piden los datos, la ruta `compras` es 404 y no hay ítem de nav.
- Una empresa proveedora de compras no se borra (FK `RESTRICT` y trigger con mensaje); `contactos` cuenta con `part_company_purchase_count`.

## Contenedores

No hay tabla de contenedores ni marca «llegó»: se agrupa por número, sin distinguir mayúsculas ni espacios (`part_container_groups`, `INVOKER`, paginada por contenedor), y «Marcar llegó» es mover sus ítems con `change_part_items_state`. Se listan los que tienen algún ítem en fase no final (`?terminados=1` suma el resto). El selector de destino ofrece la **unión** de transiciones desde las fases de los ítems marcados (`arrivalDestinations`, `lib/containers.ts`); roles y requisitos los decide la base ítem por ítem. Los desmarcados no se mueven: su nota va a la bitácora (pide `parts.project.write`; si falla no deshace lo movido).

## Stock y venta suelta

- `mark_part_item_surplus` exige nota; el ítem sigue en su proyecto y en su margen. Reasignar, vender suelto y «Devolver» son **una sola RPC**, `move_part_item_to_project` (devolver = destino igual al origen).
- Las compras ligadas al ítem viajan con él aunque quien mueve no tenga `cost.*` (si no, el margen queda mal); `purchases_moved` es `NULL` sin `cost.read`.

## Cotizador

Dos bloques, importado y local, que se ven y se teclean como la planilla del negocio (teclado con `useSheetGrid`).

- **La foto manda**: `create_part_quote` guarda `config_snapshot` y todo cálculo de una cotización existente sale de ella (`parseQuoteSnapshot`), nunca de las tablas de configuración. Una nueva sin guardar usa la configuración viva (`queries/quote-config.ts`).
- La pantalla manda lo tecleado, **nunca un total**: la action calcula con el motor (`resolveForSave`). El motor trabaja en centavos enteros; el total queda `null` mientras falte un monto (p. ej. costo sobre el último tramo).
- Las dos tablas llevan costos: se leen con `parts.quote.write` o `parts.cost.read`; sin ninguna, 404.
- La bodega de origen (opcional, empresa compartida) se escribe aparte, después de `create_part_quote`.
- Guardar no es atómico (borrar, actualizar e insertar son escrituras por RLS) y gana la última. Un borrador se puede borrar; nada crea una `cancelled`.
- `accept_part_quote` crea un ítem por línea, es idempotente (`PT409`) y deja la cotización de sólo lectura. La hoja no expone cantidad ni condición (cantidad 1; se corrige en el ítem).

## Tarjeta «Repuestos» en las fichas

`VehiclePartsCard` (fichas de vehículo en `/vehiculos` y `/logistica`) y `UnitPartsCard` (ficha de unidad China) comparten `PartsProjectSummary`. Sin `parts.project.read` la query devuelve `null` y no se monta nada. Nunca muestran costos. Un fallo de lectura **no** es «sin repuestos»: pasan por `readWithRetry` y lanzan.

## Dependencias

Siempre por submódulo concreto, sin barrel.

- **Usa de** `auth` (perfil y permisos); `configuracion` (`lib/document-mime-groups`, `lib/flow-transport`, `queries/flow-transport`, `queries/exchange-rates`); `leads` (`lead-combobox`) y `vehiculos` (`vehicle-combobox`) en el alta; `china` (`components/pick`, `queries/unit-for-project`, `types`).
- **Expone a `china`**: `lib/item-documents`, `lib/catalog-entries`, `DocumentFileRow`, `DocumentRequirementRow`, `DocumentUploadForm`, `CatalogEntryRow`, `CatalogEntryForm` y `UnitPartsCard`. Cambiarlos cambia la ficha y los tipos de documento de China.
- **Expone a `configuracion`**: `lib/money` y `quote/lib/quote-snapshot`. La sección «Repuestos» de `/configuracion/cotizacion` es de esa feature; acá sólo vive el aviso «Falta configurar».
- Las fichas componen las tarjetas desde `app/`; `vehiculos` recibe un `ReactNode` y no importa de acá.
- Por RPC, sin import: `configuracion` (`part_flow_counts`, `part_item_out_of_rule`, `part_item_requirement_impact`) y `contactos` (`part_company_purchase_count`).

## Puntos de extensión

- **Columna de la hoja**: `PedidoItemRow`, `queries/pedidos.ts` y `PEDIDOS_COLUMNS`; un nombre de otra tabla va en `resolveNames`, acotado a la página.
- **Campo de un repuesto**: columna con `GRANT UPDATE`, `ITEM_FIELDS`, `ITEM_FIELD_GROUPS` y `queries/project-detail.ts`.
- **Origen nuevo de vehículo**: columna `*_id` con CHECK de exclusión en `part_projects`, rama en `part_projects_vehicle_status`, la vista y el trigger de transporte, modo en `lib/vehicle-display.ts` y policy de lectura aditiva.

## Tests

Las reglas de la base se prueban con `lib/*.sql-parity.test.ts`, cada uno con su sonda en `test/sql-parity/part*-probe.ts` (actores reales dentro de `BEGIN … ROLLBACK`); las fugas de costos, además, en `pnpm verify:leaks`. La concurrencia (`PT409` con dos conexiones) sólo la cubre `e2e/repuestos-movimiento.spec.ts`. El resto, `e2e/repuestos-*.spec.ts` y `china-repuestos.spec.ts`.
