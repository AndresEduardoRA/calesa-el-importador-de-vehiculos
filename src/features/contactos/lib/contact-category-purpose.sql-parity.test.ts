import { describe, expect, it } from 'vitest'

import { sqlCheckConstraint } from '../../../../test/sql-parity/catalog'
import { CONTACT_CATEGORY_PURPOSE_VALUES } from './contact-category-purpose'

/**
 * `CONTACT_CATEGORY_PURPOSE_VALUES` es la lista que arma el `<select>` de
 * «Se usa como» (`categorias-screen.tsx`), pero la RLS de `contact_categories`
 * es `FOR ALL` sin política de escritura propia para esta columna: nada
 * impide un `UPDATE` directo (bypaseando el `<select>`) con un valor que
 * TypeScript nunca ofreció. El `CHECK` de la base
 * (`contact_categories_purpose_key_chk`, `20261001120000`) es la única puerta
 * real; este test cierra la misma clase de riesgo que
 * `quote-exchange-mode-by-source.sql-parity.test.ts`: si alguien agrega un
 * propósito al array de TypeScript sin tocar el CHECK, el selector ofrecería
 * un valor que la base rechaza al guardar.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json`.
 */
describe('CONTACT_CATEGORY_PURPOSE_VALUES en sync con contact_categories_purpose_key_chk', () => {
  it('el CHECK admite exactamente los mismos valores que el array de TypeScript', () => {
    const { definition } = sqlCheckConstraint(
      'contact_categories_purpose_key_chk',
    )
    const matches = [...definition.matchAll(/'([a-z_]+)'/g)]
    const sqlValues = new Set(matches.map((m) => m[1]))

    expect(sqlValues).toEqual(new Set(CONTACT_CATEGORY_PURPOSE_VALUES))
  })

  it('el CHECK sigue admitiendo NULL (categoría sin propósito marcado)', () => {
    const { definition } = sqlCheckConstraint(
      'contact_categories_purpose_key_chk',
    )
    expect(definition).toContain('IS NULL')
  })
})
