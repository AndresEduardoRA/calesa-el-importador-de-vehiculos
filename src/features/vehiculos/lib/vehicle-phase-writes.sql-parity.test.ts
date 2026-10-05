import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  columnUpdateGrants,
  sqlPolicy,
} from '../../../../test/sql-parity/catalog'

/**
 * H1 de `docs/auditoria-coherencia.md` (migración `20261004170000`): la fase de un
 * vehículo USA sólo cambia por `change_vehicle_state`, como la de una unidad China y
 * la de un repuesto.
 *
 * Dos candados, los mismos que `part_items` (`part-projects.sql-parity.test.ts`):
 *
 *  1. UPDATE POR COLUMNA. `authenticated` no tiene `GRANT UPDATE` sobre
 *     `current_state_id` —ni el dueño—. La política de UPDATE no puede cerrarlo
 *     (no ve OLD), así que lo único que lo cierra es el privilegio, que Postgres
 *     chequea contra las columnas del `SET`: mandar la columna con el mismo valor
 *     también da 42501.
 *  2. INSERT SIN FASE. `"vehicles: insertar"` exige `current_state_id IS NULL`: el
 *     alta nace sin fase y la primera la pone la RPC (que exige un destino
 *     inicial, aplica el rol de la fase y deja su historial).
 *
 * Lo que se pagó, y por qué importan los otros dos tests: `vehicles` está en
 * producción y tiene escritores legítimos de las demás columnas. Si alguien
 * recorta el `GRANT` de más, se rompe una pantalla sin que ningún test de
 * pantalla lo note; por eso cada columna que `src/` escribe por PostgREST está
 * nombrada acá, con quién la escribe. Y una columna NUEVA de `vehicles` no es
 * editable por la API hasta que se le da su `GRANT UPDATE`: la lista del
 * catálogo sólo trae las que sí lo tienen, así que se compara contra las
 * columnas de los tipos generados (`pnpm gen:types`, que es el paso 1 de
 * «Tras un cambio de schema») y el test nombra la que falta.
 *
 * La conducta (a4 y x1 de la auditoría: UPDATE directo e INSERT en una fase dan
 * 42501) la mide `pnpm verify:leaks`, bloque F34, contra la base. Esto lee el
 * catálogo congelado: no necesita una base levantada (ver la cabecera de
 * `test/sql-parity/catalog.ts`).
 */

/**
 * Las columnas que `src/` escribe con un `UPDATE` por PostgREST (cliente del
 * usuario, `authenticated`). Las demás escrituras de `vehicles` son funciones
 * `SECURITY DEFINER` de `postgres` (`change_vehicle_state`, `process_ended_auctions`,
 * `link_vehicle_to_lead`, `trash_vehicles`, `set_vehicle_showcase`…) y no pasan por
 * ningún `GRANT`.
 */
const WRITTEN_BY_SRC: Record<string, readonly string[]> = {
  // `updateVehicleFromForm` (vehiculos/actions/vehicle-crud.ts)
  'la edición del vehículo': [
    'lot',
    'name',
    'vin',
    'year',
    'color',
    'transmission',
    'mileage',
    'location',
    'engine_type',
    'cylinders',
    'drivetrain',
    'fuel_type',
    'has_key',
    'title_code',
    'run_and_drive',
    'source_url',
    'platform',
    'auction_date',
    'auction_end_at',
    'yard_time_zone',
    'auction_note',
    'sale_status',
    'sale_flags',
    'buy_now_price',
    'estimated_retail_value',
    'primary_damage',
    'secondary_damage',
    'vehicle_type',
    'body_style',
    'updated_by',
  ],
  // `updateVehicleImages` (vehiculos/actions/actions.ts) y la edición
  'las fotos': [
    'image_url',
    'image_url_2',
    'image_url_3',
    'image_url_4',
    'image_url_5',
  ],
  // `writePublicPrice` y `recalculateAllUsaPublicPrices` (cotizaciones/public-price-actions.ts)
  'el precio público recalculado': [
    'public_price_from_usd',
    'public_price_to_usd',
    'public_price_version_id',
    'public_price_blue',
    'public_price_official',
    'public_price_at',
  ],
}

/** Las columnas de `vehicles` según los tipos generados (`Row`). */
function vehicleColumns(): string[] {
  const types = fs.readFileSync(
    path.resolve(import.meta.dirname, '../../../types/database.generated.ts'),
    'utf8',
  )
  const row =
    /\n {6}vehicles: \{\n {8}Row: \{\n([\s\S]*?)\n {8}\}\n {8}Insert: /.exec(
      types,
    )
  expect(
    row,
    'no se encontró Tables.vehicles.Row en database.generated.ts',
  ).not.toBeNull()
  return [...(row?.[1] ?? '').matchAll(/^ {10}(\w+)\??:/gm)].map((m) => m[1]!)
}

describe('la fase de un vehículo USA no se escribe por la API (H1)', () => {
  const granted = columnUpdateGrants('vehicles')

  it('`authenticated` no tiene GRANT UPDATE sobre current_state_id', () => {
    expect(granted).not.toContain('current_state_id')
  })

  it('toda columna de vehicles es escribible salvo la fase: una columna nueva sin GRANT UPDATE queda a la vista', () => {
    const columns = vehicleColumns()
    expect(columns).toContain('current_state_id')
    // Si falla con una columna distinta de `current_state_id`: falta su
    // `GRANT UPDATE ("columna") ON "public"."vehicles" TO "authenticated"` en
    // la migración que la creó (y `pnpm gen:sql-snapshot`).
    expect(columns.filter((c) => !granted.includes(c))).toEqual([
      'current_state_id',
    ])
  })

  it.each(Object.entries(WRITTEN_BY_SRC))(
    'sigue escribible por PostgREST todo lo que escribe %s',
    (_who, columns) => {
      expect(columns.filter((c) => !granted.includes(c))).toEqual([])
    },
  )
})

describe('un vehículo USA nace sin fase (H1)', () => {
  const insert = sqlPolicy('vehicles: insertar')

  it('"vehicles: insertar" exige current_state_id IS NULL', () => {
    expect(insert.command).toBe('INSERT')
    expect(insert.withCheck).toMatch(/current_state_id IS NULL/)
  })

  it('y conserva lo que ya exigía: rol, cuenta no bloqueada y created_by = quien inserta', () => {
    expect(insert.withCheck).toMatch(/get_my_role\(\)/)
    expect(insert.withCheck).toMatch(/is_blocked/)
    expect(insert.withCheck).toMatch(/created_by = auth\.uid\(\)/)
    expect(insert.roles).toEqual(['authenticated'])
  })
})
