'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { SegmentedControl } from '@/components/ui/segmented-control'

const OPTIONS = [
  { value: 'ninguno', label: 'Sin agrupar' },
  { value: 'embarque', label: 'Por embarque' },
  { value: 'dui', label: 'Por declaración' },
] as const

/**
 * Control "Agrupar por" del nivel 2 del explorador
 * (`/logistica/fase/{stateId}`). Mismo patrón que `LogisticsViewSwitch`: el
 * valor vive en `?por=`, no en estado local, así que convive con
 * `FilterShell` sin pisarse. `ninguno` (lista paginada directa) es el
 * default — no hay carpetas hasta que el usuario elige agrupar.
 */
export function LogisticsGroupBySwitch({
  por,
}: {
  por: 'ninguno' | 'embarque' | 'dui'
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  function setPor(value: string) {
    const next = new URLSearchParams(params.toString())
    if (value === 'ninguno') {
      next.delete('por')
    } else {
      next.set('por', value)
    }
    next.delete('page')
    router.push(`${pathname}?${next.toString()}`)
  }

  return (
    <SegmentedControl
      ariaLabel="Agrupar por"
      options={OPTIONS}
      value={por}
      onChange={setPor}
      size="sm"
    />
  )
}
