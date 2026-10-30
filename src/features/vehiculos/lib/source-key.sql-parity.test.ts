import { describe, expect, it } from 'vitest'

import {
  readMigration,
  sourceKeyProbe,
} from '../../../../test/sql-parity/catalog'
import { SOURCE_KEY_CASES } from './source-key.cases'
import { sourceKeyFromUrl } from './source-key'

/**
 * La clave de origen (`vehicles.source_key`, migración `20261030150000`) se
 * calcula en dos lugares: `public.vehicle_source_key` (SQL, la que llena la
 * columna) y `sourceKeyFromUrl` (TS, la que arma la clave que el lookup busca).
 * Si divergen, el lookup busca una clave que la base nunca guardó y el vehículo
 * «no está». Todo sale de la sonda (`test/sql-parity/source-key-probe.ts`: la
 * función de verdad, dentro de un `BEGIN … ROLLBACK`), así que no hace falta una
 * base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = sourceKeyProbe()

describe('vehicle_source_key (SQL) = sourceKeyFromUrl (TS)', () => {
  it('la sonda contestó todos los casos, en orden', () => {
    expect(probe.results.map((r) => r.input)).toEqual(
      SOURCE_KEY_CASES.map((c) => c.input),
    )
  })

  it.each(SOURCE_KEY_CASES.map((c, i) => ({ ...c, i })))(
    '$note',
    ({ input, key, i }) => {
      expect(probe.results[i]?.key).toBe(key)
      expect(sourceKeyFromUrl(input)).toBe(probe.results[i]?.key)
    },
  )
})

describe('el trigger mantiene la clave', () => {
  it('la calcula al insertar y la recalcula cuando cambia source_url', () => {
    expect(probe.trigger).toEqual({
      onInsert: 'iaai:45862440',
      onUpdateToCopart: 'copart:12345678',
      onUpdateToOtherAuction: null,
      onClearUrl: null,
      explicitKeyOverwritten: 'copart:87654321',
      insertWithoutUrl: null,
    })
  })
})

describe('el índice', () => {
  it('es parcial (vivos con clave) y NO único', () => {
    expect(probe.index.unique).toBe(false)
    expect(probe.index.definition).toContain('(source_key)')
    expect(probe.index.definition).toContain('deleted_at IS NULL')
    expect(probe.index.definition).toContain('source_key IS NOT NULL')
  })

  it('el lookup del panel (source_key = $1 AND deleted_at IS NULL) lo puede usar', () => {
    expect(probe.index.lookupUsesIndex).toBe(true)
  })

  it('la migración no crea un índice único sobre la clave', () => {
    const text = readMigration('20261030150000_clave_origen_vehiculos.sql')
    const code = text
      .split('\n')
      .filter((l) => !l.trimStart().startsWith('--'))
      .join('\n')
    expect(code).not.toMatch(/CREATE\s+UNIQUE\s+INDEX/i)
  })
})

describe('permisos', () => {
  it('la API lee la clave y no la escribe; anon no la ve', () => {
    expect(probe.acl).toEqual({
      anonExecute: false,
      authenticatedExecute: true,
      authenticatedSelect: true,
      authenticatedInsert: false,
      authenticatedUpdate: false,
      anonSelect: false,
    })
  })
})
