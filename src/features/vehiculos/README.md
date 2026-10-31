# Vehículos

## Propósito

Inventario de vehículos: alta/edición (manual o **importada desde Copart/IAAI
vía apibara.tech**), listado con filtros, detalle con estado de venta, pagos,
reservas, seguimientos, vehículos de interés y vinculación a leads. Incluye
además la **ficha logística** (documentos, gastos reales, timeline de
estados) del módulo de logística — el resto del módulo, transversal a varios
vehículos (operaciones por fase y métricas) vive en `@/features/logistica`.
Las agrupaciones de embarques y declaraciones no se proyectan en esta UI.
Provee además la búsqueda de vehículos
(`VehicleCombobox`) y el importador de Copart/IAAI que consume
`cotizaciones`.

## Estructura de carpetas

```
vehiculos/
├── types.ts                         # ActionResult, ResSummary (reservas), VehicleFollowUpPreview
├── actions/                         # mutaciones ('use server')
│   ├── actions.ts                   #   changeVehicleState, link/unlink a lead, pagos, reservas, follow-ups (add/update), interés
│   ├── vehicle-crud.ts              #   create/updateVehicleFromForm, fetchVehicleById, lookupVehicleByLot/BySourceUrl/ByVin
│   ├── search.ts                    #   searchVehicles (para VehicleCombobox)
│   ├── actions-copart.ts            #   scrapeVehicle (Copart+IAAI vía apibara.tech); re-exporta CopartScrapedData
│   ├── logistics-actions.ts         #   add/update/deleteVehicleExpense (gastos reales; soft delete)
│   └── publish-actions.ts           #   setVehiclePublishing (RPC set_vehicle_showcase; clave vehicles.showcase.write)
├── queries/                         # lecturas server-only, salvo los *.client.ts (fetch on-demand desde el browser)
│   ├── vehicles-list.ts             #   getVehiclesListData (paginado + filtros; previews tope 3 por vehículo para la card)
│   ├── vehicle-filter-options.ts    #   getVehicleFilterOptions (estados, puertos y los valores distintos de fuel_type/drivetrain/title_code vía `vehicle_filter_facets()`, por saltos de índice)
│   ├── vehicle-detail.ts            #   getVehicleDetailData (+ tipo QuoteHistoryRow) — página completa /vehiculos/{id}
│   ├── vehicle-quotes.client.ts     #   fetchQuotesByLink (paginado + búsqueda, vía browser, por columna: vehicle_id / catalog_vehicle_id / office_vehicle_id) + fetchVehicleQuotes (su forma USA) — tab "Cotizaciones"
│   ├── vehicle-follow-ups.client.ts #   fetchVehicleFollowUps (paginado + búsqueda, vía browser) — tab "Seguimientos" del drawer
│   ├── vehicle-logistics.ts         #   getVehicleLogisticsData (documentos+gastos+catálogos+requisitos) — tab "Logística"
│   ├── vehicle-margin.ts            #   getVehicleMargin (get_vehicle_margin(), gateado por canReadMargin) — bloque "Margen real"
│   ├── state-role-grants.ts         #   getStateRoleGrants (las dos tablas puente de A7, con roles.key) — para resolveStateTargets
│   ├── vehicle-documents.client.ts  #   upload/setStatus/deleteVehicleDocument (Storage bucket vehicle-files, vía browser)
│   ├── vehicle-state-preview.ts     #   getVehicleStateChangePreview: lo que change_vehicle_state DIRÍA (preview_vehicle_state_changes, sólo lectura) — E2
│   └── vehicle-logistics-summary.client.ts  # fetchVehicleLogisticsSummary (timeline + conteo) — tab "Logística" del drawer
├── hooks/
│   └── use-vehicle-documents.ts     #   subir/revisar/borrar con toast + refresh, envuelve vehicle-documents.client.ts
├── lib/
│   ├── vehicle-auction/             #   proveedor aislado (apibara.tech): fetch.ts (transporte), parse.ts (mapeo puro), types.ts; fixture.ts + fixtures/ (respuestas grabadas: el modo fixture del e2e)
│   ├── scrape-merge.ts              #   puro: mezcla un scrape sobre lo guardado (reglas por campo, fotos, aviso de VIN); la usa el modal de «Actualizar»
│   ├── vehicle-images.ts            #   fuente única de image_url..image_url_5 (IMAGE_URL_COLUMNS, vehicleImageUrls…)
│   ├── web-visibility.ts            #   espejo puro del WHERE de web.vehiculos_usa (is_public ∧ fase vitrina ∧ show_usa)
│   ├── form-fields.ts · vehicle-fields.ts   # descriptores declarativos del formulario
│   ├── auction-options.ts           #   SALE_STATUS_OPTIONS / SALE_FLAG_OPTIONS (formulario + panel de filtros)
│   ├── vehicles-filters.ts          #   esquema del panel de filtros del listado + parseVehicleFilters
│   ├── vehicle-form-defaults.ts     #   vehicleToFormDefaults (Vehicle → VehicleFormDefaults, para el editDefaults del modal de edición)
│   ├── state-targets.ts             #   resolveStateTargets/passesRoleGate: espejo del gate de rol de change_vehicle_state (A7)
│   ├── source-key.ts · source-key.cases.ts  #   clave de origen (`copart:<lote>` | `iaai:<itemID>`) de una URL: espejo TS de `vehicle_source_key()`; la tabla de casos la comparten el test, la sonda del snapshot y el de paridad
│   ├── duplicate-detection.ts       #   puro: `pickSourceKeyMatch`/`pickOldest` (elegir entre candidatos) y `normalizedVinOrNull`
│   ├── blocked-reasons.ts           #   buildStateTargetBlockedReasons: por qué un destino no se elige todavía (lo leído + el preview de la base) — E2
└── components/
    ├── vehicle-form/                # image-gallery, form-field, auction-card, advanced-section, inline-error, inline-warning, types — subcomponentes sueltos consumidos directamente por el ScrapedVehicleModal de cotizaciones, no por un formulario propio de vehiculos
    ├── vehicle-detail/              # 12 componentes + index.ts (add-payment, lead-linker, payments-panel, reservations, interests, add/edit follow-up, delete, documents-panel, expenses-panel, expense-form-modal, margin-card)
    ├── vehicle-detail-sections/     # 5 piezas server + index.ts (overview, follow-ups, quote-history, state-history, logistica-tab) — página completa
    ├── vehicle-list/                # vehicles-list-client + vehicle-card (altura fija, solo prioridad 1) + vehicle-quick-drawer/ (drawer con tabs) + lib/list-helpers + index.ts
    ├── state-changer.tsx · vehicle-image-gallery.tsx · VehicleImagesModal.tsx
    └── subs/                        # SHIM estable (API pública): vehicle-combobox
```

## Flujo de datos

Tres rutas bajo `src/app/(dashboard)/vehiculos/`, Server Components que delegan
en `queries/` (las 3 páginas quedaron sin ninguna query directa):

- **`page.tsx`**: `getVehiclesListData({...})` → `vehicles-list-client.tsx`.
- **`[id]/page.tsx` (detalle, página completa)**: `getVehicleDetailData(id)`
  (vehículo + pagos + reservas + follow-ups + interés + historial de
  cotizaciones) + `getVehicleLogisticsData(id)` + `getLogisticsPermissions()`
  en paralelo → reparte a `vehicle-detail-sections/` (server, solo lectura) y
  `vehicle-detail/` (interactivos). Sigue existiendo tal cual — no la reemplaza
  el drawer del listado (ver abajo) — y cubre secciones que el drawer no
  duplica: reservas, pagos, vinculación a lead, historial de estado, la ficha
  logística completa (documentos/gastos editables).

No existe una ruta `[id]/editar`: alta y edición de un vehículo USA se hacen
siempre con el mismo modal, `ScrapedVehicleModal` de `cotizaciones/usa`
(`create/updateVehicleFromForm` en `vehicle-crud.ts`). El **alta**
(`create`, con o sin datos importados de Copart/IAAI vía apibara.tech —
`actions-copart.ts` → `lib/vehicle-auction/fetch.ts` hace el único `fetch()`
de la feature, `parse.ts` convierte el JSON normalizado al schema) vive
enteramente en el cotizador (ver su README). La **edición** de un vehículo ya
existente se abre desde `vehiculos` mismo: el botón "Editar" del detalle
(`vehicle-detail/edit-vehicle-modal.tsx`) y el drawer del listado (ver abajo)
montan ese mismo `ScrapedVehicleModal` en modo `'manual-edit'`, con
`editDefaults` armado desde `lib/vehicle-form-defaults.ts`
(`vehicleToFormDefaults`, síncrono a partir del `Vehicle` ya cargado — sin
fetch extra). Las imágenes pasan siempre por `lib/vehicle-images.ts`
(columnas `image_url..image_url_5`). El formulario se arma con descriptores
de `lib/form-fields.ts` renderizados por `vehicle-form/form-field.tsx`. Ninguna
de las dos acciones navega: revalidan y devuelven el resultado; quien las
llama hace `router.refresh()` en cliente.

**La fase no se escribe desde acá.** Ni el alta ni la edición mandan
`current_state_id`: un vehículo nace sin fase y la fija `change_vehicle_state()`,
que desde H1 (`docs/DECISIONES.md`, 2026-10-04) es la única puerta —`authenticated`
no tiene `UPDATE` sobre esa columna y el `INSERT` sólo entra con
`current_state_id IS NULL`—. Quien mande esa columna por PostgREST recibe `42501`,
aunque sea con el mismo valor.

**Tampoco se escriben desde acá la identidad, la papelera, la subasta, el lead ni la
vitrina** (H15, `docs/DECISIONES.md`, 2026-10-05): `id`, `created_by` (sólo el alta),
`deleted_at`/`deleted_by`/`trash_batch_id` (la papelera: `trash_vehicles`,
`trash_restore`, `_trash_purge_one`), `auction_auto_state_id` y
`auction_processed_at` (el cron `process_ended_auctions`), `current_lead_id`
(`link_vehicle_to_lead`/`unlink_vehicle_from_lead`) y `is_public`, `public_highlight`,
`public_price_usd`, `public_price_note` y `public_slug` (`set_vehicle_showcase` y el
trigger del slug). Un `UPDATE` que las nombra da `42501`, y un `INSERT` que las
nombra también (el alta nace con sus `DEFAULT`). El precio recalculado
(`public_price_{from,to}_usd`, `_version_id`, `_blue`, `_official`, `_at`) **sí** se
escribe por `UPDATE` directo (`writePublicPrice`) y sigue abierto: es H16.

**Lo que la fase pide no se vacía (H2).** Mientras un vehículo está en una fase, la
base rechaza (`23514`, con un mensaje que nombra el vehículo, la fase y el requisito)
dejar vacío un dato que esa fase pide como bloqueante —el **VIN** y el **cliente
vinculado** (`unlink_vehicle_from_lead`) son de esta feature; el transporte, de
`logistica`— o dejar un documento por debajo de lo que exige (`delete_vehicle_document`,
o un `UPDATE`/`DELETE` directo de `vehicle_documents`). La edición del vehículo
(`updateVehicleFromForm`) y el desvincular devuelven ese mensaje tal cual; la edición lo
muestra entero (`scraped-vehicle-modal.tsx` ya no lo trunca) y «Desvincular» con
`toastError`. Un vehículo en la papelera no tiene fase que mantener: la papelera le corta
el cliente sin que la regla se oponga. `docs/DECISIONES.md`, «H2 de la auditoría de
coherencia».

**Fuera de regla (H3).** Un vehículo que está en una fase sin cumplir lo que ésta pide de forma
bloqueante —porque se agregó o se volvió bloqueante un requisito con él adentro, se rechazó un
documento, o se vació un dato de otro flujo— no se frena ni se saca de la fase: la ficha
`/vehiculos/usa/[id]` (columna lateral, bajo el resumen de subasta) y el detalle logístico
(`vehicle-logistics-detail.tsx`, junto a la tarjeta de decisión) lo dicen con `PhaseOutOfRuleNotice`
(«Para cumplir «X» falta Naviera y DUI (0 de 1)»). Lo lee `getVehicleOutOfRule()` de `logistica`
(`vehicle_out_of_rule`: el mismo evaluador que `change_vehicle_state`, y sólo si quien mira ve el
vehículo en la logística). `docs/DECISIONES.md`, «H3 de la auditoría de coherencia». Un documento que
falta porque su aprobado **venció** no dice «falta, subilo…» sino «venció el 12/11, subí uno nuevo y
aprobalo en Documentos» (`vehicle_out_of_rule_expired_docs`, `20261008170000`; el lector devuelve
`docDetails` y las dos páginas se lo pasan al aviso: la ficha directo, el detalle logístico por
`outOfRuleDocDetails`). Sin vencidos, el aviso es el de antes byte a byte (snapshot en
`phase-out-of-rule-notice.test.tsx`). `docs/DECISIONES.md`, 2026-10-08, «El aviso “fuera de regla”
distingue el vencido».

**Panel de esperas (H10).** Una espera a Repuestos (`kind = 'wait'`) se evalúa sólo al entrar a la fase y «no aplica»
si el proyecto de repuestos del vehículo se cerró o sus repuestos pasaron a stock (diseño, no cambia). Las dos páginas
del vehículo lo dicen con `EntityWaitsPanel` (`src/components/ui/entity-waits-panel.tsx`): la ficha
`/vehiculos/usa/[id]` (columna lateral, bajo el aviso «fuera de regla») y el detalle logístico
(`vehicle-logistics-detail.tsx`, prop `waits`, bajo la tarjeta de decisión). Dice lo que **frena** y por qué una espera
bloqueante **no aplica** (proyecto cerrado o repuestos a stock, cuándo y quién) —no las cumplidas, las que sólo avisan ni
las que nunca tuvieron qué esperar: la ficha tiene que verse igual que sin ellas—, y avisa de las esperas bloqueantes de una fase que el
vehículo ya pisó y hoy tienen repuestos pendientes (D7; no frenan nada). Lo lee `getVehicleWaitEntries()` de `logistica`
(`vehicle_wait_status`, con el gate de `can_access_vehicle_logistics`); `vehicle_waits()` —el «Falta …» de «Para pasar
a…»— no cambia. Detalle en el README de `logistica`, «Panel de esperas (H10)».

### Card + drawer del listado

`vehicle-card.tsx` tiene **altura fija** (imagen `object-cover` + bloque de
texto a `h-[168px]` con `overflow-hidden`, título a una línea con
`line-clamp-1`): solo prioridad 1 (foto, título, lote, precio de la última
cotización, badges de reserva/estado, hora de subasta yard+Bolivia). Sin
botones sueltos de acción — la card entera es clicable y abre
`vehicle-quick-drawer/`.

El drawer reagrupa todo lo demás en 5 tabs (`@/components/ui/detail-tabs`,
`DetailTabs`, genérico y compartido con `leads`):

- **Resumen** (`resumen-tab.tsx`) — imagen principal, botón "Editar vehículo"
  (`edit-vehicle-modal.tsx`, reutiliza el `ScrapedVehicleModal` del cotizador
  USA en modo `'manual-edit'` — `updateVehicleFromForm`, no navega: toast +
  `onClose()` + `router.refresh()`, igual desde el detalle que desde el
  drawer), specs visibles (Año/Fin subasta/VIN) y
  el resto en `AccordionSection` (`@/components/ui/accordion-section`,
  colapsados: Especificaciones, Costos y ubicación, Origen, Metadatos —
  creador/fechas). Todo sale de las columnas ya cargadas en `Vehicle`, sin
  fetches nuevos.
- **Cotizaciones** (`cotizaciones-tab.tsx`) — búsqueda (`ListSearch`) +
  paginación (`SimplePagination`) real (no el tope-3 de la card) vía
  `fetchQuotesByLink({ link, page, q })` (fetch on-demand al abrir el tab,
  mismo patrón que `leads/queries/lead-phones.client.ts`), botón "Nueva
  cotización" y, al elegir una, su detalle en la misma pestaña
  (`QuoteMasterDetail` + `QuoteMiniDetail` + `QuoteItemActionsPanel`, que trae
  Compartir, PDF y el resto de las acciones según rol).
  **Es el mismo componente para los tres orígenes**; lo único que cambia es
  `link` (`QuoteLink`): `{ column: 'vehicle_id', vehicle }` en USA (ficha, drawer
  del inventario), `{ column: 'catalog_vehicle_id' | 'office_vehicle_id', id }`
  en las fichas de catálogo. USA usa `QUOTE_LINKS_SELECT` y reinyecta el
  `vehicle` de contexto en cada fila; China y Oficina usan `QUOTE_DETAIL_SELECT`
  con `onlyCoverPhoto` (el mismo SELECT del listado de `/cotizaciones`; el
  vehículo de catálogo vive en sus embeds, así que `vehicle` queda `null`).
  Opcionales para quien lo compone: `title` y `emptyMessage` (el texto de «sin
  cotizaciones» de cada origen); «Nueva cotización» sólo aparece con `link` USA —
  las fichas de catálogo la tienen en su cabecera (`quoteReady`). Los tres
  índices (`vehicle_id`, `idx_quotes_catalog`, `idx_quotes_office_vehicle`)
  existen: la query es un Index Scan + sort sobre las cotizaciones de UN
  vehículo, con `count: 'exact'` sobre ese mismo conjunto.
- **Seguimientos** (`seguimientos-tab.tsx`) — búsqueda + paginación vía
  `fetchVehicleFollowUps({ vehicleId, page, q })`, reutiliza
  `AddVehicleFollowUp` y el nuevo `EditVehicleFollowUpButton` (`vehicle-detail/`,
  análogo a `leads/edit-follow-up-button.tsx`; antes solo existía alta, no
  edición).
- **Logística** (`vehicle-quick-drawer/logistica-tab.tsx`, exporta
  `LogisticaResumenTab`) — versión **resumida y de solo lectura**:
  `fetchVehicleLogisticsSummary` (fetch on-demand, mismo patrón que
  Cotizaciones/Seguimientos) trae timeline (reusa `VehicleStateHistoryCard`
  tal cual) + conteo de documentos por revisar. Sin acciones — para
  editar documentos/gastos hay que ir a la página completa (footer). Si
  `can_access_vehicle_logistics()` da `false` (vehículo ajeno), muestra un
  `EmptyState` de "sin acceso" en vez de listas vacías engañosas.
- **Fotos** (`fotos-tab.tsx`) — grilla de solo lectura + botón que abre
  `VehicleImagesModal` (reutilizado tal cual: agregar/quitar/reordenar y
  marcar principal), ahora manejado localmente en `vehicle-quick-drawer.tsx`.

Footer del drawer: "Cotizar" (`newQuoteHref`, primario) arriba, "Ver página
completa" (secundario) a `/vehiculos/{id}` debajo (la página con
reservas/pagos/vinculación a lead/historial de estado que el drawer no
duplica). "Cotizar" se gatea con `quoteReady` (de
`cotizaciones/queries/new-quote#isQuotingReady`, bajado desde `page.tsx`): si
el cotizador no tiene configuración/fórmula publicada, el botón se ve
deshabilitado con el motivo debajo en vez de desaparecer o mandar a la
tarjeta de error de `/cotizaciones/nuevo` sin avisar. No depende de
`currentUserRole`: un dueño simulando asesor ve el mismo botón que un asesor
real.

### Tab Logística (ficha completa, `/vehiculos/{id}`)

Cuarta tab de `[id]/page.tsx` (Resumen/Cotizaciones/Seguimientos/**Logística**
— la página completa no tiene tab de Fotos, esa es solo del drawer), vía
`logistica-tab.tsx` (`vehicle-detail-sections/`, exporta `LogisticaTab`). A
diferencia de
Cotizaciones/Seguimientos, **no** fetch-on-demand: documentos y gastos son
listas acotadas por vehículo (no paginan), así que cargan en el mismo bundle
server-side que pagos/reservas/interés (`getVehicleLogisticsData`), igual
criterio que el resto de `getVehicleDetailData`.

- **Timeline** — reusa `VehicleStateHistoryCard` **tal cual** (antes vivía fijo
  en el sidebar; se movió acá porque su lugar natural es junto a
  documentos/gastos, no porque cambiara su lógica).
- **Documentos** (`vehicle-detail/documents-panel.tsx`) — tipo, estado
  (pendiente/por revisar/aprobado/rechazado — badges con color inline, no hay
  clases `badge-*` en `globals.css`), archivo (signed URL generada
  server-side), fecha. Subir/aprobar/rechazar/eliminar solo si
  `canWriteDocuments`. Mutaciones en `queries/vehicle-documents.client.ts`
  (Storage + tabla desde el browser — mismo patrón que
  `cotizaciones/queries/quote-attachments.client.ts` — **no** son server
  actions: un archivo `'use server'` solo puede exportar funciones async, y
  subir a Storage vía server action duplicaría el viaje del archivo).
  Borrado es **suave** desde `20260801120001` (`deleted_at`/`deleted_by`,
  igual que gastos) y **el objeto de Storage nunca se borra**: un documento
  común de embarque tiene N filas apuntando al mismo archivo, así que
  borrarlo lo rompería para los otros vehículos. Además, un documento
  borrado deja de satisfacer requisitos bloqueantes en
  `change_vehicle_state()` — la función es `SECURITY DEFINER`, así que eso
  hubo que filtrarlo explícitamente adentro, la RLS no llega ahí.
- **Gastos** (`vehicle-detail/expenses-panel.tsx` + `expense-form-modal.tsx`)
  — categoría, externo/interno, proveedor (solo externo), moneda, tipo de
  cambio aplicado (obligatorio si la moneda no es USD), monto en USD
  (`amount_usd`, columna generada en la BD). Crear/editar/eliminar (soft
  delete) solo si `canWriteExpenses`, vía `actions/logistics-actions.ts`
  (server actions normales, sin Storage de por medio). **No** muestra margen
  ni comparación contra la cotización — eso es el bloque de Margen real, ver
  abajo. Un gasto puede venir de un prorrateo de flete de embarque o de una
  carga de tributos de nacionalización (`logistica`): se nota por el texto
  de la nota ("Prorrateo de flete del embarque..."/"Nacionalización:
  declaración..."), no hay una columna que lo marque —
  `vehicle_expenses` no tiene forma de asociarse a un embarque/declaración,
  a propósito (ver README de `logistica`). El campo `expense_date` usa
  `DateTimePicker mode="date"` en su modo no controlado (`name` +
  `defaultValue`, ver README de `logistica` para el detalle del doble modo)
  — la action sigue leyendo `FormData.get('expense_date')` como string
  `"YYYY-MM-DD"`, sin cambios.
- **Pagos** (`vehicle-detail/payments-panel.tsx` + `add-payment.tsx`) — alta
  vía `actions/actions.ts` (`addVehiclePayment`), marcar/desmarcar «chapería»
  (`setVehiclePaymentPurpose`) y la devolución (`setPaymentRefund`, RPC
  `set_payment_refund`). `payment_date`, igual que `expense_date`, es un
  `DateTimePicker mode="date"` no controlado —
  `defaultValue={parseDateOnly(boliviaToday())}` porque este formulario solo
  crea (no hay `payment` existente que precargar).
  - **Quién escribe** (decisión del dueño, 2026-10-08,
    `20261008180000_pagos_admin.sql`): registran y editan pagos el **dueño y el
    admin** no bloqueado, siempre a su propio nombre
    (`created_by = auth.uid()`). **Eliminar sigue siendo sólo del dueño**: la política de
    DELETE no cambió, y la de editar le prohíbe al admin dejar `deleted_at`
    puesto (el borrado suave por la puerta de editar). La pantalla no ofrece
    eliminar a nadie. El acordeón «Pagos» se monta sólo para admin y dueño
    (`isAdminOrOwner`, perspectiva ya aplicada): lo que se ve es lo que la
    base deja. La lectura no cambió (admin y dueño, todos los vivos; el resto,
    los de leads que ven).
  - **El flujo toca una sola tabla.** `addVehiclePayment` inserta en
    `vehicle_payments` y nada más: no sube comprobante ni crea gasto (eso es
    `registerCustomsTaxPayment` de `logistica`, los tributos de una DUI, con
    sus claves `logistics.*`). La auditoría la escribe el trigger
    `log_payment_changes` (DEFINER): autor `created_by` en el alta y
    `auth.uid()` en la edición. La conducta por rol la fija la sonda
    `test/sql-parity/pagos-admin-probe.ts`
    (`lib/payments-admin.sql-parity.test.ts`); la pantalla, `e2e/pagos-admin.spec.ts`.
  - **Confirmar un pago pendiente** (`20261008190000_pagos_confirmacion.sql`).
    Un pago registrado sin «Confirmado» queda «pendiente» y no cuenta para el
    total «Confirmado» del panel ni para el % de la chapería
    (`_vehicle_bodywork_truth` lee `is_confirmed`). En cada fila pendiente y sin
    devolución, admin y dueño ven **«Confirmar»** (`confirmVehiclePayment`, prop
    `onConfirmPayment`), que pide una confirmación corta («cuenta para los
    totales y para el % de chapería; desde acá no se puede deshacer») y refresca
    (`revalidatePath` en la ficha y en la de logística + `router.refresh()`).
    **Es un camino de ida desde la pantalla: no hay «Desconfirmar».** La base lo
    permite (admin y dueño editan pagos; el trigger limpia el sello); lo demás
    queda para el dueño por la base.
    - **Quién y cuándo confirmó lo pone la base, no la pantalla ni la action**:
      `trg_vehicle_payments_confirmation` (BEFORE INSERT OR UPDATE OF
      `is_confirmed`, `confirmed_by`, `confirmed_at`; SECURITY INVOKER; sin EXECUTE
      para anon ni authenticated). Con sesión, un pago que queda confirmado (alta
      con «Confirmado» o false→true) lleva `auth.uid()` y `now()` **vengan lo que
      vengan** —`vehicle_payments` tiene `GRANT ALL` de tabla a `authenticated`, sin
      GRANT por columna, así que el sello no se puede cuidar con permisos y se cuida
      con el trigger—; sin confirmar, NULL; true→false los limpia; un UPDATE que no
      cambia `is_confirmed` conserva el sello de antes. Sin sesión (service_role,
      psql, el seed) sólo completa los nulos. **No es retroactivo**: los pagos viejos
      confirmados sin autor siguen sin autor y siguen contando.
    - **Idempotente.** El UPDATE de la action lleva `is_confirmed = false` y
      `refund_status = 'none'`: un segundo clic (o una pestaña con la vista vieja)
      toca 0 filas, la action relee el pago y, si ya estaba confirmado, devuelve
      éxito; no hay segunda auditoría. Si el pago sigue pendiente, es que la RLS no
      lo dejó y se dice.
    - **Auditoría:** `log_payment_changes` (AFTER) ve la fila ya sellada: el actor
      es quien confirmó y `new_data.confirmed_by` también.
    - Redes: sonda `test/sql-parity/pagos-confirmacion-probe.ts`
      (`lib/payments-confirmation.sql-parity.test.ts`, por rol), unitarios
      (`actions/payment-confirm-actions.test.ts`,
      `vehicle-detail/payments-panel-confirm.test.tsx`) y
      `e2e/pagos-confirmacion.spec.ts`.
  - **Fuera de este panel, sigue sólo del dueño:** `confirm_reservation` (la
    reserva ganadora, que de paso crea el pago del anticipo) y eliminar pagos.
- **Relaciones** — la ficha logística conserva cliente y cotizaciones. El cajón que antes se
  llamaba `Viaja con` pasó a llamarse `Relaciones`. La tarjeta `Pertenece a` y los enlaces
  al embarque y a la declaración se retiraron por la política de visibilidad de Logística
  del 2026-09-23 y **volvieron el 2026-10-05**, cuando se revocó (ver «Pertenece a» en el README de `logistica`). La ficha
  `/vehiculos/usa/[id]` (grupo «Logística») tiene otra vez las filas «Embarque» y «Declaración», que son enlace
  sólo si quien mira puede abrir Logística (`canOpenLogistics`: la clave `logistics.section.read` y el vehículo a
  su alcance, desde H11; antes, dueño y admin por rol).

### Margen real

Último bloque de la tab Logística, **visible solo si `canReadMargin`**
(`vehicle-detail/margin-card.tsx`, exporta `MarginCard`). Consume
`get_vehicle_margin()` vía `queries/vehicle-margin.ts` → `getVehicleMargin`,
llamada aparte en la página (no puede ir en el mismo `Promise.all` que
`getLogisticsPermissions()` porque depende de su resultado —
`canReadMargin` corta la llamada de entrada para un asesor, así que no le
agrega una consulta de más).

**Dos preguntas distintas, con etiquetas que no se pueden confundir** (es la
parte que un asesor u owner puede leer mal si se etiquetan igual):

- **"Desviación presupuestaria"** (`cost_variance_usd` = cotizado - real):
  ¿nos pasamos del presupuesto que se le cotizó al cliente?
- **"Margen real"** (`margin_usd` = venta - real): ¿ganamos? Es `null` si el
  vehículo no tiene venta registrada (`sales`, con soft delete respetado) —
  se muestra explícito como **"Sin venta registrada"**, nunca `$0`: un cero
  se lee como "no ganamos nada", que es una afirmación distinta (y falsa) de
  "todavía no hay con qué calcularlo".

No hay una etiqueta genérica "margen" para ninguna de las dos a propósito.

Debajo, el desglose de **gasto externo** vs. **interno (chapería propia)** +
el total — es lo que hace visible el peso de la chapería propia en el costo
real, sin el cual el margen de un vehículo reparado saldría artificialmente
alto.

`get_vehicle_margin()` es `SECURITY DEFINER` con el chequeo de permiso
**adentro** (`has_permission('logistics.margin.read')`, levanta `'Sin
permisos'` si no corresponde — necesario porque PostgREST expone la función
vía RPC directo al navegador, un chequeo solo en `queries/` no alcanza).
`getVehicleMargin` atrapa ese error (y cualquier otro) y devuelve `null` en
vez de propagarlo — la página nunca se rompe por esto, simplemente no
muestra el bloque.

**Transiciones bloqueadas, mostradas antes del clic**: `StateChanger` recibe
`blockedReasons` (`stateId -> "Falta A y B para entrar a X"`) y atenúa esos
destinos con candado, **el motivo a la vista** debajo del nombre (antes sólo
había un tooltip, que no existe en un teléfono) y el tooltip — mismo patrón
`disabledReason` de `XCell` en `cotizaciones`. El rechazo de
`change_vehicle_state()` sigue siendo la fuente de verdad si de todos modos se
intenta.

Los motivos salen de dos fuentes (`lib/blocked-reasons.ts`,
`buildStateTargetBlockedReasons`, desde E2). **1)** Lo que la pantalla puede leer:
`missingRequirementsByState` de `getVehicleLogisticsReference` —documentos, datos y,
desde E2, **esperas a repuestos**, con los números que redactó la base—. **2)** Lo que
la base DIRÍA: `getVehicleStateChangePreview` (`queries/vehicle-state-preview.ts`)
llama a `preview_vehicle_state_changes`, que ejecuta `change_vehicle_state()` con la
transacción en **sólo lectura** —todas las validaciones corren antes de la primera
escritura— y devuelve el mensaje exacto del rechazo, o `NULL` si habría pasado, sin
escribir nada. Es el mismo cálculo y el mismo gate de rol, no un espejo. Cubre lo que (1)
no ve: quien mueve el vehículo pero no puede LEER lo que lo frena —un asesor con el rol
adicional que no lo registró ni tiene un lead suyo: `getVehicleLogisticsReference`
devuelve «sin acceso» y el destino aparecía **habilitado**, con la base rechazándolo
recién al confirmar (el caso que `e2e/roles-transicion-cualquier-fase.spec.ts`
reproducía)— y los requisitos que la pantalla no mide, como la cantidad o el formato de un
documento. Lo de (1) manda cuando existe; (2) llena el resto.

**Qué destinos se ofrecen** (`lib/state-targets.ts`, `resolveStateTargets`):
desde A7 (`docs/repuestos-y-flujos.md` §4.2) es el gate de rol REAL de
`change_vehicle_state()`, línea por línea — owner/admin siempre; desde R2
(`docs/flujos-por-origen.md` §6.2) también quien tenga la clave
`logistics.state.transition.any` (`RoleSubject.canTransitionAny`: no se le aplica
la lista de la fase ni la de la transición, pero el grafo y los requisitos sí);
si no, el rol base en `coalesce(transición.allowed_roles, fase.allowed_roles)` (`'{}'` es
«nadie más», no «cualquiera»); si no, un rol aditivo concedido donde manda la
regla (en la transición si tiene lista propia, si no en la fase destino;
`queries/state-role-grants.ts` lee las dos tablas puente). Los roles salen de
`getRoleSubjects()` (`auth`): los reales y, si se simula, la perspectiva,
intersectados — la perspectiva sólo esconde. Antes miraba sólo
`vehicle_states.allowed_roles` del destino: a un asesor le ofrecía 13
destinos del seed que el RPC le rechazaba, y al admin le escondía «En proceso
de entrega → Entregado», que el RPC le acepta. `lib/state-targets.baseline.
test.ts` lo fija contra la matriz que mide `rbac-smoke` (secciones
`state_catalog` + `state_transition` de `docs/rbac/baseline.csv`), y
`e2e/roles-adicionales.spec.ts` lo verifica en vivo desde `/vehiculos/usa/[id]`
como asesor con un rol concedido.

Desde A5a (`docs/repuestos-y-flujos.md` §2, §12) `vehicle_state_requirements`
admite filas `kind = 'field'` (un dato cargado) además de las `kind =
'document'` de siempre, con `document_type_id` ahora nullable.
`getVehicleLogisticsData`/`vehicle-logistics-reference.ts` filtran `kind =
'document'` al leer para el checklist de documentos, pero desde A5b
**también** leen los requisitos `kind = 'field'` bloqueantes del destino y
los suman a `missingRequirementsByState` con la misma etiqueta que usa el
resto del sistema (`@/features/configuracion/lib/flow-fields.ts`,
`isVehicleFieldSet()` de `@/features/logistica/lib/vehicle-field-status`):
`change_vehicle_state()` ya los evalúa de verdad, así que la ficha no puede
seguir mostrando "sin pendientes" cuando el servidor rechazaría por falta de
un dato.

**A6** (`docs/repuestos-y-flujos.md` §12) sumó `min_files`/`max_files`/
`allowed_mime_types` al `select` de `vehicle-logistics.ts` y el checklist
dejó de asumir "un documento vigente, reemplazable" como único caso: cuando
un requisito no es «un archivo» (mín. 1 y máx. 1: `isMultiFileRequirement`
de `logistica/lib/document-progress`, el mismo criterio que usa el paso
guiado; `max_files` NULL es «sin tope», no «uno»)
(`document-checklist/document-checklist-row-multi.tsx`, nuevo), la fila
lista todos los documentos vivos del tipo — no sólo el vigente
(`latestDocumentByType`) — y permite agregar hasta el tope, aprobar,
rechazar y quitar cada uno; mín. 1 y máx. 1 sigue en
`document-checklist-row.tsx` de siempre. El paso guiado de logística monta
esta misma fila con `embedded` (sin título ni borde propios). La base ya toleraba varios
documentos vivos del mismo tipo (no hay `UNIQUE` sobre
`(vehicle_id, document_type_id)` en `vehicle_documents`), así que esto fue
sólo UI, sin migración. El caption del requisito («PDF · 2 a 4 archivos»)
sale de `@/features/configuracion/lib/document-mime-groups.ts`
(`formatMimeGroupsLabel`), el mismo catálogo que usa la UI de alta en
`configuracion/flujos`.

**Permisos**: `getLogisticsPermissions()` (movida a
`@/features/logistica/queries/logistics-permissions` — es la pieza
compartida entre esta ficha y el tablero de operaciones, ver README de
`logistica`) resuelve 7 booleanos contra `has_permission()` en el
servidor — ningún componente compara `role`. Intersecta el rol real con la
perspectiva simulada (`getPerspective()`) que ya usa esta página para otras
secciones: `permisos_efectivos = permisos(rol_real) ∩ permisos(perspectiva)`
— la perspectiva solo puede restringir, nunca ampliar. Antes intersectaba
nada (reflejaba siempre el rol real sin más), lo que dejaba los controles de
logística habilitados para un owner en perspectiva "asesor" aunque el resto
de la página se viera restringido; corregido en la sesión que agregó el
tablero de operaciones.

**Alcance por vehículo**: lo resuelve RLS (`can_access_vehicle_logistics()`)
en cada tabla. `getVehicleLogisticsData`/`fetchVehicleLogisticsSummary` llaman
esa función explícitamente primero para poder distinguir "sin acceso"
(`EmptyState` con candado) de "sin documentos/gastos todavía" (lista vacía
normal) — sin eso, ambos casos se ven idénticos.

## Componentes/hooks principales

- **`vehicle-form/`** — subcomponentes sueltos del formulario (sin un
  `VehicleFormCards` que los agrupe: se eliminó por huérfano, ver
  `docs/ESTADO.md`); `form-field.tsx` renderiza los descriptores de
  `lib/form-fields.ts`, `image-gallery` y `vehicle-auction-card` a mano. No
  tiene formulario propio de `vehiculos` alrededor: los consume directamente
  `ScrapedVehicleModal` de `cotizaciones/usa` (alta, con o sin scrape, y
  edición), y `edit-vehicle-modal.tsx` monta ese mismo modal en vez de
  envolver estos subcomponentes. Controles: los Sí/No
  de tres estados (`run_and_drive`, `has_key`) usan el `SegmentedControl`
  compartido (`@/components/ui`) y las modalidades de venta (`sale_flags`,
  multi) son chips toggle — ambos conservan el mismo `name=`/contrato de
  `FormData`.
- **`vehicle-list/vehicles-list-client.tsx`** — grid del listado; dueño del
  estado compartido entre card y drawer (`selected`, `ShareModal`,
  `PhotoSwipeViewer`).
- **`vehicle-list/vehicle-card.tsx`** — card de altura fija, solo prioridad 1
  (ver "Card + drawer del listado").
- **`vehicle-list/vehicle-quick-drawer/`** — `vehicle-quick-drawer.tsx` (dueño
  del estado: modal de edición, modal de fotos) + un archivo por tab
  (`resumen-tab`, `cotizaciones-tab`, `seguimientos-tab`, `fotos-tab`,
  `edit-vehicle-modal`) + `index.ts` (barrel).
- **`vehicle-detail/`** — 11 paneles interactivos (pagos, reservas, interés,
  alta/edición de follow-up, vinculación a lead, cambio de estado, borrado,
  documentos, gastos).
- **`vehicle-detail-sections/`** — 5 piezas de la página completa
  `/vehiculos/{id}` (overview/follow-ups/quote-history/state-history son
  cards server de solo lectura; `logistica-tab.tsx` combina timeline +
  paneles interactivos, como Cotizaciones/Seguimientos).
- **`lib/vehicle-auction/`** — proveedor de datos de subasta aislado
  (apibara.tech, Copart + IAAI); `parse.ts` es el único punto a tocar si
  apibara cambia su contrato.
- **`subs/vehicle-combobox.tsx` (`VehicleCombobox`)** — selector de vehículos
  reutilizado por `leads`, `oportunidades` y `logistica`: el campo es un botón
  que abre el `Drawer` compartido, carga opciones desde que se abre y permite
  buscar por nombre/lote. Tiene `excludeIds` para no ofrecer vehículos ya
  asignados y una fuente `search` opcional: el resto de la app usa el
  inventario USA visible; `logistica` inyecta sólo vehículos en una fase
  logística activa.

## Dependencias

- **`@/features/cotizaciones`** (solo lectura): tipos (`cotizaciones/types`,
  `usa/lib/export-data`) y `resolveExportTemplate`/`QuoteCard` para mostrar la
  cotización entregada de un vehículo — relación bidireccional de dominio,
  documentada.
  `edit-vehicle-modal.tsx` además **compone** (no consume datos)
  `usa/components/quote/scraped-vehicle-modal` — el modal de edición del
  detalle/drawer es literalmente el mismo `ScrapedVehicleModal` del
  cotizador en modo `'manual-edit'`, no un formulario propio.
- **`@/features/share`** (solo lectura): compartir vehículo desde el listado.
- **`catalogo` consume `CotizacionesTab`** (la pestaña Cotizaciones de
  `/vehiculos/china/[id]` y `/vehiculos/oficina/[id]`), pero **lo compone la
  página** (`src/app/(dashboard)/vehiculos/{china,oficina}/[id]/page.tsx`) y se
  lo pasa a `ChinaVehicleTabs`/`OfficeVehicleTabs` como `extraTabs`: ni `catalogo`
  importa de aquí ni aquí de `catalogo`. Es la dirección que ya existe
  (`catalogo` → `vehiculos`, ver «Consumida por `catalogo`» abajo). El componente
  se importa por su archivo, no por el barrel de `vehicle-detail-sections`.
- **`@/features/live`** (solo lectura, `useLive`).
- **`@/components/ui`**: `Modal`, `Drawer`, `SearchCombobox`,
  `photo-swipe-viewer`, `use-confirm`, `use-reorderable-list`,
  `AccordionSection`, `DetailTabs`, `ListSearch`, `SimplePagination` (estos
  cuatro genéricos, compartidos con `leads` — `ListSearch`/`SimplePagination`
  son las versiones sin URL de `FilterBar`/`PaginationBar`, para listas
  paginadas con estado local dentro de un drawer/tab).
- **`@/features/auth`** (`requireProfile`; `getRoleSubjects` y su tipo
  `RoleSubjects` para `resolveStateTargets`), **`@/lib`** (supabase, dates,
  utils).
- Consumida por **`catalogo`** y **`cotizaciones`**: `lib/trash`,
  `actions/trash-actions` y `components/trash/*` (§Papelera abajo) — es
  composición de UI (el mismo botón «Eliminar» en los tres orígenes), no una
  dependencia de datos nueva en sentido estricto, pero como involucra
  `actions/` se documenta igual acá y en el README de cada una. `vehiculos`
  no importa nada de esas dos, así que no hay ciclo.
- Consumida por **`leads`**, **`oportunidades`** y **`logistica`**
  (`VehicleCombobox`, esta última inyecta su búsqueda acotada a fases
  logísticas activas para asignar a un embarque o una declaración aduanera) y
  por **`cotizaciones`** (`vehicle-crud`, `search`,
  `actions-copart`, `vehicle-form/types`) — dependencias de solo lectura
  desde ellas (con `excludeIds` y `search` como extensiones aditivas para
  `logistica`). También por **`chat`** (`VehicleCombobox` +
  `VehicleQuickDrawer`, para referenciar un vehículo desde un mensaje — ver
  README de `chat`; solo `public.vehicles`/USA, no China/Oficina).
- **`@/features/logistica`**: `getLogisticsPermissions()` y primitivas del
  flujo por fase. La ficha dejó de importar las queries de embarque y
  declaración. `vehiculos` sigue dueña de todo lo que es _por vehículo_
  (documentos, gastos, timeline, **margen real** —
  `get_vehicle_margin()` se consume desde acá, `queries/vehicle-margin.ts`,
  porque es un dato del vehículo, no de ninguna entidad de agrupación); lo
  _transversal a muchos vehículos_ vive en `logistica` — ver su README para el
  criterio de corte y la política de agrupaciones ocultas. El
  SQL del módulo (`supabase/migrations/*_logistics_*` +
  `20260731100001-3` + `20260801120001-3`) — `has_permission()`/
  `can_access_vehicle_logistics()`/`get_vehicle_margin()` RPC, tablas
  `vehicle_documents`/`vehicle_expenses`/`document_types`/
  `expense_categories`/`vehicle_state_requirements`/`customs_declarations`/
  `customs_declaration_vehicles`/`vehicle_transport`, bucket privado de
  Storage `vehicle-files` — no tiene dueño de feature: ambas lo consumen por
  igual. `vehicle_transport` (naviera, puertos, contenedor, booking, fechas;
  1:1 con `vehicles`) se gatea con la clave
  `logistics.transport.write` (docs/repuestos-y-flujos.md §3.1, A3). Su
  tarjeta (A4, §10.3) vive en `logistica` —
  `VehicleTransportCard`/`VehicleTransportCardBody`
  (`@/features/logistica/components`) — y acá sólo se monta: en
  `/vehiculos/usa/[id]` dentro de un `AccordionSection` «Transporte» junto a
  «Logística», visible para cualquier rol (lo mismo que su vecina); editable
  sólo con `logistics.transport.write`. Las dos RPC `SECURITY DEFINER` que
  resuelven el nombre/las opciones de naviera sin que `contact_companies`
  (RLS admin/owner) se lo impida a un asesor están documentadas en el README
  de `logistica`.

## Actualizar un vehículo existente: el motivo de cada rechazo

`updateVehicleFromForm` y `updateVehicleImages` devuelven `{ error, reason }` (`VehicleUpdateFailure`, `types.ts`). Un `UPDATE` que afecta 0 filas no da error de Postgres: lo dan la papelera, la policy `"vehicles: editar"` (sólo el creador, admin u owner) y el perfil bloqueado, y `explainZeroRowUpdate` (`queries/vehicle-update-access.ts`) relee el vehículo con la sesión de quien guarda para decir cuál (papelera, otro dueño, bloqueado, o `unknown`). La regla pura vive en `lib/update-failure.ts` y espeja la policy; no hay clave de permiso para esto. El trigger H2 llega como `23514` sin «violates check constraint» y se muestra tal cual (`phase_keep`). Las lookups (`lookupVehicleByLot`/`BySourceUrl`/`ByVin`) devuelven `updateBlock` (`not_owner` | `blocked`) para que el panel del cotizador no ofrezca «Actualizar»; `lookupVehicleByLot` devuelve `ambiguous` para un lote suelto en Copart e IAAI y también mira la fila sin plataforma. El lápiz de editar del vinculado se oculta con el mismo criterio (`getVehicleUpdateAccess`, `cotizaciones/hooks/use-vehicle-update-access.ts`). Detalle y lo diferido: `docs/DECISIONES.md#2026-10-30--actualizar-un-vehículo-usa-cada-rechazo-dice-su-motivo-real-y-el-panel-no-ofrece-lo-que-la-base-va-a-rechazar`.

## Detectar el vehículo USA que ya existe: la clave de origen

`vehicles.source_key` (`copart:<lote>` | `iaai:<itemID>`) la deriva la base de `source_url` (trigger `trg_vehicles_source_key` + `vehicle_source_key()`, migración `20261030150000`) y la sostiene un índice parcial **no único** (`idx_vehicles_source_key`, vivos con clave). `lookupVehicleBySourceUrl` busca por igualdad exacta con `sourceKeyFromUrl(url)` (`lib/source-key.ts`, la misma regex que la función SQL: la fija `source-key.sql-parity.test.ts` sobre `source-key.cases.ts`). Tolera http/https, sin esquema, www, query, slug de Copart y el sufijo `~US`. La columna no tiene `GRANT`: la API no la escribe.

- **En IAAI `vehicles.lot` es el `lot_number` (Stock #), la URL trae otro número: el itemID.** Con una URL de IAAI nunca se busca el itemID como lote: `auctionLotOf` (`lib/source-key.ts`) devuelve `null` y el alta manual abre con el Lote vacío (`manualVehicleSeed`, en `cotizaciones/usa/utils/copart-input.ts`).
- **Varias filas vivas del mismo listado** (el itemID sembrado por el alta vieja + la scrapeada): `lookupVehicleBySourceUrl` y `lookupVehicleByVin` devuelven una y `extraMatches` con cuántas más hay (piden hasta 20 con el total exacto), y el panel lo dice; `lookupVehicleByLot` ya devolvía `ambiguous`. En IAAI se prefiere la fila cuyo `lot` no es el itemID y, de ahí en más, la más antigua (`pickSourceKeyMatch`). `lookupVehicleByVin` ya no usa `.maybeSingle()`: elige la más antigua y lo dice igual; si falla, `scrapeVehicle` lo informa (`duplicateCheckFailed`).
- **No hay un único** sobre la clave a propósito (puede haber duplicados ya guardados, un único con un solo par abortaría la migración y cambiaría la restauración de la papelera). Pasa a único cuando `scripts/auditoria-vehiculos-origen.sql` dé 0 listados repetidos; ese día hay que distinguir el constraint en `classifyUpdateError` (`trash_restore_preview` ya bloquea el listado repetido desde P4).
- Medido con 50.000 vehículos (`scripts/medicion-lookup-origen.sql`): antes Seq Scan, 1000 filas, 267 KB y 6 de 200 existentes encontrados; ahora Index Scan, 1 fila, 3 buffers, 259 bytes y 200 de 200. La regla general: `.claude/rules/escala.md`.
- **En la papelera** (P4, `20261031120000`): los lookups vivos no ven las filas de la papelera (la RESTRICTIVE las esconde a todos). `lookupTrashedListing` (`actions/trash-actions.ts`) pregunta con las mismas entradas —clave de origen, y lote sólo si el número ES un lote— a `vehicle_trash_lookup` (DEFINER, sólo lectura, dos índices parciales de la papelera). Devuelve `TrashedListing` (`lib/trash.ts`), discriminado: `{ canRestore: false }` sin ningún dato del vehículo, o el lote y la ficha mínima para quien puede restaurar (la puerta de `trash_restore`). `trash_restore_preview` trae por raíz USA `lot` y `returns` (cotizaciones, documentos, pagos, web) y bloquea una raíz cuyo listado ya tiene un vivo; `restoreReturnLines` arma las frases del modal (también en `/vehiculos/papelera`). Medido con 50.000 vehículos y 2.500 en la papelera (`scripts/medicion-papelera-lookup.sql`): antes 0 de 200 encontrados; ahora 200 de 200, Index Scan, 22 buffers por llamada.

## Actualizar desde un scrape: mezclar, no pisar

`updateVehicleFromForm` escribe **todas** las columnas del formulario, y un import-update nacía de los datos del scrape solos: lo que apibara no trae (`cylinders`, `estimated_retail_value`, `yard_time_zone`, `auction_note`, `sale_flags` y `sale_status`, que volvía a `UNKNOWN`) se borraba, y lo que traía vacío vaciaba lo guardado (con el VIN, H2 rechazaba el guardado en una fase que lo pide). Ahora `getVehicleForScrapeUpdate` lee la fila y la fase, y `lib/scrape-merge.ts` (pura, con test) arma el formulario **de lo guardado con el scrape encima**.

- **Nunca vacía**: un valor del scrape vacío o ausente no entra; el modal lo lista en «No vino en el scrape, se conserva lo guardado».
- **Gana el nuevo** salvo `name` (**protegido**: si hay uno guardado y difiere, se conserva por defecto; el asesor suele ajustarlo). `lot` gana (repara las filas IAAI sembradas con el itemID); `source_url` se conserva si tiene la misma clave de origen. Lo que el scrape nunca trae no se toca.
- **Fotos**: se conservan las guardadas y las nuevas llenan los slots libres (hasta 5); «Sólo las del scrape» muestra, miniatura por miniatura, la guardada que se descartaría. El selector «elegir 5» ofrece las del scrape **y** las guardadas.
- **VIN**: H2 sólo rechaza _vaciarlo_; cambiarlo a otro no vacío lo acepta la base. Si cambia y la fase actual pide `vehicle.vin` (`getVehiclePhaseGuards`), el modal avisa en el diff y pide confirmar al guardar.
- **Cómo se sabe qué se editó a mano: no se sabe, y no se finge.** La auditoría guarda la fila entera pero un asesor no la lee (RLS) y un import-update y una edición a mano pasan los dos por `updateVehicleFromForm`. La única forma exacta sería escribir `last_scraped_at` (existe, nadie la escribe) y leer `audit_logs` con una RPC `SECURITY DEFINER`: migración, `REVOKE anon`, snapshot y orden de despliegue. No entra; la protección es por naturaleza del campo (`name`) y el diff a la vista es la red.
- **Quien abre el modal lee lo guardado antes** (`handleOpenImported` de `use-quote-wizard`): si no se puede, no se abre (el formulario nacería del scrape solo y el guardado borraría lo que apibara no trae). El modal tampoco guarda un scrape sobre un vehículo sin su fila a la vista.
- **Lo que sigue sin cubrir**: dos asesores actualizando a la vez (se lee la fila al abrir y el `UPDATE` escribe el formulario entero, sin valor esperado).

**Modo fixture del scrape (sólo e2e).** `scrapeVehicle` desvía el _transporte_ a `lib/vehicle-auction/fixtures/apibara-recorded.ts` (las tres respuestas grabadas de `parse.test.ts` + derivadas rotuladas) cuando están `APIBARA_FIXTURE=1` **y** `E2E_PROD=1`; `playwright.config.ts` pone la primera sólo sobre lo compilado. `parse`, el chequeo por VIN y el guardado corren de verdad; sin las dos variables el camino real no cambia. Copart `51015260`–`51015269` devuelven la respuesta rica con su propio lote, para que cada caso del e2e tenga un listado propio. Cubierto en `e2e/vehiculo-actualizar-motivos.spec.ts` («actualizar por scrape»).

## Visibilidad para el cliente (`is_client_visible`)

`vehicle_documents` y `vehicle_follow_ups` tienen una columna
`is_client_visible` (arranca y queda en `false`) que decide qué llega a
`web.portal_snapshot()`. Se edita en dos lugares por diseño, no solo en un
modal: al cargar (checkbox en el formulario de subida de
`document-history-panel.tsx` / en el alta-edición de
`add-vehicle-follow-up.tsx`/`edit-vehicle-follow-up-button.tsx`) y en el
propio listado (`Switch` de `@/components/ui/switch` por fila, en
`DocumentHistoryPanel` y `SeguimientosTab`). El checklist principal de
documentos (`document-checklist/`) no lleva el toggle — comparte la misma
lista `documents` que `DocumentHistoryPanel` (ambos paneles se renderizan
uno debajo del otro en la ficha del vehículo), así que alcanza con tocar uno
solo, y el checklist mantiene su diseño deliberado de no sumar campos al
lado del archivo. Detalle en `docs/DECISIONES.md` (2026-09-12).

## Vitrina del sitio público (`is_public` + fase vitrina)

`web.vehiculos_usa` exige **las dos cosas a la vez**, y se marcan en dos
pantallas distintas:

```sql
FROM vehicles v JOIN vehicle_states s ON s.id = v.current_state_id
WHERE v.is_public AND v.deleted_at IS NULL
  AND s.is_public_listing AND s.is_active
  AND (SELECT show_usa FROM web_settings WHERE id = 1)
```

- `vehicles.is_public` → ficha del vehículo, pestaña «Vitrina» (`?vtab=vitrina`:
  `VehicleWebShowcase` → `setVehiclePublishing`). **Se abre con la clave
  `vehicles.showcase.write`, no con el rol** (owner, admin y advisor la traen
  de la migración `20261003120000`; se quita o se da en `/configuracion/roles`).
  La página resuelve `canPublish` con `getEffectivePermissions()` —la
  perspectiva ya aplicada: el dueño simulando «asesor» ve lo mismo que un
  asesor real— y con él monta la pestaña y el `PublishedBadge` de la cabecera.
  La escritura va por la RPC `set_vehicle_showcase`, que valida la clave real y
  escribe **sólo** `is_public`, `public_highlight`, `public_price_usd` y
  `public_price_note`: la policy `"vehicles: editar"` (sólo el asesor que creó el
  vehículo, o admin/owner) **no se abrió**, así que quien publica un vehículo
  ajeno no gana editar nada más. Un vehículo en la papelera se rechaza con un
  mensaje que dice restaurarlo. Tras escribir, `recalculateUsaVehiclePublicPrice`
  recalcula el precio público; si el `UPDATE` directo no encuentra la fila (la RLS
  devuelve cero filas, no un error) lo materializa por `apply_vehicle_public_price`
  —la misma clave— en vez de dejar el precio viejo. Ni `web_settings.show_usa` ni
  la marca de vitrina de las fases se tocan desde acá.
- `vehicle_states.is_public_listing` → `/configuracion/flujos`, inspector de
  fase (es `features/configuracion`, no esta feature).

`lib/web-visibility.ts` (puro, con test) resuelve las dos mitades y produce el
motivo redactado: el badge de la card del listado y el panel de la ficha salen
de ahí. En producción eso explica un estado que si no parece un bug: **289 de
289 vehículos están marcados como públicos** (el `DEFAULT` de la columna es
`true`) y casi ninguno se ve, porque su fase no es vitrina. El `JOIN` —no
`LEFT JOIN`— hace que un vehículo sin fase asignada tampoco aparezca.

**No hay panel de publicación en el drawer rápido del listado**:
`VehicleQuickDrawerBody` lo monta también el cotizador (maestro-detalle en
mobile), y un control de publicación ahí aparecería en medio de armar una
cotización. Desde la grilla se lee el badge; para cambiarlo se entra a la
ficha, que además es donde se cambia la fase.

`public_highlight`, `public_price_usd` y `public_price_note` se editan en el mismo
panel (override de la BASE del precio, ver `docs/precio-publico.md`).

## Papelera (`docs/papelera-vehiculos.md`)

«Eliminar» en los tres orígenes (USA, China `catalog_vehicles`, Oficina
`office_vehicles`) manda a la papelera, no borra: 30 días de retención,
restaurar exacto (fotos y archivos incluidos — **storage no se toca** al
mandar ni al restaurar, sólo la purga), y las cotizaciones ancladas viajan
con su vehículo.

- **SQL** (`supabase/migrations/20260918*_papelera_*.sql`): `trash_batches` +
  columnas `deleted_at`/`deleted_by`/`trash_batch_id` en las cuatro raíces
  (`vehicles`, `catalog_vehicles`, `office_vehicles`, `quotes`). Cuatro RPC
  `SECURITY DEFINER`, la única puerta de escritura: `trash_preview` (solo
  lectura, recalcula bloqueos/advertencias/cotizaciones/vínculos por raíz),
  `trash_vehicles` (marca; recalcula `trash_preview` adentro — la UI nunca es
  la fuente de verdad de los permisos), `trash_restore_preview`/
  `trash_restore` (conflictos de identidad al restaurar — placa/VIN/lote
  reusado bloquea esa raíz sin frenar el resto del lote). `delete_vehicle`
  (la RPC vieja de USA) es hoy un delegado de una línea a `trash_vehicles`:
  sigue con la misma firma para quien la siga llamando directo.
- **TS compartido** (acá, no en `catalogo`/`cotizaciones`, que lo importan —
  ver Dependencias): `lib/trash.ts` (tipos puros), `actions/trash-actions.ts`
  (los cuatro wrappers `'use server'` de las RPC), `components/trash/
use-trash-confirm.tsx`/`use-restore-confirm.tsx` (el modal de confirmación
  con los bloqueos/advertencias reales de la RPC — no una suposición de la
  UI) y `components/trash/trash-batch-list.tsx` (la lista de
  `/vehiculos/papelera`).
- **Pantalla**: `/vehiculos/papelera` (`src/app/(dashboard)/vehiculos/
papelera/page.tsx`) lista los lotes — qué contiene cada uno, quién y cuándo
  lo mandó, cuánto falta para la purga, restaurar. La RLS de `trash_batches`
  ya acota lo que cada rol ve (admin/owner todo, un asesor sólo lo suyo), así
  que la query no repite el filtro.
- **Por qué `trash_batches.summary` y no un `SELECT` a la tabla raíz para
  pintar la lista**: la política RESTRICTIVE de la papelera esconde una fila
  trashed **hasta al admin que la mandó** — no hay forma de "volver a
  consultar" el vehículo con el cliente de sesión. `trash_vehicles` graba
  label + identidad de cada raíz en `summary` en el momento de marcarla,
  antes de que se vuelva invisible.
- **Sin gate por cotización final**: los viejos `office-delete-gate.ts`/
  `china-catalog-delete-gate.ts` (y el borrado duro que gateaban) murieron.
  Una final activa, una venta, pagos vivos, una reserva confirmada o
  logística activa son **advertencia con confirmación explícita**
  (admin/owner), no bloqueo — el único bloqueo duro que queda es un
  comprobante (`quote_invoices`) emitido.
- **Repuestos en curso (B11)**: un vehículo de USA con un proyecto de repuestos
  que tiene un ítem en una fase no final y fuera de stock lleva la advertencia
  `repuestos_en_curso` (`TrashWarning.summary` nombra hasta tres repuestos y «y N
  más»). El asesor no puede mandarlo —**la propia vista previa se lo dice como
  bloqueo**: `trash_preview` le suma a `blockers` `solo_admin` (cualquier
  advertencia) o `solo_usa` (una raíz que no es de USA) con el mismo mensaje con que
  `trash_vehicles` lo rechazaría, y el modal (`use-trash-confirm`) no ofrece
  confirmar—, owner y admin sí, confirmando. Un lote lo excluye y `TrashVehiclesResult.excluded` lo
  dice (la UI de lotes lo muestra tras confirmar). Por rol, no por clave:
  `docs/papelera-vehiculos.md` §7, «Repuestos en curso».
- **Auditoría de la purga** (`vehicle_purged`, §6.5): `_trash_purge_one` deja una fila por raíz con
  `old_data.counts` por tabla hija. En USA, desde `20261008210000`, también `notes` (todas las notas
  del bloc, **también las borradas suavemente**: el CASCADE se lleva todas) y `bodywork` (la chapería,
  0 o 1). China y Oficina no cambian. Las filas de purgas anteriores no traen esas dos claves; Actividad
  (`audit-detail-drawer.tsx`) muestra `counts` tal cual, sin mapa de claves, así que no hay nada que
  completar. Red: `test/sql-parity/papelera-auditoria-notas.sql-parity.test.ts` (diff de dos líneas
  contra el cuerpo del esquema + sonda con el dueño y el job).
- **La purga sólo se llega por sus dos puertas** (`20261008220000`): `_trash_purge_one` no comprueba quién
  llama, así que `authenticated` y `anon` no la ejecutan —sólo `service_role`—; se entra por
  `trash_purge_batch` (el dueño, antes de tiempo) o `trash_purge_due` (el job `papelera-purgar`). Antes de
  esa migración cualquier usuario autenticado podía purgar un lote al instante por `/rest/v1/rpc`. Lo mismo
  vale para `_trash_preview` y `_trash_traveling_quote_ids` (se llega por `trash_preview` /
  `trash_vehicles`). Una función interna nueva de la papelera nace sin `EXECUTE` para `authenticated`. Red:
  `verify:leaks` F48 y `test/sql-parity/cerrar-purga-directa.sql-parity.test.ts`.

### Papelera: las esperas de Repuestos (H10)

En el flujo de Repuestos, la fase de un repuesto puede **esperar** a que su vehículo USA llegue
a una fase (`part_state_requirements.wait_vehicle_state_id`). Esa espera «no aplica» cuando el
vehículo no se puede leer: **en la papelera**, o purgado (`docs/flujos-por-origen.md` §3.3). Mandar
un vehículo a la papelera es entonces un atajo que le apaga a sus repuestos las esperas al
vehículo. Es **diseño y no cambia** (ningún evaluador ni `trash_preview`/`trash_vehicles` se
tocan, ni el `fingerprint`); lo que se agregó es que quede dicho:

- **Bitácora**: el trigger `trg_vehicles_trash_wait_lift` deja una fila `flow_wait_lifted`
  (`cause: vehicle_trashed`) en la bitácora del vehículo, con las esperas por fase. Restaurar no
  escribe nada: las esperas vuelven a aplicar solas.
- **Confirmación**: `previewTrash` hace, tras `trash_preview`, **una** llamada aparte a
  `vehicle_trash_wait_preview(p_vehicle_ids)` acotada a los roots USA que existen y se pueden
  mandar (`allowed`), y completa `TrashPreviewRoot.waitLifts` (`{ stateName, waitStateName, items }`,
  campo **opcional y aditivo**: `trash_preview` no lo trae). El modal (`use-trash-confirm`) lo
  pinta con `TrashWaitLiftNotice` (`data-testid="trash-wait-lift"`, frase de `waitLiftSentence`)
  debajo de las advertencias del root. Es **información**: no bloquea ni pide otra casilla — la de
  reconocer advertencias ya cubre el caso, porque un vehículo con repuestos en curso siempre trae
  la advertencia `repuestos_en_curso`.
- **Si la llamada falla** (o quien mira no tiene `parts.project.read`, donde la RPC devuelve
  vacío) la vista previa sigue sin `waitLifts` y el diálogo queda idéntico: el bloqueo o la
  advertencia real lo da `trash_preview`.
- **Del lado de Repuestos**, la tarjeta «Llegada del vehículo» de la ficha del proyecto lo explica
  cuando el vehículo vinculado no se puede leer (ver el README de `repuestos`).
- **Tests**: `lib/trash.test.ts` (la frase), `actions/trash-actions.test.ts` (con y sin `waitLifts`,
  y con la segunda RPC fallando) y `components/trash/use-trash-confirm.test.tsx` (el diálogo).

### La purga (etapa 7) — construida, y APAGADA

`20260918160000_papelera_purga.sql`. Es lo único de la papelera que borra de
verdad, y **hoy no borra nada**: los dos jobs de `pg_cron` se crean
`active = false`. Prenderlos es una decisión del dueño; la cabecera de esa
migración trae la consulta para medir qué se llevaría la primera corrida y el
`cron.alter_job(…, active := true)` (mismo trato que las subastas de
`20260802130003`).

- **Dos fases, porque storage no se borra por SQL.** Borrar de
  `storage.objects` con SQL deja el archivo en el backend, huérfano y
  facturado. Fase A (`trash_purge_due`, job `papelera-purgar`) encola las
  rutas en `storage_gc_queue` y borra las filas, atómicamente; fase B
  (`supabase/functions/trash-storage-gc`, job `papelera-storage-gc` vía
  `trash_storage_gc_dispatch` + `net.http_post` con dos secretos de `vault`)
  recuenta y borra los objetos por la API. Misma división que `avatar-gc`.
- **El refcount manda, y vive en un solo lugar.**
  `storage_object_refcount(bucket, path)` es el mapa de «quién referencia un
  objeto» para los cinco buckets, y lo usan tanto la purga como los
  `cleanupOrphan*` de las actions (que antes contaban con un `.eq('url', …)`
  propio). Un objeto compartido —el dedupe por hash de `uploadImageByHash`
  hace que dos fichas compartan una foto— no se borra: la fase B saca la
  entrada de la cola sin tocar el archivo.
- **Orden de borrado**: cotizaciones **antes** que las tres raíces de
  vehículo. `quotes.vehicle_id` es `NO ACTION` y las otras dos anclas son
  `SET NULL`, que sobre una final reventaría
  `quotes_final_requires_vehicle`. Lo congela
  `test/sql-parity/trash-purge.sql-parity.test.ts`.
- **Idempotencia**: un lote es una subtransacción; caerse a la mitad lo
  revierte entero, suma `purge_attempts`, guarda `purge_error` y sigue con el
  siguiente. Al tercer intento fallido, notificación al dueño. Correr el job
  dos veces es no-op.
- **Vaciar antes de tiempo (`trash_purge_batch`) es SÓLO del dueño.** El
  admin manda a la papelera y restaura, pero no se saltea la retención: los
  30 días existen para cubrir el error de quien más borra.
- **El chat sobrevive.** `chat_messages.{vehicle_id, quote_id}` pasaron a
  `ON DELETE SET NULL` y el CHECK de payload se relajó para esos dos `kind`:
  el mensaje queda, con la ficha huérfana («Vehículo eliminado»). Con
  `RESTRICT`, un vehículo que alguna vez pasó por el chat no se podría purgar
  jamás. Ver `docs/DECISIONES.md` (2026-09-18, «La purga»).
- **Red**: `test/sql-parity/trash-purge-probe.ts` ejercita la purga real
  dentro de un `BEGIN … ROLLBACK` (objeto compartido, lote restaurado,
  comprobante, chat, permisos, idempotencia, y que los dos jobs estén
  apagados); `test/storage-gc/trash-storage-gc.test.ts` hace lo propio con la
  fase B (corrida que muere por la mitad, objeto ya borrado, API caída).

### Borrado por lotes (etapa 8) — la última

`20260918170000_papelera_bulk_candidates.sql`: `trash_bulk_candidates(p_origin)`,
sólo lectura, con los criterios de §9 (USA U1..U8, China C1..C6, Oficina
O1..O6, todos a la vez por origen). Produce **candidatos**, nunca borra: el
borrado real sigue yendo por `trash_vehicles(roots, 'bulk', …)`, que ya sabía
recibir `kind='bulk'` desde la etapa 5.

- **Un dato faltante nunca habilita.** Cada criterio es "hay evidencia de
  abandono" (ej. `auction_end_at < now() - 45 días`), nunca "no hay evidencia
  de vida": un `NULL` (a `auction_end_at` se le olvidó cargar la fecha) deja
  al vehículo afuera, no lo hace candidato por descarte.
- **§7 manda, sin opción de forzarlo.** Después de aplicar los criterios
  numéricos, se llama a `_trash_preview` (la misma función que usa
  `trash_vehicles`) sobre todo lo que matcheó, en una sola pasada: cualquier
  bloqueo o advertencia lo saca de la lista de candidatos. La UI no puede
  "tildarlo igual".
- **Excluye lo restaurado en los últimos 90 días**, leído del `summary` de
  `trash_batches` (no hay columna propia: la raíz restaurada no guarda
  memoria de haber pasado por la papelera).
- **Tope de 200 por lote**, aplicado después del filtro de §7; `truncated` en
  la salida avisa cuando hay más.
- **Los márgenes son constantes al principio de la función y viajan en
  `margins`**: la UI los muestra tal cual, sin duplicarlos — "¿por qué no me
  propone éste?" se contesta mirando la pantalla.
- **Pantalla**: `components/trash/bulk-candidates-section.tsx` en
  `/vehiculos/papelera` (sólo admin/owner, §10): selector de origen, lista de
  candidatos con motivo y checkboxes (todos tildados por defecto), y un botón
  que manda todo lo seleccionado en un solo lote.
- **Red**: `test/sql-parity/trash-bulk-candidates-probe.ts` fabrica, por cada
  criterio de cada origen, un vehículo que cumple TODOS menos ESE (el caso que
  importa: un `OR` mal puesto en un criterio propondría inventario vivo), más
  el caso de `auction_end_at NULL`, lo restaurado reciente, la truncación en
  200, un candidato que otro usuario se lleva entre que se arma la lista y se
  confirma, y el rechazo a un asesor.

## Puntos de extensión

- **Nuevo campo del vehículo**: columna en `vehicles` (BD) **+ su
  `GRANT UPDATE ("columna")` y su `GRANT INSERT ("columna") ON "public"."vehicles"
TO "authenticated"`** —desde H1 y H15 `authenticated` no tiene el `UPDATE` ni el
  `INSERT` de tabla, así que sin el `GRANT` la columna no se edita ni se da de alta
  por la API y `vehicle-phase-writes.sql-parity.test.ts` la nombra—
  → `pnpm gen:types` → descriptor en `lib/form-fields.ts` (se renderiza solo) →
  mostrarlo en `vehicle-detail-sections/vehicle-overview-card.tsx`.
- **Nueva imagen/columna de imagen**: `lib/vehicle-images.ts` (fuente única) —
  se propaga a form, galería y modal.
- **Cambio en el proveedor de datos de subasta**: `lib/vehicle-auction/parse.ts`
  (mapeo) y `lib/vehicle-auction/fetch.ts` (transporte); las actions
  orquestan, no parsean.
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
- **Nuevo permiso de logística**: sembrar la clave en `public.permissions` +
  `role_permissions` (migración) → `PermissionKey` en `@/types/database` →
  `LogisticsPermissions` y su proyección en
  `@/features/logistica/queries/logistics-permissions.ts` → usar el booleano
  nuevo en el componente, nunca comparar `role`. (El `CASE` de
  `has_permission()` y el mapa `ROLE_GATE` que este párrafo nombraba
  desaparecieron en las Fases 2 y 3 del RBAC.)
- **Nuevo requisito documental bloqueante de un estado**: fila en
  `vehicle_state_requirements` (solo `owner`, vía Studio o una futura pantalla
  de configuración — no hay CRUD de catálogos en la UI todavía). Se refleja
  solo con eso: `getVehicleLogisticsData` y `change_vehicle_state()` ya lo
  leen dinámicamente.
- **Nuevo tipo de documento / categoría de gasto**: fila en `document_types` /
  `expense_categories` (mismo caso, sin UI de catálogo todavía — administrar
  por seed o Studio). Aparece solo en los selects de `DocumentsPanel`/
  `ExpenseFormModal`, que ya leen el catálogo activo completo.
