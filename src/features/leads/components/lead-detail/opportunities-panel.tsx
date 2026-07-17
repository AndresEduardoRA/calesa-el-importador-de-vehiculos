'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Loader2, ChevronRight } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import type {
  Pipeline,
  PipelineStage,
  PipelineTransition,
  OpportunityStatus,
} from '@/types/database'
import type { ActionResult, OppWithPipelineStage } from '@/features/leads/types'

const STATUS_LABEL: Record<OpportunityStatus, string> = {
  open: 'Abierta',
  won: 'Ganada',
  lost: 'Perdida',
  cancelled: 'Cancelada',
}
const STATUS_CLASS: Record<OpportunityStatus, string> = {
  open: 'badge',
  won: 'badge badge-pine',
  lost: 'badge badge-rust',
  cancelled: 'badge',
}

export function OpportunitiesPanel({
  opportunities,
  pipelines,
  stages,
  transitions,
  canManage,
  onCreateOpportunity,
  onChangeStage,
}: {
  leadId: string
  opportunities: OppWithPipelineStage[]
  pipelines: Pick<Pipeline, 'id' | 'name' | 'is_default'>[]
  stages: PipelineStage[]
  transitions: PipelineTransition[]
  canManage?: boolean
  onCreateOpportunity: (
    vehicleId: string | null,
    title: string | null,
    notes: string | null,
    pipelineId: string | null,
  ) => Promise<{ ok?: boolean; id?: string; error?: string }>
  onChangeStage: (
    opportunityId: string,
    toStageId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
  onDeleteOpportunity?: (opportunityId: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [creatingOpen, setCreatingOpen] = useState(false)
  const [createTitle, setCreateTitle] = useState('')
  const [createNotes, setCreateNotes] = useState('')
  const [createVehicle, setCreateVehicle] = useState<VehiclePick>(null)
  const [createPipelineId, setCreatePipelineId] = useState(
    () => pipelines.find((p) => p.is_default)?.id ?? pipelines[0]?.id ?? '',
  )
  const [saving, setSaving] = useState(false)
  const [changingOpp, setChangingOpp] = useState<string | null>(null)
  const [changeNote, setChangeNote] = useState('')

  function closeCreate() {
    setCreatingOpen(false)
    setCreateTitle('')
    setCreateNotes('')
    setCreateVehicle(null)
  }

  async function handleCreate() {
    setSaving(true)
    const res = await onCreateOpportunity(
      createVehicle?.id ?? null,
      createTitle || null,
      createNotes || null,
      createPipelineId || null,
    )
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Oportunidad creada')
    closeCreate()
    router.refresh()
  }

  async function handleChangeStage(oppId: string, toStageId: string) {
    const res = await onChangeStage(oppId, toStageId, changeNote || null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Etapa actualizada')
    setChangingOpp(null)
    setChangeNote('')
    router.refresh()
  }

  function getTargets(opp: OppWithPipelineStage): PipelineStage[] {
    const pipelineStages = stages.filter(
      (s) => s.pipeline_id === opp.pipeline_id,
    )
    const pipelineTransitions = transitions.filter(
      (t) => t.pipeline_id === opp.pipeline_id,
    )
    if (pipelineTransitions.length === 0) {
      return pipelineStages.filter((s) => s.id !== opp.stage_id)
    }
    const allowed = pipelineTransitions
      .filter((t) => t.from_stage_id === opp.stage_id)
      .map((t) => t.to_stage_id)
    return pipelineStages.filter((s) => allowed.includes(s.id))
  }

  return (
    <div className="space-y-3">
      {opportunities.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">
          Sin oportunidades registradas.
        </p>
      ) : (
        <div className="space-y-2">
          {opportunities.map((opp) => {
            const targets = getTargets(opp)
            const isChanging = changingOpp === opp.id
            const status = (opp.status as OpportunityStatus) ?? 'open'
            const stageColor = opp.stage?.is_won
              ? '#22c55e'
              : opp.stage?.is_lost
                ? '#ef4444'
                : (opp.stage?.color ?? 'var(--color-ink-faint)')
            return (
              <div
                key={opp.id}
                className="rounded border border-(--color-line) bg-(--color-surface-2) p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className={STATUS_CLASS[status]}>
                    {STATUS_LABEL[status]}
                  </span>
                  {opp.pipeline && (
                    <span className="text-xs text-(--color-ink-soft)">
                      {opp.pipeline.name}
                    </span>
                  )}
                  {opp.stage && (
                    <span
                      className="rounded px-2 py-0.5 text-xs font-medium text-white"
                      style={{ background: stageColor }}
                    >
                      {opp.stage.name}
                    </span>
                  )}
                  {opp.title && (
                    <span className="text-sm font-medium">{opp.title}</span>
                  )}
                  <span className="ml-auto font-mono text-xs text-(--color-ink-faint)">
                    {opp.id.slice(0, 8)}
                  </span>
                  {/* {canManage && onDeleteOpportunity && (
                    <DeleteOpportunityButton
                      opportunityId={opp.id}
                      onDelete={onDeleteOpportunity}
                    />
                  )} */}
                </div>
                {opp.notes && (
                  <p className="mt-1 text-xs text-(--color-ink-soft)">
                    {opp.notes}
                  </p>
                )}

                {targets.length > 0 && !isChanging && canManage && (
                  <button
                    type="button"
                    onClick={() => {
                      setChangingOpp(opp.id)
                      setChangeNote('')
                    }}
                    className="mt-2 flex items-center gap-1 text-xs text-(--color-copper) hover:underline"
                  >
                    <ChevronRight size={12} /> Cambiar etapa
                  </button>
                )}

                {isChanging && (
                  <div className="mt-2 space-y-2 border-t border-(--color-line) pt-2">
                    <div className="flex flex-wrap gap-1">
                      {targets.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => handleChangeStage(opp.id, st.id)}
                          className="rounded px-2 py-1 text-xs font-medium text-white transition-opacity hover:opacity-80"
                          style={{
                            background: st.is_won
                              ? '#22c55e'
                              : st.is_lost
                                ? '#ef4444'
                                : (st.color ?? 'var(--color-copper)'),
                          }}
                        >
                          {st.name}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      className="input text-xs"
                      placeholder="Nota opcional…"
                      value={changeNote}
                      onChange={(e) => setChangeNote(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setChangingOpp(null)}
                      className="btn btn-ghost btn-sm text-xs"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {canManage && (
        <button
          type="button"
          onClick={() => setCreatingOpen(true)}
          className="btn btn-ghost btn-sm"
        >
          <Plus size={13} /> Nueva oportunidad
        </button>
      )}

      <Modal
        open={creatingOpen}
        onClose={closeCreate}
        title="Nueva oportunidad"
        size="sm"
      >
        <div className="space-y-3">
          {pipelines.length > 1 && (
            <Field label="Embudo">
              <select
                className="select"
                value={createPipelineId}
                onChange={(e) => setCreatePipelineId(e.target.value)}
              >
                {pipelines.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.is_default ? ' (predeterminado)' : ''}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Vehículo (opcional)">
            <VehicleCombobox
              value={createVehicle}
              onChange={setCreateVehicle}
            />
          </Field>
          <Field label="Título (opcional)">
            <input
              type="text"
              className="input"
              placeholder="Ej. Compra Toyota Hilux"
              value={createTitle}
              onChange={(e) => setCreateTitle(e.target.value)}
              autoFocus={pipelines.length <= 1}
            />
          </Field>
          <Field label="Notas (opcional)">
            <textarea
              className="textarea"
              rows={2}
              placeholder="Detalles de la oportunidad…"
              value={createNotes}
              onChange={(e) => setCreateNotes(e.target.value)}
            />
          </Field>
          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="button"
              onClick={handleCreate}
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={13} className="animate-spin" />} Crear
            </button>
            <button
              type="button"
              onClick={closeCreate}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
