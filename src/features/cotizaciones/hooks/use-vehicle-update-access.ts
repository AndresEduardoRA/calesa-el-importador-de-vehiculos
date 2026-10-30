'use client'

import { useEffect, useState } from 'react'
import { getVehicleUpdateAccess } from '@/features/vehiculos/actions/vehicle-crud'
import type { VehicleUpdateAccess } from '@/features/vehiculos/types'

/**
 * ¿Puede esta sesión actualizar el vehículo vinculado? Le pregunta al servidor
 * con la misma regla que decide «Actualizar» en el panel (papelera, otro dueño,
 * perfil bloqueado), así el lápiz de editar no se muestra a quien la base va a
 * rechazar.
 *
 * `null` = todavía no se sabe (o no hay vehículo): el lápiz espera. Si la
 * consulta falla se asume `allowed`: el servidor igual rechaza el guardado con
 * su motivo, que es lo que había antes. Se vuelve a consultar al cambiar de
 * vehículo y cada vez que se monta, o sea al reabrir el drawer (se desmonta al
 * cerrar), que es cuando puede haber cambiado la papelera o el bloqueo.
 */
export function useVehicleUpdateAccess(
  vehicleId: string | undefined,
): VehicleUpdateAccess | null {
  const [result, setResult] = useState<{
    id: string
    access: VehicleUpdateAccess
  } | null>(null)

  useEffect(() => {
    if (!vehicleId) {
      return
    }
    let canceled = false
    getVehicleUpdateAccess(vehicleId)
      .catch((): VehicleUpdateAccess => 'allowed')
      .then((access) => {
        if (!canceled) {
          setResult({ id: vehicleId, access })
        }
      })
    return () => {
      canceled = true
    }
  }, [vehicleId])

  return vehicleId && result?.id === vehicleId ? result.access : null
}
