'use client'

import { OfficeQuickDrawerBody } from '@/features/catalogo/components/office-quick-drawer/office-quick-drawer-body'
import type { DetailTabItem } from '@/components/ui/detail-tabs'
import type { WebVisibility } from '@/components/ui/publish-to-web'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

/**
 * Envuelve `OfficeQuickDrawerBody` para la ficha completa: la página que lo
 * usa es un Server Component. No hay `onSaved`: las actions del tab (precio,
 * publicación) revalidan y la respuesta ya trae la ficha nueva. Sin
 * `onEdit`/`onDelete`: esos viven en la cabecera y en el sidebar de la ficha,
 * no adentro del tab Resumen.
 */
export function OfficeVehicleTabs({
  vehicle,
  canManage,
  canPublish,
  extraTabs,
  webVisibility,
}: {
  vehicle: OfficeVehicleCard
  canManage: boolean
  /** `vehicles.showcase.write`, resuelto en el servidor (page.tsx). */
  canPublish: boolean
  extraTabs: DetailTabItem[]
  /** Resuelto en el servidor (page.tsx): ahí vive `web_settings.show_office`. */
  webVisibility?: WebVisibility | undefined
}) {
  return (
    <OfficeQuickDrawerBody
      vehicle={vehicle}
      tabParam="vtab"
      canManage={canManage}
      canPublish={canPublish}
      extraTabs={extraTabs}
      {...(webVisibility ? { webVisibility } : {})}
    />
  )
}
