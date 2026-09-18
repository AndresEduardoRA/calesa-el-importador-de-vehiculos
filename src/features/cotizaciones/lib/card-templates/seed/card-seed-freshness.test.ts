import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { cardSeedSourceDigest } from './card-seed-gen'

const SEED_PATH = path.join(
  __dirname,
  '../../../../../../supabase/seed/01_base.sql',
)

/**
 * El guard de `pnpm gen:card-seed` (docs/plantillas-cotizacion.md §7.1):
 * misma mecánica que `test/sql-parity/snapshot-freshness.test.ts`, pero para
 * el bloque de `quote_card_template_versions` de `supabase/seed/01_base.sql`
 * en vez del catálogo de Postgres. Si alguien edita las semillas TS
 * (`lib/card-templates/seed/{usa,china,office}.ts`) sin correr el generador,
 * el sha256 grabado en el marcador `GEN:CARD-SEED` del seed SQL queda
 * desactualizado y este test lo atrapa en rojo — sin eso, `supabase db
 * reset` sembraría una versión distinta de la que ve producción y nadie se
 * enteraría hasta verlo en la app.
 */
describe('el seed de plantillas de tarjeta no puede quedar rancio', () => {
  it('el sha256 grabado en supabase/seed/01_base.sql coincide con las semillas TS actuales', () => {
    const seed = fs.readFileSync(SEED_PATH, 'utf8')
    const match = /-- GEN:CARD-SEED sha256:(\S+)/.exec(seed)
    expect(
      match,
      'no encontré el marcador GEN:CARD-SEED en supabase/seed/01_base.sql',
    ).not.toBeNull()

    const recorded = match![1]
    const current = cardSeedSourceDigest()

    expect(
      recorded,
      'el seed quedó desactualizado — corré `pnpm gen:card-seed` y revisá el diff',
    ).toBe(current)
  })
})
