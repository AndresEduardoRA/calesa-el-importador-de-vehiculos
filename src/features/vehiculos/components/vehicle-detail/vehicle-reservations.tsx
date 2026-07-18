'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Loader2, CalendarCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { useConfirm } from '@/components/ui/use-confirm'
import { fmtUsd, fmtBob } from '@/lib/utils'
import type { LeadSafe, VehicleReservation } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'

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
