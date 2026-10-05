import Link from 'next/link'
import { ExternalLink, FileStack, Ship } from 'lucide-react'
import { LogisticsMiniStepper } from '@/features/logistica/components'
import {
  belongsToLinks,
  type BelongsToLink,
} from '@/features/logistica/lib/belongs-to'
import {
  daysInCurrentState,
  formatDaysInState,
} from '@/features/logistica/lib/days-in-state'
import type { LogisticsStep } from '@/features/logistica/lib/stepper-status'
import type { VehicleLogisticsReferenceData } from '@/features/vehiculos/queries/vehicle-logistics-reference'
import type { VehicleState, VehicleStateHistory } from '@/types/database'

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
 * muestra el avance: el resto son datos que la RLS ya le oculta, y renderizar
 * filas vacías haría parecer que no hay embarque cuando en realidad no se ve.
 *
 * Las filas «Embarque» y «Declaración» son la ida de la vuelta que ya hacen las
 * páginas del grupo y de la declaración (cada vehículo de su lista enlaza a esta
 * ficha): llevan al grupo y a la declaración, **solo si `canOpenLogistics`** —
 * esas pantallas son de la sección de logística, que un asesor no abre—; sin
 * eso son texto.
 *
 * El avance se pinta con `LogisticsMiniStepper` y no con un `StatePill` suelto:
 * el pill decía en qué fase está pero no si eso es el principio o el final del
 * camino, que es lo que el asesor viene a preguntar. Es el mismo componente de
 * flujo del detalle logístico, en su variante angosta — mismo lenguaje visual
 * en las dos features. Los `steps` llegan ya derivados desde la página, que
 * tiene `allStates`, `history` y `blockedReasons` a mano: este componente sigue
 * sin consultar ni derivar nada.
 */
export function VehicleLogisticsReference({
  vehicleId,
  currentState,
  history,
  createdAt,
  steps,
  reference,
  canOpenLogistics,
}: {
  vehicleId: string
  currentState: VehicleState | null
  history: VehicleStateHistory[]
  createdAt: string
  /** Los 12 pasos ya resueltos por `deriveLogisticsSteps`. */
  steps: LogisticsStep[]
  reference: VehicleLogisticsReferenceData
  canOpenLogistics: boolean
}) {
  const days = daysInCurrentState(history, currentState?.id ?? null, createdAt)
  const belongs = belongsToLinks({
    shipmentReference: reference.belongsTo.shipment?.reference,
    declarationId: reference.belongsTo.declaration?.id,
    declarationNumber: reference.belongsTo.declaration?.duiNumber,
  })

  return (
    <div className="space-y-3">
      <LogisticsMiniStepper steps={steps} />
      <p className="text-xs text-(--color-ink-faint)">
        {formatDaysInState(days)} en esta fase
      </p>

      {reference.hasAccess && (
        <div className="divide-y divide-(--color-line)">
          <Row
            icon={<Ship size={14} className="text-(--color-copper)" />}
            label="Embarque"
            link={belongs.shipment}
            canOpen={canOpenLogistics}
          />
          <Row
            icon={<FileStack size={14} className="text-(--color-copper)" />}
            label="Declaración"
            link={belongs.declaration}
            canOpen={canOpenLogistics}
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
  link,
  canOpen,
}: {
  icon: React.ReactNode
  label: string
  /** `null` = no pertenece a nada todavía: la fila dice «—». */
  link: BelongsToLink | null
  /** Sin esto el valor se muestra pero no navega. */
  canOpen: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="flex items-center gap-1.5 text-(--color-ink-faint)">
        {icon}
        {label}
      </span>
      {link && canOpen ? (
        <Link
          href={link.href}
          className="min-w-0 truncate text-right font-medium text-(--color-copper-ink) hover:underline"
        >
          {link.label}
        </Link>
      ) : (
        <span
          className={`min-w-0 truncate text-right ${
            link ? 'font-medium' : 'text-(--color-ink-faint)'
          }`}
        >
          {link?.label ?? '—'}
        </span>
      )}
    </div>
  )
}
