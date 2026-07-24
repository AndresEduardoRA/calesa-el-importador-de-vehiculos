'use client'

import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'
import { VehicleQuickDrawerBody } from './vehicle-quick-drawer-body'

/** Drawer lateral con el detalle del vehículo: Resumen · Cotizaciones · Seguimientos · Fotos. */
export function VehicleQuickDrawer({
  vehicle,
  creatorName,
  exchangeMode,
  onClose,
  onShareQuote,
  onOpenPhotos,
}: {
  vehicle: Vehicle | null
  creatorName: string | undefined
  exchangeMode: ExchangeMode
  onClose: () => void
  onShareQuote: (q: QuoteWithLinks) => void
  onOpenPhotos: (images: string[]) => void
}) {
  return (
    <Drawer
      open={vehicle !== null}
      onClose={onClose}
      title={vehicle?.name ?? 'Vehículo'}
      side="right"
      size="lg"
      footer={
        vehicle && (
          <Link
            href={`/vehiculos/${vehicle.id}`}
            onClick={onClose}
            className="btn btn-primary w-full justify-center gap-2"
          >
            <ExternalLink size={13} /> Ver página completa
          </Link>
        )
      }
    >
      {vehicle && (
        <VehicleQuickDrawerBody
          vehicle={vehicle}
          creatorName={creatorName}
          exchangeMode={exchangeMode}
          onClose={onClose}
          onShareQuote={onShareQuote}
          onOpenPhotos={onOpenPhotos}
        />
      )}
    </Drawer>
  )
}
