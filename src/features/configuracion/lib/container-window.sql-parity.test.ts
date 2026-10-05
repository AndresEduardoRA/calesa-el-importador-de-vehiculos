import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  migrationFiles,
  sqlFunction,
  sqlTrigger,
  loadSnapshot,
} from '../../../../test/sql-parity/catalog'

/**
 * H9 de `docs/auditoria-coherencia.md` (migración `20261005120000`): un interruptor POR FASE dice en
 * qué fases se puede asignar un contenedor —y en USA la referencia de embarque—, en los tres
 * flujos (`allows_container_assignment`). Fuera de ellas el contenedor no se pone, no se cambia ni
 * se vacía; lo que ya tenía se conserva.
 *
 * Lo que este archivo fija —sin base levantada, del catálogo congelado y del texto de la
 * migración— es lo que la conducta necesita para no divergir:
 *
 *  1. **Es aditiva y el valor inicial es «se puede».** Tres columnas `DEFAULT true NOT NULL` y
 *     ninguna sentencia que toque datos: ninguna asignación que hoy pasa empieza a fallar.
 *  2. **Los triggers están donde tienen que estar**, con sus eventos. El de Repuestos tiene que
 *     dispararse DESPUÉS de `trg_part_items_transport_follows` (T2): compara con lo que ése deja en
 *     `NEW` al pasar o quitar «Viaja con el vehículo».
 *  3. **Qué gobierna cada flujo, y qué no.** USA: contenedor y referencia (booking / BL); China:
 *     contenedor y referencia desde el paso de Embarques (`20261005140000`, decisión del dueño
 *     posterior a H9; antes sólo el contenedor); Repuestos: el contenedor EFECTIVO. Un upsert sobre una fila existente lo
 *     decide el BEFORE UPDATE, no el BEFORE INSERT. Las acciones referenciales
 *     (`pg_trigger_depth() > 1`) y un repuesto en stock no se rechazan.
 *  4. **`_part_project_container` es el JOIN de la vista `part_item_transport`**, el que decide qué
 *     contenedor ve un repuesto que viaja con su vehículo o su unidad.
 *  5. **`set_china_container_transport` gana UNA inserción** sobre el cuerpo de C4, y la
 *     definición de H9 es la que gobierna.
 *  6. **Nada de lo que no se tocaba se tocó**: las tres RPC de cambio de fase, `shipments` y
 *     `shipment_vehicles` no aparecen en la migración, y las tres RPC de «editar una fase»
 *     (`update_vehicle_state`, `update_china_unit_state`, `update_part_state`) tampoco: la marca se
 *     escribe con `set_phase_container_window`.
 *  7. **Cerrado a `anon`**, estático y con firma completa.
 *
 * La conducta —rechaza poner, cambiar y vaciar fuera de la ventana por la API en los tres flujos,
 * y pasa dentro— la mide `pnpm verify:leaks`, bloque F38, contra la base.
 */

const MIGRATION = '20261005120000_container_window_by_phase.sql'
const migrationText = fs.readFileSync(
  path.join(MIGRATIONS_DIR, MIGRATION),
  'utf8',
)

/** La migración sin sus comentarios de línea: lo que de verdad se ejecuta. */
const code = migrationText
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n')

const squash = (text: string) => text.replace(/\s+/g, '')
const normalize = (text: string) =>
  squash(text.replaceAll('"', '')).toLowerCase()

describe('H9 es aditiva y el valor inicial es «se puede»', () => {
  it('suma la marca a las tres tablas de fases con DEFAULT true NOT NULL', () => {
    for (const table of [
      'vehicle_states',
      'china_unit_states',
      'part_states',
    ]) {
      expect(code).toMatch(
        new RegExp(
          `ALTER TABLE public\\.${table}\\s+ADD COLUMN allows_container_assignment boolean DEFAULT true NOT NULL;`,
        ),
      )
    }
  })

  it('no toca datos ni borra nada: ningún UPDATE, DELETE, DROP ni cambio de columna existente', () => {
    // Lo único que escribe filas es la RPC (dentro de un CREATE FUNCTION). Fuera de las funciones,
    // nada. Se recorta lo que va entre $$ … $$.
    const outsideFunctions = code.replace(/\$\$[\s\S]*?\$\$/g, '')
    expect(outsideFunctions).not.toMatch(/\bUPDATE\s+public\./i)
    expect(outsideFunctions).not.toMatch(/\bDELETE\s+FROM\b/i)
    expect(outsideFunctions).not.toMatch(/\bINSERT\s+INTO\b/i)
    expect(outsideFunctions).not.toMatch(/\bDROP\b/i)
    expect(outsideFunctions).not.toMatch(/\bALTER\s+COLUMN\b/i)
    expect(outsideFunctions).not.toMatch(
      /\bSET\s+allows_container_assignment\s*=\s*false/i,
    )
  })

  it('es una sola transacción', () => {
    expect(code.trim().startsWith('BEGIN;')).toBe(true)
    expect(code.trim().endsWith('COMMIT;')).toBe(true)
  })
})

describe('los triggers', () => {
  it('USA: BEFORE INSERT, UPDATE y DELETE sobre vehicle_transport', () => {
    const t = sqlTrigger('trg_vehicle_transport_container_window')
    expect(t.table).toBe('vehicle_transport')
    expect(t.timing).toBe('BEFORE')
    expect([...t.events].sort()).toEqual(['DELETE', 'INSERT', 'UPDATE'])
    expect(t.execFunction).toBe('vehicle_container_window')
    expect(t.enabled).toBe(true)
  })

  it('China: BEFORE INSERT, UPDATE y DELETE sobre china_unit_transport', () => {
    const t = sqlTrigger('trg_china_unit_transport_container_window')
    expect(t.table).toBe('china_unit_transport')
    expect(t.timing).toBe('BEFORE')
    expect([...t.events].sort()).toEqual(['DELETE', 'INSERT', 'UPDATE'])
    expect(t.execFunction).toBe('china_unit_container_window')
  })

  it('Repuestos: BEFORE INSERT y UPDATE sobre part_items (no DELETE: borrar el repuesto no es vaciar su contenedor)', () => {
    const t = sqlTrigger('trg_part_items_window_container')
    expect(t.table).toBe('part_items')
    expect(t.timing).toBe('BEFORE')
    expect([...t.events].sort()).toEqual(['INSERT', 'UPDATE'])
    expect(t.execFunction).toBe('part_item_container_window')
    // Sólo se dispara si el UPDATE nombra una de las tres columnas que cambian el contenedor efectivo.
    expect(code).toMatch(
      /BEFORE INSERT OR UPDATE OF container_number, transport_follows, project_id ON public\.part_items/,
    )
  })

  it('el de Repuestos se dispara DESPUÉS de trg_part_items_transport_follows: Postgres ordena los BEFORE por nombre', () => {
    const { triggers } = loadSnapshot()
    const before = Object.entries(triggers)
      .filter(([, t]) => t.table === 'part_items' && t.timing === 'BEFORE')
      .map(([name]) => name)
      .sort()
    expect(before).toContain('trg_part_items_transport_follows')
    expect(before).toContain('trg_part_items_window_container')
    expect(before.indexOf('trg_part_items_window_container')).toBeGreaterThan(
      before.indexOf('trg_part_items_transport_follows'),
    )
    // …y es el último de los BEFORE: nada después de él cambia NEW.
    expect(before.at(-1)).toBe('trg_part_items_window_container')
  })

  it('las tres funciones de trigger: SECURITY DEFINER con search_path fijo y la guarda de acción referencial', () => {
    for (const name of [
      'vehicle_container_window',
      'china_unit_container_window',
      'part_item_container_window',
    ]) {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner, name).toBe(true)
      expect(fn.config, name).toContain('search_path=public')
      expect(fn.src, name).toMatch(/pg_trigger_depth\(\)\s*>\s*1/)
      expect(fn.src, name).toContain("errcode = '23514'")
    }
  })
})

describe('qué gobierna cada flujo', () => {
  it('USA: el contenedor Y la referencia (booking / BL), con el verbo de cada cambio', () => {
    const { src } = sqlFunction('vehicle_container_window')
    expect(src).toContain('container_number')
    expect(src).toContain('booking_reference')
    expect(src).toContain("' el contenedor'")
    expect(src).toContain("' la referencia (booking / BL)'")
    // Naviera, puertos, fechas y notas no se miran.
    expect(src).not.toMatch(
      /carrier_company_id|origin_port_id|destination_port_id|departed_at|\beta\b|notes/,
    )
  })

  // H9 dejó la referencia de China afuera (su decisión 9); el paso de Embarques la sumó por decisión
  // del dueño (`20261005140000`): la misma marca gobierna las dos, con el verbo de cada cambio.
  it('China: el contenedor Y la referencia (booking / BL), con el verbo de cada cambio', () => {
    const { src } = sqlFunction('china_unit_container_window')
    expect(src).toContain('container_number')
    expect(src).toContain('booking_reference')
    expect(src).toContain("' el contenedor'")
    expect(src).toContain("' la referencia (booking / BL)'")
    // Naviera, puertos, fechas y notas no se miran.
    expect(src).not.toMatch(
      /carrier_company_id|origin_port_id|destination_port_id|departed_at|\beta\b|notes/,
    )
  })

  it('un upsert sobre una fila que ya existe lo decide el BEFORE UPDATE: el BEFORE INSERT no rechaza lo que ya estaba', () => {
    for (const [name, table, key] of [
      ['vehicle_container_window', 'vehicle_transport', 'vehicle_id'],
      ['china_unit_container_window', 'china_unit_transport', 'unit_id'],
    ] as const) {
      const { src } = sqlFunction(name)
      const insertBranch = src.slice(src.indexOf("tg_op = 'INSERT'"))
      expect(normalize(insertBranch), name).toContain(
        normalize(
          `if exists (select 1 from public.${table} t where t.${key} = new.${key}) then return new;`,
        ),
      )
    }
  })

  it('Repuestos: compara el contenedor EFECTIVO de antes (la vista) con el de después, y no mira un repuesto en stock', () => {
    const { src } = sqlFunction('part_item_container_window')
    expect(src).toContain('public.part_item_transport')
    expect(src).toContain('public._part_project_container(new.project_id)')
    expect(src).toMatch(/new\.surplus_at is not null/)
    // La fase que gobierna es la del REPUESTO (la de después), no la de su vehículo.
    expect(src).toContain('public.part_states')
    expect(src).not.toMatch(/public\.vehicle_states|public\.china_unit_states/)
  })

  it('la fase se lee de la columna de la tabla de fases del flujo (la configuración), no de una copia', () => {
    expect(sqlFunction('vehicle_container_window').src).toContain(
      's.allows_container_assignment',
    )
    expect(sqlFunction('vehicle_container_window').src).toContain(
      'public.vehicle_states s',
    )
    expect(sqlFunction('china_unit_container_window').src).toContain(
      'public.china_unit_states s',
    )
    expect(sqlFunction('part_item_container_window').src).toContain(
      's.allows_container_assignment',
    )
  })

  it('un vehículo en la papelera o sin fase no tiene marca que leer', () => {
    const { src } = sqlFunction('vehicle_container_window')
    expect(src).toMatch(/v\.deleted_at is null/)
    // join a vehicle_states: sin fase no hay fila, found es false y no se rechaza.
    expect(src).toMatch(/if found and not v_allows/)
  })
})

describe('_part_project_container es el JOIN de la vista part_item_transport', () => {
  const VIEW_HEAD = 'CREATE OR REPLACE VIEW "public"."part_item_transport"'
  const definer = migrationFiles()
    .filter((f) =>
      fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8').includes(VIEW_HEAD),
    )
    .at(-1)

  it('la vista tiene un definidor vigente', () => {
    expect(definer).toBeDefined()
  })

  it('los tres LEFT JOIN y el COALESCE del contenedor son los mismos, línea por línea', () => {
    const sql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, definer ?? ''),
      'utf8',
    )
    const start = sql.indexOf(VIEW_HEAD)
    const view = sql.slice(
      start,
      sql.indexOf(
        ';',
        sql.indexOf('LEFT JOIN "public"."china_unit_transport"', start),
      ),
    )
    const joinsStart = view.indexOf('LEFT JOIN "public"."vehicle_transport"')
    expect(joinsStart).toBeGreaterThan(0)
    const viewJoins = view.slice(joinsStart)
    const { src } = sqlFunction('_part_project_container')
    expect(normalize(src)).toContain(normalize(viewJoins))
    expect(normalize(src)).toContain(
      normalize('coalesce(t."container_number", ct."container_number")'),
    )
  })
})

describe('set_china_container_transport gana UNA inserción sobre el cuerpo de C4', () => {
  const C4 = '20261004120000_china_containers.sql'
  const HEAD_RE =
    /CREATE OR REPLACE FUNCTION "?public"?\."?set_china_container_transport"?\(/

  function body(file: string): string {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    const m = HEAD_RE.exec(sql)
    expect(m, `${file} no define set_china_container_transport`).not.toBeNull()
    const start = sql.indexOf('AS $$', m?.index ?? 0) + 'AS $$'.length
    return sql.slice(start, sql.indexOf('\n$$;', start))
  }

  const lines = (text: string) => text.split('\n').map((l) => l.trim())

  /** Las líneas de `after` que no están en `before`, y si `before` sobrevive entera y en orden (LCS). */
  function insertions(before: string[], after: string[]) {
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
    const added: string[] = []
    let i = 0
    let j = 0
    while (j < m) {
      if (i < n && before[i] === after[j]) {
        i++
        j++
      } else if (i < n && lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
        i++
      } else {
        added.push(after[j]!)
        j++
      }
    }
    return { added, survives: lcs[0]![0] === n }
  }

  const before = lines(body(C4))
  const after = lines(body(MIGRATION))
  const diff = insertions(before, after)

  it('no se quitó ni se cambió NINGUNA línea del cuerpo de C4 (gates, PT409, validaciones, escritura y auditoría)', () => {
    expect(diff.survives).toBe(true)
  })

  it('lo agregado es la comprobación de la marca y las dos variables que usa', () => {
    const added = diff.added.join('\n')
    expect(added).toContain('not s.allows_container_assignment')
    expect(added).toContain("errcode = '23514'")
    expect(squash(added)).toContain('v_off_ninteger;')
    expect(squash(added)).toContain('v_off_listtext;')
    // …y nada que escriba: la comprobación va antes de cualquier UPDATE o INSERT.
    expect(added).not.toMatch(/\bupdate\s+public\.|\binsert\s+into\b/i)
  })

  it('la comprobación va DESPUÉS del PT409 y ANTES de escribir ninguna unidad', () => {
    const { src } = sqlFunction('set_china_container_transport')
    const pt409 = src.indexOf('v_max is distinct from p_expected_updated_at')
    const window = src.indexOf('not s.allows_container_assignment')
    const write = src.indexOf('update public.china_unit_transport')
    expect(pt409).toBeGreaterThan(0)
    expect(window).toBeGreaterThan(pt409)
    expect(write).toBeGreaterThan(window)
  })

  it('sólo mira las unidades EN CURSO (las finales no se tocan, así que no cuentan)', () => {
    const { src } = sqlFunction('set_china_container_transport')
    const check = src.slice(
      src.indexOf('select count(*),\n         string_agg'),
      src.indexOf('if v_off_n > 0 then'),
    )
    expect(check).toContain('not s.is_final')
    expect(check).toContain('not s.allows_container_assignment')
  })

  it('es la definición que gobierna: ninguna migración posterior la vuelve a definir', () => {
    const definers = migrationFiles().filter((f) =>
      HEAD_RE.test(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8')),
    )
    expect(definers.at(-1)).toBe(MIGRATION)
  })

  it('el catálogo (la base de verdad) trae el cuerpo de este archivo, no otro', () => {
    expect(sqlFunction('set_china_container_transport').src.trim()).toBe(
      body(MIGRATION).trim(),
    )
  })

  it('no nombra tablas de la papelera (sigue valiendo lo que fijó C4)', () => {
    const { src } = sqlFunction('set_china_container_transport')
    expect(src).not.toMatch(/\bvehicles\b|\bquotes\b|catalog_vehicles/)
  })
})

describe('set_phase_container_window: la RPC que enciende y apaga la marca', () => {
  const rpc = sqlFunction('set_phase_container_window')

  it('SECURITY DEFINER con search_path fijo; sesión, bloqueo y permiso, en ese orden', () => {
    expect(rpc.securityDefiner).toBe(true)
    expect(rpc.config).toContain('search_path=public')
    const session = rpc.src.indexOf('assert_authenticated')
    const blocked = rpc.src.indexOf('assert_not_blocked')
    const perm = rpc.src.indexOf('public.has_permission(v_key)')
    expect(session).toBeGreaterThanOrEqual(0)
    expect(blocked).toBeGreaterThan(session)
    expect(perm).toBeGreaterThan(blocked)
  })

  it('el gate es el de configurar las fases de cada flujo', () => {
    expect(rpc.src).toContain("'logistics.state_config.write'")
    expect(rpc.src).toContain("'flows.parts.write'")
    expect(rpc.src).toContain("'flows.china.write'")
    // …los mismos que las tres RPC de «editar una fase».
    expect(sqlFunction('update_vehicle_state').src).toContain(
      "has_permission('logistics.state_config.write')",
    )
    expect(sqlFunction('update_part_state').src).toContain(
      "has_permission('flows.parts.write')",
    )
    expect(sqlFunction('update_china_unit_state').src).toContain(
      "has_permission('flows.china.write')",
    )
  })

  it('PT409 (nunca 40001), 42501 sin permiso, 22023 con un flujo o un valor inválido, 23503 sin fase', () => {
    expect(rpc.src).toContain("errcode = 'PT409'")
    expect(rpc.src).not.toMatch(/errcode\s*=\s*'40001'/)
    expect(rpc.src).toContain("errcode = '42501'")
    expect(rpc.src).toContain("errcode = '22023'")
    expect(rpc.src).toContain("errcode = '23503'")
  })

  it('bloquea la fila antes de comparar el updated_at, y sin cambio real no escribe ni audita', () => {
    const lock = rpc.src.indexOf('for update')
    const compare = rpc.src.indexOf(
      'v_updated_at is distinct from p_expected_updated_at',
    )
    const noop = rpc.src.indexOf('if v_current = p_allows then')
    const write = rpc.src.indexOf('update public.vehicle_states')
    const audit = rpc.src.indexOf('insert into public.audit_logs')
    expect(lock).toBeGreaterThanOrEqual(0)
    expect(compare).toBeGreaterThan(lock)
    expect(noop).toBeGreaterThan(compare)
    expect(write).toBeGreaterThan(noop)
    expect(audit).toBeGreaterThan(write)
  })

  it('audita como `state_updated` con la marca vieja y la nueva, en la tabla de fases del flujo', () => {
    expect(rpc.src).toContain("'state_updated'")
    // Con el nombre de la fase (como update_vehicle_state): el historial se lee sin ningún join.
    expect(rpc.src).toContain(
      "jsonb_build_object('name', v_name, 'allows_container_assignment', v_current)",
    )
    expect(rpc.src).toContain(
      "jsonb_build_object('name', v_name, 'allows_container_assignment', p_allows)",
    )
    for (const table of [
      'vehicle_states',
      'china_unit_states',
      'part_states',
    ]) {
      expect(rpc.src).toContain(`'${table}'`)
    }
  })
})

describe('lo que NO se toca', () => {
  const REDEFINED = [
    ...code.matchAll(/CREATE OR REPLACE FUNCTION "?public"?\."?(\w+)"?\(/g),
  ].map((m) => m[1])

  it('la migración define sólo lo suyo (y la inserción de set_china_container_transport)', () => {
    expect(REDEFINED.sort()).toEqual(
      [
        '_container_window_message',
        '_container_window_verb',
        '_part_project_container',
        'china_unit_container_window',
        'part_item_container_window',
        'set_china_container_transport',
        'set_phase_container_window',
        'vehicle_container_window',
      ].sort(),
    )
  })

  it('las tres RPC de cambio de fase no se redefinen ni se llaman en el código', () => {
    for (const rpc of [
      'change_vehicle_state',
      'change_china_unit_state',
      'change_part_item_state',
      'change_part_items_state',
      'change_china_units_state',
    ]) {
      expect(code, rpc).not.toContain(rpc)
    }
  })

  it('las tres RPC de «editar una fase» no se redefinen: la marca tiene su propia RPC', () => {
    // (Sí se nombran en un comentario de la RPC nueva, para decir a cuál se parece.)
    for (const rpc of [
      'update_vehicle_state',
      'update_china_unit_state',
      'update_part_state',
    ]) {
      expect(code, rpc).not.toMatch(
        new RegExp(`(CREATE|ALTER)[^;]*FUNCTION\\s+(public\\.)?${rpc}\\(`, 'i'),
      )
      expect(REDEFINED, rpc).not.toContain(rpc)
    }
  })

  it('shipments y shipment_vehicles no aparecen (H4 se cierra en el paso de Embarques)', () => {
    expect(code).not.toMatch(/\bshipments\b|\bshipment_vehicles\b/)
  })

  it('no hay ningún trigger sobre las tablas de fases ni sobre vehicles', () => {
    const triggers = [
      ...code.matchAll(/CREATE TRIGGER (\w+)\s+BEFORE[^;]*? ON public\.(\w+)/g),
    ]
    expect(triggers.map((m) => m[2]).sort()).toEqual([
      'china_unit_transport',
      'part_items',
      'vehicle_transport',
    ])
  })
})

describe('cerrado a anon', () => {
  const SIGS = [
    'public._container_window_verb(text, text)',
    'public._container_window_message(text, text, text[], text)',
    'public.vehicle_container_window()',
    'public.china_unit_container_window()',
    'public.part_item_container_window()',
    'public._part_project_container(uuid)',
    'public.set_phase_container_window(text, uuid, boolean, timestamp with time zone)',
    'public.set_china_container_transport(text, jsonb, timestamp with time zone)',
  ]

  it('cada función tiene su REVOKE ALL … FROM anon estático y con firma completa', () => {
    for (const sig of SIGS) {
      expect(code, sig).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM anon;`)
    }
  })

  it('las internas y los triggers tampoco son para authenticated; las dos RPC de la API sí', () => {
    for (const sig of SIGS.slice(0, 6)) {
      expect(code, sig).toContain(
        `REVOKE ALL ON FUNCTION ${sig} FROM authenticated;`,
      )
      expect(code, sig).not.toContain(
        `GRANT ALL ON FUNCTION ${sig} TO authenticated;`,
      )
    }
    for (const sig of SIGS.slice(6)) {
      expect(code, sig).toContain(
        `GRANT ALL ON FUNCTION ${sig} TO authenticated;`,
      )
    }
  })
})
