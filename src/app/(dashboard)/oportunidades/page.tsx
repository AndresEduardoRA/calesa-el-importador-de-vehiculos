import { Target } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { PipelineSelectorAndConfig } from '@/features/oportunidades/components/pipeline-shell'
import {
  changeOpportunityStage,
  linkVehicleToOpportunity,
  unlinkVehicleFromOpportunity,
  addOpportunityFollowUp,
} from '@/features/oportunidades/actions/actions'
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

export const dynamic = 'force-dynamic'

export default async function OportunidadesPage({
  searchParams,
}: {
  searchParams: Promise<{ pipeline?: string; status?: string }>
}) {
  const sp = await searchParams
  const profile = await requireProfile()

  const allPipelines = await getPipelines(profile.id)

  const selectedPipelineId =
    sp.pipeline ??
    allPipelines.find((p) => p.is_default)?.id ??
    allPipelines[0]?.id

  if (!selectedPipelineId || allPipelines.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          kicker="Embudo"
          title="Oportunidades"
          subtitle="Crea tu primer embudo para empezar a gestionar oportunidades."
        />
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
          onLinkVehicle={linkVehicleToOpportunity}
          onUnlinkVehicle={unlinkVehicleFromOpportunity}
          onAddFollowUp={addOpportunityFollowUp}
          opportunities={[]}
          lastFollowUpByLead={new Map()}
        />
      </div>
    )
  }

  const { stages, transitions, opportunities, lastFollowUpByLead } =
    await getPipelineBoardData(selectedPipelineId, sp.status ?? 'open')

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Embudo"
        title="Oportunidades"
        subtitle="Vista de embudo. Arrastra las tarjetas o usa los botones para cambiar etapa."
      />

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
        onLinkVehicle={linkVehicleToOpportunity}
        onUnlinkVehicle={unlinkVehicleFromOpportunity}
        onAddFollowUp={addOpportunityFollowUp}
        opportunities={opportunities}
        lastFollowUpByLead={lastFollowUpByLead}
      />
    </div>
  )
}
