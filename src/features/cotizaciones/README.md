# Cotizaciones

## Propósito

Cotizador de vehículos con **cuatro orígenes** (`quotes.import_source`):

- **`usa`** — importación desde subasta USA (subasta/FOB, transporte, comisión,
  impuestos GA/IVA/ICE, póliza).
- **`china`** — importación desde China; reutiliza el motor de USA para la
  póliza y le suma sus propios componentes.
- **`office`** — **venta en plaza a precio cerrado**: el vehículo ya está en
  Bolivia, publicado en el catálogo Oficina. Precio acordado − descuento, y
  nada más. Sin FOB, sin flete, sin CIF, sin GA/IVA/ICE, sin póliza.
- **`dealer`** — **Compra dealer USA**: un vehículo que se compra directo a
  un dealer en EE. UU. (hoja COTIZACIÓN del Excel oficial, filas 80-111). Sin
  vehículo vinculado —sólo un título— y **sólo preventa**: cuando se compra, se
  crea el vehículo USA y la final se cotiza ahí. Ver
  [Compra dealer USA](#compra-directa-usa-dealer).

Lo guarda como una `quote` y lo lista con historial, comentarios/moderación,
favoritos y adjuntos. Es la feature más grande del proyecto; está partida en
**cuatro subdominios** (`usa/`, `china/`, `office/`, `dealer/`) que comparten
la raíz.

Antes de que existiera `office`, un vehículo de oficina se vendía con
`import_source='china'|'usa'`, mostrándole al cliente el desglose de la
importación original del vehículo — costos internos que no le corresponden a
quien compra en plaza. Ese modo **sigue siendo válido** (el CHECK lo permite) y
es útil cuando se quiere justificar el precio; `office` es el otro modo.

## Estructura de carpetas

```
cotizaciones/
├── types.ts                     # QuoteWithLinks / QuoteDetail (tipos transversales), ExchangeMode, SelectedLead, ActionResult
├── constants.ts · depreciation.ts   # constantes de cálculo · tipos + helper de depreciación (los factores viven en BD)
├── actions.ts                   # moderación/comentarios/favoritos (report, invalidate, deleteQuote, addQuoteComment…)
├── catalog-actions.ts           # CRUD del catálogo China (categorías, vehículos de catálogo, imágenes)
├── queries/                     # lecturas server-only + clientes realtime (.client.ts)
│   ├── new-quote.ts             #   getNewQuoteData (settings + fórmulas publicadas + categorías + depreciación; el inventario USA no viaja: lo busca el drawer Vehículo)
│   ├── formula-versions.ts      #   getPublishedFormulaVersions · getFormulaVersionById (la de una cotización, aunque esté archivada) · checkFormulaVersion
│   ├── depreciation.ts          #   getDepreciationFactors (pills del wizard) · getDepreciationFactorRows (con id, para el editor)
│   ├── quotes-list.ts           #   getQuotesList (devuelve QuoteDetail), getQuoteDisplaySettings, getVehicleFilterInfo, favoritos
│   ├── quote-select.ts          #   QUOTE_LINKS_SELECT · QUOTE_DETAIL_SELECT · QUOTE_SHARE_SELECT (ver abajo)
│   ├── quote-for-share.ts       #   getQuoteForShare (QuoteDetail + fotos de catálogo China y de Oficina) para /compartir/[id]
│   ├── share-linked-vehicle.client.ts #  fetchShareLinkedVehicle: fotos completas + ficha del vehículo China/Oficina, al abrir Compartir
│   ├── quote-revisions.client.ts #  fetchQuoteRevisions (historial de ediciones, tab «Cambios»)
│   ├── quote-comments.client.ts · quote-attachments.client.ts   # fetch + realtime (cliente browser)
│   ├── vehicle-quote-history.client.ts   # otras cotizaciones del mismo vehículo (tab Historial)
│   ├── vehicle-quote-link-history.client.ts   # "cotizado"/historial del vehículo vinculado (wizard USA, ver abajo)
│   └── tax-reference.client.ts · transport-routes.client.ts
├── hooks/                       # use-quote-wizard, use-quote-attachments, use-tax-reference, use-share-linked-vehicle (el gate de Compartir)
├── lib/                         # poliza.ts, catalog-images.ts, quote-appraisal.ts y quote-appraisal-amounts.ts (ver Dependencias), quotes-filters.ts (panel del listado), formula-diff.ts (diffFormulaParams), formula-cell-format.ts (formateo de celdas de la grilla de fórmula)
│   ├── build-editor-quote.ts    #   aplana los tres orígenes al EditorQuote de share (fotos: columnas de vehicles / catalog_vehicle_images / office_vehicle_images)
│   ├── quote-linked-vehicle.ts  #   resolveLinkedVehicle / coverPhotoUrl: nombre + año + PORTADA por origen, para la card y el drawer
│   ├── share-linked-vehicle.ts  #   toShareLinkedVehicle: fila de catálogo China/Oficina → nombre, fotos y ficha rotulada para Compartir
│   └── export-data.ts           #   buildAccordionExportData: elige el BUILDER de datos por origen (hermano de resolveExportTemplate)
├── stores/                      # scraping-store.ts (zustand del scraping USA)
├── components/                  # compartidos entre subdominios (new-quote-switcher, tax-modal, client-assign-modal, quote-attachments-section, x-cell — envoltorio del núcleo `@/components/ui/x-cell`, ver «Valores por defecto vs. valor de esta cotización»)
│   ├── quotes-list-client.tsx · quote-card.tsx   #   listado clicable
│   ├── quote-quick-drawer/           #   detalle en drawer: cascarón + body (tabs) + footer + una tab por archivo
│   ├── quote-export-template.ts      #   resolveExportTemplate(import_source): elige la TARJETA (usa/china/office)
│   ├── quote-total-summary-card.tsx  #   resumen USD + Bs del wizard (compartido por los tres subdominios)
│   ├── quote-share-editor.tsx        #   puente 'use client' hacia el editor de share (le inyecta la tarjeta)
│   ├── quote-defaults-provider.tsx   #   contexto { canEdit, settings, depreciation, depreciationRows, source, published } que consume el XCell
│   ├── quote-default-modal.tsx       #   editor del valor por defecto global de una celda
│   ├── quote-mode-default-modal.tsx  #   ⚙ del wizard: modo / show_bob / visibilidad de tipos de cambio, SOLO del origen abierto
│   ├── quote-display-defaults-card.tsx  # los tres juntos (usa/china/office), en /configuracion/cotizacion
│   ├── transport-rates-table.tsx · transport-route-meta.tsx  # tabla de tarifas editable (USA + China); la meta también la usa dealer
│   ├── depreciation-modal.tsx        #   modal del wizard (disparador junto a las pills «Factor DP»): tabs usa/usa_moto o solo china
│   ├── depreciation-table-editor.tsx  #   tablas reusadas por el modal, filtradas por el prop `scopes`
│   └── formulas/                      #   grilla admin de fórmula versionada (/configuracion/cotizacion)
│       ├── formulas-admin.tsx         #     FormulasAdmin: historial/borrador/publicar/revertir por origen — dueño del estado
│       ├── formula-grid.tsx           #     FormulaGrid: selección + unidad de ejemplo (sandbox) + cálculo en vivo, arma el layout
│       ├── formula-grid-table.tsx     #     la grilla: bandas/filas/celdas, trazado de precedentes
│       ├── formula-totals-panel.tsx   #     panel «Totales» USD/BOB + desglose
│       ├── formula-detail-panel.tsx   #     panel «De dónde sale»: fórmula/precedentes/aviso de clave compartida
│       ├── formula-client-preview.tsx #     vista previa «como la ve el cliente»: QuoteTotalCard + selector de modo + cuenta especial
│       ├── formula-exchange-legend.tsx #    los 4 modos de tipo de cambio y la cuenta especial, al lado de sus controles
│       ├── formula-history-list.tsx   #     historial completo: borrador/publicada/archivadas + revertir
│       ├── origin-tabs.tsx            #     selector USA/China/Oficina, marca el tab con cambios sin guardar
│       ├── office-empty-state.tsx     #     Oficina no tiene fórmula: por qué, explicado
│       └── publish-confirm-modal.tsx  #     nota obligatoria + antes/después sobre una cotización de referencia
├── list/                        # piezas del ítem de cotización
│   ├── components/quote-item/   # comentarios, modales de confirmar/reportar, utils del snapshot
│   ├── components/status-semaphore.tsx
│   ├── hooks/                   # use-quote-comments, use-quote-item-actions
│   └── lib/                     # comment-tree.ts, prefill-params.ts
├── usa/                         # subdominio USA
│   ├── actions/quotes.ts        #   saveQuote, getDeliveredQuoteForVehicle
│   ├── components/quote/        #   index (wizard) + secciones/modales + vehicle-section/
│   ├── lib/                     #   build-quote-usa(.export-data), export-data
│   ├── utils/                   #   prefill, url helpers, vehicle-quote-status (excludeQuote, isDeliveredQuoteEntry)
│   └── types.ts
├── china/                       # subdominio China (misma forma que usa/)
    ├── actions.ts               #   saveChinaQuote
    ├── components/quote/         #   index + advanced-config + catalog-picker/vehicle modals + total/transport/commission
    ├── hooks/use-china-quote.ts
    ├── lib/                      #   build-quote-china(.export-data), catalog-vehicle-draft
│   ├── queries/catalog-vehicle-images.client.ts
│   └── types.ts
├── office/                      # subdominio Oficina (venta en plaza)
│   ├── actions.ts               #   saveOfficeQuote, updateOfficeQuote
│   ├── components/quote/        #   index (wizard) + catalog-tab/catalog-picker-list/
│   │                            #   office-catalog-card (calco China)
│   ├── hooks/use-office-quote.ts
│   ├── lib/                     #   build-quote-office(.export-data)
│   └── types.ts                 #   OfficePrefill, OfficeState
└── dealer/                      # subdominio Compra dealer USA (sin vehículo, sólo preventa)
    ├── actions.ts               #   saveDealerQuotePair, updateDealerQuotePair (RPC) y updateDealerQuote (suelta); fijan la plantilla de tarjeta
    ├── components/quote/        #   index (cotizador de la pareja, alta y edición) + advanced-dealer-config («avanzado») + dealer-total-card
    │                            #   + transport-modal / transport-rates-dealer-table (tabla de destinos con precio 20/40 pies)
    │                            #   + catalog-tab / catalog-picker-list / dealer-catalog-card / catalog-detail-body (el drawer «Catálogo dealer», D3)
    ├── hooks/use-dealer-quote.ts #  estado y guardado; selectDealerVehicle / unlinkDealerVehicle y el estado de la ficha vinculada
    ├── lib/build-quote-dealer.ts #  motor puro + pareja (dealerPairRows, dealerPairUpdateArgs…) + tests dorados del Excel
    ├── lib/dealer-vehicle-selection.ts # qué pisa elegir una ficha (dealerVehicleSelection), soltarla y el tipo que llega por la URL
    ├── lib/dealer-save-error.ts #  el 23503 de la FK de la ficha, traducido
    ├── lib/build-quote-dealer-export-data.ts # tarjeta, grupos de pago y texto de Compartir
    ├── lib/dealer-pair-columns.ts #  qué columnas comparten las dos filas y cuáles lleva cada contenedor (espejo del SQL)
    ├── lib/dealer-pair-edit.ts  #   la pareja leída por el editor (dos filas + el token `updated_at`)
    ├── lib/dealer-prefill.ts    #   «Cotizar de nuevo» y Editar (cotización ↔ URL ↔ cotizador)
    └── types.ts                 #   DealerPrefill, DealerState
```

`office/` es deliberadamente más chico que sus hermanos: no tiene `queries/`
propias (su `catalog-tab`/`catalog-picker-list` consumen
`catalogo/queries/office-vehicles.client.ts`, ver [Dependencias](#dependencias)),
ni configuración avanzada, ni constantes congeladas, ni modales de costo. Sí
tiene, desde la paridad con el catálogo China, paginación server-side y
maestro-detalle para su propio vehículo vinculado (alta/edición reusando los
componentes de `catalogo`, nunca reescritos acá).

## Flujo de datos

Tres rutas bajo `src/app/(dashboard)/cotizaciones/`, todas Server Components
que delegan en `queries/` (nunca consultan Supabase directo):

- **`page.tsx` (listado)**: `getQuotesList({...})` (paginado + filtros) +
  `getUserFavoriteQuoteIds` + `getQuoteDisplaySettings` +
  `getVehicleFilterInfo`. Baja todo a `QuotesListClient`, que renderiza una
  `QuoteCard` por fila y **un solo** `QuoteQuickDrawer` fuera del map.
- **`nuevo/page.tsx` (crear)**: `getNewQuoteData()` (ajustes del sistema, las
  fórmulas publicadas, catálogos y factores de depreciación activos) +
  prefill desde `searchParams`; pasa todo a `NewQuoteSwitcher`, que elige el
  wizard `usa/`, `china/`, `office/` o `dealer/` con un `switch` exhaustivo. Si
  falta `settings` **o** la fórmula publicada de USA, China u Oficina, la
  página muestra una tarjeta en vez de calcular con números inventados; la de
  Compra dealer USA es opcional (sin ella, esa opción se ve deshabilitada).
- **`depreciacion/page.tsx` (editor)**: ruta propia, solo admin/owner
  (`requireRole`). `getDepreciationFactorRows(true)` (incluye inactivas) +
  `DepreciationTableEditor`; el enlace desde `nuevo/page.tsx` sale de la
  perspectiva, igual que `canManageCatalog`.

No hay ruta de detalle: el detalle es el drawer del listado
(`components/quote-quick-drawer/`), con seis tabs — Resumen · Desglose ·
Historial del vehículo · Comentarios · Adjuntos · Moderación. Abre sin fetch
porque `getQuotesList` ya trae el `QuoteDetail` completo; solo los adjuntos y el
historial se piden on-demand desde el browser (`*.client.ts`). El mismo _body_
lo monta el modal «Última cotización entregada» del cotizador — nunca un
`Drawer` dentro de un `Modal`.

Cálculo: los wizards (`usa|china/components/quote/index.tsx`) mantienen el
estado del formulario vía hooks (`use-quote-wizard`, `use-china-quote`) y
calculan en cliente con `lib/build-quote-usa|china.ts` (funciones puras). Al
guardar, `saveQuote`/`saveChinaQuote` (`'use server'`) persisten la `quote` +
snapshot de constantes y hacen `revalidatePath`. Comentarios y adjuntos usan
clientes realtime (`*.client.ts`) suscritos vía Supabase channels; la moderación
(`actions.ts`) revalida y el cliente hace `router.refresh()`.

**Dos buckets de Storage propios de esta feature** (tabla completa de los 8
buckets del repo, con compresión/MIME/HEIC, en
[`catalogo/README.md`](../catalogo/README.md#storage-los-8-buckets-del-repo-auditoría-2026-09-17)):
`quote-files` (privado, documentos — factura/otro adjunto de una cotización,
`queries/quote-attachments.client.ts#uploadQuoteAttachment`; valida tipo/tamaño
con el mismo `validateFile` que `vehicle-files`/`catalog-files` antes de subir,
agregado en la auditoría de 2026-09-17 — antes subía sin validar) y `catalog`
(público, fotos del catálogo China, comprimidas con `compressImage` antes de
subir vía `lib/catalog-images.ts` → `@/lib/images/uploads`).

## Los tres SELECT de `quotes`

`queries/quote-select.ts` es el único lugar donde vive la lista de columnas.
Son **tres** y no uno porque hay dos formas de cotización, que espejan los tipos
de `types.ts`:

| Constante             | Produce          | La usan                                                                                                                                                                                            |
| --------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `QUOTE_LINKS_SELECT`  | `QuoteWithLinks` | `vehiculos/queries/vehicles-list.ts` (+ `vehicle_id`) y `vehicle-quotes.client.ts`                                                                                                                 |
| `QUOTE_DETAIL_SELECT` | `QuoteDetail`    | listado, historial del lead y «última cotización entregada» — las tres abren el mismo drawer; y la pestaña Cotizaciones de las fichas China/Oficina (`vehiculos/queries/vehicle-quotes.client.ts`) |
| `QUOTE_SHARE_SELECT`  | `QuoteForShare`  | `/compartir/[id]` (detalle + fotos del catálogo China y del catálogo Oficina)                                                                                                                      |

La diferencia no es cosmética: `QUOTE_LINKS_SELECT` **omite a propósito** el
embed `vehicle:vehicles(...)`, la moderación y `participation_guarantee_percent`.
Las superficies de `vehiculos` ya están en el contexto de un vehículo, así que
traer sus 25 columnas por cada cotización de cada fila del inventario sería
repetir el mismo objeto N veces para nada. Si hace falta una columna nueva en
todas, va en `QUOTE_BASE_COLUMNS`; si sólo la usa el drawer, en el bloque de
`QUOTE_DETAIL_SELECT`.

**Por qué `QUOTE_SHARE_SELECT` embebe `office_vehicles` DOS veces.** El embed
`office:` (que vive en `QUOTE_DETAIL_SELECT`, y por lo tanto lo carga el listado
entero) trae solo los campos de identificación. Las **fotos** las necesita
únicamente el editor de compartir, así que entran por un segundo embed con otro
alias sobre **la misma FK**:

```
officeImages:office_vehicles(images:office_vehicle_images(url, sort_order))
```

Sumarlas al embed `office:` habría cargado las fotos de cada fila del listado
para nada. Verificado contra PostgREST: **el alias alcanza, no hace falta
desambiguar la FK con `!fk`**. Y las imágenes **vuelven desordenadas** —igual que
las del catálogo China—, por eso `buildEditorQuote` las ordena por `sort_order`
en JS y no en la query.

## El vehículo de una cotización China, Oficina o dealer: portada en el listado, el resto al abrir Compartir

Una cotización USA trae su vehículo en `vehicle:vehicles(...)` (una foto en
`image_url`). China y Oficina viven en otras tablas con **muchas** fotos por
vehículo, y el listado puede tener decenas de miles de filas. Por eso el
contrato tiene dos tiempos:

**1 · En el listado: UNA foto de portada por fila, en la misma query.**
`QUOTE_DETAIL_SELECT` embebe `catalogCover:catalog_vehicles(description, year,
images:catalog_vehicle_images(url, sort_order))`, suma `images:office_vehicle_images(...)`
al embed `office:` y, desde D4, `dealerCover:dealer_vehicles(title, year,
images:dealer_vehicle_images(url, sort_order))` (la ficha del catálogo dealer: **lista blanca de
título, año y fotos**, también en `QUOTE_LINKS_COVER_SELECT`). Quien lista llama a `onlyCoverPhoto(query)`
(`queries/quote-select.ts`), que agrega `order=sort_order,created_at` y `limit=1`
sobre `catalogCover.images`, `office.images` y `dealerCover.images` (sin esta última cada
cotización dealer arrastraría hasta 12 fotos por fila; lo fija `quote-select.test.ts`). **Verificado contra PostgREST: el
`order`/`limit` de un embed anidado se aplica por fila padre**, no al total —
dos cotizaciones del mismo modelo con tres fotos volvieron con una cada una. No
hizo falta una columna de portada denormalizada ni una función SQL. Va en las
tres ramas de `getQuotesList`, en el historial de cotizaciones del lead y en la
pestaña Cotizaciones de las fichas China/Oficina/dealer (las queries de varias filas). Las de una sola fila (`fetchQuoteDetailById`, el
editor) no la aplican: traen todas las fotos de UN vehículo, que no escala con
nada. Medido sobre 20 filas con 8 fotos cada una: China +229 B/fila, Oficina
+186 B/fila (una URL más las columnas nuevas); sin `onlyCoverPhoto` serían +1 314 B y +1 264 B.
Dealer, a 50.000 fichas y 5.000 parejas (`scripts/medicion-dealer-fotos-listado.sql`): **+~200 B por fila que
nombra una ficha** (la página de 20 crece de 2 a 4 KB; sin `'dealerCover.images'` serían +5 y +12 KB), la página 1
sigue en Index Scan sobre `quotes_list_order_idx` sin Seq Scan y el embed no agrega pedidos por fila: una lectura por
ficha distinta, por su clave primaria. Una página muy profunda paga el embed también por las filas que salta
(`DECISIONES.md`, 2026-11-05).

`resolveLinkedVehicle(quote, { seesTrash })` (`lib/quote-linked-vehicle.ts`) lo
lee todo por `import_source`: **nombre, año y portada** de USA, China u Oficina.
Elige la portada en JS (`coverPhotoUrl`, menor `sort_order`), así que no depende
de que la query la haya acotado. Lo usan `toQuoteCardVM` (la foto de la card y la
línea «modelo (año)» bajo el título, **todos menos USA**) y el drawer
(`ResumenTab`, que usa la portada sólo cuando no hay `appraisal.vehicle`, o sea
fuera de USA). Si el vínculo está puesto pero el embed vino `null` (el vehículo
está en la papelera) el nombre es el rótulo de `linkedVehicleName` — el mismo que
`/compartir/[id]` —, sin foto; y sin vínculo, `null` y el placeholder `Car` de
siempre. **Dealer**: una ficha no va a la papelera (se archiva), así que no hay rótulo de «escondido», y una
**archivada conserva su portada** (el vínculo de una cotización no depende de que la ficha siga ofrecida
para elegir); sin fotos, el placeholder. Las dos versiones de una pareja llevan la misma ficha (columna
compartida), así que las dos tarjetas muestran la misma portada. El `<img>` es el mismo de la card USA (sin `loading="lazy"`).

**2 · Al abrir Compartir: todas las fotos y la ficha.** El listado **no** trae
las fotos completas ni las características. `useShareLinkedVehicle(quote,
requested)` pide recién cuando `requested` es `true` —`attachmentsRequested` en
la card, `shareOpen` en el drawer y en el panel de acciones: el mismo gate que
los adjuntos y la plantilla— una lectura `*.client.ts` por modelo
(`fetchShareLinkedVehicle`) y devuelve la cotización con `linkedVehicle` puesto,
lista para `ShareModal`. `toShareLinkedVehicle` (`lib/share-linked-vehicle.ts`)
es el adaptador por origen: fotos ordenadas, y la ficha **ya rotulada** (`Año:
2025`, `Combustible: Híbrido enchufable`) con el vocabulario de
`china/lib/catalog-vehicle-options`. **Lista blanca**: la lectura pide columnas
con nombre, nunca `*`, porque esas tablas guardan FOB, precio de compra, notas,
VIN y placa y el resultado se manda a un cliente. USA no pasa por acá.

**Dealer (D4): la ficha aporta sólo las fotos.** `shareLinkedVehicleKey` gana `dealer:<id>` y `fetchShareLinkedVehicle`
pide una sola columna, `images:dealer_vehicle_images(url, sort_order)` (`ShareDealerRow`): el texto de una Compra
dealer USA sigue siendo su resumen (`dealerShareSummaryOf`), y `buildVehicleText` hace **mandar al `summary` sobre el
`linkedVehicle`**, así que la ficha no aporta ni una característica. Eso cierra de raíz la fuga del dealer, la ubicación,
el enlace, el VIN, la nota y el precio sugerido (el que le pagamos al dealer). A diferencia de las ramas de China y
Oficina, **ésta lee `error` y lo lanza** (el hook lo convierte en «sin fotos»). **«Las dos»**
(`share-dealer-pair.ts`) le da a la hermana el `linkedVehicle` de la abierta —el vínculo es de la pareja—, y sólo si las
dos nombran la misma ficha. `/compartir/[id]` lee `dealerImages` (otro alias sobre la misma FK, como `officeImages`) y
`buildEditorQuote` ya no le da `[]` a dealer. Ninguna plantilla de tarjeta usa imágenes: las fotos se ven en la pestaña
«Fotos» del modal y en el panel del editor, no dentro de la tarjeta que se rasteriza.

## Cotizar de nuevo: qué se hereda y qué no

`list/lib/prefill-params.ts` serializa una cotización guardada a los inputs del
wizard, y `usa/utils/prefill.ts` la hidrata de vuelta.

- **Se heredan** los montos, los tipos de cambio y **todas las constantes del
  cálculo** — incluidas las de China, que se recuperan de
  `china_snapshot.constants_used` vía `CHINA_CONSTANT_KEYS`. Sin eso el wizard
  caería en `defaultChinaInputs(settings)` (los valores globales de hoy) y
  recotizar una cotización vieja daría otro total sin avisar, que es justo lo
  que el snapshot existe para impedir.
- **No** se heredan `kind` ni `invoice_*`. «Cotizar de nuevo» crea una
  cotización NUEVA: arrastrar el estado `final` y el número de factura
  duplicaría un documento fiscal en dos cotizaciones distintas. El **editor**
  (`/cotizaciones/[id]/editar`) sí los recibe, por props.
- **USA → Chile** guardó en 0 lo que el tipo apaga: el factor DP, GA/IVA/ICE y
  los cinco rubros de la póliza (`USA_CHILE_ZEROED_FIELDS`, `lib/vehicle-type.ts`,
  la misma lista de dealer). Eso **no viaja**: el cotizador toma la fórmula de la
  propia cotización al editar y la publicada al recotizar, así que, pasada a
  otro tipo, sale cotizada completa (lo que el asesor espera: lo mismo que una
  Auto hecha desde cero). Mientras siga en USA → Chile, `toQuoteInputs` los
  vuelve a poner en 0: el total no se mueve. **El valor tabla sí vuelve**: la
  columna `fob_or_msrp` queda en 0 (el total no lo usa), y el que cargó el
  asesor se guarda en `constants_snapshot.table_value_input` (USA y dealer,
  `TABLE_VALUE_INPUT_KEY`, sólo con USA → Chile y valor > 0; sin migración).
  `quoteInsertRow` y `computeDealerQuote` lo escriben, `buildUsaPrefillParams` y
  `buildDealerPrefillParams` lo devuelven. Una USA → Chile guardada **antes** de
  la clave no lo tiene: reabre con valor tabla 0 y, al pasarla a otro tipo, un
  aviso (`components/table-value-missing-notice.tsx`, el mismo en USA y dealer)
  dice que los impuestos salen del remate (USA) o del precio del dealer hasta que
  se cargue; en dealer reemplaza a la leyenda «Sin valor tabla…», no se suma.
  Lo prueba `e2e/cotizacion-usa-chile-reabrir.spec.ts` y los tests de ida y
  vuelta de `list/lib/prefill-params.test.ts` y `dealer-share-prefill.test.ts`.
- **Compra dealer USA: la condición del precio de la ficha** (nuevo / usado,
  `constants_snapshot.dealer_price_condition`, D5) viaja con el vínculo
  (`dealer_vehicle_id`) al recotizar y al editar: la guardada, nunca recalculada
  de la ficha. Sin ficha no viaja. Una cotización anterior a la clave abre sin
  condición.

`CHINA_CONSTANT_KEYS` (en `china/lib/build-quote-china.ts`) es la única fuente
del vocabulario: el snapshot se escribe recorriéndolo y `chinaInputsFromSnapshot`
lo lee al revés, así que lo que se congela y lo que se recupera no pueden
divergir.

**Oficina no tiene snapshot ni constantes que congelar**: sus cuatro números
(precio acordado, descuento y los dos tipos de cambio) son columnas planas, así
que `buildOfficePrefillParams` las lee directo de la fila. La regla de `kind` e
`invoice_*` vale igual para los tres orígenes.

## "Cotizado" vs. "entregada" de un vehículo vinculado (USA)

Con un vehículo vinculado, el wizard USA distingue dos señales — dentro del
modal **Vehículo** (`vehicle-section/`) y en el botón-publicación del
formulario (`QuoteVehiclePostButton`):

- **"Cotizado"** — el vehículo tiene **cualquier** cotización (preventa o
  final, de cualquier asesor) visible por RLS del usuario actual. Indicador
  informativo (`badge badge-copper`), sin alarmar — a diferencia de
  "entregada", no dice que haya que hacer nada.
- **"Entregada"** — sigue siendo `kind: 'final' AND status: 'active'`, sin
  cambios: va destacada con su aviso ámbar de siempre (`deliveredWarning`,
  `getDeliveredQuoteForVehicleLink` en `actions.ts`). En el botón, la
  entregada manda sobre el indicador de "cotizado" cuando hay las dos — es lo
  más importante de saber.

La lectura nueva es `queries/vehicle-quote-link-history.client.ts`
(`fetchVehicleQuoteLinkHistory`), parametrizada por columna de vínculo igual
que `getDeliveredQuoteForVehicleLink` — hoy solo se conecta en USA
(`vehicle_id`); Oficina (`office_vehicle_id`) queda lista para cuando se
decida sumarla ahí (el botón y el modal ya aceptan las props como opcionales,
así que China y Oficina se ven igual que antes sin tocarlos). Trae lo justo
para el badge y la lista (`id/created_at/status/kind/creator`) — no el
desglose completo: abrir un ítem del historial trae la fila entera on-demand
con `fetchQuoteDetailById` (`queries/quote-detail.client.ts`) y la muestra con
`QuoteQuickDrawerBody`, la misma superficie que ya usaba el aviso de
entregada (`hideShare`, sin navegar, sin perder el estado del wizard).

`usa/utils/vehicle-quote-status.ts` (puro, testeado) concentra la única
lógica no trivial: `excludeQuote` saca la cotización que se está editando —no
cuenta contra sí misma aunque el fetch la haya traído— e
`isDeliveredQuoteEntry` decide qué fila del historial es la entregada, para
su badge `pine` dentro de la lista
(`vehicle-section/vehicle-quote-history-list.tsx`).

Casos cubiertos: sin cotizaciones no se muestra nada (ni badge ni sección); un
error de lectura degrada a "sin historial" sin bloquear el wizard (no lanza,
no muestra aviso); cambiar de vehículo rápido no mezcla resultados (guard
`active` en el `useEffect`, igual que el de la entregada).

## Actualizar un vehículo USA desde un scrape (el diff del modal)

«Actualizar» (import-update) abre `ScrapedVehicleModal` con **lo guardado y el scrape mezclado encima** (`vehiculos/lib/scrape-merge.ts`: las reglas, el porqué y lo que no se cubre están en `vehiculos/README.md`, «Actualizar desde un scrape»). `handleOpenImported` (`hooks/use-quote-wizard.ts`) lee antes la fila y la fase (`getVehicleForScrapeUpdate`) y las pasa por `ImportedPayload` (`stored`, `phaseLock`) hasta `QuoteModals`; sin lo guardado el modal no se abre.

- **El diff** (`usa/components/quote/scraped-diff/`: `ScrapeDiffPanel`, `DiffRow`, `PhotoDiffRow`, sólo presentación): una fila por campo que cambia (guardado → nuevo, con «Guardado | Nuevo»), la de fotos, y plegados los campos que sólo se completan (nada que perder). Debajo, lo que quedó igual y lo que el scrape no trajo. El modal es el dueño del estado.
- **El formulario usa `defaultValue`**, por eso cambiar una elección no es un `setValue`: `rebuildForm` toma el `FormData` vivo (`formDataToDefaults`), pisa sólo ese campo y remonta con otra `key`, así lo ya escrito sobrevive.
- **Cambio de VIN en una fase que lo pide**: aviso en el diff y `useConfirm` al guardar (`vinChangeWarning`).
- `vehicle-save-mode.ts` suma `shouldMergeScrape`; `quick-find-situation.ts` dice «se conservan las del vehículo» cuando un scrape sin fotos actualiza uno existente.

## Componentes/hooks principales

- **`new-quote-switcher.tsx`** — elige entre los wizards USA, China y Oficina
  según el modo.
- **`usa/components/quote/index.tsx` · `china/components/quote/index.tsx`** —
  los dos wizards; dueños del estado del formulario, orquestan secciones/modales
  y la vista previa de la tarjeta exportable (`QuoteCard`, el renderer único —
  docs/plantillas-cotizacion.md §5).
- **`usa/components/quote/vehicle-section/`** — búsqueda/scraping del vehículo
  de subasta, sobre `scraping-store`. El panel de estado muestra **una sola
  situación a la vez** (una frase de qué pasó y como mucho dos acciones, una
  claramente principal): la decisión vive entera en la función pura
  `usa/utils/quick-find-situation.ts#resolveQuickFindSituation` — con sus
  invariantes testeadas — y el dibujo en `quick-find-status-panel.tsx`;
  `vehicle-quick-find.tsx` se queda solo con el estado, los handlers y el
  mapeo de cada acción. «¿Ya está en la base?» (`checkExisting`) busca por
  la clave de origen del enlace (`lookupVehicleBySourceUrl`, igualdad sobre
  `vehicles.source_key`) y, solo si el número ES un lote (Copart o lote
  suelto, `auctionLotOf`), por lote; en IAAI el número de la URL es el itemID y
  nunca se busca como lote. Sin un vivo, pregunta si está en la papelera
  (`lookupTrashedListing`, P4): a quien puede restaurarlo le muestra «Este lote
  está en la papelera.» con «Sacar de la papelera y reintentar», que abre
  `trash-restore-modal.tsx` (lo que vuelve, de `previewTrashRestore`; restaura sólo
  esa raíz y vuelve a buscar el lote); a los demás, «Pedile a un admin que lo
  restaure», sin datos. Ninguno de los dos ofrece importar ni crear a mano. Si el listado está guardado más de una vez, el panel
  lo dice (`extraMatches`). El alta manual abre con el Lote vacío en IAAI
  (`manualVehicleSeed`). Ver `vehiculos/README.md`, «Detectar el vehículo USA
  que ya existe».
- **`components/quote-quick-drawer/`** — el detalle: cascarón `Drawer`, body con
  las tabs y los modales, footer de acciones, y una tab por archivo.
- **`invoice-tab.tsx`** (`invoice_date`, string `"YYYY-MM-DD"` en
  `InvoiceFields`) y **`quote-quick-drawer/comprobantes-tab.tsx`**
  (`IssueModal`, `issued_at`) usan `DateTimePicker mode="date"` **controlado**
  (`value`/`onChange` sobre `Date | null`, vía `parseDateOnly`/
  `serializeDateOnly` de `@/lib/dates`) — ninguno de los dos necesita el modo
  no controlado del picker: `invoice-tab.tsx` no tiene `<form>` propio (estado
  del wizard padre) y `IssueModal` arma el payload de `issueInvoice` a mano en
  su `onSubmit`, sin pasar `issued_at` por `FormData`. De paso, el default de
  `issued_at` pasó de `new Date().toISOString().slice(0,10)` (corría de día
  cerca de medianoche Bolivia) a `boliviaToday()`.
- **`list/components/quote-item/`** — piezas compartidas del ítem: hilo de
  comentarios y modales de confirmar/reportar.
- **`hooks/use-quote-wizard.ts` · `china/hooks/use-china-quote.ts`** — estado +
  derivados del cálculo de cada wizard.
- **`queries/*`** — único punto de entrada de datos (server-only) + los
  `*.client.ts` para fetch/realtime desde el browser.

## Dependencias

- **`@/features/share`** (solo lectura): `ShareModal`, `ShareEditor`,
  `QuoteAppraisalButton`, tipos `ShareableQuote`/`QuoteExportData`/`EditorQuote`.
  La dirección es siempre `cotizaciones → share`: el renderer único de la
  tarjeta de export (`quote-card-template/quote-card.tsx#QuoteCard`, docs/
  plantillas-cotizacion.md §5) vive aquí y entra allá **inyectado por props**,
  resuelto por `resolveExportTemplate`.
  `cotizaciones/lib/quote-appraisal.ts` **implementa** el contrato de tipo
  `QuoteAppraisalData` **definido en** `share/lib/quote-appraisal.ts` (productor
  aquí, definidor de tipo/render en `share`) — dos archivos homónimos a
  propósito, no duplicación. `lib/quote-appraisal-amounts.ts` repite el reparto
  para el **informe de avalúo**: arma la tabla única de montos (barra apilada,
  porcentajes, subtotales y los dos totales de una sola fuente) sobre los tipos
  de `share/lib/quote-appraisal-amounts.ts`.

  Dos cosas que este armador **no** hace, y conviene no "arreglar":
  no suma las `sections` de `QuoteAppraisalData` (mezclan componentes con su
  propio subtotal, así que un `reduce` cuenta doble), y **no trata el CIF como
  un tramo** — en `computeQuote` el CIF es sólo base imponible y ni él ni sus
  componentes (flete, gastos de puerto y garaje, utilidad) entran a `totalUsd`.
  Por eso USA tiene **cuatro** tramos y no los cinco del prototipo; el flete
  vive en `taxBase`. China tiene tres (su snapshot fusiona impuestos y póliza en
  `policy_usd`) y Oficina uno. Ver
  `docs/DECISIONES.md`, entrada del 2026-09-05.

- **`@/features/vehiculos`** (solo lectura): `actions/vehicle-crud`,
  `actions/search`, `actions/actions-copart` (`CopartScrapedData`) y el shim
  `subs/vehicle-form-cards` — para vincular/crear el vehículo de la cotización.
- **`@/features/logistica`** (composición de UI): el Resumen del drawer enlaza la fase del vehículo a `/logistica/vehiculo/[id]` sólo si
  `useCanOpenVehicleLogistics` lo dice (la clave de la sección y el vehículo a su alcance, resueltos por `GET /api/logistica/vehicle-access`);
  antes iba por rol (dueño y admin).
- **`@/features/china`** (composición de UI, C3): el bloque **«Unidades China»** del Resumen del
  `quote-quick-drawer` (`QuoteChinaUnits` + el hook `useQuoteChinaUnits`, que lee en el navegador) y el rótulo
  **«por unidad × N»** de los totales. Es una cotización **China final** y la página (`/cotizaciones`) le baja al drawer
  `chinaAccess` (`china.unit.read` / `china.unit.write`, de `getChinaQuoteAccess()`): sin esa prop —las demás
  superficies del drawer: la ficha de un lead, el chat— el drawer se ve exactamente como siempre. **El wizard, `saveChinaQuote` y
  `enforce_final_quote_edit` no cambian** (la cantidad de una venta vive en `china_quote_units`, no en `quotes`; decisión #9).
- **`@/features/catalogo`** (D3, submódulos, nunca el barrel): el drawer del cotizador dealer usa `hooks/use-dealer-vehicle-list`,
  `queries/dealer-vehicles.client` (`fetchDealerVehicleById`, `fetchDealerVehicleDetail`), `lib/dealer-list` / `dealer-vehicle-limits` /
  `dealer-vehicle-draft` y compone `components/dealer-vehicle-modal` (alta y edición, con sus cuatro capas contra huérfanos) y
  `components/dealer-vehicle-card` (`dealerTypeLabel`). Es el mismo sentido que Oficina (`office-vehicles.client`): `cotizaciones → catalogo`.
- **`@/features/live`** (solo lectura, `useLive`): modo presentación que oculta
  cifras sensibles.
- **`@/features/leads`** (`LeadCombobox`) y **`@/features/auth`**
  (`requireProfile`).
- **`@/components/ui`** (Modal, FilterBar, PaginationBar, use-confirm,
  use-reorderable-list) y **`@/lib`** (supabase, dates, utils).
- **`@/features/configuracion/lib/tax-transport-resolver`** (solo lectura):
  `resolveTaxVehicleType`/`resolveTransportRate`, usadas por
  `china/hooks/use-china-quote.ts` para **sugerir** GA/IVA/ICE y el precio de
  transporte a partir de `body_style`/`fuel_type` del vehículo China
  vinculado (sugerencia editable, nunca corre al editar una cotización ya
  guardada).
- **`@/features/catalogo`** (submódulos concretos, nunca el barrel raíz): el
  drawer «Vehículo de oficina» de `office/components/quote/` (`catalog-tab.tsx`
  - `catalog-picker-list.tsx`) consume `queries/office-vehicles.client.ts`
    (lectura, paginada) y `queries/office-vehicle-edit.client.ts` (ficha
    completa para editar), y monta `components/office-vehicle-modal.tsx`
    (alta/edición, gateado por `canManageCatalog`) y
    `components/office-quick-drawer/office-quick-drawer-body.tsx` (detalle,
    reusado directo sin su `Drawer` propio — igual que China reusa
    `CatalogDetailBody` en vez de `ChinaQuickDrawer` completo). Dirección
    siempre `cotizaciones → catalogo`, la misma que ya usaba
    `office-vehicle-picker.tsx` (sección secundaria "Oficina" de USA/China, sin
    tocar) para su lectura sin paginar.
- Consumida por **`chat`** (`QuoteReferenceCombobox` + `QuoteQuickDrawer`,
  más `fetchVehicleFull`/`fetchQuoteDetailById`/`fetchDefaultExchangeMode` de
  `queries/quote-detail.client`, para referenciar una cotización o un
  vehículo USA desde un mensaje; `QuoteReferenceCombobox` abre el drawer
  compartido con las cotizaciones recientes y búsqueda por cliente/título —
  ver README de `chat`).
  `quote-quick-drawer-footer.tsx` sumó un link "Ver ficha completa" para
  quien no puede editar, que las otras cuatro superficies que ya montaban
  ese footer heredan también.

## Exportar: DOS puntos de decisión por origen, no uno

Es fácil creer que `resolveExportTemplate` es el único lugar que ramifica por
`import_source`. **No lo es**, y confundirlos produce el peor bug posible: una
tarjeta correcta rellena con los datos de otro origen.

| Función                                                         | Decide                                             |
| --------------------------------------------------------------- | -------------------------------------------------- |
| `components/quote-export-template.ts` → `resolveExportTemplate` | **con qué** se pinta (el componente de tarjeta)    |
| `lib/export-data.ts` → `buildAccordionExportData`               | **qué** se pinta (el builder de `QuoteExportData`) |

Los dos tienen que estar de acuerdo. Al agregar un origen hay que tocar los dos:
el primero es un `Record<ImportSource, QuoteExportTemplate>` con default USA; el
segundo despacha al builder del subdominio. `buildAccordionExportData` vivió en
`usa/lib/` mientras hubo dos orígenes —ya siendo China-aware— y se mudó a `lib/`
al aparecer el tercero: un despachador por origen no es del subdominio USA. El
adaptador puramente USA (`buildExportData`) sí se quedó en `usa/lib/`.

## Editor de plantillas de la tarjeta

`/configuracion/cotizacion/plantillas` (admin/owner, pantalla completa —
route group `(editor)`, mismo patrón que `/compartir/[quoteId]`): edición
directa sobre la tarjeta en vez de ocho paneles de formulario. Rediseño
completo en `docs/rediseno/plantillas-tarjeta-plan.md` (14 commits, cada
uno con su sha en §14); acá sólo el mapa de dónde vive cada cosa.

```
components/card-templates/
├── card-templates-admin.tsx     # dueño del estado, un hook por origen (useCardTemplateHistories)
├── editor-header.tsx            # ←, ↶ ↷, chips, Descartar/Guardar/Publicar (Publicar y Descartar
│                                 #   detrás de un «⋯» propio por debajo de `sm`)
├── structure-outline.tsx        # navegación por debajo de `lg`: reemplaza regla + gutter
├── canvas/                      # el lienzo: `QuoteCard` real (nunca se toca) + una capa hermana
│   ├── card-canvas.tsx          #   monta `QuoteCard`, mide desborde (`scrollWidth`) y repone scroll
│   ├── canvas-overlay.tsx       #   rectángulo por celda (`layoutOf` + `matchLayoutToTable`), selección
│   ├── column-ruler.tsx · row-gutter.tsx   # arrastre — no se montan en `compact` (móvil o solo lectura)
│   └── hidden-rows-strip.tsx    #   qué se ocultó con la referencia y por qué (decisión 2 del plan)
└── inspector/                   # uno por tipo de nodo (§4.c del plan); compone card-template-field-controls.tsx
    └── unknown-node-inspector.tsx   # un `kind` que el editor no reconoce: solo lectura + «Quitar»

lib/card-templates/
├── address.ts · layout.ts       # direcciones por id (no por índice) · layoutOf, el mismo orden que el renderer
├── edit-ops.ts · groups.ts · columns.ts   # toda mutación, pura — el único camino de escritura del hook
├── history.ts · keyboard.ts     # deshacer/rehacer (uno por origen) · atajos
├── editor-diagnostics.ts        # avisos PROPIOS del editor — no reemplazan validateCardDefinition ni el SQL
├── draft-digest.ts              # huella canónica del borrador, para detectar otra pestaña (decisión 4)
├── sample-context.ts            # contexto de muestra cuando el origen no tiene ninguna cotización
└── seed/                        # v1 semilla por origen (ver «La v1 real no es la semilla TS» abajo)

queries/card-template-versions.ts        # resolveCardTemplate/resolvePublishedCardTemplate — SIN 'server-only'
queries/card-template-version-history.ts # historial completo, 'server-only' (solo la pantalla de admin)
queries/card-template-usage.ts           # cuántas cotizaciones protege publicar (decisión 5)
configuracion/actions/card-template-actions.ts  # las 4 actions — único camino de escritura hacia la RPC
```

**Invariantes que el rediseño no tocó, verificados en cada commit del
plan**: el renderer (`components/quote-card-template/`, `git diff
--exit-code` vacío de punta a punta), el esquema
(`share/quote-card-definition.ts`), la validación en las dos capas
(`lib/card-template-validate.ts` + `validate_quote_card_definition` en
SQL) y la resolución de qué versión rinde cada cotización
(`card-template-versions.ts`, sin filtrar `status`: una cotización vieja
sigue viendo la versión con la que se guardó, nunca la publicada de hoy).

**Por debajo de `lg` (1024)**: sin regla ni gutter — viven dentro del
contenedor escalado y a ~37% quedarían ilegibles. `structure-outline.tsx`
es la única navegación, y el inspector se monta dos veces (aside de
escritorio + `Drawer` inferior), nunca las dos visibles. Lo mismo
`compact` cuando se está viendo una versión archivada/publicada (§10 caso
6 del plan): ahí tampoco hay regla ni gutter, edite o no desde ese ancho.

**Dos pestañas sobre la misma plantilla** (decisión 4 del plan): la
segunda en guardar ya no pisa en silencio a la primera —
`draft-digest.ts` + un `expectedDraft` opcional en las tres actions que
escriben el borrador, más un `BroadcastChannel('ip:card-templates')` que
avisa a las otras pestañas del mismo navegador apenas una guarda, publica
o descarta. No es atómico (la RPC no lo compara); el candado real sigue
siendo optimista, igual que el de la publicada que ya existía.

**La v1 real no es la semilla TypeScript** (decisión 11 del plan,
2026-09-19): las semillas de `lib/card-templates/seed/*.ts` fijan
`wrap: false` en diez roles que el literal de la migración
(`20260917190000_…sql`) —lo que de verdad sembró las v1— no tiene, y el
`WHERE NOT EXISTS` del seed SQL (`supabase/seed/01_base.sql`) hace que el
literal generado desde TS no entre nunca en una base nueva. El golden (61
fixtures) fija el HTML de la semilla TS, no el de la v1 real: en esos diez
roles la v1 real no emite `white-space: nowrap`. Nadie lo corrige
publicando una v2 solo por esto — se anota para el día que alguien quiera
esos `nowrap` de verdad, o prefiera sacarlos de la semilla TS. Detalle en
`docs/DECISIONES.md` (2026-09-19).

**Volver a guardar una cotización la re-clava a la publicada vigente**
(decisión 12 del plan, 2026-09-19): las seis actions de cotización
(`usa/actions/quotes.ts`, `china/actions.ts`, `office/actions.ts`, alta y
edición) escriben `card_template_version_id` con la publicada **también
al editar** — a diferencia de la fórmula, que conserva la de la
cotización. Publicar una plantilla nueva no cambia el aspecto de una
cotización emitida, pero volver a guardarla sí. Es el diseño de la etapa
5 (`docs/plantillas-cotizacion.md`) y el editor lo dice en el modal de
publicar; no se toca acá. Detalle en `docs/DECISIONES.md` (2026-09-19).

## Unificado: el total es la suma de las líneas (USA, dealer y China)

En modo de tipo de cambio **Unificado** hay UN solo dólar, el paralelo: el
total de la cotización es exactamente la suma de las líneas de la «Vista
previa» (total USD = suma; total Bs = suma × paralelo), sin distinguir oficial
y paralelo. El XCell «Dólar oficial» dice «No aplica en modo unificado» y el
motor tampoco lo ve.

- **Dónde vive.** `engineOfficialDollar(mode, { official_dollar, blue_dollar })`
  (`configuracion/lib/quote-settings.ts`) devuelve el paralelo en `unified` y el
  oficial en cualquier otro modo. Se aplica **antes** del motor y sobre lo que
  se ve **y** lo que se guarda: `toQuoteInputs(state, exchangeMode)` en USA (lo
  usan la pantalla y `useQuoteSave`), el memo `pairInputs` en
  `use-dealer-quote.ts` y `use-china-quote.ts`. `computeQuote`,
  `computeDealerQuote`, `computeChinaQuote`, `build-quote-usa.ts` y
  `build-quote-dealer.ts` no cambian, y las actions tampoco: recalculan con el
  `official_dollar` del payload, que ya llega coaccionado.
- **Se guarda el oficial coaccionado.** Una cotización Unificada queda con
  `official_dollar = blue_dollar`, `computed_total_usd_blue =
computed_total_usd` (la suma) y `computed_total_bob = suma × paralelo`. En la
  pareja dealer el oficial es uno solo para las dos filas (el trigger
  `quotes_check_dealer_pair` lo exige igual en las dos).
- **No usar `rateForMode`.** Esa tabla decide qué monto mostrar; su base manda
  `blue` y `both` también al paralelo, y esos modos tienen que seguir dándole al
  motor el oficial real.
- **`state` no se muta.** Volver a Paralelo restaura el oficial tipeado.
- **Oficial, Paralelo y Ambos no se mueven**, y Oficina es un solo precio
  (`officeQuoteRow` da lo mismo en los cuatro modos): lo fijan los tests.
- **Las cotizaciones ya guardadas en Unificado no se recalculan** ni cambian
  cómo se ven (las vistas leen columnas). La regla aplica al crear, o al editar
  y guardar.
- **Lo que queda fuera de la suma.** La garantía de participación se ve en el
  pie de la tarjeta USA pero no entra en el total. El redondeo de las líneas ya
  no es una decisión pendiente: ver «El total es la suma de las líneas
  redondeadas», justo abajo.
- **Qué lo fija.** `usa/utils/to-quote-inputs.test.ts`,
  `build-quote-dealer.test.ts` (bloque «modo Unificado»), `quote-settings.test.ts`,
  `quote-client-preview.test.ts` y `e2e/cotizacion-unificado-suma.spec.ts`.
  Detalle y números: `docs/DECISIONES.md` (2026-11-11).

## El total es la suma de las líneas redondeadas (USA, dealer y China)

La tarjeta muestra cada línea a dólar entero y el total de una cotización
**nueva** es exactamente la suma de esas líneas, en los cuatro modos de tipo de
cambio. Antes los motores sumaban los valores exactos y redondeaban el total, y
con precio 1.004, fees 10 % y transferencia 4 % la tarjeta mostraba
1.004 + 100 + 44 = 1.148 contra un total de 1.149.

- **Una sola regla.** `lib/card-lines.ts`: `roundCardLine` (`Math.round`),
  `sumCardLines` y `usaNationalizationLine` (la fila «Nacionalización» de USA:
  póliza + GA + ICE + IVA). La usan `formatInteger` (la tarjeta) y los tres
  motores; no hay dos copias de la regla de redondeo.
- **Cada línea se redondea sobre lo que recibe el card-context** (el `computed_*`
  a centavos), así que motor y tarjeta redondean el mismo número. La
  nacionalización es **una** fila y se redondea una vez.
- **Bs.** En Unificado, total Bs = suma × paralelo. En Oficial, Paralelo y Ambos,
  cada lado a su tasa (lado paralelo × TCP + nacionalización × TCO), sobre las
  mismas líneas redondeadas. En Paralelo y Ambos la suma de lo mostrado sigue
  siendo mayor que el total en paralelo: esa brecha no es redondeo, es la
  nacionalización pagada al oficial.
- **Dónde.** `computeQuote` (USA; expone `lines: { usa_side, nationalization }`,
  que no se guarda), `computeDealerQuote` (`usa_side_usd` pasa a ser la suma
  redondeada) y `computeChinaQuote` (expone `parallel_side` y guarda
  `china_snapshot.nominal_total_usd`). `usaSideCosts` / `chinaSideCosts`
  (`lib/quote-total-derivation.ts`) leen esas sumas.
- **China: el total «oficial».** No tiene columna: las cotizaciones nuevas lo
  llevan en `china_snapshot.nominal_total_usd` y `chinaNominalTotalUsd` lo usa si
  está; las anteriores siguen con la suma llana de los diez componentes (no se
  recalculan).
- **Oficina no entra.** Un solo precio menos un descuento: con montos enteros ya
  cuadra, y sólo se descuadra si se tipean centavos.
- **Sin migración.** Ninguna función SQL recalcula totales: guardan o leen las
  columnas que manda TypeScript. El precio público (`public-price-actions.ts`)
  sigue al motor.
- **Qué lo fija.** `usa/lib/build-quote-usa.test.ts` (caso 1.004 en los cuatro
  modos), `dealer/lib/build-quote-dealer.test.ts` (bloque «el total es la suma de
  las líneas redondeadas»), `china/lib/build-quote-china.test.ts`,
  `usa/utils/to-quote-inputs.test.ts`. Detalle y números: `docs/DECISIONES.md`
  (2026-11-11, «El total es la suma de las líneas redondeadas»).

## Oficina: el tipo de cambio de presentación

La única parte de la feature donde **lo mostrado y lo guardado difieren a
propósito**.

`quotes.computed_total_bob` es **canónica** y para una cotización de oficina
está **siempre al paralelo**: una venta en plaza se cobra al paralelo, y un
control de presentación no debe reescribir una columna calculada — el historial
(`quote_revisions`) difiende columnas y registraría un cambio de precio que nunca
ocurrió.

Pero el wizard Oficina **sí muestra** el selector de tipo de cambio, y ahí es
solo presentación: `officeDisplayRate` / `officeDisplayBob`
(`office/lib/build-quote-office.ts`) calculan el TC y el Bs que se muestran. **En
modo `official` ese número no coincide con la columna**, y es correcto que no
coincida.

Las tres superficies de display pasan por esos helpers para no discrepar entre
sí: la tarjeta de exportación (`buildOfficeExportData`), la tasación del drawer
(`buildOfficeAppraisalData`) y el total del wizard. `quote-card.tsx` **no los
necesita**: solo pinta bolivianos en modo `both`, y ahí el TC de display ya es el
paralelo, o sea la columna.

## Compra dealer USA (`dealer`)

Un vehículo que se compra **directo a un dealer en EE. UU.** (hoja COTIZACIÓN
del Excel oficial, filas 80-111). No hay lote ni vehículo cargado: el título es
lo único que lo identifica. Es **sólo preventa**: cuando se compra, se crea el
vehículo USA y la final se cotiza ahí, sobre ese vehículo.

**Por qué un origen propio y no una variante de `'usa'`** (docs/DECISIONES.md,
2026-10-30). Como variante, el filtro «USA», el badge, la plantilla de tarjeta,
la vista previa y el conteo de uso mezclaban dealer con subasta; la jerga de
subasta («Remate», «Fees subasta», la garantía de participación) se colaba en
cada superficie; `final` no quedaba bloqueado por la base; y meter las claves
de dealer en la fórmula USA hacía que `readFormulaParams` rechazara la USA
publicada (el cotizador USA sin montar y todo USA «sin precio») hasta publicar
otra versión. Con `'dealer'` el compilador marca cada `Record<ImportSource, …>`
y la base bloquea la venta final sola.

**El cálculo** (`dealer/lib/build-quote-dealer.ts`, puro). Todo al paralelo
menos la nacionalización, que va al oficial:

```
fee             = precio × fee%                       (10 %, depende del estado)
transferencia   = (precio + fee) × transferencia%     (4 %)
lado EE. UU.    = precio + fee + transferencia + grúa + transporte + export híbrido
                  + comisión + documentación   (cada línea a dólar entero, como la tarjeta)
nacionalización = póliza manual ?? impuestos + despacho   (computeQuote de USA sobre
                  el valor tabla; sin valor tabla, sobre el precio)
total Bs        = lado EE. UU. × TCP + nacionalización × TCO   (nacionalización a dólar entero)
total USD       = lado EE. UU. + nacionalización, ambos a dólar entero (la suma de lo que
                  muestra la tarjeta); `total_usd_blue` = total Bs / TCP, a dólar entero
```

**El tipo de vehículo** (`constants_snapshot.vehicle_type`: el mismo campo y los mismos cuatro valores
que USA —`moto`, `auto`, `usa_chile`, `hybrid`—, sin columna ni migración; las dos filas de la pareja lo
comparten porque el trigger `quotes_check_dealer_pair` ya compara el snapshot entero). Es la pareja de pills
de USA (`components/vehicle-type-pills.tsx`, reglas puras en `lib/vehicle-type.ts`) y lo aplica el
**motor**, no la pantalla (`effectiveDealerInputs`, que corren `computeDealerQuote` y `dealerQuoteRow`):
la pantalla, las columnas, el snapshot, la tarjeta, Compartir y la tasación no pueden divergir.

| Tipo                          | Documentación | Export híbrido | Factor DP        | Valor tabla · póliza · GA/IVA/ICE                        |
| ----------------------------- | ------------- | -------------- | ---------------- | -------------------------------------------------------- |
| Moto                          | 0             | 0              | tabla `usa_moto` | como siempre                                             |
| Auto Gasolina (el de partida) | sí            | 0              | tabla `usa`      | como siempre                                             |
| USA → Chile                   | 0             | 0              | 0                | todo en 0, nacionalización 0 (la póliza manual no manda) |
| Híbrido / Eléctrico           | sí            | sí             | tabla `usa`      | como siempre                                             |

Elegir una pill (`dealerVehicleTypeChange`, el `selectVehicleType` de USA en una función pura) traslada el
factor DP por año entre las dos tablas y repone documentación y export a los de la fórmula; abrir una
cotización guardada no la corre. **Una dealer anterior al tipo** se lee con uno deducido de su export: con
export, Híbrido / Eléctrico; sin él (`hybrid_export_removed`), Auto Gasolina (`storedDealerVehicleType`);
nunca Moto ni USA → Chile, así que abrirla y guardarla sin tocar nada no mueve un monto. **USA → Chile** guarda
en 0 el valor tabla, el DP, GA/IVA/ICE y la póliza; «Cotizar de nuevo» y Editar **no los llevan** (el tipo
sí), así que reabre con la fórmula de la propia cotización y, pasada a otro tipo, sale cotizada completa. **El
valor tabla sí vuelve**: el que cargó el asesor queda en `constants_snapshot.table_value_input` (la columna
sigue en 0), así que pasada a Auto los impuestos salen sobre él y no sobre el precio del dealer; una guardada
antes de la clave reabre con valor tabla 0 y avisa (ver «Cotizar de nuevo: qué se hereda y qué no»).
`docs/DECISIONES.md`, 2026-11-04, «El tipo de vehículo de Compra dealer USA», y 2026-11-05, «La USA → Chile reabierta».

**El vínculo con una ficha del catálogo dealer (D1 los datos, D3 el cotizador).** `quotes.dealer_vehicle_id` (migración
`20261105120000_catalogo_dealer.sql`) apunta a una ficha de `dealer_vehicles` (FK `RESTRICT`, CHECK «sólo una
dealer lo lleva»). **No es un ancla**: `quotes_dealer_preventa_chk` sigue exigiendo las tres de siempre en `NULL`
y la papelera no la mira. Es **columna compartida de la pareja** (`DEALER_PAIR_SHARED_COLUMNS`, justo después de
`dealer_destination`, 43 en total): entra por `DealerLinks` → `dealerQuoteRow`, y el trigger de la pareja y
`update_dealer_quote_pair` la exigen igual en las dos filas. Las sueltas también la guardan (`updateDealerQuote`).
Diseño: [`docs/catalogo-dealer.md`](../../../docs/catalogo-dealer.md).

**Elegir una ficha en el cotizador (D3).** El botón `QuoteVehiclePostButton` ocupa el lugar de «Vehículo (título)» y abre el
drawer «Catálogo dealer» (`dealer/components/quote/catalog-tab.tsx`): adentro, el título libre con su rótulo de siempre
(una dealer sin ficha sigue teniendo dónde escribirlo), la búsqueda (3 letras como mínimo), el «+» (sólo dueño y admin), la
lista con cursor y «Cargar más» —**el mismo hook que la pestaña Dealer de `/vehiculos`**, `useDealerVehicleList`, con la misma
RPC y los mismos topes— y el detalle con todas las fotos y «Elegir». La ficha vinculada va **fijada arriba** (✎ para dueño y
admin, ✕ para todos) y no se repite abajo. Lo decide una función pura, `dealerVehicleSelection` (con test):

- **Elegir pisa el título y «Precio del dealer»** (el punto «sugerido» con su «al dd/mm/aaaa», hasta que se toque la celda);
  una ficha **sin precio** no toca el precio. Soltarla (`dealerVehicleUnlink`) sólo borra el vínculo (y, desde D5, la condición):
  título, precio y tipo se quedan.
- **Precio nuevo o usado (D5, 2026-11-06).** La ficha tiene dos precios sugeridos (`dealer_price_new_usd`,
  `dealer_price_used_usd`; `catalogo/lib/dealer-prices.ts`). **Con los dos**, un clic en su tarjeta abre el detalle en vez de
  elegir, y el detalle ofrece «Elegir nuevo · US$ X» y «Elegir usado · US$ Y»: esa condición decide qué precio entra
  (`dealerVehicleSelection(…, { condition })`). **Con uno**, entra ese sin preguntar; **sin precio**, nada (como siempre). La
  condición aplicada queda en el estado (`DealerState.dealer_price_condition`) y se guarda en
  **`constants_snapshot.dealer_price_condition`** (`'new' | 'used'`): el snapshot ya es columna compartida de la pareja, así que
  las dos versiones la llevan igual sin tocar el trigger ni la RPC de la pareja (`dealerQuoteRow` la escribe sólo con ficha;
  `storedDealerPriceCondition` la lee). Bajo «Precio del dealer», con la ficha vinculada y sus dos precios, un control
  **Nuevo / Usado** (`data-testid="dealer-price-condition"`) muestra la condición —la guardada al reabrir en `/editar`, ninguna
  marcada en una cotización anterior— y cambiarla pisa el precio con el de la ficha y lo deja «sugerido»
  (`dealerPriceConditionChange`), también al editar: es una elección del asesor, como volver a elegir. Sin los dos precios, un texto
  dice «Precio nuevo/usado de la ficha». Editar el precio a mano apaga el punto pero no la condición. El tipo sigue su regla
  (aviso al editar). La tarjeta, Compartir y la tasación no muestran la condición. Diseño: `docs/catalogo-dealer.md` §11, D5.
- **El tipo, en una cotización nueva**, corre la regla de la pill (`dealerVehicleTypeChange`: repone documentación y export,
  traslada el factor DP). **Al editar una guardada no cambia solo**: debajo de las pills sale un aviso («La ficha es Moto; esta
  cotización está como Auto Gasolina») con «Aplicar Moto» y «Dejarlo así». Un tipo que llega por la URL **sin sus montos**
  (el «Cotizar» de una ficha) pasa por la misma regla desde los defaults (`dealerArrivingTypePatch`).
- **Montar el cotizador nunca aplica la ficha**: con `dealer_vehicle_id` en la URL (o en la cotización que se edita) sólo la
  **lee por id** —un pedido, con la portada embebida— para dibujar el botón; título, precio y tipo ya vienen en el prefill.
  Un id que no es uuid se descarta al parsear; uno inexistente da «Vehículo no disponible» (con «Desvincular»); una lectura
  que falla lo dice («No se pudo leer la ficha vinculada») y conserva el vínculo.
- **Una ficha archivada vinculada** lleva la etiqueta «Archivada» en el botón y en su tarjeta, se conserva al guardar y en «Cotizar
  de nuevo», y no se ofrece para elegir (la lista pide sólo activas).
- **Lo guardado no se mueve**: título, precio y tipo son columnas de la cotización; editar la ficha después no las cambia. Lo
  único que se lee en vivo es el nombre de la ficha bajo el título (si difiere) y la portada del botón.
- **Quién crea y edita fichas**: dueño y admin, **según la perspectiva** (`canManageDealerCatalog`, una prop aparte de
  `canManageCatalog`, que habilita el «+» de China y sólo pasa `/nuevo`). `/nuevo` y `/editar` la calculan igual; el asesor elige,
  vincula y desvincula, también en `/editar`. La RLS es la que manda.
- **El 23503** de la FK (una ficha borrada, o un id viejo) sale como «La ficha del catálogo dealer ya no existe: elegí otra o
  desvinculala para guardar» (`dealer-save-error.ts`), en las tres rutas de guardado.

Las fotos de la ficha llegan a la tarjeta del listado, al drawer y a Compartir desde D4 (más arriba, «El vehículo de una cotización»).

Dorados (TCO 11,84 · TCP 12,30, póliza manual): 20 pies, dealer 65.000, póliza
23.000 → **109.600**; 40 pies, dealer 36.000, póliza 14.000 → **63.460**. Los fijan
`build-quote-dealer.test.ts`, `verify:formulas` y el e2e.

**Columnas.** Lee como USA: `computed_total_usd` es la suma nominal (la
lectura «oficial»), `computed_total_usd_blue` el total en paralelo y
`computed_total_bob` los bolivianos, así que la card, el drawer y los cuatro
modos de cambio no necesitan un caso aparte (a diferencia de China); el único
que mueve el cálculo es `unified`, que le pasa al motor el oficial = paralelo
(ver «Unificado: el total es la suma de las líneas»). Reusa las
columnas de USA con el mismo concepto (`auction` = precio del dealer,
`fob_or_msrp` = valor tabla, fees, transferencia, grúa, transporte, export
híbrido, comisión, documentación); la garantía de participación queda en 0. Con
**póliza manual** las columnas de impuestos (`computed_cif`/`computed_tax_*`/
`computed_policy`) quedan en `NULL`: nadie tiene que sumar impuestos que no se
cobraron. `constants_snapshot` lleva las constantes de la póliza,
`nationalization_usd`, `vehicle_type` y `policy_manual: true` /
`hybrid_export_removed: true` / `table_value_input` sólo cuando aplican (patrón China; el segundo, con
cualquier tipo que no sea Híbrido / Eléctrico; el tercero, con USA → Chile y valor tabla > 0). La columna propia es `dealer_container`
(20 | 40).

**La base lo garantiza.** `quotes_dealer_preventa_chk` (preventa, con
contenedor, sin ningún vehículo vinculado), `quotes_dealer_container_chk`, y
`quotes_final_requires_vehicle` sin rama para dealer. `convert_quote_to_sale`
devuelve el mismo motivo que la card: `DEALER_PRELIMINARY_ONLY`
(`lib/quote-validation.ts`). Lo fija `dealer-preventa.sql-parity.test.ts`.

**Fórmula y presentación propias.** Su serie en `quote_formula_versions`
(23 claves: ocho `quote_dealer_*` —transporte y export híbrido por contenedor,
fee, grúa, comisión, documentación—, sin columna en `app_settings`, más las de
la póliza con los mismos nombres que USA). Se edita en `/configuracion/cotizacion`
(su grilla: la unidad de ejemplo elige el contenedor) y desde el ⚙ del
cotizador. Sus seis ajustes de presentación (`quote_exchange_mode_dealer`, por
defecto `blue`, etc.) son columnas propias. En una dealer **suelta** (anterior a la
pareja), cambiar de contenedor repone transporte y export a los del contenedor
nuevo — **aunque el transporte venga de una tarifa del modal** (ver «Tarifas de
transporte»); en la pareja no hay selector: las dos versiones están siempre.

**Tarifas de transporte (la ayuda del transporte).** «Elegir destino» (en la
pareja; el ícono de ayuda de la celda, en una suelta) abre `DealerTransportModal`: los destinos de la ruta `dealer`
(`transport_routes.key = 'dealer'`) con su precio para 20 y para 40 pies. Se
guardan en `transport_rates` con dos columnas propias, `price_20` y
`price_40` (`category` es el destino; `NULL` = el destino no tiene precio para
ese contenedor), y un CHECK impide que una misma fila lleve a la vez precios
por contenedor y `office_price`/`client_price`: las tarifas de USA y China no
se enteran. Reusar `office_price`/`client_price` rotulados «20 pies»/«40 pies» no
necesitaba migración, pero la base no diría qué es cada número y la parte
siguiente (las dos cotizaciones, 20 y 40, a la vez) tendría que recordar el
mapeo en cada lugar que lo lea; con `price_20`/`price_40` la fila elegida ya
trae los dos precios con nombre.

- **En la pareja la fila entera es el botón** (`DealerRateSelection`, `mode: 'pair'`): llena
  la celda de 20 pies con `price_20`, la de 40 pies con `price_40` y guarda el destino. Un destino al que le falta uno de
  los dos precios queda deshabilitado y dice cuál falta («Falta el precio de 40 pies»; un destino inactivo, sólo visible
  para admin/owner, «Destino inactivo»), y admin/owner completan el precio ahí mismo. Editar o borrar un destino no lo
  aplica (el clic de esa celda no sube a la fila). Sin columna resaltada.
- **En una dealer suelta** (`mode: 'container'`) se conserva lo de siempre: la columna del contenedor de la cotización
  va resaltada y **sólo su precio es botón**; la otra columna es informativa, y un destino sin precio para ese
  contenedor se ve deshabilitado («Sin precio»; inactivo, «Inactivo»). Cambiar de contenedor después de elegir un
  destino repone el transporte de la fórmula (`quote_dealer_transport_20/40`), no el precio del mismo destino.
- **Quién edita**: admin y owner (`canEdit` de `useQuoteDefaults`) agregan,
  editan y borran destinos ahí mismo, con las actions de
  `configuracion/actions/transport-actions.ts` (`checkAdminOrOwner`); el asesor
  sólo elige. La RLS de `transport_rates` (leer: `authenticated`; gestionar:
  admin/owner, sin mirar la ruta) cubre la ruta nueva sin cambios, y se midió
  contra la base como asesor, admin y owner.
- **Estados**: cargando · **falló la lectura** («Reintentar»;
  `loadTransportRoute` no traga el `error`, a diferencia de
  `fetchTransportRoute`) · la ruta no existe (admin/owner: «Crear ruta»; asesor:
  «Sin tarifas cargadas») · la ruta está vacía («Aún no hay destinos» con
  «Añadir destino» para quien edita; «Sin tarifas cargadas» para el asesor).
- **Escala**: es un catálogo acotado por diseño (decenas de destinos que carga
  a mano admin/owner); la cota está escrita junto a `loadTransportRoute`.
- **Tabla propia, no `TransportRatesTable`.** La compartida alterna una sola
  columna oficina/cliente y arrastra el editor de carrocerías y los avisos de
  mapeo, que no tienen sentido para un destino; parametrizarla habría tocado
  USA y China (mismo criterio que «Avanzado es una sección por origen»). Reusa
  de lo compartido `TransportRouteMeta` (crear la ruta, orígenes y nota) y el
  `Modal`.

**El cotizador, en desktop, tiene la estructura del de USA** (`dealer/components/quote/index.tsx`
frente a `usa/components/quote/index.tsx`), para que quien cotiza en los dos encuentre cada celda
en el mismo sitio: título y el encabezado de las dos versiones (o el selector de contenedor, en una suelta) arriba; dos columnas `xl:grid-cols-2` —a la izquierda los dos
dólares (`lg:grid-cols-2`), el valor tabla y el factor DP, y en una suelta la tarjeta de total abajo; a la derecha
precio del dealer, fee, transferencia, las **pills del tipo de vehículo** (las de USA, arriba de «Grúa»), una grilla `sm:grid-cols-2` (grúa, el transporte —dos celdas en la pareja— y, a todo el ancho,
comisión, documentación y el export híbrido, cuyas celdas sólo se habilitan con Híbrido / Eléctrico —sin switch—; en celular, una columna) y la póliza—; en la pareja, los dos totales a todo el ancho debajo de las dos columnas; GA/IVA/ICE a todo el ancho en una fila
(`lg:grid-cols-3`, en el orden de USA: IVA · GA · ICE) y, debajo, el botón **«avanzado»**
(`AdvancedDealerConfig`), con el total sólo en pantallas chicas. Lo que no se parece es a propósito:
`QuoteTitleField` + selector de contenedor donde USA tiene «publicar vehículo», `PolicyCell` (póliza
manual) donde USA tiene «Póliza (USD)», y ni Invoice/Oficina, garantía de
participación ni cuenta especial USA. Los colores de las celdas son los de la tarjeta de dealer.

**«Avanzado» es una sección por origen, no un componente compartido.** USA (`AdvancedConfigSection`),
China (`AdvancedChinaConfig`) y dealer (`AdvancedDealerConfig`) tienen su propio archivo: cada una
tipa contra el estado de SU cotizador (`DealerState` no es asignable a `WizardState`), lee su CIF y su
póliza de su propio cálculo y tiene su copy; unificarlas habría obligado a tocar USA y China. Las
diez constantes que expone (flete, % seguro, gastos PTO, gastos garaje, utilidad y las cinco
`quote_policy_*`) son claves de la **fórmula de dealer**: el ⚙ de ahí publica la versión N+1 de la
serie `dealer` (`updateQuoteSetting(key, value, 'dealer')`) y USA y China no se enteran, ni al revés.
`advancedModified` / `resetAdvanced` viven en `use-dealer-quote.ts` (el reset también devuelve
GA/IVA/ICE, como en China). Lo fija `e2e/cotizacion-compra-directa.spec.ts`.

**Claves de fórmula por origen** (`configuracion/lib/quote-formula.ts`). Una clave con el mismo nombre
en dos orígenes vive en **dos series de versiones distintas**; compartir el nombre no es compartir el
valor. Dealer no lee **ninguna** clave de otro origen: su v1 copió una sola vez 15 valores de la USA
publicada (migración `20261030120000`) y desde ahí cada serie se publica sola.

| Grupo                       | USA (21)                                                                                                                                 | China (21)                                                                                          | Compra dealer USA (23)                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Propias del origen          | `quote_commission`, `_documentation`, `_fees_percent`, `_hybrid_export_cost`, `_special_usa_account`, `_participation_guarantee_percent` | seis `quote_china_*` (exportación, grúa, desconsolidación, transporte terrestre, comisión, ingreso) | ocho `quote_dealer_*` (transporte y export híbrido ×20/40 pies, fee, grúa, comisión, documentación) |
| Impuestos                   | `quote_ga_percent`, `_iva_percent`, `_ice_percent`                                                                                       | `quote_china_ga_percent`, `_iva_percent`, `_ice_percent`                                            | `quote_ga_percent`, `_iva_percent`, `_ice_percent` (serie propia)                                   |
| Compartidas por nombre (12) | factor DP, % transferencia, % seguro, flete, gastos PTO, gastos garaje, utilidad, cinco `quote_policy_*` (serie propia en cada origen)   | idem                                                                                                | idem — diez de ellas están en «avanzado»; factor DP y transferencia, en el cotizador                |

**Su fórmula es opcional en `getPublishedFormulaVersions`.** Si falta (el
código desplegado antes que la migración 20261030120000, o una versión
incompleta), la opción del selector se ve deshabilitada con su motivo y USA,
China y Oficina siguen funcionando. Es el precedente del 2026-09-17: faltó la
v1 de Oficina y se cayó el cotizador entero.

**La tarjeta, Compartir, la tasación y los prefills** (Parte B).

- **Tarjeta.** Plantilla propia `dealer` en `quote_card_template_versions`
  (la v2 vigente de `lib/card-templates/seed/dealer.ts`, mismo JSON en la
  migración `20261030140000` y en `supabase/seed/01_base.sql`;
  `dealer-card-template-seed.test.ts` compara los tres, y lo mismo para la v1
  de `20261030130000`, que queda archivada). Una cotización guarda la versión
  con la que nació: las anteriores a la v2 siguen mostrando la v1 (contenedor
  en el banner) hasta que se editan y guardan. Réplica del bloque del Excel
  (filas 80-94): arriba de toda la tarjeta, una fila con el contenedor por
  `lookup` sobre `container` («1 VEHÍCULO CONTENEDOR DE 20 PIES» / «2 VEHÍCULOS
  CONTENEDOR DE 40 PIES»); el banner de abajo lleva el título del asesor; los nueve rubros con su descripción, paralelo 2 días ·
  paralelo 7 días · oficial 4 meses (aprox.), `TOTAL DÓLARES` y la nota.
  El export híbrido sin el tipo Híbrido / Eléctrico no deja fila (`show_hybrid_export`: `vehicle_type === 'hybrid'`). Sus variables
  (22) están en `lib/card-variables/dealer.ts`, espejo de `validate_quote_card_definition`.
  `dealerCardParamsFromQuote` es el único lugar que lee las columnas para la
  tarjeta: de ahí salen el contexto de la plantilla, los grupos de
  `QuoteExportData` y el texto. La cotización fija la plantilla publicada al
  guardar y al editar (`card_template_version_id`). El cotizador tiene su «Vista
  previa» con la publicada.
- **Compartir.** Sin vehículo no hay ficha, así que `ShareableQuote` gana
  `summary` (contenedor, rubros y total, ya formateados por
  `buildDealerShareSummary`) y `buildVehicleText` lo usa cuando no hay vehículo ni
  vehículo de catálogo: el texto sale con el título, el contenedor, cada rubro,
  el total y el asesor, sin URL, lote ni subasta. La pestaña de fotos muestra su
  estado vacío de siempre y `buildEditorQuote` tiene su rama (sin fotos, año ni
  lote). `useShareLinkedVehicle` y `/compartir/[id]` ponen el `summary`.
  **La pareja 20/40 pies** (docs/dealer-pareja.md §7): `buildShareDealerPair`
  (`lib/share-dealer-pair.ts`) arma el `SharePair` de `ShareModal` con la
  cotización abierta y su hermana —la tarjeta del listado la recibe de
  `quotes-list-client` (`pairSibling`) y el `QuoteQuickDrawerBody` ya la tenía—,
  **sólo con el modal abierto** y sin leer nada: la `cardDefinition` resuelta
  para la abierta sirve para la hermana (plantilla, modo de cambio y `show_bob` son
  columnas compartidas de la pareja). Devuelve `null` —y el modal abre sin
  selector— si no hay hermana o no es un 20 y un 40 de la misma pareja.
  `buildDealerPairShareSummary` es el texto de «Las dos»: lo común una vez, un
  bloque por contenedor (encabezado, transporte, export si lo hay y total) y la
  nota; un rubro común que difiera cae en cada bloque. El panel de acciones
  (`quote-item-actions-panel`, sin hermana) y `/compartir/[id]` siguen con una
  cotización.
- **Tasación.** Los tres tramos de siempre (precio del dealer, lado EE. UU.,
  nacionalización). La nacionalización se abre en GA/IVA/ICE y despacho, con su
  base imponible (CIF) aparte, o es un solo número si la póliza es manual (ahí
  `computed_cif` es `NULL` y no hay base que mostrar).
- **«Cotizar de nuevo» y Editar** (`dealer/lib/dealer-prefill.ts`). Viajan los
  montos que se guardaron —incluidas las constantes de la póliza del snapshot,
  no las de hoy—, el transporte y el export por contenedor (`transport_20/40`,
  `hybrid_export_20/40`), el destino (`destination`), el tipo de vehículo
  (`vehicle_type`; en una anterior al tipo, el que deduce su export) y la póliza manual (`policy_manual_usd`); no hay
  `kind` ni `invoice_*`. «Cotizar de nuevo» **crea siempre una pareja nueva**:
  sobre una pareja lleva los dos lados, sobre una suelta el suyo (el otro
  contenedor toma el de la fórmula). Editar monta el cotizador de dealer con SU
  versión de fórmula, deja el selector de origen fijo y guarda con la action de
  la pareja o, en una suelta, con `updateDealerQuote` (ver «El cotizador (P4)»).
  La pestaña Cambios rotula `auction`, `fob_or_msrp` y los fees como «Precio del
  dealer», «Valor tabla» y «Fee / tax del dealer», y `dealer_destination` como
  «Destino del transporte» (`quoteFieldLabel(field, source)`).
- **Lo que queda**: la vista «como la ve el cliente» de la grilla de la fórmula
  (`FormulaClientPreview`) no se monta para dealer, y el «Cotizar de nuevo» de la
  pestaña Cotizaciones del drawer de un lead abre el cotizador de dealer sólo con
  el título y el cliente (como China y Oficina, no lleva montos).

**Dónde ramifica.** Los ternarios «china ? … : office ? … : USA» del listado,
el drawer, el panel de acciones y el historial del lead pasaron a funciones con
`switch` exhaustivo (`appraisalForQuote`, `buildAppraisalAmounts`,
`prefillParamsForQuote`, el switcher), que no compilan con un origen sin rama.
Las listas literales de orígenes salen de `IMPORT_SOURCES`
(`src/lib/import-source.ts`).

### La pareja 20/40 pies: los datos (P1)

El diseño completo está en [`docs/dealer-pareja.md`](../../../docs/dealer-pareja.md); acá, lo que existe en la base
(migración `20261104120000_dealer_pareja.sql`) y en TypeScript. Una dealer «suelta» (`dealer_pair_id` NULL) se comporta exactamente como antes. (Las parejas se crean desde el cotizador desde P4: ver
la última sección de la pareja.)

- **Dos filas, no una tabla.** Las dos cotizaciones de una pareja comparten `quotes.dealer_pair_id` (uuid sin FK) y son una de 20
  y una de 40 pies (índice único parcial). `quotes.dealer_destination` guarda el nombre del destino de transporte elegido.
- **La base garantiza «0 o 2 filas iguales».** `quotes_check_dealer_pair()`, desde tres `CONSTRAINT TRIGGER` diferidos al commit,
  falla con `23514` si una pareja queda sola o distinta de su par en alguna columna compartida; una fila emparejada no cambia de
  pareja ni de contenedor. Por eso se inserta con **un solo** `.insert([fila20, fila40])`, y lo que cambia por contenedor
  (Transporte, Export híbrido y los totales que salen de ellos) se escribe con la RPC, no con dos `update`.
- **Qué columnas son de quién** (`dealer/lib/dealer-pair-columns.ts`, espejo de las listas del SQL que fija
  `test/sql-parity/dealer-pair.sql-parity.test.ts`): `DEALER_PAIR_SHARED_COLUMNS` (lo que el trigger compara),
  `DEALER_PAIR_LIFECYCLE_COLUMNS` (de ésas, lo que una edición nunca toca) y `DEALER_PAIR_PER_CONTAINER_COLUMNS` (las cinco). Una
  columna nueva de `dealerQuoteRow` que no entre a una de las listas rompe `dealer-pair-columns.test.ts`.
- **Guardar la pareja** es `update_dealer_quote_pair(p_pair_id, p_expected_updated_at, p_shared, p_per_container)`: bloqueo
  optimista por `quotes.updated_at`, que ahora es «la última edición de contenido» (favorito, reporte y vistas ya no lo mueven,
  en ningún origen). Un token viejo levanta `PT409` (`conflictFlag` de `@/lib/db-conflict`). El token se pasa **como string**: un
  `Date` pierde los microsegundos y cada guardado volvería con 409. Devuelve `UpdateDealerQuotePairResult` (`@/types/database`).
- **Borrar e invalidar van con la pareja.** `delete_quote` y `set_quote_status` sobre una fila emparejada actúan sobre las dos; los
  frenos de siempre (comprobantes, chat) miran las dos y nombran el contenedor. Reportar y marcar favorito son por fila.

### La pareja 20/40 pies: el listado, el drawer y el ciclo de vida (P2)

Migración `20261104130000_dealer_pareja_listado.sql` (el índice del orden y un `REVOKE`); todo lo demás es TypeScript. Se prueba con
parejas **sembradas** (`seedDealerPair` en `e2e/fixtures/db.ts`), porque entonces ninguna pantalla las creaba.

- **Un solo orden para todos los listados** (`queries/quote-list-order.ts`, `applyQuoteListOrder`):
  `created_at desc, dealer_pair_id desc nulls last, dealer_container asc, id desc`.
  Las dos filas de una pareja comparten `created_at` y
  `dealer_pair_id`, así que quedan **contiguas, la de 20 primero**; `id` desempata los cuatro orígenes (antes no había desempate).
  Lo usan `getQuotesList` (las tres ramas), el historial del lead (servidor y navegador), el selector del chat y el monto de la
  tarjeta del lead. Va en el mismo sentido que `quotes_list_order_idx` (parcial con `deleted_at is null`), y por eso
  `buildQuotesQuery` lleva `.is('deleted_at', null)` explícito además de la política de la papelera. Sin ese índice cada página
  leía y ordenaba la tabla entera (50.000 cotizaciones: 255 ms y 28.800 buffers la página 1; con él, 0,9 ms y 176).
- **Una pareja no se parte entre páginas** (`lib/quote-pairs.ts`, `keepPairsTogether`, pura y con test): se lee la fila de antes y la
  de después de la página (`pairWindow`), el 20 que cierra la página pasa a la siguiente y el 20 de la fila anterior se antepone.
  Las páginas quedan de 19 a 21 tarjetas (de 9 a 11 en el historial del lead) y el total sigue contando filas. Se compara
  `dealer_pair_id`, no el contenedor: con un filtro que deja una sola de las dos no se mueve nada. Vale para la rama paginada, el
  corte en JS del modo agrupado (paso 1/2) y el historial del lead. La búsqueda libre no pagina.
- **La hermana de una pareja incompleta** (`fetchPairSiblings`): los filtros son por fila, así que `total_min` puede dejar sólo la de 40. La consulta de seguimiento `.in('dealer_pair_id', …)` se acota a las parejas **de la página** que quedaron con una fila (≤ 21;
  en la búsqueda libre, ≤ 250, por eso va troceada de a 100) y vuelve en `pairSiblings`. No son tarjetas ni cuentan en `total`, pero
  la tarjeta dice «Pareja · 40 pies: $…» (mismo monto y modo de cambio que la propia) y `?quote=` abre también una hermana que no está en
  la página. Un error de esa lectura no se traga: sale en el aviso de error de la página.
- **La tarjeta**: chip «20 pies» / «40 pies» (también en una dealer suelta) y, en «Historia», la línea hacia la otra (`QuoteCardVM
.siblings.pair`). **El drawer**: `QuotePairSwitch` («20 pies | 40 pies», un `SegmentedControl`) arriba de las tabs, con las props
  `pairSibling` y `onSelectPair` de `QuoteQuickDrawerBody`; la pestaña activa vive en la URL y se conserva al cambiar. Quien monta el
  drawer decide de dónde sale la hermana: el listado (`pool = quotes ∪ pairSiblings`), la ficha del lead (de su propia página: el
  historial nunca parte una pareja) y la ficha del chat (`fetchQuotePairSibling`, a lo sumo una por el índice único). La pestaña del
  drawer del lead, que es una lista propia sin `QuoteQuickDrawer`, sólo muestra el chip.
- **Ciclo de vida**: borrar, invalidar y reactivar actúan siempre sobre las dos (la RPC de P1), y el modal lo dice —«Se borran las dos
  versiones (20 y 40 pies)»— igual que los avisos (`ConfirmActionModal` con `pair`, `useQuoteItemActions`). Las actions ya revalidan:
  ningún `router.refresh()` nuevo. Si el chat cita una de las dos, el borrado se frena con el mensaje de la RPC, que nombra el
  contenedor («…referenciada en un chat (la de 40 pies)»), y las dos tarjetas siguen ahí.
- **Deuda anotada, no arreglada** (`docs/dealer-pareja.md` §6.7): el paso 1 del modo agrupado pide `limit(2000)` y PostgREST corta en
  `max_rows` = 1000, así que con más de 1000 cotizaciones el listado agrupado ve sólo las 1000 más recientes y el aviso «Agrupado sobre
  las últimas 2000» nunca sale; y la consulta del monto de la tarjeta del lead no tiene cota.

### La pareja 20/40 pies: el cotizador (P4)

Todo TypeScript: sin migración (el RPC, los triggers y las listas de columnas son de P1). Desde `/cotizaciones/nuevo?source=dealer`
**sólo se crean parejas**; las dealer sueltas ya existentes se siguen editando como siempre.

- **El estado** (`dealer/types.ts`, `lib/build-quote-dealer.ts`). `DealerInputs` (el motor de UN contenedor) no cambia.
  `DealerPairInputs` es lo mismo sin `container`, `transport` ni `hybrid_export_cost`, con `transport_20/40` y
  `hybrid_export_20/40` (los dos `null` = sin export, que lo decide el tipo de vehículo: es **uno solo** para la pareja). `DealerState.container === null` es la
  pareja; con valor, una suelta con su selector (sólo al editar). Un solo hook (`useDealerQuote`) y un solo componente cubren los tres
  modos: pareja nueva, pareja existente (`prefill.pair`) y suelta.
- **Las funciones puras** (con test): `dealerInputsOf(pair, c)` baja la pareja al motor de un contenedor; `dealerPairRows` arma las
  dos filas (cada una es `dealerQuoteRow` + `dealer_pair_id` + `dealer_destination`; lo compartido sale **igual** porque el motor no lee el
  contenedor, y sólo difieren transporte, export y los tres totales); `dealerPairUpdateArgs` arma los dos jsonb del RPC con
  `DEALER_PAIR_WRITTEN_SHARED_COLUMNS` y `DEALER_PAIR_PER_CONTAINER_COLUMNS` (importadas: el RPC rechaza con `22023` cualquier otra
  clave, y una columna sin valor viaja `null`, nunca ausente); `dealerPairError` valida los dos contenedores, que el export sea uno
  solo y el largo del destino; `resolveDealerPairInputs` mezcla los defaults con el prefill (con el export de una sola celda, la otra
  toma el default de su contenedor). Los dos dorados del Excel salen de entradas distintas: cada uno es **su propia pareja** y se mira el
  total de su contenedor.
- **Alta** (`saveDealerQuotePair`): sesión → `dealerPairError` → `checkFormulaVersion` y plantilla publicada **una vez** → un solo
  `.insert([fila20, fila40])` (una sentencia en una transacción; el trigger diferido valida la pareja al commit) y redirige a la de
  20 pies, elegida por `dealer_container` y no por el orden del `RETURNING`. Reemplaza a `saveDealerQuote`.
- **Edición** (`updateDealerQuotePair`): una sola RPC, `update_dealer_quote_pair`, con el `updated_at` **como string** que leyó el editor
  (`getDealerPairForEdit`: las dos filas por `dealer_pair_id`, acotado por diseño; es la única lectura que `/editar` suma, y la abre
  igual por la de 20 que por la de 40). Un `PT409` (`conflictFlag`) vuelve como `conflict: true`: el cotizador dice «Alguien guardó esta
  cotización mientras la editabas», deshabilita «Guardar» y ofrece «Recargar» (`router.refresh()`, el caso (b) de `CLAUDE.md`: el camino
  de éxito revalida y no refresca). El cotizador de una pareja en edición se remonta cuando cambia su `updated_at` (la `key` del
  switcher): sin eso el estado local, que se lee sólo al montar, se quedaría con lo que el otro ya pisó. Un `42501` es «sin permiso» y una
  pareja borrada es «ya no existe»; ninguno se muestra como conflicto.
- **La pantalla**. Sin selector de contenedor; el encabezado dice «Dos versiones: 20 pies (1 vehículo) y 40 pies (2 vehículos) · los montos son
  por vehículo». Transporte: una celda por contenedor, cada una con su ⚙ (`quote_dealer_transport_20/40`), y un solo «Elegir destino». Export
  híbrido: dos celdas, habilitadas sólo con el tipo Híbrido / Eléctrico (antes, un switch). Las dos celdas van apiladas a `xl` (en media columna el rótulo se cortaba justo en el «20/40 pies») y lado a
  lado desde `2xl`. Dos totales («20 pies · 1 vehículo», «40 pies · 2 vehículos»), lado a lado y apilados en el teléfono; «Vista previa» muestra
  las dos tarjetas.
- **El destino** (`dealer_destination`, texto: foto del nombre, sin FK). Elegir una fila de la tabla llena las dos celdas y lo guarda;
  **editar a mano cualquiera de las dos celdas lo borra** (en `update` del hook, un solo lugar). Se ve en el cotizador y en el desglose del
  drawer («Transporte · Miami»); no sale en la tarjeta ni en Compartir.
- **«Cotizar de nuevo»** (`prefillParamsForQuote(quote, mode, sibling)`): la tarjeta, el drawer y el historial del lead pasan la hermana
  que ya tienen (cero lecturas nuevas). Sobre una pareja trae los dos transportes, el export y el destino; sobre una suelta, sus valores
  (el otro contenedor toma los de la fórmula); desde el drawer del lead, sólo título y cliente. **Siempre crea una pareja nueva.**

## Puntos de extensión

- **Nuevo campo del cálculo**: `usa|china|office/lib/build-quote-*.ts` (fórmula
  pura) → sección/modal en `components/quote/` → columna en `quotes` (BD) →
  `pnpm gen:types`. Añadirlo también al snapshot y al export-data si debe verse
  en la imagen compartible.
- **Nuevo origen de cotización** (el checklist que destiló agregar `office`, y
  que Compra dealer USA corrigió; se escribe acá porque descubrirlo a mano
  costó una fase entera de exploración las dos veces). Empezar por el tipo
  (paso 2): el compilador marca casi todo lo demás.

  1. **BD**: ampliar `quotes_import_source_check` y `qfv_import_source_chk`
     (viven inline en el `CREATE TABLE` del dump, así que va `DROP` + `ADD`, no
     `ALTER`) y decidir la rama del CHECK `quotes_final_requires_vehicle` (sin
     rama = nunca final, como dealer). Columnas nuevas si hacen falta. Cada
     `CREATE OR REPLACE` con su `REVOKE … FROM PUBLIC, anon` de firma completa,
     y la migración en un solo `BEGIN … COMMIT`. Sumarla a los tests que fijan
     qué migraciones siguen a cada una (los `files.at(-N)` de `logistica/lib` y
     `test/sql-parity`), y si toca `quotes`, nombrarla en
     `DELIBERATE_QUOTE_ALTERS` de `china/lib/china-units-bodies.test.ts`.
  2. **Tipo**: el valor a `ImportSource` en `@/types/database` — es la única
     fuente del vocabulario, igual que `QuoteKind` — y a `IMPORT_SOURCES`
     (`src/lib/import-source.ts`), de donde salen el filtro, las pestañas de
     fórmula, la tarjeta de modos y `isImportSource`.
  3. **Lecturas**: columnas nuevas a `QUOTE_BASE_COLUMNS`
     (`queries/quote-select.ts`) y al `Pick<>` de `QuoteWithLinks` (`types.ts`) —
     el compilador NO avisa: sin esto la columna llega `undefined`.
  4. **Motor**: subdominio nuevo con las cuatro piezas —
     `default*Inputs(params, rates)` → `compute*(inputs)` →
     `*QuoteRow(inputs, computed, links)` → actions `save*`/`update*`. Las
     actions recalculan en el servidor, validan el `formula_version_id` con
     `checkFormulaVersion` y usan `.update(...).select('id').maybeSingle()`
     (ver `china/actions.ts`).
     4b. **Fórmula**: su conjunto de claves en `configuracion/lib/quote-formula.ts`
     (y en `isVersionedQuoteSetting`, que se arma con los arreglos de cada
     origen), en `validate_quote_formula_params` y `quote_formula_save_draft`
     (SQL; `quote-formula-allowlist.sql-parity.test.ts` las compara), más una
     fila v1 publicada en `quote_formula_versions` por migración — y su espejo
     en `supabase/seed/01_base.sql`, que tienen que moverse juntos
     (`dealer-formula-seed.test.ts` es el modelo). Una clave nueva que nace
     versionada NO lleva columna en `app_settings`. `getPublishedFormulaVersions()`
     exige USA/China/Oficina; un origen nuevo conviene sumarlo como opcional
     (como dealer) para que su falta no tumbe a los demás.
     4c. **Presentación**: sus seis columnas de `app_settings`
     (`quote_exchange_mode_*`, `quote_show_bob_*`, `quote_show_exchange_mode_*_*`)
     con sus dos CHECK, las líneas de `update_quote_constants`, las claves en
     `QUOTE_SETTING_TYPES`/`PRESENTATION_KEYS`, y el origen en
     `quote-exchange-mode-by-source.sql-parity.test.ts`.
     4d. **Grilla**: bandas en `configuracion/lib/quote-formula-rows.ts` (una fila
     editable por clave), su rama en `formula-grid.tsx`, `publish-confirm-modal.tsx`
     y `lib/formula-preview.ts`, y el historial en `queries/cotizacion-config.ts`.
  5. **Validación**: rama en `assertFinalVehicleLink`
     (`lib/quote-validation.ts`) **antes** del fallback, con mensaje en español,
     y el mismo motivo en `convertToSaleDisabledReason` (`lib/quote-card-vm.ts`)
     y en `convert_quote_to_sale` (SQL).
  6. **Export**: builder de `QuoteExportData` + tarjeta, y **los dos** puntos de
     decisión de la sección anterior. La tarjeta es una v1 publicada en
     `quote_card_template_versions` por migración (con `qctv_import_source_chk`,
     `validate_quote_card_definition` —su allowlist de variables— y
     `quote_card_template_save_draft`), el mismo JSON en el seed TS, en la
     migración y en `supabase/seed/01_base.sql` (`dealer-card-template-seed.test.ts`
     es el modelo), su catálogo en `lib/card-variables/` y su contexto en
     `lib/card-context/`. Los fixtures nuevos van al golden
     (`pnpm gen:card-template-golden`: sólo puede **agregar**; que cambie uno de
     los otros orígenes es un bug) y a `layout.test.ts`, que rearma la matriz.
     Mientras no haya tarjeta, el origen va fuera de `CardTemplateSource`.
  7. **Tasación**: `build*AppraisalData` en `lib/quote-appraisal.ts` y su caso
     en `appraisalForQuote` y `buildAppraisalAmounts` (los `switch` exhaustivos
     que usan la card, el drawer, el panel de acciones y el historial del lead).
  8. **Editor de compartir**: rama en `lib/build-editor-quote.ts` (de dónde
     salen las fotos) y el embed correspondiente en `QUOTE_SHARE_SELECT`. Si el
     origen no tiene vehículo, el texto sale del `summary` de `ShareableQuote`
     (`buildVehicleText`) y las fotos quedan en su estado vacío. Y lo
     mismo para el **listado y el modal**: rama en `resolveLinkedVehicle`
     (portada de la card y el drawer), el embed con fotos en `QUOTE_DETAIL_SELECT`
     - su ruta en `COVER_EMBEDS` (para que `onlyCoverPhoto` la acote), y rama en
       `fetchShareLinkedVehicle`/`toShareLinkedVehicle` (fotos y ficha de Compartir).
       Sin estas tres, la cotización del origen nuevo sale sin foto ni ficha.
       `/compartir/[id]` no ramifica: arma el editor para cualquier id, así que un
       origen sin tarjeta necesita su guardia ahí (dealer la tuvo hasta que tuvo
       tarjeta).
  9. **Prefills**: `build*PrefillParams` (`list/lib/prefill-params.ts`) y su
     caso en `prefillParamsForQuote`, `build*EditPrefill`
     (`lib/quote-edit-prefill.ts`), y los «Cotizar de nuevo» de la card, el
     drawer, la ficha de lead (`quote-history-card.tsx`) y el drawer del lead
     (`leads/components/lead-quick-drawer/cotizaciones-tab.tsx`). Los params
     tienen que llevar los montos **guardados** y las constantes del snapshot
     (no las de hoy): un test que recalcula desde la URL y compara contra los
     inputs originales (`dealer-share-prefill.test.ts`) es lo que lo prueba.
     Y los rótulos de la pestaña Cambios si el origen reusa columnas con otro
     nombre (`quote-field-labels.ts`).
  10. **UI**: `SOURCE_OPTIONS` en `quote-config-header.tsx`, su `case` en el
      `switch` de `new-quote-switcher.tsx`, y `initialSource`/prefill en
      `/cotizaciones/nuevo` y `/cotizaciones/[id]/editar`.
  11. **Vocabulario**: `IMPORT_SOURCE_LABEL` e `IMPORT_SOURCE_BADGE`
      (`src/lib/import-source.ts`, re-exportados por `constants.ts`) — de ahí
      salen el badge del listado, el mini-detalle, el historial y las opciones
      del filtro. Exhaustivos: un origen sin rótulo no compila.
  12. **Filtro**: sale solo de `IMPORT_SOURCES` (`QUOTE_IMPORT_SOURCES` en
      `lib/quotes-filters.ts`).

- **Nuevo filtro del listado**: `lib/quotes-filters.ts` (esquema del panel +
  `parseQuoteFilters`) y `queries/quotes-list.ts` (`getQuotesList`, que aplica
  los filtros una sola vez para las dos ramas: búsqueda y paginada). Catálogos
  dinámicos en `queries/quote-filter-options.ts`.
- **Nueva tab del detalle**: un archivo en `components/quote-quick-drawer/` +
  su entrada en el array `tabs` de `quote-quick-drawer-body.tsx`.
- **Nuevo tipo de impuesto/regla fiscal**: `constants.ts` +
  `lib/build-quote-*.ts`; las tablas de referencia fiscal se editan inline en
  `components/tax-modal.tsx` (ver abajo).
- **Cambiar un factor de depreciación**: no se toca código. Se edita desde
  `DepreciationModal`, dentro del propio wizard (disparador junto a las pills
  «Factor DP», solo admin/owner), que escribe en `quote_depreciation_factors`
  vía `configuracion/actions/depreciation-actions.ts`. Se lee con
  `queries/depreciation.ts`; `depreciation.ts` (raíz de la feature) solo
  aporta los tipos y `mapFactorAcrossTables`. Dar de baja una fila es lógico
  (`is_active`), nunca `DELETE`, y no afecta cotizaciones ya guardadas: el
  factor usado queda congelado en `constants_snapshot`/`china_snapshot`.
- **Nuevo valor por defecto editable desde el wizard**: la clave a
  `QUOTE_SETTING_TYPES` (`configuracion/lib/quote-settings.ts`),
  **clasificarla** en uno de los seis conjuntos de
  `configuracion/lib/quote-formula.ts` —USA, China, Oficina, Compra dealer
  USA, tipo de cambio o presentación; si no, la guarda de exhaustividad deja de compilar a propósito,
  para que nadie agregue una clave sin decidir si se versiona—, la misma clave
  en el allowlist de `validate_quote_formula_params` (SQL, que es el candado
  real: PostgREST expone las RPC al navegador), y la prop `defaultSetting={{
key, label }}` al `XCell` que lo consume — o `formulaDefaultSetting` si el
  ajuste respalda el badge de fórmula y no el valor principal (fees,
  transferencia, garantía de participación). Columna nueva en `app_settings`
  sólo si **no** se versiona; las versionadas viven en
  `quote_formula_versions.params`.

## Valores por defecto vs. valor de esta cotización

Toda la configuración del cotizador se edita **desde el cotizador**, no desde el
panel de admin. El `XCell` distingue dos acciones con dos zonas distintas:

- **Clic en el número o en el badge** → cambia sólo la cotización abierta.
  Es lo que ve y usa cualquier asesor, igual que siempre.
- **Botón ⚙ (`Settings2`)** → sólo admin/owner. Abre `QuoteDefaultModal`, que
  escribe el valor por defecto **global** vía `updateQuoteSetting` (una clave
  por llamada). Los porcentajes se escriben en entero (12 = 12%). Una casilla
  marcada por defecto, «Aplicar también a esta cotización», es el único puente
  entre ambos.

**Dónde vive el código.** La celda en sí (valor, formato, colores, edición,
revertir, valor secundario, `disabledReason`, `suggested`, `decimals`) es el
núcleo `src/components/ui/x-cell.tsx`, que no importa nada de `@/features/*`:
recibe `live` y el ⚙ (`settingsSlot`, con el botón `XCellSettingsButton`) por
props. `components/x-cell.tsx` es el envoltorio de esta feature —mismo nombre y
mismas props que siempre, sin `decimals`—: llama a `useLive()` y
`useQuoteDefaults()` y arma el ⚙ con `x-cell-default-setting.tsx` (botón +
`QuoteDefaultModal`). Los cinco archivos de los wizards importan el envoltorio.

El permiso llega por contexto (`QuoteDefaultsProvider`, montado en
`new-quote-switcher.tsx`) y no por props: el `XCell` ya consumía `useLive` con
el mismo patrón. Fuera del wizard el contexto devuelve `canEdit: false`, así que
el ⚙ no aparece. Por el mismo contexto viaja el **origen** del wizard, que el ⚙
necesita (ver abajo) — y no por las ~40 props `defaultSetting`, que serían 40
oportunidades de escribir el origen equivocado.

Guardar un default hace `router.refresh()`: los defaults son prop de un Server
Component, así que `makeDefaults(formula, rates)` (un `useMemo`) recalcula
`defaults` mientras el `state` del wizard queda intacto. Por eso cambiar el
default no altera la cotización en curso; sólo mueve la referencia contra la
que se pinta el anillo «modificado».

### El ⚙ afecta a UN origen, y lo dice

Hasta 20260827000000 las 28 constantes de cálculo vivían en columnas de
`app_settings`, y **12 de ellas las leían los dos motores de la misma columna**:
`quote_flete`, `quote_sure_percent`, `quote_gto_pto`, `quote_gto_garage`,
`quote_utility`, `quote_gasoline_dp_factor`, `quote_transfer_percent` y los
cinco `quote_policy_*`. O sea que mover el flete desde el ⚙ del cotizador USA
**movía también el de China**, porque era el mismo número.

Ya no. Cada origen tiene su propia serie de versiones en
`quote_formula_versions` (una por `import_source`), y el ⚙ publica la versión
**N+1 del origen del wizard donde se tocó**, con la clave cambiada, la vigente
como `source_version_id` y una `note` autogenerada («flete: 900 → 950, desde el
cotizador»). Los otros dos orígenes no se enteran.

Eso es la capacidad que el versionado compra, pero el usuario **no puede
enterarse por el total de una cotización**: el modal del ⚙ nombra el origen en
el título («Valor por defecto — Flete marítimo · USA»), lo dice en el aviso
ámbar («…de USA; China y Oficina no cambian») y el tooltip del botón también.
De las 23 claves que **no** se versionan, los 2 tipos de cambio reales
(oficial y paralelo) y los 3 nombres visibles son globales; el widget del
topbar edita las dos tasas y la tarjeta de configuración edita los nombres.
Las 18 restantes (modo por defecto + mostrar Bs + cuatro opciones visibles del
selector, seis ajustes por origen) ya son por origen igual que las versionadas:
el ⚙ del wizard sólo escribe la configuración DEL ORIGEN ABIERTO
(`quote_exchange_mode_{source}`, `quote_show_bob_{source}` y
`quote_show_exchange_mode_{mode}_{source}`) y su aviso lo dice («…de China»)
en vez de prometer «todas las cotizaciones nuevas» como antes de esa migración.
Las veintitrés siguen
gobernadas por `update_quote_constants` — la diferencia con lo versionado es el
RPC que las escribe, no si son globales o por origen.

La visibilidad se aplica sólo a las opciones del selector del encabezado:
Oficial, Paralelo, Unificado y Ambos se pueden habilitar por separado para cada
origen. Los `XCell` de dólar oficial/paralelo siempre se muestran y no dependen
de esta configuración. El modo por defecto debe permanecer visible; la base lo
garantiza con un `CHECK` por origen.

Dos cosas que conviene saber antes de tocar esto:

- El publish es **optimista**: la RPC recibe cuál era la versión publicada al
  abrir el modal y falla ruidosa si otro admin publicó en el medio, en vez de
  pisar en silencio. El mensaje llega tal cual al toast.
- El ⚙ publica con `quote_formula_save_draft` + `quote_formula_publish`, y
  `save_draft` **sobreescribe el borrador abierto** de ese origen
  (`qfv_one_draft_uq`, a lo sumo uno). La sección Fórmulas de
  `/configuracion` es la pantalla que crea esos borradores, y la colisión
  con el ⚙ ya está guardada, no evitada: `saveFormulaDraft`
  (`configuracion/actions/formula-actions.ts`) relee el publicado vigente y
  lo compara contra el `expectedPublishedId` que tenía el editor al abrirse,
  ANTES de llamar a la RPC — si el ⚙ publicó de por medio, el guardado del
  admin falla pidiendo recargar en vez de pisar en silencio. La RPC en sí no
  se tocó (no tiene ese parámetro); el guard vive en la action porque es la
  única capa que puede hacer esa comparación.

### Con qué versión calcula el wizard, y cuál se guarda

`getPublishedFormulaVersions()` (`queries/formula-versions.ts`) baja las
versiones publicadas (la de Compra dealer USA, opcional) por props hasta `QuoteDefaultsProvider`, junto a
`settings`. De ahí salen los `default*Inputs`; `app_settings` sólo aporta lo que
no se versiona: los dos tipos de cambio, el modo de presentación y las
preferencias visuales del editor.

`quotes.formula_version_id` dice **de qué juego publicado salieron** los
defaults. No hace falta para reproducir el total —eso ya está en
`constants_snapshot`/`china_snapshot`, que además incluye los overrides por
cotización— sino para explicarlo y auditarlo. Tres reglas:

1. **Viaja con la cotización.** El id con el que calculó el cliente va en
   `links`, el servidor lo valida (que exista y que sea de ese origen,
   `checkFormulaVersion`) y lo persiste. Si no cuadra es un error explícito,
   nunca una caída silenciosa a la vigente. La FK compuesta
   `quotes_formula_version_fk` es el candado real; el chequeo de la action está
   para dar el mensaje en español.
2. **Editar recalcula con SU versión, jamás con la vigente.** El editor lee la
   versión de la cotización por id —normalmente `archived`— y con ella siembra
   los defaults. Corregir un título no puede mover un total.
3. **`NULL` = anterior al versionado**, y se queda en `NULL`. No hay backfill:
   la v1 es el estado de `app_settings` el día de la migración, no el del día
   en que se creó cada cotización vieja, y apuntarlas ahí afirmaría algo falso
   con la autoridad de una FK. Sus defaults salen de la publicada, que da los
   mismos números que daba `app_settings`.

El snapshot sigue siendo **la autoridad para recalcular**: los `build*Prefill`
pisan los defaults con los valores congelados, y la versión sólo completa lo
que el snapshot no tenga.

**China calcula su póliza con el motor de USA pero con los params de CHINA.**
Es el único punto donde los dos orígenes se tocan (`toPolizaInputs`), y con las
v1 los 12 compartidos son idénticos, así que cruzarlos **no movería ni un total
y ningún test lo detectaría**. El candado es de tipos —`UsaFormulaParams` y
`ChinaFormulaParams` no son asignables entre sí— más una aserción dirigida en
`scripts/verify-formula-parity.ts`.

### La grilla de fórmula en `/configuracion/cotizacion`

`FormulasAdmin` reemplazó el viejo editor de inputs agrupados por una grilla
estilo planilla (`FormulaGrid` + `formula-grid-table.tsx`/
`formula-totals-panel.tsx`/`formula-detail-panel.tsx`, todos en
`components/formulas/`), traduciendo el prototipo de la planilla Excel de
cotización. Las bandas van en el orden real de cálculo — tipo de cambio →
unidad de ejemplo → CIF → impuestos → póliza → lado origen → total —, no en
el de `USA_FIELD_GROUPS`/`CHINA_FIELD_GROUPS`
(`configuracion/lib/quote-formula.ts`), que sigue existiendo para el
`FormulaFieldMeta` que consumen otras pantallas. El modelo de filas/bandas en
sí (`configuracion/lib/quote-formula-rows.ts`) no vive acá por el mismo
motivo que `quote-formula.ts`: `cotizaciones → configuracion`, nunca al
revés.

Al elegir una celda, sus precedentes se marcan con un borde punteado ámbar —
declarados por **id de fila**, nunca por la etiqueta visible (ver el
comentario de `quote-formula-rows.ts`: comparar por texto rompía la mitad de
los casos). La «unidad de ejemplo» (remate/tabla/grúa/transporte en USA,
compra en China) es un sandbox local dentro de `FormulaGrid` — no persiste,
no toca `values` del borrador, y por eso editarla nunca activa el badge ni el
estado «cambios sin publicar»; es hoy la única fuente del ejemplo en vivo (el
`REFERENCE_FOB_USD` de `lib/formula-preview.ts` quedó acotado al antes/después
de publicar).

El panel «Totales» muestra USD/BOB lado a lado con el desglose de qué se
convierte a qué tipo de cambio.

Al lado del selector de tipo de cambio de la vista previa,
`FormulaExchangeLegend` explica los cuatro modos (`official`/`blue`/`unified`/
`both`, los mismos cuatro en USA y en China desde `20260914130000`) con el
monto real de cada uno y que «unificado» no es una tasa nueva sino la suma de
las líneas: el total en bolivianos guardado es el mismo entre `official`/
`blue`/`both` (en USA, dealer y China), pero `unified` coacciona el dólar
oficial al paralelo antes de que llegue al motor (`engineOfficialDollar`), así
que sí mueve `computed_total_bob` frente a los otros tres — la leyenda lo aclara
en vez de afirmar la invariancia para los cuatro. En USA suma el efecto de la cuenta especial (entra a la base de la
comisión por giro y a los costos al paralelo, nunca al CIF); en China explica
en cambio por qué el total oficial (`chinaNominalTotalUsd`, derivado de
`china_snapshot`) es un número real y distinto del paralelo, y no el mismo
paralelo con la etiqueta cambiada.

El header (arriba de la grilla) tiene el badge verde de versión publicada, un
badge ámbar con el conteo de cambios sin publicar (sólo si hay), y
«Descartar» — un reset puramente local (`setValues(baseParams)`, sin action
ni request), distinto de «Revertir» en el historial, que sí publica una
versión nueva. El **modelo de versionado** en sí (por qué `params jsonb`,
draft único por origen, qué significa revertir) está en
[`docs/DECISIONES.md`](../../../docs/DECISIONES.md#2026-08-27--el-modelo-de-fórmulas-versionadas-params-jsonb-un-borrador-por-origen-revertir-es-publicar-una-copia)
— no se repite acá.

Las tablas de ayuda (`tax_vehicle_types`, `tax_ice_brackets`,
`transport_rates`) se editan inline dentro de su propio modal —`TaxModal`,
`TransportModal`, `ChinaTransportModal`, `DealerTransportModal`— con
lápiz/papelera por fila y una fila «+ Añadir», también sólo para admin/owner. Las actions siguen viviendo en `configuracion/actions/`.

`quote_depreciation_factors` también se edita en un modal del wizard
(`DepreciationModal`, disparador junto a las pills «Factor DP», antes tenía
ruta propia en `/cotizaciones/depreciacion` — movido el 2026-09-01). A
diferencia de `/configuracion/roles`, que sí necesita ruta propia, acá no
hacía falta un gate server-side previo al render: alcanza con esconder el
botón tras `canEdit` (mismo gate que el ⚙ del `XCell`), porque las tres
actions ya validan `checkAdminOrOwner()` en el servidor — no hay nada que "ya
se haya enviado" con solo ver un botón oculto. `DepreciationTableEditor`
sigue el patrón visual de `TaxModal` (lápiz/papelera por fila, fila «+
Añadir»), con la papelera reemplazada por un toggle Desactivar/Reactivar: la
baja es lógica, no `DELETE`. Recibe qué variantes pintar por el prop
`scopes`: el modal le pasa `['usa']`/`['usa_moto']` (con
`SegmentedControl` para elegir, abriendo en la que corresponde al
`vehicleType` actual) para USA, o `['china']` sin pestañas para China —nunca
las tres juntas.

- **Nueva acción de moderación**: `actions.ts` +
  `components/quote-quick-drawer/moderacion-tab.tsx` (el estado optimista vive
  en `list/hooks/use-quote-item-actions.ts`).
- **Catálogo China**: `catalog-actions.ts` + `china/components/quote/catalog-*`.
- **Catálogo Oficina**: `office/components/quote/catalog-*` — mismo patrón que
  el de China, pero delegando alta/edición/detalle en `@/features/catalogo`
  en vez de tener su propio CRUD (Oficina no tiene un `catalog-actions.ts`
  propio; usa las actions de `catalogo`).
