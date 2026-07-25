'use client'

import { QuoteTitleField } from '@/features/cotizaciones/components/quote-title-field'
import type { VehicleSectionProps } from './types'
import { CopartImporter } from './copart-importer'
import { VehiclePickerList } from './vehicle-picker-list'

/** Encabezado de sección dentro del modal de vehículo. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-faint)">
      {children}
    </p>
  )
}

/**
 * Contenido del modal **Vehículo** (USA), en una sola columna con orden y
 * jerarquía fijos (de arriba a abajo):
 *
 * 1. Título de la cotización.
 * 2. Importar desde Copart (link/lote) o crear manualmente.
 * 3. Filtros de búsqueda + lista de vehículos en subasta.
 *
 * El vehículo vinculado, si existe, se fija como primer ítem de la lista
 * (dentro de `VehiclePickerList`) en vez de repetirse aquí: una sola
 * representación (info + editar/desvincular + aviso "ya cotizado"), sin
 * datos duplicados.
 */
export function VehicleSection({
  title,
  linkedVehicle,
  vehicleIncomplete,
  onTitleChange,
  onSelectVehicle,
  onOpenCreate,
  onImported,
  onUnlinkVehicle,
  onEditVehicle,
  onOpenDetail,
  deliveredWarning,
}: VehicleSectionProps) {
  return (
    <div className="space-y-5">
      <section>
        <SectionLabel>Título de la cotización</SectionLabel>
        <QuoteTitleField
          title={title}
          onTitleChange={onTitleChange}
          onCreate={onOpenCreate}
          createTitle="Crear vehículo manualmente"
        />
      </section>

      <section>
        <SectionLabel>Importar desde Copart</SectionLabel>
        <CopartImporter
          onImported={onImported}
          onSelectExisting={onSelectVehicle}
        />
      </section>

      <section>
        <SectionLabel>Vehículos en subasta</SectionLabel>
        <VehiclePickerList
          linkedVehicle={linkedVehicle}
          vehicleIncomplete={vehicleIncomplete}
          deliveredWarning={deliveredWarning}
          onEditVehicle={onEditVehicle}
          onUnlinkVehicle={onUnlinkVehicle}
          onSelect={(v) =>
            onSelectVehicle({
              id: v.id,
              lot: v.lot,
              name: v.name,
              image_url: v.image_url,
            })
          }
          onOpenDetail={onOpenDetail}
        />
      </section>
    </div>
  )
}
