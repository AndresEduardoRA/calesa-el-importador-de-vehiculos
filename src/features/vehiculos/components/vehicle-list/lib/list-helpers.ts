import { buildExportData } from '@/features/cotizaciones/usa/lib/export-data'
import { buildChinaExportData } from '@/features/cotizaciones/china/lib/build-quote-china-export-data'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'

// Hora de fin de subasta: se guarda como hora de pared del yard (sin zona).
// Se formatea tal cual para "yard" y se recalcula a Bolivia sólo para mostrar.
export const auctionTimeFmt = new Intl.DateTimeFormat('es-BO', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export function buildExportDataForQuote(
  q: QuoteWithLinks,
  fallbackExchangeMode: ExchangeMode,
) {
  const exchangeMode = q.exchange_mode ?? fallbackExchangeMode
  if (q.import_source === 'china') {
    return buildChinaExportData({
      quoteId: q.id,
      date: new Date(q.created_at).toLocaleDateString('es-BO', {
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
