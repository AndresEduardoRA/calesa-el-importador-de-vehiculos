'use client'

import { Drawer } from '@/components/ui/drawer'
import { OriginTag } from '@/components/ui/origin-tag'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { officeQuoteHref } from '@/features/catalogo/lib/quote-links'
import type { OfficeVehicleCard } from '@/features/catalogo/types'
import { OfficeQuickDrawerBody } from './office-quick-drawer-body'

/** Drawer lateral con el detalle de un vehículo en oficina: Resumen · Fotos. */
export function OfficeQuickDrawer({
  vehicle,
  onClose,
  tabParam,
  quoteReady,
}: {
  vehicle: OfficeVehicleCard | null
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
      title={vehicle?.title ?? 'Vehículo'}
      headerExtra={<OriginTag source="office" />}
      side="right"
      size="lg"
      footer={
        vehicle && (
          <QuoteButton
            href={officeQuoteHref(vehicle, returnTo)}
            ready={quoteReady ?? false}
          />
        )
      }
    >
      {vehicle && (
        <OfficeQuickDrawerBody
          vehicle={vehicle}
          {...(tabParam ? { tabParam } : {})}
        />
      )}
    </Drawer>
  )
}
