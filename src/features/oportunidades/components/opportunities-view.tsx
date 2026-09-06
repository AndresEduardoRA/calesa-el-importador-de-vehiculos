import { Target } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { PipelineSelectorAndConfig } from '@/features/oportunidades/components/pipeline-shell'
import { changeOpportunityStage } from '@/features/oportunidades/actions/actions'
import {
  createPipeline,
  updatePipeline,
  deletePipeline,
  createStage,
  updateStage,
  deleteStage,
  setTransition,
  clearTransitions,
} from '@/features/oportunidades/actions/pipeline-actions'
import { getPipelineBoardData } from '@/features/oportunidades/queries/pipeline-board'
import {
  hasActiveLeadFilters,
  parseLeadFilters,
  LEAD_FILTER_PARAMS,
} from '@/features/leads/lib/leads-filter-schema'
import type { Pipeline } from '@/types/database'
import type { FilterSearchParams } from '@/lib/filter-params'

/**
 * Vista de embudo. Ya no tiene ruta propia: se monta dentro de `/leads` bajo
 * `?vista=oportunidades` (el header y el conmutador de vista los pone la
 * página). Vive en la feature `oportunidades` —y no en `leads`— porque todo
 * lo que consume (queries, actions, board, config del pipeline) es de este
 * dominio; `leads` solo la renderiza.
 *
 * Server Component: hace sus propias lecturas y baja las actions ya bindeadas
 * al pipeline seleccionado.
 *
 * El panel de filtros lo monta la página y es el mismo que el de la vista
 * lista: acá solo se consumen los `searchParams` que ese panel escribe.
 *
 * Los embudos llegan **ya pedidos** (no se piden acá) para que esa lectura y la
 * de las opciones del filtro viajen en paralelo: la página lanza las dos antes
 * de esperar ninguna. El tablero sí se pide acá, porque depende del embudo ya
 * validado.
 */
export async function OpportunitiesView({
  pipelinesPromise,
  searchParams,
  profileId,
  isAdmin,
  advisorScopeId,
}: {
  pipelinesPromise: Promise<Pipeline[]>
  /** `searchParams` crudos: filtros compartidos con la vista lista + `pipeline`. */
  searchParams: FilterSearchParams
  profileId: string
  isAdmin: boolean
  /** Id del asesor al que acotar las oportunidades, o `null` (admin/owner). */
  advisorScopeId: string | null
}) {
  // `pipeline` queda fuera del esquema de filtros a propósito: es la identidad
  // del tablero, no un filtro. Así no aparece como campo muerto en la vista
  // lista y "Limpiar filtros" no lo borra.
  const pipelineId = searchParams.pipeline
  const allPipelines = await pipelinesPromise

  // `?pipeline=` es entrada del usuario y la policy `pipelines: leer
  // autenticado` es USING(true): sin validar, un uuid ajeno renderizaría el
  // embudo de otro. Solo se acepta si está entre los del usuario; si no, cae
  // al por defecto.
  const selectedPipelineId =
    allPipelines.find((p) => p.id === pipelineId)?.id ??
    allPipelines.find((p) => p.is_default)?.id ??
    allPipelines[0]?.id

  if (!selectedPipelineId || allPipelines.length === 0) {
    return (
      <>
        <EmptyState
          icon={<Target size={32} />}
          title="Sin embudos"
          description="Necesitas al menos un embudo para organizar tus oportunidades."
        />
        <PipelineSelectorAndConfig
          pipelines={[]}
          selectedPipelineId=""
          filtering={false}
          stages={[]}
          transitions={[]}
          onCreatePipeline={createPipeline}
          onUpdatePipeline={updatePipeline}
          onDeletePipeline={deletePipeline}
          onCreateStage={createStage.bind(null, '')}
          onUpdateStage={updateStage.bind(null, '')}
          onDeleteStage={deleteStage.bind(null, '')}
          onSetTransition={setTransition.bind(null, '')}
          onClearTransitions={clearTransitions.bind(null, '')}
          onChangeStage={changeOpportunityStage}
          opportunities={[]}
          isAdmin={isAdmin}
          currentProfileId={profileId}
        />
      </>
    )
  }

  const { stages, transitions, opportunities } = await getPipelineBoardData(
    selectedPipelineId,
    advisorScopeId,
    searchParams,
    profileId,
  )

  // Para no decir "no hay oportunidades en este embudo" cuando en realidad las
  // escondió el filtro compartido.
  const filtering =
    hasActiveLeadFilters(parseLeadFilters(searchParams)) ||
    !!searchParams[LEAD_FILTER_PARAMS.search]

  return (
    <PipelineSelectorAndConfig
      pipelines={allPipelines}
      selectedPipelineId={selectedPipelineId}
      filtering={filtering}
      stages={stages}
      transitions={transitions}
      onCreatePipeline={createPipeline}
      onUpdatePipeline={updatePipeline}
      onDeletePipeline={deletePipeline}
      onCreateStage={createStage.bind(null, selectedPipelineId)}
      onUpdateStage={updateStage.bind(null, selectedPipelineId)}
      onDeleteStage={deleteStage.bind(null, selectedPipelineId)}
      onSetTransition={setTransition.bind(null, selectedPipelineId)}
      onClearTransitions={clearTransitions.bind(null, selectedPipelineId)}
      onChangeStage={changeOpportunityStage}
      opportunities={opportunities}
      isAdmin={isAdmin}
      currentProfileId={profileId}
    />
  )
}
