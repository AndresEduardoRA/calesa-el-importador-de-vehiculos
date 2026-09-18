/**
 * gen-card-seed — genera el bloque de `supabase/seed/01_base.sql` que
 * siembra las tres v1 de `quote_card_template_versions` (docs/
 * plantillas-cotizacion.md §7.1).
 *
 * POR QUÉ EXISTE. La definición vive en TypeScript (`lib/card-templates/
 * seed/{usa,china,office}.ts`) porque el test de frescura del renderer
 * (`seed-validate.test.ts`) la necesita sin base de datos. El seed SQL local
 * necesita la MISMA definición para que `supabase db reset` deje la base en
 * el estado que ve producción tras la migración. Dos copias de mano
 * divergen tarde o temprano — este generador es la elección entre las dos
 * que ofrecía la consigna: la TS es la fuente de verdad (la necesita el test
 * sin base), así que el SQL se deriva de ella, nunca al revés. El bloque se
 * regenera SIEMPRE desde la TS, y `card-seed-freshness.test.ts` falla en
 * rojo si alguien edita una sin correr esto.
 *
 * QUÉ HACE. Reemplaza el texto entre `-- GEN:CARD-SEED sha256:…` y
 * `-- /GEN:CARD-SEED` en `supabase/seed/01_base.sql` por un INSERT nuevo, con
 * el sha256 de los tres archivos TS grabado en el marcador.
 *
 * Uso:  pnpm gen:card-seed
 */
import fs from 'node:fs'
import path from 'node:path'

import {
  buildCardSeedInsertSql,
  cardSeedSourceDigest,
} from '../src/features/cotizaciones/lib/card-templates/seed/card-seed-gen'

const SEED_PATH = path.join(__dirname, '../supabase/seed/01_base.sql')
const MARKER_RE = /-- GEN:CARD-SEED sha256:\S+[\s\S]*?-- \/GEN:CARD-SEED/

const digest = cardSeedSourceDigest()
const block = `-- GEN:CARD-SEED sha256:${digest}\n${buildCardSeedInsertSql()}\n-- /GEN:CARD-SEED`

const seed = fs.readFileSync(SEED_PATH, 'utf8')

if (!MARKER_RE.test(seed)) {
  console.error(
    'gen-card-seed: no encontré los marcadores GEN:CARD-SEED en supabase/seed/01_base.sql',
  )
  process.exit(1)
}

fs.writeFileSync(SEED_PATH, seed.replace(MARKER_RE, block))

// eslint-disable-next-line no-console
console.log(`gen-card-seed: bloque regenerado, sha256 ${digest}`)
