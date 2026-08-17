'use client'

import { useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Settings2 } from 'lucide-react'
import { OpportunitiesBoard } from '@/features/oportunidades/components/opportunities-board'
import { PipelineConfig } from '@/features/oportunidades/components/pipeline-config'
import type {
  Pipeline,
  PipelineStage,
  PipelineTransition,
} from '@/types/database'
import type { OppForBoard } from '../types'
import type { StageInput } from '../actions/pipeline-actions'

type ActionResult = { ok?: boolean; error?: string; id?: string }

export function PipelineSelectorAndConfig({
  pipelines,
  selectedPipelineId,
  filtering,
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
  opportunities,
  isAdmin,
  currentProfileId,
}: {
  pipelines: Pipeline[]
  selectedPipelineId: string
  /** Hay filtros activos: cambia el mensaje del tablero vacío. */
  filtering: boolean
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
  opportunities: OppForBoard[]
  isAdmin: boolean
  currentProfileId: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [configOpen, setConfigOpen] = useState(false)

  // Se parte de la URL actual en vez de reconstruirla desde cero: el filtro de
  // `/leads` es compartido entre las dos vistas y cambiar de embudo no debe
  // descartarlo (además de que reconstruirla perdía el propio `?vista=`).
  function switchPipeline(id: string) {
    const next = new URLSearchParams(params.toString())
    next.set('pipeline', id)
    next.delete('page')
    router.push(`${pathname}?${next.toString()}`)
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
            {filtering
              ? 'Ninguna oportunidad de este embudo coincide con el filtro.'
              : 'No hay oportunidades en este embudo.'}
          </p>
        </div>
      ) : (
        <OpportunitiesBoard
          opportunities={opportunities}
          stages={stages}
          transitions={transitions}
          onChangeStage={onChangeStage}
          isAdmin={isAdmin}
          currentProfileId={currentProfileId}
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
