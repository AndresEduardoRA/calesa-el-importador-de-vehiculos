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
import {
  getPipelines,
  getPipelineBoardData,
} from '@/features/oportunidades/queries/pipeline-board'

/**
 * Vista de embudo. Ya no tiene ruta propia: se monta dentro de `/leads` bajo
 * `?vista=oportunidades` (el header y el conmutador de vista los pone la
 * página). Vive en la feature `oportunidades` —y no en `leads`— porque todo
 * lo que consume (queries, actions, board, config del pipeline) es de este
 * dominio; `leads` solo la renderiza.
 *
 * Server Component: hace sus propias lecturas y baja las actions ya bindeadas
 * al pipeline seleccionado.
 */
export async function OpportunitiesView({
  profileId,
  isAdmin,
  advisorScopeId,
  pipelineId,
}: {
  profileId: string
  isAdmin: boolean
  /** Id del asesor al que acotar las oportunidades, o `null` (admin/owner). */
  advisorScopeId: string | null
  /** `?pipeline=` de la URL; si falta, se usa el embudo por defecto. */
  pipelineId: string | undefined
}) {
  const allPipelines = await getPipelines(profileId)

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
  )

  return (
    <PipelineSelectorAndConfig
      pipelines={allPipelines}
      selectedPipelineId={selectedPipelineId}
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
