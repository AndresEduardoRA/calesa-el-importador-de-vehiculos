import {
  dealerPairShareSummaryOf,
  dealerShareSummaryOf,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer-export-data'
import { dealerContainerLabel } from '@/features/cotizaciones/lib/quote-pairs'
import type { QuoteExportData } from '@/features/share/quote-export'
import type {
  ShareableQuote,
  SharePair,
  SharePairVersion,
} from '@/features/share/quote-share'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'

/**
 * La pareja que Compartir ofrece con el selector «Las dos · 20 pies · 40 pies» (docs/dealer-pareja.md §7), armada con
 * lo que el punto de entrada ya tiene en memoria: la cotización abierta (`shareQuote`, ya con su `summary`) y su
 * hermana (`pairSibling` del listado, de la ficha del lead o del chat). Ninguna lectura nueva.
 *
 * Devuelve `null` —el modal abre con la cotización sola y **sin selector**— si no hay hermana o si lo que hay no es
 * una pareja de verdad: una no es dealer, no comparten `dealer_pair_id`, o no son exactamente un 20 y un 40. Nunca
 * un «Las dos» a medias.
 *
 * `exportOf` arma el `QuoteExportData` de cada una (con la `cardDefinition` ya resuelta de la abierta: la plantilla,
 * el modo de cambio y `show_bob` son columnas compartidas de la pareja, así que sirve para las dos). Las versiones
 * salen en el orden en que se apilan: la de 20 arriba, abra la que abra.
 */
export function buildShareDealerPair<
  Q extends QuoteWithLinks & ShareableQuote,
>({
  shareQuote,
  sibling,
  exportOf,
}: {
  shareQuote: Q
  sibling: QuoteWithLinks | null | undefined
  exportOf: (quote: QuoteWithLinks) => QuoteExportData
}): SharePair | null {
  if (
    !sibling ||
    shareQuote.import_source !== 'dealer' ||
    sibling.import_source !== 'dealer' ||
    shareQuote.dealer_pair_id == null ||
    shareQuote.dealer_pair_id !== sibling.dealer_pair_id
  ) {
    return null
  }
  const containers = [shareQuote.dealer_container, sibling.dealer_container]
  if (!containers.includes(20) || !containers.includes(40)) {
    return null
  }

  const [q20, q40] =
    shareQuote.dealer_container === 20
      ? [shareQuote, sibling]
      : [sibling, shareQuote]
  const bothSummary = dealerPairShareSummaryOf(q20, q40)
  if (!bothSummary) {
    return null
  }

  const versionOf = (q: QuoteWithLinks): SharePairVersion => ({
    label: dealerContainerLabel(q.dealer_container) ?? '',
    // La abierta ya viene lista para compartir (con su resumen y las fotos de su ficha); la hermana se prepara igual.
    // El vínculo a la ficha es columna compartida de la pareja (`dealer_vehicle_id`, la base obliga a que sea el
    // mismo), así que las fotos de la abierta son las de la hermana: sin esto la otra versión saldría sin ellas.
    quote:
      q.id === shareQuote.id
        ? shareQuote
        : {
            ...q,
            linkedVehicle:
              q.dealer_vehicle_id != null &&
              q.dealer_vehicle_id === shareQuote.dealer_vehicle_id
                ? (shareQuote.linkedVehicle ?? null)
                : null,
            summary: dealerShareSummaryOf(q),
          },
    exportData: exportOf(q),
  })

  return {
    versions: [versionOf(q20), versionOf(q40)],
    bothSummary,
    bothLabel: '20 y 40 pies',
  }
}
