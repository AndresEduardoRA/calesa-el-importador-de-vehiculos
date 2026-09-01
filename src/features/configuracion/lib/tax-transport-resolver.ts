import type {
  CatalogBodyStyle,
  CatalogFuelType,
  TaxVehicleType,
  TransportRate,
} from '@/types/database'

export interface VehicleTaxFuelAttributes {
  bodyStyle: CatalogBodyStyle | null
  fuelType: CatalogFuelType | null
}

/**
 * Combustible manda sobre carrocería: si exactamente una fila activa cubre
 * el combustible, gana sin mirar carrocería (una SUV eléctrica resuelve a
 * "Vehículo eléctrico", no a "Camioneta / SUV"). Solo si ninguna matchea por
 * combustible se resuelve por carrocería. Sin match, o con más de uno igual
 * de bueno en cualquiera de los dos pasos: null — nunca se adivina.
 */
export function resolveTaxVehicleType(
  vehicle: VehicleTaxFuelAttributes,
  candidates: readonly TaxVehicleType[],
): TaxVehicleType | null {
  const active = candidates.filter((c) => c.is_active)
  const { fuelType, bodyStyle } = vehicle

  if (fuelType != null) {
    const byFuel = active.filter((c) => c.fuel_types.includes(fuelType))
    if (byFuel.length === 1) {
      return byFuel[0] ?? null
    }
    if (byFuel.length > 1) {
      return null
    }
  }

  if (bodyStyle == null) {
    return null
  }
  const byBody = active.filter((c) => c.body_styles.includes(bodyStyle))
  return byBody.length === 1 ? (byBody[0] ?? null) : null
}

/**
 * Por carrocería, dentro de la ruta que se le pase (`routeRates` ya viene
 * acotado a una sola ruta, tal como `fetchTransportRoute()` la devuelve).
 */
export function resolveTransportRate(
  vehicle: Pick<VehicleTaxFuelAttributes, 'bodyStyle'>,
  routeRates: readonly TransportRate[],
): TransportRate | null {
  const { bodyStyle } = vehicle
  if (bodyStyle == null) {
    return null
  }
  const matches = routeRates.filter(
    (r) => r.is_active && r.body_styles.includes(bodyStyle),
  )
  return matches.length === 1 ? (matches[0] ?? null) : null
}
