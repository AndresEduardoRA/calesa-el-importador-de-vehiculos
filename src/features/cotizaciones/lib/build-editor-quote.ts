import type { EditorQuote } from '@/features/share/editor/types'
import type { QuoteForShare } from '@/features/cotizaciones/queries/quote-for-share'
import { chinaNominalTotalUsd } from '@/features/cotizaciones/china/lib/build-quote-china'
import { linkedVehicleName } from '@/features/cotizaciones/lib/linked-vehicle-placeholder'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'
import type { ImportSource } from '@/types/database'

/** El orden lo define el usuario en el catálogo; PostgREST no ordena embeds
 *  anidados a dos niveles de forma fiable, así que se hace acá. */
function sortedUrls(
  images: { url: string | null; sort_order: number }[] | undefined,
): string[] {
  return [...(images ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((img) => img.url)
    .filter((url): url is string => typeof url === 'string' && url !== '')
}

/**
 * Aplana una cotización de la BD a la forma neutra que consume el editor.
 *
 * Aquí es donde se resuelve la diferencia entre los tres orígenes: las fotos de
 * un vehículo de subasta viven en 5 columnas planas de `vehicles`, las del
 * catálogo China en `catalog_vehicle_images` y las de una venta en plaza en
 * `office_vehicle_images`. El editor no debe saber nada de eso — igual que
 * `ShareableQuote` aísla al `ShareModal`.
 */
export function buildEditorQuote(
  quote: QuoteForShare,
  /** admin/owner: el placeholder de un vehículo escondido nombra la papelera. */
  { seesTrash }: { seesTrash: boolean },
): EditorQuote {
  const source = quote.import_source as ImportSource
  const vehicle = quote.vehicle
  const catalog = quote.catalog
  const office = quote.office

  // Compra dealer USA no tiene vehículo de inventario: ni lote. Si vinculó una ficha del catálogo dealer, de ahí
  // salen las fotos, el nombre y el año; sin ficha el editor muestra el estado vacío de fotos y el título del asesor.
  // De la ficha sólo se lee lo que `QUOTE_SHARE_SELECT` trae (título, año y fotos): lo demás no existe acá.
  const dealer = quote.dealerCover
  const photos =
    source === 'china'
      ? sortedUrls(catalog?.images)
      : source === 'office'
        ? sortedUrls(quote.officeImages?.images)
        : source === 'dealer'
          ? sortedUrls(quote.dealerImages?.images)
          : [
              vehicle?.image_url,
              vehicle?.image_url_2,
              vehicle?.image_url_3,
              vehicle?.image_url_4,
              vehicle?.image_url_5,
            ].filter(
              (url): url is string => typeof url === 'string' && url !== '',
            )

  // En el catálogo China el nombre visible es `description` (así lo pintan
  // quote-catalog-card y catalog-detail-body); `model` es un dato secundario.
  // En Oficina el nombre visible es `title`, que es lo que muestra el selector.
  const realName =
    source === 'china'
      ? (catalog?.description ?? null)
      : source === 'office'
        ? (office?.title ?? null)
        : source === 'dealer'
          ? (dealer?.title ?? null)
          : (vehicle?.name ?? null)

  // Una cotización viva cuyo vehículo enlazado está en la papelera: la FK
  // sigue puesta y el embed volvió null (docs/papelera-vehiculos.md §1.4,
  // punto 4). Se rotula, para que nadie mande la imagen sin darse cuenta. En
  // USA no aplica: la cotización viaja con su única ancla. El título no toma
  // el rótulo: sigue cayendo en «Cotización».
  const vehicleName =
    source === 'china'
      ? linkedVehicleName(quote.catalog_vehicle_id, realName, seesTrash)
      : source === 'office'
        ? linkedVehicleName(quote.office_vehicle_id, realName, seesTrash)
        : realName

  const year =
    (source === 'china'
      ? catalog?.year
      : source === 'office'
        ? office?.year
        : source === 'dealer'
          ? (dealer?.year ?? null)
          : vehicle?.year) ?? null

  // Sólo la subasta USA tiene lote.
  const lot = source === 'usa' ? (vehicle?.lot ?? null) : null

  // Mismo criterio que el arte social y las listas: solo el modo "official"
  // muestra el total al cambio oficial; "blue" y "both" usan el paralelo.
  // En Oficina los dos son el mismo número (ver `computeOfficeQuote`). En
  // China `computed_total_usd` guarda el PARALELO (el motor arma `total_bob`
  // y recién después divide por el paralelo, nunca suma dólares), así que el
  // total oficial real sale de `china_snapshot` (`chinaNominalTotalUsd`) y no
  // de esa columna — usarla acá pintaría el mismo número que "blue" bajo la
  // etiqueta "Oficial".
  const totalUsd = rateForMode(
    quote.exchange_mode ?? 'both',
    {
      official:
        source === 'china'
          ? chinaNominalTotalUsd(quote.china_snapshot)
          : quote.computed_total_usd,
      parallel: quote.computed_total_usd_blue,
    },
    FALLBACK_QUOTE_EXCHANGE_LABELS,
  ).rate

  return {
    id: quote.id,
    title: quote.title ?? realName ?? 'Cotización',
    vehicleName,
    year,
    lot,
    photos,
    auctionDate: vehicle?.auction_date ?? null,
    auctionEndAt: vehicle?.auction_end_at ?? null,
    yardTz: vehicle?.yard_time_zone ?? null,
    totalUsd,
    importSource: source,
  }
}
