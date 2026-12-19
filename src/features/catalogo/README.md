# Catálogo

Los orígenes China, Oficina y Dealer de `/vehiculos` (`?origen=`): autos por importar, autos en plaza y fichas de dealers de EEUU para cotizar.

| Origen    | Tabla              | Qué es                                                               | Eliminar            |
| --------- | ------------------ | -------------------------------------------------------------------- | ------------------- |
| `china`   | `catalog_vehicles` | Modelos por importar. Fetcher y editor viven en `cotizaciones/china` | Papelera            |
| `oficina` | `office_vehicles`  | Vehículos en la oficina, listos para vender                          | Papelera            |
| `dealer`  | `dealer_vehicles`  | Fichas de dealers de EEUU para la Compra dealer USA                  | Archivar (o borrar) |

El origen `usa` (default) es [`vehiculos`](../vehiculos/README.md): gira alrededor de la subasta (`lot` NOT NULL) y la logística,
y por eso un auto de oficina tiene tabla propia. `office_vehicles.source_vehicle_id` puede enlazar al importado del que salió; hoy
ninguna pantalla lo escribe.

## Contrato

- **Rutas**: `/vehiculos` (página compartida con `vehiculos`, que sólo carga los datos del origen pedido) y las fichas completas
  `/vehiculos/china/[id]` y `/vehiculos/oficina/[id]`. Dealer no tiene ficha propia: es el drawer `?dvid=`.
- **Las páginas** resuelven `canManage` (rol de la perspectiva: admin u owner), `canPublish` y `quoteReady`
  (`isQuotingReady`, global, no por origen) y los bajan por props.
- **Lo que toman otras features**: `cotizaciones`, el picker y el editor de Oficina y de las fichas dealer (mismo hook, queries y
  `lib/dealer-prices`); `buscador`, los tipos.
- `lib/quote-links.ts` arma el «Cotizar» de cada origen hacia `/cotizaciones/nuevo`; con `returnTo` se vuelve a la ficha.

## Dependencias

- `@/features/cotizaciones`, **en los dos sentidos**: acá se usan el fetcher y el editor de China (`catalog-actions`,
  `china/…`), `vehicle-type-pills`, `lib/vehicle-type`, el recálculo del precio público y sus tipos. Siempre submódulos.
- `@/features/vehiculos`: la papelera (`use-trash-confirm`) y `CotizacionesTab`. En las fichas completas la pestaña la compone la
  página y entra por `extraTabs`; el drawer dealer sí la importa. `vehiculos` no importa nada de acá.
- `@/features/auth` (`requireProfile`, `checkAdminOrOwner`, `requireRole`, permisos efectivos), `@/lib/images/*`,
  `@/lib/layout/perspective`, `@/lib/return-to`.

## Permisos

- Leer, todo usuario autenticado. Crear, editar y borrar fichas, fotos y archivos, **sólo dueño y admin sin bloqueo** (RLS por rol,
  sin clave de permiso). Las actions lo comprueban de nuevo como UX; manda la RLS.
- El asesor elige y vincula, no edita. **Publicar en el sitio es aparte**: la clave `vehicles.showcase.write` (`canPublish`), que un
  asesor puede tener. Viaja como flag propio por clientes, drawers y tabs; quien no lo pasa (el cotizador) no muestra «Vitrina».

## China y Oficina

- El vehículo abierto vive en la URL (`?cvid=`/`?ctab=`, `?ovid=`/`?otab=`). Cada origen tiene su `storageKey` de `FilterShell`
  (`lib/catalog-filters.ts`) para que sus filtros recordados no se mezclen.
- **Oficina** se pagina en el servidor (`queries/office-vehicles.ts`, portada en el mismo viaje); admin y owner ven también las
  inactivas. El picker del cotizador tiene su copia en `office-vehicles.client.ts`: si cambia el `SELECT`, cambian los dos.
- **China** se pide desde el navegador con `fetchCatalogVehicles`. Por eso `?cvid=` **sólo abre dentro de la página cargada**, y
  se limpia recién cuando el fetch terminó bien sin traerlo (`lib/china-detail-reconcile.ts`).
- La grilla de China no reutiliza `CatalogPickerList`: su API es «vincular a la cotización».
- **`is_active` no es «publicado»**: es si la ficha se ofrece al cotizar («Activo en el catálogo»).

### Campos internos de Oficina

`note` y `min_price_usd` (piso de negociación) nunca salen en una lectura de catálogo: la ficha se abre delante del cliente. Lo
sostiene el tipo (`OfficeVehicleCard` es un `Omit`) y sólo los traen las lecturas para editar. **Es ocultamiento en la app, no un
límite de seguridad**: la política de lectura es `USING (true)` y PostgREST los entrega a cualquier usuario autenticado.

## Vitrina web

Publicar es un tab propio («Vitrina», `PublishToWebPanel`), no un campo del editor: el editor guarda todo de una vez y corregir un
kilometraje mandaría el vehículo a internet. `actions/publish-actions.ts` escribe por la RPC `set_vehicle_showcase`, que valida la
clave y toca sólo las columnas de vitrina; las tablas siguen cerradas a admin y owner.

`lib/web-visibility.ts` espeja las vistas de `web` (badge «En la web», «No se ve», «Fuera de la web»):

| Origen  | Además de `is_public`, `is_active` y no estar en la papelera | `is_public` nace en |
| ------- | ------------------------------------------------------------ | ------------------- |
| China   | categoría activa y `web_settings.show_china`                 | `false`             |
| Oficina | `status = 'available'` y `web_settings.show_office`          | `true`              |

El precio público de Oficina **es** `price_usd`. China tiene `public_price_usd` y `public_price_note`, override de la base del
cálculo. Un vehículo vendido o reservado sale del sitio solo.

## Catálogo dealer

Tabla propia: no va a la papelera (se archiva; se borra sólo sin cotizaciones) ni se publica en el sitio. Decisiones:
[`DECISIONES.md`](../../../docs/DECISIONES.md) › «Compra dealer USA». El cotizador elige y vincula:
[`cotizaciones`](../cotizaciones/README.md).

### Lista y drawer

- La lista se lee desde el navegador con `hooks/use-dealer-vehicle-list` (el mismo del cotizador) y la RPC
  `search_dealer_vehicles`, que usa también el buscador global: una sola forma de buscar.
- **Un pedido por página**: portada dentro de la RPC, sin conteo; se pide `limit + 1`. El cursor es `created_at` **como texto**
  (un `Date` pierde microsegundos y repite o salta filas). El e2e exige un solo pedido.
- Cotas sólo en `lib/dealer-vehicle-limits.ts` (paridad con el SQL): página, tope de la RPC, tope de dibujo (al llegar, pide afinar
  la búsqueda), fotos por ficha y mínimo de letras para buscar.
- Ninguna revalidación alcanza esa lista: tras mutar se vuelve a pedir (`refreshToken`), sin `router.refresh()`.
- El drawer lo lee **el servidor por id** (`?dvid=` se escribe sin `shallow`), así abre aunque la ficha esté en otra página.
  «No existe» limpia la URL; «falló la lectura» ofrece «Reintentar».
- No marca «visitado» (`visited_items` no tiene ese tipo).

### Filtros

Estado, tipo y los de ficha se resuelven **en el servidor** dentro de la consulta por cursor: filtrar en el navegador una lista
paginada escondería fichas. `parseDealerFilters` descarta lo inválido; sólo viajan los parámetros con valor
(`dealerFiltersToRpcArgs`) y la clave de consulta sale de `dealerFiltersKey`. Las opciones vienen de `dealer_filter_facets()`; la
comparación es exacta, sin normalizar mayúsculas. Los multivalor van en CSV y una coma dentro de un valor viaja codificada
(`encodeDealerFilterValue`). `dealerPriceMatches` es el espejo de la regla de precio de la RPC.

### Precios y «Cotizar»

- `dealer_price_new_usd` y `dealer_price_used_usd` (`NULL` o `> 0`) con **una** `dealer_price_at`, que existe si hay algún precio;
  un trigger la pone en hoy al cambiar cualquiera. `invalidDealerPayload` espeja los `CHECK`.
- Qué precio entra lo decide `lib/dealer-prices.ts` y los muestra `components/dealer-price-summary.tsx`. Con los dos, se ofrece un
  «Cotizar» por condición; una ficha archivada no ofrece ninguno.
- El cotizador recibe los datos por la URL y vincula la ficha **sin aplicarla**: no pisa lo que ya trae.

### Lo que viaja a las cotizaciones

El drawer monta `CotizacionesTab` con `dealer_vehicle_id`. La portada llega a la tarjeta y al drawer de `/cotizaciones`; a
Compartir van **sólo las fotos** (nunca dealer, ubicación, enlace, VIN, nota ni precios sugeridos). Detalle:
[`cotizaciones`](../cotizaciones/README.md).

### Carga masiva

`pnpm importar:precios-dealer` (`--dry-run` primero) carga `scripts/datos/precios-dealer-usa.csv`. Idempotente por marca, modelo,
versión y año: en una ficha existente sólo cambia precios y fecha. Usa el cliente de servicio, así que valida autor y payload él
mismo (lógica en `lib/dealer-import.ts`).

## Fotos y archivos

Las cuatro capas contra huérfanos están en `.claude/rules/imagenes.md`. Lo propio de cada origen:

- **Oficina**: la ficha se guarda primero y las fotos después (si fallan, «Vehículo guardado; error en imágenes»).
  `syncOfficeImages` comprueba antes que la ficha esté viva (las imágenes no tienen RLS de papelera), borra y reinserta las filas y
  limpia por `storage_object_refcount`. Mandar a la papelera no toca Storage.
- **Dealer**: al revés, las fotos se suben **antes** de tocar la ficha; si una falla se descartan y no se guarda nada. Se asientan
  por diff, sólo con URL del bucket `dealer` (la RLS no mira la `url`), y el alta es todo o nada. Al borrar se leen las URL antes
  del `DELETE`.
- **China**: las fotos las sincroniza `cotizaciones`. La ficha técnica (`catalog_vehicle_files`, bucket privado `catalog-files`,
  URL firmada) es de acá: cada fila es dueña de su objeto, sin refcount.

## Storage: los 9 buckets del repo

Público o privado, compresión, huérfanos y prefijos de `vehicle-files`: `.claude/rules/imagenes.md`. Cada bucket tiene
`allowed_mime_types` y límite de tamaño (migraciones de storage; `dealer`, en la del catálogo dealer).

| Bucket                             | Quién sube                                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `avatars`                          | `src/lib/supabase/avatar.ts` (recorte propio)                                             |
| `catalog`                          | `cotizaciones` (fotos China)                                                              |
| `office`, `dealer`                 | esta feature                                                                              |
| `web-articles`, `web-testimonials` | `configuracion`                                                                           |
| `vehicle-files` (privado)          | `vehiculos`, `logistica` (documentos comunes), `repuestos` (`parts/`), `china` (`china/`) |
| `quote-files` (privado)            | `cotizaciones` (adjuntos)                                                                 |
| `catalog-files` (privado)          | esta feature                                                                              |

- Las fotos van comprimidas (`uploadImageByHash`, nombre por hash); los documentos, nunca.
- El `png` en los buckets de fotos es a propósito: el canvas cae a PNG si el navegador no codifica WebP.
- **Gate de fotos**: rechazar con `file.type && !file.type.startsWith('image/')`. Un HEIC puede llegar con `type === ''`; tiene que
  seguir hasta `compressImage`, que sabe si puede decodificarlo y da el mensaje.
- Un documento se valida (tipo y tamaño) antes de `upload()`.
