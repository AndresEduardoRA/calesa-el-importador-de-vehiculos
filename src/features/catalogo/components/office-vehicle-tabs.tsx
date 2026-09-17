'use client'

import { useRouter } from 'next/navigation'
import { OfficeQuickDrawerBody } from '@/features/catalogo/components/office-quick-drawer/office-quick-drawer-body'
import type { DetailTabItem } from '@/components/ui/detail-tabs'
import type { WebVisibility } from '@/components/ui/publish-to-web'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

/**
 * Envuelve `OfficeQuickDrawerBody` para la ficha completa: la página que lo
 * usa es un Server Component y no puede pasarle un `onSaved` que llame
 * `router.refresh()` directamente. Sin `onEdit`/`onDelete`: esos viven en la
 * cabecera y en el sidebar de la ficha, no adentro del tab Resumen.
 */
export function OfficeVehicleTabs({
  vehicle,
  canManage,
  extraTabs,
  webVisibility,
}: {
  vehicle: OfficeVehicleCard
  canManage: boolean
  extraTabs: DetailTabItem[]
  /** Resuelto en el servidor (page.tsx): ahí vive `web_settings.show_office`. */
  webVisibility?: WebVisibility | undefined
}) {
  const router = useRouter()

  return (
    <OfficeQuickDrawerBody
      vehicle={vehicle}
      tabParam="vtab"
      canManage={canManage}
      onSaved={() => router.refresh()}
      extraTabs={extraTabs}
      {...(webVisibility ? { webVisibility } : {})}
    />
  )
}
