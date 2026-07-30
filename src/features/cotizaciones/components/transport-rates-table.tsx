'use client'

import { useState } from 'react'
import { Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { fmtUsd } from '@/lib/utils'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useConfirm } from '@/components/ui/use-confirm'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import {
  createTransportRate,
  updateTransportRate,
  deleteTransportRate,
} from '@/features/configuracion/actions/transport-actions'
import type { RouteWithRates } from '@/features/cotizaciones/queries/transport-routes.client'
import type { TransportRateInput } from '@/features/configuracion/types'

const thCls =
  'px-3 py-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)'

const editInput =
  'w-full rounded border border-(--color-line) bg-(--color-surface) px-1.5 py-1 text-xs outline-none focus:border-(--color-copper)'

const iconBtn =
  'rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)'

interface RateDraft {
  category: string
  office_price: string
  client_price: string
  sort_order: string
  is_active: boolean
}

const EMPTY: RateDraft = {
  category: '',
  office_price: '',
  client_price: '',
  sort_order: '',
  is_active: true,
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
 * Tabla de tarifas de una ruta de transporte, compartida por los modales de
 * ayuda de USA y de China. Un tab alterna entre la columna oficina/cliente;
 * aplicar un precio es un clic sobre esa celda; para admin/owner además
 * permite editarlas ahí mismo (son la fuente de verdad de esta ayuda, antes en
 * el panel de configuración).
 */
export function TransportRatesTable({
  route,
  officeLabel,
  clientLabel,
  hideUnavailable = false,
  onSelect,
  onChanged,
}: {
  route: RouteWithRates | null
  officeLabel: string
  clientLabel: string
  /** China oculta las filas sin ninguna tarifa; USA las muestra con «X». */
  hideUnavailable?: boolean
  onSelect: (price: number) => void
  /** Refresca la ruta tras una mutación. */
  onChanged: () => void | Promise<void>
}) {
  const { canEdit } = useQuoteDefaults()
  const { confirm, dialog } = useConfirm()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<RateDraft>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [activeTab, setActiveTab] = useState<'office' | 'client'>('office')
  const activeLabel = activeTab === 'office' ? officeLabel : clientLabel
  const columnCount = canEdit ? 3 : 2

  // Los inactivos sólo se muestran a quien puede reactivarlos.
  const rows = (route?.rates ?? []).filter((r) => canEdit || r.is_active)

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
    if (!draft.category.trim()) {
      toast.error('La categoría es obligatoria')
      return
    }
    if (!route) {
      return
    }
    const payload: TransportRateInput = {
      category: draft.category.trim(),
      office_price: toPrice(draft.office_price),
      client_price: toPrice(draft.client_price),
      sort_order: Number(draft.sort_order) || 0,
      is_active: draft.is_active,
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
    const yes = await confirm(`¿Eliminar la tarifa «${category}»?`, {
      confirmLabel: 'Eliminar',
    })
    if (yes) {
      await run(() => deleteTransportRate(id))
    }
  }

  const editRow = (id: string | null) => (
    <>
      <td className="px-2 py-2">
        <input
          autoFocus={id === null}
          className={editInput}
          placeholder="Categoría"
          value={draft.category}
          onChange={(e) => setDraft({ ...draft, category: e.target.value })}
        />
      </td>
      <td className="px-2 py-2">
        {activeTab === 'office' ? (
          <input
            className={`${editInput} text-right`}
            type="number"
            step="0.01"
            placeholder="—"
            value={draft.office_price}
            onChange={(e) =>
              setDraft({ ...draft, office_price: e.target.value })
            }
          />
        ) : (
          <input
            className={`${editInput} text-right`}
            type="number"
            step="0.01"
            placeholder="—"
            value={draft.client_price}
            onChange={(e) =>
              setDraft({ ...draft, client_price: e.target.value })
            }
          />
        )}
      </td>
      <td className="px-2 py-2">
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => save(id)}
            title={id ? 'Guardar' : 'Añadir'}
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
            onClick={() => {
              setEditingId(null)
              setAdding(false)
            }}
            title="Cancelar"
            className={iconBtn}
          >
            <X size={13} />
          </button>
        </div>
      </td>
    </>
  )

  return (
    <>
      <SegmentedControl
        className="mb-2"
        size="sm"
        value={activeTab}
        onChange={(v) => setActiveTab(v as 'office' | 'client')}
        options={[
          { value: 'office', label: officeLabel },
          { value: 'client', label: clientLabel },
        ]}
        ariaLabel="Tipo de precio"
      />
      <div className="overflow-x-auto rounded-lg border border-(--color-line)">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
              <th className={`${thCls} text-left`}>Tipo de vehículo</th>
              <th className={`${thCls} text-right`}>{activeLabel}</th>
              {canEdit && <th className={`${thCls} w-20`} />}
            </tr>
          </thead>

          <tbody>
            {rows.map((row, i) => {
              const border = i > 0 ? 'border-t border-(--color-line)' : ''

              if (editingId === row.id) {
                return (
                  <tr key={row.id} className={border}>
                    {editRow(row.id)}
                  </tr>
                )
              }

              if (
                !canEdit &&
                hideUnavailable &&
                row.office_price === null &&
                row.client_price === null
              ) {
                return null
              }

              return (
                <tr key={row.id} className={border}>
                  <td className="px-3 py-2.5">
                    {row.category}
                    {canEdit && !row.is_active && (
                      <span className="ml-1.5 rounded bg-(--color-surface-2) px-1 text-[10px] text-(--color-ink-faint)">
                        Inactivo
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold">
                    {(() => {
                      const p =
                        activeTab === 'office'
                          ? row.office_price
                          : row.client_price
                      return p !== null ? (
                        <button
                          type="button"
                          onClick={() => onSelect(p)}
                          title="Aplicar este precio"
                          className="rounded px-1.5 py-0.5 transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)"
                        >
                          {fmtUsd(p)}
                        </button>
                      ) : (
                        <span className="text-(--color-ink-faint)">X</span>
                      )
                    })()}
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
                            setEditingId(row.id)
                            setDraft({
                              category: row.category,
                              office_price:
                                row.office_price == null
                                  ? ''
                                  : String(row.office_price),
                              client_price:
                                row.client_price == null
                                  ? ''
                                  : String(row.client_price),
                              sort_order: String(row.sort_order ?? 0),
                              is_active: row.is_active,
                            })
                          }}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          title="Eliminar"
                          className={iconBtn}
                          onClick={() => remove(row.id, row.category)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              )
            })}

            {canEdit && adding && (
              <tr className="border-t border-(--color-line) bg-(--color-surface-2)/40">
                {editRow(null)}
              </tr>
            )}

            {canEdit && !adding && route && (
              <tr className="border-t border-(--color-line)">
                <td colSpan={columnCount} className="px-3 py-1.5">
                  <button
                    type="button"
                    className="flex items-center gap-1 text-xs text-(--color-ink-faint) transition-colors hover:text-(--color-copper)"
                    onClick={() => {
                      setEditingId(null)
                      setAdding(true)
                      setDraft({ ...EMPTY, sort_order: String(rows.length) })
                    }}
                  >
                    <Plus size={12} /> Añadir tarifa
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
