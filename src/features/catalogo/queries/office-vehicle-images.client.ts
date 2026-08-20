import { createClient } from '@/lib/supabase/client'
import { compressImage } from '@/lib/images/compress'
import { uploadOfficeImageByHash } from '@/features/catalogo/lib/office-images'

/** URLs de las imágenes de un vehículo de oficina, en su orden persistido. */
export async function fetchOfficeVehicleImageUrls(
  vehicleId: string,
): Promise<string[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('office_vehicle_images')
    .select('url, sort_order')
    .eq('office_vehicle_id', vehicleId)
    .order('sort_order')
  return (data ?? []).map((r) => r.url as string)
}

/**
 * Comprime y sube una imagen nueva al bucket `office`, y devuelve su URL.
 *
 * Se comprime SIEMPRE antes de subir (WebP, 1280 px de lado mayor): el bucket
 * corta en 5 MB justamente porque cuenta con esto. Si el navegador no sabe
 * decodificar el archivo —un HEIC de iPhone en Chrome de escritorio—
 * `compressImage` lanza con un mensaje legible y el archivo no se sube: el
 * bucket es público y se sirve en un `<img>`, así que un HEIC quedaría como una
 * foto invisible en el catálogo.
 */
export async function uploadNewOfficeImage(file: File): Promise<string> {
  const supabase = createClient()
  const compressed = await compressImage(file)
  return (await uploadOfficeImageByHash(supabase, compressed)).url
}
