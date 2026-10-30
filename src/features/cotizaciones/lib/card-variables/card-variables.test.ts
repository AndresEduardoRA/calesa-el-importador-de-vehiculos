import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CHINA_CARD_VARIABLES } from './china'
import { USA_CARD_VARIABLES } from './usa'
import { OFFICE_CARD_VARIABLES } from './office'
import { DEALER_CARD_VARIABLES } from './dealer'

/**
 * Compara el catálogo de TypeScript contra el array literal
 * `v_allowed_vars` de `validate_quote_card_definition`, por origen.
 *
 * Lee el TEXTO de la migración, no el catálogo deparseado de Postgres: a
 * diferencia de una expresión de política RLS (la doctrina de `sql-parity`,
 * ver `test/sql-parity/catalog.ts`), el cuerpo de una función `plpgsql` viaja
 * como un literal `$$…$$` que Postgres NO reformatea — así que el texto de la
 * migración es una fuente estable para esto. El comentario de la migración
 * dice con qué archivo tiene que coincidir cada array; este test es ese
 * contrato hecho código.
 */

// La función se redefinió al sumar Compra directa USA: la que manda es la última.
const MIGRATION_PATH = path.resolve(
  import.meta.dirname,
  '../../../../../supabase/migrations/20261030130000_tarjeta_compra_directa_usa.sql',
)

function extractAllowedVars(
  sql: string,
  source: 'china' | 'usa' | 'office' | 'dealer',
): string[] {
  const caseBlock = sql.match(
    /v_allowed_vars\s*:=\s*case p_source([\s\S]*?)end;/,
  )
  if (!caseBlock) {
    throw new Error('No se encontró el bloque v_allowed_vars en la migración')
  }
  const body = caseBlock[1]!
  const branchRe = new RegExp(`when '${source}' then array\\[([\\s\\S]*?)\\]`)
  const branch = body.match(branchRe)
  if (!branch) {
    throw new Error(`No se encontró la rama de ${source} en v_allowed_vars`)
  }
  return Array.from(branch[1]!.matchAll(/'([a-z_]+)'/g)).map((m) => m[1]!)
}

describe('catálogo de variables ↔ allowlist SQL', () => {
  const sql = fs.readFileSync(MIGRATION_PATH, 'utf8')

  it('china: TypeScript y SQL nombran exactamente el mismo conjunto', () => {
    const fromSql = extractAllowedVars(sql, 'china').toSorted()
    const fromTs = Object.keys(CHINA_CARD_VARIABLES).toSorted()
    expect(fromTs).toEqual(fromSql)
  })

  it('usa: TypeScript y SQL nombran exactamente el mismo conjunto', () => {
    const fromSql = extractAllowedVars(sql, 'usa').toSorted()
    const fromTs = Object.keys(USA_CARD_VARIABLES).toSorted()
    expect(fromTs).toEqual(fromSql)
  })

  it('office: TypeScript y SQL nombran exactamente el mismo conjunto', () => {
    const fromSql = extractAllowedVars(sql, 'office').toSorted()
    const fromTs = Object.keys(OFFICE_CARD_VARIABLES).toSorted()
    expect(fromTs).toEqual(fromSql)
  })

  it('dealer: TypeScript y SQL nombran exactamente el mismo conjunto', () => {
    const fromSql = extractAllowedVars(sql, 'dealer').toSorted()
    const fromTs = Object.keys(DEALER_CARD_VARIABLES).toSorted()
    expect(fromTs).toEqual(fromSql)
  })

  it('un origen desconocido no hereda la lista de ninguno (else vacío)', () => {
    expect(sql).toMatch(/else array\[\]::text\[\]\s+end;/)
  })
})
