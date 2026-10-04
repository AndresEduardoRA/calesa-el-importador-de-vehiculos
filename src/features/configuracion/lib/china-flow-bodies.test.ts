import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  migrationFiles,
} from '../../../../test/sql-parity/catalog'

/**
 * C1 (docs/flujos-por-origen.md §6.6, §9, §10.3): cuatro funciones que ya existen se
 * redefinen **desde su cuerpo vigente en `main`** y reciben **sólo inserciones** (o, en los
 * guardianes, un único literal). Dos de ellas ya corren en producción (`rbac_delete_role` y
 * los dos guardianes) y `delete_part_state` es de la tanda de repuestos sin desplegar; con las
 * tablas de China vacías todas tienen que comportarse como antes, y la forma de garantizarlo
 * es que ninguna línea vigente cambie ni se mueva. Mismo criterio que
 * `flow-waits-bodies.test.ts` (E1), con la misma razón para leer el texto de las migraciones:
 * el cuerpo viejo ya no está en el catálogo, la única fuente de «lo que había» es el archivo que
 * lo definió.
 *
 * Por cada función fija dos cosas:
 *
 *  1. el cuerpo de partida es el vigente: nada entre el archivo que lo define y C1 lo vuelve a
 *     definir, y C1 es la última definición;
 *  2. cada línea vigente sobrevive entera y en orden, y las únicas líneas agregadas son las de la
 *     lista literal de abajo.
 *
 * Lo que las inserciones HACEN lo mide la sonda de `china-flow-config.sql-parity.test.ts`.
 */

const CURRENT = '20261003210000_china_flow_config.sql'

function read(file: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
}

/** El cuerpo (entre el `AS $$` y el `$$;` de cierre) de la función que empieza con `head`. */
function bodyOf(file: string, head: string): string {
  const sql = read(file)
  const start = sql.indexOf(head)
  expect(start, `${file} no define ${head}`).toBeGreaterThanOrEqual(0)
  const open = sql.indexOf('AS $$', start)
  const end = sql.indexOf('\n$$;', open)
  return sql.slice(open + 'AS $$'.length, end)
}

const lines = (text: string) => text.split('\n').map((l) => l.trim())

/**
 * Las líneas de `after` que no están en `before` y si `before` sobrevive entera y en orden. Por
 * subsecuencia común más larga (no por emparejado voraz: una línea como `end if;` aparece en lo
 * agregado y en lo vigente).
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

/** Lo que agrega C1 a `delete_part_state`: el conteo de las fases de China que esperan a la fase. */
const DELETE_PART_STATE_ADDED = [
  'v_china_wait_count   integer;',
  'v_china_wait_names   text;',
  '-- C1 (docs/flujos-por-origen.md §3.2): lo mismo para una fase de China que espera a',
  '-- ésta. La FK de china_unit_state_requirements.wait_part_state_id es RESTRICT y daría',
  '-- un 23503 crudo; acá se cuenta y se dice cuál es. Tampoco cascadea.',
  "select count(*), string_agg('«' || ow.name || '»', ', ' order by ow.name)",
  'into v_china_wait_count, v_china_wait_names',
  'from public.china_unit_state_requirements wr',
  'join public.china_unit_states ow on ow.id = wr.state_id',
  'where wr.wait_part_state_id = p_id;',
  'if v_china_wait_count = 1 then',
  "raise exception 'No se puede borrar «%»: la fase % del flujo China espera a ésta. Quitá esa espera o jubilá esta fase.',",
  "v_old.name, v_china_wait_names using errcode = '23514';",
  'elsif v_china_wait_count > 1 then',
  "raise exception 'No se puede borrar «%»: % fases del flujo China esperan a ésta (%). Quitá esas esperas o jubilá esta fase.',",
  "v_old.name, v_china_wait_count, v_china_wait_names using errcode = '23514';",
  'end if;',
  '',
]

/** Lo que agrega C1 a `rbac_delete_role`: las concesiones de China, después de las de repuestos. */
const RBAC_DELETE_ROLE_ADDED = [
  'v_china_grants text;',
  '-- C1 (docs/flujos-por-origen.md §6.3): lo mismo para el flujo China, que concede',
  '-- por fase como Repuestos.',
  'select string_agg(cs."name", \', \' order by cs."name")',
  'into v_china_grants',
  'from public.china_unit_state_allowed_roles g',
  'join public.china_unit_states cs on cs."id" = g."state_id"',
  'where g."role_id" = "p_role_id";',
  'if v_china_grants is not null then',
  'raise exception',
  '\'El rol "%" puede mover unidades China en el flujo (%): quitale esas concesiones antes de borrarlo.\',',
  'v_old."name", v_china_grants',
  "using hint = 'china_unit_state_allowed_roles referencia el rol con ON DELETE RESTRICT a propósito: borrarlo le quitaría en silencio a quien lo tiene el poder de avance que hoy usa.';",
  'end if;',
  '',
]

interface Case {
  fn: string
  /** El comienzo del CREATE en el archivo de partida. */
  previousHead: string
  /** El comienzo del CREATE en C1. */
  head: string
  /** El archivo que define el cuerpo vigente de partida. */
  previous: string
  /** Lo ÚNICO que C1 agrega, en el orden en que aparece. */
  added: string[]
}

const CASES: Case[] = [
  {
    fn: 'delete_part_state',
    previousHead: 'CREATE OR REPLACE FUNCTION "public"."delete_part_state"(',
    head: 'CREATE OR REPLACE FUNCTION public.delete_part_state(',
    previous: '20261003190000_flow_waits.sql',
    added: DELETE_PART_STATE_ADDED,
  },
  {
    fn: 'rbac_delete_role',
    previousHead:
      'CREATE OR REPLACE FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid")',
    head: 'CREATE OR REPLACE FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid")',
    previous: '20261002140000_part_flow_config.sql',
    added: RBAC_DELETE_ROLE_ADDED,
  },
]

describe.each(CASES)('$fn en C1: sólo inserciones', (c) => {
  const before = lines(bodyOf(c.previous, c.previousHead))
  const after = lines(bodyOf(CURRENT, c.head))
  const diff = insertions(before, after)

  it('el cuerpo de partida es el vigente: nada entre el archivo que lo define y C1 lo redefine, y C1 es la última definición', () => {
    // Cada archivo puede escribir el CREATE con comillas o sin ellas: se busca por el nombre.
    const defines = (f: string) =>
      new RegExp(
        `CREATE (OR REPLACE )?FUNCTION "?public"?\\."?${c.fn}"?\\(`,
      ).test(read(f))
    const definers = migrationFiles().filter(defines)
    expect(definers.at(-1)).toBe(CURRENT)
    expect(definers.at(-2)).toBe(c.previous)
  })

  it('no se quitó ni se cambió NINGUNA línea del cuerpo vigente (gate, orden de los chequeos, mensajes, auditoría)', () => {
    expect(diff.survives).toBe(true)
    expect(after.length).toBe(before.length + c.added.length)
  })

  it('lo único agregado es la lista literal', () => {
    expect(diff.added).toEqual(c.added)
  })
})

describe('el chequeo de borrado de delete_part_state va DESPUÉS del de las fases de USA y ANTES de contar lo que se va', () => {
  const body = bodyOf(
    CURRENT,
    'CREATE OR REPLACE FUNCTION public.delete_part_state(',
  )

  it('los chequeos de siempre (repuestos en la fase, historial, fase inicial, esperas de USA) mandan: con un repuesto adentro el mensaje es el de hoy, haya o no una espera de China', () => {
    const usaWait = body.indexOf('v_wait_count = 1')
    const chinaWait = body.indexOf('v_china_wait_count = 1')
    const initial = body.indexOf('if v_old.is_initial then')
    const transitions = body.indexOf('select count(*) into v_transition_count')
    const audit = body.indexOf('insert into public.audit_logs')
    expect(initial).toBeGreaterThan(0)
    expect(usaWait).toBeGreaterThan(initial)
    expect(chinaWait).toBeGreaterThan(usaWait)
    expect(chinaWait).toBeLessThan(transitions)
    expect(transitions).toBeLessThan(audit)
  })
})

describe('los dos guardianes de claves protegidas: el único cambio es un literal en el arreglo', () => {
  const GUARDS = [
    {
      fn: 'rbac_guard_permission_admin_exists',
      head: 'CREATE OR REPLACE FUNCTION "public"."rbac_guard_permission_admin_exists"()',
    },
    {
      fn: 'rbac_set_role_permissions',
      head: 'CREATE OR REPLACE FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[])',
    },
  ]
  const PREVIOUS = '20261002140000_part_flow_config.sql'
  const BEFORE = "array['logistics.state_config.write', 'flows.parts.write']"
  const AFTER =
    "array['logistics.state_config.write', 'flows.parts.write', 'flows.china.write']"

  describe.each(GUARDS)('$fn', ({ fn, head }) => {
    it('C1 es la última definición y B2a la anterior', () => {
      const defines = (f: string) =>
        new RegExp(`CREATE OR REPLACE FUNCTION "public"\\."${fn}"\\(`).test(
          read(f),
        )
      const definers = migrationFiles().filter(defines)
      expect(definers.at(-1)).toBe(CURRENT)
      expect(definers.at(-2)).toBe(PREVIOUS)
    })

    it('es el cuerpo de B2a, byte a byte, salvo el arreglo de claves protegidas', () => {
      const before = bodyOf(PREVIOUS, head)
      const after = bodyOf(CURRENT, head)
      expect(before.split(BEFORE)).toHaveLength(2)
      expect(after.split(AFTER)).toHaveLength(2)
      expect(after.replace(AFTER, BEFORE)).toBe(before)
    })
  })
})
