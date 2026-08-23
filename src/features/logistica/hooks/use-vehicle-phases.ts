'use client'

import { useEffect, useState } from 'react'
import {
  fetchVehiclePhases,
  type VehiclePhase,
} from '@/features/logistica/queries/vehicle-phase.client'

const EMPTY: Map<string, VehiclePhase> = new Map()

/**
 * Fase actual de los vehículos que hay en pantalla, para el drawer de lead y el
 * de cotización. Una sola lectura por lote de ids: los dos drawers pintan
 * varias filas a la vez y una consulta por fila sería ridícula.
 *
 * El resultado se guarda junto a la clave que lo produjo y solo se devuelve si
 * sigue coincidiendo. Así, al pasar de página o abrir otro lead, no se pinta un
 * instante la fase del vehículo anterior — y el caso "no hay vehículos" se
 * resuelve sin tocar el estado dentro del efecto.
 *
 * Sin estado de carga propio a propósito: la fase es información secundaria en
 * las dos superficies, y un esqueleto por fila haría más ruido que el dato.
 * Mientras no llega, no se dibuja nada.
 */
export function useVehiclePhases(
  vehicleIds: (string | null | undefined)[],
): Map<string, VehiclePhase> {
  const key = [...new Set(vehicleIds.filter((id): id is string => id != null))]
    .sort()
    .join(',')
  const [loaded, setLoaded] = useState<{
    key: string
    phases: Map<string, VehiclePhase>
  }>({ key: '', phases: EMPTY })

  useEffect(() => {
    if (!key) {
      return
    }
    let cancelled = false
    fetchVehiclePhases(key.split(',')).then((phases) => {
      if (!cancelled) {
        setLoaded({ key, phases })
      }
    })
    return () => {
      cancelled = true
    }
  }, [key])

  return loaded.key === key ? loaded.phases : EMPTY
}
