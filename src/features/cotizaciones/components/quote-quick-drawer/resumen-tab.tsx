'use client'

import { Card, Stat } from '@/components/ui/ui'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import { StatusSemaphore } from '@/features/cotizaciones/list/components/status-semaphore'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'

/**
 * Identificación del vehículo, cliente, tipos de cambio y totales. Es lo que
 * más se consulta al abrir una cotización, de ahí que sea la primera tab.
 */
export function ResumenTab({
  appraisal,
  status,
  reportsCount,
  createdAt,
  showBlue,
  showOfficial,
  live,
}: {
  appraisal: QuoteAppraisalData
  status: string
  reportsCount: number | null
  createdAt: string
  showBlue: boolean
  showOfficial: boolean
  live: boolean
}) {
  return (
    <div className="space-y-3">
      {/* ── Meta ── */}
      <div className="flex flex-wrap items-center gap-2 text-sm text-(--color-ink-soft)">
        <StatusSemaphore status={status} reportsCount={reportsCount} />
        <span>
          {appraisal.kindLabel} · {appraisal.statusLabel} · creada{' '}
          {relativeTime(createdAt)}
        </span>
      </div>

      {/* ── Identificación ── */}
      <Card className="p-4">
        <h3 className="mb-3 font-semibold">Identificación</h3>
        <div className="flex flex-wrap gap-4">
          {appraisal.vehicle?.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={appraisal.vehicle.imageUrl}
              alt=""
              className="h-28 w-40 shrink-0 rounded object-cover"
            />
          )}
          <div className="min-w-0 flex-1 space-y-1 text-sm">
            {appraisal.vehicle ? (
              <>
                <p className="font-semibold">
                  {appraisal.vehicle.name}
                  {appraisal.vehicle.year ? ` (${appraisal.vehicle.year})` : ''}
                </p>
                <p className="text-(--color-ink-soft)">
                  Lote {appraisal.vehicle.lot || '—'} · VIN{' '}
                  {appraisal.vehicle.vin ?? '—'}
                </p>
                <p className="text-(--color-ink-soft)">
                  {[
                    appraisal.vehicle.color,
                    appraisal.vehicle.transmission,
                    appraisal.vehicle.fuelType,
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </p>
              </>
            ) : (
              <p className="text-(--color-ink-faint) italic">
                Sin vehículo vinculado.
              </p>
            )}
            <p className="text-(--color-ink-soft)">
              Cliente: {appraisal.leadName ?? 'Sin cliente asignado'}
            </p>
          </div>
        </div>
      </Card>

      {/* ── Tipos de cambio ── */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat
          label="Dólar oficial"
          value={appraisal.officialDollar.toFixed(2)}
          accent={showOfficial}
        />
        <Stat
          label="Dólar paralelo"
          value={appraisal.blueDollar.toFixed(2)}
          accent={showBlue}
        />
      </div>

      {/* ── Totales destacados ── */}
      <div className="grid gap-3 sm:grid-cols-2">
        {showBlue && (
          <Stat
            label="Total (paralelo)"
            value={fmtUsd(appraisal.totalUsdBlue, live)}
            accent
          />
        )}
        {showOfficial && (
          <Stat
            label="Total (oficial)"
            value={fmtUsd(
              appraisal.totalUsdOfficial ?? appraisal.totalUsdBlue,
              live,
            )}
            accent
          />
        )}
        {appraisal.showBob && (
          <Stat
            label="Total en bolivianos"
            value={fmtBob(appraisal.totalBob, live)}
          />
        )}
      </div>

      {appraisal.showParticipationGuarantee &&
        appraisal.participationGuarantee > 0 && (
          <Stat
            label="Garantía de participación"
            value={fmtUsd(appraisal.participationGuarantee, live)}
          />
        )}
    </div>
  )
}
