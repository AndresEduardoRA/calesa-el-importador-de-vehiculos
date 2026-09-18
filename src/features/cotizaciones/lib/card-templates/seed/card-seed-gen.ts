import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

import { USA_CARD_TEMPLATE_V1 } from './usa'
import { CHINA_CARD_TEMPLATE_V1 } from './china'
import { OFFICE_CARD_TEMPLATE_V1 } from './office'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'

// ─────────────────────────────────────────────────────────────────────────
// Lógica pura de `scripts/gen-card-seed.ts` (docs/plantillas-cotizacion.md
// §7.1), separada del script para que `card-seed-freshness.test.ts` pueda
// importar `cardSeedSourceDigest` SIN arrastrar el efecto de lado de
// escribir `supabase/seed/01_base.sql` — mismo motivo por el que
// `snapshot-freshness.test.ts` importa de `test/sql-parity/catalog.ts` y no
// de `scripts/gen-sql-snapshot.ts`.
// ─────────────────────────────────────────────────────────────────────────

const SOURCE_TS_PATHS = ['usa.ts', 'china.ts', 'office.ts'].map((f) =>
  path.join(__dirname, f),
)

/** sha256 de las tres semillas TS, concatenadas en orden fijo. */
export function cardSeedSourceDigest(): string {
  const hash = createHash('sha256')
  for (const p of SOURCE_TS_PATHS) {
    hash.update(fs.readFileSync(p))
  }
  return hash.digest('hex')
}

function insertBlock(
  source: 'usa' | 'china' | 'office',
  definition: QuoteCardDefinition,
  legacyPath: string,
): string {
  const tag = `${source}_def`
  return [
    `  '${source}', 1, 'published',`,
    `  $${tag}$${JSON.stringify(definition)}$${tag}$::jsonb,`,
    `  'Versión inicial: traducción literal de ${legacyPath} (docs/plantillas-cotizacion.md).',`,
    `  now()`,
    `WHERE NOT EXISTS (SELECT 1 FROM "public"."quote_card_template_versions" WHERE import_source = '${source}')`,
  ].join('\n')
}

/** El SQL del `INSERT` completo, las tres v1, listo para pegar entre los
 *  marcadores `GEN:CARD-SEED` de `supabase/seed/01_base.sql`. */
export function buildCardSeedInsertSql(): string {
  return [
    'INSERT INTO "public"."quote_card_template_versions"',
    '  ("import_source", "version", "status", "definition", "note", "published_at")',
    'SELECT',
    insertBlock(
      'usa',
      USA_CARD_TEMPLATE_V1,
      'usa/components/quote/client-quote-result-image.tsx',
    ),
    '',
    'UNION ALL',
    '',
    'SELECT',
    insertBlock(
      'china',
      CHINA_CARD_TEMPLATE_V1,
      'china/components/quote/client-quote-result-image.tsx',
    ),
    '',
    'UNION ALL',
    '',
    'SELECT',
    insertBlock(
      'office',
      OFFICE_CARD_TEMPLATE_V1,
      'office/components/quote/client-quote-result-image.tsx',
    ).replace(/\)$/, ');'),
  ].join('\n')
}
