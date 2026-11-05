import { createClient } from '@/lib/supabase/client'
import type {
  ShareChinaRow,
  ShareDealerRow,
  ShareLinkedVehicleSource,
  ShareOfficeRow,
} from '@/features/cotizaciones/lib/share-linked-vehicle'
import type { QuoteDetail } from '@/features/cotizaciones/types'

// Lista blanca explícita, no `*`: estas tablas guardan precios de compra, FOB,
// notas internas, VIN y placa, y esta lectura alimenta un texto que sale a un
// cliente. Las columnas son las de `ShareChinaRow` / `ShareOfficeRow`.
const CHINA_SELECT =
  'description, brand, model, year, condition, mileage_km, fuel_type, displacement_cc, drivetrain, transmission, body_style, dimensions, images:catalog_vehicle_images(url, sort_order)'
const OFFICE_SELECT =
  'title, brand, model, year, color, condition, mileage_km, transmission, fuel_type, engine_type, drivetrain, body_style, doors, passengers, images:office_vehicle_images(url, sort_order)'

// La ficha dealer: SÓLO las fotos. La tabla guarda el dealer, la ubicación, el enlace, el VIN, la nota y el precio
// que le pagamos, y nada de eso sale en una imagen ni en un texto que se manda a un cliente (`ShareDealerRow`).
const DEALER_SELECT = 'images:dealer_vehicle_images(url, sort_order)'

type LinkRef = Pick<
  QuoteDetail,
  | 'import_source'
  | 'catalog_vehicle_id'
  | 'office_vehicle_id'
  | 'dealer_vehicle_id'
>

/**
 * Qué vehículo de catálogo hay que pedir para Compartir, o `null` si la
 * cotización no tiene (USA, o sin vínculo). Mismo criterio de origen que
 * `resolveLinkedVehicle`.
 */
export function shareLinkedVehicleKey(quote: LinkRef): string | null {
  if (quote.import_source === 'china' && quote.catalog_vehicle_id) {
    return `china:${quote.catalog_vehicle_id}`
  }
  if (quote.import_source === 'office' && quote.office_vehicle_id) {
    return `office:${quote.office_vehicle_id}`
  }
  if (quote.import_source === 'dealer' && quote.dealer_vehicle_id) {
    return `dealer:${quote.dealer_vehicle_id}`
  }
  return null
}

/**
 * Fotos completas y características del vehículo de catálogo de una cotización.
 * Se llama recién al abrir Compartir (nunca por fila del listado). `null` = no
 * aplica, o el vehículo no se ve: en la papelera la RLS devuelve cero filas, y
 * Compartir se queda sin fotos ni características en vez de fallar.
 *
 * La rama dealer **lee `error` y lo lanza** (las de China y Oficina ignoran un fallo): «no se
 * pudo leer» y «la ficha no tiene fotos» no son lo mismo (`escala.md` §2); el hook lo convierte
 * en «sin fotos» como a cualquier lectura que falla. Una ficha archivada se lee igual que una activa.
 */
export async function fetchShareLinkedVehicle(
  quote: LinkRef,
): Promise<ShareLinkedVehicleSource | null> {
  const supabase = createClient()

  if (quote.import_source === 'china' && quote.catalog_vehicle_id) {
    const { data } = await supabase
      .from('catalog_vehicles')
      .select(CHINA_SELECT)
      .eq('id', quote.catalog_vehicle_id)
      .maybeSingle()
    return data
      ? { source: 'china', row: data as unknown as ShareChinaRow }
      : null
  }

  if (quote.import_source === 'office' && quote.office_vehicle_id) {
    const { data } = await supabase
      .from('office_vehicles')
      .select(OFFICE_SELECT)
      .eq('id', quote.office_vehicle_id)
      .maybeSingle()
    return data
      ? { source: 'office', row: data as unknown as ShareOfficeRow }
      : null
  }

  if (quote.import_source === 'dealer' && quote.dealer_vehicle_id) {
    const { data, error } = await supabase
      .from('dealer_vehicles')
      .select(DEALER_SELECT)
      .eq('id', quote.dealer_vehicle_id)
      .maybeSingle()
    if (error) {
      throw new Error(error.message)
    }
    return data
      ? { source: 'dealer', row: data as unknown as ShareDealerRow }
      : null
  }

  return null
}
