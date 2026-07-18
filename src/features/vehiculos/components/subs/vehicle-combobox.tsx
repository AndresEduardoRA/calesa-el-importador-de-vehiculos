'use client'

import { Car } from 'lucide-react'
import { SearchCombobox } from '@/components/ui/search-combobox'
import { searchVehicles } from '@/features/vehiculos/actions/search'
import type { Vehicle } from '@/types/database'

export type VehiclePick = { id: string; name: string; lot: string } | null

type VehicleResult = Pick<Vehicle, 'id' | 'name' | 'lot' | 'image_url'>

export function VehicleCombobox({
  value,
  onChange,
  placeholder = 'Sin vehículo',
}: {
  value: VehiclePick
  onChange: (v: VehiclePick) => void
  placeholder?: string
}) {
  return (
    <SearchCombobox<VehicleResult, NonNullable<VehiclePick>>
      value={value}
      onChange={onChange}
      minChars={2}
      onSearch={async (query) => {
        const res = await searchVehicles(query)
        return { items: res.vehicles, hasMore: false }
      }}
      toValue={(v) => ({ id: v.id, name: v.name, lot: v.lot })}
      renderItem={(v) => (
        <>
          {v.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={v.image_url}
              alt=""
              className="h-8 w-12 shrink-0 rounded object-cover"
            />
          ) : (
            <div className="h-8 w-12 shrink-0 rounded bg-(--color-surface-2)" />
          )}
          <div className="min-w-0 text-left">
            <p className="truncate text-sm">{v.name}</p>
            <p className="text-xs text-(--color-ink-faint)">Lote {v.lot}</p>
          </div>
        </>
      )}
      getTriggerLabel={(v) => `${v.name} · ${v.lot}`}
      triggerIcon={
        <Car size={14} className="shrink-0 text-(--color-ink-faint)" />
      }
      triggerPlaceholder={placeholder}
      nullOptionLabel="Sin vehículo"
      searchPlaceholder="Buscar vehículo por nombre o lote…"
      emptyLabel="Sin resultados"
      minCharsLabel="Escribe al menos 2 caracteres"
    />
  )
}
