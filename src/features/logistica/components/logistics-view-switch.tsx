'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { SegmentedControl } from '@/components/ui/segmented-control'

const OPTIONS = [
  { value: 'lista', label: 'Lista' },
  { value: 'tablero', label: 'Tablero' },
] as const

/**
 * Conmutador lista/tablero de `/logistica`. Vive en la URL (`?vista=`), no en
 * estado local: es lo que le permite convivir con `FilterShell` sin que se
 * pisen — ambos escriben en la misma URL y el Server Component de la página
 * decide qué renderizar.
 *
 * Al cambiar de vista se borra `page`: son dos paginaciones independientes
 * (20/página en lista, 50/columna en tablero) y no tiene sentido arrastrar el
 * número de página de una a la otra. El resto de los params —filtro y
 * orden— se preserva tal cual: es el mismo filtro compartido entre las dos
 * vistas.
 */
export function LogisticsViewSwitch({ vista }: { vista: 'lista' | 'tablero' }) {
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
      ariaLabel="Vista de logística"
      options={OPTIONS}
      value={vista}
      onChange={setVista}
      size="sm"
    />
  )
}
