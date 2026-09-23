'use client'

import { Car } from 'lucide-react'
import { SearchCombobox } from '@/components/ui/search-combobox'
import { searchVehicles } from '@/features/vehiculos/actions/search'
import type {
  VehicleSearchItem,
  VehicleSearchPage,
} from '@/features/vehiculos/types'

export type VehiclePick = { id: string; name: string; lot: string } | null

export function VehicleCombobox({
  value,
  onChange,
  placeholder = 'Sin vehículo',
  excludeIds,
  search = searchVehicles,
}: {
  value: VehiclePick
  onChange: (v: VehiclePick) => void
  placeholder?: string
  /** Ids a excluir de los resultados (ej. vehículos ya asignados a otro
   *  embarque activo, en `logistica`). Filtro solo de UI — no reemplaza la
   *  validación real del lado del servidor. */
  excludeIds?: Set<string>
  /** Fuente del drawer. Logística inyecta su lista acotada a fases de la
   *  cadena; el resto usa todo el inventario USA visible. */
  search?: (query: string, offset: number) => Promise<VehicleSearchPage>
}) {
  return (
    <SearchCombobox<VehicleSearchItem, NonNullable<VehiclePick>>
      value={value}
      onChange={onChange}
      minChars={0}
      onSearch={async (query, offset) => {
        const res = await search(query, offset)
        const items = excludeIds
          ? res.items.filter((v) => !excludeIds.has(v.id))
          : res.items
        return {
          items,
          hasMore: res.hasMore,
          // Aunque se oculten filas, la página siguiente empieza después de
          // las que sí devolvió la fuente, no después de las visibles.
          nextOffset: offset + res.items.length,
        }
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
            <div className="flex items-center gap-1.5 text-xs text-(--color-ink-faint)">
              <span>Lote {v.lot}</span>
              {v.current_state_name && (
                <>
                  <span aria-hidden>·</span>
                  <span
                    aria-hidden
                    className="size-1.5 shrink-0 rounded-full"
                    style={{
                      background:
                        v.current_state_color ?? 'var(--color-ink-faint)',
                    }}
                  />
                  <span className="truncate">{v.current_state_name}</span>
                </>
              )}
            </div>
          </div>
        </>
      )}
      getTriggerLabel={(v) => `${v.name} · ${v.lot}`}
      triggerIcon={
        <Car size={14} className="shrink-0 text-(--color-ink-faint)" />
      }
      triggerPlaceholder={placeholder}
      drawerTitle="Elegir vehículo"
      nullOptionLabel="Sin vehículo"
      searchPlaceholder="Buscar vehículo por nombre o lote…"
      emptyLabel="Sin resultados"
    />
  )
}
