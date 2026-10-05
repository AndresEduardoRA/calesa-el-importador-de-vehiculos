'use client'

import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'
import {
  CUSTOMS_TAXES_PURPOSE,
  EXPENSE_CATEGORY_PURPOSE_LABEL,
} from '@/features/configuracion/lib/catalog-purpose'
import type { ExpenseCategory } from '@/types/database'

/**
 * Las categorías de gasto con su «Se usa como» (H13): cuál son los tributos aduaneros de una
 * DUI. Es la lista mínima que pidió el dueño: **sin alta, renombre ni borrado** —el catálogo de
 * gastos no tiene pantalla propia y este paso no se la da—; sólo el selector por fila, como el
 * de las categorías de Contactos.
 *
 * Marcar es único por propósito: si otra categoría ya es «Tributos aduaneros», la base rechaza
 * nombrándola (hay que desmarcarla primero). Desmarcar la de tributos pasa por la permanencia de
 * las claves de aduana: si deja a un vehículo de una fase que pide «Tributos pagados» sin
 * cumplirla, la base rechaza y el motivo se muestra acá.
 */
export function ExpenseCategoriesModal({
  open,
  categories,
  canWrite,
  busy,
  error,
  onClose,
  onSetPurpose,
}: {
  open: boolean
  categories: ExpenseCategory[]
  canWrite: boolean
  busy: boolean
  error: string | null
  onClose: () => void
  onSetPurpose: (category: ExpenseCategory, purpose: string | null) => void
}) {
  const marked = categories.find((c) => c.purpose_key === CUSTOMS_TAXES_PURPOSE)

  return (
    <Modal open={open} onClose={onClose} title="Categorías de gasto" size="md">
      <div className="space-y-3">
        <p className="m-0 text-[12px] leading-relaxed text-(--color-ink-faint)">
          «Se usa como» dice qué categoría son los tributos aduaneros: sus
          gastos son los que deciden si una DUI está pagada y si un vehículo
          cumple «Tributos pagados».
          {marked == null &&
            ' Hoy ninguna lo es: «Registrar pago» no se puede usar y nadie cumple «Tributos pagados».'}
        </p>

        {error && (
          <p className="m-0 text-[12.5px] text-(--color-rust-ink)">{error}</p>
        )}

        <div className="flex flex-col gap-1.5">
          {categories.map((c) => (
            <div
              key={c.id}
              className={cn(
                'flex items-center gap-2 rounded-xl border border-(--color-line) px-2.5 py-2',
                c.is_active
                  ? 'bg-(--color-surface)'
                  : 'bg-(--color-paper-soft)',
              )}
            >
              <span
                className={cn(
                  'min-w-0 flex-1 truncate text-[12.5px] font-medium text-(--color-ink)',
                  !c.is_active && 'opacity-60',
                )}
              >
                {c.name}
              </span>
              <label className="flex flex-none items-center gap-1.5 text-[11.5px] text-(--color-ink-faint)">
                Se usa como
                <select
                  value={c.purpose_key ?? ''}
                  disabled={!canWrite || busy}
                  aria-label={`Se usa como: ${c.name}`}
                  onChange={(e) => onSetPurpose(c, e.target.value || null)}
                  className="select !h-8 !w-auto !py-0 !text-[12px]"
                >
                  <option value="">—</option>
                  {Object.entries(EXPENSE_CATEGORY_PURPOSE_LABEL).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}
