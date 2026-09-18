'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Eye, EyeOff, Loader2, Pencil, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import type {
  DepreciationScope,
  QuoteDepreciationFactorInput,
} from '@/features/configuracion/types'
import type { DepreciationFactorRows } from '@/features/cotizaciones/queries/depreciation'
import type { QuoteDepreciationFactor } from '@/types/database'

interface MutationResult {
  ok?: boolean
  error?: string
}

const thCls =
  'px-3 py-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)'

const editInput =
  'w-full rounded border border-(--color-line) bg-(--color-surface) px-1.5 py-1 text-xs outline-none focus:border-(--color-copper)'

const iconBtn =
  'rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)'

const SCOPE_LABELS: Record<DepreciationScope, string> = {
  usa: 'USA — auto gasolina / híbrido / USA → Chile',
  usa_moto: 'USA — motos',
  china: 'China',
  china_moto: 'China — motos',
}

/** Borrador de fila: año y factor, ambos como texto de input. */
interface FactorDraft {
  year: string
  factor: string
}

const EMPTY_DRAFT: FactorDraft = { year: '', factor: '' }

/**
 * Editor de `quote_depreciation_factors`: hasta cuatro tablas — USA, USA
 * moto, China y China moto —, cada una con alta, edición inline y baja lógica
 * (Desactivar/Reactivar). Qué variantes pinta lo decide `scopes`, para que
 * `DepreciationModal` le pida solo las que aplican al origen abierto (nunca
 * las tres juntas).
 *
 * Se monta dentro de `DepreciationModal`, cuyo disparador ya filtra por
 * `canEdit` — a diferencia de `TaxModal` no hay modo de solo lectura acá:
 * quien llega a verlo puede editar.
 *
 * Mismo patrón visual que `TaxModal` (`thCls` / `editInput` / `iconBtn`,
 * edición inline con Check/X, fila «Añadir»), con dos diferencias: el refresco
 * es `router.refresh()` en vez de un `reload()` de cliente —el modal vive
 * dentro de la página del cotizador, un Server Component, así que
 * `router.refresh()` trae `tables` fresco sin perder el estado del wizard—, y
 * la papelera es un toggle Desactivar/Reactivar en vez de un borrado.
 */
export function DepreciationTableEditor({
  scopes,
  tables,
  onCreate,
  onUpdate,
  onDelete,
}: {
  /** Qué variantes mostrar, y en qué orden. */
  scopes: readonly DepreciationScope[]
  tables: DepreciationFactorRows
  onCreate: (input: QuoteDepreciationFactorInput) => Promise<MutationResult>
  onUpdate: (
    id: string,
    input: QuoteDepreciationFactorInput,
  ) => Promise<MutationResult>
  onDelete: (id: string) => Promise<MutationResult>
}) {
  const { confirm, dialog } = useConfirm()

  return (
    <div className="space-y-6">
      {scopes.map((scope) => (
        <ScopeTable
          key={scope}
          scope={scope}
          label={SCOPE_LABELS[scope]}
          rows={tables[scope]}
          onCreate={onCreate}
          onUpdate={onUpdate}
          onDelete={onDelete}
          confirm={confirm}
        />
      ))}
      {dialog}
    </div>
  )
}

function ScopeTable({
  scope,
  label,
  rows,
  onCreate,
  onUpdate,
  onDelete,
  confirm,
}: {
  scope: DepreciationScope
  label: string
  rows: QuoteDepreciationFactor[]
  onCreate: (input: QuoteDepreciationFactorInput) => Promise<MutationResult>
  onUpdate: (
    id: string,
    input: QuoteDepreciationFactorInput,
  ) => Promise<MutationResult>
  onDelete: (id: string) => Promise<MutationResult>
  confirm: (
    message: string,
    options?: { confirmLabel?: string },
  ) => Promise<boolean>
}) {
  const router = useRouter()

  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<FactorDraft>(EMPTY_DRAFT)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)

  /** Ejecuta una mutación, avisa del error y refresca la ruta desde el servidor. */
  async function run(fn: () => Promise<MutationResult>) {
    setBusy(true)
    const res = await fn()
    if (res.error) {
      setBusy(false)
      toast.error(res.error)
      return false
    }
    router.refresh()
    setBusy(false)
    return true
  }

  function payload(
    d: FactorDraft,
    sortOrder: number,
    isActive: boolean,
  ): QuoteDepreciationFactorInput | string {
    if (!d.year.trim()) {
      return 'El año es obligatorio'
    }
    const year = Number(d.year)
    if (!Number.isInteger(year)) {
      return 'El año debe ser un número entero'
    }
    if (!d.factor.trim()) {
      return 'El factor es obligatorio'
    }
    const factor = Number(d.factor)
    if (!Number.isFinite(factor)) {
      return 'El factor no es un número válido'
    }
    return { scope, year, factor, sort_order: sortOrder, is_active: isActive }
  }

  async function saveNew() {
    const input = payload(draft, rows.length, true)
    if (typeof input === 'string') {
      toast.error(input)
      return
    }
    const ok = await run(() => onCreate(input))
    if (ok) {
      setAdding(false)
      setDraft(EMPTY_DRAFT)
    }
  }

  async function saveEdit(row: QuoteDepreciationFactor) {
    const input = payload(draft, row.sort_order, row.is_active)
    if (typeof input === 'string') {
      toast.error(input)
      return
    }
    const ok = await run(() => onUpdate(row.id, input))
    if (ok) {
      setEditingId(null)
    }
  }

  /**
   * Desactivar pasa por `onDelete` (baja lógica, con confirmación: deja de
   * ofrecerse en el cotizador). Reactivar pasa por `onUpdate` directo sobre la
   * fila que ya se está viendo — a diferencia del alta, que usa `onCreate`
   * (upsert) porque ahí no se sabe de antemano si el año ya existe.
   */
  async function toggleActive(row: QuoteDepreciationFactor) {
    if (row.is_active) {
      const confirmed = await confirm(
        `¿Desactivar el factor de ${row.year} en «${label}»? Deja de ofrecerse en el cotizador; se puede reactivar en cualquier momento.`,
        { confirmLabel: 'Desactivar' },
      )
      if (!confirmed) {
        return
      }
      await run(() => onDelete(row.id))
      return
    }
    await run(() =>
      onUpdate(row.id, {
        scope,
        year: row.year,
        factor: row.factor,
        sort_order: row.sort_order,
        is_active: true,
      }),
    )
  }

  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
        {label}
      </p>
      <div className="overflow-x-auto rounded-lg border border-(--color-line)">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
              <th className={`${thCls} text-left`}>Año</th>
              <th className={`${thCls} text-right`}>Factor</th>
              <th className={`${thCls} w-20`} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const border = i > 0 ? 'border-t border-(--color-line)' : ''

              if (editingId === row.id) {
                return (
                  <tr key={row.id} className={border}>
                    <td className="px-3 py-2">
                      <input
                        className={editInput}
                        type="number"
                        value={draft.year}
                        onChange={(e) =>
                          setDraft({ ...draft, year: e.target.value })
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        className={`${editInput} text-right`}
                        type="number"
                        step="0.001"
                        value={draft.factor}
                        onChange={(e) =>
                          setDraft({ ...draft, factor: e.target.value })
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => saveEdit(row)}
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
                )
              }

              return (
                <tr key={row.id} className={border}>
                  <td className="px-3 py-2.5 text-xs">
                    {row.year}
                    {!row.is_active && (
                      <span className="ml-1.5 rounded bg-(--color-surface-2) px-1 text-[10px] text-(--color-ink-faint)">
                        Inactivo
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs">
                    {row.factor}
                  </td>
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
                            year: String(row.year),
                            factor: String(row.factor),
                          })
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        title={row.is_active ? 'Desactivar' : 'Reactivar'}
                        disabled={busy}
                        className={iconBtn}
                        onClick={() => toggleActive(row)}
                      >
                        {row.is_active ? (
                          <EyeOff size={13} />
                        ) : (
                          <Eye size={13} />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}

            {adding && (
              <tr className="border-t border-(--color-line) bg-(--color-surface-2)/40">
                <td className="px-3 py-2">
                  <input
                    autoFocus
                    className={editInput}
                    type="number"
                    placeholder="Año"
                    value={draft.year}
                    onChange={(e) =>
                      setDraft({ ...draft, year: e.target.value })
                    }
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    className={`${editInput} text-right`}
                    type="number"
                    step="0.001"
                    placeholder="Factor"
                    value={draft.factor}
                    onChange={(e) =>
                      setDraft({ ...draft, factor: e.target.value })
                    }
                  />
                </td>
                <td className="px-2 py-2">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={saveNew}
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

            {!adding && (
              <tr className="border-t border-(--color-line)">
                <td colSpan={3} className="px-3 py-1.5">
                  <button
                    type="button"
                    className="flex items-center gap-1 text-xs text-(--color-ink-faint) transition-colors hover:text-(--color-copper)"
                    onClick={() => {
                      setEditingId(null)
                      setAdding(true)
                      setDraft(EMPTY_DRAFT)
                    }}
                  >
                    <Plus size={12} /> Añadir año
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
