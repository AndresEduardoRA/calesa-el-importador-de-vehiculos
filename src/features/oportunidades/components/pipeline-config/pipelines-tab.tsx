'use client'

import { Loader2, Check, Star, X, Pencil, Trash2, Plus } from 'lucide-react'
import type { Pipeline } from '@/types/database'

export function PipelinesTab({
  pipelines,
  selectedPipelineId,
  pipelineBusy,
  editingPipelineId,
  editingPipelineName,
  setEditingPipelineName,
  onStartEdit,
  onCancelEdit,
  onRename,
  onSetDefault,
  onDelete,
  newPipelineName,
  setNewPipelineName,
  onCreate,
}: {
  pipelines: Pipeline[]
  selectedPipelineId: string
  pipelineBusy: boolean
  editingPipelineId: string | null
  editingPipelineName: string
  setEditingPipelineName: (v: string) => void
  onStartEdit: (id: string, name: string) => void
  onCancelEdit: () => void
  onRename: (id: string) => void
  onSetDefault: (id: string) => void
  onDelete: (id: string) => void
  newPipelineName: string
  setNewPipelineName: (v: string) => void
  onCreate: (e: React.FormEvent) => void
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        {pipelines.map((p) => {
          const isEditing = editingPipelineId === p.id
          const isCurrent = p.id === selectedPipelineId
          return (
            <div
              key={p.id}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                isCurrent
                  ? 'border-(--color-copper) bg-copper-soft'
                  : 'border-(--color-line) bg-(--color-surface-2)'
              }`}
            >
              {isEditing ? (
                <input
                  className="input flex-1 py-0.5 text-sm"
                  value={editingPipelineName}
                  onChange={(e) => setEditingPipelineName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onRename(p.id)
                    }
                    if (e.key === 'Escape') {
                      onCancelEdit()
                    }
                  }}
                  autoFocus
                />
              ) : (
                <span className="flex-1 text-sm font-medium">{p.name}</span>
              )}

              {p.is_default && !isEditing && (
                <span className="badge text-[10px]">Predeterminado</span>
              )}

              <div className="flex items-center gap-0.5">
                {isEditing ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onRename(p.id)}
                      disabled={pipelineBusy}
                      className="btn btn-ghost btn-sm p-1 text-(--color-copper)"
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={onCancelEdit}
                      className="btn btn-ghost btn-sm p-1"
                    >
                      <X size={13} />
                    </button>
                  </>
                ) : (
                  <>
                    {!p.is_default && (
                      <button
                        type="button"
                        onClick={() => onSetDefault(p.id)}
                        disabled={pipelineBusy}
                        className="btn btn-ghost btn-sm p-1"
                        title="Marcar como predeterminado"
                      >
                        <Star size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onStartEdit(p.id, p.name)}
                      className="btn btn-ghost btn-sm p-1"
                      title="Renombrar"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(p.id)}
                      disabled={pipelineBusy || pipelines.length <= 1}
                      className="btn btn-ghost btn-sm p-1 text-(--color-rust) disabled:opacity-30"
                      title="Eliminar"
                    >
                      <Trash2 size={13} />
                    </button>
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <form
        onSubmit={onCreate}
        className="flex gap-2 border-t border-(--color-line) pt-3"
      >
        <input
          className="input flex-1"
          placeholder="Nombre del nuevo embudo"
          value={newPipelineName}
          onChange={(e) => setNewPipelineName(e.target.value)}
          required
        />
        <button
          type="submit"
          disabled={pipelineBusy}
          className="btn btn-copper btn-sm shrink-0"
        >
          {pipelineBusy ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Plus size={13} />
          )}
          Crear
        </button>
      </form>
    </div>
  )
}
