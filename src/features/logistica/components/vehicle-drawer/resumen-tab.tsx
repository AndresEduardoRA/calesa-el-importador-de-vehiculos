import { AlertTriangle, FileStack, Lock, Ship, UserRound } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { fmtDate } from '@/lib/dates'
import type { LogisticsVehicleDrawerData } from '../../queries/logistics-vehicle-drawer.client'
import { TaxDueBadge } from '../customs-card'
import { DocumentsProgressMeter } from '@/components/ui/documents-progress-meter'

/** Mismos tres colores que `customs-card.tsx` (canal de aforo) — ver esa
 *  nota en `logistics-vehicles-table.tsx`, mismo criterio de duplicación. */
const AFORO_LABEL: Record<string, string> = {
  green: 'Verde',
  yellow: 'Amarillo',
  red: 'Rojo',
}
const AFORO_COLOR: Record<string, string> = {
  green: 'var(--color-pine)',
  yellow: 'var(--color-copper-dark)',
  red: 'var(--color-rust)',
}

function Row({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: string | null
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="flex items-center gap-1.5 text-(--color-ink-faint)">
        {icon}
        {label}
      </span>
      <span
        className={
          value
            ? 'text-right font-medium'
            : 'text-right text-(--color-ink-faint)'
        }
      >
        {value ?? '—'}
      </span>
    </div>
  )
}

/**
 * Resumen del drawer de logística: fase + antigüedad, cadena de custodia
 * (embarque/declaración activos), semáforo documental y próximas fases
 * posibles. Esta tab en particular sigue siendo de solo lectura: las acciones
 * del drawer viven en sus tabs propias (Documentos sube y revisa, Relaciones
 * abre lead y cotización) y el footer lleva al detalle logístico completo.
 */
export function LogisticsDrawerResumenTab({
  detail,
}: {
  detail: LogisticsVehicleDrawerData
}) {
  const stuck =
    detail.staleThresholdDays > 0 &&
    detail.daysInState >= detail.staleThresholdDays

  const subtitle = [
    detail.year != null ? String(detail.year) : null,
    detail.vin ? `VIN ${detail.vin}` : null,
  ]
    .filter((part) => part != null)
    .join(' · ')

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <StatePill
            name={detail.currentState?.name ?? null}
            color={detail.currentState?.color}
          />
          <span
            className={
              stuck
                ? 'flex items-center gap-1 text-xs font-semibold text-(--color-rust)'
                : 'text-xs text-(--color-ink-faint)'
            }
          >
            {stuck && <AlertTriangle size={12} />}
            {detail.daysInState} día{detail.daysInState === 1 ? '' : 's'} en
            esta fase
          </span>
        </div>
        {subtitle && (
          <p className="mt-1 text-xs text-(--color-ink-faint)">{subtitle}</p>
        )}
      </div>

      {detail.advisorName && (
        <div className="divide-y divide-(--color-line)">
          <Row
            icon={<UserRound size={13} />}
            label="Asesor"
            value={detail.advisorName}
          />
        </div>
      )}

      {(detail.activeShipment || detail.activeDeclaration) && (
        <div className="card space-y-1 p-3">
          {detail.activeShipment && (
            <div className="divide-y divide-(--color-line)">
              <Row
                icon={<Ship size={13} className="text-(--color-copper)" />}
                label="Embarque"
                value={detail.activeShipment.reference ?? 'Sin referencia'}
              />
              <Row
                label="Naviera"
                icon={<span />}
                value={detail.activeShipment.carrierName}
              />
              <Row
                label="Ruta"
                icon={<span />}
                value={
                  detail.activeShipment.originPortName ||
                  detail.activeShipment.destinationPortName
                    ? `${detail.activeShipment.originPortName ?? '—'} → ${detail.activeShipment.destinationPortName ?? '—'}`
                    : null
                }
              />
              <Row
                label="ETA"
                icon={<span />}
                value={fmtDate(detail.activeShipment.eta)}
              />
            </div>
          )}
          {detail.activeDeclaration && (
            <div className="divide-y divide-(--color-line)">
              <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="flex items-center gap-1.5 text-(--color-ink-faint)">
                  <FileStack size={13} className="text-(--color-copper)" />
                  Declaración
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-medium">
                    {detail.activeDeclaration.duiNumber ?? 'Sin número de DUI'}
                  </span>
                  {detail.activeDeclaration.aforoChannel && (
                    <span
                      className="text-xs font-semibold"
                      style={{
                        color:
                          AFORO_COLOR[detail.activeDeclaration.aforoChannel],
                      }}
                    >
                      {AFORO_LABEL[detail.activeDeclaration.aforoChannel] ??
                        detail.activeDeclaration.aforoChannel}
                    </span>
                  )}
                </span>
              </div>
              <Row
                label="Despachante"
                icon={<span />}
                value={detail.activeDeclaration.brokerName}
              />
              {detail.activeDeclaration.taxDueDate && (
                <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <span className="text-(--color-ink-faint)">
                    Plazo de tributos
                  </span>
                  <TaxDueBadge
                    taxDueDate={detail.activeDeclaration.taxDueDate}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Solo el semáforo: la lista tipo por tipo, con subida y revisión, vive
          en la tab "Documentos". Antes era una segunda lista de solo lectura
          que decía casi lo mismo con otro vocabulario. */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Documentos</h3>
        <DocumentsProgressMeter
          approved={detail.docsProgress.approved}
          expected={detail.docsProgress.expected}
        />
      </div>

      {detail.nextPhases.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-sm font-semibold">Próximas fases</h3>
          <ul className="space-y-1.5">
            {detail.nextPhases.map((phase) => (
              <li
                key={phase.stateId}
                className="flex flex-wrap items-center gap-2 text-sm"
              >
                <StatePill name={phase.name} color={phase.color} />
                {phase.blockedReason ? (
                  <span className="flex items-center gap-1 text-xs text-(--color-ink-faint)">
                    <Lock size={11} />
                    {phase.blockedReason}
                  </span>
                ) : (
                  <span className="text-xs font-medium text-(--color-pine)">
                    Disponible
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
