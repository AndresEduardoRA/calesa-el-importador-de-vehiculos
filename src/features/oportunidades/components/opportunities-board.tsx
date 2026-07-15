'use client'

import { useRouter } from 'next/navigation'
import { useState, useRef } from 'react'
import {
  Loader2,
  ChevronRight,
  Car,
  User2,
  MessageSquare,
  Plus,
  X,
  Clock,
} from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import type {
  Opportunity,
  PipelineStage,
  PipelineTransition,
  FollowUpType,
} from '@/types/database'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import { followUpTypeLabel } from '@/lib/utils'
import { localInputToISO } from '@/lib/dates'
import { Modal } from '../../../components/ui/modal'

export type LastFollowUp = {
  id: string
  lead_id: string
  type: string
  summary: string
  happened_at: string
  is_reminder: boolean
  reminder_at: string | null
}

export type OppForBoard = Opportunity & {
  leadName: string
  leadId: string
  vehicleName: string | null
  vehicleId: string | null
}

type ActionResult = { ok?: boolean; error?: string }

// ── Quick follow-up form ──────────────────────────────────────────────────────

function FollowUpForm({
  leadId,
  onAdd,
  onClose,
}: {
  leadId: string
  onAdd: (leadId: string, fd: FormData) => Promise<ActionResult>
  onClose: () => void
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [type, setType] = useState<FollowUpType>('note')
  const [isReminder, setIsReminder] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('type', type)
    if (isReminder) {
      fd.set('is_reminder', 'on')
    }
    const ra = fd.get('reminder_at')
    if (typeof ra === 'string' && ra) {
      fd.set('reminder_at', localInputToISO(ra) ?? ra)
    }
    setSaving(true)
    const res = await onAdd(leadId, fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Seguimiento registrado')
    formRef.current?.reset()
    setIsReminder(false)
    onClose()
    router.refresh()
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="mt-2 space-y-2 border-t border-(--color-line) pt-2 text-xs"
    >
      <div className="flex flex-wrap gap-1">
        {(Object.entries(followUpTypeLabel) as [FollowUpType, string][]).map(
          ([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setType(v)}
              className={`rounded-full border px-2 py-0.5 font-medium transition-colors ${
                type === v
                  ? 'border-(--color-copper) bg-(--color-copper) text-white'
                  : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft)'
              }`}
            >
              {l}
            </button>
          ),
        )}
      </div>
      <input
        name="summary"
        required
        className="w-full rounded border border-(--color-line) bg-(--color-surface) px-2 py-1 text-xs outline-none focus:border-(--color-copper)"
        placeholder="Resumen del contacto…"
        autoFocus
      />
      <label className="flex cursor-pointer items-center gap-1.5 text-(--color-ink-soft)">
        <input
          type="checkbox"
          className="accent-(--color-copper)"
          checked={isReminder}
          onChange={(e) => setIsReminder(e.target.checked)}
        />
        Recordatorio
      </label>
      {isReminder && (
        <input
          name="reminder_at"
          type="datetime-local"
          required
          className="w-full rounded border border-(--color-line) bg-(--color-surface) px-2 py-1 text-xs outline-none focus:border-(--color-copper)"
        />
      )}
      <div className="flex gap-1">
        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-1 rounded bg-(--color-copper) px-2 py-1 text-white transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {saving && <Loader2 size={10} className="animate-spin" />} Guardar
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}

// ── Vehicle linker inline ─────────────────────────────────────────────────────

function VehicleLinker({
  opp,
  onLink,
  onUnlink,
  onClose,
}: {
  opp: OppForBoard
  onLink: (oppId: string, vehicleId: string) => Promise<ActionResult>
  onUnlink: (oppId: string) => Promise<ActionResult>
  onClose: () => void
}) {
  const router = useRouter()
  const [pick, setPick] = useState<VehiclePick>(
    opp.vehicleId
      ? { id: opp.vehicleId, name: opp.vehicleName ?? '', lot: '' }
      : null,
  )
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    let res: ActionResult
    if (pick) {
      res = await onLink(opp.id, pick.id)
    } else if (opp.vehicleId) {
      res = await onUnlink(opp.id)
    } else {
      onClose()
      return
    }
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(pick ? 'Vehículo vinculado' : 'Vehículo desvinculado')
    onClose()
    router.refresh()
  }

  return (
    <div className="mt-2 space-y-1.5 border-t border-(--color-line) pt-2">
      <VehicleCombobox
        value={pick}
        onChange={setPick}
        placeholder="Buscar vehículo…"
      />
      <div className="flex gap-1">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="flex items-center gap-1 rounded bg-(--color-copper) px-2 py-1 text-xs text-white transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {saving && <Loader2 size={10} className="animate-spin" />} Guardar
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-xs text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}

// ── Board ─────────────────────────────────────────────────────────────────────

export function OpportunitiesBoard({
  opportunities,
  stages,
  transitions,
  onChangeStage,
  onLinkVehicle,
  onUnlinkVehicle,
  onAddFollowUp,
  lastFollowUpByLead,
}: {
  opportunities: OppForBoard[]
  stages: PipelineStage[]
  transitions: PipelineTransition[]
  onChangeStage: (
    oppId: string,
    toStageId: string,
    note: string | null,
  ) => Promise<ActionResult>
  onLinkVehicle: (oppId: string, vehicleId: string) => Promise<ActionResult>
  onUnlinkVehicle: (oppId: string) => Promise<ActionResult>
  onAddFollowUp: (leadId: string, fd: FormData) => Promise<ActionResult>
  lastFollowUpByLead: Map<string, LastFollowUp>
}) {
  const router = useRouter()
  // Optimistic mirror of the server-provided opportunities. `router.refresh()`
  // can coalesce a second consecutive refresh against the server action's own
  // revalidation, so the props stop updating after the first move even though
  // the DB keeps changing. We update this locally on every move and re-sync
  // whenever fresh props arrive.
  const [opps, setOpps] = useState(opportunities)
  const [prevOpps, setPrevOpps] = useState(opportunities)
  if (prevOpps !== opportunities) {
    // Fresh server props arrived — re-sync the optimistic mirror. Adjusting
    // state during render (rather than in an effect) is the recommended pattern.
    setPrevOpps(opportunities)
    setOpps(opportunities)
  }
  const [dragging, setDragging] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showFollowUp, setShowFollowUp] = useState<string | null>(null)
  const [showVehicleLinker, setShowVehicleLinker] = useState<string | null>(
    null,
  )

  const freeMovement = transitions.length === 0

  function getTargets(opp: OppForBoard): PipelineStage[] {
    if (freeMovement) {
      return stages.filter((s) => s.id !== opp.stage_id)
    }
    const allowed = transitions
      .filter((t) => t.from_stage_id === opp.stage_id)
      .map((t) => t.to_stage_id)
    return stages.filter((s) => allowed.includes(s.id))
  }

  function isDropAllowed(opp: OppForBoard, toStageId: string): boolean {
    if (opp.stage_id === toStageId) {
      return false
    }
    if (freeMovement) {
      return true
    }
    return transitions.some(
      (t) => t.from_stage_id === opp.stage_id && t.to_stage_id === toStageId,
    )
  }

  async function moveTo(oppId: string, toStageId: string) {
    setBusy(oppId)
    setError(null)
    // Optimistic move so the UI reflects the change immediately and stays
    // correct even if the subsequent refresh is a no-op.
    setOpps((prev) =>
      prev.map((o) => (o.id === oppId ? { ...o, stage_id: toStageId } : o)),
    )
    const res = await onChangeStage(oppId, toStageId, null)
    setBusy(null)
    if (res.error) {
      setError(res.error)
      setOpps(opportunities) // revert to server truth
      return
    }
    router.refresh()
  }

  const byStage = new Map<string, OppForBoard[]>(stages.map((s) => [s.id, []]))
  for (const opp of opps) {
    if (!byStage.has(opp.stage_id)) {
      byStage.set(opp.stage_id, [])
    }
    byStage.get(opp.stage_id)!.push(opp)
  }

  return (
    <div className="space-y-3">
      {error && (
        <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
          {error}
        </p>
      )}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {stages.map((stage) => {
          const cards = byStage.get(stage.id) ?? []
          const isWon = stage.is_won
          const isLost = stage.is_lost
          const borderColor = isWon
            ? '#22c55e'
            : isLost
              ? '#ef4444'
              : (stage.color ?? 'var(--color-line)')
          const dotColor = isWon
            ? '#22c55e'
            : isLost
              ? '#ef4444'
              : (stage.color ?? 'var(--color-ink-faint)')

          return (
            <div
              key={stage.id}
              className="flex w-64 shrink-0 flex-col rounded-xl border border-(--color-line) bg-(--color-surface-2)"
              onDragOver={(e) => e.preventDefault()}
              onDrop={async (e) => {
                e.preventDefault()
                const oppId = e.dataTransfer.getData('oppId')
                if (!oppId) {
                  return
                }
                const opp = opps.find((o) => o.id === oppId)
                if (!opp) {
                  return
                }
                if (!isDropAllowed(opp, stage.id)) {
                  setError(
                    'Movimiento no permitido por las reglas de transición.',
                  )
                  setDragging(null)
                  return
                }
                setDragging(null)
                await moveTo(oppId, stage.id)
              }}
            >
              {/* Column header */}
              <div
                className="flex items-center gap-2 rounded-t-xl border-b border-(--color-line) px-3 py-2.5"
                style={{ borderTopColor: borderColor, borderTopWidth: 3 }}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: dotColor }}
                />
                <span className="flex-1 truncate text-sm font-semibold">
                  {stage.name}
                </span>
                <span className="rounded-full bg-(--color-surface) px-1.5 py-0.5 text-[11px] font-medium text-(--color-ink-faint)">
                  {cards.length}
                </span>
                {isWon && (
                  <span className="rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-medium text-green-700">
                    Ganada
                  </span>
                )}
                {isLost && (
                  <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                    Perdida
                  </span>
                )}
              </div>

              {/* Cards */}
              <div
                className="flex flex-col gap-2 overflow-y-auto p-2"
                style={{ maxHeight: '70vh' }}
              >
                {cards.length === 0 ? (
                  <p className="py-4 text-center text-xs text-(--color-ink-faint)">
                    Vacío
                  </p>
                ) : (
                  cards.map((opp) => {
                    const targets = getTargets(opp)
                    const isBusy = busy === opp.id
                    const isDragging = dragging === opp.id
                    const lastFu = lastFollowUpByLead.get(opp.lead_id)

                    return (
                      <div
                        key={opp.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('oppId', opp.id)
                          setDragging(opp.id)
                        }}
                        onDragEnd={() => setDragging(null)}
                        className={`rounded-lg border border-(--color-line) bg-(--color-surface) p-2.5 transition-opacity ${isDragging ? 'opacity-40' : ''}`}
                      >
                        {/* Lead */}
                        <Link
                          href={`/leads/${opp.leadId}`}
                          className="flex items-center gap-1 text-sm font-medium hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <User2
                            size={12}
                            className="shrink-0 text-(--color-ink-faint)"
                          />
                          <span className="truncate">{opp.leadName}</span>
                        </Link>

                        {/* Vehicle */}
                        {opp.vehicleId ? (
                          <Link
                            href={`/vehiculos/${opp.vehicleId}`}
                            className="mt-1 flex items-center gap-1 text-xs text-(--color-ink-soft) hover:underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Car size={11} className="shrink-0" />
                            <span className="truncate">{opp.vehicleName}</span>
                          </Link>
                        ) : null}

                        {opp.title && (
                          <p className="mt-1 text-xs text-(--color-ink-soft)">
                            {opp.title}
                          </p>
                        )}

                        {/* Last follow-up */}
                        {lastFu && (
                          <div className="mt-2 rounded bg-(--color-surface-2) px-2 py-1 text-[11px] text-(--color-ink-soft)">
                            <p className="truncate font-medium text-(--color-ink)">
                              {lastFu.summary}
                            </p>
                            {lastFu.is_reminder && lastFu.reminder_at && (
                              <p className="mt-0.5 flex items-center gap-1 text-(--color-copper)">
                                <Clock size={9} />
                                {new Date(
                                  lastFu.reminder_at,
                                ).toLocaleDateString('es-BO', {
                                  day: 'numeric',
                                  month: 'short',
                                })}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Stage move buttons */}
                        {targets.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {isBusy ? (
                              <Loader2
                                size={13}
                                className="animate-spin text-(--color-copper)"
                              />
                            ) : (
                              targets.map((tgt) => (
                                <button
                                  key={tgt.id}
                                  type="button"
                                  onClick={() => moveTo(opp.id, tgt.id)}
                                  className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-white transition-opacity hover:opacity-80"
                                  style={{
                                    background: tgt.is_won
                                      ? '#22c55e'
                                      : tgt.is_lost
                                        ? '#ef4444'
                                        : (tgt.color ?? 'var(--color-copper)'),
                                  }}
                                  title={`Mover a: ${tgt.name}`}
                                >
                                  <ChevronRight size={10} />
                                  {tgt.name}
                                </button>
                              ))
                            )}
                          </div>
                        )}

                        {/* Action buttons row */}
                        <div className="mt-2 flex items-center gap-1 border-t border-(--color-line) pt-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setShowFollowUp(
                                showFollowUp === opp.id ? null : opp.id,
                              )
                              setShowVehicleLinker(null)
                              // no-op
                            }}
                            className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${showFollowUp === opp.id ? 'bg-(--color-copper) text-white' : 'text-(--color-ink-soft) hover:bg-(--color-surface-2)'}`}
                            title="Agregar seguimiento"
                          >
                            <MessageSquare size={10} />
                            <Plus size={8} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowVehicleLinker(
                                showVehicleLinker === opp.id ? null : opp.id,
                              )
                              setShowFollowUp(null)
                              // no-op
                            }}
                            className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${showVehicleLinker === opp.id ? 'bg-(--color-copper) text-white' : opp.vehicleId ? 'text-(--color-copper)' : 'text-(--color-ink-soft) hover:bg-(--color-surface-2)'}`}
                            title={
                              opp.vehicleId
                                ? 'Cambiar/quitar vehículo'
                                : 'Vincular vehículo'
                            }
                          >
                            <Car size={10} />
                            {opp.vehicleId ? <X size={8} /> : <Plus size={8} />}
                          </button>
                        </div>

                        <Modal
                          open={showFollowUp === opp.id}
                          onClose={() => setShowFollowUp(null)}
                          title={`Agregar seguimiento para ${opp.leadName}`}
                        >
                          {/* Quick follow-up form */}
                          {showFollowUp === opp.id && (
                            <FollowUpForm
                              leadId={opp.lead_id}
                              onAdd={onAddFollowUp}
                              onClose={() => setShowFollowUp(null)}
                            />
                          )}
                        </Modal>

                        <Modal
                          open={showVehicleLinker === opp.id}
                          onClose={() => setShowVehicleLinker(null)}
                          size="full"
                          title={
                            opp.vehicleId
                              ? `Cambiar/quitar vehículo para ${opp.leadName}`
                              : `Vincular vehículo para ${opp.leadName}`
                          }
                        >
                          {/* Vehicle linker */}
                          {showVehicleLinker === opp.id && (
                            <VehicleLinker
                              opp={opp}
                              onLink={onLinkVehicle}
                              onUnlink={onUnlinkVehicle}
                              onClose={() => setShowVehicleLinker(null)}
                            />
                          )}
                        </Modal>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
