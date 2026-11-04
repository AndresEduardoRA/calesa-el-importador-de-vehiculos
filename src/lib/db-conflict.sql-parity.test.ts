import { describe, expect, it } from 'vitest'

import { CONFLICT_SQLSTATE } from './db-conflict'
import {
  functionsMentioning,
  partFlowConfigProbe,
  partItemStateProbe,
  sqlFunction,
} from '../../test/sql-parity/catalog'

/**
 * El conflicto de edición concurrente es SQLSTATE PT409, no 40001
 * (`20261002220000_conflict_sqlstate_pt409.sql`). PostgREST reintenta toda
 * transacción que termina en 40001; un `p_expected_*` viejo no se resuelve
 * reintentando, así que la petición colgaba 60 s sin que el mensaje llegara
 * (medido en B3b). Con PT409 PostgREST responde 409 al instante.
 *
 * Esta red tiene dos patas:
 *  1. NINGUNA función de `public` levanta 40001 a mano — la próxima RPC con
 *     bloqueo optimista nace con PT409 o este test falla.
 *  2. Las cinco que lo levantaban lo levantan ahora como PT409, con el mismo
 *     mensaje de siempre, y el helper de la app reconoce ese mismo código.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

/** RPC con bloqueo optimista por valor esperado, y su migración vigente. */
const CONFLICT_RPCS = [
  'update_vehicle_state',
  'reorder_vehicle_states',
  'update_part_state',
  'reorder_part_states',
  'change_part_item_state',
  // La pareja 20/40 de Compra dealer USA (docs/dealer-pareja.md §3.3): el token es quotes.updated_at.
  'update_dealer_quote_pair',
] as const

describe('ninguna función de public levanta 40001 a mano', () => {
  it("ningún cuerpo contiene el literal '40001'", () => {
    expect(functionsMentioning("'40001'")).toEqual([])
  })

  it('ni lo pide por su nombre (serialization_failure)', () => {
    expect(functionsMentioning('serialization_failure')).toEqual([])
  })
})

describe('las RPC con valor esperado levantan PT409', () => {
  it('el código es el que reconoce el helper de la app', () => {
    expect(CONFLICT_SQLSTATE).toBe('PT409')
  })

  it.each(CONFLICT_RPCS)('%s: errcode PT409 y el mismo mensaje', (name) => {
    const { src } = sqlFunction(name)
    expect(src).toMatch(/using errcode = 'PT409'/)
    expect(src).not.toMatch(/errcode = '40001'/)
    expect(src).toMatch(/cambió en otra pestaña/)
  })

  it('por comportamiento: los pares de vehículos y repuestos dan PT409 con el mismo mensaje', () => {
    const twins = partFlowConfigProbe().twins
    for (const key of ['updateState/stale', 'reorder/stale']) {
      expect(twins[key]?.vehicles.sqlstate, key).toBe('PT409')
      expect(twins[key]?.parts.sqlstate, key).toBe('PT409')
      // Mismo mensaje; sólo cambia el nombre de la fase de cada sonda.
      const norm = (m: string | null | undefined) =>
        m?.replace(/«Sonda B2a [VP] A»/, '«fase»')
      expect(norm(twins[key]?.parts.message), key).toBe(
        norm(twins[key]?.vehicles.message),
      )
    }
  })

  it('el movimiento de un ítem con fase esperada vieja, suelto y en el lote', () => {
    const p = partItemStateProbe()
    expect(p.optimistic.stale.sqlstate).toBe('PT409')
    const stale = p.batch.expectedPerItem.rows.find((r) => !r.ok)
    expect(stale?.errorCode).toBe('PT409')
  })
})
