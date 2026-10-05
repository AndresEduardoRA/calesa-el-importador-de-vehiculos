'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import type { ChinaState, ChinaTransition, ContainerGroup } from '../../types'
import { MoveResultPanel, type MoveResultView } from '../hoja/move-result-panel'
import { ContainerCard } from './container-card'

/**
 * La hoja de contenedores: un contenedor por tarjeta y, arriba, el resultado de la última
 * confirmación de «Marcar llegó» **unidad por unidad** (`MoveResultPanel`, el mismo del lote de
 * `/china`: qué se movió y por qué no las demás, con el conflicto PT409 aparte). Dueña de ese
 * resultado; las tarjetas son de cada contenedor.
 */
export function ContainersScreen({
  groups,
  states,
  transitions,
  canAdvance,
  canEdit,
  offer,
}: {
  groups: ContainerGroup[]
  states: ChinaState[]
  /** El grafo de fases: «Marcar llegó» ofrece sólo los destinos que deja. */
  transitions: ChinaTransition[]
  /** `china.unit.advance`: «Marcar llegó». */
  canAdvance: boolean
  /** `china.unit.write` y `china.unit.read`: «Editar transporte». */
  canEdit: boolean
  /** La oferta de transporte de China para los selectores del modal; `null` sin permiso de editar. */
  offer: FlowTransportOptions | null
}) {
  const router = useRouter()
  const [result, setResult] = useState<MoveResultView | null>(null)

  return (
    <div className="min-w-0 space-y-4">
      {result && (
        <MoveResultPanel
          result={result}
          onClose={() => setResult(null)}
          onReload={() => router.refresh()}
        />
      )}

      {groups.map((group) => (
        <ContainerCard
          key={group.container.toLowerCase()}
          group={group}
          states={states}
          transitions={transitions}
          canAdvance={canAdvance}
          canEdit={canEdit}
          offer={offer}
          onResult={(view) => {
            setResult(view)
            router.refresh()
          }}
        />
      ))}
    </div>
  )
}
