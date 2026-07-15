import type { QuoteWithLinks } from '@/features/cotizaciones/list/components/quote-list-item'
import type { Network } from '../cotizaciones/list/components/quote-accordion/types'
import { DEFAULT_YARD_TZ, parseWallClock, shiftZone } from '@/lib/dates'

// ── Timezone zones ──────────────────────────────────────────────────────────
// Los helpers de zona/parse viven en @/lib/dates (única fuente de verdad); se
// re-exportan aquí por compatibilidad con consumidores existentes de `share`.
export { DEFAULT_YARD_TZ, parseWallClock, shiftZone }

const MONTH_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

export const SHARE_ZONES = [
  { key: 'yard' as const, short: 'Hora del yard', tz: null },
  { key: 'bolivia' as const, short: 'Bolivia (UTC-4)', tz: 'America/La_Paz' },
  { key: 'chile' as const, short: 'Chile', tz: 'America/Santiago' },
] as const

export type ShareZoneKey = (typeof SHARE_ZONES)[number]['key']

function fmt12h(d: Date): string {
  const h = d.getHours(),
    min = d.getMinutes()
  const ampm = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 || 12
  return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${ampm}`
}

function buildAuctionLine(
  auction_date: string | null | undefined,
  auction_end_at: string | null | undefined,
  yardTz: string,
  zoneTz: string | null,
  zoneLabel: string,
): string | null {
  if (auction_end_at) {
    const wc = parseWallClock(auction_end_at)
    if (wc) {
      const shown = zoneTz ? shiftZone(wc, yardTz, zoneTz) : wc
      const day = shown.getDate()
      const month = MONTH_ES[shown.getMonth()]
      return `Se subasta el ${day} de ${month} a las ${fmt12h(shown)} (${zoneLabel})`
    }
  }
  if (auction_date) {
    const m = auction_date.match(/(\d{4})-(\d{2})-(\d{2})/)
    if (m) {
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
      return `Se subasta el ${d.getDate()} de ${MONTH_ES[d.getMonth()]}`
    }
  }
  return null
}

// ── Build rich vehicle text ─────────────────────────────────────────────────

export function buildVehicleText(
  quote: QuoteWithLinks,
  zoneKey: ShareZoneKey = 'bolivia',
  advisorName: string | null = null,
): string {
  const v = quote.vehicle
  if (!v) {
    return quote.title ?? 'Sin vehículo'
  }

  const lines: string[] = [quote.title ?? v.name]

  if (v.source_url) {
    lines.push(`URL: ${v.source_url}`)
  } else if (v.lot) {
    lines.push(`URL: https://www.copart.com/lot/${v.lot}`)
  } else {
    lines.push('URL: Falta poner número de lote del vehículo')
  }
  if (v.lot) {
    lines.push(`Lote: ${v.lot}`)
  }

  const zone = SHARE_ZONES.find((z) => z.key === zoneKey)!
  const yardTz = v.yard_time_zone || DEFAULT_YARD_TZ
  const auctionLine = buildAuctionLine(
    v.auction_date,
    v.auction_end_at,
    yardTz,
    zone.tz,
    zone.short,
  )
  if (auctionLine) {
    lines.push(auctionLine)
  }

  const tech: string[] = []
  if (v.year) {
    tech.push(`Año: ${v.year}`)
  }
  if (v.color) {
    tech.push(`Color: ${v.color}`)
  }
  if (v.transmission) {
    tech.push(`Transmisión: ${v.transmission}`)
  }
  if (v.mileage != null) {
    tech.push(`Odómetro: ${v.mileage.toLocaleString('en-US')} mi`)
  }
  if (v.engine_type) {
    tech.push(`Motor: ${v.engine_type}`)
  }
  if (v.drivetrain) {
    tech.push(`Tracción: ${v.drivetrain}`)
  }
  if (v.fuel_type) {
    tech.push(`Combustible: ${v.fuel_type}`)
  }
  if (v.run_and_drive != null) {
    tech.push(`Run and drive: ${v.run_and_drive ? 'Sí' : 'No'}`)
  }
  if (v.title_code) {
    tech.push(`Título: ${v.title_code}`)
  }

  if (tech.length > 0) {
    lines.push(...tech)
  }

  if (advisorName) {
    lines.push(`Asesor: ${advisorName}`)
  }

  return lines.join('\n')
}

// ── Share helpers ───────────────────────────────────────────────────────────

/**
 * Fallback mínimo cuando la IA no está disponible. El copy real ahora lo genera
 * la IA por red (ver `/api/share/generate`); aquí sólo devolvemos el texto base
 * limpio para no quedarnos sin nada que mostrar.
 */
export function formatForNetwork(base: string): { text: string } {
  return { text: base.trim() }
}

/**
 * URL de compartir por red. El Estado de WhatsApp no tiene intent web (se pega
 * manualmente en el estado), por eso devuelve `null` y el caller copia el texto.
 */
export function buildShareUrl(
  net: Network,
  text: string,
  refUrl: string,
): string | null {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const u = refUrl || origin
  switch (net) {
    case 'whatsapp':
      return `https://wa.me/?text=${encodeURIComponent(text)}`
    case 'wa_status':
      return null
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}`
    case 'tiktok':
      return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`
  }
}
