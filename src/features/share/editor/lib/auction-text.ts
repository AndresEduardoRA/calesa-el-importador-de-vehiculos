import { SHARE_ZONES, type ShareZoneKey } from '../../share'
import { formatAuctionDate } from '../../utils'
import { DEFAULT_YARD_TZ } from '@/lib/dates'
import type { EditorQuote } from '../types'

/**
 * Texto de la fecha de subasta en la zona horaria elegida.
 *
 * Reutiliza `formatAuctionDate` de `share/utils`, que ya sabe distinguir un
 * instante UTC de una hora de pared del yard — la parte delicada de esto.
 */
export function buildAuctionText(
  quote: EditorQuote,
  zoneKey: ShareZoneKey,
  endAtOverride: string | null,
): string {
  const yardTz = quote.yardTz || DEFAULT_YARD_TZ
  const zone = SHARE_ZONES.find((z) => z.key === zoneKey)
  const displayTz = zone?.tz ?? yardTz

  const { dateStr, timeStr } = formatAuctionDate(
    quote.auctionDate,
    endAtOverride ?? quote.auctionEndAt,
    displayTz,
    yardTz,
  )

  if (!dateStr) {
    return 'Sin fecha de subasta'
  }
  const label = timeStr ? `${dateStr} · ${timeStr}` : dateStr
  return `SUBASTA · ${label.toUpperCase()}`
}
