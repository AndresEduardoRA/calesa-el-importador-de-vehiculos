# Vehículos

## Propósito

Inventario de vehículos: alta/edición (manual o **scrapeada desde Copart**),
listado con filtros, detalle con estado de venta, pagos, reservas, seguimientos,
vehículos de interés y vinculación a leads. Provee además la búsqueda de
vehículos (`VehicleCombobox`) y el scraper de Copart que consume `cotizaciones`.

## Estructura de carpetas

```
vehiculos/
├── types.ts                         # ActionResult, ResSummary (reservas), VehicleFollowUpPreview
├── actions/                         # mutaciones ('use server')
│   ├── actions.ts                   #   updateVehicle, changeVehicleState, link/unlink a lead, pagos, reservas, follow-ups, interés
│   ├── vehicle-crud.ts              #   create/updateVehicleFromForm, fetchVehicleById, lookupVehicleByLot
│   ├── search.ts                    #   searchVehicles (para VehicleCombobox)
│   └── actions-copart.ts            #   scrapeVehicle/scrapeCopart*, checkLotExists; re-exporta CopartScrapedData
├── queries/                         # lecturas server-only
│   ├── vehicles-list.ts             #   getVehiclesListData (paginado + filtros)
│   ├── vehicle-detail.ts            #   getVehicleDetailData (+ tipo QuoteHistoryRow)
│   └── vehicle-edit.ts              #   getVehicleForEdit
├── lib/
│   ├── copart/                      #   scraper aislado: fetch.ts (transporte+extracción), parse.ts (JSON→schema puro), types.ts
│   ├── vehicle-images.ts            #   fuente única de image_url..image_url_5 (IMAGE_URL_COLUMNS, vehicleImageUrls…)
│   ├── form-fields.ts · vehicle-fields.ts   # descriptores declarativos del formulario
└── components/
    ├── vehicle-form.tsx + vehicle-form/     # form-cards, image-gallery, form-field, auction-card, advanced-section, inline-error, types
    ├── vehicle-detail/              # 7 componentes interactivos + index.ts (add-payment, lead-linker, payments-panel, reservations, interests, follow-up, delete)
    ├── vehicle-detail-sections/     # 4 cards server de solo lectura + index.ts (overview, follow-ups, quote-history, state-history)
    ├── vehicle-list/                # vehicles-list-client + vehicle-card + vehicle-quick-drawer + lib/list-helpers + index.ts
    ├── state-changer.tsx · vehicle-image-gallery.tsx · VehicleImagesModal.tsx
    └── subs/                        # SHIMS estables (API pública): vehicle-form-cards, vehicle-combobox
```

## Flujo de datos

Tres rutas bajo `src/app/(dashboard)/vehiculos/`, Server Components que delegan
en `queries/` (las 3 páginas quedaron sin ninguna query directa):

- **`page.tsx`**: `getVehiclesListData({...})` → `vehicles-list-client.tsx`.
- **`[id]/page.tsx` (detalle)**: `getVehicleDetailData(id)` (vehículo + pagos +
  reservas + follow-ups + interés + historial de cotizaciones) → reparte a
  `vehicle-detail-sections/` (server, solo lectura) y `vehicle-detail/`
  (interactivos).
- **`[id]/editar/page.tsx`**: `getVehicleForEdit(id)` → `vehicle-form.tsx`.

Alta/scraping: `vehicle-form.tsx` puede prellenarse scrapeando Copart
(`actions-copart.ts` → `lib/copart/fetch.ts` hace el único `fetch()` de la
feature, `parse.ts` convierte el JSON al schema). Guardar usa
`create/updateVehicleFromForm` (`vehicle-crud.ts`). Las imágenes pasan siempre
por `lib/vehicle-images.ts` (columnas `image_url..image_url_5`). El formulario
se arma con descriptores de `lib/form-fields.ts` renderizados por
`vehicle-form/form-field.tsx`. Todas las mutaciones hacen `revalidatePath` +
`router.refresh()` en cliente.

## Componentes/hooks principales

- **`vehicle-form.tsx` (+ `vehicle-form/`)** — formulario declarativo de
  alta/edición; `form-field.tsx` renderiza los descriptores de
  `lib/form-fields.ts`; `image-gallery` y `vehicle-auction-card` a mano.
- **`vehicle-list/vehicles-list-client.tsx`** — grid/tabla del listado con
  filtros, `vehicle-card` y `vehicle-quick-drawer`.
- **`vehicle-detail/`** — 7 paneles interactivos (pagos, reservas, interés,
  follow-up, vinculación a lead, cambio de estado, borrado).
- **`vehicle-detail-sections/`** — 4 cards server de solo lectura.
- **`lib/copart/`** — scraper aislado; `parse.ts` es el único punto a tocar si
  Copart cambia su formato.
- **`subs/vehicle-combobox.tsx` (`VehicleCombobox`)** — buscador de vehículos
  reutilizado por `leads` y `oportunidades` (API pública deliberada).
- **`subs/vehicle-form-cards.tsx`** — shim que re-exporta `VehicleFormCards`
  para `cotizaciones` (no mover; es contrato estable).

## Dependencias

- **`@/features/cotizaciones`** (solo lectura): tipos (`cotizaciones/types`,
  `usa/lib/export-data`) y `client-quote-result-image` para mostrar la cotización
  entregada de un vehículo — relación bidireccional de dominio, documentada.
- **`@/features/share`** (solo lectura): compartir vehículo desde el listado.
- **`@/features/live`** (solo lectura, `useLive`).
- **`@/components/ui`**: `Modal`, `Drawer`, `SearchCombobox`,
  `photo-swipe-viewer`, `use-confirm`, `use-reorderable-list`.
- **`@/features/auth`** (`requireProfile`), **`@/lib`** (supabase, dates, utils).
- Consumida por **`leads`** y **`oportunidades`** (`VehicleCombobox`) y por
  **`cotizaciones`** (`vehicle-crud`, `search`, `actions-copart`,
  `subs/vehicle-form-cards`) — dependencias de solo lectura desde ellas.

## Puntos de extensión

- **Nuevo campo del vehículo**: columna en `vehicles` (BD) → `pnpm gen:types` →
  descriptor en `lib/form-fields.ts` (se renderiza solo) → mostrarlo en
  `vehicle-detail-sections/vehicle-overview-card.tsx`.
- **Nueva imagen/columna de imagen**: `lib/vehicle-images.ts` (fuente única) —
  se propaga a form, galería y modal.
- **Cambio en el scraper Copart**: `lib/copart/parse.ts` (mapeo) y
  `lib/copart/fetch.ts` (transporte); las actions orquestan, no parsean.
- **Nuevo estado de venta / transición**: enum `sale_status` en BD →
  `state-changer.tsx` + `actions/actions.ts` (`changeVehicleState`).
- **Nueva acción del detalle** (ej. otro tipo de pago): `actions/actions.ts` +
  el panel correspondiente en `vehicle-detail/`.
