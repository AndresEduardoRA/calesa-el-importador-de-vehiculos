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

`src/app/(dashboard)/oportunidades/page.tsx` (Server Component):

1. `requireProfile()` (de `@/features/auth`) para el `owner_id`.
2. `getPipelines(profile.id)` (`queries/pipeline-board.ts`) trae los embudos
   del usuario. Si no hay ninguno, muestra un `EmptyState` y sale.
3. `getPipelineBoardData(pipelineId)` trae en paralelo etapas, transiciones y
   oportunidades del embudo seleccionado (con lead/vehículo embebidos vía join),
   ya mapeadas a `OppForBoard` (`types.ts`).
4. Todo se pasa a `PipelineSelectorAndConfig` (`pipeline-shell.tsx`), que
   renderiza `OpportunitiesBoard` y, al pulsar "Configurar", `PipelineConfig`.
   La page también baja `isAdmin` (de `getPerspective()`) y `currentProfileId`,
   que el board necesita para `LeadQuickDrawer`.

El detalle del lead **no** se precarga: al pulsar una tarjeta, el board llama a
`fetchLeadFull`/`fetchLeadTags` (`@/features/leads/queries/lead-detail.client`)
y solo entonces abre el drawer.

Mutaciones: cada acción de `actions/actions.ts` y `actions/pipeline-actions.ts`
hace `revalidatePath('/oportunidades')` en el servidor; los componentes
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
  modificarlo) y `queries/lead-detail.client` (`fetchLeadFull`/`fetchLeadTags`,
  compartidas con `cotizaciones`).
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
