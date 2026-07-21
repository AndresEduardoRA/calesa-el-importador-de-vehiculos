# Leads

## Propósito

Gestión de clientes potenciales (leads): alta/edición, teléfonos, seguimientos
(follow-ups), etiquetas, vehículos de interés, oportunidades comerciales
asociadas, historial de cotizaciones, compartir un lead con otros asesores y
transferir su propiedad. Es el CRM central; se conecta con `vehiculos`,
`cotizaciones` y `oportunidades`.

## Estructura de carpetas

```
leads/
├── types.ts                         # ActionResult, LeadFollowUpPreview, LeadQuotePreview (preview = para el drawer del listado), OppWithPipelineStage, PipelineOption
├── actions.ts                       # todas las mutaciones ('use server'): createLead, updateLead, addFollowUp, createOpportunity, changeOpportunityState, tags, share/transfer, searchLeads…
├── queries/                         # lecturas server-only
│   ├── leads-list.ts                #   getLeadsList (paginado + filtros; batch-fetch de previews: follow-ups/quotes/tags/opps por lead)
│   ├── lead-detail.ts               #   getLeadDetail (lead + opps + interests + tags + leadPhones…; YA NO incluye follow-ups ni cotizaciones) → tipo LeadDetail
│   ├── lead-follow-ups.ts           #   getLeadFollowUps (paginado + búsqueda, para el tab "Actividad" del detalle)
│   ├── lead-quote-history.ts        #   getLeadQuoteHistory (paginado + búsqueda, para el tab "Cotizaciones" del detalle)
│   ├── lead-phones.ts               #   getLeadPhones (server-only)
│   ├── lead-phones.client.ts        #   fetchLeadPhones (mismo RPC vía cliente browser; fetch on-demand desde el drawer del listado)
│   └── lead-tags.ts                 #   getMyLeadTags, getLeadTagAssignments
├── lib/                             # follow-up-format.tsx (FOLLOW_UP_ICON), lead-origin.ts, leads-filters.ts, lead-draft.ts, gender-label.ts (puros)
├── stores/                          # lead-draft-store.ts (Zustand + persist en sessionStorage; borrador de crear)
└── components/
    ├── new-lead-button.tsx          # botón + Modal, alta (lead-form.tsx en modo create)
    ├── edit-lead-button.tsx         # botón + Modal, edición (lead-form.tsx en modo edit)
    ├── leads-list.tsx               # LeadsListClient: grid de cards + Drawer de vista rápida (ver abajo)
    ├── lead-form.tsx + lead-form/   # wizard de 2 pasos (entry delgado) + partes: use-lead-form (hook dueño del estado), contact-step, aux-phones, details-step, step-tabs, pill, types
    ├── lead-combobox.tsx            # LeadCombobox (buscar lead; usado también por cotizaciones)
    ├── lead-origin-badge.tsx · lead-tags-panel.tsx
    ├── lead-detail/                 # 7 componentes interactivos ('use client') + index.ts (barrel)
    │   ├── acquire-button · add-follow-up · edit-follow-up-button · portal-password
    │   ├── opportunities-panel · vehicle-interests-panel
    │   ├── share-manager · transfer-ownership-button
    └── lead-detail-sections/        # 7 piezas server de solo lectura + index.ts (barrel)
        ├── lead-contact-card        #   LeadContactCard — Card propia, siempre visible (nombre, badges, tags, teléfono, notas resumidas, último contacto)
        ├── lead-personal-data · lead-notes · lead-meta   # fragmentos SIN Card propia — pensados para ir dentro de AccordionSection
        ├── follow-ups-card          #   FollowUpsCard — renderer puro (sin paginación propia, ver Flujo de datos)
        ├── quote-history-card       #   QuoteHistoryCard — renderer puro (ídem)
        └── linked-vehicles-card
```

## Flujo de datos

Dos rutas bajo `src/app/(dashboard)/leads/`, ambas Server Components que
delegan en `queries/`. Alta y edición no son rutas propias: son modales
(`new-lead-button.tsx` / `edit-lead-button.tsx`) que envuelven `lead-form.tsx`.

- **`page.tsx`**: `getLeadsList({...})` (paginado + filtros de
  `lib/leads-filters.ts`) → `leads-list.tsx`. Además del listado paginado,
  `getLeadsList` hace batch-fetch de datos livianos por lead (tope 3 c/u):
  `followUpsByLead`, `quotesByLead`, más `oppCountMap` y `tagsByLead` — todo
  para alimentar el drawer de vista rápida sin requests extra al abrirlo. El
  botón "Nuevo lead" abre `new-lead-button.tsx`.
- **`[id]/page.tsx` (detalle)**: tres fetches en paralelo vía `Promise.all`:
  `getLeadDetail({...})` (lead + relaciones, sin follow-ups/cotizaciones),
  `getLeadFollowUps({ leadId, page: pageSeg, q: q_seg })` y
  `getLeadQuoteHistory({ leadId, page: pageCot, q: q_cot })` — estas dos
  paginadas independientemente vía `searchParams` (`q_seg`/`page_seg` y
  `q_cot`/`page_cot`), compuestas con `FilterBar`/`PaginationBar`
  (`src/components/ui`, que soportan `searchParam`/`pageParam` propios para
  convivir dos pares filtro+paginación en una misma ruta). El botón "Editar"
  (en el header sticky) abre `edit-lead-button.tsx`, reutilizando
  `lead`/`leadPhones` ya cargados por `getLeadDetail`.

`createLead` devuelve `{ ok, id }` en éxito (no hace `redirect` server-side):
`new-lead-button.tsx` pasa `onSuccess(id)` a `lead-form.tsx` para limpiar el
borrador, cerrar el modal, `toast.success` y `router.push(/leads/{id})`.
`updateLead` devuelve `{ ok }` — `edit-lead-button.tsx` pasa `onSuccess` para
cerrar el modal + `toast.success` + `router.refresh()` (mismo patrón dual que el
resto del proyecto). Los follow-ups y oportunidades del detalle se editan inline
sin salir de la página.

### Vista rápida en el listado (Drawer)

`leads-list.tsx` ya no es solo una tabla: cada lead es una card clicable que
abre un `Drawer` (`@/components/ui/drawer`, `side="right" size="md"`) con tres
secciones:

1. **Contacto** — datos del lead + `EditLeadButton`, que solo se renderiza una
   vez resuelto el fetch on-demand de teléfonos (ver abajo), para no perder los
   teléfonos adicionales reales al editar desde el drawer.
2. **Últimos seguimientos** — el botón **`AddFollowUp`** vive acá (crear un
   seguimiento sin salir del listado), seguido de los follow-ups de
   `followUpsByLead` (con `EditFollowUpButton` si corresponde permiso).
3. **Cotizaciones recientes** — de `quotesByLead`, con link "Cotizar de nuevo"
   prefillado.

Footer del drawer: "Nueva cotización" (prefill por lead) y "Ver detalles"
(navega a `/leads/{id}`).

Los teléfonos **no** vienen precargados por lead en `getLeadsList` (serían
muchas filas innecesarias); se piden on-demand con `fetchLeadPhones`
(`queries/lead-phones.client.ts`, mismo RPC `get_lead_phones` que la versión
server, vía cliente browser) en un `useEffect` cuando se abre el drawer,
cacheados en memoria por `leadId` mientras dura la sesión de la página.

### Detalle: tabs + acordeón

`[id]/page.tsx` arma un grid 2/3 (columna principal) + 1/3 (sidebar):

- **Columna principal** — `DetailTabs` (`@/components/ui/detail-tabs`, genérico
  y compartido con `vehiculos`) con 4 tabs: `actividad`
  (`FollowUpsCard` + `FilterBar`/`PaginationBar` propios), `cotizaciones`
  (`QuoteHistoryCard` + su propio filtro/paginación), `oportunidades`
  (`OpportunitiesPanel`), `intereses` (`VehicleInterestsPanel` +
  `LinkedVehiclesCard`). Cada tab muestra un badge con el conteo.
- **Sidebar** — `LeadContactCard` y `LeadTagsPanel` siempre visibles; luego
  `AccordionSection` (`@/components/ui/accordion-section`, genérico y
  compartido con `vehiculos`, colapsados por defecto) para "Datos personales"
  (`LeadPersonalData`, solo si hay algún dato), "Notas" (`LeadNotes`, solo si
  `lead.notes`), "Metadatos" (`LeadMeta`, siempre) y "Acciones"
  (`TransferOwnershipButton`/`ShareManager`/`PortalPassword`, solo si
  `canManageActions`).

`FollowUpsCard` y `QuoteHistoryCard` son renderers puros (reciben la página ya
resuelta); la paginación/búsqueda vive en `[id]/page.tsx` + las queries
paginadas (`getLeadFollowUps` 10/página, `getLeadQuoteHistory` 10/página).

### Borrador al crear (exclusivo de crear)

Todo el estado del formulario vive en el hook `use-lead-form.ts` como un único
objeto controlado. En **modo crear** ese estado se persiste con write-through en
`lead-draft-store.ts` (Zustand + `persist` sobre **sessionStorage**, clave
`lead-create-draft`) en cada cambio, incluido el paso actual. Al reabrir el modal
de alta el hook rehidrata desde el store (init lazy); tras crear con éxito el
store se limpia. El botón **"Descartar borrador"** (visible solo si hay contenido)
llama `discardDraft()` y resetea todo. El **modo editar nunca lee ni escribe** el
store: se inicializa desde `initial`/`initialPhones` y al cerrar sin guardar
descarta los cambios (el `Modal` desmonta el formulario). Así ninguna secuencia
crear↔editar filtra datos entre modos.

## Componentes/hooks principales

- **`lead-form.tsx` + `lead-form/`** — wizard de 2 pasos con navegación libre
  (tabs clicables, botones Anterior/Siguiente; ningún paso bloquea el acceso a
  otro). El entry es delgado: llama al hook `use-lead-form.ts` (único dueño de
  todo el estado, validación, chequeo de duplicado, submit y borrador) y reparte
  props a hijos presentacionales (`contact-step`, `aux-phones`, `details-step`,
  `step-tabs`, `pill`; tipos en `types.ts`). Solo el paso 1 (Contacto) tiene
  campos obligatorios (nombre + teléfono principal en alta); el guardado funciona
  desde cualquier paso. El teléfono principal se muestra en una tarjeta destacada
  (acento copper) y los adicionales en una tarjeta secundaria más discreta. Paso
  2 (Detalles) junta clasificación (tipo, origen, estado inicial) y datos
  personales; tipo/origen/género usan pills en vez de `<select>` nativo (origen
  reutiliza icon/color de `lib/lead-origin.ts`). En modo crear el estado se
  persiste como borrador (ver "Borrador al crear").
- **`leads-list.tsx` (`LeadsListClient`)** — grid de cards + `Drawer` de vista
  rápida con fetch on-demand de teléfonos (ver "Vista rápida en el listado").
- **`lead-detail/opportunities-panel.tsx`** — crea oportunidades y cambia su
  etapa (`createOpportunity`/`changeOpportunityState` vía RPC
  `change_opportunity_stage`); comparte la lógica `getTargets` con
  `oportunidades` (ver Dependencias).
- **`lead-detail/vehicle-interests-panel.tsx`** — vincula vehículos de interés
  con `VehicleCombobox` de `vehiculos`.
- **`lead-detail/share-manager.tsx` · `transfer-ownership-button.tsx`** —
  compartir el lead con asesores / transferir propiedad.
- **`lead-detail-sections/*`** — `LeadContactCard` (Card propia, siempre
  visible) + tres fragmentos sin Card propia pensados para `AccordionSection`
  (`LeadPersonalData`, `LeadNotes`, `LeadMeta`) + dos renderers puros
  paginados desde la página (`FollowUpsCard`, `QuoteHistoryCard`) +
  `LinkedVehiclesCard`.
- **`lead-combobox.tsx` (`LeadCombobox`)** — buscador de leads reutilizado por
  `cotizaciones` (`client-assign-modal`).
- **`queries/*`** — único punto de entrada de datos (server-only), salvo
  `lead-phones.client.ts` (fetch on-demand desde el browser).

## Dependencias

- **`@/features/vehiculos`** (solo lectura): `VehicleCombobox`
  (`subs/vehicle-combobox`) en los paneles de interés/oportunidad.
- **`@/features/perfil`** (solo lectura): `createMyTag` (crear etiqueta desde el
  panel de tags).
- **`@/features/oportunidades`** — relación bidireccional de dominio:
  `changeOpportunityState` (aquí) ≡ `changeOpportunityStage` (allá), mismo RPC;
  `OppWithPipelineStage` (aquí) ≡ `OppForBoard` (allá); `getTargets` duplicado.
  Duplicación conocida, no resuelta (tocaría 2 features).
- **`@/components/ui`**: `ColorPicker`/`TAG_PRESET_COLORS`, `TagPill`, `Modal`,
  `Drawer`, `SearchCombobox`, `country-dial-code-select`, `FilterBar`,
  `PaginationBar` (con `searchParam`/`pageParam` propios para convivir varios
  pares filtro+paginación en una misma ruta), `AccordionSection`, `DetailTabs`
  (estos dos genéricos, compartidos con `vehiculos`).
- **`@/features/auth`** (`requireProfile`), **`@/lib`** (supabase, dates, utils).

## Puntos de extensión

- **Nuevo campo del lead**: columna en `leads` (BD) → `pnpm gen:types` →
  `lead-form/use-lead-form.ts` (estado + submit) + `lead-form/contact-step.tsx`
  o `details-step.tsx` (input) + `lib/lead-draft.ts` (si debe persistirse en el
  borrador de crear) + `actions.ts` (`createLead`/`updateLead`) →
  `lead-detail-sections/lead-contact-card.tsx` o `lead-personal-data.tsx`/
  `lead-meta.tsx` según corresponda.
- **Nuevo tipo de follow-up**: enum en BD → `lib/follow-up-format.tsx`
  (`FOLLOW_UP_ICON`) → `lead-detail/add-follow-up.tsx`.
- **Nuevo filtro del listado**: `lib/leads-filters.ts` + `queries/leads-list.ts`
  (`getLeadsList`).
- **Nueva sección del detalle**: nuevo archivo en `lead-detail-sections/`
  (server, solo lectura — con Card propia o como fragmento para
  `AccordionSection`) o `lead-detail/` (interactivo), sumado a su tab en
  `DetailTabs` o a un `AccordionSection` del sidebar en `[id]/page.tsx`.
- **Nueva acción sobre el lead**: `actions.ts` + el componente cliente que la
  invoca; recordar `revalidatePath` + `router.refresh()`.
