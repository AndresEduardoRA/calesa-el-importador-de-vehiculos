import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { MIGRATIONS_DIR } from '../../../../test/sql-parity/catalog'

/**
 * T2 (docs/flujos-por-origen.md §5.4, §10.2): tres funciones de la tanda de repuestos
 * sin desplegar se **redefinen desde su cuerpo vigente en `main`** —no se edita la
 * migración que las define—. Este test fija **qué cambió y nada más**: el cuerpo nuevo
 * es el vigente con unas líneas quitadas y otras agregadas, y las dos listas son
 * literales. Si alguien toca otra línea (el gate, el orden, la paginación, una clave
 * que no es de transporte), falla acá y obliga a decidirlo.
 *
 * Es un test **sobre el texto de las migraciones** a propósito, y no sobre el catálogo:
 * el cuerpo viejo ya no está en el catálogo, así que la única fuente de «lo que había»
 * es el archivo que lo definió (el mismo criterio que `vehicle-state-arrival.test.ts`
 * y `stale-threshold.sql-parity.test.ts`).
 *
 * **Por qué no son sólo inserciones.** §10.2 pide que «las líneas vigentes sobrevivan
 * enteras y en orden», y para `parts_contact_names` se cumple. Para las otras dos no se
 * puede: leer el transporte efectivo es cambiar de dónde se lee (`FROM part_items` →
 * `FROM part_item_transport`), no agregar una rama. Se dijo en
 * `docs/DECISIONES.md` (T2) y acá se lista exactamente qué sale y qué entra, como F1
 * hizo con el cron.
 *
 * La conducta nueva —leer lo heredado, el contenedor del vehículo, los nombres— la mide
 * la sonda de `part-item-transport.sql-parity.test.ts`; que los repuestos que no
 * viajan juntos den lo mismo que antes, también.
 */

const CURRENT = '20261003170000_part_item_travels_with_vehicle.sql'

function functionText(file: string, head: string): string {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
  const start = sql.indexOf(head)
  expect(start, `${file} no define ${head}`).toBeGreaterThanOrEqual(0)
  const end = sql.indexOf('\n$$;', start)
  return sql.slice(start, end)
}

const lines = (text: string) => text.split('\n').map((l) => l.trim())

/**
 * Lo que sale y lo que entra entre `before` y `after`, por subsecuencia común más larga
 * (no por emparejado voraz: una línea repetida puede estar en lo vigente y en lo
 * agregado), y si lo vigente que no se quitó sobrevive entero y en orden.
 */
function diff(before: string[], after: string[]) {
  const n = before.length
  const m = after.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  )
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] =
        before[i] === after[j]
          ? lcs[i + 1]![j + 1]! + 1
          : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
    }
  }
  const removed: string[] = []
  const added: string[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      i++
      j++
    } else if (j >= m || (i < n && lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) {
      removed.push(before[i]!)
      i++
    } else {
      added.push(after[j]!)
      j++
    }
  }
  return { removed, added }
}

function check(opts: {
  previous: string
  head: string
  removed: string[]
  added: string[]
}) {
  const before = lines(functionText(opts.previous, opts.head))
  const after = lines(functionText(CURRENT, opts.head))
  const d = diff(before, after)
  // Como conjuntos ordenados: con líneas repetidas el emparejado puede elegir
  // cualquiera de las dos, y eso no cambia lo que salió ni lo que entró.
  expect([...d.removed].sort()).toEqual([...opts.removed].sort())
  expect([...d.added].sort()).toEqual([...opts.added].sort())
}

describe('_part_item_field_is_set en T2: las seis claves de transporte leen la vista', () => {
  it('sale el FROM y las seis claves `i.<columna>`; entran el FROM con la vista y las seis `t.<columna>`; nada más', () => {
    check({
      previous: '20261002320000_part_stock.sql',
      head: 'CREATE OR REPLACE FUNCTION "public"."_part_item_field_is_set"(',
      removed: [
        "WHEN 'item.carrier'             THEN i.carrier_company_id IS NOT NULL",
        "WHEN 'item.container_number'    THEN NULLIF(BTRIM(i.container_number), '') IS NOT NULL",
        "WHEN 'item.origin_port'         THEN i.origin_port_id IS NOT NULL",
        "WHEN 'item.destination_port'    THEN i.destination_port_id IS NOT NULL",
        "WHEN 'item.departed_at'         THEN i.departed_at IS NOT NULL",
        "WHEN 'item.eta'                 THEN i.eta IS NOT NULL",
        'FROM public.part_items i',
      ],
      added: [
        "WHEN 'item.carrier'             THEN t.carrier_company_id IS NOT NULL",
        "WHEN 'item.container_number'    THEN NULLIF(BTRIM(t.container_number), '') IS NOT NULL",
        "WHEN 'item.origin_port'         THEN t.origin_port_id IS NOT NULL",
        "WHEN 'item.destination_port'    THEN t.destination_port_id IS NOT NULL",
        "WHEN 'item.departed_at'         THEN t.departed_at IS NOT NULL",
        "WHEN 'item.eta'                 THEN t.eta IS NOT NULL",
        'FROM public.part_items i LEFT JOIN public.part_item_transport t ON t.item_id = i.id',
      ],
    })
  })

  it('las otras ocho claves de `item.*`, `project.vehicle_arrived` y `project.client_paid` no se tocaron', () => {
    const after = functionText(
      CURRENT,
      'CREATE OR REPLACE FUNCTION "public"."_part_item_field_is_set"(',
    )
    for (const key of [
      "WHEN 'item.supplier'            THEN i.supplier_company_id IS NOT NULL",
      "WHEN 'item.courier'             THEN i.courier_company_id IS NOT NULL",
      "WHEN 'item.workshop'            THEN i.workshop_company_id IS NOT NULL",
      "WHEN 'item.us_warehouse'        THEN i.us_warehouse_company_id IS NOT NULL",
      "WHEN 'item.tracking_number'     THEN NULLIF(BTRIM(i.tracking_number), '') IS NOT NULL",
      "WHEN 'item.transport_mode'      THEN i.transport_mode_id IS NOT NULL",
      "WHEN 'item.workshop_arrived_at' THEN i.workshop_arrived_at IS NOT NULL",
      "WHEN 'item.price'               THEN i.price IS NOT NULL",
      "WHEN 'project.vehicle_arrived'  THEN EXISTS (",
      "WHEN 'project.client_paid'      THEN EXISTS (",
    ]) {
      expect(after, key).toContain(key)
    }
  })
})

describe('part_container_groups en T2: la hoja lee el transporte efectivo', () => {
  it('cambia UNA línea —de dónde lee, con el mismo alias— y el resto es literalmente el de siempre', () => {
    check({
      previous: '20261002320000_part_stock.sql',
      head: 'CREATE OR REPLACE FUNCTION "public"."part_container_groups"(',
      removed: ['from public.part_items i'],
      added: ['from public.part_item_transport i'],
    })
  })
})

describe('parts_contact_names en T2: también la naviera que un repuesto hereda', () => {
  it('sólo inserciones: una rama más, y todo lo vigente sobrevive entero y en orden', () => {
    check({
      previous: '20261003100000_part_quote_warehouse.sql',
      head: 'CREATE OR REPLACE FUNCTION "public"."parts_contact_names"(',
      removed: [],
      added: [
        'or exists (',
        'select 1',
        'from public.part_item_transport t',
        "where t.source = 'usa'",
        'and t.carrier_company_id = c.id',
        ')',
      ],
    })
  })
})
