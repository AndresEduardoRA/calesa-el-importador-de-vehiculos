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
├── types.ts                         # ActionResult, LeadFollowUpPreview, LeadQuotePreview, OppWithPipelineStage, PipelineOption
├── actions.ts                       # todas las mutaciones ('use server'): createLead, updateLead, addFollowUp, createOpportunity, changeOpportunityState, tags, share/transfer, searchLeads…
├── queries/                         # lecturas server-only
│   ├── leads-list.ts                #   getLeadsList (paginado + filtros)
│   ├── lead-detail.ts               #   getLeadDetail (join lead + follow-ups + opps + interests + tags) → tipo LeadDetail
│   ├── lead-phones.ts               #   getLeadPhones
│   └── lead-tags.ts                 #   getMyLeadTags, getLeadTagAssignments
├── lib/                             # follow-up-format.tsx (FOLLOW_UP_ICON), lead-origin.ts, leads-filters.ts, lead-draft.ts (puros)
├── stores/                          # lead-draft-store.ts (Zustand + persist en sessionStorage; borrador de crear)
└── components/
    ├── new-lead-button.tsx          # botón + Modal, alta (lead-form.tsx en modo create)
    ├── edit-lead-button.tsx         # botón + Modal, edición (lead-form.tsx en modo edit)
    ├── leads-list.tsx               # tabla del listado
    ├── lead-form.tsx + lead-form/   # wizard de 2 pasos (entry delgado) + partes: use-lead-form (hook dueño del estado), contact-step, aux-phones, details-step, step-tabs, pill, types
    ├── lead-combobox.tsx            # LeadCombobox (buscar lead; usado también por cotizaciones)
    ├── lead-origin-badge.tsx · lead-tags-panel.tsx
    ├── lead-detail/                 # 7 componentes interactivos ('use client') + index.ts (barrel)
    │   ├── acquire-button · add-follow-up · edit-follow-up-button · portal-password
    │   ├── opportunities-panel · vehicle-interests-panel
    │   ├── share-manager · transfer-ownership-button
    └── lead-detail-sections/        # 4 cards server de solo lectura + index.ts (barrel)
        ├── lead-info-card · follow-ups-card · linked-vehicles-card · quote-history-card
```

## Flujo de datos

Dos rutas bajo `src/app/(dashboard)/leads/`, ambas Server Components que
delegan en `queries/`. Alta y edición ya no son rutas propias: son modales
(`new-lead-button.tsx` / `edit-lead-button.tsx`) que envuelven `lead-form.tsx`.

- **`page.tsx`**: `getLeadsList({...})` (paginado + filtros de
  `lib/leads-filters.ts`) → `leads-list.tsx`. El botón "Nuevo lead" abre
  `new-lead-button.tsx` (no pasa `states`, igual que antes).
- **`[id]/page.tsx` (detalle)**: `getLeadDetail({...})` trae el lead con todas
  sus relaciones en un solo tipo (`LeadDetail`); reparte a los cards de
  `lead-detail-sections/` (solo lectura, server) y a los paneles interactivos de
  `lead-detail/` (`'use client'`). El botón "Editar" abre
  `edit-lead-button.tsx`, reutilizando el `lead`/`leadPhones` ya cargados por
  `getLeadDetail` (no hay query de edición aparte).

`createLead` devuelve `{ ok, id }` en éxito (ya no hace `redirect` server-side):
`new-lead-button.tsx` pasa `onSuccess(id)` a `lead-form.tsx` para limpiar el
borrador, cerrar el modal, `toast.success` y `router.push(/leads/{id})`.
`updateLead` devuelve `{ ok }` — `edit-lead-button.tsx` pasa `onSuccess` para
cerrar el modal + `toast.success` + `router.refresh()` (mismo patrón dual que el
resto del proyecto). Los follow-ups y oportunidades del detalle se editan inline
sin salir de la página.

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
- **`lead-detail/opportunities-panel.tsx`** — crea oportunidades y cambia su
  etapa (`createOpportunity`/`changeOpportunityState` vía RPC
  `change_opportunity_stage`); comparte la lógica `getTargets` con
  `oportunidades` (ver Dependencias).
- **`lead-detail/vehicle-interests-panel.tsx`** — vincula vehículos de interés
  con `VehicleCombobox` de `vehiculos`.
- **`lead-detail/share-manager.tsx` · `transfer-ownership-button.tsx`** —
  compartir el lead con asesores / transferir propiedad.
- **`lead-detail-sections/*`** — 4 cards server de solo lectura (info, follow-ups,
  vehículos vinculados, historial de cotizaciones).
- **`lead-combobox.tsx` (`LeadCombobox`)** — buscador de leads reutilizado por
  `cotizaciones` (`client-assign-modal`).
- **`queries/*`** — único punto de entrada de datos (server-only).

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
  `Drawer`, `SearchCombobox`, `country-dial-code-select`, `PaginationBar`.
- **`@/features/auth`** (`requireProfile`), **`@/lib`** (supabase, dates, utils).

## Puntos de extensión

- **Nuevo campo del lead**: columna en `leads` (BD) → `pnpm gen:types` →
  `lead-form/use-lead-form.ts` (estado + submit) + `lead-form/contact-step.tsx`
  o `details-step.tsx` (input) + `lib/lead-draft.ts` (si debe persistirse en el
  borrador de crear) + `actions.ts` (`createLead`/`updateLead`) →
  `lead-detail-sections/lead-info-card.tsx`.
- **Nuevo tipo de follow-up**: enum en BD → `lib/follow-up-format.tsx`
  (`FOLLOW_UP_ICON`) → `lead-detail/add-follow-up.tsx`.
- **Nuevo filtro del listado**: `lib/leads-filters.ts` + `queries/leads-list.ts`
  (`getLeadsList`).
- **Nueva sección del detalle**: nuevo archivo en `lead-detail-sections/`
  (server, solo lectura) o `lead-detail/` (interactivo) + su export en el
  `index.ts`, alimentado por `getLeadDetail`.
- **Nueva acción sobre el lead**: `actions.ts` + el componente cliente que la
  invoca; recordar `revalidatePath` + `router.refresh()`.
