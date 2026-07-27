import type { EditorQuote } from '@/features/share/editor/types'
import type { QuoteForShare } from '@/features/cotizaciones/queries/quote-for-share'

/**
 * Aplana una cotización de la BD a la forma neutra que consume el editor.
 *
 * Aquí es donde se resuelve la diferencia USA/China: las fotos de un vehículo de
 * subasta viven en 5 columnas planas de `vehicles`, y las del catálogo China en
 * la tabla `catalog_vehicle_images`. El editor no debe saber nada de eso — igual
 * que `ShareableQuote` aísla al `ShareModal`.
 */
export function buildEditorQuote(quote: QuoteForShare): EditorQuote {
  const isChina = quote.import_source === 'china'
  const vehicle = quote.vehicle
  const catalog = quote.catalog

  const photos = isChina
    ? [...(catalog?.images ?? [])]
        // El orden lo define el usuario en el catálogo; PostgREST no ordena
        // embeds anidados a dos niveles de forma fiable, así que se hace aquí.
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((img) => img.url)
        .filter((url): url is string => typeof url === 'string' && url !== '')
    : [
        vehicle?.image_url,
        vehicle?.image_url_2,
        vehicle?.image_url_3,
        vehicle?.image_url_4,
        vehicle?.image_url_5,
      ].filter((url): url is string => typeof url === 'string' && url !== '')

  // En el catálogo China el nombre visible es `description` (así lo pintan
  // quote-catalog-card y catalog-detail-body); `model` es un dato secundario.
  const vehicleName = isChina
    ? (catalog?.description ?? null)
    : (vehicle?.name ?? null)

  // Mismo criterio que el arte social y las listas: solo el modo "official"
  // muestra el total al cambio oficial; "blue" y "both" usan el paralelo.
  const totalUsd =
    (quote.exchange_mode ?? 'both') === 'official'
      ? quote.computed_total_usd
      : quote.computed_total_usd_blue

  return {
    id: quote.id,
    title: quote.title ?? vehicleName ?? 'Cotización',
    vehicleName,
    year: (isChina ? catalog?.year : vehicle?.year) ?? null,
    lot: isChina ? null : (vehicle?.lot ?? null),
    photos,
    auctionDate: vehicle?.auction_date ?? null,
    auctionEndAt: vehicle?.auction_end_at ?? null,
    yardTz: vehicle?.yard_time_zone ?? null,
    totalUsd,
    importSource: isChina ? 'china' : 'usa',
  }
}
