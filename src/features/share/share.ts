import { toZonedTime } from 'date-fns-tz'
import type {
  ShareableQuote,
  ShareLinkedVehicle,
  ShareSummary,
} from './quote-share'
import type { Network } from './social'
import { DEFAULT_YARD_TZ } from '@/lib/dates'

// ── Timezone zones ──────────────────────────────────────────────────────────
// `auction_end_at` es un instante UTC; se muestra convirtiéndolo a la zona
// destino con `toZonedTime`. `DEFAULT_YARD_TZ` se re-exporta por compatibilidad.
export { DEFAULT_YARD_TZ }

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

const WEEKDAY_ES = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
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
  if (auction_end_at && !/^\d{4}-\d{2}-\d{2}$/.test(auction_end_at)) {
    const d = new Date(auction_end_at)
    if (!isNaN(d.getTime())) {
      const shown = toZonedTime(d, zoneTz ?? yardTz)
      const weekday = WEEKDAY_ES[shown.getDay()]
      const day = shown.getDate()
      const month = MONTH_ES[shown.getMonth()]
      return `Se subasta el ${weekday} ${day} de ${month} a las ${fmt12h(shown)} (${zoneLabel})`
    }
  }
  if (auction_date) {
    const m = auction_date.match(/(\d{4})-(\d{2})-(\d{2})/)
    if (m) {
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
      return `Se subasta el ${WEEKDAY_ES[d.getDay()]} ${d.getDate()} de ${MONTH_ES[d.getMonth()]}`
    }
  }
  return null
}

// ── Build rich vehicle text ─────────────────────────────────────────────────

/**
 * Texto de una cotización con vehículo de catálogo (China/Oficina): título,
 * el nombre del modelo si el título no lo repite, y sus características. No
 * lleva URL, lote ni subasta: no son datos de ese origen.
 */
function buildLinkedVehicleText(
  quote: ShareableQuote,
  linked: ShareLinkedVehicle,
  advisorName: string | null,
): string {
  const lines: string[] = [quote.title ?? linked.name]
  if (quote.title && quote.title !== linked.name) {
    lines.push(`Vehículo: ${linked.name}`)
  }
  for (const fact of linked.facts) {
    lines.push(`${fact.label}: ${fact.value}`)
  }
  if (advisorName) {
    lines.push(`Asesor: ${advisorName}`)
  }
  return lines.join('\n')
}

/**
 * Texto de una cotización sin vehículo (Compra dealer USA): el título que
 * puso el asesor, el contenedor, los rubros con el total y el asesor. Nada de
 * URL, lote ni subasta.
 */
function buildSummaryText(
  quote: ShareableQuote,
  summary: ShareSummary,
  advisorName: string | null,
): string {
  const lines: string[] = [
    ...(quote.title ? [quote.title] : []),
    summary.heading,
    ...summary.lines,
    ...(summary.sections ?? []).flatMap((s) => ['', s.heading, ...s.lines]),
    ...(summary.footer
      ? [...(summary.sections ? [''] : []), summary.footer]
      : []),
  ]
  if (advisorName) {
    lines.push(`Asesor: ${advisorName}`)
  }
  return lines.join('\n')
}

export function buildVehicleText(
  quote: ShareableQuote,
  zoneKey: ShareZoneKey = 'bolivia',
  advisorName: string | null = null,
): string {
  const v = quote.vehicle

  if (!v) {
    // El resumen manda sobre la ficha: una Compra dealer USA con ficha vinculada trae `linkedVehicle` (sólo las
    // fotos) **y** su resumen, y el texto sigue siendo el resumen (docs/catalogo-dealer.md §5).
    if (quote.summary) {
      return buildSummaryText(quote, quote.summary, advisorName)
    }
    const linked = quote.linkedVehicle
    if (!linked) {
      return quote.title ?? 'Sin vehículo'
    }
    return buildLinkedVehicleText(quote, linked, advisorName)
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
    // Para Bolivia mostramos únicamente "hora Bolivia",
    // sin información técnica como UTC-4.
    const cleanAuctionLine =
      zoneKey === 'bolivia'
        ? `${auctionLine
            .replace(/\s*\(UTC[+-]\d+(?::\d+)?\)/gi, '')
            .replace(/\s*\(Bolivia\)/gi, '')
            .replace(/\s*Bolivia\s*\(UTC[+-]\d+(?::\d+)?\)/gi, '')
            .replace(/\s*$/, '')} (hora Bolivia)`
        : auctionLine

    lines.push(cleanAuctionLine)
  }

  const auctionNote = v.auction_note?.trim()

  if (auctionNote) {
    lines.push(`Nota de subasta: ${auctionNote}`)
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
 * Redes sin intent web: no hay URL a la que abrir, el texto se copia y se pega
 * a mano en la app. El Estado de WhatsApp no tiene intent, y TikTok solo permite
 * publicar desde su app (no acepta un texto por URL).
 */
export function isClipboardOnlyNetwork(net: Network): boolean {
  return net === 'wa_status' || net === 'tiktok'
}

/**
 * URL de compartir por red, o `null` para las redes de solo portapapeles
 * (ver `isClipboardOnlyNetwork`), donde el caller copia el texto.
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
      return null
  }
}
