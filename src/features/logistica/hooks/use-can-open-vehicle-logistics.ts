'use client'

import { useEffect, useState } from 'react'
import { fetchCanOpenVehicleLogistics } from '@/features/logistica/queries/vehicle-link-access.client'

/**
 * ¿Quien mira puede abrir `/logistica/vehiculo/[id]`? Se guarda junto al id que lo produjo y sólo se
 * devuelve si sigue coincidiendo (como `useVehiclePhases`): al cambiar de cotización no se pinta
 * un instante el permiso del vehículo anterior. Mientras no llega, `false`: la fase se muestra sin
 * enlace y el enlace aparece cuando se sabe que abre (de menos, nunca roto).
 */
export function useCanOpenVehicleLogistics(
  vehicleId: string | null | undefined,
): boolean {
  const [loaded, setLoaded] = useState<{ id: string; canOpen: boolean }>({
    id: '',
    canOpen: false,
  })

  useEffect(() => {
    if (!vehicleId) {
      return
    }
    let cancelled = false
    fetchCanOpenVehicleLogistics(vehicleId).then((canOpen) => {
      if (!cancelled) {
        setLoaded({ id: vehicleId, canOpen })
      }
    })
    return () => {
      cancelled = true
    }
  }, [vehicleId])

  return vehicleId != null && loaded.id === vehicleId && loaded.canOpen
}
