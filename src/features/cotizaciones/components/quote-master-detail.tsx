'use client'

import { ChevronLeft } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { useIsDesktop } from '@/hooks/use-media-query'

/**
 * Maestro-detalle para la columna derecha del cotizador.
 *
 * - **Desktop (`xl`+)**: el detalle es un `Drawer` lateral (portal), sobre la
 *   lista.
 * - **Mobile**: la columna derecha ya vive dentro de un `Drawer`, así que el
 *   detalle **reemplaza** la lista in-place con un botón "Volver". No se anida
 *   otro drawer (rompería foco / scroll-lock / cierre con Esc).
 *
 * El estado del detalle es local de cada copia de la columna (la copia oculta
 * nunca recibe clics), y el portal del drawer solo se monta en desktop, así que
 * nunca hay dos detalles a la vez.
 */
export function QuoteMasterDetail({
  list,
  detail,
  detailTitle,
  detailFooter,
  onBack,
}: {
  list: React.ReactNode
  detail: React.ReactNode | null
  detailTitle: string
  detailFooter?: React.ReactNode
  onBack: () => void
}) {
  const isDesktop = useIsDesktop()

  if (isDesktop) {
    return (
      <>
        {list}
        <Drawer
          open={detail != null}
          onClose={onBack}
          title={detailTitle}
          side="right"
          size="lg"
          footer={detailFooter}
        >
          {detail}
        </Drawer>
      </>
    )
  }

  if (detail != null) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="btn btn-ghost btn-sm gap-1 self-start"
        >
          <ChevronLeft size={15} /> Volver
        </button>
        {detail}
        {detailFooter}
      </div>
    )
  }

  return <>{list}</>
}
