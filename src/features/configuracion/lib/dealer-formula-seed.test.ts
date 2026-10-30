import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { readMigration } from '../../../../test/sql-parity/catalog'

import { DEALER_FORMULA_KEYS } from './quote-formula'

/**
 * La v1 de la fórmula de Compra directa USA vive en DOS lugares que tienen que
 * moverse juntos: la migración que la inserta en producción
 * (`20261030120000_compra_directa_usa.sql`) y el espejo de producción que
 * siembra la base local (`supabase/seed/01_base.sql`, que trunca
 * `quote_formula_versions` y la vuelve a insertar con el mismo UUID). Si uno
 * cambia y el otro no, local y producción calculan con defaults distintos sin
 * que nada lo diga.
 *
 * La migración pisa encima las 15 claves compartidas con las de la USA
 * publicada en vivo cuando existe; acá se compara el literal, que es lo que
 * vale cuando no hay una USA publicada (la base local, antes del seed).
 */

const DEALER_V1_ID = 'ba8b286c-0bce-4868-971a-3c47d4c63d09'

function migrationLiteral(): Record<string, unknown> {
  const sql = readMigration('20261030120000_compra_directa_usa.sql')
  const match = sql.match(/-- dealer-v1-params\s*\n\s*'(\{[^']*\})'::jsonb/)
  if (match == null) {
    throw new Error(
      'No se encontró el literal marcado «-- dealer-v1-params» en la migración.',
    )
  }
  return JSON.parse(match[1] as string) as Record<string, unknown>
}

function seedRow(): Record<string, unknown> {
  const seed = fs.readFileSync(
    path.join(import.meta.dirname, '../../../../supabase/seed/01_base.sql'),
    'utf8',
  )
  const match = seed.match(
    new RegExp(
      `\\('${DEALER_V1_ID}', 'dealer', '1', 'published', '(\\{[^']*\\})'`,
    ),
  )
  if (match == null) {
    throw new Error(
      `No está la fila ${DEALER_V1_ID} (dealer v1) en supabase/seed/01_base.sql.`,
    )
  }
  return JSON.parse(match[1] as string) as Record<string, unknown>
}

describe('v1 de la fórmula de Compra directa USA', () => {
  it('la migración y el espejo del seed llevan los mismos params', () => {
    expect(seedRow()).toEqual(migrationLiteral())
  })

  it('trae exactamente las claves de DEALER_FORMULA_KEYS, todas numéricas', () => {
    const params = migrationLiteral()
    expect(Object.keys(params).sort()).toEqual([...DEALER_FORMULA_KEYS].sort())
    for (const value of Object.values(params)) {
      expect(typeof value === 'number' && Number.isFinite(value)).toBe(true)
    }
  })

  it('los defaults por contenedor son los de la hoja COTIZACIÓN (filas 80-111)', () => {
    expect(migrationLiteral()).toMatchObject({
      quote_dealer_transport_20: 9000,
      quote_dealer_hybrid_export_20: 1200,
      quote_dealer_transport_40: 5300,
      quote_dealer_hybrid_export_40: 600,
      quote_dealer_fees_percent: 0.1,
      quote_transfer_percent: 0.04,
      quote_dealer_crane: 1200,
      quote_dealer_commission: 1000,
      quote_dealer_documentation: 700,
    })
  })
})
