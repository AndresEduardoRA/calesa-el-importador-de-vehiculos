# Inventario — vista de lista de cotizaciones (pre-rediseño)

**Propósito**: mapa de solo-lectura de cómo está construida hoy la lista de
cotizaciones (`/cotizaciones`), levantado antes de un rediseño. No implica
cambios; es snapshot al 2026-08-29. Mismo formato y nivel de detalle que
`docs/INVENTARIO-LEADS.md`.

## 1. Cadena de render: página → lista → card → drawer

- **Página**: `src/app/(dashboard)/cotizaciones/page.tsx` — Server Component
  `async` (`export default async function CotizacionesPage`, líneas 25-26),
  `export const dynamic = 'force-dynamic'` (línea 23).
  - `requireProfile()` y `getPerspective()` (líneas 34-35).
  - `Promise.all` de favoritos del usuario (`getUserFavoriteQuoteIds`),
    settings de display (`getQuoteDisplaySettings`), filtro por vehículo
    (`getVehicleFilterInfo`) y opciones de filtro (`getQuoteFilterOptions`)
    (líneas 43-49).
  - `getQuotesList(...)` (líneas 51-67) — trae `quotes`, `total`, `page`,
    `error`, `quoteCountByVehicle`.
  - `getSoldVehicleInfo` en una sola consulta batch para todas las cards,
    evitando N+1 (líneas 72-86).
  - Envuelve todo en `FilterShell` (`src/components/ui/filters/
filter-shell.tsx`, `'use client'`), recibiendo `groups` y `toolbarExtra`
    (líneas 100-143).
  - Renderiza `<QuotesListClient quotes={quotes} .../>` con 9 props: `quotes`,
    `quoteCountByVehicle`, `soldByVehicle`, `soldByOfficeVehicle`,
    `currentUserId`, `currentUserRole`, `exchangeMode`, `showBob`, `favIds`,
    `advisor` (líneas 146-157).
  - `<PaginationBar page={page} pageSize={QUOTES_LIST_PAGE_SIZE}
total={total} .../>` (líneas 158-166) — **paginación clásica server-side por
    número de página**, no scroll infinito. Se omite (línea 158) cuando hay
    búsqueda libre sin filtro de vehículo, porque ese modo trae hasta 500
    filas de una sola vez sin paginar (ver §3).
- **Lista**: `src/features/cotizaciones/components/quotes-list-client.tsx` —
  `'use client'` (línea 1).
  - Props (líneas 21-49): `quotes: QuoteDetail[]`, `quoteCountByVehicle?`,
    `soldByVehicle?`, `soldByOfficeVehicle?`, `currentUserId`,
    `currentUserRole`, `exchangeMode`, `showBob`, `favIds`, `advisor`.
  - `quotes.map(...)` (líneas 83-111) renderiza un `<QuoteCard>` por cada
    cotización — **carga completa de la página actual**, sin acumulador ni
    "cargar más": toda la data ya vino resuelta del Server Component.
  - Un comentario propio del archivo (líneas 12-19) dice explícitamente
    "mismo patrón que `LeadsListClient` y `VehiclesListClient`", pero a
    diferencia de `LeadsListClient` **no tiene scroll infinito**, solo
    paginación.
  - Qué card está abierta vive en la URL (`useUrlState('quote', ...)`, línea
    50), no en un estado de scroll.
  - Un único `<QuoteQuickDrawer>` fuera del `.map` que muestra el detalle de
    la cotización seleccionada (líneas 113-125).
- **Card individual**: `src/features/cotizaciones/components/
quote-card.tsx` — `'use client'` (línea 1).
  - Props (líneas 27-64): recibe `quote: QuoteDetail` completo, más flags
    derivados por el padre: `status`, `favCount`, `isFav`, `isAdminOrOwner`,
    `exchangeMode`, `live`, `siblingCount`, `soldElsewhere`, `visitedAt`,
    `isLastVisited`, `onOpen`.
  - **No hay view-model intermedio**: pinta directamente sobre `quote.*`
    dentro del JSX — `quote.title`/`quote.vehicle?.name` (línea 66),
    `quote.vehicle?.image_url` (líneas 93-104), `quote.reports_count`
    (líneas 91, 228), `quote.lead.full_name` (líneas 152-157),
    `quote.created_at` (línea 160), `quote.kind` (líneas 65, 138),
    `quote.import_source` (líneas 141-148), montos `computed_total_usd` /
    `computed_total_usd_blue` / `computed_total_bob` (líneas 192, 204, 211).
  - Toda la card es un único `<button type="button" onClick={onOpen}>`
    (líneas 70-72) — el único evento del elemento raíz abre el drawer;
    ningún ícono de acción vive en la card (ver §9).
  - Color de borde vía `style={{ borderLeft: STATUS_BORDER[status] }}`
    (línea 87, ver §6).
  - Subcomponente `<StatusSemaphore status={status}
reportsCount={quote.reports_count} />` (import línea 5, uso línea 91).
- **Drawer de detalle** (no es "la lista", pero es adonde van todas las
  acciones — ver §9): `src/features/cotizaciones/components/
quote-quick-drawer/quote-quick-drawer.tsx` — `'use client'` (línea 1).
  Recibe `quote: QuoteDetail | null` (línea 19) y delega en
  `QuoteQuickDrawerBody` (líneas 5-8, 31-36). **No hace fetch adicional**:
  reutiliza el mismo `QuoteDetail` que ya bajó `getQuotesList` (confirmado en
  comentarios de `quote-select.ts:47-50` y `quotes-list.ts:47`).

## 2. Tipo/DTO de la card + quién más lo consume

- **`QuoteDetail`** — `src/features/cotizaciones/types.ts:145-172`. Es lo
  que recibe `QuoteCard` directamente, sin transformación.
- Se define como superset de **`QuoteWithLinks`** —
  `src/features/cotizaciones/types.ts:79-138` — que a su vez es
  `Pick<Quote, ...> & { vehicle, lead, creator }`, donde `Quote =
src/types/database.ts:132-138` (`Omit<Tables<'quotes'>,
'constants_snapshot'|'china_snapshot'> & {...}`).
- **Sale de una tabla directa (`quotes`)**, tipo generado por Supabase
  codegen — a diferencia de `LeadSafe`, que sale de la vista `leads_safe`.
  El único embed que sí sale de una vista es `lead:leads_safe(id,
full_name)` (`quote-select.ts:32`), documentado explícitamente en el
  comentario de `quote-select.ts:13`: "misma RLS que `leads`, evita
  ambigüedad de cache de vista de PostgREST".
- **El `.select()` real** que produce ambos tipos vive en un solo lugar,
  `src/features/cotizaciones/queries/quote-select.ts`:
  - `QUOTE_BASE_COLUMNS` (líneas 17-34) — columnas comunes.
  - `QUOTE_LINKS_SELECT` (línea 44) = `QUOTE_BASE_COLUMNS.join(', ')` →
    tipo `QuoteWithLinks`, **sin** embed de vehículo (para superficies que ya
    están en contexto de un vehículo).
  - `QUOTE_DETAIL_SELECT` (líneas 52-63) = `QUOTE_BASE_COLUMNS` +
    `participation_guarantee_percent`, `formula_version_id`, `reported_by,
reported_at, report_reason`, `VEHICLE_EMBED` (vehículo completo con VIN,
    líneas 37-38), `office:office_vehicles(...)`,
    `reporter:profiles!quotes_reported_by_fkey(full_name)` → tipo
    `QuoteDetail`. Comentario líneas 47-50: la comparten el listado de
    cotizaciones, el historial de un lead y el aviso de "última cotización
    entregada" porque las tres abren el mismo drawer.
  - Columnas completas verificadas por lectura directa del archivo (incluye,
    entre otras): `auction, fob_or_msrp, crane, transport, commission,
documentation, discount_usd, blue_dollar, official_dollar,
unified_dollar, fees_percent, transfer_percent, computed_fees,
computed_transfer_usa, computed_cif, computed_tax_ga, computed_tax_iva,
computed_tax_ice, computed_tax_total, computed_policy,
computed_total_usd, computed_total_bob, computed_total_usd_blue,
computed_total_unified, participation_guarantee,
show_participation_guarantee, favorites_count, reports_count,
hybrid_export_cost, special_usa_account_enabled, special_usa_account,
constants_snapshot, import_source, china_snapshot, catalog_vehicle_id,
office_vehicle_id, status, kind, reference_url, title, invoice_number,
invoice_url, invoice_amount_usd, invoice_date, exchange_mode, show_bob`.
- **Consumidores de `QuoteDetail`** (grep en todo `src/`, no solo
  `cotizaciones/`):

  | Archivo:línea                                                                                 | Uso                                                                                                    |
  | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
  | `src/features/cotizaciones/types.ts:145`                                                      | declaración                                                                                            |
  | `src/features/cotizaciones/components/quote-card.tsx:17,41`                                   | prop de card del listado                                                                               |
  | `src/features/cotizaciones/components/quotes-list-client.tsx:7,33,58`                         | prop de la lista                                                                                       |
  | `src/features/cotizaciones/components/quote-quick-drawer/quote-quick-drawer.tsx:4,19`         | drawer detalle                                                                                         |
  | `src/features/cotizaciones/components/quote-quick-drawer/quote-quick-drawer-body.tsx:43,54`   | body del drawer                                                                                        |
  | `src/features/cotizaciones/components/quote-quick-drawer/quote-quick-drawer-footer.tsx:22,51` | footer del drawer                                                                                      |
  | `src/features/cotizaciones/components/quote-quick-drawer/comprobantes-tab.tsx:14,34,210`      | tab de comprobantes                                                                                    |
  | `src/features/cotizaciones/components/quote-item-actions-panel.tsx:29,53,113`                 | panel de acciones                                                                                      |
  | `src/features/cotizaciones/components/invoice-document.tsx:6,28`                              | doc de factura                                                                                         |
  | `src/features/cotizaciones/components/invoice-preview-modal.tsx:15,42`                        | modal preview factura                                                                                  |
  | `src/features/cotizaciones/lib/quote-appraisal.ts:1,25,43,82,210,302`                         | tasación                                                                                               |
  | `src/features/cotizaciones/lib/quote-edit-prefill.ts:13,35,69,121`                            | prefill del editor                                                                                     |
  | `src/features/cotizaciones/queries/quotes-list.ts:11,212,278,371,396`                         | **la query de la lista misma**                                                                         |
  | `src/features/cotizaciones/queries/quote-for-edit.ts:5,16,24`                                 | query para `/cotizaciones/[id]/editar`                                                                 |
  | `src/features/cotizaciones/queries/quote-detail.client.ts:3,34,41`                            | fetch client-side del detalle                                                                          |
  | `src/features/cotizaciones/queries/quote-for-share.ts:4,21`                                   | base de `QuoteForShare` (`/compartir/[quoteId]`)                                                       |
  | `src/features/cotizaciones/usa/components/quote/index.tsx:56,247`                             | wizard USA (aviso de última cotización entregada)                                                      |
  | `src/features/cotizaciones/usa/actions/quotes.ts:14,160,178`                                  | server action USA                                                                                      |
  | **`src/features/leads/queries/lead-quote-history.ts:5,14`**                                   | **fuera de cotizaciones** — `LeadQuoteHistoryItem = QuoteDetail`, historial de cotizaciones de un lead |
  | **`src/features/logistica/components/vehicle-drawer/relations/quote-view.tsx:7,14,43`**       | **fuera de cotizaciones** — tab de logística que muestra la cotización de un vehículo                  |
  | `src/app/(editor)/compartir/[quoteId]/page.tsx:45`                                            | comentario que asume compatibilidad estructural con `ShareableQuote`                                   |

- **Consumidores de `QuoteWithLinks`**:

  | Archivo:línea                                                                              | Uso                                                                          |
  | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
  | `src/features/cotizaciones/types.ts:79`                                                    | declaración                                                                  |
  | `src/features/cotizaciones/queries/quote-select.ts:41,44`                                  | define `QUOTE_LINKS_SELECT`                                                  |
  | `src/features/cotizaciones/lib/export-data.ts:7,31,43`                                     | export de cotizaciones                                                       |
  | `src/features/cotizaciones/usa/lib/export-data.ts:5,10`                                    | export USA                                                                   |
  | `src/features/cotizaciones/list/lib/prefill-params.ts:3,22,113,171`                        | prefill de picker                                                            |
  | `src/features/cotizaciones/list/hooks/use-quote-item-actions.ts:8,34`                      | acciones de item                                                             |
  | `src/features/share/quote-share.ts:4`                                                      | tipo compartible                                                             |
  | **`src/features/vehiculos/components/vehicle-list/vehicle-card.tsx:15,39`**                | **fuera de cotizaciones** — card de vehículo, `firstQuote`                   |
  | **`src/features/vehiculos/components/vehicle-detail-sections/cotizaciones-tab.tsx:16,50`** | **fuera de cotizaciones** — tab "Cotizaciones" del detalle de vehículo       |
  | **`src/features/vehiculos/components/vehicle-list/vehicles-list-client.tsx:8,31`**         | **fuera de cotizaciones** — `quotesByVehicle: Map<string, QuoteWithLinks[]>` |
  | **`src/features/vehiculos/queries/vehicle-quotes.client.ts:4,10,14,52`**                   | **fuera de cotizaciones** — fetch client de cotizaciones de un vehículo      |
  | **`src/features/vehiculos/queries/vehicles-list.ts:12,34,41,212,269`**                     | **fuera de cotizaciones** — query de lista de vehículos, embebe cotizaciones |

- **Otros lectores directos de la tabla `quotes`** (`.from('quotes')`), sin
  pasar necesariamente por estos tipos: `src/features/leads/queries/
leads-list.ts:271`, `src/features/vehiculos/queries/
vehicle-detail.ts:154`, `src/features/cotizaciones/invoice-actions.ts:54`,
  `src/features/cotizaciones/queries/vehicle-quote-history.client.ts:71`,
  `src/features/cotizaciones/queries/quote-reports.client.ts:48`,
  `src/features/cotizaciones/queries/sold-vehicles.ts:58`,
  `src/features/cotizaciones/office/actions.ts:49,116`,
  `src/features/cotizaciones/usa/actions/quotes.ts:54,137,167`,
  `src/features/cotizaciones/china/actions.ts:52,120`.

- **Conclusión (qué se puede tocar)**: tocar `QuoteDetail`/`QuoteWithLinks`
  o los SELECT de los que salen **no es un cambio aislado a
  `cotizaciones/`** — impacta como mínimo tres features más: `leads`
  (historial de cotizaciones de un lead), `vehiculos` (card/tab/lista de
  vehículo con sus cotizaciones) y `logistica` (tab de cotización en el
  drawer de vehículo).
- **No existe un view-model equivalente a `lead-card-vm.ts`**: confirmado
  con `find`/`ls` sobre `src/features/cotizaciones/` completo — no hay
  ningún archivo `*-vm.ts` ni `*view-model*`. `QuoteCard` recibe el
  `QuoteDetail` crudo y lee sus campos uno por uno en el JSX (§1). Si se
  decide introducir un VM en cotizaciones, es una pieza nueva, no una que
  ya exista parcialmente.

## 3. Origen de los datos de la lista

- **Query**: `getQuotesList()` —
  `src/features/cotizaciones/queries/quotes-list.ts:231-402`, sobre
  `buildQuotesQuery()` (líneas 57-108, `supabase.from('quotes')` en línea
  64), usando `SELECT = QUOTE_DETAIL_SELECT` (línea 27).
- **Tres modos de traída, no uno solo**:
  1. **Búsqueda libre sin filtro de vehículo** (`search && !vehicleIdFilter`,
     líneas 259-313): trae hasta `QUOTES_SEARCH_CAP = 500` filas (línea
     14/268) con el SELECT completo y filtra en memoria — no hay paginación
     real, `page: 1` fijo.
  2. **Colapsado por vehículo** (`collapseByVehicle`, líneas 320-377): dos
     pasos — un SELECT liviano `'id, vehicle_id, created_at'`
     (`LIGHT_SELECT`, línea 35) que escanea hasta
     `QUOTES_COLLAPSE_SCAN_CAP = 2000` filas (línea 20/328), colapsa en
     memoria (`collapseByVehicleId`, líneas 118-141), y recién ahí un
     segundo SELECT completo `.in('id', pageIds)` (líneas 356-360) solo de
     la página visible.
  3. **Paginación clásica server-side** (caso por defecto, líneas 380-401):
     `.range(from, to)` con `count: 'exact'`.
- **No hay scroll infinito acumulativo.** `QUOTES_LIST_PAGE_SIZE = 20`
  (línea 13), página controlada por query param, renderizada con
  `<PaginationBar>` (`page.tsx:159-164`). `QuotesListClient` simplemente
  mapea el array de la página actual, sin acumulador ni `useInfiniteQuery`.
- **Orden**: `.order('created_at', { ascending: false })` — línea 66 (query
  principal) y línea 360 (segundo paso del colapsado). No hay otro
  `ORDER BY` SQL: no hay vista ni RPC intermedia para el listado (a
  diferencia de `leads`, que sí tiene una vista `leads_safe` y un RPC
  `search_leads`).

## 4. PREGUNTA CRÍTICA A — motivo del reporte/invalidación

**Respuesta: SÍ existe una columna persistida, pero es motivo de "reporte",
no de "invalidación manual".**

- `quotes.report_reason` — `text`, nullable, sin default —
  `supabase/migrations/20260824040742_remote_schema.sql:6376`. Junto con
  `reported_by uuid` (línea 6374) y `reported_at timestamptz` (línea 6375),
  ambos nullable. Tipo generado: `src/types/database.generated.ts:
2901,2962,3023` (`report_reason: string | null`).
- Tabla granular `public.quote_reports`
  (`remote_schema.sql:6533-6545`) con columna propia `reason text`
  nullable (línea 6537) — un reporte por usuario, no agregado.
- **Quién la escribe**:
  - INSERT en `quote_reports.reason` vía RPC `report_quote`, llamado desde
    la server action `reportQuote()` —
    `src/features/cotizaciones/actions.ts:6-17`
    (`supabase.rpc('report_quote', { p_quote_id, p_reason })`).
  - El trigger `tg_quote_reports_apply()`
    (`remote_schema.sql:4333-4339`) copia, en cada INSERT sobre
    `quote_reports`, el último reporte a los campos legacy de `quotes`
    (`report_reason = new.reason`, comentario línea 4334: "Campos legacy:
    reflejan el último reporte").
  - **Invalidar una cotización (`status → 'invalid'`) no tiene motivo
    textual propio** — el comentario de la columna `status`
    (línea 6416) aclara explícitamente que reportar ya no invalida
    automático; solo admin/owner cambian `status` manualmente (vía RPC
    `set_quote_status`), sin escribir ningún "por qué".
- **¿Lo muestra el UI hoy?**
  - El motivo por-reporte (`quote_reports.reason`) SÍ se muestra:
    `src/features/cotizaciones/components/quote-quick-drawer/
moderacion-tab.tsx:127` (`{report.reason || <span>Sin motivo</span>}`),
    en la tab "Moderación" del drawer.
  - El agregado legacy (`quotes.report_reason`) viaja hasta
    `src/features/cotizaciones/lib/quote-appraisal.ts:203,288,358`
    como `appraisal.reportReason`, y ese objeto llega como prop a
    `ResumenTab` (`quote-quick-drawer-body.tsx:259`) — **pero
    `ResumenTab` no lo renderiza** (grep sin ocurrencias de
    `reportReason` en `resumen-tab.tsx`; solo usa `reportsCount`). El
    dato llega al componente y queda sin pintar hoy.

## 5. PREGUNTA CRÍTICA B — tasa de cambio

**Respuesta: SE PERSISTE con la cotización como snapshot al crearla; NO se
recalcula con la tasa vigente al renderizar.**

- Columnas en la fila de `quotes`
  (`remote_schema.sql:6343-6344,6381`):
  ```
  "blue_dollar" numeric(10,4) DEFAULT 0 NOT NULL,
  "official_dollar" numeric(10,4) DEFAULT 6.97 NOT NULL,
  ...
  "unified_dollar" numeric(10,4) DEFAULT 0 NOT NULL,
  ```
  Comentario de columna (línea 6444): `unified_dollar` = "Tipo de cambio
  unificado **snapshot** al crear la cotización."
- **Código exacto de la conversión USD↔Bs** (al crear, no al renderizar):
  `src/features/cotizaciones/usa/lib/build-quote-usa.ts`, función
  `computeQuote()` (números de línea al 2026-09-05, después del cambio de
  §5 bis):
  - Línea 190-191:
    ```
    const totalBob =
      usdCosts * input.blue_dollar + (taxTotal + policy) * input.official_dollar
    ```
  - Línea 193: `const totalUsdBlue = input.blue_dollar > 0 ? totalBob /
input.blue_dollar : 0`.
  - Estos resultados (`computed_total_bob`, `computed_total_usd_blue`) se
    escriben en el INSERT vía `quoteInsertRow()` (mismo archivo, líneas
    300-301), junto con `blue_dollar`/`official_dollar` de entrada (líneas
    281-282). El listado y el detalle **leen estos valores tal cual**, no
    reconvierten con la tasa vigente al momento de mostrar.

### 5 bis. La cuenta especial USA entra a la base de `transfer_percent` (2026-09-05)

- **Fórmula nueva** de `computed_transfer_usa` ("comisión por giro"), en
  `computeQuote()` (`usa/lib/build-quote-usa.ts:144-151`):
  ```ts
  const fees = input.auction > 0 ? input.auction * input.fees_percent : 0
  const specialUsa = input.special_usa_account_enabled
    ? (input.special_usa_account ?? 0)
    : 0
  const transferUsa =
    (input.auction + fees + specialUsa) * input.transfer_percent
  ```
  Antes, `specialUsa` se calculaba más abajo y sólo se sumaba directo a
  `usdCosts` — nunca pasaba por `transfer_percent`. Deshabilitada
  (`special_usa_account_enabled: false`), `specialUsa` sigue gateado a `0`
  y el resultado es idéntico byte a byte al de antes de este cambio.
  `hybrid_export_cost` sigue **fuera** de esta base a propósito (nunca
  estuvo, no es parte de este cambio).
- **Consumidores aguas abajo, verificados uno por uno** (ninguno recalcula
  la comisión por su cuenta — todos leen columnas `computed_*` ya
  congeladas):
  - `usa/lib/build-quote-usa-export-data.ts` y `usa/lib/export-data.ts`:
    arman el detalle de exportación mostrando `computed_transfer_usa` /
    `special_usa_account` / `commission` como líneas separadas, sin
    combinarlos aritméticamente.
  - `cotizaciones/lib/build-editor-quote.ts`: sólo lee
    `computed_total_usd`/`computed_total_usd_blue` para la grilla tipo
    Excel — no referencia `transfer_percent` ni `special_usa_account`.
  - **Dos archivos homónimos, uno solo con fórmula**:
    `cotizaciones/lib/quote-appraisal-amounts.ts` (con
    `buildAppraisalAmounts`/`buildUsaAmounts`, que sí lee
    `computed_transfer_usa`/`special_usa_account` de la fila guardada, sin
    recalcular) es el que arma el avalúo. `share/lib/quote-appraisal-amounts.ts`
    es un archivo distinto con el mismo nombre: sólo tiene helpers de suma
    (`sumTramosUsd`/`sumTramosBob`) y `describeRateBasis`, sin fórmula
    propia. No confundirlos.
- **Único efecto colateral sobre cotizaciones ya emitidas**: no hay
  job/trigger que recalcule `computed_*` sobre filas guardadas (confirmado
  por grep de `.update(`/`.insert(` sobre `quotes` en migraciones y
  `scripts/`; las únicas funciones de Postgres que tocan
  `quotes.computed_*` — `get_vehicle_estimate`, `get_vehicle_margin`,
  `report_quote` — son `SELECT`). La única vía de cambio es reabrir la
  cotización en el wizard de edición (`quote-edit-prefill.ts` → estado del
  wizard con los inputs crudos, no `computed_*`) y guardar: `updateQuote()`
  (`usa/actions/quotes.ts`) siempre volvió a llamar `computeQuote()` y
  sobreescribe todas las `computed_*`, aunque el asesor no cambie nada — ese
  comportamiento ya existía. Lo que cambia con este fix es que, si la
  cuenta especial estaba habilitada, ese re-guardado ahora sí mueve el
  total (sube en `special_usa_account * transfer_percent`), cosa que antes
  no pasaba porque la base no la incluía.
- Ver `docs/DECISIONES.md#2026-09-05--cuenta-especial-usa-entra-a-la-base-de-la-comisión-por-giro`.
- **Oficial vs. paralela — 3 tasas persistidas, 2 en uso real** (resuelto
  2026-09-05; hasta entonces esta sección decía "3 tasas, no 2" sin cerrar
  el punto):
  - Tabla `public.app_settings`: `quote_official_dollar`
    (`remote_schema.sql:4800`, DEFAULT 6.97 — "oficial"),
    `quote_blue_dollar` (línea 4819, DEFAULT 10 — "paralelo"),
    `quote_unified_dollar` (línea 4830, DEFAULT 6.97, comentario línea
    4894: "Tipo de cambio único (unificado) usado cuando el modo es
    unified/both").
  - Lectura de la tasa vigente: `src/features/configuracion/queries/
exchange-rates.ts:27-47` (`getExchangeRates()`) — se usa para defaults de
    cotizaciones **nuevas**, no para recalcular las existentes.
  - Escritura de oficial/paralelo: `src/features/configuracion/actions/
settings-actions.ts:139-167` (`updateDollarRates()`), vía RPC
    `update_quote_constants` (`p_constants: { quote_official_dollar,
quote_blue_dollar }`, línea 158). El RPC:
    `remote_schema.sql:4738-4739` (UPDATE de `app_settings`).
  - `quote_unified_dollar` se actualiza por el mismo RPC genérico
    `update_quote_constants` (`remote_schema.sql:4740`), pero no aparece en
    el modal puntual de dólar oficial/paralelo (`dollar-inputs.tsx`) — es
    un setting genérico definido en `src/features/configuracion/lib/
quote-settings.ts:29` y `quote-formula.ts:71`.
- **Resuelto (2026-09-05), ya no "SIN CONFIRMAR"**: no hay ni va a haber un
  componente de UI donde un admin edite `quote_unified_dollar` puntualmente
  — es a propósito. El modo `unified` de `exchange_mode` (implementado de
  punta a punta en este cambio, migración
  `20260905010000_quote_exchange_mode_unified_check.sql`) **no usa esta
  columna**: reutiliza `quote_blue_dollar`/`blue_dollar` tal cual, tanto
  para el cálculo como para el número que se muestra. `quote_unified_dollar`
  (global), `quotes.unified_dollar` (por cotización) y
  `quotes.computed_total_unified` quedan **vestigiales**: reservadas por si
  el negocio decide en el futuro una tasa unificada de verdad, separada de
  la paralela — hoy ninguna se lee ni se escribe en ningún flujo (grep
  exhaustivo, confirmado antes de esta resolución). Por eso las 3 tasas
  siguen persistidas pero sólo 2 (oficial y paralela) están en uso real.

## 6. Estado de validación

- **No es un enum nativo de Postgres** (`CREATE TYPE ... AS ENUM`). Es una
  columna `text` con `CHECK`:
  - `remote_schema.sql:6367` — `"status" "text" DEFAULT 'active'::"text"
NOT NULL`.
  - `remote_schema.sql:6397` — `CONSTRAINT "quotes_status_check" CHECK
(("status" = ANY (ARRAY['active'::"text", 'reported'::"text",
'invalid'::"text"])))`.
  - Comentario de columna (línea 6416): "active | reported | invalid. Los
    reportes ya NO invalidan automáticamente; solo admin/owner cambian el
    estado (`set_quote_status`/`delete_quote`)."
  - Mutación vía RPC `set_quote_status`
    (`remote_schema.sql:4181-4201`), solo permite `'active'` o
    `'invalid'`, restringido a `owner`/`admin` (línea 4195).
  - Tipo generado: `src/types/database.generated.ts:2909` —
    `status: string` dentro del `Row` de `quotes` — **sin union type
    acotado en TS**, es `string` plano.
- **Vocabulario visible** (fuente única en TS):
  `src/features/cotizaciones/constants.ts:21-33` — `STATUS_CLASS` y
  `STATUS_LABEL`, con 4 claves: `active`, `reported`, `hidden`, `invalid`.
  Comentario (líneas 8-10): `reported` es legacy de solo lectura
  ("`report_quote` ya no cambia el status, solo suma `reports_count`") y
  hoy el status real solo transiciona entre `active`/`invalid`; `hidden`
  también es legacy ("existe en datos viejos").
- **Estado DERIVADO en TS, no persistido**: el semáforo combina `status` +
  `reports_count` (columna mantenida por trigger) en un cálculo de UI —
  `src/features/cotizaciones/list/components/status-semaphore.tsx:14-15`:
  ```
  const active = status === 'invalid' ? 'red' : (reportsCount ?? 0) > 0 ? 'yellow' : 'green'
  ```
- **Color de borde de la card**: `quote-card.tsx:20-24` — mapa
  `STATUS_BORDER` (`active`→pine, `reported`→amber, `invalid`→rust),
  aplicado inline en `quote-card.tsx:87`
  (`style={{ borderLeft: STATUS_BORDER[status] }}`). El semáforo de puntos
  se pinta en `quote-card.tsx:91`
  (`<StatusSemaphore status={status} reportsCount={quote.reports_count} />`).
  Nota: `STATUS_BORDER` tiene 3 claves mientras `STATUS_CLASS`/
  `STATUS_LABEL` en `constants.ts` tienen 4 (incluyen `hidden`, sin color de
  borde definido para ese caso — cae a `undefined`).

## 7. Revisiones

- **Modelo**: tabla independiente `public.quote_revisions`
  (`remote_schema.sql:6549-6557`):
  ```sql
  CREATE TABLE IF NOT EXISTS "public"."quote_revisions" (
      "id" uuid DEFAULT uuid_generate_v4() NOT NULL,
      "quote_id" uuid NOT NULL,
      "changed_by" uuid,
      "changed_at" timestamptz DEFAULT now() NOT NULL,
      "changes" jsonb NOT NULL,
      "note" text,
      CONSTRAINT "quote_revisions_changes_not_empty" CHECK (("changes" <> '{}'::"jsonb"))
  );
  ```
  Comentario de tabla (línea 6563): "Una fila por UPDATE con contenido
  real, guardando sólo el diff `{campo: {from, to}}` — la fila viva de
  `quotes` ya es el snapshot completo del cálculo."
- **No hay** `parent_id`/`previous_quote_id` self-FK en `quotes`. El único
  `parent_id` self-FK del schema pertenece a `quote_comments` (hilo de
  comentarios, `remote_schema.sql:6232,8765`), no a cotizaciones. Tampoco
  hay columna de número de versión en `quotes` — `formula_version_id`
  (`quote-select.ts:58`) apunta a la versión de la FÓRMULA publicada usada,
  no a una revisión de esta cotización particular.
- **Consumo**: `fetchQuoteRevisions()` en
  `src/features/cotizaciones/queries/quote-revisions.client.ts:20-33`,
  query aparte (`.from('quote_revisions').eq('quote_id',
quoteId).order('changed_at', desc)`), fetch on-demand al abrir la tab
  "Cambios" del drawer.
- **La lista NO referencia `quote_revisions` en absoluto** (grep vacío en
  `quotes-list.ts`). Decide agrupación solo por **vehículo**
  (`collapseByVehicleId`, líneas 118-141, activado con el flag
  `collapseByVehicle`), no por revisión de la misma cotización. Cada fila
  de `quotes` es siempre un ítem propio en el listado; lo único que se
  colapsa es "varias cotizaciones distintas del mismo vehículo", no
  "varias revisiones de la misma cotización".

## 8. Precio cero

- Grep de `no_cost`, `is_free`, `sin_costo` (y variantes) en `src/` y
  `supabase/migrations/`: **sin resultados**.
- Columnas de precio base son `NOT NULL DEFAULT 0`
  (`remote_schema.sql:6339-6342`: `auction`, `crane`, `transport`,
  `fob_or_msrp` — todas `numeric(14,2) DEFAULT 0 NOT NULL`) — nunca pueden
  ser `NULL`: un campo "vacío" en el wizard y un campo "efectivamente $0"
  son **indistinguibles** en la BD (ambos guardan `0`).
- Las columnas `computed_*` (incl. `computed_total_usd`,
  `computed_total_bob`) sí son nullable en el schema
  (`remote_schema.sql:6349-6359`, sin `NOT NULL`), pero el código de
  lectura las trata igual a 0 con fallback `??`, p. ej.
  `src/features/cotizaciones/lib/quote-appraisal.ts:194-197`
  (`quote.computed_total_usd_blue ?? 0`, `quote.computed_total_usd ?? 0`) —
  si una fila quedara con `computed_total_usd = NULL`, el UI la mostraría
  igual que `0`, sin distinción visual.
- **No existe ninguna marca que distinga "sin costo/no cotizado" de "precio
  $0 real"** — hoy son indistinguibles, tanto a nivel de columnas base como
  en el código de lectura de las calculadas.

## 9. Acciones sobre una cotización desde la lista

Hecho estructural previo: **ninguna acción es un ícono inline en la
card/lista**. Toda la card es un único `<button>` cuyo único evento abre el
drawer (`quote-card.tsx:70-72`, ver §1). Todas las acciones reales viven en
el drawer (`quote-quick-drawer-footer.tsx`/`-body.tsx`), no en la lista.

| Acción                                             | Estado                                      | Handler / archivo                                                                                                                                                                                                                                                                                  | `revalidatePath`                                                                                                                                       |
| -------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Enviar al cliente                                  | EXISTE, solo en drawer                      | `quote-quick-drawer-footer.tsx:89-97` (`onClick={onShare}`) abre `ShareModal` (`quote-quick-drawer-body.tsx:453-456`, de `@/features/share/components/ShareModal`)                                                                                                                                 | No aplica — es apertura de modal de UI, no una server action. SIN CONFIRMAR si `ShareModal` escribe algo a BD internamente (no se rastreó su interior) |
| Generar/descargar PDF                              | EXISTE, solo en drawer                      | `quote-quick-drawer-footer.tsx:138` (`<QuoteAppraisalButton>`) → `src/features/share/components/quote-appraisal-modal.tsx:30-98` (`handleDownloadPdf`, `jspdf` client-side, `pdf.save(...)` línea 94)                                                                                              | No aplica — 100% cliente, no persiste nada                                                                                                             |
| Duplicar cotización                                | NO EXISTE (copia real en BD)                | Existe un equivalente parcial: "Cotizar de nuevo" (`quote-quick-drawer-footer.tsx:110-136`) solo prellena `/cotizaciones/nuevo?...` por querystring, sin clonar fila                                                                                                                               | No aplica                                                                                                                                              |
| Editar precio inline desde la lista                | NO EXISTE                                   | Solo hay navegación a `/cotizaciones/[id]/editar` desde el botón "Editar" del drawer (`quote-quick-drawer-footer.tsx:100-108`, condicionado por `canEdit`)                                                                                                                                         | No aplica en la lista                                                                                                                                  |
| Descartar/eliminar                                 | EXISTE, solo drawer                         | `src/features/cotizaciones/actions.ts:67-77` (`deleteQuote`) → RPC `delete_quote`; wireado vía `useQuoteItemActions` (`list/hooks/use-quote-item-actions.ts:25-42`, confirmación modal + optimistic `setIsDeleted(true)` línea 75); botón en `quote-quick-drawer-footer.tsx:151-160` (`canDelete`) | **Sí** — `actions.ts:75`                                                                                                                               |
| Invalidar / reactivar (equivalente a soft-discard) | EXISTE, solo drawer                         | `actions.ts:41-65` (`invalidateQuote`, `reactivateQuote`)                                                                                                                                                                                                                                          | **Sí** — líneas 50 y 63                                                                                                                                |
| Marcar favorito                                    | EXISTE, pero en la card solo MUESTRA conteo | `quote-card.tsx:216-226` — `Heart` sin `onClick`, solo lee `favCount`. Toggle real en el footer del drawer (`quote-quick-drawer-footer.tsx:163-178`) vía `handleToggleFavorite` (`use-quote-item-actions.ts:104-121`) → `actions.ts:79-96` (`toggleQuoteFavorite`) → RPC `toggle_quote_favorite`   | **No** — a diferencia de delete/invalidate, confía en optimistic update sin revalidar                                                                  |
| Convertir en venta/pedido                          | NO EXISTE                                   | `quote.kind` (`preliminary`/`final`, `constants.ts:35-38`) distingue preventa de venta cerrada, pero no hay ninguna mutación en `actions.ts` ni en el drawer que cambie `kind` de `preliminary` a `final`. Grep de `convert                                                                        | venta                                                                                                                                                  | pedido | sale | order` en componentes del drawer solo devolvió texto descriptivo, no un botón de conversión | No aplica |

**Comparación con el patrón de iconos inline de `leads`**: en
`src/features/leads/components/lead-list-card.tsx:247-257` viven los tres
iconos de acción de la card (`LeadStrikethroughButton` línea 247,
`LeadFavoriteButton` línea 253, `AddFollowUp` línea 304 en el carril
lateral), cada uno con optimistic update + server action + `revalidatePath`
acotado (`lead-favorite-button.tsx:53-70` →
`toggleLeadFavorite`/`actions.ts:620-635`, revalida solo
`/leads/${leadId}`). El mismo patrón arquitectónico (hook de optimistic
update + server action + revalidate acotado) existe en cotizaciones
(`use-quote-item-actions.ts`), pero está montado un nivel de UI más adentro
— en el drawer de detalle, no en la card de la lista.

## 10. Estados no felices del UI actual (vista lista)

- **Vacío**: EXISTE. `page.tsx:169-187` — `EmptyState`
  (`@/components/ui/ui`) con ícono `FileText`, título "Sin cotizaciones",
  descripción condicional según si hay búsqueda activa (`lq`, líneas
  172-175), con CTA "Nueva cotización" cuando no hay búsqueda (líneas
  178-185).
- **Error de carga**: EXISTE, pero como mensaje inline en el toolbar, no
  como `error.tsx` de Next ni vista de error completa. `page.tsx:129-133`:
  ```
  {queryError && (
    <p className="rounded border border-(--color-rust)/40 ...">
      Error al cargar cotizaciones: {queryError}
    </p>
  )}
  ```
  El error viene de `getQuotesList` devuelto como `{ error: queryError }`
  (`page.tsx:55`), sin re-lanzar excepción — por eso no dispara un
  `error.tsx` de Next.js.
- **Loading (inicial y/o incremental)**: NO EXISTE. La página es un Server
  Component `async` sin `Suspense` visible ni fallback, y no hay
  `loading.tsx` en `src/app/(dashboard)/cotizaciones/` (el directorio solo
  tiene `[id]/`, `depreciacion/`, `formulas/`, `nuevo/`, `page.tsx`).
  Tampoco aplica un loading incremental tipo "cargar más": cotizaciones usa
  paginación clásica por página (`PaginationBar`), no scroll infinito, así
  que no hay un estado análogo al spinner de `leads-list.tsx:379-383`.
- **Sin permiso**: NO EXISTE como estado visual dentro de la lista misma.
  Hay `requireProfile()` (`page.tsx:34`) que gatea el acceso a la ruta
  completa (guard de página, no un estado visual "sin permiso" dentro de
  la lista). Dentro de la lista, el control de permisos es más granular
  por card (`isAdminOrOwner`, `quotes-list-client.tsx:54-55`) y solo
  oculta/muestra el badge de "reportes" (`quote-card.tsx:228-232`), no
  bloquea el acceso a la lista completa.

**Faltantes respecto a `leads`**: falta `loading.tsx`/Suspense con
skeleton, y falta un estado "sin permiso" propiamente dicho dentro del
componente de lista (solo existe el guard de página completa) — el mismo
patrón que ya falta en `leads` (§8 de `INVENTARIO-LEADS.md`).

## 11. Riesgos y contradicciones

Contrastando lo encontrado contra supuestos típicos de un rediseño:

- **"Semáforo con palabra"**: hoy el semáforo (`StatusSemaphore`) es
  color-only, derivado en TS de `status` + `reports_count` (§6), no un
  campo propio persistido. Un rediseño que asuma un enum con más estados o
  un texto propio ("Reportada", "Vencida"…) choca con que `status` en BD
  solo tiene 3 valores posibles y 2 vigentes (`active`/`invalid`); el
  semáforo es una función pura de 2 columnas.
- **"Un solo monto USD manda"**: el SELECT trae 4 montos calculados en
  paralelo (`computed_total_usd`, `computed_total_bob`,
  `computed_total_usd_blue`, `computed_total_unified`) más
  `exchange_mode`/`show_bob`, que deciden cuál mostrar (§2, §5). No hay un
  único monto canónico a nivel de datos — cualquier diseño de card que
  muestre "el monto" tiene que decidir con cuál de los 4 y bajo qué
  `exchange_mode`. De esos 4, `computed_total_unified` sigue **muerto**
  (§5): el modo `unified` de `exchange_mode` (cerrado 2026-09-05) muestra
  `computed_total_usd_blue`, no esta columna.
- **"Tasa congelada al emitir"**: confirmado que SÍ está congelada
  (snapshot en la fila, §5). Persistidas hay 3 tasas
  (oficial/paralela/"unificada"), pero **en uso real son 2**: "unificada"
  (`quote_unified_dollar`/`unified_dollar`) es el nombre de una tasa
  vestigial que nadie lee ni escribe, no una tercera tasa activa —
  `exchange_mode = 'unified'` es un **modo de display** (cuántas columnas
  se muestran y cómo se llaman) que reutiliza la tasa paralela, no una
  tasa distinta. Cuál de las 2 tasas reales se usó sigue dependiendo de
  `exchange_mode` — un rediseño que asuma "la tasa" en singular sigue
  simplificando de más, pero ya no hay una 3ª tasa "fantasma" que
  desambiguar.
- **`no_cost`**: no existe ningún campo así — confirmado ausente por grep
  (§8). "Sin costo" y "$0 real" son indistinguibles hoy.
- **"Revisiones contadas"**: existen como log de diffs en tabla aparte
  (`quote_revisions`, §7), **no** como filas visibles en el listado ni
  como contador expuesto en `QuoteDetail`/su SELECT. Un rediseño que asuma
  "N revisiones" visible en la card no tiene de dónde sacar ese número hoy
  sin agregar una query nueva (conteo por `quote_id`).
- **"Carril de decisión con container query a 560px"**: existe `@container`
  declarado en la card (`quote-card.tsx:75`, clase Tailwind v4 que
  establece contexto de container query), pero **no hay ningún selector
  `@sm:`/`@md:`/`@lg:`/`@[560px]` ni breakpoint de container query
  consumiéndolo** dentro del mismo archivo (grep de esos patrones en
  `quote-card.tsx`: sin resultados). Es decir, el contenedor está
  declarado pero no hay ningún layout de "carril" que reaccione a su
  ancho hoy — el rediseño tendría que construir esa lógica de cero, no
  extender una existente a 560px.
- **Tipo compartido, no aislado**: tocar `QuoteDetail`/`QuoteWithLinks` (o
  los SELECT `QUOTE_DETAIL_SELECT`/`QUOTE_LINKS_SELECT`) afecta como
  mínimo `leads`, `vehiculos` y `logistica` (§2). Cualquier rediseño de
  card que implique cambiar campos del tipo compartido necesita evaluar un
  view-model de feature — que hoy **no existe** en cotizaciones, a
  diferencia de `leads` (`lead-card-vm.ts`).
- **Acciones un nivel más adentro de lo esperado**: ninguna acción
  (favorito, eliminar, compartir, PDF, editar) vive en la card de lista
  hoy — todas están en el drawer (§9). Un rediseño que asuma "iconos de
  acción en la card" (como en `leads`) es una superficie nueva a construir,
  no una exposición de algo que ya está ahí.
- **Motivo de invalidación vs. motivo de reporte**: el rediseño podría
  asumir "el motivo por el cual la cotización quedó inválida" como un
  campo único — pero lo que existe hoy es un motivo de _reporte_
  (`quotes.report_reason`, por-reporte en `quote_reports.reason`), y la
  transición a `invalid` en sí (`set_quote_status`) no registra ningún
  motivo propio (§4). Son dos conceptos que el schema actual no distingue
  con la misma columna.
