'use client'

import { Fragment, useState } from 'react'
import { Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { cn, fmtUsd } from '@/lib/utils'
import { useConfirm } from '@/components/ui/use-confirm'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import {
  createTransportRate,
  deleteTransportRate,
  updateTransportRate,
} from '@/features/configuracion/actions/transport-actions'
import {
  DEALER_CONTAINERS,
  type DealerContainer,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import type { RouteWithRates } from '@/features/cotizaciones/queries/transport-routes.client'
import type { TransportRateInput } from '@/features/configuracion/types'
import type { TransportRate } from '@/types/database'

const thCls =
  'px-2 py-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)'

const editInput =
  'w-full rounded border border-(--color-line) bg-(--color-surface) px-1.5 py-1 text-xs outline-none focus:border-(--color-copper)'

const iconBtn =
  'rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper) disabled:opacity-50'

/** La columna del contenedor que se está cotizando va resaltada (sólo en una suelta). */
const ACTIVE_COL = 'bg-(--color-copper)/10'

/**
 * Qué hace un clic en la tabla. En la PAREJA (el cotizador de alta y su edición)
 * la fila entera es el botón: aplica el precio de 20 pies y el de 40 pies y guarda
 * el destino (docs/dealer-pareja.md §4). En una dealer SUELTA se conserva el
 * comportamiento de siempre: un clic en el precio del contenedor que se cotiza.
 */
export type DealerRateSelection =
  | {
      mode: 'pair'
      onSelect: (selection: {
        destination: string
        price_20: number
        price_40: number
      }) => void
    }
  | {
      mode: 'container'
      /** El contenedor de la cotización: su columna es la resaltada y la que aplica. */
      container: DealerContainer
      onSelect: (price: number) => void
    }

/** Lo que le falta a un destino para llenar la pareja; `null` si tiene los dos precios. */
export function missingPairPrices(
  rate: Pick<TransportRate, 'price_20' | 'price_40'>,
): string | null {
  const missing = [
    ...(rate.price_20 === null ? ['20'] : []),
    ...(rate.price_40 === null ? ['40'] : []),
  ]
  return missing.length > 0
    ? `Falta el precio de ${missing.join(' y ')} pies`
    : null
}

interface RateDraft {
  category: string
  price_20: string
  price_40: string
}

const EMPTY: RateDraft = { category: '', price_20: '', price_40: '' }

function priceOf(rate: TransportRate, container: DealerContainer) {
  return container === 20 ? rate.price_20 : rate.price_40
}

function toPrice(v: string): number | null {
  const t = v.trim()
  if (t === '') {
    return null
  }
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/**
 * Tabla de destinos de la ruta `dealer`: un precio para el contenedor de 20 pies
 * y otro para el de 40 pies. Propia de dealer, no `TransportRatesTable`: aquella
 * alterna UNA columna oficina/cliente y arrastra el editor de carrocerías y los
 * avisos de mapeo, que no tienen sentido para un destino.
 *
 * En la pareja, la fila entera es el botón (`selection.mode === 'pair'`); un
 * destino sin uno de los dos precios queda deshabilitado y dice cuál falta.
 * En una suelta, aplicar un precio es un clic en la columna del contenedor que
 * se está cotizando; la otra columna es sólo informativa. Admin/owner
 * (`canEdit`) agregan, editan y borran destinos aquí mismo —también el precio
 * que falta—; el asesor sólo elige.
 */
export function TransportRatesDealerTable({
  route,
  selection,
  onChanged,
}: {
  route: RouteWithRates
  selection: DealerRateSelection
  /** Refresca la ruta tras una mutación. */
  onChanged: () => void | Promise<void>
}) {
  const container = selection.mode === 'container' ? selection.container : null
  const { canEdit } = useQuoteDefaults()
  const { confirm, dialog } = useConfirm()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<RateDraft>(EMPTY)
  const [busy, setBusy] = useState(false)

  // Los inactivos sólo se muestran a quien puede gestionarlos.
  const rows = route.rates.filter((r) => canEdit || r.is_active)
  const columnCount = canEdit ? 4 : 3

  async function run(fn: () => Promise<{ ok?: boolean; error?: string }>) {
    setBusy(true)
    const res = await fn()
    if (res.error) {
      setBusy(false)
      toast.error(res.error)
      return false
    }
    await onChanged()
    setBusy(false)
    return true
  }

  async function save(id: string | null) {
    const category = draft.category.trim()
    if (!category) {
      toast.error('El destino es obligatorio')
      return
    }
    if (route.rates.some((r) => r.id !== id && r.category === category)) {
      toast.error('Ya existe un destino con ese nombre')
      return
    }
    const payload: TransportRateInput = {
      category,
      office_price: null,
      client_price: null,
      price_20: toPrice(draft.price_20),
      price_40: toPrice(draft.price_40),
      sort_order:
        route.rates.find((r) => r.id === id)?.sort_order ?? rows.length,
      is_active: route.rates.find((r) => r.id === id)?.is_active ?? true,
      body_styles: [],
    }
    const ok = await run(() =>
      id
        ? updateTransportRate(id, payload)
        : createTransportRate(route.id, payload),
    )
    if (ok) {
      setEditingId(null)
      setAdding(false)
    }
  }

  async function remove(id: string, category: string) {
    const yes = await confirm(`¿Eliminar el destino «${category}»?`, {
      confirmLabel: 'Eliminar',
    })
    if (yes) {
      await run(() => deleteTransportRate(id))
    }
  }

  // La fila de edición son los tres campos; guardar y cancelar van en una fila
  // propia debajo, porque a 390 px los íconos quedaban fuera de la tabla.
  const editRows = (id: string | null, border = '') => (
    <>
      <tr className={cn(border, id === null && 'bg-(--color-surface-2)/40')}>
        <td className="px-2 pt-2 pb-1">
          <input
            autoFocus={id === null}
            aria-label="Destino"
            className={cn(editInput, 'min-w-20')}
            placeholder="Destino"
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
          />
        </td>
        {DEALER_CONTAINERS.map((c) => {
          const field = c === 20 ? 'price_20' : 'price_40'
          return (
            <td key={c} colSpan={c === 40 ? 2 : 1} className="px-2 pt-2 pb-1">
              <input
                aria-label={`Precio ${c} pies`}
                className={cn(editInput, 'min-w-14 text-right')}
                type="number"
                min="0"
                step="0.01"
                placeholder="—"
                value={draft[field]}
                onChange={(e) =>
                  setDraft({ ...draft, [field]: e.target.value })
                }
              />
            </td>
          )
        })}
      </tr>
      <tr className={id === null ? 'bg-(--color-surface-2)/40' : undefined}>
        <td colSpan={columnCount} className="px-2 pt-1 pb-2">
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              aria-label="Cancelar"
              disabled={busy}
              className="btn btn-sm"
              onClick={() => {
                setEditingId(null)
                setAdding(false)
              }}
            >
              <X size={13} /> Cancelar
            </button>
            <button
              type="button"
              aria-label="Guardar destino"
              disabled={busy}
              className="btn btn-copper btn-sm"
              onClick={() => save(id)}
            >
              {busy ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Check size={13} />
              )}{' '}
              Guardar
            </button>
          </div>
        </td>
      </tr>
    </>
  )

  /** Editar y eliminar un destino (admin/owner): iguales en los dos modos. */
  const actionButtons = (row: TransportRate) => (
    <div className="flex items-center justify-end">
      <button
        type="button"
        title="Editar"
        aria-label={`Editar ${row.category}`}
        className={iconBtn}
        onClick={() => {
          setAdding(false)
          setEditingId(row.id)
          setDraft({
            category: row.category,
            price_20: row.price_20 == null ? '' : String(row.price_20),
            price_40: row.price_40 == null ? '' : String(row.price_40),
          })
        }}
      >
        <Pencil size={13} />
      </button>
      <button
        type="button"
        title="Eliminar"
        aria-label={`Eliminar ${row.category}`}
        className={iconBtn}
        onClick={() => remove(row.id, row.category)}
      >
        <Trash2 size={13} />
      </button>
    </div>
  )

  if (rows.length === 0 && !canEdit) {
    return (
      <p className="rounded-lg border border-dashed border-(--color-line) p-4 text-center text-sm text-(--color-ink-faint)">
        Sin tarifas cargadas.
      </p>
    )
  }

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-(--color-line)">
        <table className="w-full text-sm" data-testid="dealer-rates-table">
          <thead>
            <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
              <th className={cn(thCls, 'text-left')}>Destino</th>
              {DEALER_CONTAINERS.map((c) => (
                <th
                  key={c}
                  data-active={c === container ? 'true' : undefined}
                  className={cn(
                    thCls,
                    'text-right whitespace-nowrap',
                    c === container && ACTIVE_COL,
                  )}
                >
                  {c} pies
                </th>
              ))}
              {canEdit && <th className={cn(thCls, 'w-16')} />}
            </tr>
          </thead>

          <tbody>
            {rows.map((row, i) => {
              const border = i > 0 ? 'border-t border-(--color-line)' : ''

              if (editingId === row.id) {
                return (
                  <Fragment key={row.id}>{editRows(row.id, border)}</Fragment>
                )
              }

              if (selection.mode === 'pair') {
                const applyPair = selection.onSelect
                const { price_20, price_40 } = row
                const unavailable = !row.is_active
                  ? 'Destino inactivo'
                  : missingPairPrices(row)
                const apply = () => {
                  if (!unavailable && price_20 !== null && price_40 !== null) {
                    applyPair({
                      destination: row.category,
                      price_20,
                      price_40,
                    })
                  }
                }
                return (
                  <tr
                    key={row.id}
                    data-testid="dealer-rate-row"
                    onClick={unavailable ? undefined : apply}
                    className={cn(
                      border,
                      unavailable
                        ? 'opacity-60'
                        : 'cursor-pointer transition-colors hover:bg-(--color-copper)/10',
                    )}
                  >
                    <td className="px-2 py-2.5">
                      <button
                        type="button"
                        disabled={unavailable !== null}
                        title={
                          unavailable ??
                          'Aplicar este destino: llena las dos versiones y lo guarda'
                        }
                        aria-label={
                          unavailable
                            ? `${row.category}: ${unavailable.toLowerCase()}`
                            : `Aplicar ${row.category}: 20 pies ${fmtUsd(price_20 ?? 0)} · 40 pies ${fmtUsd(price_40 ?? 0)}`
                        }
                        className="block w-full text-left disabled:cursor-not-allowed"
                      >
                        {row.category}
                        {unavailable && (
                          <span className="block text-xs font-normal text-(--color-ink-faint)">
                            {unavailable}
                          </span>
                        )}
                      </button>
                    </td>
                    {DEALER_CONTAINERS.map((c) => {
                      const price = priceOf(row, c)
                      return (
                        <td
                          key={c}
                          className="px-2 py-2.5 text-right font-mono font-semibold whitespace-nowrap"
                        >
                          {price !== null ? (
                            fmtUsd(price)
                          ) : (
                            <span className="font-normal text-(--color-ink-faint)">
                              —
                            </span>
                          )}
                        </td>
                      )
                    })}
                    {canEdit && (
                      // Editar o borrar un destino no lo aplica: el clic no sube a la fila.
                      <td
                        className="px-1 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {actionButtons(row)}
                      </td>
                    )}
                  </tr>
                )
              }

              return (
                <tr
                  key={row.id}
                  className={cn(border, !row.is_active && 'opacity-60')}
                >
                  <td className="px-2 py-2.5">
                    {row.category}
                    {!row.is_active && (
                      <span className="ml-1.5 rounded bg-(--color-surface-2) px-1 text-[10px] text-(--color-ink-faint)">
                        Inactivo
                      </span>
                    )}
                  </td>
                  {DEALER_CONTAINERS.map((c) => {
                    const price = priceOf(row, c)
                    const active = c === container
                    return (
                      <td
                        key={c}
                        data-active={active ? 'true' : undefined}
                        className={cn(
                          'px-2 py-2.5 text-right font-mono font-semibold whitespace-nowrap',
                          active && ACTIVE_COL,
                        )}
                      >
                        {!active ? (
                          <span className="text-(--color-ink-faint)">
                            {price !== null ? fmtUsd(price) : '—'}
                          </span>
                        ) : price !== null && row.is_active ? (
                          <button
                            type="button"
                            title="Aplicar este precio"
                            aria-label={`Aplicar ${fmtUsd(price)} · ${row.category}`}
                            onClick={() => selection.onSelect(price)}
                            className="rounded px-1.5 py-0.5 transition-colors hover:bg-(--color-copper)/20 hover:text-(--color-copper)"
                          >
                            {fmtUsd(price)}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled
                            title={
                              row.is_active
                                ? `Sin precio para ${c} pies`
                                : 'Destino inactivo'
                            }
                            aria-label={`${row.category}: ${
                              row.is_active
                                ? `sin precio para ${c} pies`
                                : 'destino inactivo'
                            }`}
                            className="cursor-not-allowed rounded px-1.5 py-0.5 text-xs font-normal text-(--color-ink-faint)"
                          >
                            {row.is_active ? 'Sin precio' : 'Inactivo'}
                          </button>
                        )}
                      </td>
                    )
                  })}
                  {canEdit && (
                    <td className="px-1 py-2.5">{actionButtons(row)}</td>
                  )}
                </tr>
              )
            })}

            {rows.length === 0 && !adding && (
              <tr>
                <td
                  colSpan={columnCount}
                  className="px-3 py-4 text-center text-sm text-(--color-ink-faint)"
                >
                  Aún no hay destinos.
                </td>
              </tr>
            )}

            {canEdit &&
              adding &&
              editRows(null, 'border-t border-(--color-line)')}

            {canEdit && !adding && (
              <tr className="border-t border-(--color-line)">
                <td colSpan={columnCount} className="px-3 py-1.5">
                  <button
                    type="button"
                    className="flex items-center gap-1 text-xs text-(--color-ink-faint) transition-colors hover:text-(--color-copper)"
                    onClick={() => {
                      setEditingId(null)
                      setAdding(true)
                      setDraft(EMPTY)
                    }}
                  >
                    <Plus size={12} /> Añadir destino
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {dialog}
    </>
  )
}
