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
├── types.ts                     # QuoteWithLinks (tipo transversal), ExchangeMode, SelectedLead, PriceType, ActionResult
├── constants.ts · depreciation.ts   # constantes de cálculo y tabla de depreciación
├── actions.ts                   # moderación/comentarios/favoritos (report, invalidate, deleteQuote, addQuoteComment…)
├── catalog-actions.ts           # CRUD del catálogo China (categorías, vehículos de catálogo, imágenes)
├── queries/                     # lecturas server-only + clientes realtime (.client.ts)
│   ├── new-quote.ts             #   getNewQuoteData (settings + rutas + tax para el wizard)
│   ├── quotes-list.ts           #   getQuotesList, getDefaultExchangeMode, getVehicleFilterInfo, favoritos
│   ├── quote-detail.ts          #   getQuoteDetail, getQuoteAttachments, getQuoteDisplaySettings
│   ├── quote-comments.client.ts · quote-attachments.client.ts   # fetch + realtime (cliente browser)
│   └── tax-reference.client.ts · transport-routes.client.ts
├── hooks/                       # use-quote-wizard, use-quote-attachments, use-tax-reference
├── lib/                         # poliza.ts, catalog-images.ts, quote-appraisal.ts (ver Dependencias)
├── stores/                      # scraping-store.ts (zustand del scraping USA)
├── components/                  # compartidos entre subdominios (new-quote-switcher, tax-modal, client-assign-modal, quote-attachments-section, x-cell)
├── list/                        # el listado y su acordeón
│   ├── components/quote-accordion/   # un archivo por parte (summary, actions, comments, moderation, report-modal…)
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

Tres rutas bajo `src/app/(dashboard)/cotizaciones/`, todas Server Components que
delegan en `queries/` (nunca consultan Supabase directo):

- **`page.tsx` (listado)**: `getQuotesList({...})` (paginado + filtros) +
  `getUserFavoriteQuoteIds` + `getDefaultExchangeMode` +
  `getVehicleFilterInfo`. Renderiza `QuoteAccordionItem` por fila.
- **`nuevo/page.tsx` (crear)**: `getNewQuoteData()` (settings del cotizador,
  rutas de transporte, referencia fiscal) + prefill desde `searchParams`; pasa
  todo a `NewQuoteSwitcher`, que elige el wizard `usa/` o `china/`.
- **`[id]/page.tsx` (detalle)**: `getQuoteDetail(id)` + `getQuoteAttachments` +
  `getQuoteDisplaySettings`; muestra desglose, semáforo de estado, moderación y
  adjuntos.

Cálculo: los wizards (`usa|china/components/quote/index.tsx`) mantienen el
estado del formulario vía hooks (`use-quote-wizard`, `use-china-quote`) y
calculan en cliente con `lib/build-quote-usa|china.ts` (funciones puras). Al
guardar, `saveQuote`/`saveChinaQuote` (`'use server'`) persisten la `quote` +
snapshot de constantes y hacen `revalidatePath`. Comentarios y adjuntos usan
clientes realtime (`*.client.ts`) suscritos vía Supabase channels; la moderación
(`actions.ts`) revalida y el cliente hace `router.refresh()`.

## Componentes/hooks principales

- **`new-quote-switcher.tsx`** — elige entre wizard USA y China según el modo.
- **`usa/components/quote/index.tsx` · `china/components/quote/index.tsx`** —
  los dos wizards; dueños del estado del formulario, orquestan secciones/modales
  y el resultado exportable (`client-quote-result-image.tsx`).
- **`usa/components/quote/vehicle-section/`** — búsqueda/scraping del vehículo
  de subasta (banner, feedback, retry countdown, `scraping-store`).
- **`list/components/quote-accordion/`** — el acordeón del listado, partido por
  responsabilidad (summary, actions, comments, moderation, report-modal).
- **`hooks/use-quote-wizard.ts` · `china/hooks/use-china-quote.ts`** — estado +
  derivados del cálculo de cada wizard.
- **`queries/*`** — único punto de entrada de datos (server-only) + los
  `*.client.ts` para fetch/realtime desde el browser.

## Dependencias

- **`@/features/share`** (solo lectura, 11 imports): `ShareModal`,
  `QuoteAppraisalButton`, tipos `ShareableQuote`/`QuoteExportData`.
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
- **Nuevo filtro del listado**: `queries/quotes-list.ts` (`getQuotesList`) +
  `FilterBar` en `page.tsx`.
- **Nuevo tipo de impuesto/regla fiscal**: `constants.ts`/`depreciation.ts` +
  `lib/build-quote-*.ts`; la referencia fiscal editable vive en `configuracion`.
- **Nueva acción de moderación**: `actions.ts` +
  `list/components/quote-accordion/quote-moderation-actions.tsx`.
- **Catálogo China**: `catalog-actions.ts` + `china/components/quote/catalog-*`.
