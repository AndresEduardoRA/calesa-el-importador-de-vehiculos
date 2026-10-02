import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  migrationFiles,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * B5 (docs/repuestos-y-flujos.md §8): `update_vehicle_state` está EN PRODUCCIÓN y
 * B5 le suma UNA clave. Este test fija que **el resto del comportamiento no
 * cambió**: el cuerpo nuevo es el vigente (20261002220000, con PT409) más
 * INSERCIONES, y las únicas líneas agregadas son las de abajo. Si alguien toca
 * una línea vigente, o agrega otra, falla acá y obliga a decidirlo.
 *
 * Es un test **sobre el texto de las migraciones** a propósito, y no sobre el
 * catálogo: el cuerpo viejo ya no está en el catálogo (lo reemplazó el nuevo),
 * así que la única fuente de «lo que había» es el archivo que lo definió. La
 * conducta nueva (marcar, desmarcar, auditar) la mide la sonda de
 * `repuestos/lib/part-vehicle-arrival.sql-parity.test.ts`.
 */

const PREVIOUS = '20261002220000_conflict_sqlstate_pt409.sql'
const CURRENT = '20261002270000_part_vehicle_arrival.sql'
const HEAD = 'CREATE OR REPLACE FUNCTION "public"."update_vehicle_state"('

function functionText(file: string): string {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
  const start = sql.indexOf(HEAD)
  expect(
    start,
    `${file} no define update_vehicle_state`,
  ).toBeGreaterThanOrEqual(0)
  const end = sql.indexOf('\n$$;', start)
  return sql.slice(start, end)
}

const lines = (text: string) => text.split('\n').map((l) => l.trim())

/**
 * Las líneas de `after` que no están en `before` y si `before` sobrevive entera y
 * en orden. Por subsecuencia común más larga (no por emparejado voraz: una línea
 * como `update public.vehicle_states` aparece en lo agregado y en lo vigente).
 */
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

/** Lo ÚNICO que B5 agrega al cuerpo, en el orden en que aparece. */
const ADDED_BY_B5 = [
  'v_counts_as_parts_arrival boolean;',
  'v_prev               record;',
  'v_prev_set           jsonb;',
  "'counts_as_parts_arrival',",
  "v_counts_as_parts_arrival := case when p_patch ? 'counts_as_parts_arrival'",
  "then (p_patch ->> 'counts_as_parts_arrival')::boolean",
  'else v_old.counts_as_parts_arrival end;',
  'and v_counts_as_parts_arrival = v_old.counts_as_parts_arrival',
  '-- B5: a lo sumo una fase cuenta como llegada, y el índice único parcial no se',
  '-- puede diferir: la que lo estaba se desmarca ANTES de marcar ésta, en la misma',
  '-- transacción, y se audita (su updated_at también cambia).',
  'if v_counts_as_parts_arrival and not v_old.counts_as_parts_arrival then',
  'for v_prev in',
  'update public.vehicle_states',
  'set counts_as_parts_arrival = false,',
  'updated_by              = auth.uid()',
  'where counts_as_parts_arrival and id <> p_id',
  'returning *',
  'loop',
  'v_prev_set := jsonb_build_object(',
  "'name', v_prev.name, 'description', v_prev.description,",
  "'color', v_prev.color, 'icon', v_prev.icon,",
  "'is_initial', v_prev.is_initial, 'is_final', v_prev.is_final,",
  "'allowed_roles', v_prev.allowed_roles, 'sort_order', v_prev.sort_order,",
  "'is_active', v_prev.is_active,",
  "'is_logistics_phase', v_prev.is_logistics_phase,",
  "'stale_after_days', v_prev.stale_after_days,",
  "'is_public_listing', v_prev.is_public_listing,",
  "'is_client_visible', v_prev.is_client_visible,",
  "'client_label', v_prev.client_label,",
  "'client_description', v_prev.client_description,",
  "'counts_as_parts_arrival', v_prev.counts_as_parts_arrival);",
  'insert into public.audit_logs',
  '(action, actor_id, target_table, target_id, old_data, new_data)',
  'values',
  "('state_updated', auth.uid(), 'vehicle_states', v_prev.id,",
  "v_prev_set || jsonb_build_object('counts_as_parts_arrival', true),",
  'v_prev_set);',
  'end loop;',
  'end if;',
  '',
  'counts_as_parts_arrival = v_counts_as_parts_arrival,',
  "'counts_as_parts_arrival', v_old.counts_as_parts_arrival,",
  "'counts_as_parts_arrival', v_counts_as_parts_arrival,",
]

describe('update_vehicle_state en B5: una clave nueva y nada más', () => {
  const before = lines(functionText(PREVIOUS))
  const after = lines(functionText(CURRENT))
  const diff = insertions(before, after)

  it('no se quitó ni se cambió NINGUNA línea del cuerpo vigente (firma, gate, PT409, validaciones, auditoría)', () => {
    expect(diff.survives).toBe(true)
  })

  it('lo agregado es exactamente la clave nueva, su desmarca de la fase anterior y sus dos conjuntos de auditoría', () => {
    // Como conjunto ordenado: con líneas repetidas (`update public.vehicle_states`
    // está en lo agregado y en lo vigente) el emparejado puede elegir cualquiera
    // de las dos, y eso no cambia lo que se agregó.
    expect([...diff.added].sort()).toEqual([...ADDED_BY_B5].sort())
  })

  it('la firma y el gate de siempre: logistics.state_config.write, 42501 y PT409 con el valor esperado', () => {
    const text = functionText(CURRENT)
    expect(text).toContain(
      '"p_id" "uuid",\n  "p_patch" "jsonb",\n  "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone',
    )
    expect(text).toContain("has_permission('logistics.state_config.write')")
    expect(text).toContain("using errcode = '42501'")
    expect(text).toContain("using errcode = 'PT409'")
    expect(text).not.toContain('40001')
  })

  it('repite su REVOKE estático a anon con la firma completa (un CREATE OR REPLACE no hereda el de la migración original a los ojos de la red)', () => {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, CURRENT), 'utf8')
    const sig =
      '"public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone)'
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`)
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM "anon";`)
  })

  it('es la definición que gobierna: ninguna migración posterior la vuelve a definir', () => {
    const definers = migrationFiles().filter((f) =>
      fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8').includes(HEAD),
    )
    expect(definers.at(-1)).toBe(CURRENT)
  })

  it('el catálogo (la base de verdad) trae el cuerpo de este archivo, no otro', () => {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, CURRENT), 'utf8')
    const start = sql.indexOf(HEAD)
    const bodyStart = sql.indexOf('AS $$', start) + 'AS $$'.length
    const bodyEnd = sql.indexOf('\n$$;', start)
    expect(sqlFunction('update_vehicle_state').src.trim()).toBe(
      sql.slice(bodyStart, bodyEnd).trim(),
    )
  })
})
