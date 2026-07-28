'use client'

import { useRouter } from 'next/navigation'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type { AgendaTab } from '@/features/agenda/types'

const TAB_OPTIONS = [
  { value: 'upcoming', label: 'Próximos' },
  { value: 'past', label: 'Pasados · cerrados' },
]

/**
 * El tab vive en la URL (`?tab=`) y no en estado local: la paginación de
 * "pasados" navega por searchParams, así que un tab con estado interno se
 * reiniciaría en cada página. Cambiar de tab descarta `page` a propósito.
 */
export function AgendaTabs({ tab }: { tab: AgendaTab }) {
  const router = useRouter()

  return (
    <SegmentedControl
      ariaLabel="Filtro de la agenda"
      options={TAB_OPTIONS}
      value={tab}
      onChange={(v) =>
        router.push(v === 'past' ? '/agenda?tab=past' : '/agenda')
      }
    />
  )
}
