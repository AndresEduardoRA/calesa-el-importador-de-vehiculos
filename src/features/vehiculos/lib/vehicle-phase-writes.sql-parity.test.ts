import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  columnInsertGrants,
  columnUpdateGrants,
  sqlPolicy,
} from '../../../../test/sql-parity/catalog'

/**
 * H1 de `docs/DECISIONES.md` › «Flujos por origen» (migración `20261004170000`): la fase de un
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
 * H15 (migración `20261005110000`) amplía el conjunto sin GRANT: la identidad, la
 * papelera y lo que gobierna una RPC tampoco se escriben por la API, ni por UPDATE
 * ni al nacer (INSERT por columna). `CLOSED_BY_UPDATE` y `CLOSED_BY_INSERT` nombran
 * cada columna con su motivo; el test que antes fijaba «sólo `current_state_id`»
 * fija ahora «`current_state_id` más ésas».
 *
 * La conducta (a4 y x1 de la auditoría: UPDATE directo e INSERT en una fase dan
 * 42501; y el PATCH y el INSERT de cada columna de H15) la miden `pnpm verify:leaks`,
 * bloques F34 y F37, contra la base. Esto lee el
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

/**
 * Las columnas que `authenticated` NO puede escribir por UPDATE, y por qué (H1 y H15).
 * Escribe cada una, y sólo ésa, una función `SECURITY DEFINER` de `postgres` o un trigger:
 * ninguna `action` de `src/` las manda en un `.update()`.
 */
const CLOSED_BY_UPDATE: Record<string, string> = {
  current_state_id: 'H1: la fase sólo la mueve change_vehicle_state',
  id: 'nadie: lo da uuid_generate_v4() al insertar',
  created_by: 'sólo el alta (INSERT); nada lo cambia después',
  deleted_at: 'la papelera: trash_vehicles, trash_restore, _trash_purge_one',
  deleted_by: 'la papelera: trash_vehicles, trash_restore, _trash_purge_one',
  trash_batch_id:
    'la papelera (con deleted_at: vehicles_trash_pair_chk las ata)',
  auction_auto_state_id:
    'nadie la escribe; la lee process_ended_auctions (a qué fase mueve)',
  auction_processed_at: 'process_ended_auctions',
  current_lead_id: 'link/unlink_vehicle_to_lead y la papelera',
  is_public: 'set_vehicle_showcase (la clave vehicles.showcase.write)',
  public_highlight: 'set_vehicle_showcase',
  public_price_usd: 'set_vehicle_showcase',
  public_price_note: 'set_vehicle_showcase',
  public_slug: 'el trigger vehicles_set_public_slug',
  source_key:
    'el trigger trg_vehicles_source_key, que la deriva de source_url (clave de origen)',
}

/**
 * Las columnas que `authenticated` NO puede escribir al INSERTAR (H15): nacen con su DEFAULT o
 * NULL. Las de `CLOSED_BY_UPDATE` menos las dos que el alta sí manda o que gobierna la política:
 * `created_by` (el alta lo manda y la política exige `= auth.uid()`) y `current_state_id` (la
 * política de H1 exige `IS NULL`; sigue siendo quien la gobierna).
 */
const CLOSED_BY_INSERT = Object.keys(CLOSED_BY_UPDATE).filter(
  (c) => c !== 'created_by' && c !== 'current_state_id',
)

/** Lo que `createVehicleFromForm` manda en su INSERT (vehiculos/actions/vehicle-crud.ts). */
const INSERTED_BY_SRC: readonly string[] = [
  ...WRITTEN_BY_SRC['la edición del vehículo']!.filter(
    (c) => c !== 'updated_by',
  ),
  ...WRITTEN_BY_SRC['las fotos']!,
  'created_by',
]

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

  it('toda columna de vehicles es escribible salvo las cerradas: una columna nueva sin GRANT UPDATE queda a la vista', () => {
    const columns = vehicleColumns()
    expect(columns).toContain('current_state_id')
    // Si falla con una columna que no está en CLOSED_BY_UPDATE: falta su
    // `GRANT UPDATE ("columna") ON "public"."vehicles" TO "authenticated"` en
    // la migración que la creó (y `pnpm gen:sql-snapshot`).
    expect(columns.filter((c) => !granted.includes(c)).sort()).toEqual(
      Object.keys(CLOSED_BY_UPDATE).sort(),
    )
  })

  it('ninguna columna cerrada la escribe una action de src/ por PostgREST (H15)', () => {
    const written = Object.values(WRITTEN_BY_SRC).flat()
    expect(
      Object.keys(CLOSED_BY_UPDATE).filter((c) => written.includes(c)),
    ).toEqual([])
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

describe('un vehículo USA nace sin identidad ni papelera ni vitrina ni lead ni subasta (H15)', () => {
  const inserted = columnInsertGrants('vehicles')

  it('`authenticated` no tiene GRANT INSERT sobre ninguna columna cerrada al nacer', () => {
    expect(inserted.filter((c) => CLOSED_BY_INSERT.includes(c))).toEqual([])
  })

  it('toda columna de vehicles es insertable salvo las cerradas: una columna nueva sin GRANT INSERT queda a la vista', () => {
    // Si falla con una columna que no está en CLOSED_BY_INSERT: falta su
    // `GRANT INSERT ("columna") ON "public"."vehicles" TO "authenticated"` en la
    // migración que la creó (y `pnpm gen:sql-snapshot`).
    expect(
      vehicleColumns()
        .filter((c) => !inserted.includes(c))
        .sort(),
    ).toEqual([...CLOSED_BY_INSERT].sort())
  })

  it('sigue insertable todo lo que manda el alta (createVehicleFromForm)', () => {
    expect(INSERTED_BY_SRC.filter((c) => !inserted.includes(c))).toEqual([])
  })

  it('`created_by` y `current_state_id` se gobiernan por la política, no por el privilegio', () => {
    expect(inserted).toContain('created_by')
    expect(inserted).toContain('current_state_id')
  })
})
