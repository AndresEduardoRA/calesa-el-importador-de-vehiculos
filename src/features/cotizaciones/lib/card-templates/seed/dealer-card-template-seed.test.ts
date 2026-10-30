import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { readMigration } from '../../../../../../test/sql-parity/catalog'

import { DEALER_CARD_TEMPLATE_V1, DEALER_CARD_TEMPLATE_V2 } from './dealer'

/**
 * La v1 y la v2 de la tarjeta de Compra directa USA vive en TRES lugares que tienen que
 * moverse juntos: el TypeScript (`seed/dealer.ts`, lo que edita quien toca la
 * plantilla y lo que usan los tests y el golden), la migración que la inserta
 * en producción (`20261030130000_tarjeta_compra_directa_usa.sql`) y el espejo
 * que siembra la base local (`supabase/seed/01_base.sql`, que trunca
 * `quote_card_template_versions` y la vuelve a insertar con el mismo UUID). Si
 * uno cambia y los otros no, local y producción pintan tarjetas distintas sin
 * que nada lo diga.
 */

const DEALER_CARD_V1_ID = 'cd888f70-2b95-4ae1-a4b7-109c097d0081'
const DEALER_CARD_V2_ID = 'cd888f70-2b95-4ae1-a4b7-109c097d0082'

function migrationLiteral(file: string, marker: string): unknown {
  const sql = readMigration(file)
  const match = sql.match(
    new RegExp(
      `-- ${marker}\\s*\\n\\s*\\$json\\$([\\s\\S]*?)\\$json\\$::jsonb`,
    ),
  )
  if (match == null) {
    throw new Error(
      `No se encontró el literal marcado «-- ${marker}» en la migración.`,
    )
  }
  return JSON.parse(match[1] as string)
}

function seedRow(id: string, version: string, status: string): unknown {
  const seed = fs.readFileSync(
    path.join(
      import.meta.dirname,
      '../../../../../../supabase/seed/01_base.sql',
    ),
    'utf8',
  )
  const match = seed.match(
    new RegExp(
      `\\('${id}', 'dealer', '${version}', '${status}', '(\\{.*?\\})', NULL, '(?:Versión inicial|Versión 2)`,
    ),
  )
  if (match == null) {
    throw new Error(
      `No está la fila ${id} (tarjeta dealer v${version}) en supabase/seed/01_base.sql.`,
    )
  }
  return JSON.parse(match[1] as string)
}

describe('las versiones de la tarjeta de Compra directa USA', () => {
  it('v1: la migración, el espejo del seed y el TypeScript llevan la misma definición', () => {
    const fromTs = JSON.parse(JSON.stringify(DEALER_CARD_TEMPLATE_V1))
    expect(
      migrationLiteral(
        '20261030130000_tarjeta_compra_directa_usa.sql',
        'dealer-card-v1',
      ),
    ).toEqual(fromTs)
    expect(seedRow(DEALER_CARD_V1_ID, '1', 'archived')).toEqual(fromTs)
  })

  it('v2: la migración, el espejo del seed y el TypeScript llevan la misma definición', () => {
    const fromTs = JSON.parse(JSON.stringify(DEALER_CARD_TEMPLATE_V2))
    expect(
      migrationLiteral(
        '20261030140000_tarjeta_compra_directa_usa_v2.sql',
        'dealer-card-v2',
      ),
    ).toEqual(fromTs)
    expect(seedRow(DEALER_CARD_V2_ID, '2', 'published')).toEqual(fromTs)
  })

  it('v2: el contenedor va arriba de todo y el título en el banner', () => {
    const [first, , third] = DEALER_CARD_TEMPLATE_V2.header
    expect(first?.id).toBe('contenedor')
    expect(JSON.stringify(first)).toContain('{{containerTitle}}')
    expect(third?.id).toBe('titulo')
    expect(JSON.stringify(third)).toContain('{{title}}')
    expect(JSON.stringify(third)).not.toContain('containerTitle')
  })
})
