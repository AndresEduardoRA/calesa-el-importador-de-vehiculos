import type { Port } from '@/types/database'

/** Sentinel de agrupación para `ports.country === null` (§9.7 del plan). */
export const NO_COUNTRY_LABEL = 'Sin país'

/** Lo mínimo de un puerto para agruparlo: el modal de la oferta de transporte
 * agrupa filas chicas (sin el polígono del área), la pantalla de puertos las
 * enteras. */
export interface PortCountryRow {
  country: string | null
  is_available: boolean
}

export interface CountryGroup<P extends PortCountryRow = Port> {
  country: string
  ports: P[]
  availableCount: number
}

/** Orden alfabético con `NO_COUNTRY_LABEL` siempre al final — lo comparten
 * `groupPortsByCountry` y `ensureActiveGroup` (abajo) para no ordenar cada
 * uno a su manera. */
function compareCountryGroups(
  a: { country: string },
  b: { country: string },
): number {
  if (a.country === NO_COUNTRY_LABEL) {
    return 1
  }
  if (b.country === NO_COUNTRY_LABEL) {
    return -1
  }
  return a.country.localeCompare(b.country, 'es')
}

/**
 * Agrupa por `country` tal cual está en la base (texto libre, no una lista
 * cerrada) — las pestañas reflejan lo que hay, aunque el valor no tenga
 * geometría todavía. Orden alfabético, con `NO_COUNTRY_LABEL` siempre al
 * final: una fila invisible no se puede arreglar, así que `null` se agrupa
 * en vez de desaparecer.
 */
export function groupPortsByCountry<P extends PortCountryRow>(
  ports: readonly P[],
): CountryGroup<P>[] {
  const byCountry = new Map<string, P[]>()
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
    ([country, countryPorts]): CountryGroup<P> => ({
      country,
      ports: countryPorts,
      availableCount: countryPorts.filter((p) => p.is_available).length,
    }),
  )

  groups.sort(compareCountryGroups)

  return groups
}

/**
 * Garantiza que el país activo tenga una pestaña, aunque todavía no tenga
 * ningún puerto — sin esto, navegar a un país recién elegido en el selector
 * (`CountryPicker`) no tendría pestaña a la que volver hasta crear el primer
 * puerto ahí, y la tabla vacía volvería a esconder la navegación (el mismo
 * problema de fondo que el alta del primer puerto, generalizado a
 * "cualquier país", no sólo "toda la base"). Si `active` ya tiene grupo, no
 * hace nada — no inventa un duplicado.
 */
export function ensureActiveGroup(
  groups: readonly CountryGroup[],
  active: string,
): CountryGroup[] {
  if (groups.some((g) => g.country === active)) {
    return [...groups]
  }
  const virtual: CountryGroup = {
    country: active,
    ports: [],
    availableCount: 0,
  }
  return [...groups, virtual].sort(compareCountryGroups)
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
