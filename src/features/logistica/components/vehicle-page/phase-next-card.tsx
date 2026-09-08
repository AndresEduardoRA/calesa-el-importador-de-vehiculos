import { ArrowRight, Lock } from 'lucide-react'
import type { VehicleState } from '@/types/database'
import {
  PhaseBlockCard,
  PhaseBlockEmpty,
  PhaseBlockItem,
} from './phase-block-card'

/**
 * `Después`: a dónde puede ir el vehículo y qué le pide cada destino.
 *
 * Sale de los `targets` que `resolveStateTargets` ya calculó y de los
 * `blockedReasons` que `getVehicleFlow` ya armó — los mismos dos insumos que
 * alimentan `StateChanger`, así que la tarjeta y el modal de cambio de estado
 * no pueden decir cosas distintas sobre la misma transición.
 *
 * **No es "la fase siguiente" en singular.** El grafo de
 * `vehicle_state_transitions` tiene ramas —"En patio" tiene seis salidas— y
 * mostrar solo una escondería que el vehículo puede ir a otro lado. Por eso
 * también se conserva `StateChanger` en la cabecera: esta tarjeta explica, no
 * mueve.
 */
export function PhaseNextCard({
  targets,
  blockedReasons,
}: {
  targets: VehicleState[]
  /** stateId destino -> motivo por el que hoy no se puede pasar. */
  blockedReasons: Record<string, string>
}) {
  return (
    <PhaseBlockCard kicker="Después" icon={ArrowRight} tone="recessed">
      {targets.length === 0 ? (
        <PhaseBlockEmpty>
          No hay ninguna transición configurada desde su estado actual.
        </PhaseBlockEmpty>
      ) : null}

      {targets.map((target) => {
        const reason = blockedReasons[target.id]
        return (
          <PhaseBlockItem key={target.id} tone={reason ? 'blocking' : 'muted'}>
            {target.name}
            {reason ? (
              <>
                {' — '}
                <Lock
                  size={11}
                  className="inline align-[-1px] text-(--color-rust-ink)"
                  aria-hidden
                />{' '}
                {reason}
              </>
            ) : (
              ' — sin requisitos pendientes.'
            )}
          </PhaseBlockItem>
        )
      })}
    </PhaseBlockCard>
  )
}
