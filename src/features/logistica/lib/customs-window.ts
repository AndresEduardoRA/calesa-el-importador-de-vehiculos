/**
 * La marca de fase «Se puede meter o sacar de una declaración» (`allows_customs_declaration`, H8 de
 * `docs/DECISIONES.md` › «Flujos por origen») tal como la lee la ficha del vehículo. Quien la hace cumplir es la
 * base (`customs_declaration_vehicle_window`, 23514): esto sólo ADELANTA el rechazo para no ofrecer
 * una acción que no se va a guardar. Se calcula con la fila de la fase, que es la configuración, no
 * con una copia de la regla. Gemela de `ContainerWindow` (`@/lib/container-window`) para la DUI.
 *
 * La ventana gobierna al VEHÍCULO en la declaración (meterlo, sacarlo, pasarlo a otra). Los datos de
 * la DUI (número, aforo, plazo, despachante, recinto) no dependen de ella.
 */
export interface CustomsWindow {
  /** Nombre de la fase actual del vehículo. */
  phaseName: string
  /** `allows_customs_declaration` de esa fase: `false` = ahí no se mete ni se saca de una declaración. */
  allowed: boolean
}

/** El aviso de la tarjeta. Dice la causa, qué queda trabado y qué se conserva. */
export function customsWindowHint(phaseName: string): string {
  return `En «${phaseName}» no se arma la declaración de aduana: no se puede meter este vehículo en una declaración ni sacarlo de ella mientras siga en esa fase. Lo que ya tiene se conserva.`
}

/** El aviso, o `undefined` si se puede (o no hay fase que mirar). */
export function customsWindowHintFor(
  window: CustomsWindow | null | undefined,
): string | undefined {
  if (!window || window.allowed) {
    return undefined
  }
  return customsWindowHint(window.phaseName)
}

/** `true` si en la fase del vehículo no se lo puede meter ni sacar de una declaración. */
export function isCustomsLocked(
  window: CustomsWindow | null | undefined,
): boolean {
  return window != null && !window.allowed
}

/**
 * Por qué no se suma ni se saca un vehículo de una declaración que ya tiene canal de aforo: la
 * aduana la presentó con una composición de vehículos y cambiarla es una rectificación ante ella,
 * no una edición dentro de la app. Los datos de la declaración sí se editan.
 */
export const CUSTOMS_AFORO_LOCK_HINT =
  'La declaración ya tiene canal de aforo: se pueden editar sus datos, pero no se suman ni se sacan vehículos (cambiarlo es una rectificación ante la Aduana).'

/** El aviso al editar: la DUI es de todos sus vehículos, no sólo de éste. */
export function customsEditNotice(vehicleCount: number): string {
  if (vehicleCount <= 1) {
    return 'Esta declaración ampara sólo a este vehículo.'
  }
  return `Esta declaración ampara a ${vehicleCount} vehículos: lo que cambies acá (número, aforo, plazo, despachante, recinto, notas) vale para todos, no sólo para éste.`
}
