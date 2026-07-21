import { buildExportData } from '@/features/cotizaciones/usa/lib/export-data'
import { buildChinaExportData } from '@/features/cotizaciones/china/lib/build-quote-china-export-data'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'

export function buildExportDataForQuote(
  q: QuoteWithLinks,
  fallbackExchangeMode: ExchangeMode,
) {
  const exchangeMode = q.exchange_mode ?? fallbackExchangeMode
  if (q.import_source === 'china') {
    return buildChinaExportData({
      quoteId: q.id,
      date: new Date(q.created_at).toLocaleDateString('es-BO', {
        timeZone: 'America/La_Paz',
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      title: (q.title ?? q.vehicle?.name ?? '‎').toUpperCase(),
      asesor: q.creator?.full_name ?? q.creator?.handle ?? '—',
      snapshot: q.china_snapshot,
      exchangeMode,
      showBob: q.show_bob,
    })
  }
  return buildExportData(q, exchangeMode)
}

export function newQuoteHref(v: Vehicle): string {
  const params = new URLSearchParams({
    vehicle_id: v.id,
    vehicle_name: v.name,
    vehicle_lot: v.lot,
  })
  if (v.image_url) {
    params.set('vehicle_image', v.image_url)
  }
  return `/cotizaciones/nuevo?${params.toString()}`
}
