import { describe, expect, it } from 'vitest'

import {
  readMigration,
  historyFiles,
} from '../../../../test/sql-parity/catalog'

/**
 * E1 (docs/flujos-por-origen.md §3.2, §9, §10.3): ocho funciones que ya existen se
 * redefinen **desde su cuerpo vigente en `main`** y reciben **sólo inserciones**.
 * Tres de ellas ya corren en producción (`delete_vehicle_state`,
 * `set_state_requirement_blocking`, `remove_state_requirement`) y las otras cinco
 * son de la tanda de repuestos sin desplegar; con las esperas sin cargar, todas
 * tienen que comportarse como antes, y la forma de garantizarlo es que ninguna
 * línea vigente cambie ni se mueva.
 *
 * Es un test **sobre el texto de las migraciones** a propósito: el cuerpo viejo ya
 * no está en el catálogo (lo reemplazó el nuevo), así que la única fuente de «lo que
 * había» es el archivo que lo definió (el mismo criterio que
 * `vehicle-transition-any.sql-parity.test.ts`, R2). Por cada función fija dos cosas:
 *
 *  1. el cuerpo de partida es el vigente: nada entre el archivo que lo define y E1
 *     lo vuelve a definir;
 *  2. cada línea vigente sobrevive entera y en orden, y las únicas líneas agregadas
 *     son las de la lista literal de abajo.
 *
 * Si alguien toca otra línea (un gate, el orden de los chequeos, un mensaje, una
 * clave del jsonb de auditoría), falla acá y obliga a decidirlo. Lo que las
 * inserciones HACEN lo mide la sonda de `flow-waits.sql-parity.test.ts`.
 */

const CURRENT = '20261003190000_flow_waits.sql'

function read(file: string): string {
  return readMigration(file)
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
 * Las líneas de `after` que no están en `before` y si `before` sobrevive entera y en
 * orden. Por subsecuencia común más larga (no por emparejado voraz: una línea como
 * `end if;` aparece en lo agregado y en lo vigente).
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

/** Lo que agrega E1 a los dos triggers de forma, idéntico en los dos. */
const SHAPE_TRIGGER_ADDED = [
  '-- E1 (docs/flujos-por-origen.md §3.2): una espera no tiene cantidad ni formato.',
  '-- Los defaults ya lo cumplen; esto es para quien inserta directo (la política',
  '-- «gestionar» es FOR ALL, y este trigger es la única puerta que no se saltea).',
  "-- Que la fase esperada exista lo hace la FK; que `kind = 'wait'` y la columna",
  '-- wait_* vayan juntas, el CHECK.',
  "IF NEW.kind = 'wait' AND (",
  'NEW.min_files <> 1 OR NEW.max_files IS NOT NULL OR NEW.allowed_mime_types IS NOT NULL',
  ') THEN',
  "RAISE EXCEPTION 'Una espera no tiene cantidad ni formato: sólo nombra la fase del otro flujo que hay que esperar.'",
  "USING ERRCODE = '23514';",
  'END IF;',
  '',
]

/** La rama que nombra una espera en la auditoría (la tercera del `coalesce` de A5a). */
function nameBranch(flow: 'Repuestos' | 'USA', table: string, column: string) {
  return [
    "elsif v_old.kind = 'wait' then",
    '-- E1: una espera se nombra por la fase del otro flujo que espera.',
    `select 'Espera a «' || ox.name || '» de ${flow}' into v_doc_name`,
    `from public.${table} ox where ox.id = v_old.${column};`,
  ]
}

/** El chequeo de «una fase que otro flujo espera no se borra». */
function deleteBranch(
  waitTable: string,
  waitColumn: string,
  ownerTable: string,
  flow: 'Repuestos' | 'USA',
) {
  return [
    'v_wait_count         integer;',
    'v_wait_names         text;',
    '-- E1 (docs/flujos-por-origen.md §3.2): una fase que otro flujo ESPERA no se borra.',
    `-- La FK de ${waitTable}.${waitColumn} es RESTRICT y daría un 23503 crudo; acá se`,
    '-- cuenta y se dice cuál es. No cascadea: la espera es configuración del otro',
    '-- flujo y quien borra esta fase puede no tener la clave para tocarla.',
    "select count(*), string_agg('«' || ow.name || '»', ', ' order by ow.name)",
    'into v_wait_count, v_wait_names',
    `from public.${waitTable} wr`,
    `join public.${ownerTable} ow on ow.id = wr.state_id`,
    `where wr.${waitColumn} = p_id;`,
    'if v_wait_count = 1 then',
    `raise exception 'No se puede borrar «%»: la fase % del flujo ${flow} espera a ésta. Quitá esa espera o jubilá esta fase.',`,
    "v_old.name, v_wait_names using errcode = '23514';",
    'elsif v_wait_count > 1 then',
    `raise exception 'No se puede borrar «%»: % fases del flujo ${flow} esperan a ésta (%). Quitá esas esperas o jubilá esta fase.',`,
    "v_old.name, v_wait_count, v_wait_names using errcode = '23514';",
    'end if;',
    '',
  ]
}

interface Case {
  fn: string
  head: string
  /** El archivo que define el cuerpo vigente de partida. */
  previous: string
  /** Lo ÚNICO que E1 agrega, en el orden en que aparece. */
  added: string[]
  /**
   * La migración POSTERIOR que vuelve a redefinir la función, si la hay. E1 deja de ser la última
   * definición, pero sigue siendo el cuerpo de partida de esa redefinición: lo que ella conserva y
   * agrega lo fija su propio test (`china-parts-bodies.test.ts`).
   */
  redefinedBy?: string
}

const CASES: Case[] = [
  {
    fn: 'enforce_vehicle_state_requirement_shape',
    head: 'CREATE OR REPLACE FUNCTION public.enforce_vehicle_state_requirement_shape()',
    previous: '20261001160000_vehicle_state_requirement_evaluation.sql',
    added: SHAPE_TRIGGER_ADDED,
    // El umbral por requisito (paso 3a de chapería) le suma la regla del umbral desde ESTE cuerpo:
    // umbral-por-requisito.sql-parity.test.ts fija qué agrega.
    redefinedBy: '20261008130000_umbral_por_requisito.sql',
  },
  {
    fn: 'enforce_part_state_requirement_shape',
    head: 'CREATE OR REPLACE FUNCTION "public"."enforce_part_state_requirement_shape"()',
    previous: '20261002140000_part_flow_config.sql',
    added: SHAPE_TRIGGER_ADDED,
  },
  {
    fn: 'set_state_requirement_blocking',
    head: 'CREATE OR REPLACE FUNCTION "public"."set_state_requirement_blocking"(',
    previous: '20261001150000_vehicle_state_requirement_kind.sql',
    added: nameBranch('Repuestos', 'part_states', 'wait_part_state_id'),
  },
  {
    fn: 'remove_state_requirement',
    head: 'CREATE OR REPLACE FUNCTION "public"."remove_state_requirement"(',
    previous: '20261001150000_vehicle_state_requirement_kind.sql',
    added: nameBranch('Repuestos', 'part_states', 'wait_part_state_id'),
  },
  {
    fn: 'set_part_state_requirement_blocking',
    head: 'CREATE OR REPLACE FUNCTION "public"."set_part_state_requirement_blocking"(',
    previous: '20261002140000_part_flow_config.sql',
    added: nameBranch('USA', 'vehicle_states', 'wait_vehicle_state_id'),
    // C6 les suma la rama que nombra una espera a China en la bitácora (china-parts-bodies.test.ts).
    redefinedBy: '20261004140000_china_parts.sql',
  },
  {
    fn: 'remove_part_state_requirement',
    head: 'CREATE OR REPLACE FUNCTION "public"."remove_part_state_requirement"(',
    previous: '20261002140000_part_flow_config.sql',
    added: nameBranch('USA', 'vehicle_states', 'wait_vehicle_state_id'),
    // C6 les suma la rama que nombra una espera a China en la bitácora (china-parts-bodies.test.ts).
    redefinedBy: '20261004140000_china_parts.sql',
  },
  {
    fn: 'delete_vehicle_state',
    head: 'CREATE OR REPLACE FUNCTION "public"."delete_vehicle_state"(',
    previous: '20260917100000_delete_vehicle_state_rpc.sql',
    added: deleteBranch(
      'part_state_requirements',
      'wait_vehicle_state_id',
      'part_states',
      'Repuestos',
    ),
  },
  {
    fn: 'delete_part_state',
    head: 'CREATE OR REPLACE FUNCTION "public"."delete_part_state"(',
    previous: '20261002190000_part_projects_items.sql',
    added: deleteBranch(
      'vehicle_state_requirements',
      'wait_part_state_id',
      'vehicle_states',
      'USA',
    ),
  },
]

describe.each(CASES)('$fn en E1: sólo inserciones', (c) => {
  const before = lines(functionText(c.previous, c.head))
  const after = lines(functionText(CURRENT, c.head))
  const diff = insertions(before, after)

  it('el cuerpo de partida es el vigente: nada entre el archivo que lo define y E1 lo redefine', () => {
    const definers = historyFiles().filter((f) => read(f).includes(c.head))
    const tail = c.redefinedBy ? [CURRENT, c.redefinedBy] : [CURRENT]
    expect(definers.slice(-(tail.length + 1))).toEqual([c.previous, ...tail])
  })

  it('no se quitó ni se cambió NINGUNA línea del cuerpo vigente (firma, gate, orden de los chequeos, mensajes, auditoría)', () => {
    expect(diff.survives).toBe(true)
    expect(after.length).toBe(before.length + c.added.length)
  })

  it('lo único agregado es la lista literal', () => {
    expect(diff.added).toEqual(c.added)
  })
})

describe('el chequeo de borrado va DESPUÉS de los de siempre', () => {
  it.each([
    ['delete_vehicle_state', 'select count(*) into v_transition_count'],
    ['delete_part_state', 'select count(*) into v_transition_count'],
  ])('%s: la espera se cuenta justo antes de contar las transiciones', (fn) => {
    const head = `CREATE OR REPLACE FUNCTION "public"."${fn}"(`
    const body = functionText(CURRENT, head)
    const wait = body.indexOf('select count(*), string_agg(')
    const initial = body.indexOf('if v_old.is_initial then')
    const transitions = body.indexOf('select count(*) into v_transition_count')
    const audit = body.indexOf('insert into public.audit_logs')
    expect(initial).toBeGreaterThan(0)
    // Los chequeos de siempre (vehículos, historial, fase inicial) mandan: con un
    // vehículo en la fase el mensaje es el de hoy, haya o no una espera.
    expect(wait).toBeGreaterThan(initial)
    expect(wait).toBeLessThan(transitions)
    expect(transitions).toBeLessThan(audit)
  })
})
