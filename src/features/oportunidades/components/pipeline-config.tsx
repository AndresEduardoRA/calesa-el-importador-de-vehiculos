'use client'

import { useState, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { Drawer } from '@/components/ui/drawer'
import { useConfirm } from '@/components/ui/use-confirm'
import type {
  Pipeline,
  PipelineStage,
  PipelineTransition,
} from '@/types/database'
import { StageInput } from '@/features/oportunidades/actions/pipeline-actions'
import { StagesTab } from './pipeline-config/stages-tab'
import { TransitionsTab } from './pipeline-config/transitions-tab'
import { PipelinesTab } from './pipeline-config/pipelines-tab'

type ActionResult = { ok?: boolean; error?: string }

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
  const pathname = usePathname()
  const params = useSearchParams()
  const [, startTransition] = useTransition()
  const { confirm, dialog } = useConfirm()

  /**
   * Navega dentro de `/leads?vista=oportunidades` conservando el filtro
   * compartido con la vista lista. `pipelineId = null` vuelve al embudo por
   * defecto (quita el param).
   */
  function goToPipeline(pipelineId: string | null) {
    const next = new URLSearchParams(params.toString())
    if (pipelineId != null) {
      next.set('pipeline', pipelineId)
    } else {
      next.delete('pipeline')
    }
    next.delete('page')
    router.push(`${pathname}?${next.toString()}`)
  }

  const [tab, setTab] = useState<'pipelines' | 'stages' | 'transitions'>(
    'stages',
  )
  const [pipelines, setPipelines] = useState(initialPipelines)
  const [stages, setStages] = useState(initialStages)
  const [transitions, setTransitions] = useState(initialTransitions)

  // Sincroniza con los props cuando cambian (tras router.refresh()),
  // ajustando el estado durante el render en vez de en un efecto.
  const [prevInitialPipelines, setPrevInitialPipelines] =
    useState(initialPipelines)
  if (initialPipelines !== prevInitialPipelines) {
    setPrevInitialPipelines(initialPipelines)
    setPipelines(initialPipelines)
  }
  const [prevInitialStages, setPrevInitialStages] = useState(initialStages)
  if (initialStages !== prevInitialStages) {
    setPrevInitialStages(initialStages)
    setStages(initialStages)
  }
  const [prevInitialTransitions, setPrevInitialTransitions] =
    useState(initialTransitions)
  if (initialTransitions !== prevInitialTransitions) {
    setPrevInitialTransitions(initialTransitions)
    setTransitions(initialTransitions)
  }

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
      goToPipeline(res.id)
    }
  }

  function startEditPipeline(id: string, name: string) {
    setEditingPipelineId(id)
    setEditingPipelineName(name)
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
      goToPipeline(null)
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

  async function handleClearAllTransitions() {
    const res = await onClearTransitions()
    if (res.error) {
      toast.error(res.error)
      return
    }
    setTransitions([])
    toast.success('Transiciones libres activadas')
    startTransition(() => router.refresh())
  }

  const realTransitions = transitions.filter((t) => t.id !== '__placeholder__')
  const showFree = freeMode && transitions.length === 0
  const isFreeMode =
    realTransitions.length === 0 &&
    !transitions.some((t) => t.id === '__placeholder__')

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

      {tab === 'stages' && (
        <StagesTab
          stages={stages}
          maxOrder={maxOrder}
          addingStage={addingStage}
          setAddingStage={setAddingStage}
          editingStageId={editingStageId}
          setEditingStageId={setEditingStageId}
          onCreateStage={handleCreateStage}
          onUpdateStage={handleUpdateStage}
          onDeleteStage={handleDeleteStage}
          onReorder={handleReorder}
        />
      )}

      {tab === 'transitions' && (
        <TransitionsTab
          stages={stages}
          transitions={transitions}
          isFreeMode={isFreeMode}
          showFree={showFree}
          realTransitions={realTransitions}
          onToggleFree={handleToggleFree}
          onSetTransition={handleSetTransition}
          onClearAll={handleClearAllTransitions}
        />
      )}

      {tab === 'pipelines' && (
        <PipelinesTab
          pipelines={pipelines}
          selectedPipelineId={selectedPipelineId}
          pipelineBusy={pipelineBusy}
          editingPipelineId={editingPipelineId}
          editingPipelineName={editingPipelineName}
          setEditingPipelineName={setEditingPipelineName}
          onStartEdit={startEditPipeline}
          onCancelEdit={() => setEditingPipelineId(null)}
          onRename={handleRenamePipeline}
          onSetDefault={handleSetDefault}
          onDelete={handleDeletePipeline}
          newPipelineName={newPipelineName}
          setNewPipelineName={setNewPipelineName}
          onCreate={handleCreatePipeline}
        />
      )}
    </Drawer>
  )
}
