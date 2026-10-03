import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  sqlFunction,
  vehicleShowcaseProbe,
} from '../../../../test/sql-parity/catalog'

/**
 * La vitrina de un vehículo se publica con la clave `vehicles.showcase.write`, no
 * con un rol (migración `20261003120000`). Todo lo que se puede probar por
 * comportamiento sale de la sonda (`test/sql-parity/vehicle-showcase-probe.ts`:
 * actores reales dentro de un `BEGIN … ROLLBACK`); lo que una sonda no puede
 * probar —que la migración no abra una política de UPDATE, que no traiga más datos
 * que la clave— se fija contra el texto de la migración.
 *
 * Lo central: un asesor que NO creó el vehículo publica los tres orígenes, y la
 * RLS de las tres tablas sigue negándole el UPDATE de la fila entera.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = vehicleShowcaseProbe()
const ORIGINS = ['usa', 'china', 'office'] as const
const OK = { sqlstate: null, message: null, hint: null }

/** Sin `read`: la forma común de un resultado. */
function outcome(o: {
  sqlstate: string | null
  message: string | null
  hint: string | null
}) {
  return { sqlstate: o.sqlstate, message: o.message, hint: o.hint }
}

const migrationText = fs.readFileSync(
  path.join(MIGRATIONS_DIR, '20261003120000_vehicle_showcase_permission.sql'),
  'utf8',
)
const migrationBody = migrationText
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n')

describe('la clave', () => {
  it('la tienen owner, admin y advisor, y ningún otro rol de sistema', () => {
    expect(probe.keyHolders).toEqual(['admin', 'advisor', 'owner'])
  })

  it('la migración sólo inserta la clave y sus concesiones, por roles.key y de forma idempotente', () => {
    const inserts = [
      ...migrationBody.matchAll(/INSERT\s+INTO\s+"?public"?\."?(\w+)"?/gi),
    ].map((m) => m[1])
    expect(inserts.sort()).toEqual(['permissions', 'role_permissions'])
    expect(migrationBody.match(/ON CONFLICT[^;]*DO NOTHING/gi)).toHaveLength(2)
    expect(migrationBody).toContain(`"r"."key" = "m"."role_key"`)
  })
})

describe('no se abre ningún UPDATE sobre la fila entera', () => {
  it('la migración no crea, cambia ni borra una política ni un GRANT de tabla', () => {
    expect(migrationBody).not.toMatch(/\b(CREATE|ALTER|DROP)\s+POLICY\b/i)
    expect(migrationBody).not.toMatch(
      /\bGRANT\s+(UPDATE|ALL)[^;]*\bON\s+(TABLE\s+)?"?public"?\."?\w+"?\s+TO\b/i,
    )
  })

  it('un asesor que no creó la ficha sigue sin poder hacer UPDATE directo (0 filas) en los tres orígenes', () => {
    expect(probe.directRows).toEqual({ usa: 0, china: 0, office: 0 })
  })
})

describe('set_vehicle_showcase: el asesor que no creó el vehículo publica', () => {
  it('USA, China y Oficina: publicar, destacar, precio y nota se guardan, firmados por quien publica', () => {
    for (const origin of ORIGINS) {
      expect(outcome(probe.publish[origin]), origin).toEqual(OK)
      expect(probe.publish[origin].read, origin).toMatchObject({
        public_highlight: true,
        updatedByIsActor: true,
      })
    }
    expect(probe.publish.usa.read).toMatchObject({
      is_public: false,
      public_price_usd: 23456.5,
      public_price_note: 'nota',
    })
    expect(probe.publish.china.read).toMatchObject({
      is_public: true,
      public_price_usd: 34567,
      public_price_note: 'nota',
    })
    expect(probe.publish.office.read).toMatchObject({ is_public: true })
  })

  it('una clave presente con null es una escritura: borra el override y la nota', () => {
    for (const origin of ['usa', 'china'] as const) {
      expect(outcome(probe.clearOverride[origin]), origin).toEqual(OK)
      expect(probe.clearOverride[origin].read, origin).toEqual({
        public_price_usd: null,
        public_price_note: null,
      })
    }
  })

  it('ninguna otra columna de la fila cambia', () => {
    expect(probe.otherColumnsUntouched).toEqual({
      usa: true,
      china: true,
      office: true,
    })
  })
})

describe('lo que no es de vitrina se rechaza (22023), sin escribir', () => {
  it.each([
    ['otherField', 'El campo buy_now_price no se edita desde la vitrina.'],
    [
      'mixedFields',
      'El campo purchase_price_china no se edita desde la vitrina.',
    ],
    ['officePrice', 'El campo public_price_usd no se edita desde la vitrina.'],
    ['officeNote', 'El campo public_price_note no se edita desde la vitrina.'],
    ['emptyPatch', 'No hay nada para guardar.'],
    ['notObject', 'No hay nada para guardar.'],
    ['badBoolean', 'is_public tiene que ser verdadero o falso.'],
    ['negativePrice', 'El precio público tiene que ser un número no negativo.'],
    ['stringPrice', 'El precio público tiene que ser un número.'],
    ['badNote', 'La nota del precio tiene que ser un texto.'],
    ['badOrigin', 'Origen inválido: oficina.'],
    ['nullOrigin', 'Origen inválido: null.'],
  ])('%s', (key, message) => {
    const o = probe.rejected[key]
    expect(o?.sqlstate, key).toBe('22023')
    expect(o?.message, key).toBe(message)
  })
})

describe('quién no publica', () => {
  it('sin la clave: 42501, en las dos RPC', () => {
    expect(probe.noKey.sqlstate).toBe('42501')
    expect(probe.noKey.message).toBe(
      'No tenés permiso para publicar vehículos en el sitio.',
    )
    expect(probe.priceNoKey.sqlstate).toBe('42501')
  })

  it('con la cuenta bloqueada: 42501, aunque tenga la clave', () => {
    expect(probe.blocked.sqlstate).toBe('42501')
    expect(probe.blocked.message).toContain('bloqueada')
  })
})

describe('un vehículo en la papelera no se publica, con un mensaje que dice qué hacer', () => {
  it.each(ORIGINS)('%s', (origin) => {
    const o = probe.trashed[origin]
    expect(o.hint).toBe('en_papelera')
    expect(o.message).toBe(
      'El vehículo está en la papelera: restauralo para poder publicarlo en el sitio.',
    )
  })

  it('tampoco se le recalcula el precio público', () => {
    expect(probe.priceTrashed.hint).toBe('en_papelera')
  })

  it('un id que no existe se distingue de la papelera', () => {
    expect(probe.missing.hint).toBe('no_existe')
    expect(probe.missing.sqlstate).toBe('P0002')
  })
})

describe('apply_vehicle_public_price: el precio público se recalcula para quien no creó el vehículo', () => {
  it.each(ORIGINS)('%s: las seis columnas derivadas se escriben', (origin) => {
    expect(outcome(probe.price[origin]), origin).toEqual(OK)
    expect(probe.price[origin].read, origin).toMatchObject({
      blue: 10.5,
      official: 7,
      hasAt: true,
    })
  })

  it('el rango queda como se calculó', () => {
    expect(probe.price.usa.read).toMatchObject({ from: 10000, to: 12000 })
    expect(probe.price.china.read).toMatchObject({ from: 20000, to: 22000 })
    expect(probe.price.office.read).toMatchObject({ from: 30000, to: 32000 })
  })

  it('«sin precio» deja las seis columnas en NULL, nunca una sola', () => {
    expect(outcome(probe.priceNone)).toEqual(OK)
    expect(probe.priceNone.read).toEqual({
      from: null,
      to: null,
      blue: null,
      official: null,
      at: null,
      version: null,
    })
  })

  it.each([
    ['halfPair', 'El precio público lleva el desde y el hasta, o ninguno.'],
    ['inverted', 'El rango del precio público es inválido.'],
    ['negative', 'El rango del precio público es inválido.'],
    [
      'noRates',
      'Un precio público calculado lleva los dos tipos de cambio con que se calculó.',
    ],
    ['badOrigin', 'Origen inválido: x.'],
  ])('rechaza %s (22023)', (key, message) => {
    const o = probe.priceRejected[key]
    expect(o?.sqlstate, key).toBe('22023')
    expect(o?.message, key).toBe(message)
  })

  it('un id inexistente se rechaza como tal', () => {
    expect(probe.priceRejected['missing']?.hint).toBe('no_existe')
  })
})

describe('las dos RPC', () => {
  it('son DEFINER con search_path fijo', () => {
    for (const name of ['set_vehicle_showcase', 'apply_vehicle_public_price']) {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner, name).toBe(true)
      expect(fn.config, name).toContain('search_path=public')
    }
  })

  it('las dos exigen la clave real, antes de tocar nada', () => {
    for (const name of ['set_vehicle_showcase', 'apply_vehicle_public_price']) {
      const src = sqlFunction(name).src
      expect(src, name).toContain("has_permission('vehicles.showcase.write')")
      expect(src, name).toContain('assert_not_blocked')
      // Nunca por rol.
      expect(src, name).not.toMatch(/get_my_role|\bprofiles\b.*\brole\b/)
      // Sólo filas fuera de la papelera.
      expect(src, name).toContain('"deleted_at" is null')
    }
  })

  it('anon no ejecuta ninguna; authenticated sí', () => {
    expect(probe.acl).toEqual({
      anonExecute: false,
      authenticatedExecute: true,
    })
  })

  it('set_vehicle_showcase escribe sólo las cuatro columnas de vitrina (más el sello de edición)', () => {
    const src = sqlFunction('set_vehicle_showcase').src
    const assigned = new Set(
      [...src.matchAll(/^\s*"(\w+)" = /gm)].map((m) => m[1]),
    )
    expect([...assigned].sort()).toEqual([
      'is_public',
      'public_highlight',
      'public_price_note',
      'public_price_usd',
      'updated_at',
      'updated_by',
    ])
  })

  it('apply_vehicle_public_price escribe sólo las seis columnas del precio público derivado', () => {
    const src = sqlFunction('apply_vehicle_public_price').src
    const assigned = new Set(
      [...src.matchAll(/^\s*"(\w+)" = /gm)].map((m) => m[1]),
    )
    expect([...assigned].sort()).toEqual([
      'public_price_at',
      'public_price_blue',
      'public_price_from_usd',
      'public_price_official',
      'public_price_to_usd',
      'public_price_version_id',
    ])
  })
})
