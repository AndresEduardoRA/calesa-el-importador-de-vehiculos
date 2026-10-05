/**
 * Editar el transporte de un embarque (`set_vehicle_shipment_transport`): qué muestra el modal
 * como valor común o «varía», y cómo se arma el cambio que viaja a la base. Puro, sin I/O ni
 * React. Gemelo de `china/lib/container-transport` (C4).
 *
 * **El cambio lleva sólo lo que la persona tocó.** Los vehículos de un embarque pueden tener
 * fechas distintas, y un modal que mandara todos sus campos pisaría con el valor del primero lo
 * que la persona no quiso cambiar. Un campo tocado y vacío **limpia** el dato en todos (`null`);
 * uno sin tocar no viaja.
 *
 * Qué se puede cambiar por embarque lo fija la base —naviera, puertos y fechas—: la referencia es
 * la del embarque (la clave del grupo) y el contenedor y las notas son de cada vehículo.
 */

import type { ShipmentGroupTransport } from '../types'

/** Los cinco campos que una edición por embarque cambia, con su clave en el cambio de la base. */
export const SHIPMENT_GROUP_TRANSPORT_FIELDS = [
  { key: 'carrier_company_id', draft: 'carrierId' },
  { key: 'origin_port_id', draft: 'originPortId' },
  { key: 'destination_port_id', draft: 'destinationPortId' },
  { key: 'departed_at', draft: 'departedAt' },
  { key: 'eta', draft: 'eta' },
] as const

export type GroupTransportKey =
  (typeof SHIPMENT_GROUP_TRANSPORT_FIELDS)[number]['key']
export type GroupTransportDraftKey =
  (typeof SHIPMENT_GROUP_TRANSPORT_FIELDS)[number]['draft']

/** El valor de cada campo en el formulario: `''` = vacío. */
export type GroupTransportDraft = Record<GroupTransportDraftKey, string>

/** El cambio que viaja a la base: sólo las claves tocadas; `null` = limpiar. */
export type GroupTransportPatch = Partial<
  Record<GroupTransportKey, string | null>
>

/** Un campo, visto en todos los vehículos: el mismo valor en todos, o «varía». */
export type CommonValue = { kind: 'same'; value: string } | { kind: 'mixed' }

export type CommonGroupTransport = Record<GroupTransportDraftKey, CommonValue>

/**
 * Cada campo visto en todos los vehículos que se van a escribir. Sin vehículos, todos «same» y
 * vacíos (no hay nada que contradecir).
 */
export function commonGroupTransport(
  transports: readonly ShipmentGroupTransport[],
): CommonGroupTransport {
  const out = {} as CommonGroupTransport
  for (const f of SHIPMENT_GROUP_TRANSPORT_FIELDS) {
    const first = transports[0]?.[f.draft] ?? ''
    const same = transports.every((t) => (t[f.draft] ?? '') === first)
    out[f.draft] = same ? { kind: 'same', value: first } : { kind: 'mixed' }
  }
  return out
}

/** El formulario al abrir: el valor común, o vacío donde varía. */
export function initialGroupDraft(
  common: CommonGroupTransport,
): GroupTransportDraft {
  const out = {} as GroupTransportDraft
  for (const f of SHIPMENT_GROUP_TRANSPORT_FIELDS) {
    const c = common[f.draft]
    out[f.draft] = c.kind === 'same' ? c.value : ''
  }
  return out
}

/** El cambio con sólo los campos tocados (`''` → `null`, texto recortado). */
export function buildGroupPatch(
  draft: GroupTransportDraft,
  touched: ReadonlySet<GroupTransportDraftKey>,
): GroupTransportPatch {
  const patch: GroupTransportPatch = {}
  for (const f of SHIPMENT_GROUP_TRANSPORT_FIELDS) {
    if (!touched.has(f.draft)) {
      continue
    }
    const v = draft[f.draft].trim()
    patch[f.key] = v === '' ? null : v
  }
  return patch
}

/** ¿El cambio trae algo? Sin campos tocados no hay nada que guardar. */
export function isEmptyGroupPatch(patch: GroupTransportPatch): boolean {
  return Object.keys(patch).length === 0
}

/**
 * La única validación que se puede hacer sin ver cada vehículo: si el cambio fija LAS DOS fechas,
 * la llegada no puede ser anterior a la salida. Con una sola, la base la compara con la de cada
 * vehículo y dice en cuál falla.
 */
export function groupPatchDateError(patch: GroupTransportPatch): string | null {
  const departed = patch.departed_at
  const eta = patch.eta
  if (departed && eta && eta < departed) {
    return 'La llegada estimada no puede ser anterior a la salida.'
  }
  return null
}

/** «Se actualizó el transporte de 1 vehículo.» / «…de 3 vehículos.» / «No había nada que cambiar.» */
export function describeGroupWritten(written: number): string {
  if (written === 0) {
    return 'Los vehículos ya tenían ese transporte: no hubo nada que cambiar.'
  }
  return written === 1
    ? 'Se actualizó el transporte de 1 vehículo.'
    : `Se actualizó el transporte de ${written} vehículos.`
}
