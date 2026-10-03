'use client'

import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Field } from '@/components/ui/ui'
import { moveStockItem } from '../../actions/stock-actions'
import { CURRENCY_OPTIONS, formatTotals, isPartCurrency } from '../../lib/money'
import {
  EMPTY_STOCK_MOVE,
  MAX_NAME,
  MAX_NOTE,
  isSaleMode,
  validateStockMove,
  type StockMoveForm,
  type StockMoveMode,
} from '../../lib/stock'
import type { ProjectChoice, StockRow } from '../../types'
import { PartProjectCombobox } from './part-project-combobox'

type Way = 'reassign' | 'sale'
type SaleTarget = 'sale-new' | 'sale-existing'

const WAY_OPTIONS = [
  { value: 'reassign', label: 'Reasignar a un proyecto' },
  { value: 'sale', label: 'Vender suelto' },
] as const

const SALE_OPTIONS = [
  { value: 'sale-new', label: 'Venta suelta nueva' },
  { value: 'sale-existing', label: 'Una venta suelta que ya existe' },
] as const

/**
 * Sacar un sobrante del stock: **una sola operación —mover el repuesto a otro
 * proyecto—** con dos formas (decisión #6 de §14).
 *
 *  · **Reasignar**: a un proyecto abierto (de un vehículo). El precio es opcional:
 *    vacío conserva el que tenía.
 *  · **Vender suelto**: a una venta suelta —sin vehículo, con su propio cliente—
 *    nueva (cliente y teléfono) o ya existente, **con el precio y la moneda de la
 *    venta** (obligatorios: sin precio no hay venta).
 *
 * Las compras ligadas al repuesto viajan con él: el margen del proyecto de origen
 * y el del destino se recalculan solos. Con `parts.cost.read` se muestra lo que
 * costó (`row.linkedCost`); sin ella no se muestra ningún costo y la operación
 * funciona igual.
 *
 * El conflicto (`PT409`: «alguien lo movió antes») se dice en el propio modal con
 * un botón para recargar. El formulario se remonta (vía `key` del padre) cada vez
 * que se abre.
 */
export function MoveStockModal({
  row,
  initialWay,
  onClose,
}: {
  row: StockRow | null
  initialWay: Way
  onClose: () => void
}) {
  return (
    <Modal
      open={row != null}
      onClose={onClose}
      title="Sacar del stock"
      {...(row ? { subtitle: row.description } : {})}
      size="lg"
    >
      {row && (
        <MoveStockForm
          key={`${row.itemId}-${initialWay}`}
          row={row}
          initialWay={initialWay}
          onClose={onClose}
        />
      )}
    </Modal>
  )
}

function MoveStockForm({
  row,
  initialWay,
  onClose,
}: {
  row: StockRow
  initialWay: Way
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [way, setWay] = useState<Way>(initialWay)
  const [saleTarget, setSaleTarget] = useState<SaleTarget>('sale-new')
  const [target, setTarget] = useState<ProjectChoice | null>(null)
  const [clientName, setClientName] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [price, setPrice] = useState('')
  const [currency, setCurrency] = useState<string>(row.priceCurrency)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const priceId = useId()

  const mode: StockMoveMode = way === 'reassign' ? 'reassign' : saleTarget
  const form: StockMoveForm = {
    ...EMPTY_STOCK_MOVE,
    mode,
    targetProjectId: mode === 'sale-new' ? null : (target?.id ?? null),
    clientName,
    clientPhone,
    price,
    currency: isPartCurrency(currency) ? currency : EMPTY_STOCK_MOVE.currency,
    note,
  }
  const problem = validateStockMove(form)
  const sale = isSaleMode(mode)
  const cost = row.linkedCost ? formatTotals(row.linkedCost) : null

  function pickWay(next: Way) {
    setWay(next)
    setTarget(null)
    setError(null)
    setConflict(false)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (problem || pending) {
      return
    }
    setError(null)
    setConflict(false)
    startTransition(async () => {
      const res = await moveStockItem({
        itemId: row.itemId,
        expectedProjectId: row.projectId,
        form,
      })
      if (res.error) {
        setError(res.error)
        setConflict(res.conflict === true)
        return
      }
      toast.success(
        sale
          ? 'Repuesto vendido suelto.'
          : 'Repuesto reasignado al otro proyecto.',
      )
      onClose()
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="m-0 text-[13px] text-(--color-ink-soft)">
        Sale de{' '}
        <strong className="text-(--color-ink)">{row.projectLabel}</strong>{' '}
        (cliente {row.clientName}). Sus compras ligadas viajan con él, así el
        margen de los dos proyectos queda bien.
        {row.linkedCost != null && (
          <>
            {' '}
            Costo ligado:{' '}
            <span data-linked-cost className="tabular font-medium">
              {cost ?? 'sin compras ligadas'}
            </span>
            .
          </>
        )}
      </p>

      <SegmentedControl
        options={WAY_OPTIONS}
        value={way}
        onChange={(v) => pickWay(v as Way)}
        ariaLabel="Cómo sale del stock"
        disabled={pending}
      />

      {way === 'reassign' ? (
        <Field
          label="Proyecto de destino *"
          hint="Un proyecto abierto. El repuesto conserva su fase."
        >
          <PartProjectCombobox
            value={target}
            onChange={setTarget}
            kind="vehicle"
            excludeId={row.projectId}
            ariaLabel="Proyecto de destino"
          />
        </Field>
      ) : (
        <div className="space-y-3">
          <SegmentedControl
            options={SALE_OPTIONS}
            value={saleTarget}
            onChange={(v) => {
              setSaleTarget(v as SaleTarget)
              setTarget(null)
            }}
            ariaLabel="A qué venta suelta"
            disabled={pending}
          />
          {saleTarget === 'sale-new' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre del cliente *">
                <input
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  maxLength={MAX_NAME}
                  aria-label="Nombre del cliente de la venta"
                  className="input"
                  disabled={pending}
                />
              </Field>
              <Field label="Teléfono del cliente">
                <input
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  maxLength={MAX_NAME}
                  inputMode="tel"
                  placeholder="Opcional"
                  aria-label="Teléfono del cliente de la venta"
                  className="input"
                  disabled={pending}
                />
              </Field>
            </div>
          ) : (
            <Field label="Venta suelta *">
              <PartProjectCombobox
                value={target}
                onChange={setTarget}
                kind="loose_sale"
                excludeId={row.projectId}
                ariaLabel="Venta suelta de destino"
              />
            </Field>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <Field
          label={sale ? 'Precio de la venta *' : 'Precio al cliente'}
          hint={
            sale
              ? 'El precio al que se vende, con su moneda.'
              : 'Opcional: vacío conserva el precio que ya tenía.'
          }
        >
          <input
            id={priceId}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="decimal"
            aria-label="Precio"
            className="input tabular"
            disabled={pending}
          />
        </Field>
        <Field label="Moneda">
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            aria-label="Moneda del precio"
            className="input"
            disabled={pending}
          >
            {CURRENCY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field
        label="Nota"
        hint="Queda en el historial del repuesto, junto al destino."
      >
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={MAX_NOTE}
          aria-label="Nota de la salida del stock"
          className="input"
          disabled={pending}
        />
      </Field>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-(--color-rust) bg-(--color-rust-soft) px-3 py-2 text-[12.5px] text-(--color-rust-ink)"
        >
          <span className="min-w-0 flex-1">{error}</span>
          {conflict && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onClose()
                router.refresh()
              }}
            >
              Recargar
            </button>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={problem != null || pending}
          title={problem ?? undefined}
          className="btn btn-copper btn-sm"
        >
          {pending && <Loader2 size={13} className="animate-spin" />}
          {sale ? 'Vender' : 'Reasignar'}
        </button>
      </div>
    </form>
  )
}
