import { Card, StatePill } from '@/components/ui/ui'
import { fmtUsd, fmtBob } from '@/lib/utils'
import { AuctionTimeValue } from '@/features/vehiculos/components/auction-time-value'
import type { Vehicle, VehicleEstimate, VehicleState } from '@/types/database'

/** Ficha siempre visible del sidebar: precio, estado y fecha/hora de subasta. */
export function VehicleAuctionSummaryCard({
  vehicle,
  estimate,
  exchangeMode,
  currentState,
}: {
  vehicle: Vehicle
  estimate: VehicleEstimate | null
  exchangeMode: string
  currentState: VehicleState | null
}) {
  return (
    <Card className="space-y-3 p-5">
      <div>
        <p className="kicker mb-1.5">Estado</p>
        <StatePill
          name={currentState?.name ?? null}
          color={currentState?.color}
        />
      </div>

      <div>
        <p className="kicker mb-1">Precio estimado</p>
        {estimate ? (
          <div>
            {(exchangeMode === 'both' ||
              exchangeMode === 'blue' ||
              exchangeMode === 'unified') && (
              <p className="tabular text-lg font-semibold text-(--color-copper)">
                {fmtUsd(estimate.total_usd_blue)}
              </p>
            )}
            {(exchangeMode === 'both' || exchangeMode === 'official') && (
              <p className="tabular text-xs text-(--color-ink-faint)">
                {fmtBob(estimate.total_bob)}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-(--color-ink-faint)">—</p>
        )}
      </div>

      <div>
        <p className="kicker mb-1">Fin de subasta</p>
        <p className="text-sm font-medium">
          <AuctionTimeValue
            iso={vehicle.auction_end_at}
            yardTz={vehicle.yard_time_zone}
          />
        </p>
      </div>
    </Card>
  )
}
