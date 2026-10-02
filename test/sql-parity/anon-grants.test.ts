import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  checkMigrationSql,
  formatViolation,
  RESTRICTIVE_PUBLIC_EXCEPTIONS,
  splitStatements,
  type AnonViolation,
} from './anon-grants'

/**
 * Red «anon cerrado» (docs/DECISIONES.md, 2026-10-02): análisis ESTÁTICO de las
 * migraciones, a propósito independiente del entorno. En el stack local sano
 * `anon` no recibe privilegios por defecto (`anon=Dxtm`), así que un
 * `REVOKE … FROM anon` olvidado no se nota en `verify:leaks`; en un proyecto
 * alojado de Supabase sí concede, y ahí el hueco es real.
 *
 * Alcance: migraciones desde `FIRST_GUARDED` en adelante — la correctiva
 * `20261002160000`, que cerró a anon lo que las anteriores dejaban sin un
 * REVOKE legible. Lo anterior es historia aplicada (no se edita); su estado en
 * producción lo mira `scripts/auditoria-anon-produccion.sql`.
 */

const FIRST_GUARDED = '20261002160000'
const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../supabase/migrations',
)
const FIXTURES_DIR = path.resolve(import.meta.dirname, 'fixtures/anon-grants')

const migrations = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql') && f.slice(0, 14) >= FIRST_GUARDED)
  .sort()

const fixture = (name: string): AnonViolation[] =>
  checkMigrationSql(
    readFileSync(path.join(FIXTURES_DIR, name), 'utf8'),
    `fixtures/${name}`,
  )

describe('anon cerrado en las migraciones', () => {
  it('hay migraciones en el alcance (el glob no quedó vacío)', () => {
    expect(migrations.length).toBeGreaterThan(0)
  })

  it('ninguna migración desde FIRST_GUARDED deja un hueco a anon', () => {
    const violations = migrations.flatMap((f) =>
      checkMigrationSql(readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'), f),
    )
    expect(violations.map(formatViolation)).toEqual([])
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
