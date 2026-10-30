import { describe, expect, it } from 'vitest'

import { sqlCheckConstraint } from '../../../../test/sql-parity/catalog'

import {
  EXCHANGE_MODES_BY_SOURCE,
  EXCHANGE_MODE_VISIBILITY_COLUMN,
  EXCHANGE_MODE_VALUES,
  type ExchangeMode,
} from './quote-settings'
import type { ImportSource } from '@/types/database'

/**
 * `EXCHANGE_MODES_BY_SOURCE` (`quote-settings.ts`) es la fuente única de qué
 * modo de cambio tiene lectura válida en cada origen — la usan el segmentado
 * del cotizador, los radios del ⚙ y la vista previa de
 * `/configuracion/cotizacion`. Pero esa lista es una promesa de TypeScript, y
 * `update_quote_constants` es `SECURITY DEFINER`: nada impide que alguien la
 * cambie sin tocar el CHECK que de verdad impide guardar un modo inválido en
 * `app_settings` (`app_settings_exchange_mode_{usa,china,office}_chk`,
 * `20260909010000_quote_exchange_mode_by_source.sql`).
 *
 * China admite los cuatro desde 20260914130000 (antes sólo `blue`/`unified`:
 * `total_usd_blue === total_usd` sigue siendo cierto siempre —
 * `china/lib/build-quote-china.ts` no cambió— pero `chinaNominalTotalUsd`
 * deriva un total "oficial" real desde `china_snapshot`, así que `official`/
 * `both` ya tienen algo que mostrar). El riesgo que este test cierra sigue
 * siendo el mismo en cualquier dirección: si alguien agrega un modo al array
 * de TypeScript sin tocar el CHECK correspondiente, la UI ofrecería una
 * opción que la base rechaza al guardar; si alguien lo relaja en SQL sin
 * tocar TypeScript, el ⚙ seguiría sin ofrecerlo pero un `PATCH` directo (o un
 * admin bypaseando la RPC) podría dejar un default en un modo que ninguna
 * pantalla sabe mostrar.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json` — ver la cabecera de
 * `test/sql-parity/catalog.ts`.
 */

const CHECK_BY_SOURCE = {
  usa: 'app_settings_exchange_mode_usa_chk',
  china: 'app_settings_exchange_mode_china_chk',
  office: 'app_settings_exchange_mode_office_chk',
  dealer: 'app_settings_exchange_mode_dealer_chk',
} as const satisfies Record<ImportSource, string>

const VISIBILITY_CHECK_BY_SOURCE = {
  usa: 'app_settings_visible_exchange_mode_usa_chk',
  china: 'app_settings_visible_exchange_mode_china_chk',
  office: 'app_settings_visible_exchange_mode_office_chk',
  dealer: 'app_settings_visible_exchange_mode_dealer_chk',
} as const satisfies Record<ImportSource, string>

/** Los valores `'a'` de `ARRAY['a'::text, 'b'::text]`, en el orden del SQL. */
function extractCheckValues(definition: string): string[] {
  const matches = [...definition.matchAll(/'([a-z]+)'/g)]
  if (matches.length === 0) {
    throw new Error(
      `No se pudo extraer ningún valor de "${definition}". ¿Cambió la forma del CHECK?`,
    )
  }
  return matches.map((m) => m[1] as string)
}

describe('EXCHANGE_MODES_BY_SOURCE en sync con los CHECK de app_settings', () => {
  it.each(Object.entries(CHECK_BY_SOURCE))(
    '%s: el CHECK admite exactamente los mismos modos que EXCHANGE_MODES_BY_SOURCE',
    (source, checkName) => {
      const { definition } = sqlCheckConstraint(checkName)
      const sqlValues = new Set(extractCheckValues(definition))
      const tsValues = new Set<ExchangeMode>(
        EXCHANGE_MODES_BY_SOURCE[source as keyof typeof CHECK_BY_SOURCE],
      )

      expect(sqlValues).toEqual(tsValues)
    },
  )

  it('quotes.exchange_mode admite exactamente el vocabulario global', () => {
    const { definition } = sqlCheckConstraint('quotes_exchange_mode_chk')
    expect(new Set(extractCheckValues(definition))).toEqual(
      new Set(EXCHANGE_MODE_VALUES),
    )
  })

  it.each(Object.entries(VISIBILITY_CHECK_BY_SOURCE))(
    '%s: el modo por defecto debe tener visible su propia opción',
    (sourceValue, checkName) => {
      const source = sourceValue as keyof typeof VISIBILITY_CHECK_BY_SOURCE
      const { definition } = sqlCheckConstraint(checkName)

      expect(definition).toContain(`CASE quote_exchange_mode_${source}`)
      for (const mode of EXCHANGE_MODES_BY_SOURCE[source]) {
        expect(definition).toContain(
          `WHEN '${mode}'::text THEN ${EXCHANGE_MODE_VISIBILITY_COLUMN[source][mode]}`,
        )
      }
      expect(definition).toContain('ELSE false')
    },
  )
})
