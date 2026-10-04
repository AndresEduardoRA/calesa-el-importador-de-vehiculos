'use client'

import { Ship } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import type { ProjectItem } from '../../types'

/**
 * El interruptor **«Viaja con el vehículo»** del grupo «Transporte» del drawer
 * (T2, §5.4 de `docs/flujos-por-origen.md`). Encendido, el repuesto usa el transporte
 * del vehículo de su proyecto —naviera, puertos, contenedor, salida y llegada
 * estimada— y lo **lee**, no lo copia; apagarlo lo separa y parte de una copia del
 * transporte vigente del vehículo.
 *
 * Presentacional. Lo que dice, por caso:
 *  · sin vehículo del sistema (externo o venta suelta) no se puede encender, y dice por
 *    qué — la base lo rechaza igual;
 *  · encendido, de dónde sale el transporte; `missing` explica que no hay de dónde
 *    leerlo (el vehículo no tiene transporte cargado, está en la papelera, el vínculo
 *    se perdió, o quien mira no lo puede ver) en vez de mostrar campos vacíos sin
 *    explicación;
 *  · sin `parts.project.write` se ve y no se toca.
 */
export function TravelsWithVehicle({
  transport,
  vehicleLinked,
  canEdit,
  onChange,
}: {
  transport: ProjectItem['transport']
  vehicleLinked: boolean
  canEdit: boolean
  onChange: (travels: boolean) => void
}) {
  const travels = transport.follows === 'vehicle'
  // Un repuesto que ya viaja siempre se puede separar; encender exige vehículo.
  const canToggle = canEdit && (travels || vehicleLinked)

  return (
    <div
      data-travels-with-vehicle={travels ? 'on' : 'off'}
      className="mb-3 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2.5"
    >
      <div className="flex items-start gap-3">
        <Ship
          size={15}
          aria-hidden
          className="mt-0.5 flex-none text-(--color-ink-faint)"
        />
        <div className="min-w-0 flex-1">
          <Switch
            checked={travels}
            disabled={!canToggle}
            onChange={onChange}
            label="Viaja con el vehículo"
            hint="Usa el transporte del vehículo: naviera, puertos, contenedor, salida y llegada estimada."
            size="sm"
          />
          {!vehicleLinked && !travels && (
            <p className="m-0 mt-1.5 text-[12px] leading-relaxed text-(--color-ink-soft)">
              Este proyecto no tiene vehículo con el que viajar (es un vehículo
              externo o una venta suelta).
            </p>
          )}
          {travels && transport.source === 'usa' && (
            <p className="m-0 mt-1.5 text-[12px] leading-relaxed text-(--color-ink-soft)">
              Lo carga la ficha del vehículo: si cambia ahí, cambia acá. La vía
              de transporte y el transportista siguen siendo de este repuesto.
            </p>
          )}
          {travels && transport.source === 'china' && (
            <p className="m-0 mt-1.5 text-[12px] leading-relaxed text-(--color-ink-soft)">
              Lo carga la ficha de la unidad China: si cambia ahí, cambia acá.
              La vía de transporte y el transportista siguen siendo de este
              repuesto.
            </p>
          )}
          {travels && transport.source === 'missing' && (
            <p className="m-0 mt-1.5 text-[12px] leading-relaxed text-(--color-ink-soft)">
              No hay transporte del vehículo para mostrar: todavía no se cargó,
              el vehículo está en la papelera, ya no está vinculado o no tenés
              acceso a su transporte.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
