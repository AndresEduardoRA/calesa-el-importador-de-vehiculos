import { describe, expect, it } from 'vitest'

import { viewColumnUsage, type SqlViewColumnUsage } from './catalog'

/**
 * docs/precio-publico.md §9 — «Del schema `web` no puede derivarse el
 * margen» — y §9.2, Red 1.
 *
 * La fórmula es afín en el costo base, así que publicar a la vez una BASE y
 * un PRECIO DERIVADO de esa base convierte el margen en un sistema de dos
 * ecuaciones con dos incógnitas que se resuelve con dos filas (§2.2, §9). Las
 * tres vistas hoja de `web` (`vehiculos_usa`, `vehiculos_china`,
 * `vehiculos_oficina`, desde 20260917130000) devuelven un precio derivado del
 * par materializado `public_price_from_usd`/`public_price_to_usd` — así que
 * ninguna puede, a la vez, LEER una de las cinco columnas de costo:
 * `catalog_vehicles.purchase_price_china`, `catalog_vehicles.fob_usd`,
 * `office_vehicles.min_price_usd`, `office_vehicles.sold_price_usd`,
 * `vehicles.buy_now_price`.
 *
 * «Leer», no «devolver en el SELECT final»: una vista que mete la columna de
 * costo dentro de una expresión con otro nombre, o detrás de un `CASE` que
 * nunca se alcanza en runtime, queda igual de agarrada — es la lección del
 * squash del 2026-09-07 aplicada acá (`information_schema.view_column_usage`
 * viene del catálogo, no del texto). Verificado contra la base local: un
 * `CASE WHEN false THEN buy_now_price ELSE NULL END` sigue marcando
 * `vehicles.buy_now_price` como leída. Es exactamente por qué
 * `compra_inmediata_usd` es `NULL::numeric(14,2)` fijo, sin ninguna
 * referencia a `buy_now_price` en el cuerpo de `vehiculos_usa`, en vez de un
 * `CASE` gateado por `show_price_ranges` (ver el comentario de
 * 20260917130000_public_price_range_web_contract.sql): un net que dependiera
 * del switch dejaría de proteger el día que alguien lo prenda.
 *
 * `web.vehiculos` (la unión) es un caso aparte: al leer vistas y no tablas,
 * su `view_column_usage` devuelve columnas de las TRES VISTAS HOJA (`table` =
 * `vehiculos_usa`/`vehiculos_china`/`vehiculos_oficina`), nunca de una tabla
 * base — verificado contra la base local: nada de `vehicles`/
 * `catalog_vehicles`/`office_vehicles` aparece ahí, sólo los tres nombres de
 * vista. Su assert es otro: que las tres vistas hoja referenciadas tengan
 * EXACTAMENTE el mismo conjunto de columnas entre sí, para que la unión no
 * pueda ganar o perder una columna para un solo origen sin que se note (ej.
 * agregar `precio_hasta_usd` a `vehiculos_usa` y olvidarla en el `UNION ALL`
 * de `vehiculos_china`).
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json` — ver la cabecera de `catalog.ts`.
 */

const FORBIDDEN_COST_COLUMNS: readonly SqlViewColumnUsage[] = [
  { table: 'catalog_vehicles', column: 'purchase_price_china' },
  { table: 'catalog_vehicles', column: 'fob_usd' },
  { table: 'office_vehicles', column: 'min_price_usd' },
  { table: 'office_vehicles', column: 'sold_price_usd' },
  { table: 'vehicles', column: 'buy_now_price' },
]

const LEAF_VIEWS = [
  'vehiculos_usa',
  'vehiculos_china',
  'vehiculos_oficina',
] as const

function key(c: SqlViewColumnUsage): string {
  return `${c.table}.${c.column}`
}

describe('web-price-leak: ninguna vista de web lee una columna de costo', () => {
  it.each(LEAF_VIEWS)(
    'web.%s no lee ninguna columna de la lista de costos prohibida',
    (view) => {
      const used = new Set(viewColumnUsage(view).map(key))
      const leaked = FORBIDDEN_COST_COLUMNS.filter((c) => used.has(key(c)))
      expect(leaked).toEqual([])
    },
  )

  it('web.vehiculos (la unión) lee sólo a través de las tres vistas hoja, con el mismo conjunto de columnas en las tres', () => {
    const usage = viewColumnUsage('vehiculos')

    const tablesRead = new Set(usage.map((c) => c.table))
    expect(tablesRead).toEqual(new Set(LEAF_VIEWS))

    const columnsPerLeaf = LEAF_VIEWS.map(
      (leaf) =>
        new Set(usage.filter((c) => c.table === leaf).map((c) => c.column)),
    )
    expect(columnsPerLeaf[1]).toEqual(columnsPerLeaf[0])
    expect(columnsPerLeaf[2]).toEqual(columnsPerLeaf[0])
  })
})
