'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, Plus, RotateCw, TriangleAlert } from 'lucide-react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  buildFlowModel,
  type FlowRequirement,
} from '@/features/configuracion/lib/flow-model'
import type { FlujosData } from '@/features/configuracion/queries/flujos'
import type { FlujosAuditRow } from '@/features/configuracion/queries/flujos-audit'
import { FlowChain } from './flow-chain'
import { FlowChecks } from './flow-checks'
import { FlowHistory } from './flow-history'
import { FlowInspector } from './flow-inspector'
import { FlowList } from './flow-list'
import { NewStateForm } from './new-state-form'

type ActionResult = { ok?: boolean; error?: string }

export type UpdateStatePatch = {
  name?: string
  color?: string
  is_initial?: boolean
  is_final?: boolean
  sort_order?: number
}

type View = 'camino' | 'lista' | 'historial'

const VIEWS = [
  { value: 'camino', label: 'El camino' },
  { value: 'lista', label: 'Lista' },
  { value: 'historial', label: 'Historial de cambios' },
] as const

export type UpdateStateClientVisibilityPatch = {
  is_client_visible?: boolean
  client_label?: string | null
  client_description?: string | null
}

export interface FlujosActions {
  onCreate: (fd: FormData) => Promise<ActionResult>
  onUpdate: (
    id: string,
    patch: UpdateStatePatch,
    expectedUpdatedAt?: string,
  ) => Promise<ActionResult>
  onUpdateClientVisibility: (
    id: string,
    patch: UpdateStateClientVisibilityPatch,
  ) => Promise<ActionResult>
  onAddTransition: (fromId: string, toId: string) => Promise<ActionResult>
  onRemoveTransition: (id: string) => Promise<ActionResult>
  onAddRequirement: (
    stateId: string,
    documentTypeId: string,
  ) => Promise<ActionResult>
  onSetRequirementBlocking: (
    id: string,
    isBlocking: boolean,
  ) => Promise<ActionResult>
  onRemoveRequirement: (id: string) => Promise<ActionResult>
  onRenameDocumentType: (id: string, name: string) => Promise<ActionResult>
}

export function FlujosScreen({
  data,
  audit,
  canWrite,
  actions,
}: {
  data: FlujosData
  audit: FlujosAuditRow[]
  canWrite: boolean
  actions: FlujosActions
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [pending, startTransition] = useTransition()

  const [view, setView] = useState<View>('camino')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [newStateOpen, setNewStateOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)

  const model = useMemo(
    () =>
      buildFlowModel({
        states: data.states,
        transitions: data.transitions,
        requirements: data.requirements,
        documentTypes: data.documentTypes,
        vehicleCounts: data.vehicleCounts,
        historyCounts: data.historyCounts,
        durations: data.durations,
        staleDefaultDays: data.staleDefaultDays,
      }),
    [data],
  )

  const selected = selectedId ? (model.byId.get(selectedId) ?? null) : null

  /**
   * Toda mutación pasa por acá. Si la RPC devuelve el conflicto de edición
   * concurrente, además del mensaje se levanta `stale`, que ofrece recargar:
   * la pantalla que quedó atrás no puede seguir guardando sin releer, o vuelve
   * a pisar lo mismo.
   */
  function runMutation(fn: () => Promise<ActionResult>) {
    setError(null)
    startTransition(async () => {
      const res = await fn()
      if (res.error) {
        setError(res.error)
        setStale(/cambió en otra pestaña/i.test(res.error))
        return
      }
      setStale(false)
      router.refresh()
    })
  }

  async function handleRemoveRequirement(r: FlowRequirement) {
    const ok = await confirm(
      r.isBlocking
        ? `«${r.documentTypeName}» hoy bloquea la entrada a esta fase. Al quitarlo, los vehículos van a poder entrar sin ese documento. ¿Lo quitás?`
        : `¿Quitar «${r.documentTypeName}» de los documentos que se esperan en esta fase?`,
      { title: 'Quitar requisito', confirmLabel: 'Quitar' },
    )
    if (ok) {
      runMutation(() => actions.onRemoveRequirement(r.id))
    }
  }

  async function handleSetBlocking(id: string, isBlocking: boolean) {
    if (isBlocking) {
      const ok = await confirm(
        'Al marcarlo como bloqueante, ningún vehículo va a poder entrar a esta fase sin ese documento aprobado. Los que ya están adentro no se tocan, pero los que vienen atrás se frenan hasta que alguien cargue y apruebe el documento de cada uno.',
        { title: 'Hacer que bloquee', confirmLabel: 'Sí, que bloquee' },
      )
      if (!ok) {
        return
      }
    }
    runMutation(() => actions.onSetRequirementBlocking(id, isBlocking))
  }

  async function handleRemoveTransition(id: string, name: string) {
    const ok = await confirm(
      `¿Quitar la salida hacia «${name}»? Los vehículos que estén en esta fase pierden ese destino.`,
      { title: 'Quitar salida', confirmLabel: 'Quitar' },
    )
    if (ok) {
      runMutation(() => actions.onRemoveTransition(id))
    }
  }

  function handleCreate(fd: FormData) {
    setError(null)
    startTransition(async () => {
      const res = await actions.onCreate(fd)
      if (res.error) {
        setError(res.error)
        return
      }
      setNewStateOpen(false)
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          options={VIEWS}
          value={view}
          onChange={(v) => setView(v as View)}
          size="sm"
          ariaLabel="Vista de la configuración del flujo"
        />
        {canWrite ? (
          <button
            type="button"
            onClick={() => setNewStateOpen(true)}
            className="btn btn-copper btn-sm"
          >
            <Plus size={15} /> Nueva fase
          </button>
        ) : (
          <span className="badge badge-copper">
            <Eye size={12} /> Solo lectura
          </span>
        )}
      </div>

      {!canWrite && (
        <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-faint)">
          Podés ver cómo está armado el flujo —es lo que explica por qué un
          vehículo está trabado— pero configurarlo queda en el rol dueño.
        </p>
      )}

      {error && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-(--color-rust-ink)/30 bg-(--color-rust-soft) px-3.5 py-2.5">
          <TriangleAlert
            size={15}
            className="flex-none text-(--color-rust-ink)"
          />
          <p className="m-0 min-w-0 flex-1 text-[12.5px] text-(--color-rust-ink)">
            {error}
          </p>
          {stale && (
            <button
              type="button"
              onClick={() => {
                setError(null)
                setStale(false)
                router.refresh()
              }}
              className="btn btn-ghost btn-sm"
            >
              <RotateCw size={13} /> Recargar
            </button>
          )}
        </div>
      )}

      <FlowChecks checks={model.checks} />

      {view === 'historial' ? (
        <FlowHistory rows={audit} />
      ) : (
        <div className="relative">
          <div className="min-w-0 lg:pr-[360px]">
            {view === 'camino' ? (
              <FlowChain
                model={model}
                selectedId={selectedId}
                showRequirements
                onSelect={setSelectedId}
              />
            ) : (
              <FlowList
                model={model}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            )}
          </div>

          <div className="mt-3 lg:absolute lg:top-0 lg:right-0 lg:mt-0 lg:w-[344px]">
            <FlowInspector
              vm={selected}
              model={model}
              documentTypes={data.documentTypes}
              canWrite={canWrite}
              busy={pending}
              onClear={() => setSelectedId(null)}
              onUpdate={(id, patch) =>
                runMutation(() =>
                  actions.onUpdate(
                    id,
                    patch,
                    model.byId.get(id)?.state.updated_at,
                  ),
                )
              }
              onUpdateClientVisibility={(id, patch) =>
                runMutation(() => actions.onUpdateClientVisibility(id, patch))
              }
              onAddTransition={(fromId, toId) =>
                runMutation(() => actions.onAddTransition(fromId, toId))
              }
              onRemoveTransition={(id) => {
                const target = selected?.outgoing.find(
                  (o) => o.transitionId === id,
                )
                void handleRemoveTransition(id, target?.state.name ?? '')
              }}
              onAddRequirement={(stateId, docId) =>
                runMutation(() => actions.onAddRequirement(stateId, docId))
              }
              onSetRequirementBlocking={(id, isBlocking) => {
                void handleSetBlocking(id, isBlocking)
              }}
              onRemoveRequirement={(r) => {
                void handleRemoveRequirement(r)
              }}
              onRenameDocumentType={(id, name) =>
                runMutation(() => actions.onRenameDocumentType(id, name))
              }
            />
          </div>
        </div>
      )}

      {canWrite && (
        <NewStateForm
          open={newStateOpen}
          busy={pending}
          error={error}
          nextSortOrder={
            Math.max(0, ...data.states.map((s) => s.sort_order)) + 10
          }
          onClose={() => setNewStateOpen(false)}
          onSubmit={handleCreate}
        />
      )}

      {dialog}
    </div>
  )
}
