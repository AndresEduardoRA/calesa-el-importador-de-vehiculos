/**
 * Armar una unidad desde las filas de la base. Puro: lo comparten la hoja, la ficha y el bloque de
 * la cotización, y los tests.
 */

import { EMPTY_TRANSPORT, type UnitTransport } from '../types'

/** Las columnas de `china_unit_transport` que se leen (con la FK sin resolver). */
export interface TransportRow {
  carrier_company_id: string | null
  origin_port_id: string | null
  destination_port_id: string | null
  container_number: string | null
  booking_reference: string | null
  departed_at: string | null
  eta: string | null
  notes: string | null
}

/**
 * El transporte de una unidad con los nombres resueltos. Sin fila (la fila nace en la primera
 * edición) o con una FK que quedó en `NULL` (la naviera o el puerto se borraron) el dato está sin
 * cargar. Un id que no aparece en `names` se muestra sin nombre (`null`): el uuid nunca llega a
 * la pantalla.
 */
export function buildTransport(
  row: TransportRow | null | undefined,
  names: {
    carriers: ReadonlyMap<string, string>
    ports: ReadonlyMap<string, string>
  },
): UnitTransport {
  if (!row) {
    return EMPTY_TRANSPORT
  }
  return {
    carrierId: row.carrier_company_id,
    carrierName: row.carrier_company_id
      ? (names.carriers.get(row.carrier_company_id) ?? null)
      : null,
    originPortId: row.origin_port_id,
    originPortName: row.origin_port_id
      ? (names.ports.get(row.origin_port_id) ?? null)
      : null,
    destinationPortId: row.destination_port_id,
    destinationPortName: row.destination_port_id
      ? (names.ports.get(row.destination_port_id) ?? null)
      : null,
    container: row.container_number,
    booking: row.booking_reference,
    departedAt: row.departed_at,
    eta: row.eta,
    notes: row.notes,
  }
}

/**
 * PostgREST embebe una relación 1:1 como objeto, pero según cómo infiera la cardinalidad puede
 * devolver una lista de un elemento. Las dos formas llegan a la misma fila.
 */
export function oneRow<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) {
    return null
  }
  return Array.isArray(value) ? (value[0] ?? null) : value
}

/** ¿Tiene la unidad algún dato de transporte cargado? Sin ninguno la tarjeta ofrece «Completar». */
export function hasTransportData(t: UnitTransport): boolean {
  return (
    t.carrierId != null ||
    t.originPortId != null ||
    t.destinationPortId != null ||
    (t.container ?? '') !== '' ||
    (t.booking ?? '') !== '' ||
    t.departedAt != null ||
    t.eta != null ||
    (t.notes ?? '') !== ''
  )
}
