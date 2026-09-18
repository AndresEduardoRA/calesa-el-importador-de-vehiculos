'use client'

import { Fragment, useState } from 'react'
import { Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { useConfirm } from '@/components/ui/use-confirm'
import { fmtUsd } from '@/lib/utils'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { useChinaCommissionReference } from '@/features/cotizaciones/hooks/use-china-commission-reference'
import {
  createChinaCommissionRate,
  updateChinaCommissionRate,
  deleteChinaCommissionRate,
} from '@/features/configuracion/actions/china-commission-actions'
import type { ChinaCommissionRateInput } from '@/features/configuracion/types'

const cellBtn =
  'rounded px-1.5 py-0.5 font-mono text-xs font-semibold transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)'

const thCls =
  'px-3 py-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)'

const editInput =
  'w-full rounded border border-(--color-line) bg-(--color-surface) px-1.5 py-1 text-xs outline-none focus:border-(--color-copper)'

const iconBtn =
  'rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)'

/** Borrador de fila de «comisiones China». `total` no está: es columna
 * generada (venta + transporte + grúa), sólo se muestra. */
interface CommissionDraft {
  category: string
  venta: string
  transporte: string
  grua: string
  sort_order: string
  is_active: boolean
}

const EMPTY: CommissionDraft = {
  category: '',
  venta: '',
  transporte: '',
  grua: '',
  sort_order: '',
  is_active: true,
}

function toAmount(v: string): number | null {
  const t = v.trim()
  if (t === '') {
    return null
  }
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** Previsualización local del total mientras se edita — la columna real la
 * calcula Postgres (GENERATED ALWAYS), esto es sólo feedback visual. */
function previewTotal(d: CommissionDraft): number {
  return (
    (toAmount(d.venta) ?? 0) +
    (toAmount(d.transporte) ?? 0) +
    (toAmount(d.grua) ?? 0)
  )
}

/**
 * Comisiones China del cotizador. Cualquiera puede consultar la tabla y
 * aplicar el total de comisión al campo; admin/owner además la editan aquí
 * mismo (son la fuente de verdad de esta ayuda) — mismo patrón que
 * `TaxModal`.
 */
export function ChinaCommissionModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  onSelect: (total: number) => void
}) {
  const { canEdit } = useQuoteDefaults()
  const { loading, rates, reload } = useChinaCommissionReference(open, canEdit)
  const { confirm, dialog } = useConfirm()

  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<CommissionDraft>(EMPTY)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)

  function pick(total: number) {
    onSelect(total)
    onClose()
  }

  /** Ejecuta una mutación, avisa del error y refresca la tabla. */
  async function run(fn: () => Promise<{ ok?: boolean; error?: string }>) {
    setBusy(true)
    const res = await fn()
    if (res.error) {
      setBusy(false)
      toast.error(res.error)
      return false
    }
    await reload()
    setBusy(false)
    return true
  }

  function payload(d: CommissionDraft): ChinaCommissionRateInput | string {
    if (!d.category.trim()) {
      return 'La categoría es obligatoria'
    }
    const venta = toAmount(d.venta)
    const transporte = toAmount(d.transporte)
    const grua = toAmount(d.grua)
    if (venta == null || transporte == null || grua == null) {
      return 'Venta, transporte y grúa son obligatorios'
    }
    return {
      category: d.category.trim(),
      venta,
      transporte,
      grua,
      sort_order: Number(d.sort_order) || 0,
      is_active: d.is_active,
    }
  }

  async function save(id: string | null) {
    const p = payload(draft)
    if (typeof p === 'string') {
      toast.error(p)
      return
    }
    const ok = await run(() =>
      id ? updateChinaCommissionRate(id, p) : createChinaCommissionRate(p),
    )
    if (ok) {
      setEditingId(null)
      setAdding(false)
    }
  }

  async function remove(id: string, category: string) {
    if (
      !(await confirm(`¿Eliminar «${category}»?`, { confirmLabel: 'Eliminar' }))
    ) {
      return
    }
    await run(() => deleteChinaCommissionRate(id))
  }

  const cols = canEdit ? 6 : 5

  return (
    <Modal open={open} onClose={onClose} title="Comisiones (China)" size="lg">
      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2
            size={20}
            className="animate-spin text-(--color-ink-faint)"
          />
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-(--color-ink-faint)">
            Haz clic en un total para aplicarlo al campo.
          </p>

          <div className="overflow-x-auto rounded-lg border border-(--color-line)">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                  <th className={`${thCls} text-left`}>Tipo de vehículo</th>
                  <th className={`${thCls} text-right`}>Venta</th>
                  <th className={`${thCls} text-right`}>Transporte</th>
                  <th className={`${thCls} text-right`}>Grúa</th>
                  <th className={`${thCls} text-right`}>Total comisión</th>
                  {canEdit && <th className={`${thCls} w-20`} />}
                </tr>
              </thead>
              <tbody>
                {rates.map((row, i) => {
                  const { id, category, venta, transporte, grua, is_active } =
                    row
                  const total = row.total ?? venta + transporte + grua
                  const border = i > 0 ? 'border-t border-(--color-line)' : ''

                  if (editingId === id) {
                    return (
                      <Fragment key={id}>
                        <tr className={border}>
                          <td className="px-3 py-2">
                            <input
                              className={editInput}
                              value={draft.category}
                              onChange={(e) =>
                                setDraft({ ...draft, category: e.target.value })
                              }
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              className={`${editInput} text-right`}
                              type="number"
                              step="0.01"
                              value={draft.venta}
                              onChange={(e) =>
                                setDraft({ ...draft, venta: e.target.value })
                              }
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              className={`${editInput} text-right`}
                              type="number"
                              step="0.01"
                              value={draft.transporte}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  transporte: e.target.value,
                                })
                              }
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              className={`${editInput} text-right`}
                              type="number"
                              step="0.01"
                              value={draft.grua}
                              onChange={(e) =>
                                setDraft({ ...draft, grua: e.target.value })
                              }
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-xs text-(--color-ink-faint)">
                            {fmtUsd(previewTotal(draft))}
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => save(id)}
                                title="Guardar"
                                className={iconBtn}
                              >
                                {busy ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <Check size={13} />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                title="Cancelar"
                                className={iconBtn}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      </Fragment>
                    )
                  }

                  return (
                    <tr key={id} className={border}>
                      <td className="px-3 py-2.5 text-xs">
                        {category}
                        {canEdit && !is_active && (
                          <span className="ml-1.5 rounded bg-(--color-surface-2) px-1 text-[10px] text-(--color-ink-faint)">
                            Inactivo
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {fmtUsd(venta)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {fmtUsd(transporte)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {fmtUsd(grua)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => pick(total)}
                          className={`${cellBtn} font-semibold`}
                        >
                          {fmtUsd(total)}
                        </button>
                      </td>
                      {canEdit && (
                        <td className="px-2 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              title="Editar"
                              className={iconBtn}
                              onClick={() => {
                                setAdding(false)
                                setEditingId(id)
                                setDraft({
                                  category,
                                  venta: String(venta),
                                  transporte: String(transporte),
                                  grua: String(grua),
                                  sort_order: String(row.sort_order ?? 0),
                                  is_active,
                                })
                              }}
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              title="Eliminar"
                              className={iconBtn}
                              onClick={() => remove(id, category)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })}

                {rates.length === 0 && !adding && (
                  <tr>
                    <td
                      colSpan={cols}
                      className="px-3 py-6 text-center text-xs text-(--color-ink-faint)"
                    >
                      Sin categorías de comisión configuradas. Escribí el monto
                      directamente en el campo del cotizador.
                    </td>
                  </tr>
                )}

                {canEdit && adding && (
                  <tr className="border-t border-(--color-line) bg-(--color-surface-2)/40">
                    <td className="px-3 py-2">
                      <input
                        autoFocus
                        className={editInput}
                        placeholder="Tipo de vehículo"
                        value={draft.category}
                        onChange={(e) =>
                          setDraft({ ...draft, category: e.target.value })
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        className={`${editInput} text-right`}
                        type="number"
                        step="0.01"
                        placeholder="Venta"
                        value={draft.venta}
                        onChange={(e) =>
                          setDraft({ ...draft, venta: e.target.value })
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        className={`${editInput} text-right`}
                        type="number"
                        step="0.01"
                        placeholder="Transporte"
                        value={draft.transporte}
                        onChange={(e) =>
                          setDraft({ ...draft, transporte: e.target.value })
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        className={`${editInput} text-right`}
                        type="number"
                        step="0.01"
                        placeholder="Grúa"
                        value={draft.grua}
                        onChange={(e) =>
                          setDraft({ ...draft, grua: e.target.value })
                        }
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-(--color-ink-faint)">
                      {fmtUsd(previewTotal(draft))}
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => save(null)}
                          title="Añadir"
                          className={iconBtn}
                        >
                          {busy ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Check size={13} />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdding(false)}
                          title="Cancelar"
                          className={iconBtn}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )}

                {canEdit && !adding && (
                  <tr className="border-t border-(--color-line)">
                    <td colSpan={cols} className="px-3 py-1.5">
                      <button
                        type="button"
                        className="flex items-center gap-1 text-xs text-(--color-ink-faint) transition-colors hover:text-(--color-copper)"
                        onClick={() => {
                          setEditingId(null)
                          setAdding(true)
                          setDraft({
                            ...EMPTY,
                            sort_order: String(rates.length),
                          })
                        }}
                      >
                        <Plus size={12} /> Añadir categoría
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {dialog}
    </Modal>
  )
}
