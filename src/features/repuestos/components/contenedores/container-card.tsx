'use client'

import { useId, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { Anchor, Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { StatePill } from '@/components/ui/ui'
import { boliviaToday, fmtDate } from '@/lib/dates'
import { toastError } from '@/lib/toast-error'
import { confirmContainerArrival } from '../../actions/container-actions'
import { describeSummary, summarizeMove } from '../../lib/batch-move'
import {
  NO_ARRIVAL_DESTINATIONS,
  arrivalDestinations,
  arrivalNote,
  buildContainerPlan,
  canConfirmArrival,
  describePlan,
  describeRange,
  type ContainerPlanItem,
} from '../../lib/containers'
import type {
  ConfirmArrivalResult,
  ContainerGroup,
  PartTransition,
  PedidoState,
} from '../../types'
import type { MoveResultView } from '../pedidos/move-result-panel'

const HEAD_CELL =
  'px-2.5 py-2 text-left text-[10.5px] font-medium tracking-[0.08em] whitespace-nowrap uppercase'

interface ItemDraft {
  arrived: boolean
  absentNote: string
}

/**
 * Un contenedor de la hoja de llegada marítima: su número, cuántos repuestos trae,
 * su salida y su llegada estimada, y los repuestos con su proyecto y su fase.
 *
 * **«Marcar llegó»** (sólo con `parts.item.advance`) abre el panel de llegada:
 * todos los repuestos vienen marcados; **se desmarcan los que no llegaron** (con su
 * propia nota si se quiere, «no venía») y se elige **la fase** a la que pasan los
 * que sí. **El selector ofrece sólo las fases a las que el grafo del flujo deja ir desde las
 * fases en las que están los repuestos marcados** (la unión; `arrivalDestinations`), y se
 * recalcula al marcar o desmarcar: si ninguna es alcanzable lo dice y no deja confirmar.
 * La nota de cada historial («Llegó en contenedor X, <fecha>») se propone y
 * se edita antes de confirmar. Confirmar mueve por lote
 * (`change_part_items_state`) y el resultado se informa **ítem por ítem**, con los
 * motivos y el conflicto PT409, igual que el lote de `/repuestos`.
 *
 * Los que no llegaron **quedan donde están**. Un contenedor con un solo repuesto
 * desmarcado y todo lo demás marcado es el caso de uso.
 */
export function ContainerCard({
  group,
  states,
  transitions,
  canAdvance,
  canEdit,
  onResult,
}: {
  group: ContainerGroup
  states: PedidoState[]
  /** Lo que el grafo deja hacer desde las fases de los repuestos de la página. */
  transitions: PartTransition[]
  canAdvance: boolean
  /** `parts.project.write`: las notas de los que no llegaron. */
  canEdit: boolean
  onResult: (result: MoveResultView, raw: ConfirmArrivalResult) => void
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [toStateId, setToStateId] = useState('')
  const [note, setNote] = useState('')
  const [drafts, setDrafts] = useState<Record<string, ItemDraft>>({})
  const stateId = useId()
  const noteId = useId()
  const noDestinationsId = useId()

  const eta = describeRange(group.firstEta, group.lastEta)
  const departed = describeRange(group.firstDeparted, group.lastDeparted)

  const planItems: ContainerPlanItem[] = useMemo(
    () =>
      group.items.map((item) => ({
        itemId: item.id,
        stateId: item.stateId,
        arrived: drafts[item.id]?.arrived ?? true,
        absentNote: drafts[item.id]?.absentNote ?? '',
      })),
    [group.items, drafts],
  )
  const plan = buildContainerPlan(planItems)

  // Sólo las fases a las que el grafo deja ir desde las de los repuestos MARCADOS: la unión, y activas.
  // Se recalcula al marcar o desmarcar; la fase ya elegida que dejó de ser alcanzable no cuenta.
  const hasArriving = plan.move.length > 0
  const destinations = arrivalDestinations(
    states,
    plan.move.map((m) => m.expectedStateId),
    transitions,
  )
  const noDestinations = hasArriving && destinations.length === 0
  const targetId = destinations.some((s) => s.id === toStateId) ? toStateId : ''

  function openPanel() {
    setDrafts({})
    setToStateId('')
    setNote(arrivalNote(group.container, boliviaToday()))
    setOpen(true)
  }

  function patch(itemId: string, p: Partial<ItemDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [itemId]: {
        arrived: prev[itemId]?.arrived ?? true,
        absentNote: prev[itemId]?.absentNote ?? '',
        ...p,
      },
    }))
  }

  function confirm() {
    const target = destinations.find((s) => s.id === targetId)
    if (!target || !canConfirmArrival(plan, targetId)) {
      return
    }
    startTransition(async () => {
      const res = await confirmContainerArrival({
        toStateId: targetId,
        note: note.trim() || null,
        move: plan.move,
        notes: canEdit ? plan.notes : [],
      })
      if (res.error || !res.outcomes) {
        toastError(res.error ?? 'No se pudo confirmar la llegada.')
        return
      }
      const byId = new Map(group.items.map((i) => [i.id, i]))
      onResult(
        {
          toStateName: target.name,
          rows: res.outcomes.map((outcome) => ({
            outcome,
            description: byId.get(outcome.itemId)?.description ?? 'Repuesto',
            vehicleLabel: byId.get(outcome.itemId)?.projectLabel ?? '',
          })),
        },
        res,
      )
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
          {group.items.length === 1
            ? '1 repuesto'
            : `${group.items.length} repuestos`}
        </span>
        <span className="tabular text-[12px] text-(--color-ink-soft)">
          Salida:{' '}
          {departed ?? <span className="text-(--color-ink-faint)">—</span>}
        </span>
        <span data-eta className="tabular text-[12px] text-(--color-ink-soft)">
          Llegada estimada:{' '}
          {eta ?? <span className="text-(--color-ink-faint)">—</span>}
        </span>
        <span className="flex-1" />
        {canAdvance && !open && (
          <button
            type="button"
            onClick={openPanel}
            disabled={group.items.length === 0}
            className="btn btn-copper btn-sm"
          >
            <Check size={13} aria-hidden /> Marcar llegó
          </button>
        )}
      </header>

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
                Repuesto
              </th>
              <th scope="col" className={`${HEAD_CELL} min-w-44`}>
                Proyecto
              </th>
              <th scope="col" className={HEAD_CELL}>
                Fase
              </th>
              <th scope="col" className={HEAD_CELL}>
                Llegada estimada
              </th>
            </tr>
          </thead>
          <tbody>
            {group.items.map((item) => {
              const draft = drafts[item.id]
              const arrived = draft?.arrived ?? true
              return (
                <tr
                  key={item.id}
                  data-container-item={item.id}
                  data-arrived={open ? arrived : undefined}
                  className="border-b border-(--color-line)/60 align-top"
                >
                  {open && (
                    <td className="px-2.5 py-2">
                      <input
                        type="checkbox"
                        checked={arrived}
                        onChange={(e) =>
                          patch(item.id, { arrived: e.target.checked })
                        }
                        disabled={pending}
                        aria-label={`Llegó: ${item.description}`}
                        className="h-3.5 w-3.5 accent-(--color-copper)"
                      />
                    </td>
                  )}
                  <td className="px-2.5 py-2">
                    <Link
                      href={`/repuestos/proyectos/${item.projectId}?item=${item.id}`}
                      className="font-medium text-(--color-ink) underline-offset-2 hover:text-(--color-copper) hover:underline"
                    >
                      {item.description}
                    </Link>
                    {item.surplus && (
                      <span className="badge ml-1.5" title="Está en stock">
                        Stock
                      </span>
                    )}
                    {open && !arrived && (
                      <input
                        type="text"
                        value={draft?.absentNote ?? ''}
                        onChange={(e) =>
                          patch(item.id, { absentNote: e.target.value })
                        }
                        maxLength={1000}
                        disabled={pending || !canEdit}
                        placeholder={
                          canEdit
                            ? 'Nota de este repuesto (opcional): «no venía»…'
                            : 'Sin permiso para dejar notas'
                        }
                        aria-label={`Nota de ${item.description}`}
                        className="input mt-1.5 h-8 w-full text-[12.5px]"
                      />
                    )}
                  </td>
                  <td className="px-2.5 py-2">
                    <Link
                      href={`/repuestos/proyectos/${item.projectId}`}
                      className="text-(--color-ink) underline-offset-2 hover:text-(--color-copper) hover:underline"
                    >
                      {item.projectLabel}
                    </Link>
                    <div className="text-[12px] text-(--color-ink-faint)">
                      Cliente: {item.clientName}
                    </div>
                  </td>
                  <td className="px-2.5 py-2 whitespace-nowrap">
                    <StatePill name={item.stateName} color={item.stateColor} />
                  </td>
                  <td className="tabular px-2.5 py-2 whitespace-nowrap">
                    {item.eta ? (
                      fmtDate(item.eta)
                    ) : (
                      <span className="text-(--color-ink-faint)">—</span>
                    )}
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
                value={targetId}
                onChange={(e) => setToStateId(e.target.value)}
                disabled={pending || !hasArriving || noDestinations}
                aria-describedby={noDestinations ? noDestinationsId : undefined}
                className="select h-9 w-full"
              >
                <option value="">
                  {noDestinations
                    ? 'Ninguna fase disponible'
                    : 'Elegí la fase…'}
                </option>
                {destinations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {noDestinations && (
                <p
                  id={noDestinationsId}
                  role="status"
                  data-no-destinations
                  className="m-0 mt-1 text-[12px] leading-snug text-(--color-rust-ink)"
                >
                  {NO_ARRIVAL_DESTINATIONS}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor={noteId}
                className="mb-1 block text-[12px] text-(--color-ink-soft)"
              >
                Nota para el historial de cada repuesto que llegó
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
              {describePlan(plan)} Desmarcá los que no llegaron: quedan donde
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
              disabled={pending || !canConfirmArrival(plan, targetId)}
              className="btn btn-copper btn-sm"
            >
              {pending && <Loader2 size={13} className="animate-spin" />}
              Confirmar llegada
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
