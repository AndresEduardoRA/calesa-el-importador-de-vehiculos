'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { TriangleAlert } from 'lucide-react'
import type {
  ConfirmArrivalResult,
  ContainerGroup,
  PartTransition,
  PedidoState,
} from '../../types'
import {
  MoveResultPanel,
  type MoveResultView,
} from '../pedidos/move-result-panel'
import { ContainerCard } from './container-card'

/**
 * La hoja de llegada marítima: un contenedor por tarjeta y, arriba, el resultado
 * de la última confirmación **repuesto por repuesto** (`MoveResultPanel`, el mismo
 * del lote de `/repuestos`: qué se movió y por qué no los demás, con el conflicto
 * PT409 aparte). Dueña de ese resultado; las tarjetas son de cada contenedor.
 *
 * Las notas de los repuestos que no llegaron se informan aparte: un fallo ahí no
 * deshace lo movido.
 */
export function ContainersScreen({
  groups,
  states,
  transitions,
  canAdvance,
  canEdit,
}: {
  groups: ContainerGroup[]
  states: PedidoState[]
  /** Lo que el grafo deja hacer desde las fases de los repuestos de la página: «Marcar llegó» ofrece sólo eso. */
  transitions: PartTransition[]
  canAdvance: boolean
  canEdit: boolean
}) {
  const router = useRouter()
  const [result, setResult] = useState<{
    view: MoveResultView
    raw: ConfirmArrivalResult
  } | null>(null)

  const failedNotes = result?.raw.noteResults?.filter((n) => !n.ok) ?? []
  const writtenNotes = result?.raw.noteResults?.filter((n) => n.ok) ?? []

  return (
    <div className="min-w-0 space-y-4">
      {result && (
        <div className="space-y-2">
          <MoveResultPanel
            result={result.view}
            onClose={() => setResult(null)}
            onReload={() => router.refresh()}
          />
          {writtenNotes.length > 0 && (
            <p
              data-notes-written={writtenNotes.length}
              className="m-0 text-[12.5px] text-(--color-ink-soft)"
            >
              {writtenNotes.length === 1
                ? 'Se dejó 1 nota en un repuesto que no llegó.'
                : `Se dejaron ${writtenNotes.length} notas en repuestos que no llegaron.`}
            </p>
          )}
          {failedNotes.length > 0 && (
            <p
              role="alert"
              className="m-0 flex items-start gap-2 rounded-lg border border-(--color-rust)/40 bg-(--color-rust)/10 px-3 py-2 text-[12.5px] text-(--color-rust-ink)"
            >
              <TriangleAlert
                size={14}
                className="mt-0.5 shrink-0"
                aria-hidden
              />
              <span>
                No se pudo guardar {failedNotes.length} nota(s) de repuestos que
                no llegaron: {failedNotes[0]?.error}
              </span>
            </p>
          )}
        </div>
      )}

      {groups.map((group) => (
        <ContainerCard
          key={group.container}
          group={group}
          states={states}
          transitions={transitions}
          canAdvance={canAdvance}
          canEdit={canEdit}
          onResult={(view, raw) => {
            setResult({ view, raw })
            router.refresh()
          }}
        />
      ))}
    </div>
  )
}
