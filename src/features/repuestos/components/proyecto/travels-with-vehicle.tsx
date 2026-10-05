'use client'

import { Lock, Ship } from 'lucide-react'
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
 *  · sin `parts.project.write` se ve y no se toca;
 *  · **H9**: con la marca «Se puede asignar contenedor» de la fase del repuesto apagada, encender
 *    se bloquea SÓLO si cambiaría el contenedor que el repuesto ve (el propio contra el del
 *    vehículo, ver `travelsWithVehicleLockReason`): `lockReason` lo explica —nombra la fase y el
 *    contenedor que se perdería o se pondría—. Separarlo nunca se bloquea.
 */
export function TravelsWithVehicle({
  transport,
  vehicleLinked,
  canEdit,
  lockReason,
  onChange,
}: {
  transport: ProjectItem['transport']
  vehicleLinked: boolean
  canEdit: boolean
  /** H9: por qué encenderlo cambiaría el contenedor en una fase donde no se asigna; sin valor = se puede. */
  lockReason?: string | undefined
  onChange: (travels: boolean) => void
}) {
  const travels = transport.follows === 'vehicle'
  // Sin vehículo con el que viajar, o sin permiso de editar, el aviso de la fase sobra: ya se dice por qué no se enciende.
  const phaseBlock = vehicleLinked && canEdit ? lockReason : undefined
  // Un repuesto que ya viaja siempre se puede separar; encender exige vehículo, y que la fase deje.
  const canToggle = canEdit && (travels || (vehicleLinked && !phaseBlock))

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
          {!travels && phaseBlock && (
            <p
              data-travels-locked
              className="m-0 mt-1.5 flex items-start gap-1 text-[12px] leading-relaxed text-(--color-ink-soft)"
            >
              <Lock
                size={12}
                aria-hidden="true"
                className="mt-0.5 flex-none text-(--color-ink-faint)"
              />
              <span>{phaseBlock}</span>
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
