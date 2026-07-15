'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Plus,
  Loader2,
  KeyRound,
  UserPlus,
  X,
  Copy,
  Check,
  ChevronRight,
  Trash2,
  Pencil,
  Phone,
  MessageSquare,
  Mail,
  Users,
  MapPin,
  FileText,
  Clock,
  Star,
  ArrowRightLeft,
} from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import { followUpTypeLabel } from '@/lib/utils'
import { localInputToISO } from '@/lib/dates'
import type {
  Profile,
  Opportunity,
  Pipeline,
  PipelineStage,
  PipelineTransition,
  OpportunityStatus,
  FollowUpType,
  FollowUp,
} from '@/types/database'

type ActionResult = { ok?: boolean; error?: string }

const FOLLOW_UP_ICON: Record<FollowUpType, React.ReactNode> = {
  call: <Phone size={13} />,
  whatsapp: <MessageSquare size={13} />,
  email: <Mail size={13} />,
  meeting: <Users size={13} />,
  visit: <MapPin size={13} />,
  note: <FileText size={13} />,
  other: <Clock size={13} />,
}

/* ---------------- Add follow-up ---------------- */

export function AddFollowUp({
  action,
}: {
  action: (fd: FormData) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reminder, setReminder] = useState(false)
  const [selectedType, setSelectedType] = useState<FollowUpType>('call')

  function close() {
    setOpen(false)
    setReminder(false)
    setSelectedType('call')
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    const fd = new FormData(e.currentTarget)
    fd.set('type', selectedType)
    const ra = fd.get('reminder_at')
    if (typeof ra === 'string' && ra) {
      fd.set('reminder_at', localInputToISO(ra) ?? ra)
    }
    const res = await action(fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Contacto registrado')
    close()
    router.refresh()
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-copper btn-sm">
        <Plus size={14} /> Registrar contacto
      </button>

      <Modal open={open} onClose={close} title="Registrar contacto">
        <form onSubmit={submit} className="space-y-4">
          {/* Tipo — botones visuales */}
          <div>
            <p className="label mb-2">Tipo de contacto</p>
            <div className="flex flex-wrap gap-2">
              {(
                Object.entries(followUpTypeLabel) as [FollowUpType, string][]
              ).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSelectedType(v)}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                    selectedType === v
                      ? 'border-(--color-copper) bg-(--color-copper) text-white'
                      : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-copper)'
                  }`}
                >
                  {FOLLOW_UP_ICON[v]} {l}
                </button>
              ))}
            </div>
          </div>

          <Field label="Resumen *">
            <input
              name="summary"
              required
              className="input"
              placeholder="¿Qué pasó en este contacto?"
              autoFocus
            />
          </Field>

          <Field label="Detalle (opcional)">
            <textarea
              name="detail"
              rows={2}
              className="textarea"
              placeholder="Información adicional, compromisos, próximos pasos…"
            />
          </Field>

          <div className="flex items-center gap-4">
            <Field label="Visibilidad">
              <select
                name="visibility"
                className="select"
                defaultValue="private"
              >
                <option value="private">Privada</option>
                <option value="public">Pública</option>
              </select>
            </Field>

            <label className="flex items-center gap-2 text-sm cursor-pointer pt-5">
              <input
                type="checkbox"
                name="is_reminder"
                checked={reminder}
                onChange={(e) => setReminder(e.target.checked)}
                className="rounded"
              />
              <span>Recordatorio</span>
            </label>
          </div>

          {reminder && (
            <Field label="Fecha y hora del recordatorio">
              <input
                name="reminder_at"
                type="datetime-local"
                required
                className="input"
              />
            </Field>
          )}

          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={14} className="animate-spin" />} Guardar
            </button>
            <button
              type="button"
              onClick={close}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}

/* ---------------- Share manager ---------------- */

export function ShareManager({
  advisors: initialAdvisors,
  sharedWith: initialSharedWith,
  onShare,
  onUnshare,
}: {
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  sharedWith: { advisor_id: string; name: string }[]
  onShare: (advisorId: string) => Promise<ActionResult>
  onUnshare: (advisorId: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const [sharedWith, setSharedWith] = useState(initialSharedWith)
  const [candidates, setCandidates] = useState(initialAdvisors)

  async function share(advisorId: string) {
    const picked = candidates.find((a) => a.id === advisorId)
    if (!picked) {
      return
    }
    setSharedWith((prev) => [
      ...prev,
      { advisor_id: advisorId, name: picked.full_name },
    ])
    setCandidates((prev) => prev.filter((a) => a.id !== advisorId))
    setBusy(true)
    const res = await onShare(advisorId)
    setBusy(false)
    if (res.error) {
      setSharedWith((prev) => prev.filter((s) => s.advisor_id !== advisorId))
      setCandidates((prev) =>
        [...prev, picked].sort((a, b) =>
          a.full_name.localeCompare(b.full_name),
        ),
      )
      toast.error(res.error)
      return
    }
    toast.success('Acceso compartido')
    setPicking(false)
    router.refresh()
  }

  async function unshare(advisorId: string) {
    const removed = sharedWith.find((s) => s.advisor_id === advisorId)
    if (!removed) {
      return
    }
    setSharedWith((prev) => prev.filter((s) => s.advisor_id !== advisorId))
    setCandidates((prev) =>
      [...prev, { id: advisorId, full_name: removed.name }].sort((a, b) =>
        a.full_name.localeCompare(b.full_name),
      ),
    )
    setBusy(true)
    const res = await onUnshare(advisorId)
    setBusy(false)
    if (res.error) {
      setSharedWith((prev) => [...prev, removed])
      setCandidates((prev) => prev.filter((a) => a.id !== advisorId))
      toast.error(res.error)
      return
    }
    toast.success('Acceso revocado')
    router.refresh()
  }

  return (
    <div className="space-y-2">
      {sharedWith.length > 0 ? (
        <ul className="space-y-1.5">
          {sharedWith.map((s) => (
            <li
              key={s.advisor_id}
              className="flex items-center justify-between rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm"
            >
              {s.name}
              <button
                onClick={() => unshare(s.advisor_id)}
                disabled={busy}
                className="text-(--color-ink-faint) hover:text-(--color-rust)"
                aria-label="Quitar acceso"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          No compartido con nadie.
        </p>
      )}

      <button onClick={() => setPicking(true)} className="btn btn-ghost btn-sm">
        <UserPlus size={14} /> Compartir con asesor
      </button>

      <Modal
        open={picking}
        onClose={() => setPicking(false)}
        title="Compartir con asesor"
        size="sm"
      >
        <div className="max-h-64 overflow-y-auto">
          {candidates.length === 0 ? (
            <p className="px-2 py-3 text-sm text-(--color-ink-faint)">
              No hay más asesores disponibles.
            </p>
          ) : (
            candidates.map((a) => (
              <button
                key={a.id}
                onClick={() => share(a.id)}
                disabled={busy}
                className="flex w-full items-center gap-2 rounded px-2 py-2.5 text-left text-sm hover:bg-(--color-surface-2)"
              >
                {busy && (
                  <Loader2
                    size={13}
                    className="animate-spin text-(--color-ink-faint)"
                  />
                )}
                {a.full_name}
              </button>
            ))
          )}
        </div>
      </Modal>
    </div>
  )
}

/* ---------------- Portal password ---------------- */

export function PortalPassword({
  onRotate,
  leadPhone,
  leadName,
}: {
  onRotate: () => Promise<{ ok?: boolean; error?: string; password?: string }>
  leadPhone: string
  leadName: string
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pwd, setPwd] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  function close() {
    setOpen(false)
    setPwd(null)
    setCopied(false)
  }

  async function rotate() {
    setBusy(true)
    const res = await onRotate()
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      close()
      return
    }
    setPwd(res.password ?? null)
  }

  function copy() {
    if (!pwd) {
      return
    }
    navigator.clipboard.writeText(pwd)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  function buildWaUrl() {
    if (!pwd || !leadPhone) {
      return null
    }
    const number = leadPhone.replace(/\D/g, '')
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
    const text = encodeURIComponent(
      `Hola ${leadName}, tu acceso al portal de cliente es:\nTeléfono: ${leadPhone}\nContraseña: ${pwd}\nIngresa en: ${siteUrl}/login`,
    )
    return `https://wa.me/${number}?text=${text}`
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-ghost btn-sm">
        <KeyRound size={14} /> Generar contraseña de portal
      </button>

      <Modal open={open} onClose={close} title="Portal del cliente" size="sm">
        {!pwd ? (
          <div className="space-y-4">
            <p className="text-sm text-(--color-ink-soft)">
              Se generará una nueva contraseña para el acceso al portal del
              cliente. La contraseña anterior quedará inválida.
            </p>
            <div className="flex gap-2">
              <button
                onClick={rotate}
                disabled={busy}
                className="btn btn-copper btn-sm"
              >
                {busy ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <KeyRound size={14} />
                )}
                Confirmar
              </button>
              <button onClick={close} className="btn btn-ghost btn-sm">
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded border border-(--color-copper) bg-copper-soft px-3 py-2">
              <code className="tabular flex-1 text-sm font-semibold text-(--color-copper-dark)">
                {pwd}
              </code>
              <button
                onClick={copy}
                className="text-(--color-copper-dark)"
                aria-label="Copiar"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
            <p className="text-xs text-(--color-ink-faint)">
              Cópiala ahora: por seguridad no se vuelve a mostrar.
            </p>
            {buildWaUrl() && (
              <a
                href={buildWaUrl()!}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost btn-sm w-full"
              >
                Enviar por WhatsApp
              </a>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}

/* ---------------- Acquire inactive lead ---------------- */

export function AcquireButton({
  onAcquire,
}: {
  onAcquire: () => Promise<ActionResult>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function acquire() {
    setBusy(true)
    const res = await onAcquire()
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Lead adquirido')
    router.refresh()
  }

  return (
    <button onClick={acquire} disabled={busy} className="btn btn-copper btn-sm">
      {busy && <Loader2 size={14} className="animate-spin" />} Tomar este lead
    </button>
  )
}

/* ---------------- Delete follow-up button ---------------- */

export function DeleteFollowUpButton({
  onDelete,
}: {
  onDelete: () => Promise<ActionResult>
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  async function confirm() {
    setBusy(true)
    const res = await onDelete()
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Seguimiento eliminado')
    setConfirming(false)
    router.refresh()
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="text-(--color-ink-faint) hover:text-(--color-rust)"
        title="Eliminar seguimiento"
      >
        <Trash2 size={13} />
      </button>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <button
        type="button"
        onClick={confirm}
        disabled={busy}
        className="rounded bg-(--color-rust) px-2 py-0.5 text-white hover:opacity-90 disabled:opacity-60"
      >
        {busy ? (
          <Loader2 size={11} className="inline animate-spin" />
        ) : (
          'Eliminar'
        )}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="rounded px-2 py-0.5 text-(--color-ink-soft) hover:underline"
      >
        Cancelar
      </button>
    </span>
  )
}

/* ---------------- Opportunities Panel ---------------- */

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

type OppWithPipelineStage = Opportunity & {
  pipeline: { id: string; name: string } | null
  stage: {
    id: string
    name: string
    color: string
    is_won: boolean
    is_lost: boolean
  } | null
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

/* ---------------- Delete opportunity button (internal) ---------------- */

// function DeleteOpportunityButton({
//   opportunityId,
//   onDelete,
// }: {
//   opportunityId: string;
//   onDelete: (id: string) => Promise<ActionResult>;
// }) {
//   const router = useRouter();
//   const [confirming, setConfirming] = useState(false);
//   const [busy, setBusy] = useState(false);

//   async function confirm() {
//     setBusy(true);
//     const res = await onDelete(opportunityId);
//     setBusy(false);
//     if (res.error) { toast.error(res.error); return; }
//     toast.success("Oportunidad eliminada");
//     setConfirming(false);
//     router.refresh();
//   }

//   if (!confirming)
//     return (
//       <button
//         type="button"
//         onClick={(e) => { e.stopPropagation(); setConfirming(true); }}
//         className="text-(--color-ink-faint) hover:text-(--color-rust)"
//         title="Eliminar oportunidad"
//       >
//         <Trash2 size={13} />
//       </button>
//     );

//   return (
//     <span className="inline-flex items-center gap-1.5 text-xs">
//       <button
//         type="button"
//         onClick={confirm}
//         disabled={busy}
//         className="rounded bg-(--color-rust) px-2 py-0.5 text-white hover:opacity-90 disabled:opacity-60"
//       >
//         {busy ? <Loader2 size={11} className="inline animate-spin" /> : "Eliminar"}
//       </button>
//       <button
//         type="button"
//         onClick={() => setConfirming(false)}
//         className="rounded px-2 py-0.5 text-(--color-ink-soft) hover:underline"
//       >
//         Cancelar
//       </button>
//     </span>
//   );
// }

/* ---------------- Edit follow-up button ---------------- */

export function EditFollowUpButton({
  followUp,
  onUpdate,
}: {
  followUp: FollowUp
  onUpdate: (fd: FormData) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reminder, setReminder] = useState(followUp.is_reminder ?? false)
  const [selectedType, setSelectedType] = useState<FollowUpType>(
    followUp.type as FollowUpType,
  )

  function close() {
    setOpen(false)
    setReminder(followUp.is_reminder ?? false)
    setSelectedType(followUp.type as FollowUpType)
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    const fd = new FormData(e.currentTarget)
    fd.set('type', selectedType)
    if (reminder) {
      fd.set('is_reminder', 'on')
    }
    const ra = fd.get('reminder_at')
    if (typeof ra === 'string' && ra) {
      fd.set('reminder_at', localInputToISO(ra) ?? ra)
    }
    const res = await onUpdate(fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Seguimiento actualizado')
    close()
    router.refresh()
  }

  const ALL_TYPES: FollowUpType[] = [
    'call',
    'whatsapp',
    'email',
    'meeting',
    'visit',
    'note',
    'other',
  ]

  function isoToLocal(iso: string | null): string {
    if (!iso) {
      return ''
    }
    const d = new Date(iso)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-(--color-ink-faint) hover:text-(--color-copper)"
        title="Editar seguimiento"
      >
        <Pencil size={13} />
      </button>

      <Modal open={open} onClose={close} title="Editar seguimiento" size="sm">
        <form onSubmit={submit} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {ALL_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedType(t)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                  selectedType === t
                    ? 'border-(--color-copper) bg-(--color-copper) text-white'
                    : 'border-(--color-line) text-(--color-ink-soft) hover:border-(--color-copper)'
                }`}
              >
                {FOLLOW_UP_ICON[t]}
                {followUpTypeLabel[t]}
              </button>
            ))}
          </div>

          <Field label="Resumen">
            <input
              name="summary"
              type="text"
              className="input"
              defaultValue={followUp.summary}
              required
              placeholder="Resumen del contacto…"
            />
          </Field>

          <Field label="Detalle (opcional)">
            <textarea
              name="detail"
              className="textarea"
              rows={3}
              defaultValue={followUp.detail ?? ''}
              placeholder="Detalles adicionales…"
            />
          </Field>

          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={reminder}
              onChange={(e) => setReminder(e.target.checked)}
            />
            Es un recordatorio
          </label>

          {reminder && (
            <Field label="Fecha y hora del recordatorio">
              <input
                name="reminder_at"
                type="datetime-local"
                className="input"
                required
                defaultValue={isoToLocal(followUp.reminder_at ?? null)}
              />
            </Field>
          )}

          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={13} className="animate-spin" />} Guardar
            </button>
            <button
              type="button"
              onClick={close}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}

/* ---------------- Vehicle interests panel ---------------- */

type VehicleRow = {
  id: string
  name: string
  lot: string
  image_url: string | null
  source_url: string | null
}

type VehicleInterestWithVehicle = {
  id: string
  vehicle_id: string
  is_active: boolean
  note: string | null
  created_at: string
  vehicle: VehicleRow | VehicleRow[] | null
}

export function VehicleInterestsPanel({
  interests: initialInterests,
  onAdd,
  onRemove,
}: {
  interests: VehicleInterestWithVehicle[]
  onAdd: (vehicleId: string, note?: string | null) => Promise<ActionResult>
  onRemove: (vehicleId: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [interests, setInterests] = useState(initialInterests)
  const [selectedVehicle, setSelectedVehicle] = useState<VehiclePick>(null)
  const [addNote, setAddNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)

  // Sincroniza con el prop cuando cambia (p.ej. tras router.refresh()),
  // ajustando el estado durante el render en vez de en un efecto.
  const [prevInitialInterests, setPrevInitialInterests] =
    useState(initialInterests)
  if (initialInterests !== prevInitialInterests) {
    setPrevInitialInterests(initialInterests)
    setInterests(initialInterests)
  }

  async function handleAdd() {
    if (!selectedVehicle) {
      return
    }
    setSaving(true)
    const res = await onAdd(selectedVehicle.id, addNote || null)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Vehículo de interés agregado')
    setSelectedVehicle(null)
    setAddNote('')
    router.refresh()
  }

  async function handleRemove(vehicleId: string) {
    setRemoving(vehicleId)
    const res = await onRemove(vehicleId)
    setRemoving(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setInterests((prev) => prev.filter((i) => i.vehicle_id !== vehicleId))
    toast.success('Eliminado de vehículos de interés')
    router.refresh()
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Star size={16} className="text-(--color-copper)" />
        <h2 className="font-semibold">
          Vehículos de interés
          {interests.length > 0 && (
            <span className="ml-2 rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
              {interests.length}
            </span>
          )}
        </h2>
      </div>

      {interests.length > 0 ? (
        <ul className="space-y-2">
          {interests.map((i) => {
            const v = Array.isArray(i.vehicle)
              ? (i.vehicle[0] ?? null)
              : i.vehicle
            return (
              <li
                key={i.id}
                className="flex items-center gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-2.5"
              >
                {v?.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={v.image_url}
                    alt={v?.name ?? ''}
                    className="h-10 w-14 shrink-0 rounded object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded bg-(--color-surface-3)">
                    <Star size={14} className="text-(--color-ink-faint)" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  {v ? (
                    <a
                      href={`/vehiculos/${v.id}`}
                      className="block text-sm font-medium hover:underline"
                    >
                      {v.name}
                    </a>
                  ) : (
                    <span className="text-sm text-(--color-ink-faint)">
                      Vehículo eliminado
                    </span>
                  )}
                  {v?.lot && (
                    <p className="text-xs text-(--color-ink-faint)">
                      Lote {v.lot}
                    </p>
                  )}
                  {i.note && (
                    <p className="mt-0.5 text-xs text-(--color-ink-soft)">
                      {i.note}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(i.vehicle_id)}
                  disabled={removing === i.vehicle_id}
                  className="shrink-0 text-(--color-ink-faint) hover:text-(--color-rust) disabled:opacity-50"
                  title="Quitar de intereses"
                >
                  {removing === i.vehicle_id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <X size={13} />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          Ningún vehículo de interés registrado.
        </p>
      )}

      <div className="space-y-2 border-t border-(--color-line) pt-3">
        <p className="text-xs font-medium text-(--color-ink-soft)">
          Agregar vehículo de interés
        </p>
        <VehicleCombobox
          value={selectedVehicle}
          onChange={setSelectedVehicle}
        />
        {selectedVehicle && (
          <>
            <input
              type="text"
              className="input text-sm"
              placeholder="Nota (opcional)"
              value={addNote}
              onChange={(e) => setAddNote(e.target.value)}
            />
            <button
              type="button"
              onClick={handleAdd}
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={13} className="animate-spin" />} Agregar
            </button>
          </>
        )}
      </div>
    </div>
  )
}

/* ---------------- Transfer ownership button ---------------- */

type TransferResult = {
  ok?: boolean
  error?: string
  data?: Record<string, unknown>
}

export function TransferOwnershipButton({
  advisors,
  onTransfer,
}: {
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  onTransfer: (advisorId: string) => Promise<TransferResult>
}) {
  const router = useRouter()
  const [picking, setPicking] = useState(false)
  const [confirming, setConfirming] = useState<Pick<
    Profile,
    'id' | 'full_name'
  > | null>(null)
  const [busy, setBusy] = useState(false)

  function close() {
    setPicking(false)
    setConfirming(null)
  }

  async function confirm() {
    if (!confirming) {
      return
    }
    setBusy(true)
    const res = await onTransfer(confirming.id)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    const reassigned =
      (res.data as { opportunities_reassigned?: number } | undefined)
        ?.opportunities_reassigned ?? 0
    toast.success(
      reassigned > 0
        ? `Propiedad transferida. ${reassigned} oportunidad${reassigned > 1 ? 'es' : ''} reasignada${reassigned > 1 ? 's' : ''}.`
        : 'Propiedad transferida correctamente.',
    )
    close()
    router.refresh()
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setPicking(true)}
        className="btn btn-ghost btn-sm"
      >
        <ArrowRightLeft size={14} /> Transferir propiedad
      </button>

      {/* Selector de asesor destino */}
      <Modal
        open={picking && !confirming}
        onClose={close}
        title="Transferir propiedad"
        size="sm"
      >
        <div className="space-y-3">
          <p className="text-sm text-(--color-ink-soft)">
            Selecciona el asesor que recibirá este lead. La acción es inmediata:
            el nuevo dueño asume la propiedad y tú quedarás con acceso
            compartido.
          </p>
          <div className="max-h-64 overflow-y-auto">
            {advisors.length === 0 ? (
              <p className="px-2 py-3 text-sm text-(--color-ink-faint)">
                No hay asesores disponibles.
              </p>
            ) : (
              advisors.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setConfirming(a)}
                  className="flex w-full items-center gap-2 rounded px-2 py-2.5 text-left text-sm hover:bg-(--color-surface-2)"
                >
                  {a.full_name}
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Confirmación */}
      <Modal
        open={confirming !== null}
        onClose={close}
        title="Confirmar transferencia"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-(--color-ink-soft)">
            ¿Transferir la propiedad de este lead a{' '}
            <strong className="text-(--color-ink)">
              {confirming?.full_name}
            </strong>
            ? Esta acción es inmediata e irreversible desde aquí.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={confirm}
              disabled={busy}
              className="btn btn-copper btn-sm"
            >
              {busy && <Loader2 size={14} className="animate-spin" />}
              Transferir
            </button>
            <button
              type="button"
              onClick={close}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    </>
  )
}
