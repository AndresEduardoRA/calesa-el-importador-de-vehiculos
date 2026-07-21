import {
  auctionZoneTimes,
  formatAuctionInstant,
  DEFAULT_YARD_TZ,
} from '@/lib/dates'

/**
 * Valor "Fin subasta" para las celdas de detalle: el instante en hora de Bolivia
 * (línea principal) y la hora del yard (línea secundaria), con zona explícita.
 * `iso` es el instante UTC (`auction_end_at`); devuelve "—" si no hay fecha y la
 * fecha sola si el valor es date-only.
 */
export function AuctionTimeValue({
  iso,
  yardTz,
}: {
  iso: string | null | undefined
  yardTz: string | null | undefined
}) {
  if (!iso) {
    return <>—</>
  }
  const t = auctionZoneTimes(iso, yardTz)
  if (!t) {
    return <>{formatAuctionInstant(iso, yardTz || DEFAULT_YARD_TZ)}</>
  }
  return (
    <span className="flex flex-col leading-tight">
      <span>{t.bolivia}</span>
      <span className="text-xs font-normal text-(--color-ink-faint)">
        {t.yard} · yard
      </span>
    </span>
  )
}
