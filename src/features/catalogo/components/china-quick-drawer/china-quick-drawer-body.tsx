'use client'

import { Images, Info } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import { ResumenTab } from './resumen-tab'
import { FotosTab } from './fotos-tab'

/**
 * Cuerpo del detalle de un vehículo del catálogo China: sin subasta ni lote
 * (no existen en este origen), así que solo hay Resumen y Fotos — no se
 * fuerzan las tabs de USA por simetría.
 */
export function ChinaQuickDrawerBody({
  vehicle,
  tabParam,
}: {
  vehicle: CatalogVehicleCard
  /** Param de la URL donde guardar el tab activo; sin él, estado local. */
  tabParam?: string | undefined
}) {
  const tabs: DetailTabItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      showLabel: false,
      icon: <Info size={14} />,
      content: <ResumenTab vehicle={vehicle} />,
    },
    {
      key: 'fotos',
      label: 'Fotos',
      showLabel: false,
      icon: <Images size={14} />,
      content: <FotosTab vehicle={vehicle} />,
    },
  ]

  return (
    <DetailTabs
      key={vehicle.id}
      tabs={tabs}
      ariaLabel="Detalle del vehículo"
      defaultKey="resumen"
      {...(tabParam ? { urlParam: tabParam } : {})}
    />
  )
}
