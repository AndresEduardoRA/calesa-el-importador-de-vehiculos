/**
 * La marca de fase «Se puede asignar contenedor» (`china_unit_states.allows_container_assignment`,
 * H9 de `docs/DECISIONES.md` › «Flujos por origen») vista desde las pantallas de China. Puro, sin I/O ni React.
 *
 * Quien la hace cumplir es la base: el trigger de `china_unit_transport` (poner, cambiar o vaciar
 * el contenedor de UNA unidad) y `set_china_container_transport` (editar el contenedor ENTERO).
 * Esto sólo ADELANTA esos rechazos leyendo la fila de la fase —la configuración, no una copia de la
 * regla— para que la persona no escriba algo que no se va a guardar.
 */

import type { ContainerWindow } from '@/lib/container-window'
import type { ChinaState, ContainerLockedUnit } from '../types'

/** Cuántas unidades nombra el mensaje de la base antes de decir «y N más». */
export const LOCKED_UNITS_LISTED = 3

/**
 * La ventana de la fase ACTUAL de una unidad, para la ficha: `null` si la fase no está entre las
 * recibidas o si quien las leyó no trajo la marca (no se sabe → no se anticipa).
 */
export function unitContainerWindow(
  stateId: string,
  states: readonly ChinaState[],
): ContainerWindow | null {
  const state = states.find((s) => s.id === stateId)
  if (!state || state.allowsContainerAssignment === undefined) {
    return null
  }
  return { phaseName: state.name, allowed: state.allowsContainerAssignment }
}

/** Lo que hace falta de una unidad de un contenedor para saber si traba la edición. */
export interface ContainerUnitFacts {
  id: string
  modelLabel: string
  vin: string | null
  stateId: string
}

/**
 * Las unidades que traban la edición del contenedor entero: **en curso** (fase no final, como las
 * que `set_china_container_transport` escribe) y en una fase con la marca apagada. Una unidad ya
 * entregada no cuenta: el número de un contenedor se reusa y la base no la mira. En el orden de la
 * base (por id: es el que decide a cuáles nombra el mensaje cuando son más de tres).
 */
export function lockedContainerUnits(
  units: readonly ContainerUnitFacts[],
  stateById: ReadonlyMap<string, ChinaState>,
): ContainerLockedUnit[] {
  const locked: ContainerLockedUnit[] = []
  for (const unit of units) {
    const state = stateById.get(unit.stateId)
    if (state && !state.isFinal && state.allowsContainerAssignment === false) {
      locked.push({
        id: unit.id,
        modelLabel: unit.modelLabel,
        vin: unit.vin,
        phaseName: state.name,
      })
    }
  }
  // Los ids son UUID en minúscula: el orden por texto es el de bytes que usa Postgres para `uuid`.
  return locked.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** `«BYD Han» (VIN LGX…) en «Pagado»`: igual que el mensaje de la base. */
function describeLocked(unit: ContainerLockedUnit): string {
  const vin = unit.vin == null ? '' : ` (VIN ${unit.vin})`
  return `«${unit.modelLabel}»${vin} en «${unit.phaseName}»`
}

/**
 * Las unidades que se nombran, como las nombra la base: hasta tres y «y N más».
 */
export function describeLockedUnits(
  units: readonly ContainerLockedUnit[],
): string {
  const listed = units.slice(0, LOCKED_UNITS_LISTED).map(describeLocked)
  const more = units.length - LOCKED_UNITS_LISTED
  return `${listed.join(', ')}${more > 0 ? ` y ${more} más` : ''}`
}

/**
 * El aviso de la tarjeta de un contenedor cuando alguna unidad en curso está en una fase sin
 * asignación de contenedor: dice cuántas, nombra las primeras con su fase y qué hacer. `null` si
 * ninguna traba (se puede editar el contenedor entero).
 */
export function containerLockNotice(
  units: readonly ContainerLockedUnit[],
): string | null {
  if (units.length === 0) {
    return null
  }
  const one = units.length === 1
  return `No se puede editar el transporte de este contenedor entero: ${
    one ? 'hay 1 unidad' : `hay ${units.length} unidades`
  } en una fase donde no se asigna contenedor (${describeLockedUnits(units)}). Editarlo entero toca a todas sus unidades en curso. Pasá ${
    one ? 'esa unidad' : 'esas unidades'
  } a otra fase, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).`
}
