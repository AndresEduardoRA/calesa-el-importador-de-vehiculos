'use client'

import { useState } from 'react'
import {
  FileText,
  Images,
  Info,
  MessageSquare,
  // Truck
} from 'lucide-react'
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
// import { LogisticaResumenTab } from './logistica-tab'

/**
 * Cuerpo del detalle de vehículo (tabs + modales de editar/fotos), sin el
 * cascarón `Drawer`. Lo usa `VehicleQuickDrawer` (desktop) y el cotizador en
 * mobile (maestro-detalle, para no anidar drawers).
 */
export function VehicleQuickDrawerBody({
  vehicle,
  creatorName,
  exchangeMode,
  onClose,
  onShareQuote,
  onOpenPhotos,
}: {
  vehicle: Vehicle
  creatorName: string | undefined
  exchangeMode: ExchangeMode
  onClose: () => void
  /** Opcional: sin él no se muestra el botón "Compartir" (ej. dentro del cotizador). */
  onShareQuote?: ((q: QuoteWithLinks) => void) | undefined
  onOpenPhotos: (images: string[]) => void
}) {
  const [editOpen, setEditOpen] = useState(false)
  const [imagesOpen, setImagesOpen] = useState(false)

  const tabs: DetailTabItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      showLabel: false,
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
      showLabel: false,
      icon: <FileText size={14} />,
      content: (
        <CotizacionesTab
          vehicle={vehicle}
          exchangeMode={exchangeMode}
          onClose={onClose}
          {...(onShareQuote ? { onShareQuote } : {})}
        />
      ),
    },
    {
      key: 'seguimientos',
      label: 'Seguimientos',
      showLabel: false,
      icon: <MessageSquare size={14} />,
      content: <SeguimientosTab vehicleId={vehicle.id} />,
    },
    // {
    //   key: 'logistica',
    //   label: 'Logística',
    //   showLabel: false,
    //   icon: <Truck size={14} />,
    //   content: <LogisticaResumenTab vehicleId={vehicle.id} />,
    // },
    {
      key: 'fotos',
      label: 'Fotos',
      showLabel: false,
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

  return (
    <>
      <DetailTabs
        key={vehicle.id}
        tabs={tabs}
        ariaLabel="Detalle del vehículo"
      />

      <EditVehicleModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        vehicle={vehicle}
      />

      <VehicleImagesModal
        open={imagesOpen}
        onClose={() => setImagesOpen(false)}
        vehicle={vehicle}
      />
    </>
  )
}
