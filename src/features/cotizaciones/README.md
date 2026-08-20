# Cotizaciones

## Propósito

Cotizador de importación de vehículos: calcula el costo total de traer un
vehículo desde **USA** o **China** (subasta/FOB, transporte, comisión,
impuestos GA/IVA/ICE, póliza, etc.), lo guarda como una `quote`, y lo lista con
historial, comentarios/moderación, favoritos y adjuntos. Es la feature más
grande del proyecto; está partida en dos subdominios (`usa/`, `china/`) que
comparten la raíz.

## Estructura de carpetas

```
cotizaciones/
├── types.ts                     # QuoteWithLinks / QuoteDetail (tipos transversales), ExchangeMode, SelectedLead, ActionResult
├── constants.ts · depreciation.ts   # constantes de cálculo · tipos + helper de depreciación (los factores viven en BD)
├── actions.ts                   # moderación/comentarios/favoritos (report, invalidate, deleteQuote, addQuoteComment…)
├── catalog-actions.ts           # CRUD del catálogo China (categorías, vehículos de catálogo, imágenes)
├── queries/                     # lecturas server-only + clientes realtime (.client.ts)
│   ├── new-quote.ts             #   getNewQuoteData (settings + rutas + tax + depreciación para el wizard)
│   ├── depreciation.ts          #   getDepreciationFactors (pills del wizard) · getDepreciationFactorRows (con id, para el editor)
│   ├── quotes-list.ts           #   getQuotesList (devuelve QuoteDetail), getQuoteDisplaySettings, getVehicleFilterInfo, favoritos
│   ├── quote-select.ts          #   QUOTE_LINKS_SELECT · QUOTE_DETAIL_SELECT · QUOTE_SHARE_SELECT (ver abajo)
│   ├── quote-for-share.ts       #   getQuoteForShare (QuoteDetail + catálogo China) para /compartir/[id]
│   ├── quote-revisions.client.ts #  fetchQuoteRevisions (historial de ediciones, tab «Cambios»)
│   ├── quote-comments.client.ts · quote-attachments.client.ts   # fetch + realtime (cliente browser)
│   ├── vehicle-quote-history.client.ts   # otras cotizaciones del mismo vehículo (tab Historial)
│   └── tax-reference.client.ts · transport-routes.client.ts
├── hooks/                       # use-quote-wizard, use-quote-attachments, use-tax-reference
├── lib/                         # poliza.ts, catalog-images.ts, quote-appraisal.ts (ver Dependencias), quotes-filters.ts (panel del listado)
│   └── build-editor-quote.ts    #   aplana USA (columnas planas) y China (catálogo) al EditorQuote de share
├── stores/                      # scraping-store.ts (zustand del scraping USA)
├── components/                  # compartidos entre subdominios (new-quote-switcher, tax-modal, client-assign-modal, quote-attachments-section, x-cell)
│   ├── quotes-list-client.tsx · quote-card.tsx   #   listado clicable
│   ├── quote-quick-drawer/           #   detalle en drawer: cascarón + body (tabs) + footer + una tab por archivo
│   ├── quote-export-template.ts      #   resolveExportTemplate(import_source): USA vs China, único punto
│   ├── quote-share-editor.tsx        #   puente 'use client' hacia el editor de share (le inyecta la tarjeta)
│   ├── quote-defaults-provider.tsx   #   contexto { canEdit, settings } que consume el XCell
│   ├── quote-default-modal.tsx       #   editor del valor por defecto global de una celda
│   ├── quote-mode-default-modal.tsx  #   ídem para quote_exchange_mode / quote_show_bob
│   ├── transport-rates-table.tsx · transport-route-meta.tsx  # tabla de tarifas editable (USA + China)
│   └── depreciation-table-editor.tsx  #   editor de /cotizaciones/depreciacion (tres tablas: usa/usa_moto/china)
├── list/                        # piezas del ítem de cotización
│   ├── components/quote-item/   # comentarios, modales de confirmar/reportar, utils del snapshot
│   ├── components/status-semaphore.tsx
│   ├── hooks/                   # use-quote-comments, use-quote-item-actions
│   └── lib/                     # comment-tree.ts, prefill-params.ts
├── usa/                         # subdominio USA
│   ├── actions/quotes.ts        #   saveQuote, getDeliveredQuoteForVehicle
│   ├── components/quote/        #   index (wizard) + secciones/modales + vehicle-section/
│   ├── lib/                     #   build-quote-usa(.export-data), export-data
│   ├── utils/                   #   prefill, url helpers
│   └── types.ts
└── china/                       # subdominio China (misma forma que usa/)
    ├── actions.ts               #   saveChinaQuote
    ├── components/quote/         #   index + advanced-config + catalog-picker/vehicle modals + total/transport/commission
    ├── hooks/use-china-quote.ts
    ├── lib/                      #   build-quote-china(.export-data), catalog-vehicle-draft
    ├── queries/catalog-vehicle-images.client.ts
    └── types.ts
```

## Flujo de datos

Tres rutas bajo `src/app/(dashboard)/cotizaciones/`, todas Server Components
que delegan en `queries/` (nunca consultan Supabase directo):

- **`page.tsx` (listado)**: `getQuotesList({...})` (paginado + filtros) +
  `getUserFavoriteQuoteIds` + `getQuoteDisplaySettings` +
  `getVehicleFilterInfo`. Baja todo a `QuotesListClient`, que renderiza una
  `QuoteCard` por fila y **un solo** `QuoteQuickDrawer` fuera del map.
- **`nuevo/page.tsx` (crear)**: `getNewQuoteData()` (settings del cotizador,
  rutas de transporte, referencia fiscal, factores de depreciación activos) +
  prefill desde `searchParams`; pasa todo a `NewQuoteSwitcher`, que elige el
  wizard `usa/` o `china/`.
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

## Los tres SELECT de `quotes`

`queries/quote-select.ts` es el único lugar donde vive la lista de columnas.
Son **tres** y no uno porque hay dos formas de cotización, que espejan los tipos
de `types.ts`:

| Constante             | Produce          | La usan                                                                                      |
| --------------------- | ---------------- | -------------------------------------------------------------------------------------------- |
| `QUOTE_LINKS_SELECT`  | `QuoteWithLinks` | `vehiculos/queries/vehicles-list.ts` (+ `vehicle_id`) y `vehicle-quotes.client.ts`           |
| `QUOTE_DETAIL_SELECT` | `QuoteDetail`    | listado, historial del lead y «última cotización entregada» — las tres abren el mismo drawer |
| `QUOTE_SHARE_SELECT`  | `QuoteForShare`  | `/compartir/[id]` (detalle + catálogo China con fotos)                                       |

La diferencia no es cosmética: `QUOTE_LINKS_SELECT` **omite a propósito** el
embed `vehicle:vehicles(...)`, la moderación y `participation_guarantee_percent`.
Las superficies de `vehiculos` ya están en el contexto de un vehículo, así que
traer sus 25 columnas por cada cotización de cada fila del inventario sería
repetir el mismo objeto N veces para nada. Si hace falta una columna nueva en
todas, va en `QUOTE_BASE_COLUMNS`; si sólo la usa el drawer, en el bloque de
`QUOTE_DETAIL_SELECT`.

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

`CHINA_CONSTANT_KEYS` (en `china/lib/build-quote-china.ts`) es la única fuente
del vocabulario: el snapshot se escribe recorriéndolo y `chinaInputsFromSnapshot`
lo lee al revés, así que lo que se congela y lo que se recupera no pueden
divergir.

## Componentes/hooks principales

- **`new-quote-switcher.tsx`** — elige entre wizard USA y China según el modo.
- **`usa/components/quote/index.tsx` · `china/components/quote/index.tsx`** —
  los dos wizards; dueños del estado del formulario, orquestan secciones/modales
  y el resultado exportable (`client-quote-result-image.tsx`).
- **`usa/components/quote/vehicle-section/`** — búsqueda/scraping del vehículo
  de subasta (banner, feedback, retry countdown, `scraping-store`).
- **`components/quote-quick-drawer/`** — el detalle: cascarón `Drawer`, body con
  las tabs y los modales, footer de acciones, y una tab por archivo.
- **`list/components/quote-item/`** — piezas compartidas del ítem: hilo de
  comentarios y modales de confirmar/reportar.
- **`hooks/use-quote-wizard.ts` · `china/hooks/use-china-quote.ts`** — estado +
  derivados del cálculo de cada wizard.
- **`queries/*`** — único punto de entrada de datos (server-only) + los
  `*.client.ts` para fetch/realtime desde el browser.

## Dependencias

- **`@/features/share`** (solo lectura): `ShareModal`, `ShareEditor`,
  `QuoteAppraisalButton`, tipos `ShareableQuote`/`QuoteExportData`/`EditorQuote`.
  La dirección es siempre `cotizaciones → share`: las tarjetas de export
  (`QuoteExportCard`, `ChinaQuoteExportCard`) viven aquí y entran allá
  **inyectadas por props**, resueltas por `resolveExportTemplate`.
  `cotizaciones/lib/quote-appraisal.ts` **implementa** el contrato de tipo
  `QuoteAppraisalData` **definido en** `share/lib/quote-appraisal.ts` (productor
  aquí, definidor de tipo/render en `share`) — dos archivos homónimos a
  propósito, no duplicación.
- **`@/features/vehiculos`** (solo lectura): `actions/vehicle-crud`,
  `actions/search`, `actions/actions-copart` (`CopartScrapedData`) y el shim
  `subs/vehicle-form-cards` — para vincular/crear el vehículo de la cotización.
- **`@/features/live`** (solo lectura, `useLive`): modo presentación que oculta
  cifras sensibles.
- **`@/features/leads`** (`LeadCombobox`) y **`@/features/auth`**
  (`requireProfile`).
- **`@/components/ui`** (Modal, FilterBar, PaginationBar, use-confirm,
  use-reorderable-list) y **`@/lib`** (supabase, dates, utils).

## Puntos de extensión

- **Nuevo campo del cálculo USA/China**: `usa|china/lib/build-quote-*.ts`
  (fórmula pura) → sección/modal en `components/quote/` → columna en `quotes`
  (BD) → `pnpm gen:types`. Añadirlo también al snapshot y al export-data si debe
  verse en la imagen compartible.
- **Nuevo filtro del listado**: `lib/quotes-filters.ts` (esquema del panel +
  `parseQuoteFilters`) y `queries/quotes-list.ts` (`getQuotesList`, que aplica
  los filtros una sola vez para las dos ramas: búsqueda y paginada). Catálogos
  dinámicos en `queries/quote-filter-options.ts`.
- **Nueva tab del detalle**: un archivo en `components/quote-quick-drawer/` +
  su entrada en el array `tabs` de `quote-quick-drawer-body.tsx`.
- **Nuevo tipo de impuesto/regla fiscal**: `constants.ts` +
  `lib/build-quote-*.ts`; las tablas de referencia fiscal se editan inline en
  `components/tax-modal.tsx` (ver abajo).
- **Cambiar un factor de depreciación**: no se toca código. Se edita en
  `/cotizaciones/depreciacion` (solo admin/owner), que escribe en
  `quote_depreciation_factors` vía `configuracion/actions/depreciation-actions.ts`.
  Se lee con `queries/depreciation.ts`; `depreciation.ts` (raíz de la feature)
  solo aporta los tipos y `mapFactorAcrossTables`. Dar de baja una fila es
  lógico (`is_active`), nunca `DELETE`, y no afecta cotizaciones ya guardadas:
  el factor usado queda congelado en `constants_snapshot`/`china_snapshot`.
- **Nuevo valor por defecto editable desde el wizard**: añadir la columna en
  `app_settings` (`pnpm gen:types`), la clave a `QUOTE_SETTING_TYPES`
  (`configuracion/lib/quote-settings.ts`) y la prop `defaultSetting={{ key,
label }}` al `XCell` que lo consume — o `formulaDefaultSetting` si el ajuste
  respalda el badge de fórmula y no el valor principal (fees, transferencia,
  garantía de participación).

## Valores por defecto vs. valor de esta cotización

Toda la configuración del cotizador se edita **desde el cotizador**, no desde el
panel de admin. El `XCell` distingue dos acciones con dos zonas distintas:

- **Clic en el número o en el badge** → cambia sólo la cotización abierta.
  Es lo que ve y usa cualquier asesor, igual que siempre.
- **Botón ⚙ (`Settings2`)** → sólo admin/owner. Abre `QuoteDefaultModal`, que
  escribe el valor por defecto **global** en `app_settings` vía
  `updateQuoteSetting` (una clave por llamada). Los porcentajes se escriben en
  entero (12 = 12%). Una casilla marcada por defecto, «Aplicar también a esta
  cotización», es el único puente entre ambos.

El permiso llega por contexto (`QuoteDefaultsProvider`, montado en
`new-quote-switcher.tsx`) y no por props: el `XCell` ya consumía `useLive` con
el mismo patrón. Fuera del wizard el contexto devuelve `canEdit: false`, así que
el ⚙ no aparece.

Guardar un default hace `router.refresh()`: `settings` es prop de un Server
Component, así que `makeDefaults(settings)` (un `useMemo`) recalcula `defaults`
mientras el `state` del wizard queda intacto. Por eso cambiar el default no
altera la cotización en curso; sólo mueve la referencia contra la que se pinta
el anillo «modificado».

Las tablas de ayuda (`tax_vehicle_types`, `tax_ice_brackets`,
`transport_rates`) se editan inline dentro de su propio modal —`TaxModal`,
`TransportModal`— con lápiz/papelera por fila y una fila «+ Añadir», también
sólo para admin/owner. Las actions siguen viviendo en `configuracion/actions/`.

`quote_depreciation_factors` es la excepción: no tiene modal dentro del
wizard, tiene **ruta propia** (`/cotizaciones/depreciacion`), porque el enlace
desde `nuevo/page.tsx` necesita un gate server-side previo al render
(`requireRole`) y no solo el ocultamiento de un botón — mismo razonamiento que
llevó a `/configuracion/roles` a tener ruta propia en vez de vivir en un
`Modal`. `DepreciationTableEditor` sigue el patrón visual de `TaxModal`
(lápiz/papelera por fila, fila «+ Añadir»), con la papelera reemplazada por un
toggle Desactivar/Reactivar: la baja es lógica, no `DELETE`.

- **Nueva acción de moderación**: `actions.ts` +
  `components/quote-quick-drawer/moderacion-tab.tsx` (el estado optimista vive
  en `list/hooks/use-quote-item-actions.ts`).
- **Catálogo China**: `catalog-actions.ts` + `china/components/quote/catalog-*`.
