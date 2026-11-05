'use client'

import { useState } from 'react'
import { FileText, Images, Info, MessageSquare, Truck } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'
import { VehicleImagesModal } from '@/features/vehiculos/components/VehicleImagesModal'
import { EditVehicleModal } from '@/features/vehiculos/components/vehicle-detail'
import {
  CotizacionesTab,
  SeguimientosTab,
} from '@/features/vehiculos/components/vehicle-detail-sections'
import { ResumenTab } from './resumen-tab'
import { FotosTab } from './fotos-tab'
import { LogisticaResumenTab } from './logistica-tab'

/**
 * Cuerpo del detalle de vehículo (tabs + modales de editar/fotos), sin el
 * cascarón `Drawer`. Lo usa `VehicleQuickDrawer` (desktop) y el cotizador en
 * mobile (maestro-detalle, para no anidar drawers).
 */
export function VehicleQuickDrawerBody({
  vehicle,
  creatorName,
  exchangeMode,
  onOpenPhotos,
  tabParam,
  quoteParam,
  currentUserId,
  currentUserRole,
  advisor,
}: {
  vehicle: Vehicle
  creatorName: string | undefined
  exchangeMode: ExchangeMode
  /**
   * Ningún enlace del cuerpo lo usa: un enlace que navega no cierra el drawer escribiendo la URL (ver
   * `CotizacionesTab`). Se conserva en el tipo porque los llamadores (el listado, logística, el cotizador) lo pasan
   * y quitarlo arrastra a cada uno.
   */
  onClose?: () => void
  onOpenPhotos: (images: string[]) => void
  /** Param de la URL donde guardar el tab activo; sin él, estado local. */
  tabParam?: string | undefined
  /** Ídem para la cotización expandida dentro de la tab "Cotizaciones". */
  quoteParam?: string | undefined
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  advisor?: { name: string | null; phone: string | null } | null | undefined
}) {
  const [editOpen, setEditOpen] = useState(false)
  const [imagesOpen, setImagesOpen] = useState(false)

  // `currentUserRole` ya llega de `getPerspective()` (vehiculos/page.tsx), así
  // que el tab desaparece cuando un dueño simula asesor. El cotizador monta
  // este cuerpo sin el prop, y ahí tampoco se muestra — que es lo correcto.
  const isAdminOrOwner =
    currentUserRole === 'admin' || currentUserRole === 'owner'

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
          link={{ column: 'vehicle_id', vehicle }}
          exchangeMode={exchangeMode}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          advisor={advisor}
          {...(quoteParam ? { urlParam: quoteParam } : {})}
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
    ...(isAdminOrOwner
      ? [
          {
            key: 'logistica',
            label: 'Logística',
            showLabel: false,
            icon: <Truck size={14} />,
            content: <LogisticaResumenTab vehicleId={vehicle.id} />,
          },
        ]
      : []),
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
        defaultKey="resumen"
        {...(tabParam ? { urlParam: tabParam } : {})}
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
