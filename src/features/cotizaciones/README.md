# Cotizaciones

## Propósito

Cotizador de vehículos con **cuatro orígenes** (`quotes.import_source`):

- **`usa`**: importación desde subasta USA (remate, transporte, comisión, GA/IVA/ICE, póliza).
- **`china`**: importación desde China; calcula la póliza con el motor de USA y suma sus componentes.
- **`office`**: venta en plaza a precio cerrado (precio del catálogo Oficina menos descuento). Sin FOB, flete, impuestos ni póliza.
  Vender un vehículo de oficina como `china`/`usa`, mostrando el desglose de importación, también es válido.
- **`dealer`**: **Compra dealer USA**, sólo preventa y sin vehículo de inventario ([abajo](#compra-dealer-usa-dealer)).

Guarda cada propuesta como una `quote` y la lista con historial, comentarios, moderación, favoritos, adjuntos, comprobantes y
Compartir. La raíz es común; `usa/`, `china/`, `office/` y `dealer/` son los subdominios (`actions`, `components/quote/`, `hooks`,
`lib/build-quote-*`). Decisiones y sus porqués: [`DECISIONES.md`](../../../docs/DECISIONES.md) › «Cotizaciones, fórmulas y tarjeta» y
› «Compra dealer USA».

## Qué expone además del cotizador

- `components/`: `quote-quick-drawer` (el detalle), `quote-master-detail`, `quote-mini-detail`, `quote-item-actions-panel`,
  `quote-reference-combobox`, `formulas/` y `card-templates/` (se montan en rutas de `/configuracion`).
- `queries/`: `quote-select`, `quote-list-order`, `quote-detail.client`; `lib/quote-pairs`, `lib/vehicle-type`; `constants`, `types`.
- **El CRUD del catálogo China vive acá** (`catalog-actions.ts`, `china/components/quote/catalog-*`); lo usa `catalogo`.
- **El precio público** (`public-price-actions.ts`): lo disparan `vehiculos`, `catalogo` y `configuracion` al guardar un vehículo,
  publicar fórmula, mover el dólar o cambiar la holgura. Corre el motor real, nunca lanza y ante un fallo deja «sin precio», nunca uno
  viejo; el «recalcular todo» pagina por id. Ver DECISIONES › «Sitio público y portal».

## Rutas y flujo de datos

- `/cotizaciones`: `getQuotesList` → `QuotesListClient`, una `QuoteCard` por fila y **un solo** `QuoteQuickDrawer` fuera del map.
- `/cotizaciones/nuevo`: `getNewQuoteData()` y prefill desde `searchParams` → `NewQuoteSwitcher` (`switch` exhaustivo). Sin `settings` o
  sin la fórmula publicada de USA, China u Oficina muestra un aviso en vez de inventar números; la de dealer es opcional.
- `/cotizaciones/[id]/editar`: el mismo cotizador. Una final exige `requireRole('admin','owner')` **antes de renderizar**.
- No hay ruta de detalle de sólo lectura: el detalle es el drawer y «Ver ficha completa» (quien no puede editar) va a `/editar`.

El drawer abre sin fetch (la lista trae el `QuoteDetail`); adjuntos, comprobantes e historial se piden desde el navegador. Nunca
`Drawer` dentro de `Modal` ni de otro `Drawer`: los modales montan `QuoteQuickDrawerBody`.

## Los tres SELECT de `quotes`

`queries/quote-select.ts` es el único lugar con la lista de columnas:

| Constante             | Produce          | La usan                                                                                         |
| --------------------- | ---------------- | ----------------------------------------------------------------------------------------------- |
| `QUOTE_LINKS_SELECT`  | `QuoteWithLinks` | superficies de `vehiculos` USA; las fichas China/Oficina/dealer usan `QUOTE_LINKS_COVER_SELECT` |
| `QUOTE_DETAIL_SELECT` | `QuoteDetail`    | listado, historial del lead, última entregada, detalle por id y editor                          |
| `QUOTE_SHARE_SELECT`  | `QuoteForShare`  | `/compartir/[id]`: detalle más las fotos completas de cada catálogo                             |

- `QUOTE_LINKS_SELECT` omite a propósito el embed del vehículo USA y la moderación: quien lo usa ya está en ese vehículo.
- Una columna nueva va en `QUOTE_BASE_COLUMNS` (o en el bloque de detalle) **y** en el tipo (`types.ts`): el compilador no avisa.
- `QUOTE_SHARE_SELECT` embebe `office_vehicles` y `dealer_vehicles` dos veces, con otro alias sobre la misma FK: así las fotos completas
  no viajan en el listado. PostgREST no las ordena: se ordenan por `sort_order` en JS (`buildEditorQuote`).

## El vehículo de una cotización China, Oficina o dealer: portada en el listado, el resto al abrir Compartir

USA trae su vehículo en `vehicle:vehicles(...)`. Los otros tienen muchas fotos por vehículo, así que van en dos tiempos.

**1 · Listado: una portada por fila, en la misma query.** Toda query de **varias filas** con esos SELECT pasa por `onlyCoverPhoto`
(`order` + `limit 1` sobre `catalogCover.images`, `office.images` y `dealerCover.images`; PostgREST lo aplica por fila padre). Un embed
con fotos nuevo se suma a `COVER_EMBEDS`. El de dealer es lista blanca (título, año, fotos).

`resolveLinkedVehicle` (`lib/quote-linked-vehicle.ts`) lee nombre, año y portada según el origen, para la card y el drawer. Vínculo
puesto con embed `null` (en la papelera): rótulo sin foto. Una ficha dealer archivada conserva su portada.

**2 · Compartir: fotos y ficha bajo demanda.** `useShareLinkedVehicle(quote, requested)` lee sólo al abrir el modal
(`fetchShareLinkedVehicle`) y `toShareLinkedVehicle` rotula. **Lista blanca de columnas, nunca `*`**: esas tablas guardan FOB, precio de
compra, notas, VIN y placa, y el resultado va a un cliente. **Dealer aporta sólo las fotos**: el texto es su `summary`, que
`buildVehicleText` antepone a `linkedVehicle`; de la ficha no sale nada más. Ninguna plantilla de tarjeta usa las fotos.

## Cálculo y guardado: invariantes

- Los motores son funciones puras (`lib/build-quote-*`); la action **recalcula en el servidor** y usa la misma `*QuoteRow` al crear y
  al editar.
- **Un `UPDATE` ajeno afecta 0 filas sin error** (RLS): las actions piden `.select('id').maybeSingle()` y, sin fila,
  `quoteUpdateMissReason` distingue permiso de papelera.
- **Final**: exige vehículo (`assertFinalVehicleLink` es UX; el candado es el CHECK `quotes_final_requires_vehicle`) y sólo admin/owner
  la editan (trigger `trg_quotes_enforce_final`).
- **El total es la suma de las líneas redondeadas** (USA, dealer, China): `lib/card-lines.ts` es la única regla, compartida con la
  tarjeta. **En `unified` el motor recibe oficial = paralelo** (`engineOfficialDollar`), también en lo que se guarda; `rateForMode` es
  de presentación y no sirve para eso. Ver DECISIONES, 2026-11-11.
- **China**: `fob_or_msrp` del formulario es el MSRP (base de la póliza); la columna guarda la compra. Lo que se congela y se recupera
  sale de `CHINA_CONSTANT_KEYS`. El total «oficial» sale del snapshot (`chinaNominalTotalUsd`). Su póliza usa el motor de USA con los
  **params de China**: los tipos `UsaFormulaParams`/`ChinaFormulaParams` impiden cruzarlos.
- **Fórmula**: `quotes.formula_version_id` viaja con la cotización y se valida (`checkFormulaVersion`: existe y es del origen). Editar
  recalcula con **su** versión, nunca la vigente; `NULL` (anterior al versionado) se queda `NULL` y siembra con la publicada. La
  autoridad para recalcular es el snapshot.
- **Plantilla**: al revés, crear y **editar** fijan la `card_template_version_id` publicada vigente. No resolverla no tumba el guardado.
- **Vehículo vinculado (USA)**: «cotizado» (cualquier cotización visible por RLS) es informativo; «entregada» (`final` + `active`, también
  en Oficina) lleva aviso y manda. La cotización en edición no cuenta contra sí misma (`usa/utils/vehicle-quote-status.ts`).
  `queries/sold-vehicles.ts` usa la misma definición, sólo para unidades físicas, no para modelos China.
- **Actualizar un vehículo USA desde un scrape**: el modal abre lo guardado con el scrape encima y sin leer lo guardado no abre. El
  formulario usa `defaultValue`: cambiar una elección remonta desde el `FormData` vivo. Reglas en
  [`vehiculos`](../vehiculos/README.md) («Actualizar desde un scrape»).
- **Búsqueda de lote**: una situación a la vez, decidida en `usa/utils/quick-find-situation.ts`. En IAAI el número de la URL no es el
  lote. Si está en la papelera no se ofrece importar ni crear (DECISIONES, 2026-10-31).
- **Comprobantes** (sólo finales): el número sale de `next_invoice_number()`, no de una sequence. Anular no borra: la factura conserva
  su número.
- **Adjuntos**: bucket privado `quote-files`, sin comprimir; en una USA nueva el wizard los retiene hasta que existe la fila. Las fotos
  del catálogo China van al bucket `catalog`, comprimidas (`lib/catalog-images.ts`).

### Cotizar de nuevo y Editar: qué se hereda

Viajan los montos, tipos de cambio y constantes **guardados** (`list/lib/prefill-params.ts`, `lib/quote-edit-prefill.ts`), nunca los de
hoy. «Cotizar de nuevo» **no** hereda `kind` ni `invoice_*` (duplicaría un documento fiscal); el editor sí. Oficina no tiene snapshot:
lee columnas.

En USA y dealer, **USA → Chile** guarda en 0 lo que el tipo apaga (`USA_CHILE_ZEROED_FIELDS`, `lib/vehicle-type.ts`) y el prefill no lo
lleva. El valor tabla tecleado se guarda en `constants_snapshot.table_value_input`; sin esa clave reabre en 0 y, al cambiar de tipo,
`TableValueMissingNotice` avisa.

## Oficina: el tipo de cambio de presentación

**Lo mostrado y lo guardado difieren a propósito.** `computed_total_bob` está siempre al paralelo; el selector sólo cambia el display
(`officeDisplayRate`/`officeDisplayBob`, por donde pasan tarjeta, tasación y wizard). Cambiar la columna ensuciaría `quote_revisions`
con un precio que no cambió.

## Valores por defecto vs. valor de esta cotización

En el `XCell`, clic en número o badge cambia **sólo la cotización abierta**; el ⚙ (admin/owner) cambia el default global, con «Aplicar
también a esta cotización». El núcleo es `src/components/ui/x-cell.tsx`; `components/x-cell.tsx` lo conecta a `useLive` y
`QuoteDefaultsProvider`, que da permiso y **origen** (fuera del wizard, `canEdit: false`).

- **El ⚙ afecta a un solo origen y lo dice.** Una clave de cálculo publica la versión N+1 de la serie de ese origen; el mismo nombre en
  otro origen es otro valor. Modo de cambio, mostrar Bs y opciones visibles también son por origen (`app_settings`); los dos dólares y
  sus nombres son globales.
- El publish es optimista (falla si otro publicó) y **pisa el borrador abierto** de ese origen; `saveFormulaDraft` compara contra la
  publicada que vio el editor para no pisar al ⚙.
- Guardar un default no toca la cotización en curso: sólo mueve la referencia del indicador «modificado».
- La grilla de `/configuracion/cotizacion` (`components/formulas/`) usa el modelo de filas de
  `configuracion/lib/quote-formula-rows.ts`; los precedentes van por **id de fila**, nunca por etiqueta. La «unidad de ejemplo» no
  toca el borrador.
- Factores de depreciación: `DepreciationModal`, dentro del wizard; la baja es lógica (`is_active`) y el factor usado queda en el
  snapshot. Tablas de impuestos y transporte: inline en su modal. Actions en `configuracion/actions/`.

## Listado y detalle

- Filtros: `lib/quotes-filters.ts`, aplicados una vez en `queries/quotes-list.ts`. Orden: siempre `applyQuoteListOrder`, el mismo que
  `quotes_list_order_idx`; una pareja dealer no se parte entre páginas (`keepPairsTogether`).
- Tabs del drawer: `quote-quick-drawer-body.tsx`. «Cambios» sólo para autor y admin/owner (es quien lee `quote_revisions`);
  «Comentarios» y «Comprobantes» se ocultan en modo presentación.

## Exportar: dos puntos de decisión

| Pieza                                             | Decide                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------- |
| `lib/export-data.ts` → `buildAccordionExportData` | **qué** se pinta: ramifica por `import_source`                                  |
| `components/quote-export-template.ts` + plantilla | **con qué**: un solo `QuoteCard`, manejado por `cardDefinition` y `cardContext` |

La plantilla se resuelve aparte (`resolveCardTemplate`); si falta, se ve `CardTemplateUnavailable`. Un origen sin rama en el builder cae
en USA: tarjeta correcta con datos de otro origen. El editor (`/configuracion/cotizacion/plantillas`) está en
`components/card-templates/` y `lib/card-templates/`; reglas en DECISIONES › «Cotizaciones, fórmulas y tarjeta».

## Compra dealer USA (`dealer`)

Compra directa a un dealer en EE. UU.: se identifica por un título, es **sólo preventa** y la final se cotiza sobre el vehículo USA que
se crea al comprar. La base lo garantiza (`quotes_dealer_preventa_chk`, `quotes_dealer_container_chk`, `dealer-preventa.sql-parity`).

```
fee             = precio × fee%
transferencia   = (precio + fee) × transferencia%
lado EE. UU.    = precio + fee + transferencia + grúa + transporte + export híbrido + comisión + documentación
nacionalización = póliza manual ?? impuestos + despacho   (motor USA sobre el valor tabla; sin él, sobre el precio)
total Bs        = lado EE. UU. × TCP + nacionalización × TCO
total USD       = lado EE. UU. + nacionalización   (línea a línea, a dólar entero)
```

- Columnas como USA (`auction` = precio del dealer, `fob_or_msrp` = valor tabla): `computed_total_usd` suma nominal,
  `computed_total_usd_blue` total en paralelo, `computed_total_bob`. Con póliza manual las columnas de impuestos quedan `NULL`.
- Fórmula y plantilla propias (`dealer`); no lee claves de otro origen.
- Desde `/nuevo` sólo se crean **parejas 20/40 pies** (dos filas que la base exige iguales en lo compartido); las sueltas se editan.
- Puede vincular una ficha del catálogo dealer (`dealer_vehicle_id`), que **no** es un ancla de vehículo: elegirla pisa título y precio;
  abrir una cotización guardada nunca la aplica.

Pareja, ficha, precios nuevo/usado y prefills: [`docs/compra-dealer.md`](docs/compra-dealer.md).

### El tipo de vehículo de Compra dealer USA

`constants_snapshot.vehicle_type`, los cuatro de USA, uno por pareja. Lo aplica el **motor** (`effectiveDealerInputs`), así que
pantalla, columnas, tarjeta y tasación no divergen.

| Tipo                          | Documentación | Export híbrido | Factor DP        | Valor tabla, póliza, impuestos |
| ----------------------------- | ------------- | -------------- | ---------------- | ------------------------------ |
| Moto                          | 0             | 0              | tabla `usa_moto` | sí                             |
| Auto Gasolina (el de partida) | sí            | 0              | tabla `usa`      | sí                             |
| USA → Chile                   | 0             | 0              | 0                | todo 0, aun póliza manual      |
| Híbrido / Eléctrico           | sí            | sí             | tabla `usa`      | sí                             |

Todo cambio de tipo pasa por `dealerVehicleTypeChange` (traslada el DP y repone documentación y export); abrir una guardada no la
corre. Una fila sin tipo se deduce de su export (`storedDealerVehicleType`): nunca Moto ni USA → Chile.

### Tarifas de transporte

`DealerTransportModal` lee la ruta `dealer` de `transport_routes`; cada fila de `transport_rates` es un destino (`category`) con
`price_20` y `price_40` (`NULL` = sin precio; un CHECK impide mezclar con `office_price`/`client_price`). En la pareja la fila entera es
el botón y exige los dos precios; en una suelta, sólo el de su contenedor. Edita admin/owner, el asesor elige. «Falló la lectura»
(`loadTransportRoute` no traga el `error`) no se muestra como «sin ruta». Catálogo acotado por diseño.

## Puntos de extensión

- **Origen nuevo**: seguir [`docs/nuevo-origen.md`](docs/nuevo-origen.md); varias piezas faltan sin que nada falle al compilar.
- **Campo del cálculo**: motor → `components/quote/` → columna (`pnpm gen:types`) → `quote-select` y tipos → snapshot y export si se
  comparte → prefills.
- **Default editable nuevo**: ver [`configuracion`](../configuracion/README.md): clave clasificada (versionada o no), allowlist SQL y
  `defaultSetting` (o `formulaDefaultSetting`) en el `XCell`.

## Dependencias

Submódulos concretos, nunca el barrel de otra feature.

- **`share`**: `ShareModal`, editor, tipos `ShareableQuote`/`QuoteExportData`. `QuoteCard` vive acá y entra allá por props.
  `share/lib/quote-appraisal*.ts` define los tipos y los `lib/` homónimos de acá los producen (homónimos a propósito). No sumar las
  `sections` (se cuenta doble) ni tratar el CIF como tramo (es base imponible): DECISIONES › «Cotizaciones, fórmulas y tarjeta».
- **`configuracion`**: claves de fórmula y ajustes, actions de defaults, impuestos, transporte, depreciación y plantillas;
  `resolveTaxVehicleType`/`resolveTransportRate` **sugieren** en China (no al editar).
- **`catalogo`**: drawers de Oficina y dealer (queries, hooks, modales de alta/edición; acá no se reescribe su CRUD).
- **`vehiculos`**: alta, búsqueda, scraping, papelera y merge del vehículo USA.
- **`china`**: bloque «Unidades China» y rótulo «por unidad × N» en el drawer de una China final, sólo si la página le pasa
  `chinaAccess`. La cantidad vive en `china_quote_units`, no en `quotes`.
- **`logistica`** (enlace a la fase, según `useCanOpenVehicleLogistics`), **`leads`** (cliente), **`live`** (ocultar cifras),
  **`auth`** (perfil y perspectiva).
- **Consumida por** `catalogo`, `chat`, `configuracion`, `leads`, `logistica`, `vehiculos` y `src/app/`.
