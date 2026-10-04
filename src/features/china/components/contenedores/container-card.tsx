'use client'

import { useId, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { Anchor, Check, Loader2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { StatePill } from '@/components/ui/ui'
import { boliviaToday, fmtDate } from '@/lib/dates'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import { confirmChinaContainerArrival } from '../../actions/container-actions'
import { describeSummary, summarizeMove } from '../../lib/batch-move'
import {
  arrivalNote,
  buildContainerPlan,
  canConfirmArrival,
  describePlan,
  describeRange,
} from '../../lib/containers'
import { describeOrdinal } from '../../lib/unit-ordinal'
import type { ChinaState, ContainerGroup } from '../../types'
import type { MoveResultView } from '../hoja/move-result-panel'
import { ContainerTransportModal } from './container-transport-modal'

const HEAD_CELL =
  'px-2.5 py-2 text-left text-[10.5px] font-medium tracking-[0.08em] whitespace-nowrap uppercase'

/**
 * Un contenedor de la hoja: su número, cuántas unidades trae, su salida y su llegada estimada, y las
 * unidades con su cliente y su fase.
 *
 * **«Marcar llegó»** (sólo con `china.unit.advance`) abre el panel de llegada: todas las unidades
 * vienen marcadas; **se desmarcan las que no llegaron** (quedan donde están) y se elige **la fase** a
 * la que pasan las demás. La nota de cada historial («Llegó en contenedor X, <fecha>») se propone y se
 * edita antes de confirmar. Confirmar mueve por lote (`change_china_units_state`) y el resultado se
 * informa **unidad por unidad**, con el motivo de la base de cada una que no se movió.
 *
 * **«Editar transporte»** (con `china.unit.write` y `china.unit.read`) abre el modal que cambia
 * naviera, puertos, referencia y fechas de **todas las unidades en curso** del contenedor, se vean o
 * no en la hoja (un filtro de fase muestra menos de lo que se escribe, y la tarjeta lo dice).
 */
export function ContainerCard({
  group,
  states,
  canAdvance,
  canEdit,
  offer,
  onResult,
}: {
  group: ContainerGroup
  states: ChinaState[]
  canAdvance: boolean
  canEdit: boolean
  offer: FlowTransportOptions | null
  onResult: (result: MoveResultView) => void
}) {
  const returnTo = useCurrentReturnTo()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [pending, startTransition] = useTransition()
  const [toStateId, setToStateId] = useState('')
  const [note, setNote] = useState('')
  const [arrived, setArrived] = useState<Record<string, boolean>>({})
  const stateId = useId()
  const noteId = useId()

  const stateById = useMemo(
    () => new Map(states.map((s) => [s.id, s])),
    [states],
  )
  const destinations = states.filter((s) => s.isActive)
  const eta = describeRange(group.firstEta, group.lastEta)
  const departed = describeRange(group.firstDeparted, group.lastDeparted)

  const plan = buildContainerPlan(
    group.units.map((u) => ({
      unitId: u.id,
      stateId: u.stateId,
      arrived: arrived[u.id] ?? true,
    })),
  )
  const hiddenEditable = Math.max(
    group.editableCount - editableShown(group, stateById),
    0,
  )

  function openPanel() {
    setArrived({})
    setToStateId('')
    setNote(arrivalNote(group.container, boliviaToday()))
    setOpen(true)
  }

  function confirm() {
    const target = stateById.get(toStateId)
    if (!target || !canConfirmArrival(plan, toStateId)) {
      return
    }
    startTransition(async () => {
      const res = await confirmChinaContainerArrival({
        toStateId,
        note: note.trim() || null,
        move: plan.move,
      })
      if ('error' in res) {
        toast.error(res.error)
        return
      }
      const byId = new Map(group.units.map((u) => [u.id, u]))
      onResult({
        toStateName: target.name,
        rows: res.outcomes.map((outcome) => {
          const unit = byId.get(outcome.unitId)
          return {
            outcome,
            label: unit
              ? `${unit.modelLabel}${
                  unit.ordinal && unit.ordinal.total > 1
                    ? ` · ${describeOrdinal(unit.ordinal)}`
                    : ''
                }`
              : 'Unidad',
            clientName: unit?.clientName ?? '',
          }
        }),
      })
      const summary = summarizeMove(res.outcomes)
      if (summary.failed === 0) {
        toast.success(describeSummary(summary))
        setOpen(false)
      } else {
        toast.warning(describeSummary(summary))
      }
    })
  }

  return (
    <section
      data-container={group.container}
      aria-label={`Contenedor ${group.container}`}
      className="card min-w-0 p-0"
    >
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-(--color-line) bg-(--color-paper-soft) px-3 py-2.5">
        <h2 className="m-0 flex items-center gap-2 font-mono text-[14px] font-semibold text-(--color-ink)">
          <Anchor size={14} aria-hidden className="text-(--color-ink-faint)" />
          {group.container}
        </h2>
        <span className="tabular text-[12px] text-(--color-ink-soft)">
          {group.units.length === 1
            ? '1 unidad'
            : `${group.units.length} unidades`}
        </span>
        {group.partCount != null && group.partCount > 0 && (
          <span
            data-part-count={group.partCount}
            className="tabular text-[12px] text-(--color-ink-soft)"
            title="Repuestos en curso que viajan con las unidades de este contenedor (usan su transporte)"
          >
            {group.partCount === 1
              ? '1 repuesto viaja'
              : `${group.partCount} repuestos viajan`}
          </span>
        )}
        <span className="tabular text-[12px] text-(--color-ink-soft)">
          Salida:{' '}
          {departed ?? <span className="text-(--color-ink-faint)">—</span>}
        </span>
        <span data-eta className="tabular text-[12px] text-(--color-ink-soft)">
          Llegada estimada:{' '}
          {eta ?? <span className="text-(--color-ink-faint)">—</span>}
        </span>
        <span className="flex-1" />
        {canEdit && group.editableCount > 0 && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="btn btn-ghost btn-sm"
          >
            <Pencil size={13} aria-hidden /> Editar transporte
          </button>
        )}
        {canAdvance && !open && (
          <button
            type="button"
            onClick={openPanel}
            disabled={group.units.length === 0}
            className="btn btn-copper btn-sm"
          >
            <Check size={13} aria-hidden /> Marcar llegó
          </button>
        )}
      </header>

      {hiddenEditable > 0 && (
        <p
          data-hidden-editable={hiddenEditable}
          className="m-0 border-b border-(--color-line) px-3 py-1.5 text-[12px] text-(--color-ink-faint)"
        >
          Editar el transporte cambia las {group.editableCount} unidades en
          curso de este contenedor, también{' '}
          {hiddenEditable === 1 ? 'la que' : `las ${hiddenEditable} que`} el
          filtro de fase no muestra.
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-(--color-line) text-(--color-ink-faint)">
              {open && (
                <th scope="col" className={`${HEAD_CELL} relative w-10`}>
                  <span className="sr-only">Llegó</span>
                </th>
              )}
              <th scope="col" className={`${HEAD_CELL} min-w-44`}>
                Unidad
              </th>
              <th scope="col" className={`${HEAD_CELL} min-w-36`}>
                Cliente
              </th>
              <th scope="col" className={HEAD_CELL}>
                Fase
              </th>
              <th scope="col" className={HEAD_CELL}>
                Naviera
              </th>
              <th scope="col" className={HEAD_CELL}>
                Llegada estimada
              </th>
            </tr>
          </thead>
          <tbody>
            {group.units.map((unit) => {
              const isArrived = arrived[unit.id] ?? true
              const state = stateById.get(unit.stateId)
              return (
                <tr
                  key={unit.id}
                  data-container-unit={unit.id}
                  data-arrived={open ? isArrived : undefined}
                  className="border-b border-(--color-line)/60 align-top"
                >
                  {open && (
                    <td className="px-2.5 py-2">
                      <input
                        type="checkbox"
                        checked={isArrived}
                        onChange={(e) =>
                          setArrived((prev) => ({
                            ...prev,
                            [unit.id]: e.target.checked,
                          }))
                        }
                        disabled={pending}
                        aria-label={`Llegó: ${unit.modelLabel} de ${unit.clientName}`}
                        className="h-3.5 w-3.5 accent-(--color-copper)"
                      />
                    </td>
                  )}
                  <td className="px-2.5 py-2">
                    <Link
                      href={withReturnTo(
                        `/china/unidades/${unit.id}`,
                        returnTo,
                      )}
                      className="font-medium text-(--color-ink) underline-offset-2 hover:text-(--color-copper) hover:underline"
                    >
                      {unit.modelLabel}
                    </Link>
                    {unit.ordinal && unit.ordinal.total > 1 && (
                      <span className="block text-[11.5px] whitespace-nowrap text-(--color-ink-faint)">
                        {describeOrdinal(unit.ordinal)}
                      </span>
                    )}
                    {unit.vin && (
                      <span className="tabular block text-[11.5px] text-(--color-ink-faint)">
                        VIN {unit.vin}
                      </span>
                    )}
                  </td>
                  <td className="px-2.5 py-2">{unit.clientName}</td>
                  <td className="px-2.5 py-2 whitespace-nowrap">
                    <StatePill
                      name={state?.name ?? null}
                      color={state?.color}
                    />
                  </td>
                  <td className="px-2.5 py-2">
                    {unit.transport.carrierName ?? '—'}
                  </td>
                  <td className="tabular px-2.5 py-2 whitespace-nowrap">
                    {fmtDate(unit.transport.eta)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {open && (
        <form
          aria-label={`Confirmar la llegada del contenedor ${group.container}`}
          className="space-y-3 border-t border-(--color-line) bg-(--color-paper-soft) px-3 py-3"
          onSubmit={(e) => {
            e.preventDefault()
            confirm()
          }}
        >
          <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
            <div>
              <label
                htmlFor={stateId}
                className="mb-1 block text-[12px] text-(--color-ink-soft)"
              >
                Pasan a la fase *
              </label>
              <select
                id={stateId}
                value={toStateId}
                onChange={(e) => setToStateId(e.target.value)}
                disabled={pending}
                className="select h-9 w-full"
              >
                <option value="">Elegí la fase…</option>
                {destinations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor={noteId}
                className="mb-1 block text-[12px] text-(--color-ink-soft)"
              >
                Nota para el historial de cada unidad que llegó
              </label>
              <input
                id={noteId}
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={1000}
                disabled={pending}
                className="input h-9 w-full"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <p
              data-plan
              className="m-0 min-w-0 flex-1 text-[12.5px] text-(--color-ink-soft)"
            >
              {describePlan(plan)} Desmarcá las que no llegaron: quedan donde
              están.
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={pending}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending || !canConfirmArrival(plan, toStateId)}
              className="btn btn-copper btn-sm"
            >
              {pending && <Loader2 size={13} className="animate-spin" />}
              Confirmar llegada
            </button>
          </div>
        </form>
      )}

      {canEdit && (
        <ContainerTransportModal
          open={editing}
          onClose={() => setEditing(false)}
          group={group}
          offer={offer}
        />
      )}
    </section>
  )
}

/** Cuántas de las unidades que se ven son «en curso» (no están en una fase final). */
function editableShown(
  group: ContainerGroup,
  stateById: ReadonlyMap<string, ChinaState>,
): number {
  return group.units.filter((u) => stateById.get(u.stateId)?.isFinal === false)
    .length
}
