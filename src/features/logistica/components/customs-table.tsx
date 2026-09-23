'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, Info, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import { deleteCustomsDeclarations } from '../actions/customs-actions'
import { aforoBadgeClass, aforoDotVar, aforoLabel } from '../lib/aforo'
import {
  canRunCustomsAction,
  customsRowAction,
  taxDueLabel,
  TAX_DUE_TONE_CLASS,
} from '../lib/tax-payment'
import type { CustomsDeclarationListItem } from '../types'

/** El hue como color de TEXTO va con su token `-ink`, nunca con el hue base.
 *  Es la misma función que `noteClass` en `entity-vehicles-panel.tsx`. */
const COLUMNS = 'minmax(0,1.3fr) minmax(0,1.1fr) 92px minmax(0,1.2fr) 176px'

/**
 * La tabla de `/logistica/declaraciones` (§B.6). Reemplaza al grid de
 * `CustomsCard`: cinco columnas, `recinto` como sub-línea, el aforo como
 * píldora inline junto al número de DUI (`docs/rediseno/logistica.dc.html`,
 * en vez de columna propia — un canal por fila ya cabe al lado del número sin
 * competir por espacio con el resto), y **una acción contextual por fila** —
 * `Registrar pago` · `Ver plazos` · `Cerrar DUI` · `Cargar número`— que decide
 * `customsRowAction()`.
 *
 * Es cliente porque mantiene la selección múltiple del borrado definitivo.
 * La celda `Declaración` y el botón de acción siguen siendo dos `Link` a la
 * misma página de detalle, que es donde el verbo se cumple — el mismo reparto
 * que G7 dejó entre `ShipmentCard` y `/logistica/embarques/[id]`.
 *
 * **El bug de contraste de `AFORO_STYLE` no se copió acá**: el aforo sale de
 * `lib/aforo.ts`, que usa las clases `badge badge-*` y por lo tanto los
 * tokens `-ink` (§B.6). El único hue base que queda es el punto de la
 * píldora, que es relleno y no texto.
 */
export function CustomsTable({
  declarations,
  today,
  canWriteCustoms,
  canWriteExpenses,
}: {
  declarations: CustomsDeclarationListItem[]
  /** Hoy en Bolivia. Entra por prop para que la tabla siga siendo pura y para
   *  que servidor y cliente no calculen dos «hoy» distintos. */
  today: string
  canWriteCustoms: boolean
  canWriteExpenses: boolean
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [deleting, setDeleting] = useState(false)

  const visibleIds = new Set(declarations.map((declaration) => declaration.id))
  const selectedIds = [...selected].filter((id) => visibleIds.has(id))
  const allSelected =
    declarations.length > 0 && selectedIds.length === declarations.length

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  function toggleAll() {
    setSelected(
      allSelected
        ? new Set()
        : new Set(declarations.map((declaration) => declaration.id)),
    )
  }

  async function removeSelected() {
    if (selectedIds.length === 0) {
      return
    }
    const noun = selectedIds.length === 1 ? 'declaración' : 'declaraciones'
    const target =
      selectedIds.length === 1
        ? 'esta declaración'
        : `estas ${selectedIds.length} declaraciones`
    const accepted = await confirm(
      `¿Eliminar definitivamente ${target}? Los vehículos quedarán libres para otra declaración. Los gastos y documentos ya cargados en sus fichas se conservarán.`,
      {
        title: `Eliminar ${noun}`,
        confirmLabel: 'Eliminar definitivamente',
      },
    )
    if (!accepted) {
      return
    }

    setDeleting(true)
    const result = await deleteCustomsDeclarations(selectedIds)
    setDeleting(false)
    if (result.error) {
      toast.error(result.error)
      return
    }

    const deletedCount = result.deletedCount ?? selectedIds.length
    toast.success(
      `${deletedCount} ${deletedCount === 1 ? 'declaración eliminada' : 'declaraciones eliminadas'}`,
    )
    setSelected(new Set())
    router.refresh()
  }

  return (
    <div className="card overflow-hidden p-0">
      {dialog}
      {canWriteCustoms && (
        <div className="flex flex-wrap items-center gap-2.5 border-b border-(--color-line) bg-(--color-paper-soft) px-5 py-3">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={toggleAll}
            aria-label={
              allSelected
                ? 'Desmarcar todas las declaraciones visibles'
                : 'Seleccionar todas las declaraciones visibles'
            }
            className="size-3.5 shrink-0 accent-(--color-copper)"
          />
          <span className="text-[12.5px] text-(--color-ink-soft)">
            {selectedIds.length > 0
              ? `${selectedIds.length} seleccionada${selectedIds.length === 1 ? '' : 's'}`
              : 'Seleccionar declaraciones para eliminar'}
          </span>
          <span className="flex-1" />
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={removeSelected}
              disabled={deleting}
              className="btn btn-ghost btn-sm text-(--color-rust-ink)"
            >
              <Trash2 size={13} />
              {deleting ? 'Eliminando…' : 'Eliminar seleccionadas'}
            </button>
          )}
        </div>
      )}
      <div className="overflow-x-auto">
        <div className="min-w-[880px]">
          <div
            className="grid gap-4 border-b border-(--color-line) bg-(--color-paper-soft) px-5 py-3 text-[10.5px] font-semibold tracking-[0.08em] text-(--color-ink-faint) uppercase"
            style={{ gridTemplateColumns: COLUMNS }}
          >
            <div>Declaración</div>
            <div>Despachante</div>
            <div>Vehículos</div>
            <div>Plazo de tributos</div>
            <div className="text-right">Siguiente</div>
          </div>

          {declarations.map((d) => {
            const input = { duiNumber: d.duiNumber, tax: d.tax }
            const plazo = taxDueLabel(input, today)
            const action = customsRowAction(input, today)
            const allowed = canRunCustomsAction(action, {
              canWriteCustoms,
              canWriteExpenses,
            })
            return (
              <div
                key={d.id}
                className="grid items-center gap-4 border-b border-(--color-surface-3) px-5 py-3 last:border-b-0 hover:bg-(--color-paper-soft)"
                style={{ gridTemplateColumns: COLUMNS }}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {canWriteCustoms && (
                    <input
                      type="checkbox"
                      checked={selected.has(d.id)}
                      onChange={() => toggle(d.id)}
                      aria-label={`Seleccionar declaración ${d.duiNumber ?? 'sin número'}`}
                      className="size-3.5 shrink-0 accent-(--color-copper)"
                    />
                  )}
                  <Link
                    href={`/logistica/declaraciones/${d.id}`}
                    className="min-w-0 hover:underline"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={`tabular truncate text-[13px] font-semibold ${
                          d.duiNumber
                            ? 'text-(--color-ink)'
                            : 'text-(--color-ink-faint)'
                        }`}
                      >
                        {d.duiNumber ?? 'Sin número todavía'}
                      </span>
                      <span
                        className={`${aforoBadgeClass(d.aforoChannel)} shrink-0`}
                      >
                        <span
                          aria-hidden
                          className="size-[6px] shrink-0 rounded-full"
                          style={{ background: aforoDotVar(d.aforoChannel) }}
                        />
                        {aforoLabel(d.aforoChannel)}
                      </span>
                    </span>
                    <span className="block truncate text-[11.5px] text-(--color-ink-faint)">
                      {d.customsWarehouse ?? 'Sin recinto asignado'}
                    </span>
                  </Link>
                </div>

                <span className="min-w-0 truncate text-[12.5px] text-(--color-ink-soft)">
                  {d.brokerName ?? '—'}
                </span>

                <span className="tabular text-[12.5px] text-(--color-ink-soft)">
                  {d.vehicleCount} veh.
                </span>

                <span className="min-w-0">
                  <span
                    className={`block truncate text-[12.5px] ${TAX_DUE_TONE_CLASS[plazo.tone]}`}
                  >
                    {plazo.text}
                  </span>
                  {plazo.hint && (
                    <span className="block truncate text-[11.5px] text-(--color-ink-faint)">
                      {plazo.hint}
                    </span>
                  )}
                </span>

                <span className="flex justify-end">
                  {allowed && (
                    <Link
                      href={`/logistica/declaraciones/${d.id}`}
                      className={`btn btn-sm ${action.primary ? 'btn-copper' : 'btn-secondary'}`}
                    >
                      {action.label}
                      <ArrowRight size={12} />
                    </Link>
                  )}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <div className="flex items-center gap-2.5 border-t border-(--color-line) bg-(--color-paper-soft) px-5 py-3">
        <Info size={14} className="shrink-0 text-(--color-ink-faint)" />
        <span className="text-[12.5px] text-(--color-ink-soft)">
          El aforo lo pone la aduana, no se elige acá. Rojo significa revisión
          física: sumá dos o tres días al plazo.
        </span>
      </div>
    </div>
  )
}
