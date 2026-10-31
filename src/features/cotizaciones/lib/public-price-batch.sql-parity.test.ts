import { describe, expect, it } from 'vitest'

import {
  publicPriceBatchProbe,
  readMigration,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * El «recalcular todo» del precio público (`public-price-actions.ts`) escribe
 * cada página de id con UNA llamada a `apply_vehicle_public_prices` (migración
 * `20261030160000`). Lo que se puede probar por comportamiento sale de la
 * sonda (`test/sql-parity/public-price-batch-probe.ts`: actores reales dentro
 * de un `BEGIN … ROLLBACK`); lo que una sonda no puede probar —que la
 * migración no abra una política ni un GRANT de tabla, que la función siga
 * siendo una sola sentencia por origen— se fija contra el texto.
 *
 * Lo central: el lote entra entero o no entra, y la papelera no cuenta.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = publicPriceBatchProbe()
const ORIGINS = ['usa', 'china', 'office'] as const
const OK = { sqlstate: null, message: null }

function outcome(o: { sqlstate: string | null; message: string | null }) {
  return { sqlstate: o.sqlstate, message: o.message }
}

const PRICED_A = {
  from: 10000,
  to: 12000,
  blue: 10.5,
  official: 7,
  version: false,
  hasAt: true,
}
const PRICED_B = { ...PRICED_A, from: 20000, to: 22000, version: true }
const NONE = {
  from: null,
  to: null,
  blue: null,
  official: null,
  version: false,
  hasAt: false,
}

const migrationBody = readMigration(
  '20261030160000_precio_publico_por_lotes.sql',
)
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n')

describe('el lote entra entero, para quien no creó los vehículos', () => {
  it.each(ORIGINS)(
    '%s: tres filas (dos con precio, una sin), devuelve 3 y cada una queda como se mandó',
    (origin) => {
      const o = probe.batch[origin]
      expect(outcome(o), origin).toEqual(OK)
      expect(o.read, origin).toMatchObject({
        returned: 3,
        a: PRICED_A,
        b: PRICED_B,
        c: NONE,
      })
    },
  )

  it('ninguna otra columna de las filas cambia', () => {
    expect(probe.otherColumnsUntouched).toEqual({
      usa: true,
      china: true,
      office: true,
    })
  })

  it('un lote vacío devuelve 0 sin error', () => {
    expect(outcome(probe.empty)).toEqual(OK)
    expect(probe.empty.read).toMatchObject({ returned: 0 })
  })
})

describe('la papelera no cuenta', () => {
  it('una fila del lote en la papelera no se escribe, no se cuenta y no es un error', () => {
    expect(outcome(probe.trashedSkipped)).toEqual(OK)
    expect(probe.trashedSkipped.read).toMatchObject({
      returned: 2,
      trashed: NONE,
      a: PRICED_A,
    })
  })
})

describe('una fila inválida rechaza el lote entero (22023), sin escribir nada', () => {
  it.each([
    ['halfPair', 'El precio público lleva el desde y el hasta, o ninguno.'],
    ['inverted', 'El rango del precio público es inválido.'],
    ['negative', 'El rango del precio público es inválido.'],
    [
      'noRates',
      'Un precio público calculado lleva los dos tipos de cambio con que se calculó.',
    ],
    [
      'zeroRate',
      'Un precio público calculado lleva los dos tipos de cambio con que se calculó.',
    ],
    ['duplicateId', 'El lote repite un vehículo.'],
    ['nullId', 'Cada fila del lote lleva el id del vehículo.'],
    ['notArray', 'El lote de precios públicos tiene que ser una lista.'],
    ['nullRows', 'El lote de precios públicos tiene que ser una lista.'],
    ['badOrigin', 'Origen inválido: oficina.'],
    ['nullOrigin', 'Origen inválido: null.'],
  ])('%s', (key, message) => {
    const o = probe.rejected[key]
    expect(o?.sqlstate, key).toBe('22023')
    expect(o?.message, key).toBe(message)
  })

  it('dos filas válidas y una inválida: el error, y las dos válidas quedan como estaban', () => {
    expect(probe.atomic.sqlstate).toBe('22023')
    expect(probe.atomic.read).toBeNull()
  })

  it('el UPDATE de cada origen es UNA sentencia sobre jsonb_to_recordset', () => {
    const fn = sqlFunction('apply_vehicle_public_prices')
    expect(fn.securityDefiner).toBe(true)
    const updates = fn.src.match(/\bupdate\s+"public"\."\w+"\s+v\s+set\b/gi)
    expect(updates).toHaveLength(3)
    expect(
      fn.src.match(/from jsonb_to_recordset\("p_rows"\)/g)?.length,
    ).toBeGreaterThanOrEqual(3)
    expect(fn.src).toMatch(/where v\."id" = r\.id and v\."deleted_at" is null/)
  })
})

describe('quién no escribe', () => {
  it('sin la clave: 42501', () => {
    expect(probe.noKey.sqlstate).toBe('42501')
    expect(probe.noKey.message).toBe(
      'No tenés permiso para publicar vehículos en el sitio.',
    )
  })

  it('con la cuenta bloqueada: 42501, aunque tenga la clave', () => {
    expect(probe.blocked.sqlstate).toBe('42501')
    expect(probe.blocked.message).toContain('bloqueada')
  })

  it('anon no la ejecuta; authenticated sí', () => {
    expect(probe.acl).toEqual({
      anonExecute: false,
      authenticatedExecute: true,
    })
  })
})

describe('la página por id tiene su índice', () => {
  it.each([
    ['idx_vehicles_live_id', 'vehicles'],
    ['idx_catalog_vehicles_live_id', 'catalog_vehicles'],
    ['idx_office_vehicles_live_id', 'office_vehicles'],
  ])('%s: parcial sobre (id) WHERE deleted_at IS NULL', (index, table) => {
    expect(probe.indexes[index]).toBe(
      `CREATE INDEX ${index} ON public.${table} USING btree (id) WHERE (deleted_at IS NULL)`,
    )
  })
})

describe('la migración no abre nada más', () => {
  it('no crea, cambia ni borra una política ni un GRANT de tabla', () => {
    expect(migrationBody).not.toMatch(/\b(CREATE|ALTER|DROP)\s+POLICY\b/i)
    expect(migrationBody).not.toMatch(
      /\bGRANT\s+(UPDATE|ALL)[^;]*\bON\s+(TABLE\s+)?"?public"?\."?\w+"?\s+TO\b/i,
    )
  })
})
