import Link from 'next/link'
import { ArrowRight, Info } from 'lucide-react'
import { aforoBadgeClass, aforoDotVar, aforoLabel } from '../lib/aforo'
import {
  canRunCustomsAction,
  customsRowAction,
  taxDueLabel,
  type TaxDueTone,
} from '../lib/tax-payment'
import type { CustomsDeclarationListItem } from '../types'

/** El hue como color de TEXTO va con su token `-ink`, nunca con el hue base.
 *  Es la misma función que `noteClass` en `entity-vehicles-panel.tsx`. */
const TONE_CLASS: Record<TaxDueTone, string> = {
  critico: 'font-semibold text-(--color-rust-ink)',
  aviso: 'font-medium text-(--color-copper-ink)',
  ok: 'font-medium text-(--color-pine-ink)',
  pendiente: 'text-(--color-ink-faint)',
}

const COLUMNS =
  'minmax(0,1.15fr) minmax(0,1.1fr) 104px 92px minmax(0,1.2fr) 176px'

/**
 * La tabla de `/logistica/declaraciones` (§B.6). Reemplaza al grid de
 * `CustomsCard`: seis columnas, `recinto` como sub-línea, y **una acción
 * contextual por fila** —`Registrar pago` · `Ver plazos` · `Cerrar DUI` ·
 * `Cargar número`— que decide `customsRowAction()`.
 *
 * Server component: no tiene estado propio. La celda `Declaración` y el botón
 * de acción son los dos `Link` a la misma página de detalle, que es donde el
 * verbo se cumple — el mismo reparto que G7 dejó entre `ShipmentCard` y
 * `/logistica/embarques/[id]`.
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
  return (
    <div className="card overflow-hidden p-0">
      <div className="overflow-x-auto">
        <div className="min-w-[880px]">
          <div
            className="grid gap-4 border-b border-(--color-line) bg-(--color-paper-soft) px-5 py-3 text-[10.5px] font-semibold tracking-[0.08em] text-(--color-ink-faint) uppercase"
            style={{ gridTemplateColumns: COLUMNS }}
          >
            <div>Declaración</div>
            <div>Despachante</div>
            <div>Aforo</div>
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
                <Link
                  href={`/logistica/declaraciones/${d.id}`}
                  className="min-w-0 hover:underline"
                >
                  <span
                    className={`tabular block truncate text-[13px] font-semibold ${
                      d.duiNumber
                        ? 'text-(--color-ink)'
                        : 'text-(--color-ink-faint)'
                    }`}
                  >
                    {d.duiNumber ?? 'Sin número todavía'}
                  </span>
                  <span className="block truncate text-[11.5px] text-(--color-ink-faint)">
                    {d.customsWarehouse ?? 'Sin recinto asignado'}
                  </span>
                </Link>

                <span className="min-w-0 truncate text-[12.5px] text-(--color-ink-soft)">
                  {d.brokerName ?? '—'}
                </span>

                <span>
                  <span className={aforoBadgeClass(d.aforoChannel)}>
                    <span
                      aria-hidden
                      className="size-[6px] shrink-0 rounded-full"
                      style={{ background: aforoDotVar(d.aforoChannel) }}
                    />
                    {aforoLabel(d.aforoChannel)}
                  </span>
                </span>

                <span className="tabular text-[12.5px] text-(--color-ink-soft)">
                  {d.vehicleCount} veh.
                </span>

                <span className="min-w-0">
                  <span
                    className={`block truncate text-[12.5px] ${TONE_CLASS[plazo.tone]}`}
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
