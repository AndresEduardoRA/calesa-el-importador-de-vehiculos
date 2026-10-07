import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Red «migraciones todo-o-nada» (docs/despliegue-repuestos.md §3.4): análisis
 * ESTÁTICO de que cada migración se aplica entera o no se aplica.
 *
 * La CLI manda cada archivo como un lote. Sin `BEGIN`, el lote es una
 * transacción implícita; con `BEGIN … COMMIT` es esa transacción explícita; con
 * VARIOS bloques, el primer `COMMIT` confirma lo hecho hasta ahí y, si falla uno
 * posterior, la migración queda a medias y sin registrar (medido contra una base
 * real: queda el primer bloque, y volver a empujar falla con «already exists»).
 * Un solo bloque explícito además protege cuando alguien pega el archivo en
 * `psql` sentencia por sentencia: un `DISABLE TRIGGER` no puede quedar sin su
 * `ENABLE`.
 *
 * Regla, para TODAS las migraciones de `supabase/migrations`: o bien UN
 * `BEGIN;` que abre el archivo y UN `COMMIT;` que lo cierra, o bien sólo
 * sentencias `ALTER TYPE … ADD VALUE IF NOT EXISTS` (idempotentes; el valor
 * nuevo no se puede usar en la misma transacción, y repetirlas es inocuo).
 * Hasta el aplastado del 2026-10-07 valía desde `20261001100000` (lo anterior
 * ya estaba aplicado); los tres archivos del aplastado también la cumplen, así
 * que no queda nada fuera.
 */
const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../supabase/migrations',
)

/** Sentencias de nivel de archivo, sin comentarios de línea. El `begin` de un
 *  cuerpo plpgsql no lleva `;` pegado, así que no se confunde con el `BEGIN;`. */
const topLevelLines = (sql: string): string[] =>
  sql
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('--'))

const ADD_VALUE =
  /^ALTER TYPE\s+"?public"?\."?\w+"?\s+ADD VALUE IF NOT EXISTS\s+'[^']+'\s*;$/i

const atomicityProblems = (sql: string): string[] => {
  const lines = topLevelLines(sql)
  const begins = lines.filter((l) => /^BEGIN\s*;$/i.test(l)).length
  const commits = lines.filter((l) => /^COMMIT\s*;$/i.test(l)).length
  const stray = lines.filter((l) => /^(ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(l))
  const problems: string[] = []
  if (begins === 0 && commits === 0) {
    const onlyAddValue = lines.every((l) => ADD_VALUE.test(l))
    if (!onlyAddValue) {
      problems.push(
        'no está envuelta en BEGIN; … COMMIT; (y no es sólo ALTER TYPE … ADD VALUE IF NOT EXISTS)',
      )
    }
    return problems
  }
  if (begins !== 1 || commits !== 1) {
    problems.push(
      `tiene ${begins} BEGIN y ${commits} COMMIT (tiene que ser 1 y 1)`,
    )
  }
  if (!/^BEGIN\s*;$/i.test(lines[0] ?? '')) {
    problems.push('la primera sentencia no es BEGIN;')
  }
  if (!/^COMMIT\s*;$/i.test(lines[lines.length - 1] ?? '')) {
    problems.push('la última sentencia no es COMMIT;')
  }
  if (stray.length > 0) {
    problems.push(`usa ${stray[0]} dentro del archivo`)
  }
  return problems
}

const migrations = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort()

describe('migraciones todo-o-nada', () => {
  it('hay migraciones en el alcance (el glob no quedó vacío)', () => {
    expect(migrations.length).toBeGreaterThan(0)
  })

  it('cada migración es un solo bloque o sólo ADD VALUE', () => {
    const problems = migrations.flatMap((f) =>
      atomicityProblems(readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8')).map(
        (p) => `${f}: ${p}`,
      ),
    )
    expect(problems).toEqual([])
  })
})

describe('el analizador no da falsos verdes', () => {
  it('rechaza varios bloques, falta de bloque y un COMMIT que no cierra', () => {
    const multi =
      'BEGIN;\ncreate table a(i int);\nCOMMIT;\nBEGIN;\nselect 1;\nCOMMIT;\n'
    expect(atomicityProblems(multi)).not.toEqual([])
    const bare =
      'ALTER TABLE x DISABLE TRIGGER t;\nselect 1;\nALTER TABLE x ENABLE TRIGGER t;\n'
    expect(atomicityProblems(bare)).not.toEqual([])
    const trailing = 'BEGIN;\nselect 1;\nCOMMIT;\nselect 2;\n'
    expect(atomicityProblems(trailing)).not.toEqual([])
  })

  it('acepta un solo bloque y los ADD VALUE idempotentes', () => {
    expect(atomicityProblems('-- c\nBEGIN;\nselect 1;\nCOMMIT;\n')).toEqual([])
    expect(
      atomicityProblems(
        `ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'x';\n`,
      ),
    ).toEqual([])
  })
})
