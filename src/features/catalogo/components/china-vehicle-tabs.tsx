'use client'

import { useRouter } from 'next/navigation'
import { ChinaQuickDrawerBody } from '@/features/catalogo/components/china-quick-drawer/china-quick-drawer-body'
import type { DetailTabItem } from '@/components/ui/detail-tabs'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/**
 * Envuelve `ChinaQuickDrawerBody` para la ficha completa: la página que lo
 * usa es un Server Component y no puede pasarle un `onSaved` que llame
 * `router.refresh()` directamente. Sin `onEdit`: Editar vive en la cabecera
 * de la ficha (`ChinaVehicleHeaderActions`), no adentro del tab Resumen.
 */
export function ChinaVehicleTabs({
  vehicle,
  canManage,
  extraTabs,
}: {
  vehicle: CatalogVehicleCard
  canManage: boolean
  extraTabs: DetailTabItem[]
}) {
  const router = useRouter()

  return (
    <ChinaQuickDrawerBody
      vehicle={vehicle}
      tabParam="vtab"
      canManage={canManage}
      onSaved={() => router.refresh()}
      extraTabs={extraTabs}
    />
  )
}
