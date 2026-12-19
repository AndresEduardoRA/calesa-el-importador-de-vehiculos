/**
 * Los embarques como grupos (`/logistica/embarques`): un embarque es el grupo de vehículos USA con
 * la misma referencia de embarque (`vehicle_transport.booking_reference`), no una fila propia. Paso
 * de Embarques de `docs/DECISIONES.md` › «Flujos por origen» (H4–H7), gemelo de la hoja de contenedores de China
 * (`china/lib/containers`, C4). Puro, sin I/O ni React: lo usan la query (servidor), la pantalla
 * (cliente), las actions y los tests.
 *
 * **Qué se ve por defecto.** Los embarques con algún vehículo en una fase que **no** es final: uno
 * cuyos vehículos ya terminaron sale de la hoja solo. No hay una marca «el embarque llegó» en la
 * base: «llegó» es el hecho de haber movido sus vehículos, y queda en el historial de cada uno.
 */

import { parseList, type FilterSearchParams } from '@/lib/filter-params'
import { escapeLikePattern } from '@/lib/search-pattern'
import { fmtDate } from '@/lib/dates'
import type {
  FilterGroupDef,
  FilterOptionItem,
} from '@/components/ui/filters/types'
import type {
  ShipmentGroupLockedVehicle,
  ShipmentGroupOutOfScopeVehicle,
  ShipmentGroupVehicle,
  VehicleStateOption,
} from '../types'

/** Embarques por página: un embarque nunca queda partido entre dos páginas. */
export const SHIPMENT_GROUPS_PAGE_SIZE = 20

/** El largo máximo de una referencia de embarque (el mismo tope que la tarjeta de transporte). */
export const MAX_REFERENCE = 200

export const SHIPMENT_GROUP_FILTER_PARAMS = {
  search: 'q',
  fase: 'fase',
  /** `1` = mostrar también los embarques cuyos vehículos ya terminaron. */
  terminados: 'terminados',
} as const

/** Todos los params que gobierna la pantalla (para «quitar filtros»). */
export const SHIPMENT_GROUP_MANAGED_PARAMS: readonly string[] = [
  ...Object.values(SHIPMENT_GROUP_FILTER_PARAMS),
  'page',
]

export interface ShipmentGroupFilters {
  /** Texto del buscador: la referencia. */
  q: string | null
  fases: string[]
  incluirTerminados: boolean
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_TEXT = 100

export function parseShipmentGroupFilters(
  sp: FilterSearchParams,
): ShipmentGroupFilters {
  const P = SHIPMENT_GROUP_FILTER_PARAMS
  const q = (sp[P.search] ?? '').trim().slice(0, MAX_TEXT)
  return {
    q: q || null,
    fases: parseList(sp[P.fase]).filter((v) => UUID_RE.test(v)),
    incluirTerminados: sp[P.terminados] === '1',
  }
}

/** `%texto%` con los comodines del usuario escapados (patrón de `ILIKE`), o `null`. */
export function shipmentGroupPattern(
  filters: ShipmentGroupFilters,
): string | null {
  return filters.q ? `%${escapeLikePattern(filters.q)}%` : null
}

/**
 * Las fases cuyos vehículos entran a la hoja: las que pidió el filtro (o todas), y sin las finales
 * salvo que se pidan los terminados. Con una fase puntual elegida se respeta aunque sea final.
 */
export function visibleGroupStateIds(
  filters: ShipmentGroupFilters,
  states: readonly Pick<VehicleStateOption, 'id' | 'isFinal'>[],
): string[] {
  if (filters.fases.length > 0) {
    const wanted = new Set(filters.fases)
    return states.filter((s) => wanted.has(s.id)).map((s) => s.id)
  }
  return states
    .filter((s) => filters.incluirTerminados || !s.isFinal)
    .map((s) => s.id)
}

/** ¿Hay algún filtro puesto? Distingue «no hay embarques» de «el filtro no dejó ninguno». */
export function hasShipmentGroupFilters(f: ShipmentGroupFilters): boolean {
  return f.q != null || f.fases.length > 0 || f.incluirTerminados
}

/** La clave con la que se agrupan las escrituras de una misma referencia: la de la base. */
export function shipmentGroupKey(raw: string): string {
  return raw.trim().toLowerCase()
}

/** La referencia limpia que llega por la URL o un formulario, o `null` si no sirve. */
export function cleanReference(raw: string | null | undefined): string | null {
  const ref = (raw ?? '').trim()
  return ref && ref.length <= MAX_REFERENCE ? ref : null
}

/** La página de un embarque. La referencia va como parámetro: un BL puede llevar `/`. */
export function shipmentGroupHref(reference: string): string {
  return `/logistica/embarques/grupo?ref=${encodeURIComponent(reference.trim())}`
}

/** «Llegó en el embarque MSCU-2026-0468, 03/10/2026» — la nota por defecto de «Marcar llegó». */
export function groupArrivalNote(reference: string, isoDay: string): string {
  const [y, m, d] = isoDay.split('-')
  return `Llegó en el embarque ${reference.trim()}, ${d}/${m}/${y}`
}

/** El prefijo con el que el prorrateo firma la nota del gasto (el mismo de la entidad vieja). */
export const FREIGHT_NOTE_PREFIX = 'Prorrateo de flete del embarque '

/**
 * La nota de un gasto de flete prorrateado. `vehicle_expenses` no tiene una columna que lo ate al
 * embarque: la nota es el único rastro, y sigue el formato de antes para que los prorrateos viejos
 * (firmados con la referencia de `shipments`, que A3 copió a `booking_reference`) se sigan
 * reconociendo.
 */
export function freightNote(
  reference: string,
  currency: string,
  total: number,
  count: number,
): string {
  return `${FREIGHT_NOTE_PREFIX}${reference.trim()} (total ${currency.toUpperCase()} ${total.toFixed(2)} entre ${count} vehículo(s)).`
}

/** ¿Esta nota es un flete prorrateado de ESTE embarque? Exacto: «X-1» no se queda con «X-12». */
export function isGroupFreightNote(
  notes: string | null,
  reference: string,
): boolean {
  if (notes == null || !notes.startsWith(FREIGHT_NOTE_PREFIX)) {
    return false
  }
  const rest = notes.slice(FREIGHT_NOTE_PREFIX.length)
  const ref = reference.trim()
  return rest.startsWith(`${ref} (`) || rest === ref
}

/** Una fecha, o un rango si los vehículos difieren; `null` si ninguno la tiene. */
export function describeRange(
  first: string | null,
  last: string | null,
): string | null {
  if (!first && !last) {
    return null
  }
  const a = first ?? last
  const b = last ?? first
  if (a === b) {
    return fmtDate(a)
  }
  return `${fmtDate(a)} – ${fmtDate(b)}`
}

/** «MSC» / «MSC, Hapag-Lloyd» / `null`: lo que se nombra en una tarjeta. */
export function describeNames(names: readonly string[]): string | null {
  if (names.length === 0) {
    return null
  }
  return names.join(', ')
}

/** Los vehículos en curso (fase no final): los que una edición escribe y «Marcar llegó» mueve. */
export function inCourseVehicles<
  T extends Pick<ShipmentGroupVehicle, 'isFinal'>,
>(vehicles: readonly T[]): T[] {
  return vehicles.filter((v) => !v.isFinal)
}

/** Lo que hace falta de un vehículo del grupo para saber si traba la edición (H9). */
export interface GroupVehicleFacts {
  id: string
  name: string
  lot: string
  stateId: string | null
}

/**
 * Los vehículos que traban la edición del embarque entero: **en curso** (fase no final, como los
 * que `set_vehicle_shipment_transport` escribe) y en una fase con «Se puede asignar contenedor»
 * apagado. En el orden de la base (por id: decide a cuáles nombra cuando son más de tres).
 */
export function lockedGroupVehicles(
  vehicles: readonly GroupVehicleFacts[],
  stateById: ReadonlyMap<
    string,
    { name: string; isFinal: boolean; allowsContainerAssignment: boolean }
  >,
): ShipmentGroupLockedVehicle[] {
  const locked: ShipmentGroupLockedVehicle[] = []
  for (const v of vehicles) {
    const state = v.stateId ? stateById.get(v.stateId) : undefined
    if (state && !state.isFinal && !state.allowsContainerAssignment) {
      locked.push({ id: v.id, name: v.name, lot: v.lot, phaseName: state.name })
    }
  }
  return locked.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** Cuántos vehículos nombra el aviso antes de decir «y N más» (el mismo tope que la base). */
const LOCKED_LISTED = 3

/**
 * El aviso del embarque cuando algún vehículo en curso está en una fase sin asignación de
 * contenedor ni referencia: dice cuántos, nombra los primeros con su fase y qué hacer. `null` si
 * ninguno traba.
 */
export function groupLockNotice(
  vehicles: readonly ShipmentGroupLockedVehicle[],
): string | null {
  if (vehicles.length === 0) {
    return null
  }
  const listed = vehicles
    .slice(0, LOCKED_LISTED)
    .map((v) => `«${v.name}» (lote ${v.lot}) en «${v.phaseName}»`)
    .join(', ')
  const more = vehicles.length - LOCKED_LISTED
  const one = vehicles.length === 1
  return `No se puede editar el transporte de este embarque entero: ${
    one ? 'hay 1 vehículo' : `hay ${vehicles.length} vehículos`
  } en una fase donde no se asigna contenedor ni referencia (${listed}${
    more > 0 ? ` y ${more} más` : ''
  }). Editarlo entero toca a todos sus vehículos en curso. Pasá ${
    one ? 'ese vehículo' : 'esos vehículos'
  } a otra fase, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).`
}

/**
 * El aviso del embarque cuando algún vehículo en curso que quien mira ve está FUERA de su alcance de
 * logística: dice cuántos, nombra los primeros y por qué no se puede editar el grupo entero. Es el
 * mismo motivo que la base da al rechazar (`set_vehicle_shipment_transport`: «tiene N que no podés
 * ver, y editarlo entero los tocaría»), adelantado para que el botón no quede trabado sin decirlo.
 * `null` si ninguno. No dice quién puede hacerlo: el alcance es de cada persona (sus vehículos, o
 * todos con «Ver la logística de todos»).
 */
export function groupScopeNotice(
  vehicles: readonly ShipmentGroupOutOfScopeVehicle[] | undefined,
): string | null {
  if (!vehicles || vehicles.length === 0) {
    return null
  }
  const listed = vehicles
    .slice(0, LOCKED_LISTED)
    .map((v) => `«${v.name}» (lote ${v.lot})`)
    .join(', ')
  const more = vehicles.length - LOCKED_LISTED
  const one = vehicles.length === 1
  return `No se puede editar el transporte de este embarque entero: ${
    one
      ? 'hay 1 vehículo en curso'
      : `hay ${vehicles.length} vehículos en curso`
  } fuera de tu alcance de logística (${listed}${
    more > 0 ? ` y ${more} más` : ''
  }), y editarlo entero ${one ? 'lo tocaría' : 'los tocaría'}. Lo ves porque tu rol lee el transporte, pero la logística de ${
    one ? 'ese vehículo' : 'esos vehículos'
  } no es tuya: pedile la edición a quien tenga a su alcance todo el embarque.`
}

/** El esquema del panel de filtros (el buscador es el de la referencia). */
export function buildShipmentGroupFilterGroups(
  states: FilterOptionItem[],
): FilterGroupDef[] {
  const P = SHIPMENT_GROUP_FILTER_PARAMS
  return [
    {
      id: 'fase',
      label: 'Fase',
      defaultOpen: true,
      fields: [
        { kind: 'multi', label: 'Fase', param: P.fase, options: states },
      ],
    },
    {
      id: 'terminados',
      label: 'Embarques terminados',
      fields: [
        {
          kind: 'single',
          label: 'Embarques terminados',
          param: P.terminados,
          options: [{ value: '1', label: 'Incluir terminados' }],
        },
      ],
    },
  ]
}
