'use client'

import { useRouter } from 'next/navigation'
import { ChinaQuickDrawerBody } from '@/features/catalogo/components/china-quick-drawer/china-quick-drawer-body'
import type { DetailTabItem } from '@/components/ui/detail-tabs'
import type { WebVisibility } from '@/components/ui/publish-to-web'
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
  canPublish,
  extraTabs,
  webVisibility,
}: {
  vehicle: CatalogVehicleCard
  canManage: boolean
  /** `vehicles.showcase.write`, resuelto en el servidor (page.tsx). */
  canPublish: boolean
  extraTabs: DetailTabItem[]
  /** Resuelto en el servidor (page.tsx), que es donde viven la categoría y
   *  los interruptores de `web_settings`. */
  webVisibility?: WebVisibility | undefined
}) {
  const router = useRouter()

  return (
    <ChinaQuickDrawerBody
      vehicle={vehicle}
      tabParam="vtab"
      canManage={canManage}
      canPublish={canPublish}
      onSaved={() => router.refresh()}
      extraTabs={extraTabs}
      {...(webVisibility ? { webVisibility } : {})}
    />
  )
}
