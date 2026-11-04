import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { DEALER_VEHICLE_MAX_IMAGES } from '@/features/catalogo/lib/dealer-vehicle-limits'
import type { DealerVehicleDetail } from '@/features/catalogo/types'
import type { DealerVehicle } from '@/types/database'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Una ficha dealer por id, con sus fotos y quién la cargó: el drawer y el editor.
 * Es el `?dvid=` de `/vehiculos?origen=dealer`: se lee **por id** y no de la
 * página cargada de la lista, así abre aunque la ficha esté en la página 40 (el
 * `?cvid=` de China no).
 *
 * `null` = no existe (borrada, o un id que nunca fue uno). Un error de lectura
 * **se lanza**: «no hay» y «no se pudo leer» no son lo mismo (`escala.md` §2).
 * Las fotos tienen cota escrita (`DEALER_VEHICLE_MAX_IMAGES`, el trigger de la
 * base): el `.limit` es esa misma cota, no un corte silencioso.
 */
export async function getDealerVehicle(
  id: string,
): Promise<DealerVehicleDetail | null> {
  if (!UUID_RE.test(id)) {
    return null
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('dealer_vehicles')
    .select(
      '*, creator:profiles!dealer_vehicles_created_by_fkey(full_name), images:dealer_vehicle_images(id, url, sort_order)',
    )
    .eq('id', id)
    .order('sort_order', { referencedTable: 'dealer_vehicle_images' })
    .limit(DEALER_VEHICLE_MAX_IMAGES, {
      referencedTable: 'dealer_vehicle_images',
    })
    .maybeSingle()
  if (error) {
    throw new Error(`No se pudo leer la ficha dealer: ${error.message}`)
  }
  if (!data) {
    return null
  }
  const { creator, images, ...vehicle } = data as DealerVehicle & {
    creator: { full_name: string | null } | null
    images: DealerVehicleDetail['images']
  }
  return {
    vehicle,
    images: [...images].sort((a, b) => a.sort_order - b.sort_order),
    creatorName: creator?.full_name ?? null,
  }
}
