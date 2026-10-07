import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  checkMigrationSql,
  createdObjects,
  formatViolation,
  RESTRICTIVE_PUBLIC_EXCEPTIONS,
  splitStatements,
  type AnonViolation,
} from './anon-grants'
import { LEGACY_ANON_KEYS, legacyAnonException } from './anon-legacy'
import { HISTORY_DIR, MIGRATIONS_DIR, SQUASH_FILES } from './catalog'

/**
 * Red «anon cerrado» (docs/DECISIONES.md, 2026-10-02): análisis ESTÁTICO de las
 * migraciones, a propósito independiente del entorno. En el stack local sano
 * `anon` no recibe privilegios por defecto (`anon=Dxtm`), así que un
 * `REVOKE … FROM anon` olvidado no se nota en `verify:leaks`; en un proyecto
 * alojado de Supabase sí concede, y ahí el hueco es real.
 *
 * Alcance: TODAS las migraciones de `supabase/migrations`. Hasta el aplastado
 * del 2026-10-07 eran las posteriores a `FIRST_GUARDED` —la correctiva
 * `20261002160000`, que cerró a anon lo que las anteriores dejaban sin un
 * REVOKE legible—; el aplastado puso el esquema entero en un archivo, así que
 * ahora se mira cada objeto. Los residuos de antes del corte que el aplastado
 * reproduce tal cual pasan sólo en `SQUASH_FILES` y sólo por nombre
 * (`anon-legacy.ts`); el historial prueba que ninguno estaba cubierto antes.
 * Su estado en producción lo mira `scripts/auditoria-anon-produccion.sql`.
 */

const FIRST_GUARDED = '20261002160000'
const FIXTURES_DIR = path.resolve(import.meta.dirname, 'fixtures/anon-grants')
const SQUASHED = new Set<string>(SQUASH_FILES)

const migrations = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort()

const violationsOf = (f: string): AnonViolation[] =>
  checkMigrationSql(readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'), f)

const fixture = (name: string): AnonViolation[] =>
  checkMigrationSql(
    readFileSync(path.join(FIXTURES_DIR, name), 'utf8'),
    `fixtures/${name}`,
  )

describe('anon cerrado en las migraciones', () => {
  it('hay migraciones en el alcance (el glob no quedó vacío)', () => {
    expect(migrations.length).toBeGreaterThan(0)
    for (const f of SQUASH_FILES) {
      expect(migrations).toContain(f)
    }
  })

  it('ninguna migración deja un hueco a anon (fuera de lo legado del aplastado, por nombre)', () => {
    const violations = migrations.flatMap((f) =>
      violationsOf(f).filter(
        (v) => !(SQUASHED.has(f) && legacyAnonException(v) != null),
      ),
    )
    expect(violations.map(formatViolation)).toEqual([])
  })
})

describe('lo legado del aplastado (anon-legacy.ts)', () => {
  it('cada excepción hace falta: no hay entradas de más', () => {
    const used = new Set(
      [...SQUASHED].flatMap((f) =>
        violationsOf(f).flatMap((v) => legacyAnonException(v) ?? []),
      ),
    )
    expect(LEGACY_ANON_KEYS.filter((k) => !used.has(k))).toEqual([])
  })

  it('ninguna nombra algo que la red ya cubría antes del aplastado (historial desde FIRST_GUARDED)', () => {
    const guarded = readdirSync(HISTORY_DIR)
      .filter((f) => f.endsWith('.sql') && f.slice(0, 14) >= FIRST_GUARDED)
      .sort()
    expect(guarded.length).toBeGreaterThan(0)
    const covered = new Set(
      guarded.flatMap((f) =>
        createdObjects(readFileSync(path.join(HISTORY_DIR, f), 'utf8')),
      ),
    )
    // Control positivo: las claves del historial tienen la misma forma que las
    // de las excepciones (tabla, función/aridad, tabla: política). Si dejaran
    // de coincidir, el cruce de abajo daría vacío sin probar nada.
    expect(covered).toContain('public.part_items')
    expect(covered).toContain('public.set_vehicle_shipment_transport/3')
    expect(covered).toContain(
      'public.vehicle_transport: vehicle_transport: leer desde repuestos',
    )
    expect(covered.size).toBeGreaterThan(200)
    const objectOf = (key: string): string => key.slice(key.indexOf(':') + 1)
    expect(LEGACY_ANON_KEYS.filter((k) => covered.has(objectOf(k)))).toEqual([])
  })
})

describe('el analizador no da falsos verdes (fixtures en negativo)', () => {
  it('detecta cada tipo de hueco en la migración falsa', () => {
    const v = fixture('bad-migration.sql')
    const byKind = (k: AnonViolation['kind']): string[] =>
      v.filter((x) => x.kind === k).map((x) => x.reason)

    expect(byKind('table-sin-revoke').join('|')).toMatch(/sin_revoke_tabla/)
    expect(byKind('table-sin-revoke').join('|')).toMatch(/solo_public/)
    expect(byKind('table-sin-revoke').join('|')).toMatch(/revoke_antes/)
    expect(byKind('function-sin-revoke').join('|')).toMatch(/fn_sin_revoke/)
    expect(byKind('function-sin-revoke').join('|')).toMatch(/fn_solo_public/)
    expect(byKind('function-sin-revoke').join('|')).toMatch(/fn_otra_aridad/)
    expect(byKind('reabre-anon').join('|')).toMatch(/reabierta/)
    expect(byKind('policy-sin-to')).toHaveLength(1)
    expect(byKind('policy-abierta')).toHaveLength(2)
    expect(byKind('indecidible').join('|')).toMatch(/REVOKE parcial/)
    expect(byKind('indecidible').join('|')).toMatch(/bloque DO/)
  })

  it('un REVOKE de un objeto no cubre a otro del mismo archivo', () => {
    const v = fixture('bad-migration.sql').filter(
      (x) => x.kind === 'table-sin-revoke',
    )
    expect(v.some((x) => /sin_revoke_tabla/.test(x.reason))).toBe(true)
    expect(v.some((x) => /cubierta_ok/.test(x.reason))).toBe(false)
  })

  it('una sobrecarga ambigua falla en vez de adivinar', () => {
    const v = fixture('ambiguous-overload.sql')
    expect(v.map((x) => x.kind)).toContain('indecidible')
  })

  it('un SQL que no se puede tokenizar falla en vez de pasar', () => {
    const v = checkMigrationSql(
      `CREATE TABLE public.x (a text); -- ok\nSELECT 'sin cerrar;`,
      'inline.sql',
    )
    expect(v).toHaveLength(1)
    expect(v[0]?.kind).toBe('indecidible')
  })

  it('un CREATE OR REPLACE sin su REVOKE a anon falla', () => {
    const v = fixture('bad-create-or-replace.sql')
    expect(v.map((x) => x.kind)).toEqual(['function-sin-revoke'])
  })

  it('un REVOKE armado en un DO dinámico falla (no se acepta ni se ignora)', () => {
    const kinds = fixture('bad-do-revoke.sql').map((x) => x.kind)
    expect(kinds).toContain('indecidible')
    expect(kinds).toContain('function-sin-revoke')
  })

  it('la excepción RESTRICTIVE vale sólo por nombre exacto y no es PERMISSIVE', () => {
    const v = fixture('restrictive-exception.sql')
    // (a) pasa; (b) y (c) fallan.
    expect(v.map((x) => [x.kind, x.line])).toEqual([
      ['policy-abierta', 8],
      ['policy-abierta', 11],
    ])
  })

  it('cada excepción RESTRICTIVE sigue existiendo en alguna migración', () => {
    const all = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .map((f) => readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'))
      .join('\n')
    for (const e of RESTRICTIVE_PUBLIC_EXCEPTIONS) {
      expect(all, e.policy).toContain(`CREATE POLICY "${e.policy}"`)
      expect(e.motivo).not.toBe('')
    }
  })

  it('la migración falsa en orden correcto no da nada', () => {
    expect(fixture('good-migration.sql')).toEqual([])
  })
})

describe('tokenizador', () => {
  it('no parte por ; dentro de literales, $$ ni comentarios', () => {
    const { statements, error } = splitStatements(
      `SELECT 'a;b'; -- c;d\n/* e;f */ CREATE FUNCTION f() RETURNS void AS $$ SELECT 1; SELECT 2; $$ LANGUAGE sql;`,
    )
    expect(error).toBeNull()
    expect(statements).toHaveLength(2)
  })
})
