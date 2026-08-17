'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type { LeadsView } from '@/features/leads/types'

const VIEW_OPTIONS = [
  { value: 'lista', label: 'Lista' },
  { value: 'oportunidades', label: 'Oportunidades' },
]

/**
 * Conmutador entre las dos vistas de /leads. La vista vive en la URL
 * (`?vista=`) y no en estado local: es lo que le permite convivir con el
 * `FilterShell` de la página sin que se pisen — ambos escriben en la misma URL
 * y el Server Component decide qué renderizar.
 *
 * El filtro se preserva al cambiar de vista: las dos leen el mismo esquema, así
 * que arrastrarlo es lo esperable (y hace que la URL siga siendo compartible).
 * Solo se borra `page`: la lista pagina de a 20 y el tablero no pagina, así que
 * el número de página no significa nada del otro lado.
 */
export function LeadsViewTabs({ vista }: { vista: LeadsView }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  function setVista(value: string) {
    const next = new URLSearchParams(params.toString())
    next.set('vista', value)
    next.delete('page')
    router.push(`${pathname}?${next.toString()}`)
  }

  return (
    <SegmentedControl
      ariaLabel="Vista de leads"
      options={VIEW_OPTIONS}
      value={vista}
      onChange={setVista}
      size="sm"
    />
  )
}
