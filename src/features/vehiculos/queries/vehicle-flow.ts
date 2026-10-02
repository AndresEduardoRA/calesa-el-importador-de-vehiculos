import 'server-only'

import {
  getVehicleLogisticsPageData,
  type VehicleLogisticsPageData,
} from './vehicle-logistics-page'
import {
  getVehicleLogisticsData,
  type VehicleLogisticsData,
} from './vehicle-logistics'
import {
  deriveLogisticsSteps,
  type LogisticsStep,
} from '@/features/logistica/lib/stepper-status'
import type { RoleSubjects } from '@/features/auth/lib/role-subjects'

export interface VehicleFlow {
  pageData: VehicleLogisticsPageData
  logistics: VehicleLogisticsData
  /** stateId (destino alcanzable) -> motivo de bloqueo. Mismo insumo para
   *  `StateChanger` y para `LogisticsStepper`. */
  blockedReasons: Record<string, string>
  steps: LogisticsStep[]
}

/**
 * Fuente única del flujo logístico de un vehículo: envuelve
 * `getVehicleLogisticsPageData` + `getVehicleLogisticsData`, cruza sus
 * `targets`/`missingRequirementsByState` en `blockedReasons` (antes vivía
 * inline en `page.tsx`) y llama a `deriveLogisticsSteps` — sin reimplementar
 * la derivación, solo centraliza el ensamblado para que cualquier consumidor
 * (hoy el detalle, a futuro el drawer) reciba `LogisticsStep[]` ya resuelto en
 * vez de rearmarlo.
 *
 * Vive en `vehiculos` y no en `logistica`, mismo motivo que
 * `vehicle-logistics-page.ts`: envuelve queries de `vehiculos` y invertir esa
 * dependencia rompería el sentido `vehiculos → logistica` que fija el README
 * de `logistica`. `deriveLogisticsSteps` sí se importa desde `logistica/lib`
 * (dirección permitida).
 *
 * `null` si el vehículo no existe o está borrado — mismo criterio que
 * `getVehicleLogisticsPageData`.
 */
export async function getVehicleFlow(
  id: string,
  /** Roles reales y perspectiva, ver `getVehicleLogisticsPageData`. */
  subjects: RoleSubjects,
): Promise<VehicleFlow | null> {
  const pageData = await getVehicleLogisticsPageData(id, subjects)
  if (!pageData) {
    return null
  }

  const logistics = await getVehicleLogisticsData(id)

  const blockedReasons: Record<string, string> = {}
  for (const target of pageData.targets) {
    const missing = logistics.missingRequirementsByState[target.id]
    if (missing?.length) {
      blockedReasons[target.id] = `Falta: ${missing.join(', ')}`
    }
  }

  const steps = deriveLogisticsSteps({
    allStates: pageData.allStates,
    currentState: pageData.currentState,
    blockedReasons,
    history: pageData.history,
  })

  return { pageData, logistics, blockedReasons, steps }
}
