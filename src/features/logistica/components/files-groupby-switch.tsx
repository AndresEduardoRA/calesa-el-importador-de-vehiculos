'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { SegmentedControl } from '@/components/ui/segmented-control'

const OPTIONS = [
  { value: 'vehiculo', label: 'Por vehículo' },
  { value: 'tipo', label: 'Por tipo' },
] as const

/**
 * Criterio de la raíz del explorador de archivos (`/logistica/archivos`).
 * El valor vive en `?por=`, no en estado local, así que convive con
 * `FilterShell` sin pisarse. Tenía un gemelo, `LogisticsGroupBySwitch`, que
 * agrupaba vehículos por embarque/DUI dentro de una fase; G11 lo retiró con las
 * rutas `/logistica/fase/**` porque ese agrupado dejó de ser un nivel de
 * navegación y pasó a ser la columna «Pertenece a» de La cadena (§A.4). Este
 * sobrevive porque los archivos SÍ se siguen buscando por carpeta. `vehiculo` es el
 * default y por eso se borra el param en vez de escribirlo — una URL sin `por`
 * y una con `por=vehiculo` son la misma pantalla, y con una sola forma
 * canónica los enlaces compartidos no se bifurcan.
 */
export function FilesGroupBySwitch({ por }: { por: 'vehiculo' | 'tipo' }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  function setPor(value: string) {
    const next = new URLSearchParams(params.toString())
    if (value === 'vehiculo') {
      next.delete('por')
    } else {
      next.set('por', value)
    }
    next.delete('page')
    // El buscador significa cosas distintas en cada rama: nombre/lote/VIN del
    // vehículo en una, nombre del tipo de documento en la otra. Arrastrarlo al
    // cambiar de criterio dejaría la pantalla vacía sin decir por qué.
    next.delete('q')
    router.push(`${pathname}?${next.toString()}`)
  }

  return (
    <SegmentedControl
      ariaLabel="Ver archivos por"
      options={OPTIONS}
      value={por}
      onChange={setPor}
      size="sm"
    />
  )
}
