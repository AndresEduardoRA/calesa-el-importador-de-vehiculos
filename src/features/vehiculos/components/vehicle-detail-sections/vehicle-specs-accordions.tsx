import { AccordionSection } from '@/components/ui/accordion-section'
import { fmtUsd } from '@/lib/utils'
import type { Vehicle } from '@/types/database'
import {
  TRANSMISSION_OPTIONS,
  HAS_KEY_OPTIONS,
} from '@/features/vehiculos/lib/form-fields'

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === '') {
    return null
  }
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-(--color-ink-faint)">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  )
}

function label(
  options: readonly { value: string; label: string }[],
  value: string | null | undefined,
): string | null {
  if (!value) {
    return null
  }
  return options.find((o) => o.value === value)?.label ?? value
}

/** Especificaciones/costos/origen del vehículo, en acordeones colapsados por defecto. */
export function VehicleSpecsAccordions({ vehicle }: { vehicle: Vehicle }) {
  return (
    <>
      <AccordionSection title="Especificaciones">
        <div className="divide-y divide-(--color-line)">
          <Row label="Lote" value={vehicle.lot} />
          <Row label="Color" value={vehicle.color} />
          <Row label="Tipo de vehículo" value={vehicle.vehicle_type} />
          <Row label="Carrocería" value={vehicle.body_style} />
          <Row
            label="Transmisión"
            value={label(TRANSMISSION_OPTIONS, vehicle.transmission)}
          />
          <Row
            label="Kilometraje"
            value={
              vehicle.mileage != null
                ? `${vehicle.mileage.toLocaleString('es-BO')} mi`
                : null
            }
          />
          <Row label="Motor" value={vehicle.engine_type} />
          <Row label="Cilindros" value={vehicle.cylinders} />
          <Row label="Tren motriz" value={vehicle.drivetrain} />
          <Row label="Combustible" value={vehicle.fuel_type} />
          <Row
            label="¿Tiene llave?"
            value={label(
              HAS_KEY_OPTIONS,
              vehicle.has_key == null ? null : String(vehicle.has_key),
            )}
          />
          <Row
            label="¿Arranca y anda?"
            value={
              vehicle.run_and_drive == null
                ? null
                : vehicle.run_and_drive
                  ? 'Sí'
                  : 'No'
            }
          />
          <Row label="Título" value={vehicle.title_code} />
          <Row label="Daño primario" value={vehicle.primary_damage} />
          <Row label="Daño secundario" value={vehicle.secondary_damage} />
        </div>
      </AccordionSection>

      <AccordionSection title="Costos y ubicación">
        <div className="divide-y divide-(--color-line)">
          <Row
            label="Compra inmediata (Buy now)"
            value={
              vehicle.buy_now_price != null
                ? fmtUsd(vehicle.buy_now_price)
                : null
            }
          />
          <Row
            label="Valor estimado"
            value={
              vehicle.estimated_retail_value != null
                ? fmtUsd(vehicle.estimated_retail_value)
                : null
            }
          />
          <Row label="Ubicación" value={vehicle.location} />
        </div>
      </AccordionSection>

      {(vehicle.source_url || vehicle.auction_note) && (
        <AccordionSection title="Origen">
          <div className="space-y-3">
            {vehicle.source_url && (
              <a
                href={vehicle.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="block break-all text-sm text-(--color-copper) hover:underline"
              >
                {vehicle.source_url}
              </a>
            )}
            {vehicle.auction_note && (
              <p className="text-sm text-(--color-ink-soft)">
                {vehicle.auction_note}
              </p>
            )}
          </div>
        </AccordionSection>
      )}
    </>
  )
}
