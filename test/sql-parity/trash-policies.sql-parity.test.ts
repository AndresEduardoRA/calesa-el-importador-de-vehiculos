import { describe, expect, it } from 'vitest'

import {
  sqlPolicy,
  tablePolicies,
  trashForeignKeys,
  trashProbe,
} from './catalog'
import {
  restrictiveTrashChildren,
  TRASH_FOREIGN_KEYS,
  TRASH_ORIGINS,
  TRASH_ROOTS,
  TRASH_TABLES,
} from './manifest'

/**
 * Red 3 de la papelera (docs/papelera-vehiculos.md §1.6): las políticas,
 * fijadas por nombre sobre el texto canónico de `pg_policies` — y, del lado
 * del comportamiento, lo que la sonda midió leyendo como un admin.
 *
 * Dos sentidos a la vez:
 *   - La RESTRICTIVE de cada raíz. Tiene que ser RESTRICTIVE: China y Oficina
 *     tienen una `FOR ALL` de admin que se suma con OR a la de lectura, así
 *     que un filtro puesto en la de lectura no le escondería nada a un admin.
 *   - Las SELECT de las imágenes, que TIENEN que seguir en `USING (true)`: el
 *     refcount de storage (§4) cuenta las filas de un vehículo en la papelera.
 *     Si alguien las "unifica" con el resto, esto es rojo antes de que se
 *     borre una foto compartida.
 *
 * Y los hijos (etapa 3b, §2.2): toda FK de `public` hacia una raíz, enumerada
 * del catálogo y clasificada en `TRASH_FOREIGN_KEYS`; la RESTRICTIVE de padre
 * de cada hijo con lector propio, fijada por texto; y la premisa de ese texto
 * (la lectura del padre es «todo lo vivo»). Lo que cada usuario ve de verdad lo
 * mide la sonda de hijos, en `trash-children.sql-parity.test.ts`.
 *
 * No necesita una base levantada: ver la cabecera de `catalog.ts`.
 */

const ROOTS = [
  'vehicles',
  'catalog_vehicles',
  'office_vehicles',
  'quotes',
] as const

const IMAGE_TABLES = [
  'catalog_vehicle_images',
  'office_vehicle_images',
] as const

describe('Red 3 — la RESTRICTIVE de cada raíz', () => {
  it.each(ROOTS)(
    '%s: «fuera de la papelera» es RESTRICTIVE, FOR SELECT, (deleted_at IS NULL), para todo rol',
    (table) => {
      expect(sqlPolicy(`${table}: fuera de la papelera`)).toEqual({
        table,
        command: 'SELECT',
        roles: ['public'],
        permissive: 'RESTRICTIVE',
        using: '(deleted_at IS NULL)',
        withCheck: null,
      })
    },
  )

  it('un admin ve cada raíz antes de la papelera y deja de verla después (sonda)', () => {
    // El texto de arriba no alcanza por sí solo: esto mide que la combinación
    // con las permisivas que existen de verdad (la FOR ALL de admin incluida)
    // esconde la fila.
    expect(trashProbe().rls).toEqual({
      usa: { before: true, after: false },
      china: { before: true, after: false },
      oficina: { before: true, after: false },
      cotizacion: { before: true, after: false },
    })
  })
})

describe('Red 3 — las imágenes quedan abiertas para el refcount (§4)', () => {
  it.each(IMAGE_TABLES)('%s: su SELECT sigue en USING (true)', (table) => {
    expect(sqlPolicy(`${table}: leer autenticado`)).toMatchObject({
      table,
      command: 'SELECT',
      permissive: 'PERMISSIVE',
      using: 'true',
    })
  })

  it.each(IMAGE_TABLES)(
    '%s: no tiene ninguna política RESTRICTIVE, con ningún nombre',
    (table) => {
      const restrictive = tablePolicies(table).filter(
        (p) => p.permissive === 'RESTRICTIVE',
      )
      expect(
        restrictive,
        `Una RESTRICTIVE sobre ${table} esconde las filas de un vehículo en la papelera al refcount de cleanupOrphan*: contaría 0 y borraría una foto que otro vehículo, o el restaurar, necesita.`,
      ).toEqual([])
    },
  )
})

const fks = trashForeignKeys()

/** La raíz de cada origen → sus hijos, según TRASH_TABLES. */
const childrenByRoot = new Map<string, readonly string[]>(
  TRASH_ORIGINS.map((o) => [TRASH_TABLES[o][0], TRASH_TABLES[o].slice(1)]),
)

describe('Red 3 — toda FK hacia una raíz está clasificada', () => {
  it('la enumeración del catálogo no está vacía', () => {
    // Un piso, no un manifiesto: si la consulta se rompiera y devolviera
    // cero FK, todo lo de abajo pasaría en vacío.
    expect(Object.keys(fks)).toEqual(
      expect.arrayContaining([
        'vehicle_payments.vehicle_id',
        'quote_reports.quote_id',
        'catalog_vehicle_images.catalog_vehicle_id',
      ]),
    )
    for (const fk of Object.values(fks)) {
      expect(TRASH_ROOTS).toContain(fk.parent)
    }
  })

  it('cada FK del catálogo tiene una decisión en TRASH_FOREIGN_KEYS', () => {
    const unclassified = Object.entries(fks)
      .filter(([key]) => !(key in TRASH_FOREIGN_KEYS))
      .map(([key, fk]) => `${key} → ${fk.parent} (ON DELETE ${fk.onDelete})`)
    expect(
      unclassified,
      'Decidí en test/sql-parity/manifest.ts (TRASH_FOREIGN_KEYS) qué hace la papelera con esta FK: ¿el hijo se esconde con su padre (restrictiva, y su política), viaja sin política, es un vínculo que se corta, o no es de la papelera? Sin decidir, sus filas siguen visibles con el padre en la papelera.',
    ).toEqual([])
  })

  it('ninguna decisión apunta a una FK que ya no existe', () => {
    const stale = Object.keys(TRASH_FOREIGN_KEYS).filter((key) => !(key in fks))
    expect(stale, 'Sacalas de TRASH_FOREIGN_KEYS').toEqual([])
  })

  it('los hijos (restrictiva y sin-politica) son exactamente los de TRASH_TABLES, bajo su raíz', () => {
    // TRASH_TABLES es de donde sale el regex de la Red 2: un hijo que no esté
    // ahí no obliga a clasificar a las DEFINER que lo leen.
    const fromFks = Object.entries(TRASH_FOREIGN_KEYS)
      .filter(([, d]) => d.kind === 'restrictiva' || d.kind === 'sin-politica')
      .map(([key]) => `${fks[key]?.parent ?? '?'} ← ${key.split('.')[0]}`)
      .sort()
    const fromTables = [...childrenByRoot.entries()]
      .flatMap(([root, children]) => children.map((c) => `${root} ← ${c}`))
      .sort()
    expect(fromFks).toEqual(fromTables)
  })
})

describe('Red 3 — la RESTRICTIVE de padre de cada hijo con lector propio (§2.2)', () => {
  it.each(restrictiveTrashChildren())(
    '$key: «$policy» es RESTRICTIVE, FOR SELECT, EXISTS al padre vivo, para todo rol',
    ({ key, table, column, policy }) => {
      const parent = fks[key]?.parent ?? ''
      const alias = parent.charAt(0)
      expect(sqlPolicy(policy)).toEqual({
        table,
        command: 'SELECT',
        roles: ['public'],
        permissive: 'RESTRICTIVE',
        using: `(EXISTS ( SELECT 1\n   FROM ${parent} ${alias}\n  WHERE ((${alias}.id = ${table}.${column}) AND (${alias}.deleted_at IS NULL))))`,
        withCheck: null,
      })
    },
  )

  it.each(restrictiveTrashChildren())(
    '$key es NOT NULL: el EXISTS no esconde huérfanos por accidente',
    ({ key }) => {
      expect(fks[key]?.notNull).toBe(true)
    },
  )

  it.each([
    ['vehicles: leer todos autenticado', 'vehicles', '(deleted_at IS NULL)'],
    ['quotes: leer', 'quotes', 'true'],
  ])(
    'la premisa: «%s» sigue siendo «todo lo vivo» para authenticated',
    (name, table, using) => {
      // El EXISTS de la RESTRICTIVE de padre corre con la RLS del padre. Si la
      // lectura del padre se restringiera por usuario, un hijo de un padre VIVO
      // desaparecería para quien pierde el padre. Antes de cambiarla, mover el
      // EXISTS a un helper SECURITY DEFINER que mire sólo deleted_at.
      expect(sqlPolicy(name)).toMatchObject({
        table,
        command: 'SELECT',
        roles: ['authenticated'],
        permissive: 'PERMISSIVE',
        using,
      })
    },
  )
})
