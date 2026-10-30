'use client'

import { Card, Stat } from '@/components/ui/ui'
import { AccordionSection } from '@/components/ui/accordion-section'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import { StatusSemaphore } from '@/features/cotizaciones/list/components/status-semaphore'
import { VehiclePhaseLine } from '@/features/logistica/components/shared/vehicle-phase-line'
import { useCanOpenVehicleLogistics } from '@/features/logistica/hooks/use-can-open-vehicle-logistics'
import { useVehiclePhases } from '@/features/logistica/hooks/use-vehicle-phases'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'
import {
  rateForMode,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import type { QuoteLinkedVehicle } from '@/features/cotizaciones/lib/quote-linked-vehicle'
import type { ExchangeMode } from '@/features/cotizaciones/types'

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
  resolvedExchangeMode,
  exchangeLabels,
  live,
  vehicleId,
  perUnitLabel = null,
  chinaUnits = null,
  linkedVehicle = null,
  noVehicleLabel = 'Sin vehículo vinculado',
}: {
  appraisal: QuoteAppraisalData
  status: string
  reportsCount: number | null
  createdAt: string
  showBlue: boolean
  showOfficial: boolean
  resolvedExchangeMode: ExchangeMode
  exchangeLabels: QuoteExchangeLabels
  live: boolean
  /** Vehículo vinculado, si la cotización tiene uno. */
  vehicleId: string | null
  /**
   * «por unidad × 3»: una venta China de varias unidades. **El monto es por unidad** (decisión #9 de
   * docs/flujos-por-origen.md §14): la cotización calcula el precio de UN modelo y la cantidad no
   * multiplica nada, así que se rotula en vez de mostrar un total que nadie calculó. `null` = nada
   * que rotular (una sola unidad, u otro origen).
   */
  perUnitLabel?: string | null
  /** El bloque «Unidades China» (ranura: este tab no sabe de China). */
  chinaUnits?: React.ReactNode
  /**
   * El vehículo enlazado de una cotización China u Oficina (nombre, año y foto de portada). Sólo se
   * usa cuando no hay vehículo de subasta (`appraisal.vehicle`), que es lo que trae el detalle USA.
   */
  linkedVehicle?: QuoteLinkedVehicle | null
  /** Qué decir cuando no hay vehículo. Una Compra directa USA no tiene por
   * diseño: lo dice, en vez de parecer un vínculo que falta. */
  noVehicleLabel?: string
}) {
  // El drawer vive en la URL (`?quote=`, `?qtab=`), así que volver acá lo
  // reabre tal cual — con los filtros y la página del listado intactos.
  const returnTo = useCurrentReturnTo()
  const phases = useVehiclePhases([vehicleId])
  // El enlace a la ficha logística sale por las CLAVES de quien mira (la sección, H11, y el
  // vehículo a su alcance), no por su rol: quien no puede abrirla ve la fase igual, sin enlace.
  const canOpenLogistics = useCanOpenVehicleLogistics(vehicleId)
  const phase = vehicleId ? phases.get(vehicleId) : undefined
  const suffix = perUnitLabel ? ` · ${perUnitLabel}` : ''
  const coverUrl = appraisal.vehicle
    ? appraisal.vehicle.imageUrl
    : (linkedVehicle?.coverUrl ?? null)

  return (
    <div className="space-y-4">
      {/* ── Identificación: vehículo, cliente y estado ── */}
      <Card className="p-4">
        <div className="flex flex-wrap gap-4">
          {coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverUrl}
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
              ) : linkedVehicle?.name ? (
                <span className="font-semibold">
                  {linkedVehicle.name}
                  {linkedVehicle.year ? ` (${linkedVehicle.year})` : ''}
                </span>
              ) : (
                <span className="text-(--color-ink-faint) italic">
                  {noVehicleLabel}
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

            {/* Cierra el circuito cotización → vehículo → logística: dónde
                está el auto de esta cotización, y un salto al detalle
                logístico que sabe volver acá. */}
            {phase && (
              <VehiclePhaseLine
                phase={phase}
                href={
                  canOpenLogistics && vehicleId
                    ? `/logistica/vehiculo/${vehicleId}`
                    : undefined
                }
                returnTo={returnTo}
                className="pt-0.5"
              />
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
            label={`Total (${exchangeLabels.blue.toLowerCase()})${suffix}`}
            value={fmtUsd(appraisal.totalUsdBlue, live)}
            accent
          />
        )}
        {showOfficial && (
          <Stat
            label={`Total (${exchangeLabels.official.toLowerCase()})${suffix}`}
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
              label={`Total en bolivianos${suffix}`}
              value={fmtBob(appraisal.totalBob, live)}
            />
          </div>
        )}
      </div>

      {chinaUnits}

      {/* ── Secundario: tipos de cambio y garantía ──
          En modo unificado no hay distinción oficial/paralelo: un solo
          dólar, relabelado. */}
      <div className="grid gap-3 sm:grid-cols-2">
        {resolvedExchangeMode !== 'unified' && (
          <Stat
            label={`Dólar ${exchangeLabels.official.toLowerCase()}`}
            value={appraisal.officialDollar.toFixed(2)}
          />
        )}
        <Stat
          label={`Dólar ${rateForMode(
            resolvedExchangeMode,
            {
              official: appraisal.officialDollar,
              parallel: appraisal.blueDollar,
            },
            exchangeLabels,
          ).parallelFieldLabel.toLowerCase()}`}
          value={appraisal.blueDollar.toFixed(2)}
        />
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
