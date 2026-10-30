import { describe, expect, it } from 'vitest'

import { sqlCheckConstraint } from '../../../../test/sql-parity/catalog'

/**
 * Una Compra directa USA (`import_source = 'dealer'`) no tiene vehículo: es
 * sólo preventa, y cuando se compra se crea el vehículo USA y la final se
 * cotiza ahí. El cotizador no ofrece «final», la acción fuerza `kind =
 * 'preliminary'` y «Convertir en venta» está deshabilitado — pero el candado
 * es la base, y este test fija que siga ahí:
 *
 * - `quotes_dealer_preventa_chk`: dealer ⇒ preventa, con contenedor y sin
 *   ningún vehículo vinculado (USA, catálogo China ni Oficina).
 * - `quotes_final_requires_vehicle` sin rama para dealer: aunque alguien
 *   aflojara el CHECK de arriba, una final sin vehículo sigue sin entrar.
 * - `quotes_dealer_container_chk`: el contenedor es 20 o 40, y sólo en dealer.
 *
 * Lee el catálogo congelado (`test/sql-parity/schema-snapshot.json`).
 */

describe('Compra directa USA: sólo preventa, sin vehículo', () => {
  it('dealer es un import_source válido de quotes y de quote_formula_versions', () => {
    expect(
      sqlCheckConstraint('quotes_import_source_check').definition,
    ).toContain("'dealer'::text")
    expect(sqlCheckConstraint('qfv_import_source_chk').definition).toContain(
      "'dealer'::text",
    )
  })

  it('quotes_dealer_preventa_chk exige preventa, contenedor y ningún vehículo', () => {
    const { definition } = sqlCheckConstraint('quotes_dealer_preventa_chk')
    for (const piece of [
      "import_source <> 'dealer'::text",
      "kind = 'preliminary'::text",
      'dealer_container IS NOT NULL',
      'vehicle_id IS NULL',
      'catalog_vehicle_id IS NULL',
      'office_vehicle_id IS NULL',
    ]) {
      expect(definition).toContain(piece)
    }
  })

  it('quotes_final_requires_vehicle no tiene rama para dealer', () => {
    expect(
      sqlCheckConstraint('quotes_final_requires_vehicle').definition,
    ).not.toContain('dealer')
  })

  it('el contenedor es 20 o 40 y sólo existe en dealer', () => {
    const { definition } = sqlCheckConstraint('quotes_dealer_container_chk')
    expect(definition).toContain("import_source = 'dealer'::text")
    expect(definition).toMatch(/20.*40/)
  })
})
