import { createClient } from '@/lib/supabase/client'
import { compressImage } from '@/lib/images/compress'
import { uploadCatalogImageByHash } from '@/features/cotizaciones/lib/catalog-images'

/** URLs de las imágenes de un ítem del catálogo, en su orden persistido. */
export async function fetchCatalogVehicleImageUrls(
  vehicleId: string,
): Promise<string[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('catalog_vehicle_images')
    .select('url, sort_order')
    .eq('catalog_vehicle_id', vehicleId)
    .order('sort_order')
  return (data ?? []).map((r) => r.url as string)
}

/**
 * Sube una imagen nueva al bucket del catálogo (content-addressed) y da su URL.
 *
 * Se comprime ANTES de subir: sin esto una foto de celular de 12 MB fallaba
 * contra el límite de 10 MB del bucket con el error crudo del servidor. El hash
 * es del contenido ya comprimido, así que las imágenes subidas antes de este
 * cambio no se ven afectadas: las nuevas son simplemente objetos nuevos.
 */
export async function uploadNewCatalogImage(file: File): Promise<string> {
  const supabase = createClient()
  const compressed = await compressImage(file)
  return (await uploadCatalogImageByHash(supabase, compressed)).url
}
