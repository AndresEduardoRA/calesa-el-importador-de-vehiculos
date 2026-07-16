import { createClient } from '@/lib/supabase/client'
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

/** Sube una imagen nueva al bucket del catálogo (content-addressed) y da su URL. */
export async function uploadNewCatalogImage(file: File): Promise<string> {
  const supabase = createClient()
  return (await uploadCatalogImageByHash(supabase, file)).url
}
