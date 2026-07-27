'use client'

import { Card, Stat } from '@/components/ui/ui'
import { AccordionSection } from '@/components/ui/accordion-section'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import { StatusSemaphore } from '@/features/cotizaciones/list/components/status-semaphore'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'

/**
 * Resumen + desglose en una sola vista, ordenados por lo que un asesor
 * consulta primero: quién/qué es la cotización y su total, luego los tipos
 * de cambio y la garantía, y por último el desglose línea a línea (colapsado
 * por defecto — se consulta a veces, no en cada vistazo).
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
    <div className="space-y-4">
      {/* ── Identificación: vehículo, cliente y estado ── */}
      <Card className="p-4">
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
            <div className="flex flex-wrap items-center gap-2">
              <StatusSemaphore status={status} reportsCount={reportsCount} />
              {appraisal.vehicle ? (
                <span className="font-semibold">
                  {appraisal.vehicle.name}
                  {appraisal.vehicle.year ? ` (${appraisal.vehicle.year})` : ''}
                </span>
              ) : (
                <span className="text-(--color-ink-faint) italic">
                  Sin vehículo vinculado
                </span>
              )}
            </div>

            {appraisal.vehicle && (
              <>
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
            )}

            <p className="text-(--color-ink-soft)">
              Cliente: {appraisal.leadName ?? 'Sin cliente asignado'}
            </p>

            <p className="text-xs text-(--color-ink-faint)">
              {appraisal.kindLabel} · {appraisal.statusLabel} · creada{' '}
              {relativeTime(createdAt)}
            </p>
          </div>
        </div>
      </Card>

      {/* ── Lo primero que se consulta: el total ── */}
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
          <div className="col-span-2">
            <Stat
              label="Total en bolivianos"
              value={fmtBob(appraisal.totalBob, live)}
            />
          </div>
        )}
      </div>

      {/* ── Secundario: tipos de cambio y garantía ── */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat
          label="Dólar oficial"
          value={appraisal.officialDollar.toFixed(2)}
        />
        <Stat label="Dólar paralelo" value={appraisal.blueDollar.toFixed(2)} />
      </div>

      {appraisal.showParticipationGuarantee &&
        appraisal.participationGuarantee > 0 && (
          <Stat
            label="Garantía de participación"
            value={fmtUsd(appraisal.participationGuarantee, live)}
          />
        )}

      {/* ── Desglose línea a línea: se consulta a veces, no siempre ── */}
      <div className="space-y-2">
        {appraisal.sections.map((s) => (
          <AccordionSection key={s.title} title={s.title}>
            <div className="divide-y divide-(--color-line) text-sm">
              {s.items.map((it) => (
                <div
                  key={it.label}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <span className="min-w-0">
                    {it.label}
                    {it.hint && (
                      <span className="ml-1.5 text-xs text-(--color-ink-faint)">
                        ({it.hint})
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">
                    {fmtUsd(it.value, live)}
                  </span>
                </div>
              ))}
            </div>
          </AccordionSection>
        ))}
      </div>
    </div>
  )
}
