'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { useMediaQuery } from '@/hooks/use-media-query'
import {
  computeEdgePath,
  computeLayers,
  computeNodePositions,
  type FlowEdge,
  type FlowOrientation,
} from '@/features/configuracion/lib/flow-layout'
import { FlujosToolbar } from './flujos-toolbar'
import { FlowCanvas } from './flow-canvas'
import { FlowList } from './flow-list'
import { FlowInspector } from './flow-inspector'
import { NewStateForm } from './new-state-form'
import type { VehicleState, VehicleStateTransition } from '@/types/database'

type ActionResult = { ok?: boolean; error?: string }

export type UpdateStatePatch = {
  name?: string
  color?: string
  is_initial?: boolean
  is_final?: boolean
  sort_order?: number
}

const ZOOM_MIN = 0.5
const ZOOM_MAX = 1.2
const ZOOM_STEP = 0.15

export function FlujosScreen({
  states,
  transitions,
  onCreate,
  onUpdate,
  onAddTransition,
  onRemoveTransition,
}: {
  states: VehicleState[]
  transitions: VehicleStateTransition[]
  onCreate: (fd: FormData) => Promise<ActionResult>
  onUpdate: (id: string, patch: UpdateStatePatch) => Promise<ActionResult>
  onAddTransition: (fromId: string, toId: string) => Promise<ActionResult>
  onRemoveTransition: (id: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const isMobile = useMediaQuery('(max-width: 767px)')

  const [flowMode, setFlowMode] = useState<'graph' | 'list'>('graph')
  const [flowDir, setFlowDir] = useState<FlowOrientation>('h')
  const [zoom, setZoom] = useState(0.85)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [newStateOpen, setNewStateOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dir: FlowOrientation = isMobile ? 'v' : flowDir
  const selected = states.find((s) => s.id === selectedId) ?? null

  const layers = useMemo(
    () => computeLayers(states, transitions),
    [states, transitions],
  )
  const unreachableLayer = layers.bands.filter((b) => b.layer !== null).length
  const layout = useMemo(
    () => computeNodePositions(states, layers, unreachableLayer, dir, isMobile),
    [states, layers, unreachableLayer, dir, isMobile],
  )

  const edges = useMemo(() => {
    const list: { edge: FlowEdge; tone: 'neutral' | 'out' | 'in' }[] = []
    for (const t of transitions) {
      const from = layout.positions.get(t.from_state_id)
      const to = layout.positions.get(t.to_state_id)
      if (from && to) {
        list.push({ edge: computeEdgePath(from, to, dir), tone: 'neutral' })
      }
    }
    if (selectedId) {
      for (const t of transitions) {
        const from = layout.positions.get(t.from_state_id)
        const to = layout.positions.get(t.to_state_id)
        if (!from || !to) {
          continue
        }
        if (t.from_state_id === selectedId) {
          list.push({ edge: computeEdgePath(from, to, dir), tone: 'out' })
        }
        if (t.to_state_id === selectedId) {
          list.push({ edge: computeEdgePath(from, to, dir), tone: 'in' })
        }
      }
    }
    return list
  }, [transitions, layout.positions, dir, selectedId])

  const relatedIds = useMemo(() => {
    const ids = new Set<string>()
    if (!selectedId) {
      return ids
    }
    for (const t of transitions) {
      if (t.from_state_id === selectedId) {
        ids.add(t.to_state_id)
      }
      if (t.to_state_id === selectedId) {
        ids.add(t.from_state_id)
      }
    }
    return ids
  }, [transitions, selectedId])

  const bands = dir === 'h' ? layers.bands : []

  async function runMutation(fn: () => Promise<ActionResult>) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  async function handleCreate(fd: FormData) {
    setBusy(true)
    setError(null)
    const res = await onCreate(fd)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    setNewStateOpen(false)
    router.refresh()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FlujosToolbar
          mode={flowMode}
          dir={dir}
          zoom={zoom}
          isMobile={isMobile}
          onModeChange={setFlowMode}
          onDirChange={setFlowDir}
          onZoomIn={() => setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}
          onZoomOut={() => setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}
        />
        <button
          type="button"
          onClick={() => setNewStateOpen(true)}
          className="btn btn-copper btn-sm"
        >
          <Plus size={15} /> Nuevo estado
        </button>
      </div>

      <div className="relative">
        <div className="min-w-0 md:pr-[318px]">
          {flowMode === 'graph' ? (
            <FlowCanvas
              states={states}
              bands={bands}
              positions={layout.positions}
              canvasW={layout.canvasW}
              canvasH={layout.canvasH}
              edges={edges}
              zoom={zoom}
              isMobile={isMobile}
              selectedId={selectedId}
              relatedIds={relatedIds}
              onSelect={setSelectedId}
            />
          ) : (
            <FlowList
              states={states}
              transitions={transitions}
              selectedId={selectedId}
              busy={busy}
              onSelect={setSelectedId}
              onRemoveTransition={(id) =>
                runMutation(() => onRemoveTransition(id))
              }
            />
          )}
        </div>

        <div className="mt-3 md:absolute md:top-0 md:right-0 md:mt-0 md:w-[302px]">
          <FlowInspector
            selected={selected}
            states={states}
            transitions={transitions}
            busy={busy}
            error={error}
            onClear={() => setSelectedId(null)}
            onUpdate={(id, patch) => runMutation(() => onUpdate(id, patch))}
            onAddTransition={(fromId, toId) =>
              runMutation(() => onAddTransition(fromId, toId))
            }
            onRemoveTransition={(id) =>
              runMutation(() => onRemoveTransition(id))
            }
          />
        </div>
      </div>

      <NewStateForm
        open={newStateOpen}
        busy={busy}
        error={error}
        nextSortOrder={states.length}
        onClose={() => setNewStateOpen(false)}
        onSubmit={handleCreate}
      />
    </div>
  )
}
