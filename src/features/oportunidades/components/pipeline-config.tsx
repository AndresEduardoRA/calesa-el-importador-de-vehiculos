'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Plus,
  Loader2,
  Pencil,
  Trash2,
  Check,
  Star,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { Field } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import type {
  Pipeline,
  PipelineStage,
  PipelineTransition,
} from '@/types/database'
import { StageInput } from '@/features/oportunidades/actions/pipeline-actions'

type ActionResult = { ok?: boolean; error?: string }

const PRESET_COLORS = [
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#3b82f6',
  '#06b6d4',
  '#64748b',
  '#a16207',
]

function ColorPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (c: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {PRESET_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className="h-6 w-6 rounded-full border-2 transition-transform hover:scale-110"
          style={{
            background: c,
            borderColor: value === c ? '#000' : 'transparent',
          }}
          title={c}
        />
      ))}
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-6 w-8 cursor-pointer rounded border border-(--color-line) p-0"
        title="Color personalizado"
      />
    </div>
  )
}

// ── Stage form (create/edit) ───────────────────────────────────────────────────

function StageForm({
  initial,
  maxOrder,
  onSubmit,
  onCancel,
}: {
  initial?: PipelineStage
  maxOrder: number
  onSubmit: (data: StageInput) => Promise<ActionResult>
  onCancel: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [color, setColor] = useState(initial?.color ?? PRESET_COLORS[0]!)
  const [isInitial, setIsInitial] = useState(initial?.is_initial ?? false)
  const [isWon, setIsWon] = useState(initial?.is_won ?? false)
  const [isLost, setIsLost] = useState(initial?.is_lost ?? false)
  const [order, setOrder] = useState(initial?.sort_order ?? maxOrder + 10)
  const [saving, setSaving] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      return
    }
    setSaving(true)
    const res = await onSubmit({
      name: name.trim(),
      color,
      is_initial: isInitial,
      is_won: isWon,
      is_lost: isLost,
      sort_order: order,
    })
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    onCancel()
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
    >
      <Field label="Nombre">
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej. Propuesta enviada"
          autoFocus
          required
        />
      </Field>

      <div>
        <p className="label mb-1.5">Color</p>
        <ColorPicker value={color} onChange={setColor} />
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <Field label="Orden">
          <input
            type="number"
            className="input w-20"
            value={order}
            onChange={(e) => setOrder(Number(e.target.value))}
            min={0}
          />
        </Field>
        <div className="flex gap-4 pt-5 text-sm">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isInitial}
              onChange={(e) => setIsInitial(e.target.checked)}
              className="rounded"
            />
            Inicial
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isWon}
              onChange={(e) => {
                setIsWon(e.target.checked)
                if (e.target.checked) {
                  setIsLost(false)
                }
              }}
              className="rounded"
            />
            Ganada
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isLost}
              onChange={(e) => {
                setIsLost(e.target.checked)
                if (e.target.checked) {
                  setIsWon(false)
                }
              }}
              className="rounded"
            />
            Perdida
          </label>
        </div>
      </div>

      <div className="flex gap-2 border-t border-(--color-line) pt-2">
        <button
          type="submit"
          disabled={saving}
          className="btn btn-copper btn-sm"
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          {initial ? 'Guardar' : 'Crear etapa'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}

// ── Main PipelineConfig modal ──────────────────────────────────────────────────

export function PipelineConfig({
  open,
  onClose,
  pipelines: initialPipelines,
  selectedPipelineId,
  stages: initialStages,
  transitions: initialTransitions,
  onCreatePipeline,
  onUpdatePipeline,
  onDeletePipeline,
  onCreateStage,
  onUpdateStage,
  onDeleteStage,
  onSetTransition,
  onClearTransitions,
}: {
  open: boolean
  onClose: () => void
  pipelines: Pipeline[]
  selectedPipelineId: string
  stages: PipelineStage[]
  transitions: PipelineTransition[]
  onCreatePipeline: (name: string) => Promise<ActionResult & { id?: string }>
  onUpdatePipeline: (
    id: string,
    patch: { name?: string; is_default?: boolean },
  ) => Promise<ActionResult>
  onDeletePipeline: (id: string) => Promise<ActionResult>
  onCreateStage: (data: StageInput) => Promise<ActionResult & { id?: string }>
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
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const { confirm, dialog } = useConfirm()

  const [tab, setTab] = useState<'pipelines' | 'stages' | 'transitions'>(
    'stages',
  )
  const [pipelines, setPipelines] = useState(initialPipelines)
  const [stages, setStages] = useState(initialStages)
  const [transitions, setTransitions] = useState(initialTransitions)

  useEffect(() => {
    setPipelines(initialPipelines)
  }, [initialPipelines])
  useEffect(() => {
    setStages(initialStages)
  }, [initialStages])
  useEffect(() => {
    setTransitions(initialTransitions)
  }, [initialTransitions])

  const freeMode = transitions.length === 0

  // Pipeline editing
  const [newPipelineName, setNewPipelineName] = useState('')
  const [editingPipelineId, setEditingPipelineId] = useState<string | null>(
    null,
  )
  const [editingPipelineName, setEditingPipelineName] = useState('')
  const [pipelineBusy, setPipelineBusy] = useState(false)

  // Stage editing
  const [addingStage, setAddingStage] = useState(false)
  const [editingStageId, setEditingStageId] = useState<string | null>(null)

  async function handleCreatePipeline(e: React.FormEvent) {
    e.preventDefault()
    const name = newPipelineName.trim()
    if (!name) {
      return
    }
    setPipelineBusy(true)
    const res = await onCreatePipeline(name)
    setPipelineBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setNewPipelineName('')
    toast.success('Embudo creado')
    startTransition(() => router.refresh())
    if (res.id) {
      router.push(`/oportunidades?pipeline=${res.id}`)
    }
  }

  async function handleRenamePipeline(id: string) {
    const name = editingPipelineName.trim()
    if (!name) {
      return
    }
    setPipelineBusy(true)
    const res = await onUpdatePipeline(id, { name })
    setPipelineBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setPipelines((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)))
    setEditingPipelineId(null)
    toast.success('Embudo renombrado')
    startTransition(() => router.refresh())
  }

  async function handleSetDefault(id: string) {
    setPipelineBusy(true)
    const res = await onUpdatePipeline(id, { is_default: true })
    setPipelineBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setPipelines((prev) => prev.map((p) => ({ ...p, is_default: p.id === id })))
    toast.success('Embudo predeterminado')
    startTransition(() => router.refresh())
  }

  async function handleDeletePipeline(id: string) {
    if (
      !(await confirm(
        '¿Eliminar este embudo y todas sus etapas? Esta acción no se puede deshacer.',
      ))
    ) {
      return
    }
    setPipelineBusy(true)
    const res = await onDeletePipeline(id)
    setPipelineBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setPipelines((prev) => prev.filter((p) => p.id !== id))
    toast.success('Embudo eliminado')
    startTransition(() => router.refresh())
    if (id === selectedPipelineId) {
      router.push('/oportunidades')
    }
  }

  // Stage handlers
  const maxOrder = Math.max(0, ...stages.map((s) => s.sort_order))

  async function handleCreateStage(data: StageInput) {
    const res = await onCreateStage(data)
    if (res.error) {
      return res
    }
    startTransition(() => router.refresh())
    return res
  }

  async function handleUpdateStage(stageId: string, data: StageInput) {
    const res = await onUpdateStage(stageId, data)
    if (res.error) {
      return res
    }
    setEditingStageId(null)
    startTransition(() => router.refresh())
    return res
  }

  async function handleDeleteStage(stageId: string) {
    if (!(await confirm('¿Eliminar esta etapa?'))) {
      return
    }
    const res = await onDeleteStage(stageId)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setStages((prev) => prev.filter((s) => s.id !== stageId))
    toast.success('Etapa eliminada')
    startTransition(() => router.refresh())
  }

  async function handleReorder(stageId: string, dir: 'up' | 'down') {
    const idx = stages.findIndex((s) => s.id === stageId)
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= stages.length) {
      return
    }
    const a = stages[idx]
    const b = stages[swapIdx]
    if (!a || !b) {
      return
    }
    // Swap sort_orders
    const [aOrder, bOrder] = [a.sort_order, b.sort_order]
    // Optimistic
    setStages((prev) =>
      prev
        .map((s) =>
          s.id === a.id
            ? { ...s, sort_order: bOrder }
            : s.id === b.id
              ? { ...s, sort_order: aOrder }
              : s,
        )
        .sort((x, y) => x.sort_order - y.sort_order),
    )
    await Promise.all([
      onUpdateStage(a.id, { sort_order: bOrder }),
      onUpdateStage(b.id, { sort_order: aOrder }),
    ])
    startTransition(() => router.refresh())
  }

  // Transition handlers
  async function handleToggleFree(free: boolean) {
    if (free) {
      const res = await onClearTransitions()
      if (res.error) {
        toast.error(res.error)
        return
      }
      setTransitions([])
      toast.success('Transiciones libres activadas')
    } else {
      // Add at least one dummy to switch to restricted mode:
      // We don't add anything, just show the matrix (still empty = restricted with no paths)
      // Actually: switch to restricted = don't add anything; the matrix shows no checks.
      // The constraint is: if transitions table has rows → restricted. 0 rows → free.
      // To switch to restricted, we need at least 1 row.
      // Instead, we'll just show the matrix and let the user add transitions.
      // For now, add a placeholder that sets one initial→initial transition (user can customize).
      toast.info('Activa las transiciones permitidas en la matriz de abajo.')
      setTransitions([
        {
          id: '__placeholder__',
          pipeline_id: selectedPipelineId,
          from_stage_id: '__',
          to_stage_id: '__',
          created_by: null,
          created_at: '',
        },
      ])
    }
    startTransition(() => router.refresh())
  }

  async function handleSetTransition(
    fromId: string,
    toId: string,
    enabled: boolean,
  ) {
    const res = await onSetTransition(fromId, toId, enabled)
    if (res.error) {
      toast.error(res.error)
      return
    }
    if (enabled) {
      setTransitions((prev) => [
        ...prev.filter(
          (t) => !(t.from_stage_id === fromId && t.to_stage_id === toId),
        ),
        {
          id: `${fromId}-${toId}`,
          pipeline_id: selectedPipelineId,
          from_stage_id: fromId,
          to_stage_id: toId,
          created_by: null,
          created_at: '',
        },
      ])
    } else {
      setTransitions((prev) =>
        prev.filter(
          (t) => !(t.from_stage_id === fromId && t.to_stage_id === toId),
        ),
      )
    }
    startTransition(() => router.refresh())
  }

  const realTransitions = transitions.filter((t) => t.id !== '__placeholder__')
  const effectiveFreeMode =
    transitions.filter((t) => t.id !== '__placeholder__').length === 0 &&
    transitions.every((t) => t.id !== '__placeholder__' || freeMode)
  const showFree = freeMode && transitions.length === 0
  const showMatrix =
    !showFree || transitions.some((t) => t.id === '__placeholder__')

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Configurar embudo"
      side="right"
      size="xl"
    >
      {dialog}
      {/* Tabs */}
      <div className="mb-4 flex gap-1 border-b border-(--color-line) -mx-4 -mt-1 px-4">
        {(['stages', 'transitions', 'pipelines'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`pb-2 px-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              tab === t
                ? 'border-(--color-copper) text-(--color-copper)'
                : 'border-transparent text-(--color-ink-soft) hover:text-(--color-ink)'
            }`}
          >
            {t === 'stages'
              ? 'Etapas'
              : t === 'transitions'
                ? 'Transiciones'
                : 'Embudos'}
          </button>
        ))}
      </div>

      {/* ── Tab: Stages ── */}
      {tab === 'stages' && (
        <div className="space-y-2">
          {stages.map((stage, idx) => {
            const isEditing = editingStageId === stage.id
            return (
              <div key={stage.id}>
                {isEditing ? (
                  <StageForm
                    initial={stage}
                    maxOrder={maxOrder}
                    onSubmit={(data) => handleUpdateStage(stage.id, data)}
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
                    <span className="flex-1 text-sm font-medium">
                      {stage.name}
                    </span>
                    <div className="flex gap-1">
                      {stage.is_initial && (
                        <span className="badge text-[10px]">Inicial</span>
                      )}
                      {stage.is_won && (
                        <span className="badge badge-pine text-[10px]">
                          Ganada
                        </span>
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
                        onClick={() => handleReorder(stage.id, 'up')}
                        disabled={idx === 0}
                        className="btn btn-ghost btn-sm p-1 disabled:opacity-30"
                        title="Subir"
                      >
                        <ChevronUp size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReorder(stage.id, 'down')}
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
                        onClick={() => handleDeleteStage(stage.id)}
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
              onSubmit={handleCreateStage}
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
      )}

      {/* ── Tab: Transitions ── */}
      {tab === 'transitions' && (
        <div className="space-y-4">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <div
              onClick={() =>
                handleToggleFree(
                  !showFree &&
                    transitions.filter((t) => t.id !== '__placeholder__')
                      .length === 0,
                )
              }
              className={`relative h-5 w-9 rounded-full transition-colors ${
                transitions.filter((t) => t.id !== '__placeholder__').length ===
                  0 && !transitions.some((t) => t.id === '__placeholder__')
                  ? 'bg-(--color-copper)'
                  : 'bg-(--color-line-strong)'
              }`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                  transitions.filter((t) => t.id !== '__placeholder__')
                    .length === 0 &&
                  !transitions.some((t) => t.id === '__placeholder__')
                    ? 'translate-x-4'
                    : 'translate-x-0.5'
                }`}
              />
            </div>
            <span className="text-sm font-medium">Transiciones libres</span>
            <span className="text-xs text-(--color-ink-faint)">
              {transitions.filter((t) => t.id !== '__placeholder__').length ===
                0 && !transitions.some((t) => t.id === '__placeholder__')
                ? 'Cualquier movimiento está permitido'
                : 'Solo los pares marcados están permitidos'}
            </span>
          </label>

          {stages.length < 2 ? (
            <p className="text-sm text-(--color-ink-faint)">
              Necesitas al menos 2 etapas para configurar transiciones.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="pb-2 pr-3 text-left text-xs font-medium text-(--color-ink-soft)">
                      De → A
                    </th>
                    {stages.map((s) => (
                      <th
                        key={s.id}
                        className="pb-2 px-2 text-center text-xs font-medium"
                        style={{
                          color: s.is_won
                            ? '#16a34a'
                            : s.is_lost
                              ? '#dc2626'
                              : 'var(--color-ink-soft)',
                        }}
                      >
                        {s.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stages.map((from) => (
                    <tr
                      key={from.id}
                      className="border-t border-(--color-line)"
                    >
                      <td
                        className="py-1.5 pr-3 text-xs font-medium"
                        style={{
                          color: from.is_won
                            ? '#16a34a'
                            : from.is_lost
                              ? '#dc2626'
                              : undefined,
                        }}
                      >
                        {from.name}
                      </td>
                      {stages.map((to) => (
                        <td key={to.id} className="py-1.5 px-2 text-center">
                          {from.id === to.id ? (
                            <span className="text-(--color-ink-faint)">—</span>
                          ) : (
                            <input
                              type="checkbox"
                              checked={transitions.some(
                                (t) =>
                                  t.from_stage_id === from.id &&
                                  t.to_stage_id === to.id &&
                                  t.id !== '__placeholder__',
                              )}
                              onChange={(e) =>
                                handleSetTransition(
                                  from.id,
                                  to.id,
                                  e.target.checked,
                                )
                              }
                              className="h-4 w-4 cursor-pointer accent-(--color-copper)"
                            />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-(--color-ink-faint)">
                Fila = desde, columna = hacia. Marca los pares permitidos.
              </p>
            </div>
          )}

          {transitions.filter((t) => t.id !== '__placeholder__').length > 0 && (
            <button
              type="button"
              onClick={() => {
                onClearTransitions().then((res) => {
                  if (res.error) {
                    toast.error(res.error)
                    return
                  }
                  setTransitions([])
                  toast.success('Transiciones libres activadas')
                  startTransition(() => router.refresh())
                })
              }}
              className="btn btn-ghost btn-sm text-(--color-rust)"
            >
              <X size={13} /> Quitar todas las restricciones
            </button>
          )}
        </div>
      )}

      {/* ── Tab: Pipelines ── */}
      {tab === 'pipelines' && (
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
                          handleRenamePipeline(p.id)
                        }
                        if (e.key === 'Escape') {
                          setEditingPipelineId(null)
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
                          onClick={() => handleRenamePipeline(p.id)}
                          disabled={pipelineBusy}
                          className="btn btn-ghost btn-sm p-1 text-(--color-copper)"
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPipelineId(null)}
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
                            onClick={() => handleSetDefault(p.id)}
                            disabled={pipelineBusy}
                            className="btn btn-ghost btn-sm p-1"
                            title="Marcar como predeterminado"
                          >
                            <Star size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPipelineId(p.id)
                            setEditingPipelineName(p.name)
                          }}
                          className="btn btn-ghost btn-sm p-1"
                          title="Renombrar"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePipeline(p.id)}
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
            onSubmit={handleCreatePipeline}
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
      )}
    </Drawer>
  )
}
