# Oportunidades

## Propósito

Vista de embudo (kanban) de oportunidades comerciales ligadas a un lead. Cada
usuario (owner) tiene uno o más "embudos" (`pipelines`) con etapas
configurables (`pipeline_stages`) y, opcionalmente, reglas de transición entre
etapas (`pipeline_transitions`). Las oportunidades se mueven entre etapas
arrastrando tarjetas; la tarjeta muestra solo los datos clave del lead (nombre y
número) y al pulsarla abre el detalle del lead en `LeadQuickDrawer`.

El board muestra el **ciclo completo**: además de las abiertas, las cerradas
(ganadas / perdidas). Antes filtraba `status = 'open'`, así que una tarjeta
desaparecía al moverla a una etapa `is_won`/`is_lost` — el RPC
`change_opportunity_stage` le cambia el `status` y dejaba de venir en la query.
Solo se excluyen las canceladas (`BOARD_STATUSES` en `queries/pipeline-board.ts`).

**No tiene ruta propia.** El embudo es una de las dos vistas de `/leads`, bajo
`?vista=oportunidades` (la otra, la lista, es la de por defecto). La ruta
`/oportunidades` fue eliminada y no quedan enlaces externos a ella.

## Estructura de carpetas

```
oportunidades/
├── types.ts                        # OppForBoard (tipo que cruza queries/componentes)
├── actions/
│   ├── actions.ts                  # changeOpportunityStage, link/unlinkVehicleToOpportunity, addOpportunityFollowUp
│   └── pipeline-actions.ts         # CRUD de pipelines/stages/transitions + tipo StageInput
├── queries/
│   └── pipeline-board.ts           # getPipelines, getPipelineBoardData (server-only)
└── components/
    ├── opportunities-view.tsx      # OpportunitiesView: Server Component que monta la vista dentro de /leads
    ├── pipeline-shell.tsx          # PipelineSelectorAndConfig: selector de embudo + abre config + board
    ├── opportunities-board.tsx     # OpportunitiesBoard: kanban drag&drop
    ├── opportunities-board/        # ⚠️ sin consumidor desde que se simplificó la tarjeta
    │   ├── follow-up-form.tsx      # FollowUpForm: seguimiento rápido inline (modal)
    │   └── vehicle-linker.tsx      # VehicleLinker: vincular/quitar vehículo (modal)
    ├── pipeline-config.tsx         # PipelineConfig: drawer de configuración (tabs), dueño del estado
    └── pipeline-config/
        ├── stage-form.tsx          # StageForm: crear/editar una etapa
        ├── stages-tab.tsx          # Tab "Etapas": lista + reorder + alta/edición
        ├── transitions-tab.tsx     # Tab "Transiciones": matriz de pares permitidos
        └── pipelines-tab.tsx       # Tab "Embudos": CRUD de pipelines
```

## Flujo de datos

`components/opportunities-view.tsx` (`OpportunitiesView`, Server Component),
montado por `src/app/(dashboard)/leads/page.tsx` cuando
`?vista=oportunidades`. La página aporta el `PageHeader`, el `FilterShell`
—compartido con la vista lista, con el conmutador `LeadsViewTabs` como
`toolbarExtra`— y le baja `searchParams`/`profileId`/`isAdmin`/`advisorScopeId`
(`advisorScopeId` acota el board cuando se simula el rol de asesor — ver la
sección homónima en el README de `leads`).

El filtro es **el mismo esquema que el de la lista**
(`features/leads/lib/leads-filter-schema.ts`): las dos vistas parsean el mismo
`searchParams` con `parseLeadFilters` y aplican las mismas reglas con
`buildLeadPredicates`, así que conmutar de vista conserva el filtro y la URL es
compartible. El orden (`?orden=`) solo se ofrece en la lista: el board agrupa por
etapa y ordena por última actividad. `?pipeline=` queda **fuera** del esquema a
propósito (es la identidad del tablero, no un filtro): así no aparece como campo
muerto en la lista ni lo borra "Limpiar filtros".

1. `requireProfile()` (en la página, de `@/features/auth`) para el `owner_id`.
2. `getPipelines(profileId)` (`queries/pipeline-board.ts`) trae los embudos
   del usuario. Si no hay ninguno, muestra un `EmptyState` y sale.
   `?pipeline=` se valida contra esa lista antes de usarlo: la policy
   `"pipelines: leer autenticado"` es `USING (true)`, así que un uuid ajeno en
   la URL renderizaría el embudo de otro. Si no está entre los suyos, cae al
   embudo por defecto.
3. `getPipelineBoardData(pipelineId, advisorScopeId, searchParams, profileId)`
   trae en paralelo etapas, transiciones y oportunidades del embudo
   seleccionado (con lead/vehículo embebidos vía join), ya mapeadas a
   `OppForBoard` (`types.ts`) — incluye `canWriteLead` por oportunidad
   (`phone_visible || created_by === profileId` sobre el lead embebido, mismo
   predicado barato que `can_write_lead()`), que gatea el drag&drop del board
   sin una query aparte. Recibe los `searchParams` **crudos** y parsea
   adentro, para que el board no pueda desincronizarse del listado. El lead
   se embebe con `!inner` y los
   predicados se aplican sobre `lead.<columna>`; la etiqueta es la excepción
   (vive en `lead_tag_assignments`, se resuelve a ids con `getLeadIdsByTags`).
   El ámbito del asesor es la **unión** de dos lecturas —`advisor_id = yo` y
   `ownedLeadsOrFilter(yo)` sobre el `lead` embebido— que se juntan por id y se
   ordenan por `last_activity_at DESC NULLS LAST`: la policy
   `"opportunities: leer"` sin el bypass de admin/owner. Son dos porque un OR
   entre una columna propia y una del embebido no se expresa en un filtro de
   PostgREST, y la alternativa (`lead_id.in.(…)`) rompió con 628 leads.
4. Todo se pasa a `PipelineSelectorAndConfig` (`pipeline-shell.tsx`), que
   renderiza `OpportunitiesBoard` y, al pulsar "Configurar", `PipelineConfig`.
   También baja `isAdmin` (de `getPerspective()`, calculado en la página) y
   `currentProfileId`, que el board necesita para `LeadQuickDrawer`.

El detalle del lead **no** se precarga: al pulsar una tarjeta, el board llama a
`fetchLeadFull`/`fetchLeadTags` (`@/features/leads/queries/lead-detail.client`)
y solo entonces abre el drawer.

Mutaciones: cada acción de `actions/actions.ts` y `actions/pipeline-actions.ts`
hace `revalidatePath('/leads')` en el servidor; los componentes
cliente además llaman `router.refresh()` tras un `toast.success` (doble
mecanismo, mismo patrón que `leads`). El board mantiene un espejo optimista
local (`opps` en `OpportunitiesBoard`) para que el drag&drop se sienta
inmediato incluso si el refresh no dispara un re-render (dos refresh
consecutivos pueden coalescerse).

## Componentes/hooks principales

- **`pipeline-shell.tsx` (`PipelineSelectorAndConfig`)** — orquestador: botones
  de selección de embudo, botón "Configurar", y decide si mostrar el board o
  un estado vacío (sin etapas / sin oportunidades).
- **`opportunities-board.tsx` (`OpportunitiesBoard`)** — el kanban: columnas
  por etapa, drag&drop con validación contra `pipeline_transitions`
  (`isDropAllowed`), y click en tarjeta → `LeadQuickDrawer` (carga perezosa).
  La tarjeta es deliberadamente mínima: nombre del lead, `#creator_seq`,
  teléfono si `leads_safe` lo expone, y `title` si existe.
- **`pipeline-config.tsx` (`PipelineConfig`)** — drawer de configuración con 3
  tabs; es dueño de TODO el estado (pipelines/stages/transitions) y los
  handlers — los 3 archivos `*-tab.tsx` son de solo presentación, reciben data
  y callbacks ya resueltos.
- **`queries/pipeline-board.ts`** — único punto de entrada de datos de la
  feature (`getPipelines`, `getPipelineBoardData`).

## Dependencias

- **`@/features/leads`** — `LeadQuickDrawer` (compartido, se consume sin
  modificarlo), `queries/lead-detail.client` (`fetchLeadFull`/`fetchLeadTags`,
  compartidas con `cotizaciones`) y `queries/lead-scope#canWriteLead` (gate de
  escritura sobre el lead en las cuatro actions de `actions/actions.ts`, mismo
  sentido de dependencia que usa `pipeline-board.ts` con `ownedLeadsOrFilter`).
- **`@/features/vehiculos/components/subs/vehicle-combobox`** (`VehicleCombobox`)
  — usado en `vehicle-linker.tsx` para buscar/vincular vehículos. Solo lectura,
  no se modifica desde aquí.
- **`@/components/ui`** — `Drawer`, `Modal`, `Field`, `ColorPicker`/
  `TAG_PRESET_COLORS`, `use-confirm`.
- Consumida por `leads`: `changeOpportunityStage` tiene un equivalente casi
  idéntico en `leads/actions.ts` (`changeOpportunityState`, mismo RPC
  `change_opportunity_stage`) y la lógica `getTargets` está duplicada en
  `leads/components/lead-detail/opportunities-panel.tsx` — duplicación
  conocida, no resuelta porque tocaría `leads` (ver notas de refactor).

## Puntos de extensión

- **Nueva columna/campo de datos en la tarjeta del board**: `queries/
pipeline-board.ts` (`getPipelineBoardData`, tipo `OppRow`) → `types.ts`
  (`OppForBoard`) → JSX de la tarjeta en `opportunities-board.tsx`.
- **Nuevo campo de etapa** (ej. un ícono): `actions/pipeline-actions.ts`
  (`StageInput`) → `pipeline-config/stage-form.tsx` → columna en la tabla
  `pipeline_stages` (BD) → tipo generado se actualiza solo con `pnpm gen:types`.
- **Nueva regla de transición/validación de movimiento**: `isDropAllowed` en
  `opportunities-board.tsx` (`getTargets` sigue vivo en `leads`, ver arriba — si
  se cambia la regla, replicar allá también).
- **Nuevo tab de configuración**: agregar el valor al union de `pipeline-config.tsx`
  (`useState<'pipelines' | 'stages' | 'transitions'>`) + archivo nuevo en
  `pipeline-config/`.
