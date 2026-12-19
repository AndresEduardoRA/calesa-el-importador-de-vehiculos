/* eslint-disable no-console */
/**
 * verify-card-templates (`docs/DECISIONES.md` › «Cotizaciones, fórmulas y tarjeta»)
 *
 * Recorre TODAS las filas de `quote_card_template_versions` —borrador,
 * publicada y archivadas— de la base local y corre `validateCardDefinition`
 * contra el catálogo de variables de su origen. Reporta, no arregla: una
 * plantilla archivada con una variable que ya no existe en el catálogo (por
 * ejemplo, se sacó un campo de un `XCardContext` al cambiar el motor) es
 * información histórica, no un error a corregir — el renderer ya la degrada
 * sola. Esto es sólo el reporte legible que le falta a esa historia.
 *
 * Se corre contra la base local vía `docker exec ... psql`. No modifica la
 * base: todo lo que hace es `SELECT`.
 *
 * Uso:  pnpm verify:card-templates
 */
import { execFileSync } from 'node:child_process'

import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import { CHINA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/china'
import { USA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/usa'
import { OFFICE_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/office'
import { DEALER_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/dealer'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import type { CardTemplateSource } from '@/features/cotizaciones/lib/card-templates/card-template-source'
import { stackLocal } from './lib/stack-local.mjs'

const CONTAINER = process.env.DB_CONTAINER ?? stackLocal().contenedorDb

const CARD_VARIABLES_BY_SOURCE: Record<CardTemplateSource, readonly string[]> =
  {
    china: Object.keys(CHINA_CARD_VARIABLES),
    usa: Object.keys(USA_CARD_VARIABLES),
    office: Object.keys(OFFICE_CARD_VARIABLES),
    dealer: Object.keys(DEALER_CARD_VARIABLES),
  }

interface Row {
  id: string
  import_source: string
  version: number
  status: string
  definition: unknown
}

function sql(query: string): Row[] {
  const out = execFileSync(
    'docker',
    [
      'exec',
      '-i',
      CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-X',
      '-q',
      '-t',
      '-A',
      '-c',
      `select coalesce(json_agg(t), '[]') from (${query}) t`,
    ],
    { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 },
  )
  return JSON.parse(out.trim()) as Row[]
}

const rows = sql(
  `select id, import_source, version, status, definition
     from public.quote_card_template_versions
    order by import_source, version`,
)

if (rows.length === 0) {
  console.error(
    'ERROR: quote_card_template_versions está vacía — ¿corriste `pnpm supabase db reset`?',
  )
  process.exit(2)
}

console.log(
  `verify:card-templates — ${rows.length} versión(es) en quote_card_template_versions\n`,
)

let anyDeadVariable = false

for (const row of rows) {
  const source = row.import_source as CardTemplateSource
  const allowed = CARD_VARIABLES_BY_SOURCE[source]
  const label = `${row.import_source} v${row.version} (${row.status}, ${row.id})`

  if (!allowed) {
    console.log(`  ✗ ${label}: origen desconocido "${row.import_source}"`)
    anyDeadVariable = true
    continue
  }

  const { errors } = validateCardDefinition(
    row.definition as QuoteCardDefinition,
    allowed,
    source,
  )
  const deadVariables = errors.filter((e) =>
    e.startsWith('variable fuera del catálogo'),
  )

  if (deadVariables.length === 0) {
    console.log(`  ✓ ${label}: sin variables muertas`)
    continue
  }

  anyDeadVariable = true
  console.log(`  ✗ ${label}: ${deadVariables.length} variable(s) muerta(s)`)
  for (const d of deadVariables) {
    console.log(`      ${d}`)
  }
}

console.log(
  `\n${anyDeadVariable ? '✗ hay variables fuera del catálogo — revisar arriba' : '✓ OK'}`,
)
// Reporta, no arregla (ver cabecera): nunca sale con código de error por una
// variable muerta en una plantilla archivada. Sólo si la tabla está vacía o
// el origen es desconocido, arriba, sale con 2.
process.exit(0)
