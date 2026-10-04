/**
 * Editar el transporte de un contenedor (`set_china_container_transport`, C4): qué muestra el
 * modal como valor común o «varía», y cómo se arma el cambio que viaja a la base. Puro, sin I/O ni
 * React.
 *
 * **El cambio lleva sólo lo que la persona tocó.** Las unidades de un contenedor pueden tener
 * fechas distintas (salió una el 1/10 y otra el 2/10), y un modal que mandara todos sus campos
 * pisaría con el valor del primero lo que la persona no quiso cambiar. Un campo tocado y vacío
 * **limpia** el dato en todas (`null`); uno sin tocar no viaja (la base no lo toca).
 *
 * Qué se puede cambiar por contenedor lo fija la base —naviera, puertos, referencia y fechas—: el
 * número de contenedor y las notas son de cada unidad.
 */

import type { UnitTransport } from '../types'

/** Los seis campos que una edición por contenedor cambia, con su clave en el cambio de la base. */
export const CONTAINER_TRANSPORT_FIELDS = [
  { key: 'carrier_company_id', draft: 'carrierId', from: 'carrierId' },
  { key: 'origin_port_id', draft: 'originPortId', from: 'originPortId' },
  {
    key: 'destination_port_id',
    draft: 'destinationPortId',
    from: 'destinationPortId',
  },
  { key: 'booking_reference', draft: 'booking', from: 'booking' },
  { key: 'departed_at', draft: 'departedAt', from: 'departedAt' },
  { key: 'eta', draft: 'eta', from: 'eta' },
] as const

export type ContainerTransportKey =
  (typeof CONTAINER_TRANSPORT_FIELDS)[number]['key']
export type ContainerTransportDraftKey =
  (typeof CONTAINER_TRANSPORT_FIELDS)[number]['draft']

/** El valor de cada campo en el formulario: `''` = vacío. */
export type ContainerTransportDraft = Record<ContainerTransportDraftKey, string>

/** El cambio que viaja a la base: sólo las claves tocadas; `null` = limpiar. */
export type ContainerTransportPatch = Partial<
  Record<ContainerTransportKey, string | null>
>

/** Un campo, visto en todas las unidades: el mismo valor en todas, o «varía». */
export type CommonValue = { kind: 'same'; value: string } | { kind: 'mixed' }

export type CommonTransport = Record<ContainerTransportDraftKey, CommonValue>

function valueOf(
  t: UnitTransport,
  from: (typeof CONTAINER_TRANSPORT_FIELDS)[number]['from'],
): string {
  return t[from] ?? ''
}

/**
 * Cada campo visto en todas las unidades que se van a escribir. Sin unidades, todos «same» y
 * vacíos (no hay nada que contradecir).
 */
export function commonTransport(
  transports: readonly UnitTransport[],
): CommonTransport {
  const out = {} as CommonTransport
  for (const f of CONTAINER_TRANSPORT_FIELDS) {
    const first = transports[0] ? valueOf(transports[0], f.from) : ''
    const same = transports.every((t) => valueOf(t, f.from) === first)
    out[f.draft] = same ? { kind: 'same', value: first } : { kind: 'mixed' }
  }
  return out
}

/** El formulario al abrir: el valor común, o vacío donde varía. */
export function initialDraft(common: CommonTransport): ContainerTransportDraft {
  const out = {} as ContainerTransportDraft
  for (const f of CONTAINER_TRANSPORT_FIELDS) {
    const c = common[f.draft]
    out[f.draft] = c.kind === 'same' ? c.value : ''
  }
  return out
}

/** El cambio con sólo los campos tocados (`''` → `null`, texto recortado). */
export function buildContainerPatch(
  draft: ContainerTransportDraft,
  touched: ReadonlySet<ContainerTransportDraftKey>,
): ContainerTransportPatch {
  const patch: ContainerTransportPatch = {}
  for (const f of CONTAINER_TRANSPORT_FIELDS) {
    if (!touched.has(f.draft)) {
      continue
    }
    const v = draft[f.draft].trim()
    patch[f.key] = v === '' ? null : v
  }
  return patch
}

/** ¿El cambio trae algo? Sin campos tocados no hay nada que guardar. */
export function isEmptyPatch(patch: ContainerTransportPatch): boolean {
  return Object.keys(patch).length === 0
}

/**
 * La única validación que se puede hacer sin ver cada unidad: si el cambio fija LAS DOS fechas, la
 * llegada no puede ser anterior a la salida. Con una sola, la base la compara con la de cada
 * unidad y dice en cuál falla.
 */
export function patchDateError(patch: ContainerTransportPatch): string | null {
  const departed = patch.departed_at
  const eta = patch.eta
  if (departed && eta && eta < departed) {
    return 'La llegada estimada no puede ser anterior a la salida.'
  }
  return null
}

/** «Se actualizó el transporte de 1 unidad.» / «…de 3 unidades.» / «No había nada que cambiar.» */
export function describeWritten(written: number): string {
  if (written === 0) {
    return 'Las unidades ya tenían ese transporte: no hubo nada que cambiar.'
  }
  return written === 1
    ? 'Se actualizó el transporte de 1 unidad.'
    : `Se actualizó el transporte de ${written} unidades.`
}
