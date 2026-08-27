'use client'

import { Drawer } from '@/components/ui/drawer'
import { OriginTag } from '@/components/ui/origin-tag'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { chinaQuoteHref } from '@/features/catalogo/lib/quote-links'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import { ChinaQuickDrawerBody } from './china-quick-drawer-body'

/** Drawer lateral con el detalle de un vehículo del catálogo China: Resumen · Fotos. */
export function ChinaQuickDrawer({
  vehicle,
  onClose,
  tabParam,
  quoteReady,
}: {
  vehicle: CatalogVehicleCard | null
  onClose: () => void
  /** Param de la URL donde guardar el tab activo. */
  tabParam?: string | undefined
  quoteReady?: boolean | undefined
}) {
  const returnTo = useCurrentReturnTo()

  return (
    <Drawer
      open={vehicle !== null}
      onClose={onClose}
      title={vehicle?.description ?? 'Vehículo'}
      headerExtra={<OriginTag source="china" />}
      side="right"
      size="lg"
      footer={
        vehicle && (
          <QuoteButton
            href={chinaQuoteHref(vehicle, returnTo)}
            ready={quoteReady ?? false}
          />
        )
      }
    >
      {vehicle && (
        <ChinaQuickDrawerBody
          vehicle={vehicle}
          {...(tabParam ? { tabParam } : {})}
        />
      )}
    </Drawer>
  )
}
