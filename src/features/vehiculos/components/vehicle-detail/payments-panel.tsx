'use client'

import { Fragment, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2, Wallet, RotateCcw, Wrench } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { fmtUsd, fmtBob, fmtDate, paymentMethodLabel } from '@/lib/utils'
import type { VehiclePayment, VehiclePaymentPurpose } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'
import { AddPayment } from './add-payment'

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
  onSetPurpose,
  onConfirmPayment,
  bodyworkLine = null,
}: {
  payments: VehiclePayment[]
  leadId: string | null
  isAdminOrOwner: boolean
  onAddPayment: (fd: FormData) => Promise<ActionResult>
  onSetRefund?: (paymentId: string, fd: FormData) => Promise<ActionResult>
  /** Marca o desmarca un pago como de chapería (el dueño y el admin, por la RLS de pagos). */
  onSetPurpose?: (
    paymentId: string,
    purpose: VehiclePaymentPurpose,
  ) => Promise<ActionResult>
  /**
   * Confirma un pago pendiente (el dueño y el admin). Un camino de ida: no hay «desconfirmar» en
   * pantalla. Quién y cuándo confirmó lo estampa la base.
   */
  onConfirmPayment?: (paymentId: string) => Promise<ActionResult>
  /** «Chapería: pagado $300 de $1,000», ya redactado (`bodyworkPaidLine`); `null` = no se muestra. */
  bodyworkLine?: string | null
}) {
  const router = useRouter()
  const [managingRefund, setManagingRefund] = useState<string | null>(null)
  const [refundBusy, setRefundBusy] = useState(false)
  const [purposeBusy, setPurposeBusy] = useState<string | null>(null)
  const [confirmBusy, setConfirmBusy] = useState<string | null>(null)
  const { confirm, dialog } = useConfirm()

  async function confirmPayment(p: VehiclePayment) {
    if (!onConfirmPayment || confirmBusy) {
      return
    }
    const amount =
      p.amount_usd != null ? fmtUsd(p.amount_usd) : fmtBob(p.amount_bob ?? 0)
    const ok = await confirm(
      `¿Confirmar el pago «${p.concept}» por ${amount}? Un pago confirmado cuenta para los totales y para el % de chapería. Desde acá no se puede deshacer.`,
      { title: 'Confirmar pago', confirmLabel: 'Confirmar pago' },
    )
    if (!ok) {
      return
    }
    setConfirmBusy(p.id)
    const res = await onConfirmPayment(p.id)
    setConfirmBusy(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Pago confirmado')
    router.refresh()
  }

  async function togglePurpose(p: VehiclePayment) {
    if (!onSetPurpose) {
      return
    }
    setPurposeBusy(p.id)
    const res = await onSetPurpose(
      p.id,
      p.purpose === 'bodywork' ? 'vehicle' : 'bodywork',
    )
    setPurposeBusy(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      p.purpose === 'bodywork'
        ? 'El pago ya no cuenta para la chapería'
        : 'Pago marcado como de chapería',
    )
    router.refresh()
  }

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
      {dialog}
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

      {bodyworkLine && (
        <p
          className="flex items-center gap-1.5 text-sm text-(--color-ink-soft)"
          data-testid="bodywork-paid-line"
        >
          <Wrench size={14} className="text-(--color-copper-ink)" />
          {bodyworkLine}
        </p>
      )}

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
                    <Fragment key={p.id}>
                      <tr
                        key={p.id}
                        className="border-b border-(--color-line)/60"
                      >
                        <td className="py-2 pr-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {p.concept}
                            {p.purpose === 'bodywork' && (
                              <span className="badge badge-copper">
                                Chapería
                              </span>
                            )}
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
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                              <button
                                type="button"
                                onClick={() => setManagingRefund(p.id)}
                                className="flex items-center gap-1 text-xs text-(--color-ink-faint) hover:text-(--color-copper)"
                              >
                                <RotateCcw size={11} /> Gestionar devolución
                              </button>
                              {onConfirmPayment &&
                                !p.is_confirmed &&
                                refStatus === 'none' && (
                                  <button
                                    type="button"
                                    disabled={confirmBusy != null}
                                    onClick={() => confirmPayment(p)}
                                    data-testid="confirm-payment"
                                    className="flex items-center gap-1 text-xs font-medium text-(--color-pine-ink) hover:underline disabled:opacity-60"
                                  >
                                    {confirmBusy === p.id ? (
                                      <Loader2
                                        size={11}
                                        className="animate-spin"
                                      />
                                    ) : (
                                      <Check size={11} />
                                    )}{' '}
                                    Confirmar
                                  </button>
                                )}
                              {onSetPurpose && (
                                <button
                                  type="button"
                                  disabled={purposeBusy === p.id}
                                  onClick={() => togglePurpose(p)}
                                  className="flex items-center gap-1 text-xs text-(--color-ink-faint) hover:text-(--color-copper)"
                                >
                                  <Wrench size={11} />{' '}
                                  {p.purpose === 'bodywork'
                                    ? 'No es de chapería'
                                    : 'Marcar como chapería'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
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
