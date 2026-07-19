'use client'

import { Plus, Pencil, Trash2, ChevronDown, ChevronUp } from 'lucide-react'
import type { PipelineStage } from '@/types/database'
import { StageForm } from './stage-form'
import type { StageInput } from '@/features/oportunidades/actions/pipeline-actions'

type ActionResult = { ok?: boolean; error?: string }

export function StagesTab({
  stages,
  maxOrder,
  addingStage,
  setAddingStage,
  editingStageId,
  setEditingStageId,
  onCreateStage,
  onUpdateStage,
  onDeleteStage,
  onReorder,
}: {
  stages: PipelineStage[]
  maxOrder: number
  addingStage: boolean
  setAddingStage: (v: boolean) => void
  editingStageId: string | null
  setEditingStageId: (id: string | null) => void
  onCreateStage: (data: StageInput) => Promise<ActionResult>
  onUpdateStage: (stageId: string, data: StageInput) => Promise<ActionResult>
  onDeleteStage: (stageId: string) => void
  onReorder: (stageId: string, dir: 'up' | 'down') => void
}) {
  return (
    <div className="space-y-2">
      {stages.map((stage, idx) => {
        const isEditing = editingStageId === stage.id
        return (
          <div key={stage.id}>
            {isEditing ? (
              <StageForm
                initial={stage}
                maxOrder={maxOrder}
                onSubmit={(data) => onUpdateStage(stage.id, data)}
                onCancel={() => setEditingStageId(null)}
              />
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-2">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{
                    background: stage.is_won
                      ? '#22c55e'
                      : stage.is_lost
                        ? '#ef4444'
                        : stage.color,
                  }}
                />
                <span className="flex-1 text-sm font-medium">{stage.name}</span>
                <div className="flex gap-1">
                  {stage.is_initial && (
                    <span className="badge text-[10px]">Inicial</span>
                  )}
                  {stage.is_won && (
                    <span className="badge badge-pine text-[10px]">Ganada</span>
                  )}
                  {stage.is_lost && (
                    <span className="badge badge-rust text-[10px]">
                      Perdida
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-0.5 ml-1">
                  <button
                    type="button"
                    onClick={() => onReorder(stage.id, 'up')}
                    disabled={idx === 0}
                    className="btn btn-ghost btn-sm p-1 disabled:opacity-30"
                    title="Subir"
                  >
                    <ChevronUp size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onReorder(stage.id, 'down')}
                    disabled={idx === stages.length - 1}
                    className="btn btn-ghost btn-sm p-1 disabled:opacity-30"
                    title="Bajar"
                  >
                    <ChevronDown size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingStageId(stage.id)}
                    className="btn btn-ghost btn-sm p-1"
                    title="Editar"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteStage(stage.id)}
                    className="btn btn-ghost btn-sm p-1 text-(--color-rust)"
                    title="Eliminar"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {addingStage ? (
        <StageForm
          maxOrder={maxOrder}
          onSubmit={onCreateStage}
          onCancel={() => setAddingStage(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setAddingStage(true)}
          className="btn btn-ghost btn-sm"
        >
          <Plus size={13} /> Nueva etapa
        </button>
      )}
    </div>
  )
}
