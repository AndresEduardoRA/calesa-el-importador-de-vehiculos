'use client'

import { Settings2 } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import type {
  FlowConnections,
  FlowKind,
} from '@/features/configuracion/lib/flow-model'
import type { FlowTransportData } from '@/features/configuracion/queries/flow-transport'
import {
  FLOW_RULE_META,
  flowRuleDescription,
  FLOW_RULE_UNSUPPORTED_REASON,
  FLOW_RULES,
  FLOW_SUPPORT,
  joinPhaseNames,
  phasesMarkedFor,
  type FlowRule,
  type FlowRules,
  type MarkedPhase,
} from '@/features/configuracion/lib/flow-rules'
import type { VehicleState } from '@/types/database'
import { FlowConnectionsBlock } from './flow-connections-block'
import { FlowTransportBlock } from './flow-transport-block'

/**
 * «Ajustes del flujo» → **Reglas** (docs/flujos-por-origen.md §4.3): las cuatro
 * reglas de un flujo, encendidas o apagadas. Siempre a la vista, no plegado.
 *
 * Presentacional: el padre (`FlujosScreen`) dueño del estado confirma, llama a
 * `set_flow_rule` y muestra el error. Acá sólo se decide qué se puede tocar:
 *
 *  · Una regla que el código **no soporta** en este flujo se ve igual, apagada y
 *    sin interruptor, con el motivo.
 *  · Una regla de marca **encendida con fases marcadas** no se apaga desde acá:
 *    se dice qué fases desmarcar. Es la vista previa de lo que la base rechaza
 *    con `23514`; la base decide.
 *  · Sin la clave de configurar el flujo, todo se ve y nada se toca.
 *
 * Al final de **Reglas**, sólo en USA, la regla de la llegada para el cliente (H19): «Para el
 * cliente, el vehículo llegó al entrar a: [fase]». No es un interruptor sino una fase: el portal dice
 * «Llegó a destino el…» con la primera entrada del vehículo a ella. Sin `clientArrival` no se muestra.
 *
 * Debajo de **Reglas** va **Transporte** (§5.3): la oferta de puertos y navieras
 * del flujo; y después **Conexiones** (§3.7): las esperas con otros flujos. Sin
 * `transport` ni `connections` el panel es sólo las reglas (los tests de F1).
 */
export function FlowSettingsPanel({
  kind,
  rules,
  states,
  canWrite,
  busy,
  onToggle,
  transport,
  connections,
  clientArrival,
}: {
  kind: FlowKind
  /** Las reglas VIGENTES (soportadas y encendidas). */
  rules: FlowRules
  states: readonly MarkedPhase[]
  canWrite: boolean
  busy: boolean
  onToggle: (rule: FlowRule, enabled: boolean) => void
  /** La oferta de transporte del flujo (T1). Sin ella no se muestra el bloque. */
  transport?: {
    data: FlowTransportData
    canWrite: boolean
    onEdit: () => void
  }
  /**
   * Las conexiones del flujo (E3, §3.7): esperas en los dos sentidos y fase de llegada.
   * Sin esto el panel no muestra el bloque.
   */
  connections?: {
    data: FlowConnections
    states: readonly VehicleState[]
    canWrite: boolean
    viewableFlows: readonly FlowKind[]
    onSelectState: (stateId: string) => void
    onSetArrival: (stateId: string | null) => void
  }
  /**
   * La regla «Para el cliente, el vehículo llegó al entrar a: [fase]» (H19). Sólo USA; sin esto la
   * fila no se muestra.
   */
  clientArrival?: {
    stateId: string | null
    /** Las fases del flujo: se ofrecen las activas, en orden. */
    states: readonly VehicleState[]
    canWrite: boolean
    onSet: (stateId: string | null) => void
  }
}) {
  const arrivalOptions = clientArrival
    ? [...clientArrival.states]
        .filter((s) => s.is_active)
        .sort(
          (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
        )
    : []
  const arrivalState = clientArrival?.stateId
    ? (clientArrival.states.find((s) => s.id === clientArrival.stateId) ?? null)
    : null

  return (
    <section
      aria-labelledby="flow-settings-title"
      className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-surface)"
    >
      <header className="flex items-center gap-2 border-b border-(--color-line) bg-(--color-paper-soft) px-4 py-2.5">
        <Settings2 size={14} className="text-(--color-ink-faint)" />
        <h2
          id="flow-settings-title"
          className="m-0 text-[13px] font-semibold text-(--color-ink)"
        >
          Ajustes del flujo
        </h2>
      </header>

      <div className="px-4 py-3">
        <h3 className="m-0 mb-1 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          Reglas
        </h3>
        <ul className="m-0 list-none divide-y divide-(--color-line) p-0">
          {FLOW_RULES.map((rule) => {
            const meta = FLOW_RULE_META[rule]
            const supported = FLOW_SUPPORT[kind][rule]
            const enabled = rules[rule]
            const marked = enabled ? phasesMarkedFor(rule, states) : []
            const locked = marked.length > 0

            return (
              <li
                key={rule}
                className="flex items-start justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <p className="m-0 text-[13px] font-semibold text-(--color-ink)">
                    {meta.label}
                  </p>
                  <p className="m-0 mt-0.5 text-[12px] leading-relaxed text-(--color-ink-faint)">
                    {flowRuleDescription(kind, rule)}
                  </p>
                  {!supported && (
                    <p className="m-0 mt-1 text-[12px] leading-relaxed text-(--color-ink-soft)">
                      No disponible en este flujo:{' '}
                      {FLOW_RULE_UNSUPPORTED_REASON[kind][rule]}
                    </p>
                  )}
                  {supported && enabled && locked && (
                    <p className="m-0 mt-1 text-[12px] leading-relaxed text-(--color-ink-soft)">
                      Para apagarla, desmarcá primero {joinPhaseNames(marked)}.
                    </p>
                  )}
                </div>
                <Switch
                  size="sm"
                  checked={supported && enabled}
                  disabled={!canWrite || busy || !supported || locked}
                  onChange={(next) => onToggle(rule, next)}
                  ariaLabel={`${meta.label}: ${enabled ? 'encendida' : 'apagada'}`}
                  className="flex-none"
                />
              </li>
            )
          })}
          {clientArrival && (
            <li className="py-3">
              <label
                htmlFor="flow-client-arrival"
                className="m-0 block text-[13px] font-semibold text-(--color-ink)"
              >
                Llegada para el cliente
              </label>
              <p className="m-0 mt-0.5 mb-1.5 text-[12px] leading-relaxed text-(--color-ink-faint)">
                Para el cliente, el vehículo llegó al entrar a esta fase: su
                portal dice «Llegó a destino el…» con la primera vez que entró.
                Sin fase, el portal muestra sólo la salida y la llegada estimada
                del embarque.
              </p>
              {clientArrival.canWrite ? (
                <select
                  id="flow-client-arrival"
                  className="select w-full max-w-sm text-xs"
                  value={arrivalState?.id ?? ''}
                  disabled={busy}
                  onChange={(e) => clientArrival.onSet(e.target.value || null)}
                >
                  <option value="">Ninguna</option>
                  {arrivalOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p
                  id="flow-client-arrival"
                  className="m-0 text-[12.5px] text-(--color-ink)"
                >
                  {arrivalState ? `«${arrivalState.name}»` : 'Ninguna fase'}
                </p>
              )}
            </li>
          )}
        </ul>
        {!canWrite && (
          <p className="m-0 mt-1 text-[12px] text-(--color-ink-faint)">
            Para cambiar una regla hace falta el permiso de configurar este
            flujo.
          </p>
        )}
      </div>

      {transport && (
        <FlowTransportBlock
          kind={kind}
          data={transport.data}
          canWrite={transport.canWrite}
          busy={busy}
          onEdit={transport.onEdit}
        />
      )}

      {connections && (
        <FlowConnectionsBlock
          kind={kind}
          connections={connections.data}
          states={connections.states}
          canWrite={connections.canWrite}
          busy={busy}
          viewableFlows={connections.viewableFlows}
          onSelectState={connections.onSelectState}
          onSetArrival={connections.onSetArrival}
        />
      )}
    </section>
  )
}
