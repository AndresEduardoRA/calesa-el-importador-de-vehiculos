import { describe, expect, it } from 'vitest'

import { catalogBlockedProbe, readMigration } from './catalog'
import {
  CATALOG_BLOCKED_BUCKETS,
  CATALOG_BLOCKED_TABLES,
} from './catalog-blocked-probe'

/**
 * Un admin o dueño BLOQUEADO no escribe el catálogo China ni el de Oficina por la API (docs/DECISIONES.md, 2026-11-05).
 * Antes de `20261105130000_catalogo_bloqueo.sql`, las 18 políticas de escritura pedían sólo `get_my_role() = ANY (admin,
 * owner)`, y `get_my_role()` no mira el bloqueo: lo frenaba la interfaz, no la base. Es lo mismo que dealer hace desde D1
 * (`dealer-catalog.sql-parity.test.ts`). Tres capas:
 *
 *  1. El TEXTO de cada política (lo captura la sonda: el snapshot no guarda las de storage): el rol de siempre Y no
 *     bloqueado, con `COALESCE(…, true)`; las de lectura, intactas.
 *  2. El COMPORTAMIENTO, que mide `catalog-blocked-probe.ts` con cada actor del seed.
 *  3. El texto de la migración: sólo `ALTER POLICY`, en un BEGIN … COMMIT.
 *
 * No necesita una base levantada: lee el catálogo congelado.
 */

const FILE = '20261105130000_catalogo_bloqueo.sql'

/** El predicado de rol de China y Oficina (dueño y admin). */
const ROLE_PREDICATE =
  "get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])"
/** Lo que suma la migración, tal como lo deparsea Postgres (con los espacios colapsados). */
const NOT_BLOCKED =
  'NOT COALESCE(( SELECT p.is_blocked FROM profiles p WHERE (p.id = auth.uid())), true)'

/** Las 18 políticas de escritura, con su tabla y su comando. */
const WRITE_POLICIES: Record<string, { table: string; cmd: string }> = {
  'catalog_vehicles: admin/owner gestionar': {
    table: 'public.catalog_vehicles',
    cmd: 'ALL',
  },
  'catalog_vehicle_images: admin/owner gestionar': {
    table: 'public.catalog_vehicle_images',
    cmd: 'ALL',
  },
  'catalog_vehicle_files: admin/owner gestionar': {
    table: 'public.catalog_vehicle_files',
    cmd: 'ALL',
  },
  'catalog_categories: admin/owner gestionar': {
    table: 'public.catalog_categories',
    cmd: 'ALL',
  },
  'office_vehicles: admin/owner gestionar': {
    table: 'public.office_vehicles',
    cmd: 'ALL',
  },
  'office_vehicle_images: admin/owner gestionar': {
    table: 'public.office_vehicle_images',
    cmd: 'ALL',
  },
  // El bucket `catalog` trae dos juegos que dicen lo mismo (uno con el rol suelto, otro en `(SELECT …)`): son permisivas,
  // así que cerrar uno solo no cerraba nada. Se cierran los dos.
  catalog_insert_admin: { table: 'storage.objects', cmd: 'INSERT' },
  catalog_insert_admin_owner: { table: 'storage.objects', cmd: 'INSERT' },
  catalog_update_admin: { table: 'storage.objects', cmd: 'UPDATE' },
  catalog_update_admin_owner: { table: 'storage.objects', cmd: 'UPDATE' },
  catalog_delete_admin: { table: 'storage.objects', cmd: 'DELETE' },
  catalog_delete_admin_owner: { table: 'storage.objects', cmd: 'DELETE' },
  catalog_files_insert_admin_owner: { table: 'storage.objects', cmd: 'INSERT' },
  catalog_files_update_admin_owner: { table: 'storage.objects', cmd: 'UPDATE' },
  catalog_files_delete_admin_owner: { table: 'storage.objects', cmd: 'DELETE' },
  office_insert_admin_owner: { table: 'storage.objects', cmd: 'INSERT' },
  office_update_admin_owner: { table: 'storage.objects', cmd: 'UPDATE' },
  office_delete_admin_owner: { table: 'storage.objects', cmd: 'DELETE' },
}

const squash = (text: string | null): string =>
  (text ?? '').replace(/\s+/g, ' ').trim()

/** Las de storage envuelven la función en `(SELECT …)` y las de tabla no: para comparar el MECANISMO se desenvuelve. */
const unwrapRole = (text: string): string =>
  text.replace('( SELECT get_my_role() AS get_my_role)', 'get_my_role()')

const bucketOf = (policy: string): string =>
  policy.startsWith('catalog_files_')
    ? 'catalog-files'
    : policy.startsWith('office_')
      ? 'office'
      : 'catalog'

describe('el texto: las 18 políticas de escritura piden el rol Y que no esté bloqueado', () => {
  const { catalog } = catalogBlockedProbe()

  it('las políticas de escritura de las seis tablas y los tres buckets son exactamente estas 18, todas permisivas y TO authenticated', () => {
    expect(Object.keys(catalog.writePolicies).sort()).toEqual(
      Object.keys(WRITE_POLICIES).sort(),
    )
    for (const [name, want] of Object.entries(WRITE_POLICIES)) {
      const p = catalog.writePolicies[name]
      expect(p, name).toMatchObject({
        table: want.table,
        cmd: want.cmd,
        permissive: 'PERMISSIVE',
        roles: ['authenticated'],
      })
    }
  })

  it.each(Object.keys(WRITE_POLICIES))(
    '%s: el rol de siempre (admin u owner) Y NOT COALESCE(is_blocked, true), en cada expresión que tiene',
    (name) => {
      const p = catalog.writePolicies[name]
      expect(p).toBeDefined()
      if (p == null) {
        return
      }
      // INSERT sólo tiene WITH CHECK, DELETE sólo USING; UPDATE y ALL los dos (salvo catalog_update_admin, que nunca tuvo
      // WITH CHECK: para UPDATE vale el USING).
      const expressions = [p.using, p.withCheck].filter(
        (e): e is string => e != null,
      )
      expect(expressions.length).toBeGreaterThan(0)
      for (const expression of expressions) {
        const text = unwrapRole(squash(expression))
        expect(text, name).toContain(ROLE_PREDICATE)
        expect(text, name).toContain(NOT_BLOCKED)
        expect(text, name).not.toContain('has_permission')
        if (p.table === 'storage.objects') {
          expect(text, name).toContain(`bucket_id = '${bucketOf(name)}'::text`)
        }
      }
    },
  )

  it('ninguna política de escritura de estas tablas y buckets deja de mirar el bloqueo (también una que se agregue mañana)', () => {
    expect(catalog.writePoliciesWithoutBlock).toBe(0)
  })

  it('las de lectura no se tocan: leer autenticado sigue USING true, los buckets públicos siguen TO public y ninguna mira el bloqueo', () => {
    for (const table of CATALOG_BLOCKED_TABLES) {
      expect(catalog.readPolicies[`${table}: leer autenticado`], table).toEqual(
        {
          table: `public.${table}`,
          cmd: 'SELECT',
          permissive: 'PERMISSIVE',
          roles: ['authenticated'],
          using: 'true',
          withCheck: null,
        },
      )
    }
    for (const [name, bucket] of [
      ['catalog_read_public', 'catalog'],
      ['catalog_select_public', 'catalog'],
      ['office_select_public', 'office'],
    ] as const) {
      expect(catalog.readPolicies[name], name).toMatchObject({
        roles: ['public'],
        using: `(bucket_id = '${bucket}'::text)`,
      })
    }
    expect(catalog.readPolicies.catalog_files_select_auth).toMatchObject({
      roles: ['authenticated'],
      using: "(bucket_id = 'catalog-files'::text)",
    })
    for (const table of ['catalog_vehicles', 'office_vehicles']) {
      expect(
        catalog.readPolicies[`${table}: fuera de la papelera`],
      ).toMatchObject({
        permissive: 'RESTRICTIVE',
        using: '(deleted_at IS NULL)',
      })
    }
    expect(Object.keys(catalog.readPolicies)).toHaveLength(12)
    for (const p of Object.values(catalog.readPolicies)) {
      expect(`${p.using ?? ''} ${p.withCheck ?? ''}`).not.toContain(
        'is_blocked',
      )
    }
  })
})

describe('el comportamiento: lo que mide la sonda con cada actor', () => {
  const probe = catalogBlockedProbe()
  const WRITERS = ['owner', 'admin']
  /** Los bloqueados (el admin y el dueño los bloquea la sonda) y el usuario sin fila en profiles. */
  const BLOCKED = ['adminBlocked', 'ownerBlocked', 'noProfile']
  /** El asesor sigue como antes: no escribe, bloqueado o no. */
  const ADVISORS = ['advisor', 'advisorBlocked']
  const AUTHENTICATED = [...WRITERS, ...BLOCKED, ...ADVISORS]

  it('get_my_role() sigue diciendo «admin» y «owner» de los bloqueados: lo que los frena es la política; sin perfil es NULL', () => {
    expect(probe.facts).toMatchObject({
      'getMyRole/adminBlocked': 'admin',
      'isBlocked/adminBlocked': true,
      'getMyRole/ownerBlocked': 'owner',
      'isBlocked/ownerBlocked': true,
      'getMyRole/noProfile': null,
      'isBlocked/noProfile': null,
      'getMyRole/admin': 'admin',
      'isBlocked/admin': false,
      'getMyRole/owner': 'owner',
      'isBlocked/owner': false,
    })
  })

  describe.each(CATALOG_BLOCKED_TABLES)('%s', (table) => {
    it.each(WRITERS)('%s escribe (alta, edición y baja)', (actor) => {
      for (const op of ['insert', 'update', 'delete']) {
        expect(
          probe.rls[`${actor}/${table}/${op}`],
          `${actor}/${table}/${op}`,
        ).toMatchObject({ sqlstate: null, rows: 1 })
      }
    })

    it.each([...BLOCKED, ...ADVISORS])(
      '%s no escribe: el alta da 42501 y la edición y la baja no tocan ninguna fila',
      (actor) => {
        expect(
          probe.rls[`${actor}/${table}/insert`]?.sqlstate,
          `${actor}/${table}/insert`,
        ).toBe('42501')
        for (const op of ['update', 'delete']) {
          expect(
            probe.rls[`${actor}/${table}/${op}`],
            `${actor}/${table}/${op}`,
          ).toMatchObject({ sqlstate: null, rows: 0 })
        }
      },
    )

    it('leer lo hace cualquier autenticado, bloqueados y sin perfil incluidos (la lectura no mira el bloqueo)', () => {
      for (const actor of AUTHENTICATED) {
        expect(
          probe.rls[`${actor}/${table}/select`],
          `${actor}/${table}/select`,
        ).toMatchObject({ sqlstate: null, rows: 1 })
      }
    })

    it('anon no lee ni escribe: ni siquiera tiene el GRANT (42501)', () => {
      for (const op of ['select', 'insert', 'update', 'delete']) {
        expect(probe.rls[`anon/${table}/${op}`]?.sqlstate).toBe('42501')
      }
    })
  })

  describe.each(CATALOG_BLOCKED_BUCKETS)(
    'storage.objects del bucket %s',
    (bucket) => {
      it.each(WRITERS)('%s sube, modifica y borra', (actor) => {
        for (const op of ['insert', 'update', 'delete']) {
          expect(
            probe.storage[`${actor}/${bucket}/${op}`],
            `${actor}/${bucket}/${op}`,
          ).toMatchObject({ sqlstate: null, rows: 1 })
        }
      })

      it.each([...BLOCKED, ...ADVISORS, 'anon'])(
        '%s no sube (42501), ni modifica ni borra (0 filas)',
        (actor) => {
          expect(
            probe.storage[`${actor}/${bucket}/insert`]?.sqlstate,
            `${actor}/${bucket}/insert`,
          ).toBe('42501')
          for (const op of ['update', 'delete']) {
            expect(
              probe.storage[`${actor}/${bucket}/${op}`],
              `${actor}/${bucket}/${op}`,
            ).toMatchObject({ sqlstate: null, rows: 0 })
          }
        },
      )

      it('leer: cualquier autenticado; anon sólo en los buckets públicos (catalog y office), no en catalog-files', () => {
        for (const actor of AUTHENTICATED) {
          expect(
            probe.storage[`${actor}/${bucket}/select`],
            `${actor}/${bucket}/select`,
          ).toMatchObject({ sqlstate: null, rows: 1 })
        }
        expect(probe.storage[`anon/${bucket}/select`]).toMatchObject({
          sqlstate: null,
          rows: bucket === 'catalog-files' ? 0 : 1,
        })
      })
    },
  )

  it('la vitrina: anon ve la ficha China y la de Oficina, con su foto, por las vistas de web', () => {
    expect(probe.vitrina).toEqual({
      china: { sqlstate: null, message: null, rows: 1 },
      chinaPhoto: { sqlstate: null, message: null, rows: 1 },
      oficina: { sqlstate: null, message: null, rows: 1 },
      oficinaPhoto: { sqlstate: null, message: null, rows: 1 },
      todas: { sqlstate: null, message: null, rows: 2 },
    })
  })
})

describe('la migración: sólo ALTER POLICY, en un BEGIN … COMMIT', () => {
  const code = (): string =>
    readMigration(FILE)
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')

  it('es un solo BEGIN … COMMIT', () => {
    const sql = readMigration(FILE)
    expect(sql.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(sql.match(/^COMMIT;$/gm)).toHaveLength(1)
  })

  it('altera las 18 políticas por su nombre, y nada más: ni CREATE/DROP POLICY, ni get_my_role(), ni GRANT, ni TO', () => {
    const sql = code()
    const altered = [
      ...sql.matchAll(/^ALTER POLICY ("[^"]+"|\w+) ON ([\w.]+)/gm),
    ].map((m) => m[1]?.replace(/"/g, ''))
    expect(altered.sort()).toEqual(Object.keys(WRITE_POLICIES).sort())
    expect(sql).not.toMatch(/\b(CREATE|DROP)\s+POLICY\b/i)
    expect(sql).not.toMatch(/FUNCTION\s+public\.get_my_role/i)
    expect(sql).not.toMatch(/\b(GRANT|REVOKE)\b/i)
    expect(sql).not.toMatch(/\bTO\s+(public|anon|authenticated)\b/i)
  })

  it('cada ALTER suma el mismo NOT COALESCE((SELECT p.is_blocked …), true) que las de dealer', () => {
    const statements = code()
      .split(/;\s*\n/)
      .filter((s) => /ALTER POLICY/.test(s))
    expect(statements).toHaveLength(18)
    for (const statement of statements) {
      expect(statement.replace(/\s+/g, ' ')).toContain(
        'NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true)',
      )
    }
  })
})
