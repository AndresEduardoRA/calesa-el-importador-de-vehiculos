import { createClient } from '@/lib/supabase/client'
import type { CatalogVehicleQuoteFlag } from '@/features/cotizaciones/queries/sold-vehicles'

/**
 * Variante `.client.ts` de `getCatalogVehicleQuoteFlags` (`sold-vehicles.ts`),
 * para UN solo vehículo: la alimenta `ChinaQuickDrawer`, que trae la grilla
 * del browser (`fetchCatalogVehicles`) y necesita el estado del gate de
 * borrado recién al abrirse el drawer — no precalculado para toda la grilla
 * ni una consulta por card.
 *
 * RLS: bajo la sesión del usuario en el browser (mismo criterio que
 * `catalog-vehicles.client.ts` y `catalog-link-quotes.client.ts`).
 */
export async function fetchCatalogVehicleQuoteFlags(
  catalogVehicleId: string,
): Promise<CatalogVehicleQuoteFlag[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('quotes')
    .select('kind, office_vehicle_id')
    .eq('catalog_vehicle_id', catalogVehicleId)

  if (error) {
    throw new Error(
      `No se pudo verificar si el vehículo tiene cotizaciones vinculadas: ${error.message}`,
    )
  }

  return data ?? []
}
