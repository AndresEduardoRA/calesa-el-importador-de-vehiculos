'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { VehicleQuickDrawer } from '@/features/vehiculos/components/vehicle-list/vehicle-quick-drawer'
import {
  fetchDefaultExchangeModeUsa,
  fetchVehicleFull,
} from '@/features/cotizaciones/queries/quote-detail.client'
import type { UserRole, Vehicle } from '@/types/database'
import type { ExchangeMode } from '@/features/cotizaciones/types'

/**
 * Un vehículo referenciado en el chat. Monta `VehicleQuickDrawer` tal cual
 * (cascarón `Drawer` + botón "Ver página completa" incluidos) — mismo
 * criterio que `LogisticsLeadView`/`LogisticsQuoteView`: no se reescribe la
 * ficha, se compone. Se trae por id (nunca de una lista ya cargada) para que
 * abra sin importar si el vehículo apareció o no en la página de mensajes ya
 * hidratada.
 *
 * `exchangeMode` no llega por prop porque el chat no tiene un lugar natural
 * del que heredarlo (no hay un listado paginado de vehículos ni un
 * `LogisticsDrawerContext` de por medio acá) — se pide aparte, on-open, igual
 * que el vehículo mismo.
 */
export function ChatVehicleView({
  vehicleId,
  currentUserId,
  currentUserRole,
  onClose,
}: {
  vehicleId: string
  currentUserId: string
  currentUserRole: UserRole
  onClose: () => void
}) {
  const [vehicle, setVehicle] = useState<Vehicle | null>(null)
  const [exchangeMode, setExchangeMode] = useState<ExchangeMode | null>(null)
  const [photoSwipe, setPhotoSwipe] = useState<string[] | null>(null)

  useEffect(() => {
    let canceled = false
    Promise.all([
      fetchVehicleFull(vehicleId),
      fetchDefaultExchangeModeUsa(),
    ]).then(([v, mode]) => {
      if (!canceled) {
        setVehicle(v)
        setExchangeMode(mode)
      }
    })
    return () => {
      canceled = true
    }
  }, [vehicleId])

  if (!vehicle || !exchangeMode) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 size={18} className="animate-spin text-(--color-ink-faint)" />
      </div>
    )
  }

  return (
    <>
      <VehicleQuickDrawer
        vehicle={vehicle}
        creatorName={undefined}
        exchangeMode={exchangeMode}
        onClose={onClose}
        onOpenPhotos={setPhotoSwipe}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
      />
      {photoSwipe && (
        <PhotoSwipeViewer
          images={photoSwipe}
          index={0}
          onClose={() => setPhotoSwipe(null)}
        />
      )}
    </>
  )
}
