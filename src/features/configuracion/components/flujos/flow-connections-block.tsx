'use client'

import Link from 'next/link'
import { Lock } from 'lucide-react'
import { FLOW_WRITE_KEY } from '@/features/configuracion/lib/flow-access'
import {
  distinctFlows,
  FLOW_LABEL,
  FLOW_STRUCTURE,
  flowPhaseHref,
  flowsLabel,
  nounForms,
  type FlowConnections,
  type FlowKind,
  type FlowWaitLink,
} from '@/features/configuracion/lib/flow-model'
import type { VehicleState } from '@/types/database'

/**
 * «Ajustes del flujo» → **Conexiones** (docs/flujos-por-origen.md §3.7): a qué fases de
 * otros flujos espera este flujo, qué fases de otros flujos lo esperan, y —en los flujos
 * de vehículos, USA y China— cuál es su **fase de llegada** (la que «Llegó el vehículo» de
 * repuestos mira, §3.5; los textos nombran lo que recorre el flujo: «el vehículo», «la
 * unidad»). Siempre a la vista. Presentacional: el padre guarda la fase de llegada.
 *
 * Repuestos mira a **dos** flujos (USA y China, C6): los textos que nombran «el otro flujo» los
 * listan («USA y China», cada uno con su clave) y «Llegó el vehículo» es un enlace por flujo. Con
 * uno solo son los de siempre.
 *
 *  · «Este flujo espera a…» se edita en el inspector de la fase que espera («Qué pide
 *    para entrar»); acá cada espera lleva a su fase.
 *  · «Esperan a este flujo…» **se ve y no se edita**: esas esperas son configuración del
 *    otro flujo y se editan en su pestaña, con su clave. Quien no puede ver esa pestaña
 *    las ve igual, sin enlace.
 */
export function FlowConnectionsBlock({
  kind,
  connections,
  states,
  canWrite,
  busy,
  viewableFlows,
  onSelectState,
  onSetArrival,
}: {
  kind: FlowKind
  connections: FlowConnections
  /** Las fases de este flujo, para elegir cuál cuenta como llegada. */
  states: readonly VehicleState[]
  canWrite: boolean
  busy: boolean
  viewableFlows: readonly FlowKind[]
  /** Selecciona una fase de ESTE flujo en el inspector. */
  onSelectState: (stateId: string) => void
  /** Marca (`stateId`) o desmarca (`null`, con la que está hoy) la fase de llegada. */
  onSetArrival: (stateId: string | null) => void
}) {
  const hasArrival = FLOW_STRUCTURE[kind].arrivalMarker
  const arrival = connections.arrivalState
  const noun = FLOW_STRUCTURE[kind].noun.one
  const f = nounForms(kind)
  // Los flujos de la otra punta: uno solo salvo Repuestos, que mira a USA y a China (C6).
  const otherFlows = connections.otherKinds
  // Los que tienen esperas hacia éste, para decir dónde se editan (y con qué clave).
  const awaitingFlows = distinctFlows(
    connections.awaitedBy.map((w) => w.stateFlow),
  )
  const editKeys = awaitingFlows
    .map((flow) => FLOW_WRITE_KEY[flow])
    .filter((key) => key != null)
    .join(' y ')

  // Activas, o la marcada aunque esté jubilada (para que el selector no mienta).
  const arrivalOptions = [...states]
    .filter((s) => s.is_active || s.counts_as_parts_arrival)
    .sort((a, b) => a.sort_order - b.sort_order)

  return (
    <div
      aria-labelledby="flow-connections-title"
      role="group"
      className="border-t border-(--color-line) px-4 py-3"
    >
      <h3
        id="flow-connections-title"
        className="m-0 mb-1 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase"
      >
        Conexiones
      </h3>
      <p className="m-0 text-[12px] leading-relaxed text-(--color-ink-faint)">
        Una conexión no mueve nada: frena la entrada a una fase hasta que el
        otro flujo llegue a otra, o sólo avisa.
      </p>

      {hasArrival && (
        <div className="mt-3">
          <label
            htmlFor="flow-arrival-phase"
            className="block text-[13px] font-semibold text-(--color-ink)"
          >
            {`Fase de llegada ${f.del} ${noun}`}
          </label>
          <p className="m-0 mt-0.5 mb-1.5 text-[12px] leading-relaxed text-(--color-ink-faint)">
            {`El módulo de repuestos da por ${f.llegado} ${f.el} ${noun} cuando entra a esta fase: de ahí sale la fecha que ve cada proyecto. Sólo una fase puede contar.`}
          </p>
          {canWrite ? (
            <select
              id="flow-arrival-phase"
              className="select w-full max-w-sm text-xs"
              value={arrival?.state.id ?? ''}
              disabled={busy}
              onChange={(e) => onSetArrival(e.target.value || null)}
            >
              <option value="">Ninguna</option>
              {arrivalOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.is_active ? '' : ' (jubilada)'}
                </option>
              ))}
            </select>
          ) : (
            <p
              id="flow-arrival-phase"
              className="m-0 text-[12.5px] text-(--color-ink)"
            >
              {arrival ? `«${arrival.state.name}»` : 'Ninguna fase marcada'}
            </p>
          )}
          {arrival && (
            <p className="m-0 mt-1.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
              {`La fecha es la primera vez que ${f.un} ${noun} entra a `}
              <em>esta</em>
              {` fase: reordenar las fases no la cambia. ${f.Un} ${noun} que ya la pasó sin pisarla se muestra como «pasó, sin fecha registrada».`}
            </p>
          )}
          {arrival && !arrival.state.is_active && (
            <p className="m-0 mt-1.5 text-[11.5px] leading-relaxed text-(--color-rust-ink)">
              {`Esta fase está jubilada: ${f.ningun} ${noun} puede entrar a ella, así que los proyectos nuevos nunca tendrán fecha de llegada.`}
            </p>
          )}
        </div>
      )}

      <WaitList
        title={`Este flujo espera a… (${connections.waits.length})`}
        empty={`Ninguna fase de este flujo espera a una fase de ${noneOf(otherFlows)}.`}
        waits={connections.waits}
        row={(w) => (
          <>
            <PhaseButton
              name={w.stateName}
              onSelect={() => onSelectState(w.stateId)}
            />{' '}
            {w.viaArrival
              ? `espera «Llegó el vehículo»${w.waitStateId ? ` (a la fase de llegada «${w.waitStateName}» de ${FLOW_LABEL[w.waitFlow]})` : ` (${FLOW_LABEL[w.waitFlow]} no tiene fase de llegada marcada)`}`
              : `espera a `}
            {!w.viaArrival && (
              <PhaseLink
                flow={w.waitFlow}
                stateId={w.waitStateId}
                name={w.waitStateName}
                viewable={viewableFlows.includes(w.waitFlow)}
              />
            )}
            {w.waitRetired && (
              <span className="text-(--color-rust-ink)"> · jubilada</span>
            )}
          </>
        )}
      />

      <WaitList
        title={`Esperan a este flujo… (${connections.awaitedBy.length})`}
        empty={`Ninguna fase de ${noneOf(otherFlows)} espera a una fase de este flujo.`}
        waits={connections.awaitedBy}
        row={(w) => (
          <>
            <PhaseLink
              flow={w.stateFlow}
              stateId={w.stateId}
              name={w.stateName}
              viewable={viewableFlows.includes(w.stateFlow)}
            />{' '}
            {w.viaArrival ? 'espera «Llegó el vehículo» (' : 'espera a '}
            <PhaseButton
              name={w.waitStateName}
              onSelect={() => w.waitStateId && onSelectState(w.waitStateId)}
            />
            {w.viaArrival ? ')' : ''}
          </>
        )}
        footer={
          connections.awaitedBy.length > 0
            ? `Se ven acá y se editan en la pestaña de ${flowsLabel(awaitingFlows)}, con ${editKeys}.`
            : null
        }
      />
    </div>
  )
}

/**
 * «Repuestos» / «USA ni de China»: el complemento de «Ninguna fase de …» (la lista de flujos
 * de la otra punta, que es uno solo salvo en Repuestos).
 */
function noneOf(flows: readonly FlowKind[]): string {
  return distinctFlows(flows)
    .map((flow) => FLOW_LABEL[flow])
    .join(' ni de ')
}

function PhaseButton({
  name,
  onSelect,
}: {
  name: string
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="font-semibold text-(--color-copper-ink) underline"
    >
      «{name}»
    </button>
  )
}

/** Una fase del OTRO flujo: con enlace a su pestaña si quien mira puede verla. */
function PhaseLink({
  flow,
  stateId,
  name,
  viewable,
}: {
  flow: FlowKind
  stateId: string | null
  name: string
  viewable: boolean
}) {
  const text = (
    <>
      «{name}» de {FLOW_LABEL[flow]}
    </>
  )
  return viewable && stateId ? (
    <Link
      href={flowPhaseHref(flow, stateId)}
      className="font-semibold text-(--color-copper-ink) underline"
    >
      {text}
    </Link>
  ) : (
    <span className="font-semibold">{text}</span>
  )
}

function WaitList({
  title,
  empty,
  waits,
  row,
  footer = null,
}: {
  title: string
  empty: string
  waits: readonly FlowWaitLink[]
  row: (w: FlowWaitLink) => React.ReactNode
  footer?: string | null
}) {
  return (
    <div className="mt-3">
      <h4 className="m-0 mb-1 text-[13px] font-semibold text-(--color-ink)">
        {title}
      </h4>
      {waits.length === 0 ? (
        <p className="m-0 text-[12.5px] text-(--color-ink-faint)">{empty}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {waits.map((w) => (
            <li
              key={`${w.requirementId}:${w.waitFlow}`}
              className="flex flex-wrap items-baseline gap-x-1.5 text-[12.5px] leading-relaxed text-(--color-ink-soft)"
            >
              {w.isBlocking ? (
                <Lock
                  size={11}
                  aria-hidden
                  className="flex-none self-center text-(--color-rust-ink)"
                />
              ) : null}
              <span className="min-w-0">{row(w)}</span>
              <span
                className={
                  w.isBlocking
                    ? 'badge badge-rust !text-[10px]'
                    : 'badge !text-[10px]'
                }
              >
                {w.isBlocking ? 'bloquea' : 'solo avisa'}
              </span>
            </li>
          ))}
        </ul>
      )}
      {footer && (
        <p className="m-0 mt-1.5 text-[12px] text-(--color-ink-faint)">
          {footer}
        </p>
      )}
    </div>
  )
}
