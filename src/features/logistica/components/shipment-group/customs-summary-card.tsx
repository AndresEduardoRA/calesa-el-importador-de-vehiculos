import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import type { ShipmentCustomsSummary } from '../../queries/customs'

/**
 * `Sigue en aduana` — la tarjeta de `docs/rediseno/logistica.dc.html`
 * ("Embarque · detalle") que el prompt de embarques dejó afuera a propósito:
 * cruzar contra `customs_declaration_vehicles` era trabajo del lado de
 * declaraciones, que en ese momento este prompt tenía prohibido tocar. Ahora
 * que las dos mitades existen, esta es la ÚNICA pieza de embarques que este
 * prompt (declaraciones) toca — el resto de la pantalla quedó cerrado.
 *
 * **Sin botón "Asignar"**: el prototipo lo dibuja, pero no hay ninguna action
 * que sume un vehículo A una declaración DESDE la página del embarque —
 * `addVehicleToCustomsDeclaration` vive del lado de la declaración, que es
 * donde ya existe el combobox de asignación (`EntityVehiclesPanel` de
 * `/logistica/declaraciones/[id]`). Cablear "media acción" —un botón que
 * navega mudo a otra pantalla sin llevar el vehículo puesto— sería peor que
 * dejar la tarjeta informativa.
 */
export function CustomsSummaryCard({
  summary,
}: {
  summary: ShipmentCustomsSummary
}) {
  if (
    summary.declarations.length === 0 &&
    summary.vehiclesWithoutDeclaration === 0
  ) {
    return null
  }

  return (
    <Card className="px-4 py-4">
      <h2 className="mb-3 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
        Sigue en aduana
      </h2>
      <div className="space-y-2">
        {summary.declarations.map((d) => (
          <Link
            key={d.id}
            href={`/logistica/declaraciones/${d.id}`}
            className="flex items-center justify-between gap-2.5 rounded-lg border border-(--color-line) bg-(--color-surface) px-3 py-2.5 hover:border-(--color-line-strong)"
          >
            <div className="min-w-0">
              <p className="tabular truncate text-[13px] font-medium text-(--color-ink)">
                {d.duiNumber ?? 'Sin número todavía'}
              </p>
              <p className="text-[11.5px] text-(--color-ink-faint)">
                {d.vehicleCount}{' '}
                {d.vehicleCount === 1 ? 'vehículo' : 'vehículos'}
              </p>
            </div>
            <ChevronRight
              size={14}
              className="shrink-0 text-(--color-ink-faint)"
            />
          </Link>
        ))}

        {summary.vehiclesWithoutDeclaration > 0 && (
          <div className="flex items-center justify-between gap-2.5 rounded-lg border border-dashed border-(--color-line-strong) px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[12.5px] font-medium text-(--color-ink-soft)">
                {summary.vehiclesWithoutDeclaration} sin declaración
              </p>
              <p className="text-[11.5px] text-(--color-ink-faint)">
                Se asignan al llegar a Bolivia
              </p>
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}
