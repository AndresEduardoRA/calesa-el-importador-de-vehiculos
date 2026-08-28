'use client'

import { Car } from 'lucide-react'
import { vehicleHref } from '@/features/buscador/lib/result-href'
import {
  vehicleRowId,
  promotedRowId,
} from '@/features/buscador/lib/flatten-navigable-rows'
import { GlobalSearchRowShell } from '@/features/buscador/components/global-search-row-shell'
import type { GlobalSearchVehicle } from '@/features/buscador/types'

/** No muestra `vin`: solo se usa para la promoción de identificador exacto. */
export function GlobalSearchVehicleRow({
  item,
  active,
  promoted = false,
  onNavigate,
}: {
  item: GlobalSearchVehicle
  active: boolean
  promoted?: boolean
  onNavigate: () => void
}) {
  return (
    <GlobalSearchRowShell
      rowId={
        promoted
          ? promotedRowId({ kind: 'vehicle', item })
          : vehicleRowId(item.id)
      }
      href={vehicleHref(item.id)}
      active={active}
      imageUrl={item.image_url}
      icon={<Car size={16} />}
      title={item.name}
      {...(promoted ? { typeLabel: 'Vehículo' } : {})}
      onNavigate={onNavigate}
      subtitle={[item.lot, item.year ?? undefined].filter(Boolean).join(' · ')}
    />
  )
}
