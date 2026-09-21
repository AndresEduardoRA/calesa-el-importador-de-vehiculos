'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Ban, Eye, Loader2, Plus, ReceiptText } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { InvoicePreviewModal } from '@/features/cotizaciones/components/invoice-preview-modal'
import { fmtBob, fmtUsd } from '@/lib/utils'
import { boliviaToday, parseDateOnly, serializeDateOnly } from '@/lib/dates'
import type { QuoteInvoiceRow } from '@/features/cotizaciones/queries/quote-invoices.client'
import {
  issueInvoice,
  voidInvoice,
} from '@/features/cotizaciones/invoice-actions'
import {
  rateForMode,
  usdEquivalentAtRate,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'

/**
 * Comprobantes de venta emitidos para una cotización final.
 *
 * Es el documento INTERNO que el negocio le entrega al cliente, con numeración
 * propia (`invoice_counters`). No es la factura fiscal del SIN — ver el
 * `COMMENT ON TABLE public.quote_invoices`.
 *
 * La tab sólo se monta si `kind === 'final'`: una preventa no es una venta y no
 * se factura.
 */
export function ComprobantesTab({
  quote,
  invoices,
  onChanged,
  resolvedExchangeMode,
  exchangeLabels,
  canIssue,
  canVoid,
}: {
  quote: QuoteDetail
  /** Los trae el body: la línea de Adjuntos usa la misma lista. */
  invoices: QuoteInvoiceRow[]
  /** Pide al body que recargue tras emitir o anular. */
  onChanged: () => void
  resolvedExchangeMode: ExchangeMode
  exchangeLabels: QuoteExchangeLabels
  /** Autor de la cotización o admin/owner. */
  canIssue: boolean
  /** Sólo admin/owner. */
  canVoid: boolean
}) {
  const [issuing, setIssuing] = useState(false)
  const [voiding, setVoiding] = useState<QuoteInvoiceRow | null>(null)
  const [previewing, setPreviewing] = useState<QuoteInvoiceRow | null>(null)

  // Un solo comprobante vigente por cotización. Es un gate de INTERFAZ: el
  // esquema no tiene UNIQUE sobre `quote_id`, así que emitir otro sigue siendo
  // posible por la BD. Para reemplazarlo hay que anular el anterior, que es
  // justo para lo que existe la anulación.
  const vigente = invoices.find((r) => r.voided_at == null) ?? null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-(--color-ink-faint)">
          Comprobante de venta interno. No reemplaza a la factura fiscal.
        </p>

        {canIssue && (
          <button
            type="button"
            className="btn btn-copper btn-sm gap-1.5"
            disabled={vigente != null}
            title={
              vigente
                ? 'Ya hay un comprobante vigente. Anulalo primero.'
                : 'Emitir comprobante'
            }
            onClick={() => setIssuing(true)}
          >
            <Plus size={15} /> Emitir
          </button>
        )}
      </div>

      {vigente && canIssue && (
        <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
          Ya hay un comprobante vigente ({vigente.series}-{vigente.number}).
          Para emitir otro, anulá ese primero.
        </p>
      )}

      {invoices.length === 0 ? (
        <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-8 text-center text-sm text-(--color-ink-soft)">
          Todavía no se emitió ningún comprobante para esta venta.
        </p>
      ) : (
        <ul className="space-y-2">
          {invoices.map((inv) => {
            const anulado = inv.voided_at != null
            return (
              <li
                key={inv.id}
                className={`rounded-lg border p-3 ${
                  anulado
                    ? 'border-(--color-line) bg-(--color-surface-2) opacity-70'
                    : 'border-(--color-pine)/40 bg-(--color-pine-soft)'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className={`flex items-center gap-1.5 font-medium ${
                        anulado ? 'text-(--color-ink-faint) line-through' : ''
                      }`}
                    >
                      <ReceiptText size={14} className="shrink-0" />
                      {inv.series}-{inv.number}
                    </p>
                    <p className="mt-0.5 text-sm text-(--color-ink-soft)">
                      {inv.customer_name}
                      {inv.customer_tax_id
                        ? ` · NIT ${inv.customer_tax_id}`
                        : ''}
                    </p>
                    <p className="text-xs text-(--color-ink-faint)">
                      {inv.issued_at} · {fmtUsd(Number(inv.amount_usd), false)}
                      {inv.amount_bob != null
                        ? ` · ${fmtBob(Number(inv.amount_bob), false)}`
                        : ''}
                      {inv.issuer?.full_name
                        ? ` · ${inv.issuer.full_name}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {/* También los anulados: la anulación invalida el
                        documento, no lo borra. El PDF sale con el sello. */}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm gap-1"
                      onClick={() => setPreviewing(inv)}
                    >
                      <Eye size={14} /> Ver
                    </button>

                    {canVoid && !anulado && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm gap-1"
                        onClick={() => setVoiding(inv)}
                      >
                        <Ban size={14} /> Anular
                      </button>
                    )}
                  </div>
                </div>

                {anulado && (
                  <p className="mt-2 border-t border-(--color-line) pt-2 text-xs text-(--color-rust)">
                    Anulado
                    {inv.voider?.full_name
                      ? ` por ${inv.voider.full_name}`
                      : ''}
                    : {inv.void_reason}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {issuing && (
        <IssueModal
          quote={quote}
          resolvedExchangeMode={resolvedExchangeMode}
          exchangeLabels={exchangeLabels}
          onClose={() => setIssuing(false)}
          onDone={() => {
            setIssuing(false)
            onChanged()
          }}
        />
      )}

      {previewing && (
        <InvoicePreviewModal
          invoice={previewing}
          quote={quote}
          onClose={() => setPreviewing(null)}
        />
      )}

      {voiding && (
        <VoidModal
          invoice={voiding}
          onClose={() => setVoiding(null)}
          onDone={() => {
            setVoiding(null)
            onChanged()
          }}
        />
      )}
    </div>
  )
}

/* ───────────────────────────── Emitir ─────────────────────────────────── */

function IssueModal({
  quote,
  resolvedExchangeMode,
  exchangeLabels,
  onClose,
  onDone,
}: {
  quote: QuoteDetail
  resolvedExchangeMode: ExchangeMode
  exchangeLabels: QuoteExchangeLabels
  onClose: () => void
  onDone: () => void
}) {
  // El total y el tipo de cambio dependen del modo con el que se cotizó: en
  // paralelo (o «ambos», que muestra el paralelo primero) manda el blue; en
  // oficial, el oficial. Es prellenado, no imposición: todo es editable.
  const totalUsd = rateForMode(
    resolvedExchangeMode,
    {
      official: quote.computed_total_usd ?? 0,
      parallel: quote.computed_total_usd_blue ?? quote.computed_total_usd ?? 0,
      customs:
        quote.import_source === 'office'
          ? (quote.computed_total_usd ?? 0)
          : usdEquivalentAtRate(
              quote.computed_total_bob ?? 0,
              quote.customs_dollar,
            ),
    },
    exchangeLabels,
  ).rate
  const tc = rateForMode(
    resolvedExchangeMode,
    {
      official: quote.official_dollar,
      parallel: quote.blue_dollar,
      customs: quote.customs_dollar,
    },
    exchangeLabels,
  ).rate

  const [issuedAt, setIssuedAt] = useState<Date | null>(() =>
    parseDateOnly(boliviaToday()),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError(null)

    const fd = new FormData(e.currentTarget)
    const num = (k: string) => {
      const v = fd.get(k)
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
      return isNaN(n) ? null : n
    }
    const str = (k: string) => {
      const v = fd.get(k)
      const s = typeof v === 'string' ? v.trim() : ''
      return s === '' ? null : s
    }

    const amount = num('amount_usd')
    if (amount == null) {
      setError('Ingresá el monto en dólares.')
      setSaving(false)
      return
    }

    const res = await issueInvoice(quote.id, {
      customer_name: String(fd.get('customer_name') ?? '').trim(),
      customer_tax_id: str('customer_tax_id'),
      amount_usd: amount,
      amount_bob: num('amount_bob'),
      exchange_rate: num('exchange_rate'),
      issued_at: issuedAt ? serializeDateOnly(issuedAt) : null,
      notes: str('notes'),
    }).catch((e: unknown) => ({
      error: e instanceof Error ? e.message : 'Error al emitir.',
    }))

    setSaving(false)
    if ('error' in res && res.error) {
      setError(res.error)
      return
    }
    toast.success(
      'number' in res && res.number
        ? `Comprobante ${res.series}-${res.number} emitido.`
        : 'Comprobante emitido.',
    )
    onDone()
  }

  return (
    <Modal open onClose={onClose} title="Emitir comprobante" size="md">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="customer_name">
              Cliente
            </label>
            <input
              id="customer_name"
              name="customer_name"
              className="input"
              required
              defaultValue={quote.lead?.full_name ?? ''}
            />
          </div>
          <div>
            <label className="label" htmlFor="customer_tax_id">
              NIT
            </label>
            <input
              id="customer_tax_id"
              name="customer_tax_id"
              className="input"
            />
          </div>
          <div>
            <label className="label">Fecha</label>
            <DateTimePicker
              mode="date"
              value={issuedAt}
              onChange={setIssuedAt}
            />
          </div>
          <div>
            <label className="label" htmlFor="amount_usd">
              Monto USD
            </label>
            <input
              id="amount_usd"
              name="amount_usd"
              type="number"
              min="0"
              step="0.01"
              className="input"
              required
              defaultValue={totalUsd}
            />
          </div>
          <div>
            <label className="label" htmlFor="exchange_rate">
              Tipo de cambio
            </label>
            <input
              id="exchange_rate"
              name="exchange_rate"
              type="number"
              min="0"
              step="0.0001"
              className="input"
              defaultValue={tc}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="amount_bob">
              Monto Bs
            </label>
            <input
              id="amount_bob"
              name="amount_bob"
              type="number"
              min="0"
              step="0.01"
              className="input"
              defaultValue={quote.computed_total_bob ?? ''}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="notes">
              Observaciones
            </label>
            <textarea id="notes" name="notes" className="textarea" rows={2} />
          </div>
        </div>

        {error && <p className="text-sm text-(--color-rust)">{error}</p>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="btn btn-copper btn-sm gap-1.5"
            disabled={saving}
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Emitir
          </button>
        </div>
      </form>
    </Modal>
  )
}

/* ───────────────────────────── Anular ─────────────────────────────────── */

/**
 * No usa `useConfirm`: ese helper resuelve un `boolean` y no puede pedir texto,
 * y el CHECK `quote_invoices_void_chk` exige que el motivo venga junto con la
 * fecha y el actor.
 */
function VoidModal({
  invoice,
  onClose,
  onDone,
}: {
  invoice: QuoteInvoiceRow
  onClose: () => void
  onDone: () => void
}) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setSaving(true)
    setError(null)
    const res = await voidInvoice(invoice.id, reason).catch((e: unknown) => ({
      error: e instanceof Error ? e.message : 'Error al anular.',
    }))
    setSaving(false)
    if ('error' in res && res.error) {
      setError(res.error)
      return
    }
    toast.success(`Comprobante ${invoice.series}-${invoice.number} anulado.`)
    onDone()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Anular ${invoice.series}-${invoice.number}`}
      size="sm"
    >
      <div className="space-y-3">
        <p className="text-sm text-(--color-ink-soft)">
          El comprobante se marca como anulado y conserva su número — no se
          borra ni se reutiliza.
        </p>

        <div>
          <label className="label" htmlFor="void_reason">
            Motivo
          </label>
          <textarea
            id="void_reason"
            className="textarea"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Por qué se anula"
          />
        </div>

        {error && <p className="text-sm text-(--color-rust)">{error}</p>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-copper btn-sm gap-1.5"
            onClick={submit}
            disabled={saving || reason.trim() === ''}
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Anular
          </button>
        </div>
      </div>
    </Modal>
  )
}
