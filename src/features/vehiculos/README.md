# Vehículos

Inventario de vehículos USA (alta y actualización desde Copart/IAAI, listado, fichas, pagos, documentos, gastos y margen) y la papelera de USA, China y Oficina.

La tabla es `vehicles`. Lo transversal a muchos vehículos (embarques, aduana, tableros) vive en
[`logistica`](../logistica/README.md); China, Oficina y Dealer, en [`catalogo`](../catalogo/README.md).

## Rutas y contrato

| Ruta                       | Qué es                                                                        |
| -------------------------- | ----------------------------------------------------------------------------- |
| `/vehiculos`               | Listado USA (la página la comparte con `catalogo`, por `?origen=`)            |
| `/vehiculos/usa/[id]`      | Ficha comercial: Resumen, Cotizaciones, Seguimientos, Vitrina y el lateral    |
| `/logistica/vehiculo/[id]` | Ficha logística (`VehicleLogisticsDetail`): fase, documentos, plata, bitácora |
| `/vehiculos/papelera`      | Lotes de la papelera y candidatos a borrar (los tres orígenes)                |

No hay ruta `editar`: el alta (manual o importada) vive en el cotizador USA y la edición monta el mismo `ScrapedVehicleModal`
en modo `'manual-edit'`, con `editDefaults` de `lib/vehicle-form-defaults.ts`. `components/vehicle-form/` son piezas sueltas de ese
modal. El formulario se arma con los descriptores de `lib/form-fields.ts`, y las columnas `image_url..image_url_5` sólo se conocen en
`lib/vehicle-images.ts`.

Lo que otras features toman de acá:

- `VehicleCombobox` (`components/subs/`): `chat`, `leads`, `logistica` y `repuestos`. Admite `excludeIds` y una fuente `search`
  propia (`logistica` ofrece sólo vehículos en una fase activa).
- `VehicleQuickDrawer` y `VehicleQuickDrawerBody`: `chat`, `cotizaciones` y `logistica`.
- `CotizacionesTab`: las fichas de China y Oficina (la compone la página) y el drawer dealer de `catalogo`.
- La papelera (`lib/trash.ts`, `actions/trash-actions.ts`, `components/trash/`): `catalogo` y `cotizaciones`.
- Alta, lookups, scrape, mezcla y clave de origen: `cotizaciones`. `getVehicleMargin`: `dashboard`. `lib/state-targets.ts`:
  `configuracion`. Documentos y queries logísticas de la ficha: `logistica`.

## Dependencias

- `@/features/logistica`: permisos, stepper, progreso y vencimiento de documentos, transporte, esperas, fuera de regla y alcance.
  Es **en los dos sentidos** (`logistica` también importa de acá): submódulos concretos, nunca el barrel. `VehicleTransportCard` es
  de `logistica`; acá sólo se monta (escribe quien tiene `logistics.transport.write`).
- `@/features/cotizaciones`: tipos, detalle de una cotización (`QuoteMasterDetail`, `QuoteMiniDetail`, `QuoteItemActionsPanel`),
  orden y parejas del listado, recálculo del precio público y `ScrapedVehicleModal`. También en los dos sentidos.
- `@/features/configuracion` (rótulos de datos y formatos de documento, transporte, defaults de cotización), `auth`
  (`requireProfile`, `getRoleSubjects`), `contactos` (categoría por uso) y `live` (`useLive`).

## Qué no se escribe desde acá

`authenticated` no tiene `UPDATE` ni `INSERT` de tabla sobre `vehicles`: tiene `GRANT` **por columna**.

- **La fase** sólo la escribe `change_vehicle_state()`. Un vehículo nace sin fase; mandar `current_state_id` en un `UPDATE` da
  `42501`, aunque sea el mismo valor.
- **Identidad, papelera, subasta automática, lead y vitrina** tampoco: `id`, `deleted_at`/`deleted_by`/`trash_batch_id`,
  `auction_auto_state_id`, `auction_processed_at`, `current_lead_id`, `is_public`, `public_highlight`, `public_price_usd`,
  `public_price_note`, `public_slug` y `source_key`. `created_by`, sólo en el alta. Cada una tiene su RPC, trigger o job.
- El precio derivado (`public_price_{from,to}_usd` y su sello) **sí** acepta `UPDATE` directo (`writePublicPrice`).
- **Una columna nueva necesita `GRANT INSERT (col)` y `GRANT UPDATE (col)`**, o no se edita por la API (lo nombra
  `lib/vehicle-phase-writes.sql-parity.test.ts`). Después: `pnpm gen:types`, descriptor en `lib/form-fields.ts` y la tarjeta de
  `vehicle-detail-sections/vehicle-overview-card.tsx`.
- **Lo que la fase pide no se vacía**: la base rechaza (`23514`, con vehículo, fase y requisito en el mensaje) vaciar el VIN,
  desvincular el cliente o dejar un documento por debajo de lo exigido. El mensaje se muestra entero. Un vehículo en la papelera
  queda fuera de la regla.
- `updateVehicleFromForm` escribe **todas** las columnas del formulario: el modal tiene que nacer de lo guardado.

## Actualizar un vehículo: el motivo de cada rechazo

Un `UPDATE` de 0 filas no es un error de Postgres. `explainZeroRowUpdate` (`queries/vehicle-update-access.ts`) relee con la sesión
de quien guarda y devuelve `reason`: papelera, bloqueado, otro dueño o `unknown`. `lib/update-failure.ts` espeja la policy
`"vehicles: editar"` (creador, admin u owner, sin bloqueo): si cambia una, cambia la otra. Las lookups (por lote, URL o VIN)
devuelven `updateBlock` para que el cotizador no ofrezca «Actualizar», y el lápiz de editar se oculta con el mismo criterio.

## Detectar el vehículo USA que ya existe: la clave de origen

`vehicles.source_key` (`copart:<lote>` | `iaai:<itemID>`) la deriva un trigger de `source_url`. `lib/source-key.ts` es el espejo TS
de `vehicle_source_key()`; `source-key.cases.ts` fija la paridad.

- **En IAAI `vehicles.lot` es el Stock #, y la URL trae el itemID.** Nunca se busca el itemID como lote: `auctionLotOf` devuelve
  `null`.
- El índice es **no único**: con varias filas vivas se elige una determinística (`lib/duplicate-detection.ts`) y se dice cuántas más
  hay (`extraMatches`). Por lote suelto presente en las dos plataformas, `ambiguous`. Antes de volverlo único:
  `scripts/auditoria-vehiculos-origen.sql` en 0 y su constraint en `classifyUpdateError`.
- Un VIN vacío no se consulta. Si el chequeo de duplicado falla, el scrape lo dice (`duplicateCheckFailed`).
- **En la papelera** las lookups no lo ven (RLS): `lookupTrashedListing` (RPC `vehicle_trash_lookup`) devuelve datos sólo a quien
  puede restaurar. Un error no es «no está».

## Actualizar desde un scrape: mezclar, no pisar

`getVehicleForScrapeUpdate` lee fila y fase; `lib/scrape-merge.ts` arma el formulario con lo guardado y el scrape encima. Si la
lectura falla, el modal **no se abre**.

- Un valor vacío o ausente del scrape nunca vacía (el modal lista lo que no vino). Gana el nuevo salvo `name`, que se conserva.
- `source_url` se conserva si tiene la misma clave de origen. Las fotos guardadas quedan y las nuevas llenan los huecos (máx. 5).
- Cambiar un VIN que la fase pide se avisa y se confirma.
- No se sabe qué se editó a mano (`last_scraped_at` existe y nadie la escribe): la red es el diff a la vista.

El proveedor está aislado en `lib/vehicle-auction/` (apibara.tech): `fetch.ts` transporta y `parse.ts` mapea; las actions no
parsean. El modo fixture es sólo del e2e y exige `APIBARA_FIXTURE=1` **y** `E2E_PROD=1`.

## Listado y drawer

- La card tiene altura fija y trae como máximo 3 cotizaciones por vehículo; lo demás se pide on-demand desde el drawer
  (`queries/*.client.ts`), sin engordar la query de la lista.
- Tabs del drawer: Resumen, Cotizaciones, Seguimientos, Logística (sólo admin/owner; resumen de lectura, «sin acceso» si
  `can_access_vehicle_logistics` dice que no) y Fotos. No tiene Vitrina: su cuerpo también lo monta el cotizador.
- «Cotizar» se deshabilita con el motivo si el cotizador no está configurado (`isQuotingReady`); no depende del rol.
- `CotizacionesTab` sirve a los cuatro orígenes: cambia `link` (`vehicle_id` | `catalog_vehicle_id` | `office_vehicle_id` |
  `dealer_vehicle_id`). USA usa `QUOTE_LINKS_SELECT` y repone el `vehicle`; los demás, `QUOTE_LINKS_COVER_SELECT`. Dealer ordena
  como `/cotizaciones` y no parte una pareja 20/40 entre páginas. «Nueva cotización» sólo aparece en USA.

## Ficha y ficha logística

La ficha USA muestra la logística **de lectura** (`getVehicleLogisticsReference`) más transporte, repuestos, cliente, intereses,
reservas, pagos (admin y owner) y acciones. Documentos, gastos, margen, notas y bitácora viven en la ficha logística, que da 404
sin acceso al vehículo. Ambas tienen el `StateChanger`. Las dos avisan:

- **Fuera de regla** (`PhaseOutOfRuleNotice`): está en una fase sin cumplir algo bloqueante; no se lo frena ni se lo saca. Un
  documento vencido se dice como vencido.
- **Esperas a Repuestos** (`EntityWaitsPanel`): lo que frena, por qué una espera bloqueante no aplica y las de fases ya pisadas.

Relaciones con embarque y declaración («Pertenece a»): README de [`logistica`](../logistica/README.md).

### Qué destinos ofrece el cambio de fase y por qué se atenúan

- `lib/state-targets.ts` espeja el gate de rol de `change_vehicle_state()`: owner/admin, o `logistics.state.transition.any` (no
  salta grafo ni requisitos); si no, el rol base en `coalesce(transición.allowed_roles, fase.allowed_roles)` (`'{}'` es «nadie
  más»); si no, un rol adicional concedido donde manda la regla. Rol real ∩ perspectiva. Lo fijan
  `state-targets.baseline.test.ts` y `e2e/roles-adicionales.spec.ts`.
- `lib/blocked-reasons.ts` da el motivo antes del clic, a la vista (no sólo en tooltip). Primero lo que la pantalla puede leer
  (documentos, datos, esperas); el resto lo llena `preview_vehicle_state_changes`, que corre la RPC real en sólo lectura y cubre a
  quien mueve el vehículo sin poder leer lo que lo frena. El rechazo de la RPC sigue siendo la verdad.
- Las pantallas cuentan como la base: un documento vencido no cubre, y un requisito puede ser un archivo o varios
  (`isMultiFileRequirement`; `max_files` NULL es «sin tope»). Requisitos y catálogos se editan en `configuracion`.

### Documentos

- Se suben y revisan desde el navegador (`queries/vehicle-documents.client.ts`), no por actions. Bucket privado `vehicle-files`.
- El borrado es suave (RPC `delete_vehicle_document`) y **nunca borra el objeto**: un documento común de embarque son N filas sobre
  un archivo, y es evidencia.
- El insert no encadena `.select()` (el id lo genera el cliente) y, si falla, retira lo subido.

### Gastos y margen

- Gastos: `actions/logistics-actions.ts`, borrado suave, tipo de cambio obligatorio en BOB, `amount_usd` generada. Ninguna columna
  los ata a un embarque o una declaración; el prorrateo se reconoce por la nota.
- `get_vehicle_margin()` valida el permiso **adentro** (PostgREST la expone); la query devuelve `null` ante cualquier error.
- «Desviación presupuestaria» (cotizado − real) y «Margen real» (venta − real) nunca se llaman «margen» a secas. Sin venta se
  dice «Sin venta registrada», jamás `$0`. El gasto interno (chapería propia) se muestra aparte del externo.

### Permisos

Nunca se compara `role` para escribir en logística: `getLogisticsPermissions()` (de `logistica`) da booleanos de rol real ∩
perspectiva. El alcance por vehículo es RLS (`can_access_vehicle_logistics`), y se pregunta antes para no confundir «sin acceso»
con «vacío».

## Pagos y reservas

- Registran y editan pagos el dueño y el admin no bloqueado, a su nombre; **eliminar es sólo del dueño** y la pantalla no lo
  ofrece.
- `addVehiclePayment` inserta en `vehicle_payments` y nada más (los tributos de una DUI son de `logistica`).
- **Confirmar un pago es un camino de ida desde la pantalla.** Sólo los confirmados cuentan para el total y el % de chapería. Quién
  y cuándo lo pone el trigger `trg_vehicle_payments_confirmation` (la tabla no tiene `GRANT` por columna que lo proteja). La action
  es idempotente.
- Confirmar la reserva ganadora (`confirm_reservation`, crea el pago del anticipo) es sólo del dueño.
- La conducta por rol la fijan las sondas `test/sql-parity/pagos-{admin,confirmacion}-probe.ts`.

## Visibilidad para el cliente (`is_client_visible`)

En `vehicle_documents` y `vehicle_follow_ups`: arranca en `false` y decide qué llega a `web.portal_snapshot()`. Se marca al cargar y
en el listado (historial de documentos y seguimientos); el checklist no lleva el interruptor. De los documentos, sólo salen los
tipos con `is_client_visible_allowed` (la factura de subasta revela el costo).

## Vitrina del sitio público

`web.vehiculos_usa` exige a la vez `vehicles.is_public` (nace en `true`), no estar en la papelera, una fase activa con
`is_public_listing` y `web_settings.show_usa`. El `JOIN` deja afuera al vehículo sin fase. `lib/web-visibility.ts` lo espeja y
redacta el motivo del badge.

Publicar, destacar y el override de la **base** del precio van por `set_vehicle_showcase` (`actions/publish-actions.ts`) con la clave
`vehicles.showcase.write`, no por rol: quien publica un vehículo ajeno no gana editarlo.

## Papelera

«Eliminar» en USA, China y Oficina manda a la papelera (30 días) y las cotizaciones ancladas viajan con su vehículo. Reglas
(bloqueos, roles, restaurar, purga): [`DECISIONES.md`](../../../docs/DECISIONES.md) › «Vehículos, catálogo y papelera».

- Se escribe **sólo por RPC**; `trash_vehicles` recalcula `trash_preview` adentro y compara la huella. La UI pinta lo que la RPC
  dice y no decide permisos. `delete_vehicle` delega en ella.
- Mandar y restaurar **no tocan Storage**.
- La RLS esconde la fila marcada hasta al admin: la lista se pinta con `trash_batches.summary`, grabado al marcar.
- Una función interna nueva (`_trash_*`) nace **sin `EXECUTE`** para `authenticated`: a la purga se entra sólo por
  `trash_purge_batch` (dueño) o `trash_purge_due` (job).

### Papelera: las esperas de Repuestos (H10)

Una espera de Repuestos a una fase del vehículo «no aplica» si éste no se puede leer (papelera o purgado): es diseño. Para que no
sea un atajo mudo, el trigger `trg_vehicles_trash_wait_lift` deja `flow_wait_lifted` en la bitácora y `previewTrash` agrega una
llamada a `vehicle_trash_wait_preview` (`waitLifts`, informativo). Si falla o falta `parts.project.read`, el diálogo sigue igual:
el bloqueo real lo da `trash_preview`.

### La purga (apagada)

Los jobs `papelera-purgar` y `papelera-storage-gc` se crean inactivos; prenderlos es de la persona.

- Dos fases porque Storage no se borra por SQL: la base encola en `storage_gc_queue` y borra filas; la edge function
  `trash-storage-gc` recuenta y borra los objetos por la API.
- `storage_object_refcount(bucket, path)` es el **único** mapa de quién referencia un objeto (lo usan la purga y las actions que
  borran fotos). Un bucket que no conoce levanta error: agregalo ahí al sumar uno que se borre.
- Cotizaciones antes que las raíces de vehículo (si no, revienta `quotes_final_requires_vehicle`).
- La auditoría de la purga cuenta cada tabla hija que destruye.

### Borrado por lotes

`trash_bulk_candidates(p_origin)` sólo **propone** (admin y owner); borra `trash_vehicles`. Un dato faltante nunca habilita, un
candidato con bloqueos o avisos se excluye sin forzar, tope 200 con `truncated`, y los márgenes viajan en la respuesta (la UI no los
duplica).
