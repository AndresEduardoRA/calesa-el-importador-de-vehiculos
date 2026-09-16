import type { Port } from '@/types/database'

/** Sentinel de agrupación para `ports.country === null` (§9.7 del plan). */
export const NO_COUNTRY_LABEL = 'Sin país'

export interface CountryGroup {
  country: string
  ports: Port[]
  availableCount: number
}

/**
 * Agrupa por `country` tal cual está en la base (texto libre, no la lista
 * cerrada de `map-geography.ts`) — las pestañas reflejan lo que hay, aunque
 * el valor no tenga geometría todavía (§2.d). Orden alfabético, con
 * `NO_COUNTRY_LABEL` siempre al final: una fila invisible no se puede
 * arreglar, así que `null` se agrupa en vez de desaparecer.
 */
export function groupPortsByCountry(ports: readonly Port[]): CountryGroup[] {
  const byCountry = new Map<string, Port[]>()
  for (const port of ports) {
    const key = port.country?.trim() || NO_COUNTRY_LABEL
    const bucket = byCountry.get(key)
    if (bucket) {
      bucket.push(port)
    } else {
      byCountry.set(key, [port])
    }
  }

  const groups = [...byCountry.entries()].map(
    ([country, countryPorts]): CountryGroup => ({
      country,
      ports: countryPorts,
      availableCount: countryPorts.filter((p) => p.is_available).length,
    }),
  )

  groups.sort((a, b) => {
    if (a.country === NO_COUNTRY_LABEL) {
      return 1
    }
    if (b.country === NO_COUNTRY_LABEL) {
      return -1
    }
    return a.country.localeCompare(b.country, 'es')
  })

  return groups
}

/**
 * El país con el que arranca la pantalla cuando nada más lo pidió todavía
 * (sin `?pais=`, sin cookie personal, sin `app_settings` — esas tres capas
 * son del prompt siguiente). Primer país con puertos en orden alfabético,
 * `NO_COUNTRY_LABEL` sólo si es el único grupo que hay (§3.c del plan).
 */
export function defaultActiveCountry(
  groups: readonly CountryGroup[],
): string | null {
  return groups[0]?.country ?? null
}
