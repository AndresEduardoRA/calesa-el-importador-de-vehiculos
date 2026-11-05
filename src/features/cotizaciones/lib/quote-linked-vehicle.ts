import { linkedVehicleName } from '@/features/cotizaciones/lib/linked-vehicle-placeholder'
import type { CoverPhotoRow, QuoteDetail } from '@/features/cotizaciones/types'
import type { ImportSource } from '@/types/database'

/**
 * Lo que el listado muestra del vehículo de una cotización, sea cual sea su
 * origen: nombre, año y foto de portada. Puro: sin I/O ni React.
 *
 * Es el espejo, para card y drawer, de lo que `buildEditorQuote` resuelve para
 * `/compartir/[id]`: un vehículo de subasta vive en `vehicles` (una foto en
 * `image_url`), uno del catálogo China en `catalog_vehicles` +
 * `catalog_vehicle_images`, uno de Oficina en `office_vehicles` +
 * `office_vehicle_images` y una ficha dealer en `dealer_vehicles` +
 * `dealer_vehicle_images`. Quien pinta no debe saber nada de eso.
 */
export interface QuoteLinkedVehicle {
  /**
   * El nombre; el rótulo de la papelera si la cotización tiene vínculo pero el
   * vehículo no llegó (`linkedVehicleName`); `null` si no hay vínculo.
   */
  name: string | null
  year: number | null
  /** Foto de portada; `null` = sin fotos (la UI pinta el placeholder). */
  coverUrl: string | null
}

/**
 * La portada de una lista de fotos: la de menor `sort_order`. Se elige acá y no
 * se confía en el orden en que vengan, porque PostgREST no garantiza el orden de
 * un embed anidado si la query no lo pidió. Ignora URLs vacías, para no
 * entregarle un `<img src="">` roto a la card.
 */
export function coverPhotoUrl(
  images: readonly CoverPhotoRow[] | null | undefined,
): string | null {
  let best: CoverPhotoRow | null = null
  for (const img of images ?? []) {
    if (typeof img.url !== 'string' || img.url.trim() === '') {
      continue
    }
    if (best === null || img.sort_order < best.sort_order) {
      best = img
    }
  }
  return best?.url ?? null
}

type LinkedVehicleSource = Pick<
  QuoteDetail,
  | 'import_source'
  | 'vehicle'
  | 'catalogCover'
  | 'office'
  | 'dealerCover'
  | 'catalog_vehicle_id'
  | 'office_vehicle_id'
>

export function resolveLinkedVehicle(
  quote: LinkedVehicleSource,
  /** admin/owner: el rótulo de un vehículo escondido nombra la papelera. */
  { seesTrash }: { seesTrash: boolean },
): QuoteLinkedVehicle {
  const source = quote.import_source as ImportSource

  if (source === 'china') {
    const catalog = quote.catalogCover
    return {
      name: linkedVehicleName(
        quote.catalog_vehicle_id,
        catalog?.description,
        seesTrash,
      ),
      year: catalog?.year ?? null,
      coverUrl: coverPhotoUrl(catalog?.images),
    }
  }

  if (source === 'office') {
    const office = quote.office
    return {
      name: linkedVehicleName(
        quote.office_vehicle_id,
        office?.title,
        seesTrash,
      ),
      year: office?.year ?? null,
      coverUrl: coverPhotoUrl(office?.images),
    }
  }

  // Compra dealer USA: la ficha del catálogo dealer, si la vinculó. Una ficha **archivada** carga y se ve igual
  // (conserva su portada: el vínculo de una cotización no depende de que la ficha siga ofrecida para elegir), y una
  // ficha no va a la papelera, así que no hay rótulo de «escondido». Sin vínculo: sin nombre y sin foto.
  if (source === 'dealer') {
    const dealer = quote.dealerCover
    return {
      name: dealer?.title ?? null,
      year: dealer?.year ?? null,
      coverUrl: coverPhotoUrl(dealer?.images),
    }
  }

  // USA: la cotización viaja con su única ancla, sin rótulo de papelera.
  return {
    name: quote.vehicle?.name ?? null,
    year: quote.vehicle?.year ?? null,
    coverUrl: quote.vehicle?.image_url ?? null,
  }
}
