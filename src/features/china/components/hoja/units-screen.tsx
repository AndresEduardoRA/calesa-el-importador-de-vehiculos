'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { moveChinaUnitsToState } from '../../actions/unit-actions'
import { describeSummary, summarizeMove } from '../../lib/batch-move'
import { describeOrdinal } from '../../lib/unit-ordinal'
import type { ChinaState, ChinaUnitRow } from '../../types'
import { BatchMoveBar } from './batch-move-bar'
import { MoveResultPanel, type MoveResultView } from './move-result-panel'
import { UnitsSheet } from './units-sheet'

/**
 * La hoja de unidades con su selección: dueña del estado (qué unidades están seleccionadas, destino
 * y nota del lote, y el resultado del último movimiento); la tabla y las barras son presentacionales.
 *
 * **Sin `china.unit.advance` no hay selección** (`canAdvance`): la hoja se dibuja sin checkboxes ni
 * barra, y la action vuelve a pedir la clave. Es fidelidad de UI; el límite real son las RPC.
 *
 * **Movimiento por lote**: se manda, para cada unidad, la fase en la que la persona la vio
 * (`expectedStateIds`). Si alguien la movió mientras tanto, la base lo reporta como conflicto (PT409)
 * en vez de moverla otra vez. Tras mover se refresca la hoja; las que se movieron salen de la
 * selección y las que no se quedan seleccionadas para reintentar.
 */
export function UnitsScreen({
  units,
  states,
  canAdvance,
}: {
  units: ChinaUnitRow[]
  states: ChinaState[]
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
  const unitsById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units])

  // Sólo cuentan las seleccionadas que la hoja todavía muestra (otra página u otro filtro las
  // dejaron atrás).
  const selected = useMemo(
    () => new Set([...selectedIds].filter((id) => unitsById.has(id))),
    [selectedIds, unitsById],
  )

  function toggleUnits(ids: string[], checked: boolean) {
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
    const expectedStateIds = ids.map((id) => unitsById.get(id)?.stateId ?? '')

    startTransition(async () => {
      const res = await moveChinaUnitsToState({
        unitIds: ids,
        toStateId,
        note: note.trim() || null,
        expectedStateIds,
      })
      if ('error' in res) {
        toast.error(res.error)
        return
      }

      const rows = res.outcomes.map((outcome) => {
        const unit = unitsById.get(outcome.unitId)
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
      })
      setResult({ toStateName: target.name, rows })

      const summary = summarizeMove(res.outcomes)
      if (summary.failed === 0) {
        toast.success(describeSummary(summary))
      } else {
        toast.warning(describeSummary(summary))
      }

      // Las que se movieron salen de la selección; las que no, quedan para reintentar. La nota
      // sólo se limpia si todo salió bien.
      const movedIds = new Set(
        res.outcomes.filter((o) => o.ok).map((o) => o.unitId),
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

      <UnitsSheet
        units={units}
        states={states}
        selectable={canAdvance}
        selected={selected}
        onToggleUnit={(id) => toggleUnits([id], !selected.has(id))}
        onToggleAll={toggleUnits}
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
