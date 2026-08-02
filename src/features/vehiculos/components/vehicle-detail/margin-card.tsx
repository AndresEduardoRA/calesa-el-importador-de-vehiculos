import { Scale } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import type { VehicleMargin } from '@/features/vehiculos/queries/vehicle-margin'

/**
 * Costo real vs. cotizado vs. venta (`get_vehicle_margin()`). Dos preguntas
 * DISTINTAS, deliberadamente separadas y sin una etiqueta genérica "margen"
 * que las confunda:
 *   - "Desviación presupuestaria" (`cost_variance_usd` = cotizado - real):
 *     ¿nos pasamos del presupuesto que se le cotizó al cliente?
 *   - "Margen real" (`margin_usd` = venta - real): ¿ganamos? `null` cuando
 *     no hay venta registrada — se muestra explícito como "Sin venta
 *     registrada", nunca como $0 (un cero se lee como "no ganamos nada").
 */
export function MarginCard({ margin }: { margin: VehicleMargin }) {
  const varianceTone =
    margin.costVarianceUsd == null
      ? 'text-(--color-ink-faint)'
      : margin.costVarianceUsd >= 0
        ? 'text-(--color-pine)'
        : 'text-(--color-rust)'
  const marginTone =
    margin.marginUsd == null
      ? 'text-(--color-ink-faint)'
      : margin.marginUsd >= 0
        ? 'text-(--color-pine)'
        : 'text-(--color-rust)'

  return (
    <div className="space-y-4">
      <h2 className="flex items-center gap-2 font-semibold">
        <Scale size={16} className="text-(--color-copper)" /> Costo real vs.
        cotizado
      </h2>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded border border-(--color-line) p-3">
          <p className="kicker">Desviación presupuestaria</p>
          <p className={`tabular text-lg font-semibold ${varianceTone}`}>
            {margin.costVarianceUsd != null
              ? fmtUsd(margin.costVarianceUsd)
              : 'Sin cotización activa'}
          </p>
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            Cotizado ({fmtUsd(margin.quotedTotalUsd)}) menos gastado. ¿Nos
            pasamos del presupuesto?
          </p>
        </div>

        <div className="rounded border border-(--color-line) p-3">
          <p className="kicker">Margen real</p>
          <p className={`tabular text-lg font-semibold ${marginTone}`}>
            {margin.marginUsd != null
              ? fmtUsd(margin.marginUsd)
              : 'Sin venta registrada'}
          </p>
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            {margin.salePriceUsd != null
              ? `Vendido en ${fmtUsd(margin.salePriceUsd)} menos gastado. ¿Ganamos?`
              : 'Se calcula cuando haya una venta registrada. ¿Ganamos?'}
          </p>
        </div>
      </div>

      <div className="divide-y divide-(--color-line) text-sm">
        <div className="flex items-baseline justify-between gap-3 py-1.5">
          <span className="text-(--color-ink-faint)">Gasto externo</span>
          <span className="tabular font-medium">
            {fmtUsd(margin.realExternalUsd)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-1.5">
          <span className="text-(--color-ink-faint)">
            Gasto interno (chapería propia)
          </span>
          <span className="tabular font-medium">
            {fmtUsd(margin.realInternalUsd)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-1.5">
          <span className="text-(--color-ink-faint)">Gasto real total</span>
          <span className="tabular font-semibold text-(--color-copper)">
            {fmtUsd(margin.realCostUsd)}
          </span>
        </div>
      </div>
    </div>
  )
}
