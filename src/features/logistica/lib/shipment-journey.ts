import type { ShipmentStatus } from '../types'

export type ShipmentStepStatus = 'completo' | 'en_curso' | 'pendiente'

export interface ShipmentStep {
  label: string
  status: ShipmentStepStatus
  /** ISO de cuándo pasó, o `null` si todavía no. */
  at: string | null
}

const STAGE_INDEX: Record<ShipmentStatus, number> = {
  planned: 0,
  in_transit: 1,
  arrived: 2,
  closed: 3,
}

/**
 * Los cuatro pasos del embarque (`docs/rediseno/logistica.dc.html`, pantalla
 * "Embarque · detalle"). **No son los mismos cuatro del prototipo**: ahí el
 * último paso es "Nacionalización" y su meta ("1 de 4 en DUI") sale de
 * cruzar contra las declaraciones aduaneras de los vehículos — dato que este
 * prompt no toca (es el que sigue). Acá el cuarto paso es `Cerrado`, el
 * propio estado terminal de `shipments.status`: mismo lugar en el riel,
 * un hecho que sí tenemos.
 *
 * **Por qué no es `deriveLogisticsSteps` con una fase inventada.** Ese
 * derivador trabaja sobre las 12 fases reales de `vehicle_states`
 * (`lib/stepper-status.ts`); un embarque no tiene fase, tiene `status` + tres
 * fechas. Forzarlo a `VehicleState[]` habría significado inventar cuatro
 * filas de catálogo que no existen. Lo que sí se reusa es el vocabulario
 * visual (`ShipmentStepper` toma los mismos tres tonos —completo/en curso/
 * pendiente— que ya pinta `LogisticsStepper`).
 *
 * **El último paso nunca es `completo`.** Igual que el prototipo (su
 * "Nacionalización" tampoco lo es cuando está `en_curso`): un embarque
 * `closed` muestra el paso 4 como el que está ocupando ahora mismo, no como
 * un trámite ya superado — no hay un quinto paso después del cual "Cerrado"
 * quedaría atrás.
 */
export function deriveShipmentSteps({
  status,
  createdAt,
  departureAt,
  arrivedAt,
}: {
  status: ShipmentStatus
  createdAt: string
  departureAt: string | null
  arrivedAt: string | null
}): ShipmentStep[] {
  const idx = STAGE_INDEX[status]
  const stage = (
    i: number,
    label: string,
    at: string | null,
  ): ShipmentStep => ({
    label,
    at,
    status: idx > i ? 'completo' : idx === i ? 'en_curso' : 'pendiente',
  })

  return [
    stage(0, 'Planificado', createdAt),
    stage(1, 'Zarpó', departureAt),
    stage(2, 'Arribó', arrivedAt),
    // Sin fecha propia: `shipments` no tiene `closed_at`, y `updated_at`
    // puede reflejar una edición no relacionada con el cierre — se prefiere
    // no mostrar una fecha que podría estar mintiendo.
    stage(3, 'Cerrado', null),
  ]
}
