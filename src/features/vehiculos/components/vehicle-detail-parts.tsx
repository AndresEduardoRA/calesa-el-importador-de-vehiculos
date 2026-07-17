'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Plus,
  Loader2,
  Link2,
  Unlink,
  Trash2,
  Heart,
  CalendarCheck,
  Wallet,
  RotateCcw,
} from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { useConfirm } from '@/components/ui/use-confirm'
import { localInputToISO } from '@/lib/dates'
import { fmtUsd, fmtBob, fmtDate, paymentMethodLabel } from '@/lib/utils'
import type {
  LeadSafe,
  VehicleInterest,
  VehicleReservation,
  VehiclePayment,
} from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'

export function AddVehicleFollowUp({
  action,
}: {
  action: (fd: FormData) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reminder, setReminder] = useState(false)

  function close() {
    setOpen(false)
    setReminder(false)
  }

  async function submit(fd: FormData) {
    setSaving(true)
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
    toast.success('Nota registrada')
    close()
    router.refresh()
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-ghost btn-sm">
        <Plus size={14} /> Agregar nota
      </button>

      <Modal open={open} onClose={close} title="Agregar nota">
        <form action={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo">
              <select name="type" className="select" defaultValue="note">
                <option value="note">Nota</option>
                <option value="call">Llamada</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="email">Email</option>
                <option value="visit">Visita</option>
                <option value="meeting">Reunión</option>
                <option value="other">Otro</option>
              </select>
            </Field>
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
          </div>
          <Field label="Resumen *">
            <input name="summary" required className="input" autoFocus />
          </Field>
          <Field label="Detalle">
            <textarea name="detail" rows={2} className="textarea" />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_reminder"
              checked={reminder}
              onChange={(e) => setReminder(e.target.checked)}
            />
            Es recordatorio
          </label>
          {reminder && (
            <Field label="Recordar el">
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

export function AddPayment({
  action,
  leadId,
}: {
  action: (fd: FormData) => Promise<ActionResult>
  leadId: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  async function submit(fd: FormData) {
    setSaving(true)
    const res = await action(fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Pago registrado')
    setOpen(false)
    router.refresh()
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-ghost btn-sm">
        <Plus size={14} /> Registrar pago
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title="Registrar pago">
        <form action={submit} className="space-y-3">
          <input type="hidden" name="lead_id" value={leadId} />
          <Field label="Concepto *">
            <input
              name="concept"
              required
              className="input"
              placeholder="Anticipo, cuota 1…"
              autoFocus
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Monto USD">
              <input
                name="amount_usd"
                type="number"
                step="0.01"
                className="input"
              />
            </Field>
            <Field label="Monto BOB">
              <input
                name="amount_bob"
                type="number"
                step="0.01"
                className="input"
              />
            </Field>
            <Field label="Método">
              <select
                name="payment_method"
                className="select"
                defaultValue="cash"
              >
                <option value="cash">Efectivo</option>
                <option value="transfer">Transferencia</option>
                <option value="card">Tarjeta</option>
                <option value="check">Cheque</option>
                <option value="other">Otro</option>
              </select>
            </Field>
            <Field label="Fecha">
              <input
                name="payment_date"
                type="date"
                className="input"
                defaultValue={new Date().toISOString().slice(0, 10)}
              />
            </Field>
          </div>
          <Field label="Referencia">
            <input name="reference" className="input" />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_confirmed" /> Confirmado
          </label>
          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={14} className="animate-spin" />} Guardar
              pago
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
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

export function LeadLinker({
  leads,
  currentLeadId,
  onLink,
  onUnlink,
  canUnlink,
}: {
  leads: LeadSafe[]
  currentLeadId: string | null
  onLink: (leadId: string, notes: string | null) => Promise<ActionResult>
  onUnlink: (notes: string | null) => Promise<ActionResult>
  canUnlink: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const { confirm, dialog } = useConfirm()

  async function link(id: string) {
    setBusy(true)
    const res = await onLink(id, null)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Cliente vinculado')
    setPicking(false)
    router.refresh()
  }

  async function unlink() {
    if (!(await confirm('¿Desvincular este cliente del vehículo?'))) {
      return
    }
    setBusy(true)
    const res = await onUnlink(null)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Cliente desvinculado')
    router.refresh()
  }

  const current = leads.find((l) => l.id === currentLeadId)

  return (
    <div className="space-y-2">
      {dialog}
      {current ? (
        <div className="flex items-center justify-between rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2.5">
          <div>
            <p className="text-sm font-medium">{current.full_name}</p>
            <p className="text-xs text-(--color-ink-faint)">
              Cliente vinculado
            </p>
          </div>
          {canUnlink && (
            <button
              onClick={unlink}
              disabled={busy}
              className="btn btn-ghost btn-sm text-(--color-rust)"
            >
              <Unlink size={13} /> Desvincular
            </button>
          )}
        </div>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          Sin cliente vinculado.
        </p>
      )}

      <button onClick={() => setPicking(true)} className="btn btn-ghost btn-sm">
        <Link2 size={14} /> {current ? 'Cambiar cliente' : 'Vincular cliente'}
      </button>

      <Modal
        open={picking}
        onClose={() => setPicking(false)}
        title={current ? 'Cambiar cliente' : 'Vincular cliente'}
        size="sm"
      >
        <div className="max-h-64 overflow-y-auto">
          {leads.length === 0 ? (
            <p className="px-2 py-3 text-sm text-(--color-ink-faint)">
              No tienes leads accesibles para vincular.
            </p>
          ) : (
            leads.map((l) => (
              <button
                key={l.id}
                onClick={() => link(l.id)}
                disabled={busy}
                className="flex w-full items-center justify-between rounded px-2 py-2.5 text-left text-sm hover:bg-(--color-surface-2)"
              >
                {l.full_name}
                <span className="text-xs text-(--color-ink-faint)">
                  {l.type === 'client' ? 'Cliente' : 'Prospecto'}
                </span>
              </button>
            ))
          )}
        </div>
      </Modal>
    </div>
  )
}

/* ---------------- Vehicle interests ---------------- */

const STATUS_RES_LABEL: Record<string, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmada',
  released: 'Liberada',
  lost: 'No ganó',
}
const STATUS_RES_CLASS: Record<string, string> = {
  pending: 'badge',
  confirmed: 'badge badge-pine',
  released: 'badge',
  lost: 'badge badge-rust',
}

export function VehicleInterests({
  interests,
  leads,
  onAdd,
  onRemove,
}: {
  interests: VehicleInterest[]
  leads: LeadSafe[]
  onAdd: (leadId: string, note: string | null) => Promise<ActionResult>
  onRemove: (interestId: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [selectedLead, setSelectedLead] = useState('')
  const [note, setNote] = useState('')

  const leadsById = new Map(leads.map((l) => [l.id, l.full_name]))
  const activeLeadIds = new Set(interests.map((i) => i.lead_id))
  const candidates = leads.filter((l) => !activeLeadIds.has(l.id))

  function closeAdding() {
    setAdding(false)
    setSelectedLead('')
    setNote('')
  }

  async function handleAdd() {
    if (!selectedLead) {
      return
    }
    setBusy(true)
    const res = await onAdd(selectedLead, note || null)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Interés registrado')
    closeAdding()
    router.refresh()
  }

  async function handleRemove(id: string) {
    setBusy(true)
    const res = await onRemove(id)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Interés eliminado')
    router.refresh()
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Heart size={15} className="text-(--color-copper)" />
        <span className="font-semibold text-sm">Interesados</span>
        {interests.length > 0 && (
          <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
            {interests.length}
          </span>
        )}
      </div>

      {interests.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">
          Sin interesados registrados.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {interests.map((i) => (
            <li
              key={i.id}
              className="flex items-center justify-between rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm"
            >
              <div>
                <span className="font-medium">
                  {leadsById.get(i.lead_id) ?? 'Lead'}
                </span>
                {i.note && (
                  <span className="ml-2 text-xs text-(--color-ink-faint)">
                    {i.note}
                  </span>
                )}
              </div>
              <button
                onClick={() => handleRemove(i.id)}
                disabled={busy}
                className="text-(--color-ink-faint) hover:text-(--color-rust)"
                title="Quitar interés"
              >
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setAdding(true)}
        className="btn btn-ghost btn-sm"
      >
        <Plus size={13} /> Agregar interesado
      </button>

      <Modal
        open={adding}
        onClose={closeAdding}
        title="Agregar interesado"
        size="sm"
      >
        <div className="space-y-3">
          <Field label="Lead">
            <select
              className="select"
              value={selectedLead}
              onChange={(e) => setSelectedLead(e.target.value)}
              autoFocus
            >
              <option value="">Seleccionar…</option>
              {candidates.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Nota (opcional)">
            <input
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="¿Por qué está interesado?"
            />
          </Field>
          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="button"
              onClick={handleAdd}
              disabled={busy || !selectedLead}
              className="btn btn-copper btn-sm"
            >
              {busy && <Loader2 size={13} className="animate-spin" />} Agregar
            </button>
            <button
              type="button"
              onClick={closeAdding}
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

/* ---------------- Vehicle reservations ---------------- */

export function VehicleReservations({
  reservations,
  leads,
  isOwner,
  isAdminOrOwner,
  currentUserId,
  canCreate,
  onCreate,
  onConfirm,
  onRelease,
  onNotifyWin,
}: {
  reservations: VehicleReservation[]
  leads: LeadSafe[]
  isOwner: boolean
  isAdminOrOwner: boolean
  currentUserId: string
  canCreate: boolean
  onCreate: (fd: FormData) => Promise<ActionResult>
  onConfirm: (reservationId: string) => Promise<ActionResult>
  onRelease: (reservationId: string) => Promise<ActionResult>
  onNotifyWin: (
    reservationId: string,
    note: string | null,
  ) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [creatingOpen, setCreatingOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [reportingWin, setReportingWin] = useState<string | null>(null)
  const [winNote, setWinNote] = useState('')
  const { confirm, dialog } = useConfirm()

  const leadsById = new Map(leads.map((l) => [l.id, l.full_name]))

  async function submit(fd: FormData) {
    setBusy('create')
    const res = await onCreate(fd)
    setBusy(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Reserva registrada')
    setCreatingOpen(false)
    router.refresh()
  }

  async function handleConfirm(id: string) {
    if (
      !(await confirm(
        "¿Confirmar esta reserva? Las demás pendientes de este vehículo pasarán a 'No ganó'.",
      ))
    ) {
      return
    }
    setBusy(id)
    const res = await onConfirm(id)
    setBusy(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Reserva confirmada — vehículo asignado al ganador')
    router.refresh()
  }

  async function handleRelease(id: string) {
    if (!(await confirm('¿Liberar esta reserva?'))) {
      return
    }
    setBusy(id)
    const res = await onRelease(id)
    setBusy(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Reserva liberada')
    router.refresh()
  }

  async function handleNotifyWin(id: string) {
    setBusy(`${id}_win`)
    const res = await onNotifyWin(id, winNote || null)
    setBusy(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Reporte enviado — en espera de confirmación del dueño')
    setReportingWin(null)
    setWinNote('')
    router.refresh()
  }

  return (
    <div className="space-y-3">
      {dialog}
      <div className="flex items-center gap-2">
        <CalendarCheck size={15} className="text-(--color-copper)" />
        <span className="font-semibold text-sm">Reservas</span>
        {reservations.length > 0 && (
          <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
            {reservations.length}
          </span>
        )}
      </div>

      {reservations.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">
          Sin reservas registradas.
        </p>
      ) : (
        <div className="space-y-2">
          {reservations.map((r) => {
            const isOwnReservation = r.advisor_id === currentUserId
            const canRelease =
              r.status === 'pending' && (isAdminOrOwner || isOwnReservation)
            const canConfirm = r.status === 'pending' && isOwner
            const canReportWin =
              r.status === 'pending' &&
              isOwnReservation &&
              !r.win_reported_at &&
              !isAdminOrOwner
            return (
              <div
                key={r.id}
                className="rounded border border-(--color-line) bg-(--color-surface-2) p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className={STATUS_RES_CLASS[r.status] ?? 'badge'}>
                    {STATUS_RES_LABEL[r.status] ?? r.status}
                  </span>
                  {r.win_reported_at && r.status === 'pending' && (
                    <span className="rounded bg-(--color-copper)/15 px-2 py-0.5 text-xs font-medium text-(--color-copper)">
                      Reportada como ganada — pendiente de confirmación
                    </span>
                  )}
                  <span className="text-sm font-medium">
                    {leadsById.get(r.lead_id) ?? 'Lead'}
                  </span>
                  {(r.deposit_amount_usd || r.deposit_amount_bob) && (
                    <span className="text-xs text-(--color-ink-soft)">
                      Anticipo:{' '}
                      {r.deposit_amount_usd ? fmtUsd(r.deposit_amount_usd) : ''}
                      {r.deposit_amount_usd && r.deposit_amount_bob
                        ? ' / '
                        : ''}
                      {r.deposit_amount_bob ? fmtBob(r.deposit_amount_bob) : ''}
                    </span>
                  )}
                </div>
                {r.notes && (
                  <p className="mt-1 text-xs text-(--color-ink-faint)">
                    {r.notes}
                  </p>
                )}

                {(canConfirm || canRelease || canReportWin) && (
                  <div className="mt-2 space-y-2 border-t border-(--color-line) pt-2">
                    <div className="flex flex-wrap gap-2">
                      {canConfirm && (
                        <button
                          type="button"
                          onClick={() => handleConfirm(r.id)}
                          disabled={busy !== null}
                          className="btn btn-copper btn-sm text-xs"
                        >
                          {busy === r.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : null}
                          Confirmar ganador
                        </button>
                      )}
                      {canReportWin && reportingWin !== r.id && (
                        <button
                          type="button"
                          onClick={() => setReportingWin(r.id)}
                          className="btn btn-ghost btn-sm text-xs"
                        >
                          Reportar que gané
                        </button>
                      )}
                      {canRelease && (
                        <button
                          type="button"
                          onClick={() => handleRelease(r.id)}
                          disabled={busy !== null}
                          className="btn btn-ghost btn-sm text-xs text-(--color-rust)"
                        >
                          Liberar
                        </button>
                      )}
                    </div>

                    {reportingWin === r.id && (
                      <div className="space-y-2">
                        <input
                          type="text"
                          className="input text-xs"
                          placeholder="Nota opcional (número de oferta, etc.)"
                          value={winNote}
                          onChange={(e) => setWinNote(e.target.value)}
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleNotifyWin(r.id)}
                            disabled={busy !== null}
                            className="btn btn-copper btn-sm text-xs"
                          >
                            {busy === `${r.id}_win` ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : null}
                            Enviar reporte
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReportingWin(null)
                              setWinNote('')
                            }}
                            className="btn btn-ghost btn-sm text-xs"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {canCreate && (
        <>
          <button
            type="button"
            onClick={() => setCreatingOpen(true)}
            className="btn btn-ghost btn-sm"
          >
            <Plus size={13} /> Nueva reserva
          </button>

          <Modal
            open={creatingOpen}
            onClose={() => setCreatingOpen(false)}
            title="Nueva reserva"
          >
            <form action={submit} className="space-y-3">
              <Field label="Lead *">
                <select name="lead_id" required className="select" autoFocus>
                  <option value="">Seleccionar…</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.full_name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Anticipo USD">
                  <input
                    name="deposit_usd"
                    type="number"
                    step="0.01"
                    className="input"
                  />
                </Field>
                <Field label="Anticipo BOB">
                  <input
                    name="deposit_bob"
                    type="number"
                    step="0.01"
                    className="input"
                  />
                </Field>
                <Field label="Método">
                  <select name="method" className="select" defaultValue="cash">
                    <option value="cash">Efectivo</option>
                    <option value="transfer">Transferencia</option>
                    <option value="card">Tarjeta</option>
                    <option value="check">Cheque</option>
                    <option value="other">Otro</option>
                  </select>
                </Field>
                <Field label="Referencia">
                  <input name="reference" className="input" />
                </Field>
              </div>
              <Field label="Notas">
                <input name="notes" className="input" />
              </Field>
              <div className="flex gap-2 border-t border-(--color-line) pt-3">
                <button
                  type="submit"
                  disabled={busy === 'create'}
                  className="btn btn-copper btn-sm"
                >
                  {busy === 'create' && (
                    <Loader2 size={13} className="animate-spin" />
                  )}{' '}
                  Registrar reserva
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingOpen(false)}
                  className="btn btn-ghost btn-sm"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </Modal>
        </>
      )}
    </div>
  )
}

/* ---------------- Payments panel with refund management ---------------- */

const REFUND_STATUS_LABEL: Record<string, string> = {
  none: '',
  pending: 'Devolución pendiente',
  partial: 'Devuelto parcial',
  refunded: 'Devuelto',
  forfeited: 'Anticipo perdido',
}
const REFUND_STATUS_CLASS: Record<string, string> = {
  none: '',
  pending: 'badge badge-rust',
  partial: 'badge',
  refunded: 'badge badge-pine',
  forfeited: 'badge',
}

export function PaymentsPanel({
  payments,
  leadId,
  isAdminOrOwner,
  onAddPayment,
  onSetRefund,
}: {
  payments: VehiclePayment[]
  leadId: string | null
  isAdminOrOwner: boolean
  onAddPayment: (fd: FormData) => Promise<ActionResult>
  onSetRefund?: (paymentId: string, fd: FormData) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [managingRefund, setManagingRefund] = useState<string | null>(null)
  const [refundBusy, setRefundBusy] = useState(false)

  const paidUsd = payments
    .filter((p) => p.is_confirmed)
    .reduce((a, p) => a + (p.amount_usd ?? 0), 0)
  const refundedUsd = payments.reduce(
    (a, p) => a + (p.refund_amount_usd ?? 0),
    0,
  )
  const pendingRefunds = payments.filter(
    (p) => p.refund_status === 'pending',
  ).length

  async function submitRefund(paymentId: string, fd: FormData) {
    if (!onSetRefund) {
      return
    }
    setRefundBusy(true)
    const res = await onSetRefund(paymentId, fd)
    setRefundBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Devolución actualizada')
    setManagingRefund(null)
    router.refresh()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <Wallet size={16} className="text-(--color-copper)" /> Pagos
          {pendingRefunds > 0 && (
            <span className="badge badge-rust text-[0.65rem]">
              {pendingRefunds} dev. pend.
            </span>
          )}
        </h2>
        {leadId && <AddPayment action={onAddPayment} leadId={leadId} />}
      </div>

      {!leadId ? (
        <p className="text-sm text-(--color-ink-faint)">
          Vincula un cliente para registrar pagos.
        </p>
      ) : payments.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">
          Sin pagos registrados.
        </p>
      ) : (
        <>
          <div className="flex items-baseline gap-3">
            <span className="kicker">Confirmado</span>
            <span className="tabular text-lg font-semibold text-pine">
              {fmtUsd(paidUsd)}
            </span>
            {refundedUsd > 0 && (
              <>
                <span className="text-(--color-ink-faint) text-sm">—</span>
                <span className="kicker">Devuelto</span>
                <span className="tabular font-semibold text-(--color-rust)">
                  {fmtUsd(refundedUsd)}
                </span>
              </>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-(--color-line) text-left text-xs text-(--color-ink-faint)">
                  <th className="py-2 pr-3 font-medium">Concepto</th>
                  <th className="py-2 pr-3 font-medium">Fecha</th>
                  <th className="py-2 pr-3 font-medium">Método</th>
                  <th className="py-2 pr-3 text-right font-medium">USD</th>
                  <th className="py-2 text-right font-medium">BOB</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => {
                  const refStatus = p.refund_status ?? 'none'
                  const netUsd =
                    (p.amount_usd ?? 0) - (p.refund_amount_usd ?? 0)
                  const netBob =
                    (p.amount_bob ?? 0) - (p.refund_amount_bob ?? 0)
                  return (
                    <>
                      <tr
                        key={p.id}
                        className="border-b border-(--color-line)/60"
                      >
                        <td className="py-2 pr-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {p.concept}
                            {!p.is_confirmed && (
                              <span className="text-xs text-(--color-rust)">
                                pendiente
                              </span>
                            )}
                            {refStatus !== 'none' && (
                              <span
                                className={
                                  REFUND_STATUS_CLASS[refStatus] ?? 'badge'
                                }
                              >
                                {REFUND_STATUS_LABEL[refStatus]}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 pr-3 text-(--color-ink-soft)">
                          {fmtDate(p.payment_date)}
                        </td>
                        <td className="py-2 pr-3 text-(--color-ink-soft)">
                          {paymentMethodLabel[p.payment_method]}
                        </td>
                        <td className="tabular py-2 pr-3 text-right">
                          {p.amount_usd ? (
                            <>
                              {fmtUsd(p.amount_usd)}
                              {p.refund_amount_usd ? (
                                <span className="ml-1 text-xs text-(--color-ink-faint)">
                                  → {fmtUsd(netUsd)}
                                </span>
                              ) : null}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="tabular py-2 text-right">
                          {p.amount_bob ? (
                            <>
                              {fmtBob(p.amount_bob)}
                              {p.refund_amount_bob ? (
                                <span className="ml-1 text-xs text-(--color-ink-faint)">
                                  → {fmtBob(netBob)}
                                </span>
                              ) : null}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                      {isAdminOrOwner && managingRefund === p.id && (
                        <tr
                          key={`${p.id}_refund`}
                          className="border-b border-(--color-line)/60"
                        >
                          <td colSpan={5} className="pb-3 pt-2">
                            <form
                              action={(fd) => submitRefund(p.id, fd)}
                              className="rounded border border-(--color-line) bg-(--color-surface-2) p-3 space-y-2"
                            >
                              <p className="text-xs font-medium">
                                Gestionar devolución
                              </p>
                              <div className="grid gap-2 sm:grid-cols-3">
                                <Field label="Estado">
                                  <select
                                    name="refund_status"
                                    className="select text-xs"
                                    defaultValue={refStatus}
                                  >
                                    <option value="none">Sin devolución</option>
                                    <option value="pending">Pendiente</option>
                                    <option value="partial">Parcial</option>
                                    <option value="refunded">Devuelto</option>
                                    <option value="forfeited">
                                      Anticipo perdido
                                    </option>
                                  </select>
                                </Field>
                                <Field label="Monto USD">
                                  <input
                                    name="amount_usd"
                                    type="number"
                                    step="0.01"
                                    className="input text-xs"
                                    defaultValue={p.refund_amount_usd ?? ''}
                                  />
                                </Field>
                                <Field label="Monto BOB">
                                  <input
                                    name="amount_bob"
                                    type="number"
                                    step="0.01"
                                    className="input text-xs"
                                    defaultValue={p.refund_amount_bob ?? ''}
                                  />
                                </Field>
                                <Field label="Método">
                                  <select
                                    name="method"
                                    className="select text-xs"
                                    defaultValue={p.refund_method ?? 'cash'}
                                  >
                                    <option value="cash">Efectivo</option>
                                    <option value="transfer">
                                      Transferencia
                                    </option>
                                    <option value="card">Tarjeta</option>
                                    <option value="check">Cheque</option>
                                    <option value="other">Otro</option>
                                  </select>
                                </Field>
                                <Field label="Referencia">
                                  <input
                                    name="reference"
                                    className="input text-xs"
                                    defaultValue={p.refund_reference ?? ''}
                                  />
                                </Field>
                                <Field label="Motivo">
                                  <input
                                    name="reason"
                                    className="input text-xs"
                                    defaultValue={p.refund_reason ?? ''}
                                  />
                                </Field>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="submit"
                                  disabled={refundBusy}
                                  className="btn btn-copper btn-sm text-xs"
                                >
                                  {refundBusy && (
                                    <Loader2
                                      size={12}
                                      className="animate-spin"
                                    />
                                  )}{' '}
                                  Guardar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setManagingRefund(null)}
                                  className="btn btn-ghost btn-sm text-xs"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      )}
                      {isAdminOrOwner && managingRefund !== p.id && (
                        <tr
                          key={`${p.id}_refund_btn`}
                          className="border-b border-(--color-line)/40"
                        >
                          <td colSpan={5} className="pb-2 pt-0">
                            <button
                              type="button"
                              onClick={() => setManagingRefund(p.id)}
                              className="flex items-center gap-1 text-xs text-(--color-ink-faint) hover:text-(--color-copper)"
                            >
                              <RotateCcw size={11} /> Gestionar devolución
                            </button>
                          </td>
                        </tr>
                      )}
                    </>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

/* ---------------- Delete vehicle button ---------------- */

export function DeleteVehicleButton({
  onDelete,
}: {
  onDelete: () => Promise<{ ok?: boolean; error?: string }>
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handleDelete() {
    setBusy(true)
    const res = await onDelete()
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      setConfirming(false)
      return
    }
    toast.success('Vehículo eliminado')
    router.push('/vehiculos')
    router.refresh()
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="btn btn-ghost btn-sm text-(--color-rust)"
      >
        <Trash2 size={14} /> Eliminar
      </button>
    )
  }

  return (
    <div className="space-y-2 rounded border border-(--color-rust)/40 bg-(--color-rust)/5 p-3">
      <p className="text-sm font-medium text-(--color-rust)">
        ¿Eliminar este vehículo? Esta acción no se puede deshacer.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleDelete}
          disabled={busy}
          className="btn btn-sm"
          style={{ background: 'var(--color-rust)', color: '#fff' }}
        >
          {busy && <Loader2 size={13} className="animate-spin" />} Confirmar
          eliminación
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}
