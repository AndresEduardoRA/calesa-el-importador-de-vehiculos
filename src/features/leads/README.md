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
├── lib/                             # follow-up-format.tsx (FOLLOW_UP_ICON), lead-origin.ts, leads-filters.ts (puros)
└── components/
    ├── new-lead-button.tsx          # botón + Modal, alta (lead-form.tsx en modo create)
    ├── edit-lead-button.tsx         # botón + Modal, edición (lead-form.tsx en modo edit)
    ├── leads-list.tsx               # tabla del listado
    ├── lead-form.tsx                # wizard de 2 pasos (contacto / detalles), alta y edición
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

`createLead` redirige server-side a `/leads/{id}` en éxito (el modal de alta
no necesita `onSuccess`). `updateLead` no redirige — `edit-lead-button.tsx`
pasa `onSuccess` a `lead-form.tsx` para cerrar el modal + `toast.success` +
`router.refresh()` (mismo patrón dual que el resto del proyecto). Los
follow-ups y oportunidades del detalle se editan inline sin salir de la
página.

## Componentes/hooks principales

- **`lead-form.tsx`** — wizard de 2 pasos con navegación libre (tabs
  clicables, botones Anterior/Siguiente; ningún paso bloquea el acceso a
  otro). Solo el paso 1 (Contacto) tiene campos obligatorios (nombre +
  teléfono principal en alta); el guardado funciona desde cualquier paso. El
  teléfono principal se muestra en una tarjeta destacada (acento copper) y los
  teléfonos adicionales en una tarjeta secundaria más discreta, para
  diferenciarlos visualmente. Paso 2 (Detalles) junta clasificación (tipo,
  origen, estado inicial) y datos personales; tipo/origen/género usan pills en
  vez de `<select>` nativo (origen reutiliza icon/color de
  `lib/lead-origin.ts`).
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
  `lead-form.tsx` + `actions.ts` (`createLead`/`updateLead`) →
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
