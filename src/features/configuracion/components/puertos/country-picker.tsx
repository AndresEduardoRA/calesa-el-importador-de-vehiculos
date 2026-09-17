'use client'

import { Globe2 } from 'lucide-react'
import type { WorldCountryOption } from '@/features/configuracion/lib/world-features'

interface CountryPickerProps {
  options: readonly WorldCountryOption[]
  onPick: (label: string) => void
}

/**
 * Para llegar a un país sin puertos todavía (el primer clic en China, por
 * ejemplo): `CountryTabs` sólo puede mostrar países que ya tienen grupo
 * (`groupPortsByCountry`), así que sin esto no habría forma de navegar a uno
 * vacío — el objetivo completo de este cambio. La lista sale de
 * `world.topo.json` vía `listWorldCountries` (no de un enum a mano acá):
 * sumar un país es sumar su geometría en `scripts/gen-map-geometry.ts`, nada
 * más.
 */
export function CountryPicker({ options, onPick }: CountryPickerProps) {
  if (options.length === 0) {
    return null
  }
  return (
    <label className="flex min-h-11 items-center gap-1.5 rounded-lg border border-dashed border-(--color-line-strong) px-3 py-1.5 text-sm text-(--color-ink-soft) md:min-h-0">
      <Globe2 size={14} className="shrink-0" />
      <select
        aria-label="Ver otro país"
        className="min-w-0 cursor-pointer bg-transparent text-sm outline-none"
        value=""
        onChange={(e) => {
          const value = e.target.value
          if (value) {
            onPick(value)
          }
        }}
      >
        <option value="">Ver otro país…</option>
        {options.map((c) => (
          <option key={c.cc} value={c.label}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  )
}
