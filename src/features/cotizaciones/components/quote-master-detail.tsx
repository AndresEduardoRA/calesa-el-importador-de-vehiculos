'use client'

import { ChevronLeft } from 'lucide-react'

/**
 * Maestro-detalle para contenido dentro de un modal del cotizador (vehículo,
 * cliente, catálogo). El detalle siempre reemplaza la lista in-place con un
 * botón "Volver" — nunca un `Drawer` anidado (rompería foco / scroll-lock /
 * cierre con Esc del modal que lo contiene).
 */
export function QuoteMasterDetail({
  list,
  detail,
  detailFooter,
  onBack,
}: {
  list: React.ReactNode
  detail: React.ReactNode | null
  detailFooter?: React.ReactNode
  onBack: () => void
}) {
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
