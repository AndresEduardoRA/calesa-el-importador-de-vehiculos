import Link from 'next/link'
import { ExternalLink, FileStack, Ship } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import type { VehicleLogisticsReferenceData } from '@/features/vehiculos/queries/vehicle-logistics-reference'
import type { VehicleState, VehicleStateHistory } from '@/types/database'

const MS_PER_DAY = 1000 * 60 * 60 * 24

/**
 * Días desde la última entrada al estado ACTUAL. Mismo criterio que el tablero
 * de operaciones: no alcanza con la fila más reciente del historial sin más —
 * si `current_state_id` se reasignó alguna vez por fuera de
 * `change_vehicle_state()` (pasó al jubilar estados), esa fila puede apuntar a
 * un estado que ya no es el actual. Se filtra por `to_state_id` y se cae a
 * `created_at` si ninguna fila coincide (estado inicial asignado al crear).
 */
function daysInCurrentState(
  history: VehicleStateHistory[],
  currentStateId: string | null,
  createdAt: string,
): number {
  const entry = currentStateId
    ? history.find((h) => h.to_state_id === currentStateId)
    : undefined
  const since = entry?.changed_at ?? createdAt
  return Math.floor((Date.now() - new Date(since).getTime()) / MS_PER_DAY)
}

/**
 * Referencia de solo lectura al avance logístico del vehículo, en la ficha
 * comercial. **Visible para todos los roles**: un asesor tiene que poder ver en
 * qué anda su vehículo aunque no opere la logística.
 *
 * El detalle completo (documentos, gastos, margen, timeline) vive en
 * `/logistica/vehiculo/{id}`, y el enlace hasta ahí solo se renderiza si
 * `canOpenLogistics` — que la ficha resuelve contra la perspectiva activa, no
 * contra el rol real.
 *
 * Cuando `hasAccess` es falso (asesor sin alcance sobre este vehículo) solo se
 * muestra el estado: el resto son datos que la RLS ya le oculta, y renderizar
 * filas vacías haría parecer que no hay embarque cuando en realidad no se ve.
 */
export function VehicleLogisticsReference({
  vehicleId,
  currentState,
  history,
  createdAt,
  reference,
  canOpenLogistics,
}: {
  vehicleId: string
  currentState: VehicleState | null
  history: VehicleStateHistory[]
  createdAt: string
  reference: VehicleLogisticsReferenceData
  canOpenLogistics: boolean
}) {
  const days = daysInCurrentState(history, currentState?.id ?? null, createdAt)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatePill
          name={currentState?.name ?? null}
          color={currentState?.color}
        />
        <span className="text-xs text-(--color-ink-faint)">
          {days === 0
            ? 'Desde hoy'
            : `Hace ${days} día${days === 1 ? '' : 's'} en este estado`}
        </span>
      </div>

      {reference.hasAccess && (
        <div className="divide-y divide-(--color-line)">
          <Row
            icon={<Ship size={14} className="text-(--color-copper)" />}
            label="Embarque"
            value={
              reference.activeShipment
                ? (reference.activeShipment.reference ?? 'Sin referencia')
                : null
            }
          />
          <Row
            icon={<FileStack size={14} className="text-(--color-copper)" />}
            label="Declaración"
            value={
              reference.activeCustomsDeclaration
                ? (reference.activeCustomsDeclaration.duiNumber ??
                  'Sin número de DUI')
                : null
            }
          />
          {reference.pendingReviewCount > 0 && (
            <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
              <span className="text-(--color-ink-faint)">Documentos</span>
              <span className="text-right font-medium text-(--color-copper)">
                {reference.pendingReviewCount} por revisar
              </span>
            </div>
          )}
        </div>
      )}

      {canOpenLogistics && (
        <Link
          href={`/logistica/vehiculo/${vehicleId}`}
          className="btn btn-secondary w-full justify-center gap-2"
        >
          <ExternalLink size={13} /> Ver detalle logístico
        </Link>
      )}
    </div>
  )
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
