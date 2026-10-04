import { joinWithY } from '@/features/logistica/lib/decision-card'

/**
 * Por qué cada destino del selector de fase de la ficha USA NO se puede elegir todavía
 * (`StateChanger` y el mini-stepper), antes de confirmar.
 *
 * Dos fuentes, en este orden:
 *
 *  1. **Lo que la pantalla puede leer** (`missingRequirementsByState`: documentos, datos y
 *     esperas, redactados): el motivo de siempre, «Falta A y B para entrar a X».
 *  2. **Lo que la base diría** (`preview`: `preview_vehicle_state_changes`, que ejecuta
 *     `change_vehicle_state` en sólo lectura): para el destino que la pantalla no vio frenado
 *     pero la base rechazaría. Es el caso de quien mueve el vehículo y no puede leer lo que lo
 *     frena —un asesor con un rol adicional que no lo registró ni tiene un lead suyo—, y el de un
 *     requisito que la pantalla no mide (cantidad o formato de un documento). Entra con el
 *     mensaje de la base, tal cual: es el mismo cálculo, no un espejo.
 *
 * Antes de E2 el destino aparecía habilitado en esos casos y la base lo rechazaba recién al
 * confirmar.
 */
export function buildStateTargetBlockedReasons({
  targets,
  missingRequirementsByState,
  preview,
}: {
  targets: readonly { id: string; name: string }[]
  /** `stateId → lo que falta`, de `getVehicleLogisticsReference` (vacío sin acceso al vehículo). */
  missingRequirementsByState: Readonly<Record<string, readonly string[]>>
  /** `stateId → mensaje del rechazo`, de `getVehicleStateChangePreview`. */
  preview: ReadonlyMap<string, string>
}): {
  /** El motivo corto, con el prefijo `Falta:` — el del mini-stepper, que ya nombra la fase. */
  stepper: Record<string, string>
  /** El motivo para el `StateChanger`, que nombra la fase destino. */
  changer: Record<string, string>
} {
  const stepper: Record<string, string> = {}
  const changer: Record<string, string> = {}
  for (const t of targets) {
    const missing = missingRequirementsByState[t.id]
    if (missing != null && missing.length > 0) {
      stepper[t.id] = `Falta: ${missing.join(', ')}`
      changer[t.id] = `Falta ${joinWithY([...missing])} para entrar a ${t.name}`
      continue
    }
    const message = preview.get(t.id)
    if (message != null) {
      stepper[t.id] = message
      changer[t.id] = message
    }
  }
  return { stepper, changer }
}
