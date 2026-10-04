import type { InheritedTransportField, TransportSource } from './item-fields'

/**
 * Lo que `part_item_transport` devuelve por repuesto (docs/flujos-por-origen.md §5.4):
 * las seis columnas de transporte RESUELTAS y de dónde salen. Con `own` son las del
 * propio repuesto; con `usa` las de `vehicle_transport` de su vehículo; con `missing`
 * (viaja con el vehículo y no hay de dónde leer) son nulas.
 */
export interface EffectiveTransportRow {
  item_id: string
  carrier_company_id: string | null
  origin_port_id: string | null
  destination_port_id: string | null
  container_number: string | null
  departed_at: string | null
  eta: string | null
  source: string
}

/** La columna de `part_items` (y de la vista) de cada campo que se hereda. */
export const INHERITED_TRANSPORT_COLUMNS: Record<
  InheritedTransportField,
  Exclude<keyof EffectiveTransportRow, 'item_id' | 'source'>
> = {
  carrier: 'carrier_company_id',
  originPort: 'origin_port_id',
  destinationPort: 'destination_port_id',
  container: 'container_number',
  departedAt: 'departed_at',
  eta: 'eta',
}

export function transportSourceOf(
  raw: string | null | undefined,
): TransportSource {
  return raw === 'own' || raw === 'usa' || raw === 'china' ? raw : 'missing'
}

export type TransportFollows = 'own' | 'vehicle'

export function transportFollowsOf(raw: unknown): TransportFollows {
  return raw === 'vehicle' ? 'vehicle' : 'own'
}

/**
 * La fila cruda de un repuesto con su transporte **efectivo**: si viaja con el
 * vehículo, sus seis columnas propias —vacías, lo impone un CHECK— se reemplazan por
 * las que lee la vista; si no, se devuelve igual. Sin fila de la vista (la RLS de quien
 * mira no la devolvió) un repuesto que viaja con el vehículo queda con el transporte
 * vacío y `missing`, que es lo que no se puede saber.
 */
export function withEffectiveTransport<
  Row extends Record<string, string | number | null>,
>(
  row: Row,
  effective: EffectiveTransportRow | undefined,
): {
  row: Row
  transport: { follows: TransportFollows; source: TransportSource }
} {
  const follows = transportFollowsOf(row['transport_follows'])
  if (follows === 'own') {
    return { row, transport: { follows, source: 'own' } }
  }
  const next: Row = { ...row }
  for (const column of Object.values(INHERITED_TRANSPORT_COLUMNS)) {
    ;(next as Record<string, string | number | null>)[column] =
      effective?.[column] ?? null
  }
  return {
    row: next,
    transport: { follows, source: transportSourceOf(effective?.source) },
  }
}
