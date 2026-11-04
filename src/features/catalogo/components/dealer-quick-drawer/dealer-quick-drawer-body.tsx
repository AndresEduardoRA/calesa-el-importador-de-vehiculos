'use client'

import { Images, Info } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import type { DealerVehicleDetail } from '@/features/catalogo/types'
import { ResumenTab } from './resumen-tab'
import { FotosTab } from './fotos-tab'

/**
 * Cuerpo del detalle de una ficha dealer: Resumen · Fotos. Sin «Vitrina» (las
 * fichas dealer no salen al sitio público) y sin «Ficha técnica». La pestaña
 * Cotizaciones llega con D4, que es quien junta las dos de una pareja.
 */
export function DealerQuickDrawerBody({
  detail,
  tabParam,
  canManage,
  onEdit,
}: {
  detail: DealerVehicleDetail
  /** Param de la URL donde guardar el tab activo; sin él, estado local. */
  tabParam?: string | undefined
  canManage?: boolean | undefined
  onEdit?: (() => void) | undefined
}) {
  const tabs: DetailTabItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      showLabel: false,
      icon: <Info size={14} />,
      content: <ResumenTab detail={detail} />,
    },
    {
      key: 'fotos',
      label: 'Fotos',
      showLabel: false,
      icon: <Images size={14} />,
      count: detail.images.length,
      content: (
        <FotosTab detail={detail} canManage={canManage} onEdit={onEdit} />
      ),
    },
  ]

  return (
    <DetailTabs
      key={detail.vehicle.id}
      tabs={tabs}
      ariaLabel="Detalle de la ficha dealer"
      defaultKey="resumen"
      {...(tabParam ? { urlParam: tabParam } : {})}
    />
  )
}
