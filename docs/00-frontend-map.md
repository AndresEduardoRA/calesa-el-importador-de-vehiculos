# Frontend map — vehiculos · leads · cotizaciones

Documento de referencia visual/comportamental del FRONTEND (UI, no backend)

para estas tres features. Generado leyendo `src/app/(dashboard)/...`, los

`README.md` de cada feature y sus componentes reales. No cubre Supabase,

RLS ni migraciones — solo cómo se ve y se comporta la UI, y qué

action/query invoca cada vista (solo el nombre, no su implementación).

Convenciones compartidas usadas por las tres features (de `@/components/ui`):

- `PageHeader`, `EmptyState`, `Card`, `BackLink` — cabeceras de página, estado

vacío, tarjeta genérica, link "volver".

- `FilterBar` / `PaginationBar` — buscador + filtros + paginación atados a

`searchParams` de la URL (soportan `searchParam`/`pageParam` propios para

convivir varios pares filtro+paginación en una misma ruta).

- `ListSearch` / `SimplePagination` — las mismas dos piezas pero sin URL,

para listas paginadas en **estado local** (dentro de un drawer/tab).

- `Modal` — diálogo centrado, tamaños `sm|md|lg|2xl`, cierra con backdrop/Esc.

- `Drawer` — panel lateral (`side="right"`, tamaños `md|lg`), con `footer`

opcional sticky abajo.

- `DetailTabs` — tabs genéricas con ícono + label (+ badge de conteo opcional).

- `AccordionSection` — sección colapsable con ícono, usada en sidebars de

detalle (colapsada por defecto salvo excepciones señaladas).

- `SegmentedControl` — control de 2-3 opciones tipo toggle-pills.

- `TagPill`, `ColorPicker` — etiquetas de color y su selector.

- `PhotoSwipeViewer` — visor de imágenes a pantalla completa (lightbox).

- `StatePill`, `LeadTypeBadge` — badges de estado/tipo con color dinámico.

- `use-confirm` (`usePrompt`/`useConfirm`) — diálogos de confirmación/prompt

imperativos.

Patrón repetido en las tres features: **listado = grid/lista de cards

clicables + un único Drawer "quick view" montado fuera del `.map()`** (mismo

`selected` state pattern en `VehiclesListClient`, `LeadsListClient`,

`QuotesListClient`). El drawer trae tabs con fetch bajo demanda para las

pestañas que no vienen precargadas por la query de listado, y termina con un

link "Ver página completa" (salvo cotizaciones, que no tiene página de

detalle propia — el drawer/quick-view ES el detalle).

---

## vehiculos

### Página: listado (`/vehiculos`)

**Ruta**: `src/app/(dashboard)/vehiculos/page.tsx` (Server Component,

`dynamic = 'force-dynamic'`).

- Query: `getVehiclesListData({ q, estado, subasta, page })` de

`queries/vehicles-list.ts`.

- Renderiza `PageHeader` ("Vehículos") → `FilterBar` (buscador texto libre +

filtro por estado de venta, con colores/`allowed_roles` + filtro extra

"Subasta": En subasta / Próxima subasta) → grid de `VehiclesListClient` →

`PaginationBar`.

- Vacío: `EmptyState` con botón "Registrar vehículo" que enlaza a

`/vehiculos/nuevo`.

- **UI muerta detectada**: `/vehiculos/nuevo` **no existe** como ruta (no

hay `src/app/(dashboard)/vehiculos/nuevo/`). El único flujo de alta hoy es

el modal de edición (`EditVehicleModal`) reusado, o no hay alta manual

accesible desde la UI actual. Enlace roto que debería apuntar a un modal

o eliminarse.

**Componente `VehiclesListClient`** (`vehicle-list/vehicles-list-client.tsx`,

client): grid `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` de `VehicleCard`.

Dueño del estado: `selected` (vehículo abierto en el drawer), `shareState`

(abre `ShareModal` de `@/features/share`), `photoSwipe` (`PhotoSwipeViewer`).

**`VehicleCard`** (altura fija, "solo prioridad 1"): imagen `object-cover`

16:10 con badge "Lote {n}" superpuesto; bloque de texto `h-[168px]`:

título a 1 línea (`line-clamp-1`), badges de reserva

(`reservado`/`N pend.`) + `StatePill` de estado de venta; precio estimado

(según `exchangeMode`: oficial/paralelo/ambos, USD grande + Bs chico) o "Sin

cotizaciones"; si la subasta está en curso, dos chips de hora (yard +

Bolivia) con ícono reloj. Toda la card es clicable (`role="button"`) — sin

botones sueltos — abre el drawer.

**`VehicleQuickDrawer`** (`Drawer` `side="right" size="lg"`, título = nombre

del vehículo, footer = link "Ver página completa" → `/vehiculos/{id}`).

Cuerpo = `VehicleQuickDrawerBody`: `DetailTabs` con 4 tabs (solo íconos,

`showLabel: false`):

1. **Resumen** (`resumen-tab.tsx`) — imagen principal (clic abre

`PhotoSwipeViewer`), botón "Editar vehículo" (abre `EditVehicleModal`,

mismo `VehicleForm` que la ruta de edición dentro de un `Modal`), grilla

3 columnas de specs (Año / Fin subasta / VIN), `VehicleSpecsAccordions`

(accordions con Especificaciones/Costos y ubicación/Origen/Metadatos —

colapsados) y un `AccordionSection` "Metadatos" (creado/actualizado).

2. **Cotizaciones** (`cotizaciones-tab.tsx`) — `ListSearch` + paginación

real vía `fetchVehicleQuotes({ vehicle, page, q })` (fetch on-demand al

abrir el tab), botón "Nueva cotización" y "Compartir" por fila (delega a

`ShareModal` en el padre).

3. **Seguimientos** (`seguimientos-tab.tsx`) — búsqueda + paginación vía

`fetchVehicleFollowUps({ vehicleId, page, q })`; `AddVehicleFollowUp`

(alta) + `EditVehicleFollowUpButton` (edición) por ítem.

4. **Fotos** (`fotos-tab.tsx`) — grilla 2/3 columnas de solo lectura (badge

"★ Principal" en la primera), botón "Cambiar fotos" que abre

`VehicleImagesModal` (agregar/quitar/reordenar/marcar principal); clic en

cualquier foto abre `PhotoSwipeViewer`.

### Página: detalle completo (`/vehiculos/[id]`)

**Ruta**: `src/app/(dashboard)/vehiculos/[id]/page.tsx`. Query:

`getVehicleDetailData(id, role)` (trae vehículo + estados + pagos + reservas +

historial + intereses + estimado + `exchangeMode`). No la reemplaza el

drawer — cubre secciones que el drawer no duplica (reservas, pagos, vínculo a

lead, historial de estado).

**Layout**: `BackLink` → cabecera `sticky top-20` (badge "Lote N" + `<h1>`

nombre + a la derecha `StateChanger` y `EditVehicleButton`) → grid

`lg:grid-cols-3`:

- **Columna principal (2/3)**: `DetailTabs` con 3 tabs — Resumen

(`VehicleOverviewCard` con galería+specs, `VehicleSpecsAccordions`,

metadatos), Cotizaciones (`CotizacionesTab`, mismo componente que el

drawer), Seguimientos (`SeguimientosTab`, ídem).

- **Sidebar (1/3)**: `VehicleAuctionSummaryCard` (siempre visible: estado +

precio + fin de subasta) + `AccordionSection`s condicionales por rol:

"Cliente" (`LeadLinker`, solo admin/owner), "Intereses"

(`VehicleInterests`), "Reservas" (`VehicleReservations`, con permiso

`canCreateReservation`), "Pagos" (`PaymentsPanel`, solo admin/owner),

"Acciones" (`DeleteVehicleButton`, solo creador/admin/owner) y

`VehicleStateHistoryCard` (siempre, al final, fuera del acordeón).

**`StateChanger`**: pill del estado actual + botón "Cambiar estado" (solo si

hay `targets`) → `Modal` con lista de estados destino; al elegir uno pide

nota opcional vía `usePrompt` y llama `changeVehicleState`.

Acciones invocadas desde esta página: `changeVehicleState`,

`linkVehicleToLead`/`unlinkVehicleFromLead`, `addVehiclePayment`,

`setPaymentRefund`, `deleteVehicle`, `addVehicleInterest`/

`removeVehicleInterest`, `createVehicleReservation`/

`confirmVehicleReservation`/`releaseVehicleReservation`/

`notifyReservationWin`.

### Alta/edición de vehículo (`VehicleForm` + `VehicleFormCards`)

No hay ruta de alta ni edición dedicada visible desde la UI (sin

`[id]/editar/page.tsx` — solo existe como componente reutilizable montado

dentro de `EditVehicleModal`). El formulario (`vehicle-form.tsx`) es plano

(sin pasos): grid `sm:grid-cols-2` de `Card`s — "Información del vehículo"

(lote+nombre+enlace), "Detalles técnicos", "Subasta"

(`VehicleAuctionCard`, con selector de fecha/hora `DateTimePicker`-like),

"Datos del vehículo" (año/color/tipo/carrocería/VIN), "Condición y título",

y "Imágenes" (`ImageGallery`, drag-to-reorder + marcar principal, máx. 5).

Controles: `run_and_drive`/`has_key` usan `SegmentedControl`; `sale_flags`

son chips toggle multi-selección. Guardar/Cancelar fijos al pie. Puede

prellenarse scrapeando Copart (acciones de `actions-copart.ts`).

### Componentes compartidos de vehiculos usados por otras features

- `VehicleCombobox` (`subs/vehicle-combobox.tsx`) — buscador con

`SearchCombobox`, reutilizado por `leads` y `oportunidades`.

- `subs/vehicle-form-cards.tsx` — shim que re-exporta `VehicleFormCards` para

el flujo de creación rápida de vehículo dentro de `cotizaciones` (USA

vehicle tab).

### Variantes / estructuras paralelas en vehiculos

No hay un split por origen como en cotizaciones. La única bifurcación notable

es **página completa (`/vehiculos/[id]`) vs. drawer rápido (listado)**: ambos

comparten componentes de solo lectura (`VehicleSpecsAccordions`,

`CotizacionesTab`, `SeguimientosTab`) pero el drawer omite reservas, pagos,

vínculo a lead e historial de estado (exclusivos de la página completa).

---

## leads

### Página: listado (`/leads`)

**Ruta**: `src/app/(dashboard)/leads/page.tsx`. Query:

`getLeadsList({ searchParams, page: 1, isAdmin, advisorScopeId })` — solo el

primer lote; los siguientes van por la server action `loadMoreLeads`.

- `PageHeader` ("Gestión de Leads") con acción `NewLeadButton` (botón "Nuevo

lead" que abre un `Modal size="2xl"` con `LeadForm` en modo `create`).

- `FilterShell` (`ui/filters/`) con los grupos que arma

`buildLeadFilterGroups(filterOptions)` (tipo, origen, orden, frío, etiqueta,

ciudad/país, género, edad, rangos de fecha), compartido con la vista

`?vista=oportunidades`.

- Lista (no grid de cards en columnas — `grid gap-3`, una fila por lead) de

`LeadsListClient`, con **carga progresiva**: la página sirve el primer lote de

20 y `LeadsListClient` pide los siguientes con la server action

`loadMoreLeads`, disparada por un `IntersectionObserver` (más botón "Cargar

más" de respaldo). Esta vista no usa `PaginationBar` ni `?page=`.

- Vacío: `EmptyState` "Sin leads" con botón "Nuevo lead".

**`LeadsListClient`**: cada lead es un `<button>` que envuelve una `Card`

(clicable, `sm:flex-row` en desktop / columna en mobile): nombre +

`LeadTypeBadge` + `LeadOriginBadge` (compact) + `TagPill`s + badge "N oport."

si tiene oportunidades abiertas + secuencial `#N` (con nombre del creador si

es admin viendo lead ajeno) + id corto; debajo, teléfono (ícono

`Phone`/`PhoneOff` según visibilidad) + ciudad/país; a la derecha, "Último

contacto" (`relativeTime` o "Nunca"). Clic abre `LeadQuickDrawer`.

**`LeadQuickDrawer`** (`Drawer side="right" size="md"`, footer = solo link

"Ver página completa" → `/leads/{id}`, sin acciones sueltas). `DetailTabs`

con 3 tabs:

1. **Resumen** (`resumen-tab.tsx`) — ficha compacta: nombre, tipo, origen,

tags, número/creador, ID, notas, último contacto, y bloque "Teléfono"

(WhatsApp link si visible). El botón `EditLeadButton` solo aparece una vez

resuelto `fetchLeadPhones(lead.id)` (fetch on-demand en `useEffect`, para

no pisar los teléfonos auxiliares reales al abrir el editor).

2. **Seguimientos** (`seguimientos-tab.tsx`) — `ListSearch` + paginación vía

`fetchLeadFollowUps({ leadId, page, q })`; `AddFollowUp` +

`EditFollowUpButton` por ítem según permiso.

3. **Cotizaciones** (`cotizaciones-tab.tsx`) — búsqueda + paginación vía

`fetchLeadQuoteHistory({ leadId, page, q })`; botón "Nueva cotización" y

"Cotizar de nuevo" por ítem (prefill lead+vehículo).

### Página: detalle (`/leads/[id]`)

**Ruta**: `src/app/(dashboard)/leads/[id]/page.tsx`. Tres fetches en

paralelo (`Promise.all`): `getLeadDetail`, `getLeadFollowUps({ page:

page_seg, q: q_seg })`, `getLeadQuoteHistory({ page: page_cot, q: q_cot })`

— dos pares filtro+paginación independientes conviven en la misma URL via

`searchParam`/`pageParam` propios de `FilterBar`/`PaginationBar`.

**Layout**: `BackLink` → cabecera `sticky top-20` (`LeadTypeBadge` + `#N`

secuencial + `LeadOriginBadge` + `<h1>` nombre; a la derecha botón WhatsApp

"Contactar" si hay acceso al teléfono + `EditLeadButton`) → grid

`lg:grid-cols-3`:

- **Columna principal (2/3)**: `DetailTabs`, 4 tabs con badge de conteo:

- **Actividad** — `FilterBar` propio (`searchParam="q_seg"`) +

`FollowUpsCard` (renderer puro) + `PaginationBar` propio (`page_seg`).

- **Cotizaciones** — `FilterBar` propio (`q_cot`) + `QuoteHistoryCard`

(con link "Nueva cotización" prellenado con el lead) + `PaginationBar`

(`page_cot`).

- **Oportunidades** — `Card` con `OpportunitiesPanel`: lista de

oportunidades (badge de status abierta/ganada/perdida/cancelada + pill

de pipeline/etapa con color dinámico, incluyendo verde/rojo si

`is_won`/`is_lost`); botón "Cambiar etapa" despliega los `targets`

válidos (según `PipelineTransition`) como botones de color + nota

opcional; botón "Nueva oportunidad" abre `Modal` con selector de

pipeline (si hay más de uno), `VehicleCombobox` opcional, título y

notas.

- **Intereses** — `VehicleInterestsPanel` (vincula vehículos de interés

via `VehicleCombobox`) + `LinkedVehiclesCard` (vehículos ya vinculados

al lead, de solo lectura).

- **Sidebar (1/3)**: `LeadContactCard` (siempre) → `LeadTagsPanel` (si hay

acceso) → `AccordionSection`s condicionales: "Datos personales"

(`LeadPersonalData`, solo si hay algún dato), "Notas" (`LeadNotes`, solo si

`lead.notes`), "Metadatos" (`LeadMeta`, siempre) y "Acciones"

(`TransferOwnershipButton` / `ShareManager`, cada una

condicionada a su propio permiso: `canTransfer`/`canShare`).

Acciones invocadas: `addFollowUp`, `updateFollowUp`, `shareLead`/

`unshareLead`, `acquireInactiveLead`,

`createOpportunity`, `changeOpportunityState`, `addVehicleInterest`/

`removeVehicleInterest`, `transferLeadOwnership`, `createLead`/`updateLead`

(desde los modales de alta/edición).

### `LeadForm` (alta/edición, siempre en `Modal`, nunca ruta propia)

Formulario plano (sin pasos), grid `sm:grid-cols-2`: columna izquierda

(`ContactFields` + `NotesField`), columna derecha (`PersonalFields` +

`ClassificationFields`) — en mobile cae a una sola columna en ese orden.

Obligatorios en alta: nombre + teléfono principal. `ContactFields` maneja

teléfonos adicionales (`AuxPhones`). `ClassificationFields`: tipo usa

`SegmentedControl`; origen/género usan pills (`Pill`). Al enviar con campos

vacíos, se enfoca/scrollea el primer inválido (sin bloquear navegación por

pasos). Footer: "Descartar borrador" (solo visible con contenido, solo modo

crear) a la izquierda, botón submit a la derecha.

**Borrador de creación**: todo el estado del form vive en el hook

`use-lead-form.ts`; en modo `create` se persiste automáticamente en

`sessionStorage` (Zustand + `persist`, clave `lead-create-draft`) en cada

cambio, y se limpia al crear con éxito. Modo `edit` nunca lee/escribe el

borrador — se inicializa desde `initial` y descarta cambios al cerrar sin

guardar (el `Modal` desmonta el form).

### Variantes / estructuras paralelas en leads

Igual que vehiculos, no hay bifurcación por origen. El patrón repetido es

**página completa con paginación en `searchParams` (2 pares independientes)

vs. drawer rápido con paginación en estado local** — mismos datos, dos

mecanismos de fetch (`getLeadFollowUps`/`getLeadQuoteHistory` server-side en

la página completa; `fetchLeadFollowUps`/`fetchLeadQuoteHistory`

`.client.ts` on-demand en el drawer).

---

## cotizaciones

Feature más grande; partida en `usa/` y `china/`, subdominios paralelos que

comparten toda la infraestructura de listado/drawer/moderación en la raíz.

### Página: listado (`/cotizaciones`)

**Ruta**: `src/app/(dashboard)/cotizaciones/page.tsx`. Queries en paralelo:

`getQuotesList`, `getUserFavoriteQuoteIds`, `getQuoteDisplaySettings`,

`getVehicleFilterInfo` (si viene `vehicle_id` en la URL).

- `PageHeader` ("Cotizaciones") con botón "Nueva cotización" →

`/cotizaciones/nuevo`.

- Si hay filtro `vehicle_id` activo: banner ámbar con el nombre/lote del

vehículo filtrado + link "Quitar filtro".

- `FilterBar` con filtros extra "Ver" (Mis cotizaciones / Mis favoritos) y

"Estado" (Activas / Reportadas / Inválidas).

- Aviso de tope de búsqueda: si `q` y `total >= QUOTES_SEARCH_CAP`, texto

"Mostrando hasta N resultados…".

- Lista de `QuoteCard` (`grid gap-3`, no columnas) vía `QuotesListClient` →

`PaginationBar` (oculta si hay búsqueda activa sin filtro de vehículo, para

no paginar sobre resultados truncados).

- Vacío: `EmptyState` "Sin cotizaciones".

**`QuoteCard`**: borde izquierdo de 3px coloreado según estado (verde=activa,

ámbar=reportada, rojo=inválida) + `StatusSemaphore` (ícono semáforo);

thumbnail del vehículo; título + badge de origen ("USA"/"China"/"Oficina",

desde `IMPORT_SOURCE_LABEL`/`IMPORT_SOURCE_BADGE` de `cotizaciones/constants.ts`,

pintado con variables del tema — ver la deuda de las clases `badge-*` en

CLAUDE.md) + nombre del lead si está vinculado + tiempo relativo de

creación; a la derecha, total (según `exchangeMode`: oficial/paralelo, + Bs

si `both`) y, debajo, contador de favoritos (ícono corazón) y badge de

reportes (solo admin/owner, si `reports_count > 0`). Todo el card es

clicable → abre el drawer.

**`QuotesListClient`**: mismo patrón — `selected` state + un único

`QuoteQuickDrawer` fuera del map.

**`QuoteQuickDrawer`** — **no hay ruta de detalle separada**: el detalle

completo de una cotización SIEMPRE es este drawer (o el mismo _body_ dentro

de un `Modal` en el wizard, nunca un `Drawer` anidado). Abre sin fetch

adicional porque `getQuotesList` ya trae el `QuoteDetail` completo; solo

adjuntos/historial se piden on-demand. `DetailTabs` (solo íconos) con hasta

6 tabs:

1. **Resumen** — `ResumenTab`: cifras de la cotización (`appraisal`, mismo

dato que alimenta el share), estado, fecha, contador de reportes.

2. **Historial del vehículo** — `HistorialTab`: otras cotizaciones del mismo

vehículo, fetch on-demand vía `vehicle-quote-history.client.ts`.

3. **Comentarios** — `QuoteComments` (solo si hay usuario logueado y no está

en modo "live"): hilo de comentarios con realtime (`quote-comments.client.ts`).

4. **Adjuntos** — `AdjuntosTab`: lista de archivos adjuntos, fetch on-demand

(`fetchQuoteAttachments`), con badge de conteo en el tab una vez cargado;

gestionable (subir/borrar) solo por admin/owner o el creador.

5. **Moderación** — solo si `reports_count > 0`, `status === 'invalid'`, o el

usuario es admin/owner: `ModeracionTab` con reportar (si no es el creador)

/ invalidar / reactivar / eliminar, según permiso.

**Footer sticky** (`QuoteQuickDrawerFooter`, dentro del cuerpo del drawer,

no en la prop `footer` del `Drawer`, para compartir árbol con el

`appraisal`): botón principal "Compartir" (abre `ShareModal`), botón

secundario "Cotizar de nuevo" (ícono copiar — navega a

`/cotizaciones/nuevo?...` con los parámetros de prefill, o —dentro del

wizard— rellena in-place sin navegar vía `onRequote`), `QuoteAppraisalButton`

(descarga/genera el "avalúo"), y a la derecha el toggle de favorito

(corazón, con contador).

Acciones invocadas desde el drawer: `deleteQuote`, `invalidateQuote`,

`reactivateQuote`, `reportQuote`, `toggleQuoteFavorite`.

### Página: crear cotización (`/cotizaciones/nuevo`)

**Ruta**: `src/app/(dashboard)/cotizaciones/nuevo/page.tsx`. Query:

`getNewQuoteData()` (settings del cotizador, vehículos, categorías del

catálogo China). Lee `searchParams` para prellenar (`source`,

`exchange_mode`, `show_bob`, y todos los campos de prefill de "cotizar de

nuevo"/vinculación de lead).

Si no hay `settings` configurados: `Card` con mensaje de aviso (pedir al

dueño que los inicialice en Configuración) — no hay wizard.

Si hay settings: `PageHeader` ("Cotizador de importación") →

`NewQuoteSwitcher`, que envuelve todo en `QuoteDefaultsProvider` (contexto

`{ canEdit, settings }` que habilita el botón ⚙ de defaults globales solo

para admin/owner) y monta **uno de los dos wizards** (`UsaQuote` o

`ChinaQuote`) según `source` (persistido en `?source=` de la URL, así

sobrevive a un refresh).

### `QuoteConfigHeader` (cabecera común a los tres wizards)

`SegmentedControl` "Modo de cotización" (USA/China/Oficina) — cambiarlo cambia

todo el wizard renderizado debajo. Si no es China y no es modo "live":

`SegmentedControl` "Tipo de cambio" (Oficial/Paralelo) + checkbox "Ver total

Bs". En modo "live" (`useLive`) ambos controles se ocultan — la cotización va

siempre en paralelo, sin bolivianos (oculta cifras sensibles en presentación

en vivo). Botón ⚙ (solo admin/owner) abre `QuoteModeDefaultModal` para fijar

el modo por defecto global.

### La celda `XCell` — patrón de interacción central de los tres wizards

Cada valor editable del cotizador (subasta, fees, transporte, impuestos…) es

un `XCell`: en reposo muestra el valor formateado (USD/%/raw); **clic en el

número** entra en modo edición inline (input numérico, confirma con Enter/blur,

cancela con Escape); si la celda tiene un "valor secundario" tipo fórmula

(ej. editar el % en vez del monto, o viceversa) aparece un segundo texto

clicable chico a la derecha que edita ese otro valor y recalcula el

principal. Colores de fondo (amber/emerald/orange) agrupan celdas por tipo

(tipo de cambio, costos, precio de compra). Si `isModified` (difiere del

default), aparece un ícono ↺ para revertir. Si tiene `onHelp`, un ícono `?`

abre un modal de referencia (tablas de transporte/comisión/impuestos). Si

tiene `disabledReason`, la celda se muestra atenuada/bloqueada con candado y

tooltip explicando qué la habilitaría (ej. "Activa 'Cuenta especial USA'").

Botón ⚙ (solo admin/owner, si la celda declara `defaultSetting`/

`formulaDefaultSetting`) abre `QuoteDefaultModal` para editar el **valor por

defecto global** en `app_settings` — acción separada de editar la cotización

actual.

### Variante USA (`usa/components/quote/index.tsx` — `UsaQuote`)

Zona central única (sin tabs de sección — todo en una columna con

`QuoteConfigHeader` arriba): fila de accesos rápidos (`QuoteSectionButton`)

a Invoice / Cliente / Vista previa (cada uno abre un `Drawer`, salvo Vista

previa que abre un `Modal`). Card grande con:

- `QuoteVehiclePostButton` — botón/banner tipo "publicación" con miniatura

del vehículo enlazado (o placeholder), abre el `Drawer` "Vehículo"

(`VehicleTab`: lista/búsqueda de vehículos + scraping Copart vía

`vehicle-section/`, maestro-detalle con `QuoteMasterDetail` — el detalle

reemplaza la lista in-place con botón "Volver", nunca un Drawer anidado

dentro del Drawer). Si el vehículo vinculado ya tiene una cotización

entregada previa, aparece un aviso (`deliveredWarning`) con botón para

previsualizarla en un `Modal` aparte (mismo `QuoteQuickDrawerBody`, con

`hideShare`).

- Grid `xl:grid-cols-2`: columna izquierda — tipos de cambio (oficial/

paralelo), FOB/MSRP, factor DP gasolina (con pills de años de tabla de

depreciación) y, en pantallas grandes, el total (`QuoteTotalCard`) pegado

abajo; columna derecha — Remate Aproximado, checkbox "Cuenta especial

USA" + su `XCell`, Fees/Tarifa USA (con fórmula %), Transferencia a USA

(con fórmula %), selector de tipo de vehículo (pills: Moto/Auto

Gasolina/USA→Chile/Híbrido-Eléctrico — cambia qué campos se habilitan),

Grúa/Transporte/Comisión/Documentación/Costo export. híbrido (celdas

condicionadas al tipo elegido), Póliza (USD, editar resuelve el FOB

inverso).

- Fila de impuestos GA/IVA/ICE (3 `XCell` con fórmula en USD).

- `AdvancedConfigSection` (colapsable, con indicador de "modificado" y botón

reset).

- Checkbox "Mostrar garantía de participación" + su `XCell` (deshabilitada si

el checkbox está apagado).

- Botón "Guardar cotización" (ancho completo, ícono spinner mientras

guarda) → `saveQuote` (`usa/actions/quotes.ts`).

Drawers de datos: **Vehículo** (`VehicleTab`), **Cliente**

(`QuoteClientTab`, usa `LeadCombobox` de `leads`), **Invoice**

(`InvoiceTab`, datos de facturación preventa/final). Modales de ayuda:

Transporte, FOB, Impuestos (`QuoteModals`). Modal "Vista previa" renderiza

`QuoteExportCard` (la imagen exportable). Query invocada:

`getDeliveredQuoteForVehicle`.

### Variante China (`china/components/quote/index.tsx` — `ChinaQuote`)

Misma estructura general (`QuoteConfigHeader`, fila de accesos rápidos —

solo Cliente y Vista previa, sin Invoice—, card central, impuestos,

`AdvancedChinaConfig`, botón Guardar → `saveChinaQuote`

`china/actions.ts`), con estas diferencias respecto a USA:

- **No hay selector de tipo de cambio en el header** (China siempre muestra

paralelo+oficial según config global, sin el toggle Oficial/Paralelo de

`QuoteConfigHeader`). Sigue así a propósito tras agregar el modo "unificado"
(2026-09-05, ver `docs/ESTADO.md`): el modo heredado del ajuste global
(incluido `unified`) funciona igual de bien para una cotización China, sólo
que no hay UI para elegirlo por cotización — decisión de alcance, no un
pendiente.

- `QuoteVehiclePostButton` abre el `Drawer` **"Catálogo"** (`CatalogTab`) en

vez del de scraping Copart: título de la cotización + buscador

(`ListSearch`) + `CatalogPickerList` (paginado server-side, con categorías)

- maestro-detalle (`CatalogDetailBody`); si el usuario puede gestionar el

catálogo (admin/owner), hay botón "+" para crear un ítem

(`CatalogVehicleModal`) y botón editar sobre el vehículo seleccionado.

- Campo "Compra en china" (`negotiated_price`) espejo del MSRP: al editarlo

se desvincula del MSRP (banner naranja "Ahora se usa el precio de compra

en China…" con link "Volver a usar MSRP").

- Campos específicos: Documentos de exportación, Transferencia a China (base

= compra + docs export), Grúa/Transporte/Comisión logística/Documentos de

ingreso, Póliza (USD).

- No tiene "Garantía de participación" ni "Cuenta especial" (exclusivos

USA).

- Modales de ayuda propios: `ChinaTransportModal`, `ChinaCommissionModal`

(valores de referencia China); reutiliza `TaxModal` de USA para impuestos.

- Vista previa usa `ChinaQuoteExportCard` en vez de `QuoteExportCard`.

### Página: editor de imagen compartible (`/compartir/[quoteId]`)

**Ruta**: `src/app/(editor)/compartir/[quoteId]/page.tsx` (layout de grupo

`(editor)` separado del dashboard). Query: `getQuoteForShare(quoteId)` +

`getQuoteDisplaySettings` + `getLiveMode`. Página linkeable independiente

del `ShareModal` — abre directo la cotización por id. Renderiza

`QuoteShareEditor` (puente cliente hacia `ShareEditor` de la feature

`share`, inyectándole la tarjeta de export resuelta por

`resolveExportTemplate(import_source)` — es el único punto que decide QUÉ

TARJETA se usa entre los tres orígenes, pero no el único que ramifica por

origen: `cotizaciones/lib/export-data.ts` (`buildAccordionExportData`) elige el

builder de DATOS). No documentado en detalle por ser territorio de la feature

`share` (fuera de alcance de este pase).

### Variantes / resumen por origen

| Aspecto | USA | China | Oficina |

|---|---|---|---|

| Selector tipo de cambio en header | Sí (Oficial/Paralelo) | No | Sí, pero **solo presentación** (ver README de cotizaciones) |

| Origen del vehículo | Scraping Copart / vinculación a `vehiculos` | Catálogo interno China (CRUD propio) | Catálogo Oficina (`OfficeVehiclePicker`) |

| Drawer de "vehículo" | `VehicleTab` (búsqueda+scrape+detalle) | `CatalogTab` (buscador+picker+CRUD) | `OfficeVehiclePicker` (buscador) |

| Campos únicos | Cuenta especial USA, Garantía de participación, Invoice (preventa/final) | Compra en China (desvinculable del MSRP), Documentos de exportación/ingreso | Precio acordado, Descuento |

| Modales de ayuda | Transporte, FOB, Impuestos | Transporte China, Comisión China, Impuestos (compartido) | Ninguno |

| Acción de guardado | `saveQuote` | `saveChinaQuote` | `saveOfficeQuote` |

| Tarjeta exportable | `QuoteExportCard` | `ChinaQuoteExportCard` | `OfficeQuoteExportCard` |

| Snapshot de constantes | `constants_snapshot` | `china_snapshot` | Ninguno (columnas planas) |

---

## UI aparentemente sin conexión a datos (flags)

- **`/vehiculos/nuevo`** (botón en `EmptyState` de `src/app/(dashboard)/vehiculos/page.tsx`): no existe la ruta destino. Enlace muerto.

- Todo lo demás revisado en este pase llama a una action/query nombrable

(ver arriba); no se detectaron otros botones/controles sin handler.

---

## Notas de responsividad observadas

- Grids de listado: `vehiculos` 1/2/3 columnas (`sm:`/`lg:`); `leads` y

`cotizaciones` son listas de una columna con `Card`s que cambian de

columna a fila (`sm:flex-row`) en vez de grid multi-columna.

Detalle (`vehiculos/[id]`, `leads/[id]`): `grid lg:grid-cols-3` (1

columna en mobile/tablet, 2/3 + 1/3 desde `lg`).

Wizards de cotización: `grid xl:grid-cols-2` (una columna hasta `xl`,

con el total del wizard USA moviéndose de "pegado abajo en la columna

izquierda" (`hidden xl:block`) a una fila propia al final en mobile

(`xl:hidden`).

- Formularios (`VehicleFormCards`, `LeadForm`): `sm:grid-cols-2`, una sola

columna en mobile.

---

# Frontend map — resto de features, UI compartida, chrome y rutas sueltas

Continuación del documento anterior. Cubre las 10 features restantes

(`oportunidades`, `configuracion`, `dashboard`, `usuarios`, `notificaciones`,

`agenda`, `perfil`, `live`, `auth`, `share`), el inventario completo de

`src/components/ui`, el chrome de `src/components/layout`, y las rutas sueltas

de `src/app` no atadas a una feature de dominio. Mismo alcance: solo UI y su

conexión de superficie a actions/queries — nada de Supabase/RLS.

---

## oportunidades

### Página: embudo kanban (`/oportunidades`)

**Ruta**: `src/app/(dashboard)/oportunidades/page.tsx`. `requireProfile()` +

`getPerspective()` → `getPipelines(profile.id)`. Si no hay ningún pipeline:

`PageHeader` + `EmptyState` "Sin embudos" (el shell se monta igual, vacío, para

que el botón "Configurar" siga disponible y se pueda crear el primer embudo

sin recargar). Si hay pipelines: `getPipelineBoardData(selectedPipelineId)`

trae etapas + transiciones + oportunidades del embudo activo (`?pipeline=` en

la URL, o el `is_default`/primero si no viene el parámetro).

**`PipelineSelectorAndConfig`** (`pipeline-shell.tsx`): fila de pills (una por

pipeline, la activa en copper sólido, ⭐ si es la default) + botón "Configurar"

a la derecha (abre `PipelineConfig`). Debajo, el board o dos estados vacíos

con borde punteado ("Este embudo no tiene etapas" / "No hay oportunidades en

este embudo").

**`OpportunitiesBoard`** — kanban con **drag & drop nativo** (HTML5

`draggable`, sin librería): columnas de ancho fijo (`w-64`) en fila con scroll

horizontal, una por etapa, con contador de tarjetas y badges "Ganada"/"Perdida"

si `stage.is_won`/`is_lost`. Cada tarjeta es mínima: nombre del lead + `#seq` +

teléfono si `leads_safe` lo expone + `title` si existe; clic (o Enter/Espacio)

abre `LeadQuickDrawer` (compartido con `leads`) cargando el lead completo

on-demand (`fetchLeadFull`/`fetchLeadTags`, no viene precargado en el board).

Soltar una tarjeta en otra columna valida `isDropAllowed` (transiciones vacías

= movimiento libre; si hay transiciones definidas, solo los pares explícitos)

y llama `onChangeStage`; hay un espejo optimista local (`opps` state) que se

revierte si la action falla, para que el drag se sienta inmediato pese a que

dos `router.refresh()` consecutivos puedan coalescerse.

**`PipelineConfig`** — `Drawer size="xl"`, 3 tabs internas (botones con

`border-b-2`, no `DetailTabs`): **Etapas** (`StagesTab`: lista con reorder

arriba/abajo + alta/edición vía `StageForm`), **Transiciones**

(`TransitionsTab`: toggle "libre" vs. matriz de pares `from→to` permitidos), y

**Embudos** (`PipelinesTab`: CRUD de pipelines + marcar default). El drawer es

dueño de todo el estado (mirrors locales de pipelines/stages/transitions que se

re-sincronizan cuando llegan props frescas tras `router.refresh()`); las 3 tabs

son de solo presentación.

Acciones invocadas: `changeOpportunityStage`, `createPipeline`/

`updatePipeline`/`deletePipeline`, `createStage`/`updateStage`/`deleteStage`,

`setTransition`/`clearTransitions`.

### Variantes

No hay bifurcación de flujo — un único board reutilizado para cualquier

pipeline del usuario. El único otro punto de entrada a una tarjeta de

oportunidad vive en `leads/[id]` (tab "Oportunidades", `OpportunitiesPanel`),

que no reutiliza este componente sino que reimplementa una lista de

oportunidades con su propia UI (ver sección `leads` del documento anterior);

es duplicación conocida entre features, no una variante intencional.

⚠️ `opportunities-board/follow-up-form.tsx` y `opportunities-board/

vehicle-linker.tsx` (según el README de la feature) están **sin consumidor**

desde que la tarjeta del board se simplificó — UI muerta, no importada desde

ningún lado activo.

---

## configuracion

No tiene ruta propia bajo `src/app/` — vive embebida dentro de

`dashboard` (vista admin/owner), detrás de un `Modal`. La documento aparte por

ser una feature de dominio propia con sus propias `actions/`.

### Punto de entrada: `ConfiguracionModal` (dentro de `AdminDashboard`)

`admin-view.tsx` monta, en la columna derecha del dashboard de admin: `Card`

con `DollarInputs` (atajo rápido de tipo de cambio oficial/paralelo, fuera del

modal), `Card` con `StateDistribution` (barras de inventario), y `Card` con

`ConfiguracionModal` — un botón "Ver configuración completa" que abre

`ConfiguracionPanel` dentro de un `Modal size="full"`.

**`ConfiguracionPanel`** (Server Component, `getConfiguracionPanelData()` en

un solo `Promise.all`): secciones apiladas —

1. **Cotizador** — solo un aviso (`Card`) explicando que los valores del

cotizador se editan desde el propio cotizador (⚙ en cada `XCell`), con link

"Ir al cotizador".

2. **Flujos de estado** (solo `owner`) — `StatesManager` para estados y

transiciones de vehículo (crear estado + agregar/quitar transiciones entre

pares).

3. **Acceso** (solo `owner`) — `RegistrationToggle`: abre/cierra el registro

de nuevas cuentas (`app_settings.registration_open`).

4. **Links de ayuda** — `HelpLinksManager`: CRUD de los `help_links` globales

(los que ve todo el equipo; distinto del `HelpDrawer` del topbar, que

además mezcla los personales del usuario — ver sección de layout).

**`PortsMap`** (widget aparte, no dentro del modal — vive directo en la

columna izquierda de `AdminDashboard`, ocupando 2/3 del ancho): mapa

interactivo con `maplibre-gl` + `terra-draw` (dibujar polígonos de zona de

puerto), lista de puertos con color (`ColorPicker`), alta/edición en `Modal`,

toggle de disponibilidad, eliminar. Es un solo archivo grande sin dividir (un

concern cohesivo: "mapa + CRUD de puertos").

Cada manager de `ConfiguracionPanel` sigue el patrón: llama a su action, si

hay error lo muestra inline, si no `router.refresh()`. Ninguna de estas

actions usa `revalidatePath` (a diferencia de `oportunidades`/`leads`) excepto

`port-actions.ts`, que revalida `/configuracion` y `/dashboard` — la primera

ruta no existe hoy (heredado de un momento en que esta feature pudo tener

página propia).

Acciones invocadas: `updateDollarRates`, `updateQuoteSetting`, `createState`,

`addTransition`/`removeTransition`, `updateRegistrationOpen`,

`createGlobalHelpLink`/`updateGlobalHelpLink`/`deleteGlobalHelpLink`,

`createPort`/`updatePort`/`deletePort`/`togglePortAvailability`.

### Variantes

Solo por rol: el bloque "Flujos de estado" y "Acceso" están condicionados a

`role === 'owner'` (un admin ve el resto del panel pero no esas dos

secciones). `PortsMap`/`DollarInputs`/`ConfiguracionModal` solo se montan en

`admin-view.tsx` — la vista de `owner` (`owner-view.tsx`) no los incluye

(muestra vehículos recientes + inventario en su lugar, ver `dashboard`).

---

## dashboard

### Página: inicio (`/dashboard`)

**Ruta**: `src/app/(dashboard)/dashboard/page.tsx`. `requireProfile()` +

`getPerspective()`. `PageHeader` con saludo ("Hola, {nombre} 👋") →

`DashboardStats` (Server Component propio, 4 tarjetas comunes a toda

perspectiva: Vehículos / Leads / Subastas / Sin leer, cada una un `Link`

clicable con ícono + valor grande + label, `grid-cols-2` en mobile →

`lg:grid-cols-4`) → un `card p-6` que renderiza **una de 3 vistas** según

`role` (nunca dos a la vez).

**`AdvisorDashboard`** (`dashboard/views/advisor-view.tsx`) — hoy es solo

`getAdvisorReminders(profile.id, status)` → `AdvisorReminders` (recordatorios

de agenda + seguimientos, filtrados por `?estado=`). **Ya no reutiliza**

`getLeadsList`/`LeadsListClient`/`PaginationBar` de `leads`, como decía esta

nota antes.

**`AdminDashboard`** — `grid lg:grid-cols-3`: `PortsMap` (2/3, ver

`configuracion`) + columna derecha con `DollarInputs`, `StateDistribution`

("Inventario por estado": barras horizontales con color por estado, ancho

proporcional al total) y `ConfiguracionModal`.

**`OwnerDashboard`** — `grid lg:grid-cols-3`: `RecentVehiclesCard` (2/3,

presentacional puro — últimos vehículos con su estado) + `StateDistribution`

(1/3).

### Componentes de apoyo

`DashboardStats` y `StateDistribution` son los únicos Server Components async

con query propia reutilizados por más de una vista (`StateDistribution` la

usan tanto `AdminDashboard` como `OwnerDashboard`).

Acciones/queries de superficie: `getDashboardStatsData`,

`getVehicleCountsByState`, `getAdminDashboardData`, `getOwnerDashboardData`,

`getLeadsList` (de `leads`). Sin mutaciones propias — todo lo interactivo que

renderiza (`DollarInputs`, `ConfiguracionModal`, `PortsMap`, `NewLeadButton`)

trae sus acciones de otra feature.

---

## usuarios

### Página: gestión de equipo (`/usuarios`)

**Ruta**: `src/app/(dashboard)/usuarios/page.tsx`. `requireRole('admin',

'owner')`+`getPerspective()`→`getUsuariosData()`(todos los`profiles` +

`importer_profile_id`). `canManage` = solo `owner`; un `admin` ve la lista

pero con controles limitados.

**Listado**: `space-y-3` de `UserRow` — no hay grid ni cards clicables como en

`vehiculos`/`leads`, cada fila ya muestra todo su contenido inline (avatar con

iniciales, nombre + badge "(tú)"/"Bloqueado", email, selector `<select>` de

rol — deshabilitado si `!canManage`, `busy`, o es uno mismo — y botón

Bloquear/Desbloquear, que en modo bloqueo pide motivo opcional vía

`usePrompt`). Sin drawer/modal de detalle: la fila ES el detalle completo.

**`AdvisorReassignPanel`** (solo si `canManage`, sección aparte debajo del

listado): dos formularios en cards separadas — "El Importador (perfil

receptor)" (selector + guardar, define a quién van los leads de un asesor dado

de baja sin destino explícito) y "Dar de baja / Reasignar asesor" (selector de

asesor saliente + destino opcional, botón rojo "Reasignar y dar de baja" que

muestra el conteo de leads transferidos al terminar).

Acciones invocadas: `setUserRole`, `setUserBlocked`, `reassignAdvisor`,

`setImporterProfile`.

### Variantes

Por rol: `admin` ve la página pero `canManage` es `false` — aun así puede

bloquear/desbloquear y reasignar (`canManage || isAdmin` en el prop que recibe

`UserRow`), pero no cambiar roles ni ver el panel de reasignación (ese sí

exige `isOwner` estricto). Un `owner` no puede cambiarse el rol a sí mismo

(`isSelf` deshabilita el `<select>` sin importar `canManage`).

---

## notificaciones

### Estado compartido: `NotificationsProvider`

Montado en `src/app/(dashboard)/layout.tsx`, envuelve todo el árbol

(`Sidebar` + `TopbarApp` + `children`). Llama `useNotificationsBell(userId)`

**una sola vez** para toda la app y expone `{ items, unread, markAll, markOne

}` por contexto — así la campanita del topbar, el badge de conteo en el

sidebar (junto al ítem "Notificaciones") y el listado de la página comparten

un único fetch inicial y un único canal Realtime; marcar leída en cualquiera

se refleja al instante en los otros dos sin recargar.

### `NotificationsBell` (topbar)

Botón campana con badge numérico (9+ si excede) → dropdown `absolute` (ancho

fijo `w-80`, `useClickOutside` para cerrar): cabecera con toggle de push

(ícono campana activa/inactiva, oculto si el navegador no soporta push salvo

que haya error — entonces se muestra deshabilitado con el motivo en `title`) +

"Marcar todo"; lista de hasta 15 notificaciones (punto de color si no leída,

tipo + título + cuerpo `line-clamp-2` + tiempo relativo, clic marca leída);

footer "Ver todas" → `/notificaciones`.

### Página: listado (`/notificaciones`)

**Ruta**: `src/app/(dashboard)/notificaciones/page.tsx`. `getNotificationsList

(from, to)`(paginado server-side,`PAGE_SIZE = 20`). `NotificationList`:

lista de `<li>` (no cards en grid) — no leídas resaltadas (borde/fondo copper),

punto indicador, botón "Marcar como leída" por ítem si no leída, botón

"Marcar todas" arriba a la derecha si hay alguna sin leer. Cada ítem es un

`Link` si `ref_table` resuelve a una ruta conocida (`vehicles`→

`/vehiculos/{id}`, `leads`→`/leads/{id}`, `events`→`/agenda`), si no es un

`<div>` no clicable. Marcar leído pasa **por el contexto** (`markOne`/

`markAll` de `useNotificationsContext`, no llama a las actions directamente) y

luego `router.refresh()` para refrescar esta lista paginada server-side.

⚠️ El contador `unread` de la campanita/badge se deriva de las últimas 15

filas (`BELL_LIMIT`), no de un `count` real — con más de 15 no leídas el

badge se queda corto (documentado como limitación conocida, no bug de UI).

Acciones invocadas: `markRead`, `markAllRead`.

### Variantes

Ninguna por rol — todo usuario ve sus propias notificaciones igual. La única

bifurcación es el estado del navegador respecto a push (soportado/denegado/

no soportado), que solo cambia el toggle de la campanita.

---

## agenda

### Página: calendario de eventos (`/agenda`)

**Ruta**: `src/app/(dashboard)/agenda/page.tsx`. `requireProfile()` →

`getAgendaData(from, to)` (asesores activos + próximos 50 eventos no

cancelados + pasados/cancelados paginados, `PAGE_SIZE = 20`).

`PageHeader` → `NewEventForm` (formulario/modal de alta siempre visible,

título + fechas + lugar + descripción + visibilidad — privado/todos/

seleccionados, con checklist de asesores si es "seleccionados") →

`AgendaTabs` (`SegmentedControl` sobre `?tab=`, dos pestañas: **Próximos** /

**Pasados · cerrados** — deliberadamente en la URL y no en estado local,

porque la paginación de "pasados" navega por `searchParams` y un tab con

estado interno se reiniciaría en cada página) → lista de `EventCard` (mínimo:

nombre + fecha de inicio, clicable) vía `AgendaListClient`.

**`AgendaListClient`** — mismo patrón "selected state + único drawer fuera del

map" que `vehiculos`/`leads`/`cotizaciones`, pero guardando el **id** del

evento (no la fila), para que el drawer se re-derive de las props frescas tras

`router.refresh()` — si el evento sale de la pestaña activa (p. ej. se

cancela y pasa a "pasados"), `find` devuelve `undefined` y el drawer se cierra

solo.

**`EventQuickDrawer`** → `EventQuickDrawerBody`: badges de estado

(Pendiente/Completado/Cancelado) + visibilidad (Privado/Todos/Seleccionados),

rango de fechas, lugar, descripción en bloque, y `EventActions` (botones

completar/cancelar/reabrir con label, vía `setEventStatus`).

Acciones invocadas: `createEvent`, `setEventStatus`. `updateEventRecipients`

existe en `actions.ts` pero **no tiene consumidor en la UI actual** — flag de

UI potencialmente incompleta (falta un punto para editar destinatarios de un

evento ya creado).

⚠️ Rarezas heredadas de la query (documentadas en el README, visibles desde

la UI): un evento futuro **cancelado** aparece en "Pasados", uno futuro

**completado** sigue en "Próximos", y "Próximos" tiene un límite fijo de 50

sin paginación ni aviso en pantalla.

### Variantes

Ninguna por rol a nivel de UI — la visibilidad del evento (`private`/

`public`/`selected`) es un dato del evento, no del usuario que lo ve; el

filtrado de qué eventos llegan a `getAgendaData` ocurre en la query/RLS, no en

componentes.

---

## perfil

### Página: perfil propio (`/perfil`)

**Ruta**: `src/app/(dashboard)/perfil/page.tsx` — página gruesa, no delgada:

define inline sus propios `SectionCard`/`InfoRow`/`SocialLink` y arma todo el

bloque de resumen de cuenta de solo lectura directamente en el archivo de

ruta (no delegado a `features/perfil/components/`).

**Layout**: `grid lg:grid-cols-3` — columna izquierda (2/3): `SectionCard` con

`ProfilePersonalForm` (avatar con recorte/resize a webp, nombre, teléfono con

`CountryDialCodeSelect`, handle, bio, dirección) y `SectionCard` con grilla de

`SocialLink`s (los que tengan valor, ícono de red + `ExternalLink`) +

`ProfileSocialForm` (7 inputs: sitio web + 6 redes). Columna derecha (1/3):

`SectionCard` con resumen — avatar/nombre/`RoleBadge`/handle/bio, luego

`InfoRow`s (correo, teléfono, ubicación, sitio web, estado activo/inactivo con

punto de color, miembro desde, ID de cuenta truncado).

Debajo del grid, sección aparte "Mis etiquetas": `Card` con `MyTagsManager`

(CRUD completo — crear/editar/eliminar con modales, usa `ColorPicker`/

`TagPill`), etiquetas personales usadas para clasificar leads (no las ve nadie

más).

Acciones invocadas: `updateProfile`, `updateSocial`, `createMyTag`/

`updateMyTag`/`deleteMyTag`.

### Variantes

Ninguna — página única sin bifurcación por rol (todo usuario edita su propio

perfil igual, sin importar si es advisor/admin/owner).

---

## live

**No es una feature de dominio con página propia** — es una capa de

presentación transversal que se activa desde el menú de perfil del topbar

(`LiveToggle`, dentro del dropdown del avatar, ver sección `layout`) y afecta

cómo se ve el resto de la app mientras está activa.

### Activación y efectos visuales

`LiveToggle` llama `setLiveMode(!live)` (cookie) + `router.refresh()`, que

vuelve a ejecutar `src/app/(dashboard)/layout.tsx` server-side. Si `live` es

`true`, el layout monta: `LiveParticles` (fondo decorativo, CSS puro),

`div.live-frame` (marco visual superpuesto), clase `live-cursor` en el

contenedor raíz, y `LiveCameraOverlay`.

**`LiveCameraOverlay`** — widget flotante **arrastrable** (posición persistida

en el store, `GripHorizontal` como asa): preview de video de la cámara

seleccionada, medidor de audio en vivo (VU-meter vía `AudioContext`), selects

de dispositivo de cámara/micrófono, botones mute/unmute y activar/detener

cámara. Debajo, `LiveMarketing` — tarjeta de datos de contacto del asesor

(teléfono, redes) armada inline desde el `Profile` en el layout. Gate

client-only vía `useSyncExternalStore` (evita mismatch SSR al acceder a

`navigator.mediaDevices`).

`useLive()` es el único punto de lectura del resto de la app: un booleano de

contexto sin datos adicionales. Lo consumen (solo lectura, sin modificar esas

features) `vehiculos` y `cotizaciones` para **ocultar montos/moneda exactos**

mientras se transmite — ninguna vista de este documento anterior lo

redocumenta, pero es la razón detrás del comportamiento "modo live oculta

cifras" mencionado ahí.

### Variantes

Un único modo booleano (activo/inactivo), sin variantes de rol — cualquier

usuario puede activarlo. No hay "vista de espectador" separada: el modo Live

transforma la propia sesión del asesor que transmite, no genera una URL

pública distinta.

---

## auth

No tiene página de dominio dentro de `(dashboard)` — es el gate que antecede

a todo lo demás. Documentado aquí por completitud de rutas.

### `/auth/login` (grupo `(auth)`)

**Ruta**: `src/app/(auth)/auth/login/page.tsx`. Si ya hay sesión, redirige a

`/dashboard` antes de renderizar nada. Si no, arma `registrationOpen` vía RPC

y renderiza: fondo con dos blobs de gradiente decorativos, `ThemeToggle` fijo

arriba a la derecha, tarjeta centrada (`Logo` + `AdvisorLoginForm`).

**`AdvisorLoginForm`** (`panel-form.tsx`) — login por email/contraseña

(`signInWithPassword`) o botón "Continuar con Google"

(`signInWithOAuth`), con aviso si `registrationOpen` es `false` (registro de

cuentas nuevas cerrado).

### `/bloqueado`

**Ruta**: `src/app/bloqueado/page.tsx`. Card centrada, ícono `ShieldAlert`,

mensaje "Cuenta bloqueada", botón "Cerrar sesión" (form POST a

`/auth/signout`). Destino de `requireProfile()` cuando `profile.is_blocked`.

### Rutas API de auth (sin UI)

- `src/app/auth/callback/route.ts` — intercambia el `code` de OAuth/magic link

por sesión (`exchangeCodeForSession`), redirige a `next` o `/dashboard`.

- `src/app/auth/signout/route.ts` — `signOut()` + redirect a `/auth/login`.

### Variantes

El único condicional visible es `registrationOpen` (oculta/deshabilita el

flujo de alta de cuenta si el registro está cerrado). No hay variantes de rol

en el login — el rol se resuelve después de autenticar.

---

## share

Dos puntos de entrada de UI, sin ruta de listado propia (siempre se abre

desde `vehiculos`/`cotizaciones`).

### `ShareModal` (modal rápido)

Se abre desde `VehiclesListClient` (vehiculos) o el footer del

`QuoteQuickDrawer` (cotizaciones), recibiendo `quote`, `exportData` y

`exportTemplate` (el componente de tarjeta concreto — `QuoteExportCard` o

`ChinaQuoteExportCard` — inyectado por quien abre el modal, nunca decidido

aquí). `Modal noPadding` con 2 tabs propias (no `DetailTabs`): **Imagen**

(default) / **Texto**.

- **Tab Imagen**: `ImageModeSwitcher` (cotización/fotos) → **modo

cotización**: renderiza `ExportTemplate` off-screen para poder copiar/

descargar como PNG (`html-to-image`); **modo fotos**: grid de las hasta 5

fotos del vehículo con botón copiar por foto. Debajo de ambos modos, botón

fijo "Abrir editor de imagen" → `/compartir/{quoteId}` (no arrastra estado

del modal, la página abre la cotización limpia por su id).

- **Tab Texto**: texto base (editable) por zona horaria (Bolivia/yard) o

generado por IA por red social (`generateFor` → `/api/share/generate`),

reescritura libre por instrucción (`runAi` → `/api/share/rewrite`), copiar o

compartir directo a la red (`buildShareUrl`, abre `window.open` o copia si

la red no soporta deep link).

### Editor de lienzo (`/compartir/[quoteId]`)

**Ruta**: `src/app/(editor)/compartir/[quoteId]/page.tsx`, layout `(editor)`

propio sin sidebar/topbar (solo `requireProfile()`). Trae `getQuoteForShare`

- `getQuoteDisplaySettings` + `getLiveMode`, arma `exportData` vía

`buildAccordionExportData` y renderiza `QuoteShareEditor` → `ShareEditor`

(raíz cliente, dueña de todo el estado: documento + historial de undo/redo,

selección, tab activa, hoja móvil).

**Layout responsive decidido en JS** (`use-media-query.ts`, no clases CSS):

en `lg`+, tres columnas — riel "Añadir" (`AddPanel`: texto/subasta/logo/

tarjeta de cotización/forma/foto) + lienzo central (`EditorCanvas`, Konva

`Stage`, cargado con `ssr:false`) + panel derecho con tabs `Inspector`

(propiedades del nodo seleccionado) / `Documento` (formato, fondo, efectos,

plantilla, JSON crudo copiable/pegable) / `Capas` (orden z). Por debajo de

`lg`, el lienzo ocupa toda la pantalla y los 3 paneles bajan a

`editor-mobile-sheet.tsx` (hoja inferior plegable) — solo se monta el árbol

que corresponde al breakpoint activo, nunca los dos.

Cada tipo de nodo (`PhotoCanvasNode`, `TextCanvasNode`, `ShapeCanvasNode`,

`QuoteCardCanvasNode`, `LogoCanvasNode`) es un componente Konva propio;

`QuoteCardCanvasNode` resuelve el origen en runtime por `import_source`,

nunca se guarda en el documento qué tarjeta usar. Las fotos remotas pasan

siempre por el proxy `/api/share/image` antes de entrar al lienzo (evita que

Konva tiña el stage por CORS y rompa el export a PNG).

### `QuoteAppraisalButton`/`QuoteAppraisalCard`

Botón que abre en `Modal` una tarjeta de desglose/tasación de la cotización —

independiente del flujo de compartir, se usa desde el footer del

`QuoteQuickDrawer` (documentado en la sección `cotizaciones` del bloque

anterior, componente propio de esta feature).

### Rutas API (sin UI propia, consumidas por `ShareModal`/editor)

- `POST /api/share/generate` — genera el texto por red social (IA).

- `POST /api/share/rewrite` — reescribe el texto con una instrucción libre.

- `GET /api/share/image` — proxy same-origin de imágenes remotas (anti-CORS +

anti-SSRF, filtra rangos de IP privados). Las 3 rutas exigen sesión.

### Variantes

**Modal vs. editor** es la bifurcación central: el modal es rápido/no

editable (solo elige modo y exporta tal cual), el editor es de composición

libre (mover/escribir/recomponer cualquier elemento). No comparten estado —

solo el modal enlaza al editor. Dentro del editor, la única variante de

datos es el **origen** (`usa`/`china`/`office`) en

`QuoteCardCanvasNode`/`resolveExportTemplate` (mismo criterio que en

`cotizaciones`).

---

## UI compartida — `src/components/ui`

Inventario completo. Los ya descritos en el bloque vehiculos/leads/

cotizaciones (`PageHeader`, `EmptyState`, `Card`, `BackLink`, `FilterBar`,

`PaginationBar`, `ListSearch`, `SimplePagination`, `Modal`, `Drawer`,

`DetailTabs`, `AccordionSection`, `SegmentedControl`, `TagPill`, `ColorPicker`,

`PhotoSwipeViewer`, `StatePill`, `LeadTypeBadge`, `use-confirm`) no se

redescriben — solo se anota qué feature nueva los reutiliza.

- **`ui.tsx`** (barrel de primitivos sin archivo propio): `Card` (contenedor

`.card` genérico), `PageHeader`, `StatePill`, `LeadTypeBadge`, `RoleBadge`

(badge de rol owner/admin/advisor con color fijo por rol — nuevo: usado en

`perfil` y `usuarios`/`agenda` vía `roleLabel`), `EmptyState`, `Stat`

(tarjeta de métrica simple: label + valor grande + hint opcional, no vista

en el bloque anterior — candidata para dashboards numéricos), `BackLink`,

`Field` (wrapper de label + control + hint + botón de info opcional vía

`InfoButton`).

- **`modal.tsx`** (`Modal`) — tamaños `sm|md|lg|xl|2xl|full` (`full` fuerza

altura completa; el resto crece con el contenido) + `maxWidth` custom que

sobreescribe el preset (usado por `ShareModal`, ancho fijo

`max-w-[996.5px]`). Pila de modales abiertos: Escape solo cierra el que está

más arriba si hay varios anidados (ej. vista previa de cotización dentro del

wizard). Usado también por `configuracion` (`ConfiguracionModal size="full"`,

`HelpLinkFormModal`), `agenda` (`NewEventForm`), `oportunidades` (implícito

vía formularios de pipeline).

- **`drawer.tsx`** (`Drawer`) — lados `left|right|top|bottom`, tamaños

`sm|md|lg|xl|2xl`, `footer` sticky opcional. Usado además por

`oportunidades` (`PipelineConfig size="xl"`), `agenda`

(`EventQuickDrawer`), y el `HelpDrawer` del topbar.

- **`search-combobox.tsx`** (`SearchCombobox<T>`) — combobox genérico con

buscador; base de `VehicleCombobox` (vehiculos) y `LeadCombobox` (leads),

ambos shims tipados sobre este componente genérico.

- **`date-time-picker.tsx`** (`DateTimePicker`) — selector de fecha+hora;

usado en `VehicleAuctionCard` (vehiculos) y `NewEventForm` (agenda, rango de

fechas del evento).

- **`color-picker.tsx`** (`ColorPicker`, + `TAG_PRESET_COLORS`) — selector de

color con paleta preset; usado en `PortsMap` (configuracion, color de

puerto), `MyTagsManager` (perfil), `LeadTagsPanel` (leads), y

`pipeline-config/stage-form.tsx` (color de etapa).

- **`segmented-control.tsx`** (`SegmentedControl`) — control de 2-3 opciones

tipo toggle-pills; usado también por `HelpDrawer` (vista Links/Personalizar)

y `AgendaTabs` (Próximos/Pasados, atado a `?tab=` en vez de estado local).

- **`filter-bar.tsx`** (`FilterBar`) — usado además por `actividad`

(buscador simple sin filtros extra) y por el drawer de lead. `/leads` ya no

lo usa: su panel es `FilterShell` (`ui/filters/`).

- **`table.tsx`** (`TableContainer`, `Table`, `TableHeader`/`TableBody`/

`TableHeadRow`/`TableRow`/`TableHead`/`TableCell`, más un genérico

`DataTable<T>` con `Column<T>[]`) — primitivo de tabla no visto en el bloque

anterior (esas 3 features usan cards/listas, no tablas). Único consumidor

detectado: `/actividad` (tabla de auditoría, ver más abajo).

- **`switch.tsx`** (`Switch`) — toggle on/off; usado por

`RegistrationToggle` (configuracion).

- **`country-dial-code-select.tsx`** (`CountryDialCodeSelect`,

`parseDialCode`) — selector de código de país para teléfonos; usado en

`ProfilePersonalForm` (perfil) y `ContactFields` (leads, ya documentado en

el bloque anterior sin nombrar el componente).

- **`use-reorderable-list.ts`** (`useReorderableList<T>`) — hook para

reordenar listas (usado en managers con drag/reorder, ej. galería de fotos

del vehículo).

- **`logo.tsx`** (`Logo`) — isotipo/wordmark, usado en `/auth/login` y en el

sidebar/topbar (vía `<Image>` directo, no este componente, en esos dos

casos).

---

## Chrome de la app — `src/components/layout`

Todo lo de aquí se monta una sola vez en `src/app/(dashboard)/layout.tsx`

(Server Component): `requireProfile()` + `getPerspective()` + `getLiveMode()`

- `getHelpLinks()`, envuelto en `LiveProvider` → `NotificationsProvider` →

`{ Sidebar, TopbarApp, children }` (+ overlays de live si `live` es `true`).

### `Sidebar` (desktop, `lg:flex`, oculto en mobile)

Columna fija `sticky top-0 h-screen`, ancho `w-64` expandido / `w-20`

colapsado (`useSidebarCollapsed`, persistido — el toggle vive en `TopbarApp`,

no en el propio sidebar). Estructura: logo (dos variantes de imagen,

light/dark vía `dark:hidden`/`dark:block`, y una tercera variante comprimida

solo-isotipo cuando está colapsado) → `PerspectiveSwitcher` (oculto si el rol

solo tiene una perspectiva posible) → botón "Nueva cotización" fijo →

secciones de navegación (`visibleNav(perspective)` o `liveNav()` si `live` es

`true` — el modo live cambia qué ítems aparecen) → footer con avatar+nombre+

rol del usuario.

Cada ítem de nav resalta si `pathname` coincide (o es prefijo de ruta hija);

el de "Notificaciones" lleva badge con `unread` (compartido vía

`useNotificationsContext`, mismo estado que la campanita del topbar). En modo

**colapsado**, cada ítem/control usa `CollapsedTooltip` — un tooltip que se

monta vía `createPortal` a `document.body` (no `absolute` dentro del `<nav>`

comprimido, para no forzar scroll horizontal) y se posiciona con

`getBoundingClientRect()` en hover/focus.

### `TopbarApp` (header sticky, todos los tamaños)

Header `h-16 sticky top-0`: botón hamburguesa (solo mobile, abre el drawer de

nav) + botón colapsar/expandir sidebar (solo desktop) a la izquierda;

`NotificationsBell` + menú de avatar a la derecha.

**Menú de avatar** (dropdown `absolute`, `useClickOutside`): cabecera con

nombre/email/rol, luego 3 controles antes sueltos en el topbar y ahora

agrupados aquí — **Tema** (`toggleTheme`, deja el menú abierto para ver el

cambio), **`LiveToggle`** (cierra el menú al activar/desactivar) y **Ayuda**

(abre `HelpDrawer`, cierra el menú) — y por último links "Mi perfil" y

"Cerrar sesión" (abre un modal de confirmación propio, `position: fixed`

`z-60`, con `<form action="/auth/signout" method="post">`).

**Drawer mobile** (`lg:hidden`, `mobileOpen`): panel lateral izquierdo

`w-72` con el mismo contenido de navegación que el sidebar desktop (logo,

`PerspectiveSwitcher`, botón nueva cotización, secciones, footer de usuario)

pero sin colapsar y sin tooltips — se cierra solo al cambiar de ruta

(`pathname` comparado durante el render, no en un efecto).

**`HelpDrawer`** (`src/components/layout/help-drawer/`) — controlado por

`TopbarApp` (estado de apertura vive ahí, no en el propio menú, porque el

menú se desmonta al cerrarse y se llevaría el drawer). `Drawer size="md"` con

`SegmentedControl` **Links / Personalizar**:

- **Links** — `HelpLinksList`: todos los links visibles (globales no

ocultados por el usuario + personales propios), ya mezclados/ordenados por

la query.

- **Personalizar** — `HelpManageSection`: dos listas separadas (globales, con

toggle mostrar/ocultar por usuario vía `setGlobalLinkHidden`; personales,

con editar/eliminar) + botón agregar (`HelpLinkFormModal`, modal de alta/

edición).

Acciones: `createMyHelpLink`/`updateMyHelpLink`/`deleteMyHelpLink`,

`setGlobalLinkHidden` (de `@/lib/layout/help-link-actions`, fuera de

`src/features/`).

### `UpdateBanner`

No forma parte del layout del dashboard — se monta en el layout raíz de la

app (fuera del árbol `(dashboard)`, para cubrir toda la aplicación incluida

`/auth/login`). Sin UI hasta que hay una versión nueva: registra el service

worker (`/sw.js`, gateado por `NEXT_PUBLIC_ENABLE_SW`), escucha

`updatefound`/`statechange` y además hace polling cada 5 min a

`/api/build-id` comparando contra el build id guardado en `localStorage`. Si

detecta una versión nueva, aparece un banner flotante fijo abajo-centro

("Actualización disponible" + botón "Actualizar") que fuerza `SKIP_WAITING`

en el SW en espera y recarga cuando el nuevo controller toma control.

### `perspective-switcher.tsx`, `theme-toggle.tsx`, `theme-provider.tsx`,

`info-button.tsx`

- **`PerspectiveSwitcher`** — botón único que cicla entre los roles

permitidos del usuario (`allowed`, ej. un `owner` viendo como `admin`);

invisible si solo hay una perspectiva posible. Icono `RefreshCw` girando

mientras `pending`. Acción: `setPerspective` (cookie, de

`@/lib/layout/perspective-actions`).

- **`ThemeToggle`**/**`ThemeProvider`** — claro/oscuro; el toggle standalone

solo se usa en `/auth/login` (fuera del dashboard, que lo tiene integrado en

el menú de avatar de `TopbarApp`).

- **`InfoButton`** — ícono `?` inline usado por `Field` (`ui.tsx`) para

mostrar ayuda contextual de un campo de formulario.

---

## Rutas sueltas sin feature de dominio propia

### `/actividad` — registro de auditoría

**Ruta**: `src/app/(dashboard)/actividad/page.tsx`. `requireRole('owner',

'admin')`. **Caso atípico en todo el proyecto**: la página consulta

`audit_logs` **directamente** con `createClient()` inline, sin pasar por una

`queries/` de ninguna feature — no hay `features/actividad/`. Rompe a

propósito (o por deuda) la regla dura de "ningún componente/página consulta

Supabase directamente" del `CLAUDE.md` raíz; sería candidato a extraerse a una

query si se retoca esta página.

`PageHeader` "Actividad" → `FilterBar` (buscador libre por actor/tabla/ID) →

`Table` (`TableContainer`/`Table`/`TableHeader`/`TableBody`, primitivo no

usado en ninguna otra parte de este documento): columnas Fecha / Actor / ID /

Detalle, donde "Detalle" resume el diff (`summarize()`: si es una fila

`*_updated` con `old_data`/`new_data`, lista las claves que cambiaron; si no,

busca una clave "identificable" tipo `name`/`lot`/`title`). Búsqueda con tope

`SEARCH_CAP = 500` (deshabilita paginación mientras hay texto, igual patrón

que `/cotizaciones`). `EmptyState` si no hay filas o si la query falla

(muestra el mensaje de error crudo de Postgres).

### `/dashboard/(actividad)` — nota de agrupación

`actividad` vive dentro del grupo de rutas `(dashboard)` (mismo layout/chrome

que el resto del panel) pero no aparece en ningún `README.md` de feature — es

la única página "huérfana" de dominio en todo `src/app/(dashboard)`.

### `/auth/login`, `/auth/callback`, `/auth/signout`, `/bloqueado`

Documentadas en la sección `auth` de arriba.

### `/compartir/[quoteId]`

Documentada en la sección `share` de arriba (layout `(editor)` aparte, sin

sidebar/topbar).

### API routes (`src/app/api/`) — sin UI, una línea cada una

- **`GET /api/build-id`** — devuelve el build id actual; lo consume

`UpdateBanner` para detectar despliegues nuevos.

- **`GET /api/sw`** — sirve el service worker en producción (rewrite de

`public/sw.js`).

- **`POST /api/push/subscribe`** — alta/baja de suscripción push

(`push_subscriptions`), consumida por `usePushSubscription`

(`NotificationsBell`).

- **`POST /api/push/webhook`** — recibe el Database Webhook de Supabase sobre

`INSERT` en `notifications` y despacha el push real vía `web-push`.

- **`POST /api/share/generate`**, **`POST /api/share/rewrite`**,

**`GET /api/share/image`** — documentadas en la sección `share`.

---

## UI aparentemente sin conexión a datos (flags — continuación)

- **`oportunidades/components/opportunities-board/follow-up-form.tsx`** y

**`vehicle-linker.tsx`** — sin consumidor desde que la tarjeta del board se

simplificó (según el propio README de la feature). Código muerto, no

importado.

- **`agenda/actions.ts` → `updateEventRecipients`** — action completa y

funcional sin ningún botón/UI que la invoque hoy.

- **`/actividad`** — no una UI sin conexión, sino la única página que

consulta Supabase directo en vez de pasar por `queries/`, violando la

convención documentada en el `CLAUDE.md` raíz.

- **`configuracion` → `port-actions.ts`** revalida `/configuracion` (ruta que

no existe como página propia) además de `/dashboard`, heredado de un diseño

anterior — no rompe nada (revalidar una ruta inexistente es un no-op) pero

es señal de código no actualizado tras el cambio de arquitectura.

- No se detectaron botones/links adicionales sin handler en el resto de lo

revisado en este pase.
