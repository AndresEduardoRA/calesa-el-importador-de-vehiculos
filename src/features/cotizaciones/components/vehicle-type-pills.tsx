import { cn } from '@/lib/utils'
import { VEHICLE_TYPE_OPTIONS } from '@/features/cotizaciones/lib/vehicle-type'
import type { VehicleType } from '@/features/cotizaciones/usa/types'

/**
 * Las pills del tipo de vehículo (Moto · Auto Gasolina · USA → Chile · Híbrido /
 * Eléctrico), compartidas por el cotizador USA y el de Compra dealer USA para que
 * sean literalmente las mismas. Presentacional: cada cotizador decide qué hace el
 * cambio (`selectVehicleType` en USA, `setVehicleType` en dealer).
 */
export function VehicleTypePills({
  value,
  onChange,
}: {
  value: VehicleType | null
  onChange: (type: VehicleType) => void
}) {
  return (
    <div
      role="group"
      aria-label="Tipo de vehículo"
      className="flex flex-wrap gap-2"
    >
      {VEHICLE_TYPE_OPTIONS.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={cn(
            'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
            value === key
              ? 'border-(--color-copper) bg-(--color-copper) text-white'
              : 'border-(--color-line) hover:border-(--color-copper)/60 hover:text-(--color-copper)',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
