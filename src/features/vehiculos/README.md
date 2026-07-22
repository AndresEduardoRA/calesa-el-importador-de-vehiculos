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
│   ├── actions.ts                   #   updateVehicle, changeVehicleState, link/unlink a lead, pagos, reservas, follow-ups (add/update), interés
│   ├── vehicle-crud.ts              #   create/updateVehicleFromForm, fetchVehicleById, lookupVehicleByLot
│   ├── search.ts                    #   searchVehicles (para VehicleCombobox)
│   └── actions-copart.ts            #   scrapeVehicle/scrapeCopart*, checkLotExists; re-exporta CopartScrapedData
├── queries/                         # lecturas server-only, salvo los *.client.ts (fetch on-demand desde el browser)
│   ├── vehicles-list.ts             #   getVehiclesListData (paginado + filtros; previews tope 3 por vehículo para la card)
│   ├── vehicle-detail.ts            #   getVehicleDetailData (+ tipo QuoteHistoryRow) — página completa /vehiculos/{id}
│   ├── vehicle-edit.ts              #   getVehicleForEdit
│   ├── vehicle-quotes.client.ts     #   fetchVehicleQuotes (paginado + búsqueda, vía browser) — tab "Cotizaciones" del drawer
│   └── vehicle-follow-ups.client.ts #   fetchVehicleFollowUps (paginado + búsqueda, vía browser) — tab "Seguimientos" del drawer
├── lib/
│   ├── copart/                      #   scraper aislado: fetch.ts (transporte+extracción), parse.ts (JSON→schema puro), types.ts
│   ├── vehicle-images.ts            #   fuente única de image_url..image_url_5 (IMAGE_URL_COLUMNS, vehicleImageUrls…)
│   ├── form-fields.ts · vehicle-fields.ts   # descriptores declarativos del formulario
└── components/
    ├── vehicle-form.tsx + vehicle-form/     # form-cards, image-gallery, form-field, auction-card, advanced-section, inline-error, types
    ├── vehicle-detail/              # 8 componentes interactivos + index.ts (add-payment, lead-linker, payments-panel, reservations, interests, add/edit follow-up, delete)
    ├── vehicle-detail-sections/     # 4 cards server de solo lectura + index.ts (overview, follow-ups, quote-history, state-history) — página completa
    ├── vehicle-list/                # vehicles-list-client + vehicle-card (altura fija, solo prioridad 1) + vehicle-quick-drawer/ (drawer con tabs) + lib/list-helpers + index.ts
    ├── state-changer.tsx · vehicle-image-gallery.tsx · VehicleImagesModal.tsx
    └── subs/                        # SHIMS estables (API pública): vehicle-form-cards, vehicle-combobox
```

## Flujo de datos

Tres rutas bajo `src/app/(dashboard)/vehiculos/`, Server Components que delegan
en `queries/` (las 3 páginas quedaron sin ninguna query directa):

- **`page.tsx`**: `getVehiclesListData({...})` → `vehicles-list-client.tsx`.
- **`[id]/page.tsx` (detalle, página completa)**: `getVehicleDetailData(id)`
  (vehículo + pagos + reservas + follow-ups + interés + historial de
  cotizaciones) → reparte a `vehicle-detail-sections/` (server, solo lectura) y
  `vehicle-detail/` (interactivos). Sigue existiendo tal cual — no la reemplaza
  el drawer del listado (ver abajo) — y cubre secciones que el drawer no
  duplica: reservas, pagos, vinculación a lead, historial de estado.
- **`[id]/editar/page.tsx`**: `getVehicleForEdit(id)` → `vehicle-form.tsx`.

Alta/scraping: `vehicle-form.tsx` puede prellenarse scrapeando Copart
(`actions-copart.ts` → `lib/copart/fetch.ts` hace el único `fetch()` de la
feature, `parse.ts` convierte el JSON al schema). Guardar usa
`create/updateVehicleFromForm` (`vehicle-crud.ts`). Las imágenes pasan siempre
por `lib/vehicle-images.ts` (columnas `image_url..image_url_5`). El formulario
se arma con descriptores de `lib/form-fields.ts` renderizados por
`vehicle-form/form-field.tsx`. Todas las mutaciones hacen `revalidatePath` +
`router.refresh()` en cliente.

### Card + drawer del listado

`vehicle-card.tsx` tiene **altura fija** (imagen `object-cover` + bloque de
texto a `h-[168px]` con `overflow-hidden`, título a una línea con
`line-clamp-1`): solo prioridad 1 (foto, título, lote, precio de la última
cotización, badges de reserva/estado, hora de subasta yard+Bolivia). Sin
botones sueltos de acción — la card entera es clicable y abre
`vehicle-quick-drawer/`.

El drawer reagrupa todo lo demás en 4 tabs (`@/components/ui/detail-tabs`,
`DetailTabs`, genérico y compartido con `leads`):

- **Resumen** (`resumen-tab.tsx`) — imagen principal, botón "Editar vehículo"
  (`edit-vehicle-modal.tsx`, el mismo `VehicleForm`/`updateVehicle` de
  `[id]/editar` pero dentro de un `Modal`; al guardar sigue redirigiendo a
  `/vehiculos/{id}`, sin cambios ahí), specs visibles (Año/Fin subasta/VIN) y
  el resto en `AccordionSection` (`@/components/ui/accordion-section`,
  colapsados: Especificaciones, Costos y ubicación, Origen, Metadatos —
  creador/fechas). Todo sale de las columnas ya cargadas en `Vehicle`, sin
  fetches nuevos.
- **Cotizaciones** (`cotizaciones-tab.tsx`) — búsqueda (`ListSearch`) +
  paginación (`SimplePagination`) real (no el tope-3 de la card) vía
  `fetchVehicleQuotes({ vehicle, page, q })` (fetch on-demand al abrir el tab,
  mismo patrón que `leads/queries/lead-phones.client.ts`), botón "Nueva
  cotización" y "Compartir" por cotización (delega a `ShareModal`, manejado en
  `vehicles-list-client.tsx`).
- **Seguimientos** (`seguimientos-tab.tsx`) — búsqueda + paginación vía
  `fetchVehicleFollowUps({ vehicleId, page, q })`, reutiliza
  `AddVehicleFollowUp` y el nuevo `EditVehicleFollowUpButton` (`vehicle-detail/`,
  análogo a `leads/edit-follow-up-button.tsx`; antes solo existía alta, no
  edición).
- **Fotos** (`fotos-tab.tsx`) — grilla de solo lectura + botón que abre
  `VehicleImagesModal` (reutilizado tal cual: agregar/quitar/reordenar y
  marcar principal), ahora manejado localmente en `vehicle-quick-drawer.tsx`.

Footer del drawer: link "Ver página completa" a `/vehiculos/{id}` (la página
con reservas/pagos/vinculación a lead/historial de estado que el drawer no
duplica).

## Componentes/hooks principales

- **`vehicle-form.tsx` (+ `vehicle-form/`)** — formulario plano por tarjetas de
  alta/edición; `form-field.tsx` renderiza los descriptores de
  `lib/form-fields.ts`; `image-gallery` y `vehicle-auction-card` a mano.
  `vehicle-form-cards.tsx` acepta `mode: 'full' | 'manual'`: en **`manual`**
  (alta manual sin scrape — lo activa `scraped-vehicle-modal.tsx` cuando no hay
  datos ni edición) solo quedan visibles los básicos (lote, nombre, enlace) más
  la tarjeta **Subasta**, y identidad/imágenes/técnicos/daños se colapsan en
  "Datos avanzados"; en **`full`** todo va visible. Controles: los Sí/No de tres
  estados (`run_and_drive`, `has_key`) usan el `SegmentedControl` compartido
  (`@/components/ui`) y las modalidades de venta (`sale_flags`, multi) son chips
  toggle — ambos conservan el mismo `name=`/contrato de `FormData`.
- **`vehicle-list/vehicles-list-client.tsx`** — grid del listado; dueño del
  estado compartido entre card y drawer (`selected`, `ShareModal`,
  `PhotoSwipeViewer`).
- **`vehicle-list/vehicle-card.tsx`** — card de altura fija, solo prioridad 1
  (ver "Card + drawer del listado").
- **`vehicle-list/vehicle-quick-drawer/`** — `vehicle-quick-drawer.tsx` (dueño
  del estado: modal de edición, modal de fotos) + un archivo por tab
  (`resumen-tab`, `cotizaciones-tab`, `seguimientos-tab`, `fotos-tab`,
  `edit-vehicle-modal`) + `index.ts` (barrel).
- **`vehicle-detail/`** — 8 paneles interactivos (pagos, reservas, interés,
  alta/edición de follow-up, vinculación a lead, cambio de estado, borrado).
- **`vehicle-detail-sections/`** — 4 cards server de solo lectura, de la
  página completa `/vehiculos/{id}`.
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
  `photo-swipe-viewer`, `use-confirm`, `use-reorderable-list`,
  `AccordionSection`, `DetailTabs`, `ListSearch`, `SimplePagination` (estos
  cuatro genéricos, compartidos con `leads` — `ListSearch`/`SimplePagination`
  son las versiones sin URL de `FilterBar`/`PaginationBar`, para listas
  paginadas con estado local dentro de un drawer/tab).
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
- **Nuevo tab del drawer del listado**: nuevo archivo en
  `vehicle-list/vehicle-quick-drawer/` + sumarlo al array `tabs` en
  `vehicle-quick-drawer.tsx`. Si necesita datos no cargados por
  `getVehiclesListData` (tope 3 por vehículo), fetch on-demand en un
  `*.client.ts` de `queries/` (patrón `vehicle-quotes.client.ts` /
  `vehicle-follow-ups.client.ts`), no cambiar la query de la lista.
