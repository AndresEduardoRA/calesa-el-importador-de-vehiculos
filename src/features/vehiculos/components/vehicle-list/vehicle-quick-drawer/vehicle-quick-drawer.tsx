'use client'

import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { OriginTag } from '@/components/ui/origin-tag'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { newQuoteHref } from '@/features/vehiculos/components/vehicle-list/lib/list-helpers'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'
import { VehicleQuickDrawerBody } from './vehicle-quick-drawer-body'

/** Drawer lateral con el detalle del vehículo: Resumen · Cotizaciones · Seguimientos · Fotos. */
export function VehicleQuickDrawer({
  vehicle,
  creatorName,
  exchangeMode,
  onClose,
  onOpenPhotos,
  tabParam,
  quoteParam,
  currentUserId,
  currentUserRole,
  advisor,
  quoteReady,
}: {
  vehicle: Vehicle | null
  creatorName: string | undefined
  exchangeMode: ExchangeMode
  onClose: () => void
  onOpenPhotos: (images: string[]) => void
  /** Param de la URL donde guardar el tab activo. */
  tabParam?: string | undefined
  /** Ídem para la cotización expandida dentro de la tab "Cotizaciones". */
  quoteParam?: string | undefined
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  advisor?: { name: string | null; phone: string | null } | null | undefined
  quoteReady?: boolean | undefined
}) {
  const returnTo = useCurrentReturnTo()

  return (
    <Drawer
      open={vehicle !== null}
      onClose={onClose}
      title={vehicle?.name ?? 'Vehículo'}
      headerExtra={<OriginTag source="usa" />}
      side="right"
      size="lg"
      footer={
        vehicle && (
          <div className="space-y-1.5">
            <QuoteButton
              href={newQuoteHref(vehicle, returnTo)}
              ready={quoteReady ?? false}
            />
            <Link
              href={`/vehiculos/usa/${vehicle.id}`}
              className="btn btn-secondary w-full justify-center gap-2"
            >
              <ExternalLink size={13} /> Ver página completa
            </Link>
          </div>
        )
      }
    >
      {vehicle && (
        <VehicleQuickDrawerBody
          vehicle={vehicle}
          creatorName={creatorName}
          exchangeMode={exchangeMode}
          onClose={onClose}
          onOpenPhotos={onOpenPhotos}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          advisor={advisor}
          {...(tabParam ? { tabParam } : {})}
          {...(quoteParam ? { quoteParam } : {})}
        />
      )}
    </Drawer>
  )
}
