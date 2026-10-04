import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  migrationFiles,
} from '../../../../test/sql-parity/catalog'

/**
 * E2 (docs/flujos-por-origen.md §3.2, §9, §10.3): cuatro funciones que ya existen se
 * redefinen **desde su cuerpo vigente en `main`** y reciben **sólo inserciones**. Tres de
 * ellas ya corren en producción (`change_vehicle_state`, `logistics_chain_summary` y
 * `logistics_inbox_facts`) y la cuarta, `change_part_item_state`, es de la tanda de
 * repuestos sin desplegar; sin ninguna espera cargada, todas tienen que comportarse como
 * antes, y la forma de garantizarlo es que ninguna línea vigente cambie ni se mueva.
 *
 * Es un test **sobre el texto de las migraciones** a propósito (el mismo criterio que
 * `flow-waits-bodies.test.ts`, E1, y `vehicle-transition-any.sql-parity.test.ts`, R2): el
 * cuerpo viejo ya no está en el catálogo, así que la única fuente de «lo que había» es el
 * archivo que lo definió. Por cada función fija dos cosas:
 *
 *  1. el cuerpo de partida es el vigente: nada entre el archivo que lo define y E2 lo vuelve
 *     a definir;
 *  2. cada línea vigente sobrevive entera y en orden, y las únicas líneas agregadas son las de
 *     la lista literal de abajo.
 *
 * Si alguien toca otra línea (un gate, el orden de los chequeos, un mensaje, una clave del
 * jsonb de auditoría), falla acá y obliga a decidirlo. Lo que las inserciones HACEN lo mide la
 * sonda de `flow-waits-evaluation.sql-parity.test.ts`.
 */

const CURRENT = '20261003200000_flow_waits_evaluation.sql'

function read(file: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
}

function functionText(file: string, head: string): string {
  const sql = read(file)
  const start = sql.indexOf(head)
  expect(start, `${file} no define ${head}`).toBeGreaterThanOrEqual(0)
  const end = sql.indexOf('\n$$;', start)
  return sql.slice(start, end)
}

const lines = (text: string) => text.split('\n').map((l) => l.trim())

/**
 * Las líneas de `after` que no están en `before` y si `before` sobrevive entera y en orden.
 * Por subsecuencia común más larga (no por emparejado voraz: una línea como `end if;` o el
 * `if v_missing_docs … then` aparece en lo agregado y en lo vigente, y el emparejado puede
 * atribuirle lo agregado a cualquiera de las dos sin cambiar el CONJUNTO de lo agregado).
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

/** La rama que corta con las esperas sin cumplir, idéntica en vehículos y repuestos. */
const WAIT_BRANCH = [
  'if v_missing_waits is not null then',
  'if v_missing_docs is not null and v_missing_fields is not null then',
  'raise exception \'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %. Faltan esperas obligatorias: %\', v_dest.name, v_missing_docs, v_missing_fields, v_missing_waits;',
  'elsif v_missing_docs is not null then',
  'raise exception \'Faltan documentos obligatorios para "%": %. Faltan esperas obligatorias: %\', v_dest.name, v_missing_docs, v_missing_waits;',
  'elsif v_missing_fields is not null then',
  'raise exception \'Faltan datos obligatorios para "%": %. Faltan esperas obligatorias: %\', v_dest.name, v_missing_fields, v_missing_waits;',
  'else',
  'raise exception \'Faltan esperas obligatorias para "%": %\', v_dest.name, v_missing_waits;',
  'end if;',
  'end if;',
  '',
]

const VEHICLE_ADDED = [
  'v_missing_waits  text;',
  '-- E2 (docs/flujos-por-origen.md §3.2, §3.4): las ESPERAS bloqueantes del destino. Una',
  '-- espera a una fase de Repuestos se cumple cuando NINGUNO de los repuestos EN CURSO del',
  '-- proyecto de este vehículo está pendiente de llegar a esa fase (los que terminaron sin',
  '-- llegar, un «PERDIDO», no frenan: no van a llegar nunca). Sin proyecto, con el proyecto',
  '-- cerrado o sin repuestos en curso la espera no aplica y se cumple. Corre como DEFINER y',
  '-- cuenta TODO (no le pide parts.project.read a quien mueve el vehículo); el motivo trae',
  '-- sólo números, nunca descripciones, precios ni proveedores. Va ANTES de los tres',
  '-- mensajes de siempre, que no cambian: sin esperas sin cumplir ni se entra a esta rama.',
  'select string_agg(',
  'public._parts_wait_label(ps.name, w.total, w.arrived, w.ended),',
  "', ' order by ps.name",
  ')',
  'into v_missing_waits',
  'from public.vehicle_state_requirements req',
  'join public.part_states ps on ps.id = req.wait_part_state_id',
  'cross join lateral public._vehicle_parts_wait_facts(p_vehicle_id, req.wait_part_state_id) w',
  'where req.state_id = p_to_state_id',
  'and req.is_blocking',
  "and req.kind = 'wait'",
  'and w.applies',
  'and w.pending > 0;',
  '',
  ...WAIT_BRANCH,
]

const PART_ADDED = [
  'v_missing_waits  text;',
  '-- ESPERAS (E2, docs/flujos-por-origen.md §3.2, §3.3): el destino puede esperar a una fase',
  '-- de USA. Se cumple cuando el vehículo del proyecto de este repuesto LLEGÓ a ella (la',
  '-- regla común de _vehicle_reached_state: entró alguna vez, está en ella o más adelante',
  '-- en una fase no final; terminar en una final sin pasar por ella NO es llegar). No aplica',
  '-- —se cumple sin mirar nada— si el proyecto es externo, es una venta suelta o su',
  '-- vehículo ya no se puede leer (papelera o purgado). Corre como DEFINER y ve todo.',
  '-- Va ANTES de los tres mensajes de siempre, que no cambian.',
  'select string_agg(',
  'public._vehicle_wait_label(vs.name, w.status, w.ended_in),',
  "', ' order by vs.name",
  ')',
  'into v_missing_waits',
  'from public.part_state_requirements req',
  'join public.vehicle_states vs on vs.id = req.wait_vehicle_state_id',
  'cross join lateral public._project_vehicle_wait(v_item.project_id, req.wait_vehicle_state_id) w',
  'where req.state_id = p_to_state_id',
  'and req.is_blocking',
  "and req.kind = 'wait'",
  "and w.status in ('pending', 'ended');",
  '',
  ...WAIT_BRANCH,
]

const CHAIN_ADDED = [
  '-- E2 (docs/flujos-por-origen.md §3.2, §3.4): una espera bloqueante a repuestos sin',
  '-- cumplir también bloquea. La cuenta es la de _vehicle_parts_wait (con el gate de',
  '-- quien mira, sólo números); una espera que no aplica no devuelve fila.',
  'or exists (',
  'select 1',
  'from public.vehicle_state_requirements r',
  'where r.state_id = np.to_id',
  'and r.is_blocking',
  "and r.kind = 'wait'",
  'and exists (',
  'select 1',
  'from public._vehicle_parts_wait(v.vehicle_id, r.wait_part_state_id) w',
  'where w.applies and w.pending > 0))',
]

const INBOX_ADDED = [
  '-- E2 (docs/flujos-por-origen.md §3.2, §3.4): las esperas bloqueantes del destino a',
  '-- repuestos, no cumplidas. La cuenta es la de _vehicle_parts_wait (gate de quien mira, sólo',
  '-- números) y la etiqueta la de _parts_wait_label; una espera que no aplica no devuelve fila.',
  'missing_waits as (',
  'select v.vehicle_id as mv_id,',
  'array_agg(public._parts_wait_label(ps.name, w.total, w.arrived, w.ended) order by ps.name) as labels',
  'from veh v',
  'join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null',
  "join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking and r.kind = 'wait'",
  'join public.part_states ps on ps.id = r.wait_part_state_id',
  'cross join lateral public._vehicle_parts_wait(v.vehicle_id, r.wait_part_state_id) w',
  'where w.applies and w.pending > 0',
  'group by v.vehicle_id',
  '),',
  "|| coalesce(mw.labels, '{}'::text[])",
  "or cardinality(coalesce(mw.labels, '{}'::text[])) > 0",
  'left join missing_waits mw         on mw.mv_id = lv.id',
]

interface Case {
  fn: string
  head: string
  /** El archivo que define el cuerpo vigente de partida. */
  previous: string
  /** Lo ÚNICO que E2 agrega. */
  added: string[]
}

const CASES: Case[] = [
  {
    fn: 'change_vehicle_state',
    head: 'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"(',
    previous: '20261003180000_vehicle_state_transition_any.sql',
    added: VEHICLE_ADDED,
  },
  {
    fn: 'change_part_item_state',
    head: 'CREATE OR REPLACE FUNCTION "public"."change_part_item_state"(',
    previous: '20261002290000_part_item_documents.sql',
    added: PART_ADDED,
  },
  {
    fn: 'logistics_chain_summary',
    head: 'CREATE OR REPLACE FUNCTION public.logistics_chain_summary(',
    previous: '20261001160000_vehicle_state_requirement_evaluation.sql',
    added: CHAIN_ADDED,
  },
  {
    fn: 'logistics_inbox_facts',
    head: 'CREATE OR REPLACE FUNCTION public.logistics_inbox_facts(',
    previous: '20261001160000_vehicle_state_requirement_evaluation.sql',
    added: INBOX_ADDED,
  },
]

describe.each(CASES)('$fn en E2: sólo inserciones', (c) => {
  const before = lines(functionText(c.previous, c.head))
  const after = lines(functionText(CURRENT, c.head))
  const diff = insertions(before, after)

  it('el cuerpo de partida es el vigente: nada entre el archivo que lo define y E2 lo redefine', () => {
    const definers = migrationFiles().filter((f) => read(f).includes(c.head))
    const at = definers.indexOf(CURRENT)
    expect(at).toBeGreaterThan(0)
    expect(definers[at - 1]).toBe(c.previous)
  })

  it('no se quitó ni se cambió NINGUNA línea del cuerpo vigente (firma, gate, orden de los chequeos, mensajes, auditoría)', () => {
    expect(diff.survives).toBe(true)
    expect(after.length).toBe(before.length + c.added.length)
  })

  it('lo único agregado es la lista literal', () => {
    // Como conjunto ordenado: líneas como `end if;` o `if v_missing_docs … then` están en lo
    // agregado y en lo vigente, y el emparejado puede atribuirle la inserción a cualquiera.
    expect([...diff.added].sort()).toEqual([...c.added].sort())
  })

  it('repite su REVOKE estático a PUBLIC y a anon con la firma completa', () => {
    const sql = read(CURRENT)
    const name = c.fn
    expect(sql).toMatch(
      new RegExp(`REVOKE ALL ON FUNCTION [^\\n]*${name}[^\\n]* FROM PUBLIC;`),
    )
    expect(sql).toMatch(
      new RegExp(`REVOKE ALL ON FUNCTION [^\\n]*${name}[^\\n]* FROM "?anon"?;`),
    )
  })
})

describe('los dos cambios de fase: la espera va ANTES de los mensajes de siempre', () => {
  it.each([
    [
      'change_vehicle_state',
      'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"(',
    ],
    [
      'change_part_item_state',
      'CREATE OR REPLACE FUNCTION "public"."change_part_item_state"(',
    ],
  ])(
    '%s: la rama de esperas corta antes del `if` de documentos y datos',
    (_fn, head) => {
      const body = functionText(CURRENT, head)
      const branch = body.indexOf('if v_missing_waits is not null then')
      const classic = body.indexOf(
        '  if v_missing_docs is not null and v_missing_fields is not null then',
      )
      const update = body.indexOf('update public.')
      expect(branch).toBeGreaterThan(0)
      // Con el `if` clásico DESPUÉS: sin esperas sin cumplir ni se entra a la rama, y el
      // mensaje de hoy sale byte a byte igual.
      expect(branch).toBeLessThan(classic)
      // Y antes de escribir nada: una espera sin cumplir no deja ni historial ni auditoría.
      expect(classic).toBeLessThan(update)
    },
  )

  it('los tres mensajes de siempre siguen intactos y en su orden', () => {
    for (const head of [
      'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"(',
      'CREATE OR REPLACE FUNCTION "public"."change_part_item_state"(',
    ]) {
      const body = functionText(CURRENT, head)
      const docsAndFields = body.indexOf(
        `raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %', v_dest.name, v_missing_docs, v_missing_fields;`,
      )
      const docs = body.indexOf(
        `raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing_docs;`,
      )
      const fields = body.indexOf(
        `raise exception 'Faltan datos obligatorios para "%": %', v_dest.name, v_missing_fields;`,
      )
      expect(docsAndFields).toBeGreaterThan(0)
      expect(docs).toBeGreaterThan(docsAndFields)
      expect(fields).toBeGreaterThan(docs)
    }
  })
})
