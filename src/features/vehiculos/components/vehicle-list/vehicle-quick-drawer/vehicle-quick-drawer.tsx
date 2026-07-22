'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  ExternalLink,
  FileText,
  Images,
  Info,
  MessageSquare,
} from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'
import { VehicleImagesModal } from '@/features/vehiculos/components/VehicleImagesModal'
import { EditVehicleModal } from '@/features/vehiculos/components/vehicle-detail'
import {
  CotizacionesTab,
  SeguimientosTab,
} from '@/features/vehiculos/components/vehicle-detail-sections'
import { ResumenTab } from './resumen-tab'
import { FotosTab } from './fotos-tab'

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
  const [editOpen, setEditOpen] = useState(false)
  const [imagesOpen, setImagesOpen] = useState(false)

  const tabs: DetailTabItem[] = vehicle
    ? [
        {
          key: 'resumen',
          label: 'Resumen',
          icon: <Info size={14} />,
          content: (
            <ResumenTab
              vehicle={vehicle}
              creatorName={creatorName}
              onEdit={() => setEditOpen(true)}
              onOpenPhotos={onOpenPhotos}
            />
          ),
        },
        {
          key: 'cotizaciones',
          label: 'Cotizaciones',
          icon: <FileText size={14} />,
          content: (
            <CotizacionesTab
              vehicle={vehicle}
              exchangeMode={exchangeMode}
              onShareQuote={onShareQuote}
              onClose={onClose}
            />
          ),
        },
        {
          key: 'seguimientos',
          label: 'Seguimientos',
          icon: <MessageSquare size={14} />,
          content: <SeguimientosTab vehicleId={vehicle.id} />,
        },
        {
          key: 'fotos',
          label: 'Fotos',
          icon: <Images size={14} />,
          content: (
            <FotosTab
              vehicle={vehicle}
              onManage={() => setImagesOpen(true)}
              onOpenPhotos={onOpenPhotos}
            />
          ),
        },
      ]
    : []

  return (
    <>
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
          <DetailTabs
            key={vehicle.id}
            tabs={tabs}
            ariaLabel="Detalle del vehículo"
          />
        )}
      </Drawer>

      {vehicle && (
        <EditVehicleModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          vehicle={vehicle}
        />
      )}

      {vehicle && (
        <VehicleImagesModal
          open={imagesOpen}
          onClose={() => setImagesOpen(false)}
          vehicle={vehicle}
        />
      )}
    </>
  )
}
