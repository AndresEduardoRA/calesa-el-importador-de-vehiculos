'use client'

import { QuoteTitleField } from '@/features/cotizaciones/components/quote-title-field'
import type { VehicleSectionProps } from './types'
import { LinkedVehicleCard } from './linked-vehicle-card'
import { VehiclePickerList } from './vehicle-picker-list'

/**
 * Contenido del tab **Vehículo** (USA): título de la cotización + botón de crear
 * vehículo, tarjeta del vehículo vinculado y lista navegable de vehículos en
 * subasta para cotizar. El cliente y el invoice viven en sus propios tabs.
 */
export function VehicleSection({
  title,
  linkedVehicle,
  vehicleIncomplete,
  onTitleChange,
  onSelectVehicle,
  onOpenCreate,
  onUnlinkVehicle,
  onEditVehicle,
  onOpenDetail,
}: VehicleSectionProps) {
  return (
    <div className="space-y-3">
      <QuoteTitleField
        title={title}
        onTitleChange={onTitleChange}
        onCreate={onOpenCreate}
        createTitle="Crear vehículo"
      />

      {linkedVehicle && (
        <LinkedVehicleCard
          linkedVehicle={linkedVehicle}
          vehicleIncomplete={vehicleIncomplete}
          scrapingStatus="idle"
          onEditVehicle={onEditVehicle}
          onUnlinkVehicle={onUnlinkVehicle}
        />
      )}

      <VehiclePickerList
        selectedVehicleId={linkedVehicle?.id}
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
    </div>
  )
}
