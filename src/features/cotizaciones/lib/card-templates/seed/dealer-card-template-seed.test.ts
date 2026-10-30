import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { readMigration } from '../../../../../../test/sql-parity/catalog'

import { DEALER_CARD_TEMPLATE_V1 } from './dealer'

/**
 * La v1 de la tarjeta de Compra directa USA vive en TRES lugares que tienen que
 * moverse juntos: el TypeScript (`seed/dealer.ts`, lo que edita quien toca la
 * plantilla y lo que usan los tests y el golden), la migración que la inserta
 * en producción (`20261030130000_tarjeta_compra_directa_usa.sql`) y el espejo
 * que siembra la base local (`supabase/seed/01_base.sql`, que trunca
 * `quote_card_template_versions` y la vuelve a insertar con el mismo UUID). Si
 * uno cambia y los otros no, local y producción pintan tarjetas distintas sin
 * que nada lo diga.
 */

const DEALER_CARD_V1_ID = 'cd888f70-2b95-4ae1-a4b7-109c097d0081'

function migrationLiteral(): unknown {
  const sql = readMigration('20261030130000_tarjeta_compra_directa_usa.sql')
  const match = sql.match(
    /-- dealer-card-v1\s*\n\s*\$json\$([\s\S]*?)\$json\$::jsonb/,
  )
  if (match == null) {
    throw new Error(
      'No se encontró el literal marcado «-- dealer-card-v1» en la migración.',
    )
  }
  return JSON.parse(match[1] as string)
}

function seedRow(): unknown {
  const seed = fs.readFileSync(
    path.join(
      import.meta.dirname,
      '../../../../../../supabase/seed/01_base.sql',
    ),
    'utf8',
  )
  const match = seed.match(
    new RegExp(
      `\\('${DEALER_CARD_V1_ID}', 'dealer', '1', 'published', '(\\{.*?\\})', NULL, 'Versión inicial`,
    ),
  )
  if (match == null) {
    throw new Error(
      `No está la fila ${DEALER_CARD_V1_ID} (tarjeta dealer v1) en supabase/seed/01_base.sql.`,
    )
  }
  return JSON.parse(match[1] as string)
}

describe('v1 de la tarjeta de Compra directa USA', () => {
  it('la migración, el espejo del seed y el TypeScript llevan la misma definición', () => {
    const fromTs = JSON.parse(JSON.stringify(DEALER_CARD_TEMPLATE_V1))
    expect(migrationLiteral()).toEqual(fromTs)
    expect(seedRow()).toEqual(fromTs)
  })
})
