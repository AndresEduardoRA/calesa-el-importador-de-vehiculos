'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Settings2 } from 'lucide-react'
import {
  OpportunitiesBoard,
  type OppForBoard,
  type LastFollowUp,
} from '@/features/oportunidades/components/opportunities-board'
import { PipelineConfig } from '@/features/oportunidades/components/pipeline-config'
import type {
  Pipeline,
  PipelineStage,
  PipelineTransition,
} from '@/types/database'
import type { StageInput } from '../actions/pipeline-actions'

type ActionResult = { ok?: boolean; error?: string; id?: string }

export function PipelineSelectorAndConfig({
  pipelines,
  selectedPipelineId,
  stages,
  transitions,
  onCreatePipeline,
  onUpdatePipeline,
  onDeletePipeline,
  onCreateStage,
  onUpdateStage,
  onDeleteStage,
  onSetTransition,
  onClearTransitions,
  onChangeStage,
  onLinkVehicle,
  onUnlinkVehicle,
  onAddFollowUp,
  opportunities,
  lastFollowUpByLead,
}: {
  pipelines: Pipeline[]
  selectedPipelineId: string
  stages: PipelineStage[]
  transitions: PipelineTransition[]
  onCreatePipeline: (name: string) => Promise<ActionResult>
  onUpdatePipeline: (
    id: string,
    patch: { name?: string; is_default?: boolean },
  ) => Promise<ActionResult>
  onDeletePipeline: (id: string) => Promise<ActionResult>
  onCreateStage: (data: StageInput) => Promise<ActionResult>
  onUpdateStage: (
    stageId: string,
    patch: Partial<StageInput>,
  ) => Promise<ActionResult>
  onDeleteStage: (stageId: string) => Promise<ActionResult>
  onSetTransition: (
    fromId: string,
    toId: string,
    enabled: boolean,
  ) => Promise<ActionResult>
  onClearTransitions: () => Promise<ActionResult>
  onChangeStage: (
    oppId: string,
    toStageId: string,
    note: string | null,
  ) => Promise<ActionResult>
  onLinkVehicle: (oppId: string, vehicleId: string) => Promise<ActionResult>
  onUnlinkVehicle: (oppId: string) => Promise<ActionResult>
  onAddFollowUp: (leadId: string, formData: FormData) => Promise<ActionResult>
  opportunities: OppForBoard[]
  lastFollowUpByLead: Map<string, LastFollowUp>
}) {
  const router = useRouter()
  const [configOpen, setConfigOpen] = useState(false)

  const selectedPipeline = pipelines.find((p) => p.id === selectedPipelineId)

  function switchPipeline(id: string) {
    router.push(`/oportunidades?pipeline=${id}`)
  }

  return (
    <div className="space-y-4">
      {/* Pipeline selector + config button */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex gap-1 flex-wrap">
          {pipelines.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => switchPipeline(p.id)}
              className={`rounded-full px-3 py-1 text-sm font-medium transition-colors border ${
                p.id === selectedPipelineId
                  ? 'border-(--color-copper) bg-(--color-copper) text-white'
                  : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-copper) hover:text-(--color-copper)'
              }`}
            >
              {p.name}
              {p.is_default && (
                <span className="ml-1 text-[10px] opacity-70">★</span>
              )}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setConfigOpen(true)}
          className="btn btn-ghost btn-sm ml-auto"
          title="Configurar embudo"
        >
          <Settings2 size={14} />
          Configurar
        </button>
      </div>

      {/* Board */}
      {stages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-(--color-line) py-12 text-center">
          <p className="text-sm text-(--color-ink-faint)">
            Este embudo no tiene etapas. Usa &quot;Configurar&quot; para agregar
            etapas.
          </p>
        </div>
      ) : opportunities.length === 0 ? (
        <div className="rounded-xl border border-dashed border-(--color-line) py-12 text-center">
          <p className="text-sm text-(--color-ink-faint)">
            No hay oportunidades en este embudo.
          </p>
        </div>
      ) : (
        <OpportunitiesBoard
          opportunities={opportunities}
          stages={stages}
          transitions={transitions}
          onChangeStage={onChangeStage}
          onLinkVehicle={onLinkVehicle}
          onUnlinkVehicle={onUnlinkVehicle}
          onAddFollowUp={onAddFollowUp}
          lastFollowUpByLead={lastFollowUpByLead}
        />
      )}

      {/* Config modal */}
      {configOpen && (
        <PipelineConfig
          open={configOpen}
          onClose={() => setConfigOpen(false)}
          pipelines={pipelines}
          selectedPipelineId={selectedPipelineId}
          stages={stages}
          transitions={transitions}
          onCreatePipeline={onCreatePipeline}
          onUpdatePipeline={onUpdatePipeline}
          onDeletePipeline={onDeletePipeline}
          onCreateStage={onCreateStage}
          onUpdateStage={onUpdateStage}
          onDeleteStage={onDeleteStage}
          onSetTransition={onSetTransition}
          onClearTransitions={onClearTransitions}
        />
      )}
    </div>
  )
}
