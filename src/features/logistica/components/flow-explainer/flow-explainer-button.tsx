'use client'

import { useEffect, useState } from 'react'
import { Info, Loader2 } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import {
  EMPTY_FLOW_EXPLAINER_DATA,
  fetchFlowExplainerData,
  type FlowExplainerData,
} from '../../queries/flow-explainer.client'
import type { LogisticsNavBadges } from '../../queries/nav-badges'
import { FlowExplainerContent } from './flow-explainer-content'

/**
 * El botón de info del header de `(logistica)`: abre un drawer que explica
 * el flujo completo, de subasta a entrega. Contenido de
 * `docs/DECISIONES.md` › «Logística y documentos».
 *
 * **El costo se paga al abrir, no en el layout.** `fetchFlowExplainerData`
 * corre recién en este `useEffect`, cuando `open` pasa a `true` por primera
 * vez — el layout server-side no lo pide para nadie que no abra el drawer.
 * `loaded` vive acá, no dentro del `Drawer`: así el catálogo ya cargado
 * sobrevive a cerrar y reabrir sin otro round-trip, aunque el propio `Drawer`
 * desmonte sus hijos 300ms después de cerrarse (animación de salida).
 */
export function FlowExplainerButton({
  badges,
  scoped,
}: {
  badges: LogisticsNavBadges
  /** Sin `logistics.read.all`: las cifras son las de los vehículos propios. */
  scoped: boolean
}) {
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [data, setData] = useState<FlowExplainerData>(EMPTY_FLOW_EXPLAINER_DATA)

  useEffect(() => {
    if (!open || loaded) {
      return
    }
    let canceled = false
    fetchFlowExplainerData(scoped).then((res) => {
      if (!canceled) {
        setData(res)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [open, loaded, scoped])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Cómo funciona la logística"
        title="Cómo funciona la logística"
        className="flex h-9 w-9 items-center justify-center rounded-lg text-(--color-ink-soft) transition-colors hover:bg-(--color-surface-2) hover:text-(--color-ink)"
      >
        <Info size={18} />
      </button>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Cómo funciona la logística"
        side="right"
        size="2xl"
      >
        {loaded ? (
          <FlowExplainerContent data={data} badges={badges} />
        ) : (
          <div className="flex justify-center py-10">
            <Loader2
              size={18}
              className="animate-spin text-(--color-ink-faint)"
            />
          </div>
        )}
      </Drawer>
    </>
  )
}
