import type { CatalogBodyStyle, CatalogFuelType } from '@/types/database'

/**
 * Diagnóstico del mapeo carrocería/combustible → tipo fiscal y transporte que
 * lee `tax-transport-resolver.ts` (que no cambia): qué valores del universo
 * quedan sin ninguna fila activa que los cubra, y cuáles quedan cubiertos por
 * dos o más filas activas a la vez — el mismo caso que hace que el resolver
 * devuelva `null` por ambigüedad. Solo cuentan las filas activas, igual que
 * el resolver.
 *
 * No importa el universo de valores (`CATALOG_BODY_STYLES`/`CATALOG_FUEL_TYPES`)
 * porque vive en `cotizaciones/china/lib/catalog-vehicle-options.ts`, y
 * `cotizaciones` depende de `configuracion`, nunca al revés — quien llama lo
 * pasa como parámetro.
 */

interface BodyStyleRow {
  body_styles: readonly CatalogBodyStyle[]
  is_active: boolean
}

interface FuelTypeRow {
  fuel_types: readonly CatalogFuelType[]
  is_active: boolean
}

export function findAmbiguousBodyStyles<T extends BodyStyleRow>(
  rows: readonly T[],
  universe: readonly CatalogBodyStyle[],
): CatalogBodyStyle[] {
  const active = rows.filter((r) => r.is_active)
  return universe.filter(
    (style) => active.filter((r) => r.body_styles.includes(style)).length > 1,
  )
}

export function findUncoveredBodyStyles<T extends BodyStyleRow>(
  rows: readonly T[],
  universe: readonly CatalogBodyStyle[],
): CatalogBodyStyle[] {
  const active = rows.filter((r) => r.is_active)
  return universe.filter(
    (style) => !active.some((r) => r.body_styles.includes(style)),
  )
}

export function findAmbiguousFuelTypes<T extends FuelTypeRow>(
  rows: readonly T[],
  universe: readonly CatalogFuelType[],
): CatalogFuelType[] {
  const active = rows.filter((r) => r.is_active)
  return universe.filter(
    (fuel) => active.filter((r) => r.fuel_types.includes(fuel)).length > 1,
  )
}
