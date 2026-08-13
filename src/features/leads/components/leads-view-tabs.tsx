'use client'

import { useRouter } from 'next/navigation'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { OPPORTUNITIES_PATH } from '@/features/oportunidades/lib/routes'
import type { LeadsView } from '@/features/leads/types'

const VIEW_OPTIONS = [
  { value: 'lista', label: 'Lista' },
  { value: 'oportunidades', label: 'Oportunidades' },
]

/**
 * Conmutador entre las dos vistas de /leads. La vista vive en la URL
 * (`?vista=`) y no en estado local: ambas vistas se renderizan en el servidor
 * y leen sus propios searchParams (filtros y paginación en la lista,
 * `?pipeline=` en el embudo).
 *
 * Cambiar de vista descarta el resto de los params a propósito: los de una
 * vista no significan nada en la otra.
 */
export function LeadsViewTabs({ vista }: { vista: LeadsView }) {
  const router = useRouter()

  return (
    <SegmentedControl
      ariaLabel="Vista de leads"
      options={VIEW_OPTIONS}
      value={vista}
      onChange={(v) =>
        router.push(v === 'oportunidades' ? OPPORTUNITIES_PATH : '/leads')
      }
    />
  )
}
