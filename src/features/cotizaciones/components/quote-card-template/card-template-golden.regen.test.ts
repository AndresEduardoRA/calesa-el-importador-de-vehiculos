import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'vitest'
import { buildCardTemplateFixtures } from './card-template-fixtures'

/**
 * El generador de `card-template-golden.json` (docs/plantillas-cotizacion.md
 * §7.3), detrás de `pnpm gen:card-template-golden`.
 *
 * Vive como test en vez de como script de `scripts/` (el patrón de
 * `gen-sql-snapshot.ts`) por una razón mecánica: generar el golden necesita
 * renderizar el `QuoteCard` real, que es JSX (`.tsx`), y `jiti` —el
 * transformador que usan los scripts de `scripts/`— no lo soporta. Vitest sí,
 * porque ya lo prueba `card-template-golden.test.ts` corriendo en el mismo
 * proceso. `describe.skipIf` lo deja afuera de `pnpm test`: sólo escribe el
 * archivo cuando lo invoca `pnpm gen:card-template-golden`, con la variable
 * de entorno puesta a propósito.
 */
const RUN = process.env.GEN_CARD_TEMPLATE_GOLDEN === '1'

describe.skipIf(!RUN)('gen:card-template-golden', () => {
  it('regenera card-template-golden.json desde QuoteCard(SEED, context)', () => {
    const fixtures = buildCardTemplateFixtures()
    const golden = Object.fromEntries(fixtures.map((f) => [f.label, f.html]))
    const outPath = path.join(__dirname, 'card-template-golden.json')
    fs.writeFileSync(outPath, `${JSON.stringify(golden, null, 2)}\n`)
    // eslint-disable-next-line no-console
    console.log(
      `gen-card-template-golden: ${fixtures.length} fixtures escritas en ${outPath}`,
    )
  })
})
