'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { moveItemsToState } from '../../actions/item-actions'
import { describeSummary, summarizeMove } from '../../lib/batch-move'
import type { PedidoGroup, PedidoState } from '../../types'
import { BatchMoveBar } from './batch-move-bar'
import { MoveResultPanel, type MoveResultView } from './move-result-panel'
import { PedidosSheet } from './pedidos-sheet'

/**
 * La hoja de pedidos con su selección: dueña del estado (qué repuestos están
 * seleccionados, destino y nota del lote, y el resultado del último movimiento);
 * la tabla y las barras son presentacionales.
 *
 * **Sin `parts.item.advance` no hay selección** (`canAdvance`): la hoja se dibuja
 * sin checkboxes ni barra, y la action vuelve a pedir la clave. Es fidelidad de
 * UI; el límite real son las RPC.
 *
 * **Movimiento por lote**: se manda, para cada repuesto, la fase en la que la
 * persona lo vio (`expectedStateIds`). Si alguien lo movió mientras tanto, la
 * base lo reporta como conflicto (PT409) en vez de moverlo otra vez. Tras mover
 * se refresca la hoja; los que se movieron salen de la selección y los que no
 * se quedan seleccionados para reintentar.
 */
export function PedidosScreen({
  groups,
  states,
  canAdvance,
}: {
  groups: PedidoGroup[]
  states: PedidoState[]
  canAdvance: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const [toStateId, setToStateId] = useState('')
  const [note, setNote] = useState('')
  const [result, setResult] = useState<MoveResultView | null>(null)

  // Lo que la hoja muestra ahora: sale de las props, no de un estado paralelo.
  const itemsById = useMemo(() => {
    const map = new Map<
      string,
      { stateId: string; description: string; vehicleLabel: string }
    >()
    for (const g of groups) {
      for (const i of g.items) {
        map.set(i.id, {
          stateId: i.stateId,
          description: i.description,
          vehicleLabel: g.vehicle.label,
        })
      }
    }
    return map
  }, [groups])

  // Sólo cuentan los seleccionados que la hoja todavía muestra (otra página u
  // otro filtro los dejaron atrás).
  const selected = useMemo(
    () => new Set([...selectedIds].filter((id) => itemsById.has(id))),
    [selectedIds, itemsById],
  )

  function toggleItems(ids: string[], checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (checked) {
          next.add(id)
        } else {
          next.delete(id)
        }
      }
      return next
    })
  }

  function handleMove() {
    const ids = [...selected]
    const target = states.find((s) => s.id === toStateId)
    if (ids.length === 0 || !target) {
      return
    }
    const expectedStateIds = ids.map((id) => itemsById.get(id)?.stateId ?? '')

    startTransition(async () => {
      const res = await moveItemsToState({
        itemIds: ids,
        toStateId,
        note: note.trim() || null,
        expectedStateIds,
      })
      if (res.error || !res.outcomes) {
        toast.error(res.error ?? 'No se pudo mover los repuestos.')
        return
      }

      const rows = res.outcomes.map((outcome) => ({
        outcome,
        description: itemsById.get(outcome.itemId)?.description ?? 'Repuesto',
        vehicleLabel: itemsById.get(outcome.itemId)?.vehicleLabel ?? '',
      }))
      setResult({ toStateName: target.name, rows })

      const summary = summarizeMove(res.outcomes)
      if (summary.failed === 0) {
        toast.success(describeSummary(summary))
      } else {
        toast.warning(describeSummary(summary))
      }

      // Los que se movieron salen de la selección; los que no, quedan para
      // reintentar. La nota sólo se limpia si todo salió bien.
      const movedIds = new Set(
        res.outcomes.filter((o) => o.ok).map((o) => o.itemId),
      )
      setSelectedIds(
        (prev) => new Set([...prev].filter((id) => !movedIds.has(id))),
      )
      if (summary.failed === 0) {
        setNote('')
      }
      router.refresh()
    })
  }

  return (
    <div className="min-w-0 space-y-4">
      {result && (
        <MoveResultPanel
          result={result}
          onClose={() => setResult(null)}
          onReload={() => router.refresh()}
        />
      )}

      <PedidosSheet
        groups={groups}
        selectable={canAdvance}
        selected={selected}
        onToggleItem={(id) => toggleItems([id], !selected.has(id))}
        onToggleItems={toggleItems}
        onClearSelection={() => setSelectedIds(new Set())}
      />

      {canAdvance && selected.size > 0 && (
        <BatchMoveBar
          count={selected.size}
          states={states}
          toStateId={toStateId}
          note={note}
          pending={pending}
          onToStateChange={setToStateId}
          onNoteChange={setNote}
          onMove={handleMove}
          onClear={() => setSelectedIds(new Set())}
        />
      )}
    </div>
  )
}
