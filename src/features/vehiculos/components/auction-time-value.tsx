import {
  auctionBoliviaTime,
  formatAuctionInstant,
  BOLIVIA_TZ,
} from '@/lib/dates'

/**
 * Valor "Fin subasta" para las celdas de detalle: el instante en hora de Bolivia
 * con su rótulo. `iso` es el instante UTC (`auction_end_at`); devuelve "—" si no
 * hay fecha y la fecha sola si el valor es date-only.
 */
export function AuctionTimeValue({ iso }: { iso: string | null | undefined }) {
  if (!iso) {
    return <>—</>
  }
  const bolivia = auctionBoliviaTime(iso)
  if (!bolivia) {
    return <>{formatAuctionInstant(iso, BOLIVIA_TZ)}</>
  }
  return (
    <>
      {bolivia}{' '}
      <span className="text-xs font-normal text-(--color-ink-faint)">
        (Bolivia)
      </span>
    </>
  )
}
