/**
 * La marca de fase «Se puede asignar contenedor» (`allows_container_assignment`, H9 de
 * `docs/DECISIONES.md` › «Flujos por origen») tal como la leen las pantallas. Quien la hace cumplir es la base
 * (los triggers de `vehicle_transport`, `china_unit_transport` y `part_items`, y
 * `set_china_container_transport`): esto sólo ADELANTA el rechazo para que la persona no escriba
 * algo que no se va a guardar. Se calcula con la fila de la fase, que es la configuración, no con
 * una copia de la regla.
 *
 * Fuera de las fases con la marca encendida el contenedor —y en USA la referencia (booking / BL)—
 * no se pone, no se cambia ni se vacía; lo que la entidad ya tenía se conserva.
 */
export interface ContainerWindow {
  /** Nombre de la fase actual de la entidad. */
  phaseName: string
  /** `allows_container_assignment` de esa fase: `false` = ahí no se asigna contenedor. */
  allowed: boolean
}

/**
 * El aviso junto al campo. Se dice igual en los tres flujos; `withBooking` lo amplía a la
 * referencia (booking / BL), que en USA va con el contenedor.
 */
export function containerWindowHint(
  phaseName: string,
  withBooking = false,
): string {
  return `En «${phaseName}» no se asigna contenedor${withBooking ? ' ni referencia (booking / BL)' : ''}: no se puede poner, cambiar ni vaciar mientras siga en esa fase. Lo que ya tiene se conserva.`
}

/** El aviso, o `undefined` si se puede asignar (o no hay fase que mirar). */
export function containerWindowHintFor(
  window: ContainerWindow | null | undefined,
  withBooking = false,
): string | undefined {
  if (!window || window.allowed) {
    return undefined
  }
  return containerWindowHint(window.phaseName, withBooking)
}

/** `true` si en la fase de la entidad no se puede tocar el contenedor. */
export function isContainerLocked(
  window: ContainerWindow | null | undefined,
): boolean {
  return window != null && !window.allowed
}

/** Los tres flujos que gobierna la marca. Es `FlowKind` de configuración, sin importar la feature. */
export type ContainerWindowFlow = 'usa' | 'china' | 'parts'

/** Quién enciende la marca de una fase, por flujo: la clave de configurar ese flujo (dueño y admin la tienen por su rol). */
const WHO_CAN_TURN_ON: Record<ContainerWindowFlow, string> = {
  usa: 'el dueño, un admin o quien tenga un rol con permiso para configurar el flujo de USA',
  china:
    'el dueño, un admin o quien tenga un rol con permiso para configurar el flujo China',
  parts:
    'el dueño, un admin o quien tenga un rol con permiso para configurar el flujo de Repuestos',
}

/**
 * El aviso de la tarjeta «Avanzar» cuando la fase SIGUIENTE pide el contenedor (o, en USA y China, la
 * referencia de embarque) y todavía no está cargado, pero la fase ACTUAL no deja asignarlo
 * (`allows_container_assignment` apagada): sin este aviso la persona queda trabada, con el botón
 * deshabilitado y el dato faltante a la vista, sin saber que la fase actual es la que no deja
 * cargarlo ni quién puede cambiarlo (H9, «Avanzar de la ficha no sabe de la marca»).
 *
 * Dice la causa, las dos salidas —encender la marca en la fase actual, o pasar a una fase donde sí se
 * asigne— y quién puede encenderla. `null` si no hay nada que decir: la fase actual deja asignar, o
 * la siguiente no lo pide, o ya está cargado. Es un adelanto de pantalla: quien decide es la base.
 */
export function containerAdvanceNotice({
  flow,
  window,
  targetName,
  targetNeedsContainer,
}: {
  flow: ContainerWindowFlow
  /** La fase actual de la entidad (`allowed` = la marca). */
  window: ContainerWindow | null | undefined
  targetName: string
  /** ¿La fase siguiente pide el contenedor (o la referencia) y todavía no está cargado? */
  targetNeedsContainer: boolean
}): string | null {
  if (!targetNeedsContainer || !isContainerLocked(window) || !window) {
    return null
  }
  return `«${targetName}» pide el contenedor para entrar, pero en «${window.phaseName}» no se asigna contenedor: no se puede cargar mientras siga en esa fase. Se destraba encendiendo «Se puede asignar contenedor» en «${window.phaseName}» (Configuración → Flujos), y puede hacerlo ${WHO_CAN_TURN_ON[flow]}; o pasándolo antes por una fase donde sí se asigne.`
}
