'use client'

import { Container } from 'lucide-react'
import { SearchCombobox } from '@/components/ui/search-combobox'
import { searchChinaUnits } from '../../actions/unit-search'
import type { ChinaUnitPick, ChinaUnitSearchItem } from '../../types'

/**
 * El selector de una unidad China para vincularla a un proyecto de repuestos (C6, §3.1): un botón
 * y las opciones en un drawer, como `VehicleCombobox`. Ofrece las que quien mira puede ver; una que
 * ya tiene proyecto se muestra, atenuada y con el motivo, y no se puede elegir (una unidad tiene un
 * solo proyecto: abrí el que existe).
 */
export function ChinaUnitCombobox({
  value,
  onChange,
  placeholder = 'Elegir unidad…',
}: {
  value: ChinaUnitPick
  onChange: (v: ChinaUnitPick) => void
  placeholder?: string
}) {
  return (
    <SearchCombobox<ChinaUnitSearchItem, NonNullable<ChinaUnitPick>>
      value={value}
      onChange={onChange}
      minChars={0}
      onSearch={(query, offset) => searchChinaUnits(query, offset)}
      toValue={(u) => ({ id: u.id, label: u.label, clientName: u.clientName })}
      renderItem={(u) => (
        <div
          className={`min-w-0 text-left ${u.hasProject ? 'opacity-60' : ''}`}
          data-has-project={u.hasProject ? 'true' : 'false'}
        >
          <p className="truncate text-sm">{u.label}</p>
          <div className="flex items-center gap-1.5 text-xs text-(--color-ink-faint)">
            <span className="truncate">{u.clientName}</span>
            {u.vin && (
              <>
                <span aria-hidden>·</span>
                <span className="font-mono">{u.vin}</span>
              </>
            )}
            {u.stateName && (
              <>
                <span aria-hidden>·</span>
                <span
                  aria-hidden
                  className="size-1.5 shrink-0 rounded-full"
                  style={{
                    background: u.stateColor ?? 'var(--color-ink-faint)',
                  }}
                />
                <span className="truncate">{u.stateName}</span>
              </>
            )}
            {u.hasProject && (
              <>
                <span aria-hidden>·</span>
                <span className="text-(--color-rust-ink)">
                  ya tiene proyecto
                </span>
              </>
            )}
          </div>
        </div>
      )}
      getTriggerLabel={(v) => v.label}
      triggerIcon={
        <Container size={14} className="shrink-0 text-(--color-ink-faint)" />
      }
      triggerPlaceholder={placeholder}
      drawerTitle="Elegir unidad China"
      nullOptionLabel="Sin unidad"
      searchPlaceholder="Buscar por modelo, VIN o cliente…"
      emptyLabel="Sin resultados"
    />
  )
}
