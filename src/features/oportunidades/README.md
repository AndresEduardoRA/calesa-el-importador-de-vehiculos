# Oportunidades

## Propósito

Vista de embudo (kanban) de oportunidades comerciales ligadas a un lead. Cada
usuario (owner) tiene uno o más "embudos" (`pipelines`) con etapas
configurables (`pipeline_stages`) y, opcionalmente, reglas de transición entre
etapas (`pipeline_transitions`). Permite mover oportunidades entre etapas
arrastrando tarjetas, vincular un vehículo a la oportunidad y registrar un
seguimiento rápido sin salir del tablero.

## Estructura de carpetas

```
oportunidades/
├── types.ts                        # OppForBoard, LastFollowUp (tipos que cruzan queries/componentes)
├── actions/
│   ├── actions.ts                  # changeOpportunityStage, link/unlinkVehicleToOpportunity, addOpportunityFollowUp
│   └── pipeline-actions.ts         # CRUD de pipelines/stages/transitions + tipo StageInput
├── queries/
│   └── pipeline-board.ts           # getPipelines, getPipelineBoardData (server-only)
└── components/
    ├── pipeline-shell.tsx          # PipelineSelectorAndConfig: selector de embudo + abre config + board
    ├── opportunities-board.tsx     # OpportunitiesBoard: kanban drag&drop
    ├── opportunities-board/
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
3. `getPipelineBoardData(pipelineId, status)` trae en paralelo etapas,
   transiciones, oportunidades del embudo seleccionado (con lead/vehículo
   embebidos vía join) y el último seguimiento por lead — todo ya mapeado a
   `OppForBoard`/`LastFollowUp` (`types.ts`).
4. Todo se pasa a `PipelineSelectorAndConfig` (`pipeline-shell.tsx`), que
   renderiza `OpportunitiesBoard` y, al pulsar "Configurar", `PipelineConfig`.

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
  (`getTargets`/`isDropAllowed`), botones de mover etapa, y accesos rápidos a
  `FollowUpForm`/`VehicleLinker` por tarjeta.
- **`pipeline-config.tsx` (`PipelineConfig`)** — drawer de configuración con 3
  tabs; es dueño de TODO el estado (pipelines/stages/transitions) y los
  handlers — los 3 archivos `*-tab.tsx` son de solo presentación, reciben data
  y callbacks ya resueltos.
- **`queries/pipeline-board.ts`** — único punto de entrada de datos de la
  feature (`getPipelines`, `getPipelineBoardData`).

## Dependencias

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
- **Nueva regla de transición/validación de movimiento**: `getTargets`/
  `isDropAllowed` en `opportunities-board.tsx` (duplicado en `leads`, ver
  arriba — si se cambia la regla, replicar allá también).
- **Nuevo tab de configuración**: agregar el valor al union de `pipeline-config.tsx`
  (`useState<'pipelines' | 'stages' | 'transitions'>`) + archivo nuevo en
  `pipeline-config/`.
