'use client'

import { Lock } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { StatePill } from '@/components/ui/ui'
import type { FlowExplainerPhase } from '../../lib/flow-explainer-model'

/**
 * El detalle que no todos necesitan: descripción, quién puede moverla a esta
 * fase y qué documento pide. Todo sale de la fila real de `vehicle_states` /
 * `vehicle_state_requirements` — nada de esto es texto fijo, así que sigue
 * correcto después de que un admin renombre o reconfigure una fase.
 */
export function PhaseDetailModal({
  phase,
  onClose,
}: {
  phase: FlowExplainerPhase | null
  onClose: () => void
}) {
  return (
    <Modal
      open={phase != null}
      onClose={onClose}
      title={phase?.state.name ?? ''}
    >
      {phase && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatePill name={phase.state.name} color={phase.state.color} />
            {phase.state.is_initial && (
              <span className="badge">Estado inicial</span>
            )}
            {phase.state.is_final && (
              <span className="badge">Estado final</span>
            )}
            {!phase.state.is_active && (
              <span className="badge badge-copper">Jubilada</span>
            )}
          </div>

          <p className="text-sm text-(--color-ink-soft)">
            {phase.state.description ??
              'Esta fase no tiene descripción cargada.'}
          </p>

          <div>
            <p className="kicker mb-1.5">Quién puede moverlo a esta fase</p>
            <p className="text-sm text-(--color-ink-soft)">
              Dueño y admin siempre pueden.
              {phase.state.allowed_roles.includes('advisor')
                ? ' Un asesor también puede.'
                : ' Un asesor no puede moverlo hasta acá.'}
            </p>
          </div>

          <div>
            <p className="kicker mb-1.5">Documentos que pide</p>
            {phase.requirements.length === 0 ? (
              <p className="text-sm text-(--color-ink-soft)">
                Esta fase no pide ningún documento.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {phase.requirements.map((req) => (
                  <li
                    key={req.id}
                    className="flex items-center gap-2 text-sm text-(--color-ink-soft)"
                  >
                    {req.isBlocking ? (
                      <Lock
                        size={13}
                        className="shrink-0 text-(--color-rust-ink)"
                      />
                    ) : (
                      <span className="size-[13px] shrink-0" />
                    )}
                    <span>
                      {req.documentTypeName}
                      {req.isBlocking ? (
                        <span className="ml-1.5 text-xs text-(--color-rust-ink)">
                          bloquea el avance sin él
                        </span>
                      ) : (
                        <span className="ml-1.5 text-xs text-(--color-ink-faint)">
                          solo avisa
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {phase.waits.length > 0 && (
            <div>
              <p className="kicker mb-1.5">Espera a otro flujo</p>
              <ul className="space-y-1.5">
                {phase.waits.map((w) => (
                  <li
                    key={w.id}
                    className="flex items-center gap-2 text-sm text-(--color-ink-soft)"
                  >
                    {w.isBlocking ? (
                      <Lock
                        size={13}
                        className="shrink-0 text-(--color-rust-ink)"
                      />
                    ) : (
                      <span className="size-[13px] shrink-0" />
                    )}
                    <span>
                      Repuestos en «{w.waitStateName}»
                      {w.isBlocking ? (
                        <span className="ml-1.5 text-xs text-(--color-rust-ink)">
                          bloquea el avance mientras falte algún repuesto
                        </span>
                      ) : (
                        <span className="ml-1.5 text-xs text-(--color-ink-faint)">
                          solo avisa
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
