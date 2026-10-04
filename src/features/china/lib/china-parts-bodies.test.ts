import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  migrationFiles,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * C6 (docs/flujos-por-origen.md §9, §10.2, §10.3): **qué conserva y qué cambia cada objeto que C6
 * redefine** (`supabase/migrations/20261004140000_china_parts.sql`). Es lo que garantiza que el
 * comportamiento de un proyecto de un VEHÍCULO USA no cambió: cada línea de código vigente
 * sobrevive entera y en orden salvo las que se QUITAN, y las que se AGREGAN son una lista literal.
 *
 * Ninguno de estos objetos está en producción (la tanda de flujos tampoco), pero la forma de
 * garantizarlo es la de E1, E2 y C5. Los comentarios sí cambian y se ignoran, igual que los
 * espacios de alineación. Lo que las inserciones HACEN lo miden la sonda y
 * `china-parts.sql-parity.test.ts`.
 *
 * Los siete primeros se tocan SÓLO con inserciones (`removed` vacío). Los seis últimos cambian
 * alguna línea porque no se puede de otra forma: `add_part_state_wait` ramifica dos INSERT;
 * `enforce_part_item_transport_follows` y `parts_contact_names` leen también la unidad; las dos
 * funciones que cambian de columnas de salida y la cuenta de repuestos de una unidad (que C2 dejó
 * como un `SELECT false, 0, 0, 0, 0`) se reescriben. En `part_projects_vehicle_status` las líneas
 * que se quitan son las que mezclaban el vehículo con la unidad: la rama de USA (`mark`, el
 * `LEFT JOIN LATERAL public._vehicle_reached_state(b.vehicle_id, m.id)`, `vehicle_transport`) sobrevive
 * entera, y el golden de B5 lo mide con una sonda que no cambió ni un byte.
 */

const CURRENT = '20261004140000_china_parts.sql'

function read(file: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
}

/** El cuerpo (entre `AS $$` y `$$;`) de la definición que empieza con `head` en `file`. */
function bodyOf(file: string, head: string): string {
  const sql = read(file)
  const start = sql.indexOf(head)
  expect(start, `${file} no define ${head}`).toBeGreaterThanOrEqual(0)
  const open = sql.indexOf('AS $$', start)
  const end = sql.indexOf('\n$$;', open)
  return sql.slice(open + 'AS $$'.length, end)
}

/** Las líneas de código: sin comentarios de línea, sin líneas en blanco y con una sola forma de espacios. */
function codeLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l !== '' && !l.startsWith('--'))
}

/** Qué se quita y qué se agrega de `before` a `after` (subsecuencia común más larga). */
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

interface BodyChange {
  /** La migración que definía el cuerpo vigente hasta C5. */
  previous: string
  /** Cómo empieza su definición en esa migración (sin el cuerpo). */
  previousHead: string
  /** Cómo empieza su definición en C6. */
  head: string
  /** Qué cambia, dicho en una línea. */
  why: string
  /** Las líneas de código vigentes que C6 quita (o reescribe: entran de nuevo en `added`). */
  removed: string[]
  /** Las líneas de código que C6 agrega. */
  added: string[]
  /**
   * La migración POSTERIOR que vuelve a redefinir el objeto, si la hay (D1 con `update_china_unit_state`):
   * C6 deja de ser la última definición pero sigue siendo el cuerpo de partida de esa redefinición,
   * cuyo cambio fija `configuracion/lib/china-stale-bodies.test.ts`.
   */
  redefinedBy?: string
}

const CHANGES: Record<string, BodyChange> = {
  update_china_unit_state: {
    previous: '20261003210000_china_flow_config.sql',
    previousHead: 'CREATE OR REPLACE FUNCTION public.update_china_unit_state(',
    head: 'CREATE OR REPLACE FUNCTION public.update_china_unit_state(',
    why: 'C1: la clave counts_as_parts_arrival (marcar una desmarca la anterior, con su auditoría).',
    redefinedBy: '20261004160000_china_stalled_units.sql',
    removed: [],
    added: [
      'v_counts_as_parts_arrival boolean;',
      'v_prev record;',
      'v_prev_set jsonb;',
      "'counts_as_parts_arrival',",
      "v_counts_as_parts_arrival := case when p_patch ? 'counts_as_parts_arrival'",
      "then (p_patch ->> 'counts_as_parts_arrival')::boolean",
      'else v_old.counts_as_parts_arrival end;',
      'and v_counts_as_parts_arrival = v_old.counts_as_parts_arrival',
      'if v_counts_as_parts_arrival and not v_old.counts_as_parts_arrival then',
      'for v_prev in',
      'update public.china_unit_states',
      'set counts_as_parts_arrival = false,',
      'updated_by = auth.uid()',
      'where counts_as_parts_arrival and id <> p_id',
      'returning *',
      'loop',
      'v_prev_set := jsonb_build_object(',
      "'name', v_prev.name, 'description', v_prev.description,",
      "'color', v_prev.color, 'icon', v_prev.icon,",
      "'is_initial', v_prev.is_initial, 'is_final', v_prev.is_final,",
      "'sort_order', v_prev.sort_order, 'is_active', v_prev.is_active,",
      "'counts_as_parts_arrival', v_prev.counts_as_parts_arrival);",
      'insert into public.audit_logs',
      '(action, actor_id, target_table, target_id, old_data, new_data)',
      'values',
      "('state_updated', auth.uid(), 'china_unit_states', v_prev.id,",
      "v_prev_set || jsonb_build_object('counts_as_parts_arrival', true),",
      'v_prev_set);',
      'end loop;',
      'end if;',
      'counts_as_parts_arrival = v_counts_as_parts_arrival,',
      "'counts_as_parts_arrival', v_old.counts_as_parts_arrival,",
      "'counts_as_parts_arrival', v_counts_as_parts_arrival,",
    ],
  },
  change_part_item_state: {
    previous: '20261003200000_flow_waits_evaluation.sql',
    previousHead:
      'CREATE OR REPLACE FUNCTION "public"."change_part_item_state"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."change_part_item_state"(',
    why: 'E2: la espera a una fase de China, ANTES de los tres mensajes de siempre, que no cambian.',
    removed: [],
    added: [
      'v_missing_china_waits text;',
      'select string_agg(',
      'public._vehicle_wait_label(cs.name, w.status, w.ended_in),',
      "', ' order by cs.name",
      ')',
      'into v_missing_china_waits',
      'from public.part_state_requirements req',
      'join public.china_unit_states cs on cs.id = req.wait_china_state_id',
      'cross join lateral public._project_china_wait(v_item.project_id, req.wait_china_state_id) w',
      'where req.state_id = p_to_state_id',
      'and req.is_blocking',
      "and req.kind = 'wait'",
      "and w.status in ('pending', 'ended');",
      'if v_missing_china_waits is not null then',
      "v_missing_waits := coalesce(v_missing_waits || ', ', '') || v_missing_china_waits;",
      'end if;',
    ],
  },
  set_part_state_requirement_blocking: {
    previous: '20261003190000_flow_waits.sql',
    previousHead:
      'CREATE OR REPLACE FUNCTION "public"."set_part_state_requirement_blocking"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."set_part_state_requirement_blocking"(',
    why: 'E1: la rama que nombra «Espera a «X» de China» en la bitácora.',
    removed: [],
    added: [
      'if v_old.wait_china_state_id is not null then',
      "select 'Espera a «' || ox.name || '» de China' into v_doc_name",
      'from public.china_unit_states ox where ox.id = v_old.wait_china_state_id;',
      'end if;',
    ],
  },
  remove_part_state_requirement: {
    previous: '20261003190000_flow_waits.sql',
    previousHead:
      'CREATE OR REPLACE FUNCTION "public"."remove_part_state_requirement"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."remove_part_state_requirement"(',
    why: 'E1: la misma rama.',
    removed: [],
    added: [
      'if v_old.wait_china_state_id is not null then',
      "select 'Espera a «' || ox.name || '» de China' into v_doc_name",
      'from public.china_unit_states ox where ox.id = v_old.wait_china_state_id;',
      'end if;',
    ],
  },
  delete_china_unit_state: {
    previous: '20261003230000_china_units.sql',
    previousHead:
      'CREATE OR REPLACE FUNCTION "public"."delete_china_unit_state"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."delete_china_unit_state"(',
    why: 'C2: las fases de Repuestos que la esperan (lo que C2 dejó marcado), antes del chequeo de la fase inicial.',
    removed: [],
    added: [
      'v_wait_count integer;',
      'v_wait_names text;',
      "select count(*), string_agg('«' || ow.name || '»', ', ' order by ow.name)",
      'into v_wait_count, v_wait_names',
      'from public.part_state_requirements wr',
      'join public.part_states ow on ow.id = wr.state_id',
      'where wr.wait_china_state_id = p_id;',
      'if v_wait_count = 1 then',
      "raise exception 'No se puede borrar «%»: la fase % del flujo Repuestos espera a ésta. Quitá esa espera o jubilá esta fase.',",
      "v_old.name, v_wait_names using errcode = '23514';",
      'elsif v_wait_count > 1 then',
      "raise exception 'No se puede borrar «%»: % fases del flujo Repuestos esperan a ésta (%). Quitá esas esperas o jubilá esta fase.',",
      "v_old.name, v_wait_count, v_wait_names using errcode = '23514';",
      'end if;',
    ],
  },
  delete_china_unit: {
    previous: '20261004130000_china_documents.sql',
    previousHead: 'CREATE OR REPLACE FUNCTION "public"."delete_china_unit"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."delete_china_unit"(',
    why: 'C5: una unidad con proyecto de repuestos no se borra (§2.5).',
    removed: [],
    added: [
      'v_projects integer;',
      'select count(*) into v_projects',
      'from public.part_projects pp',
      'where pp.china_unit_id = p_id;',
      'if v_projects > 0 then',
      "raise exception 'No se puede borrar la unidad «%»: tiene un proyecto de repuestos. Las piezas y los pagos del proyecto dependen de ella; seguí su flujo hasta una fase final.',",
      "v_old.model_label using errcode = '23514';",
      'end if;',
    ],
  },
  part_project_waits: {
    previous: '20261003200000_flow_waits_evaluation.sql',
    previousHead: 'CREATE FUNCTION "public"."part_project_waits"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."part_project_waits"(',
    why: 'E2: las esperas a una fase de China, con UNION ALL.',
    removed: [],
    added: [
      'UNION ALL',
      'SELECT p.id,',
      'r.id,',
      'r.state_id,',
      'r.wait_china_state_id,',
      'cs.name,',
      'r.is_blocking,',
      'w.status,',
      'w.ended_in,',
      'public._vehicle_wait_label(cs.name, w.status, w.ended_in)',
      'FROM public.part_projects p',
      "JOIN public.part_state_requirements r ON r.kind = 'wait'",
      'JOIN public.china_unit_states cs ON cs.id = r.wait_china_state_id',
      'CROSS JOIN LATERAL public._project_china_wait(p.id, r.wait_china_state_id) w',
      'WHERE p.id = ANY (COALESCE(p_project_ids, ARRAY[]::uuid[]))',
    ],
  },
  add_part_state_wait: {
    previous: '20261003190000_flow_waits.sql',
    previousHead: 'CREATE OR REPLACE FUNCTION "public"."add_part_state_wait"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."add_part_state_wait"(',
    why: 'E1: la fase esperada puede ser de China (misma firma).',
    removed: [
      "v_label := 'Espera a «' || v_wait_name || '» de USA';",
      'where state_id = p_state_id and wait_vehicle_state_id = p_wait_state_id) then',
      "raise exception '«%» de USA ya es una espera de «%».', v_wait_name, v_state_name",
      "'wait_flow', 'USA',",
    ],
    added: [
      'v_is_china boolean := false;',
      'select name into v_wait_name from public.china_unit_states where id = p_wait_state_id;',
      'v_is_china := found;',
      'end if;',
      'if not found then',
      "v_label := 'Espera a «' || v_wait_name || '» de ' || case when v_is_china then 'China' else 'USA' end;",
      'where state_id = p_state_id',
      'and (wait_vehicle_state_id = p_wait_state_id or wait_china_state_id = p_wait_state_id)) then',
      "raise exception '«%» de % ya es una espera de «%».', v_wait_name,",
      "case when v_is_china then 'China' else 'USA' end, v_state_name",
      'if v_is_china then',
      '(state_id, kind, wait_china_state_id, is_blocking, notes, created_by)',
      'values',
      "(p_state_id, 'wait', p_wait_state_id, coalesce(p_is_blocking, false), v_notes, auth.uid())",
      'returning id into v_id;',
      'else',
      'insert into public.part_state_requirements',
      'end if;',
      "'wait_flow', case when v_is_china then 'China' else 'USA' end,",
    ],
  },
  enforce_part_item_transport_follows: {
    previous: '20261003170000_part_item_travels_with_vehicle.sql',
    previousHead:
      'CREATE OR REPLACE FUNCTION "public"."enforce_part_item_transport_follows"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."enforce_part_item_transport_follows"(',
    why: 'T2: un proyecto con unidad también tiene con qué viajar; separar copia el transporte de la unidad.',
    removed: [
      "select * into v_t from public.part_item_transport x where x.item_id = old.id and x.source = 'usa';",
      'select p.vehicle_id into v_new_vehicle from public.part_projects p where p.id = new.project_id;',
      "select * into v_t from public.part_item_transport x where x.item_id = old.id and x.source = 'usa';",
    ],
    added: [
      "select * into v_t from public.part_item_transport x where x.item_id = old.id and x.source in ('usa', 'china');",
      'select coalesce(p.vehicle_id, p.china_unit_id) into v_new_vehicle from public.part_projects p where p.id = new.project_id;',
      "select * into v_t from public.part_item_transport x where x.item_id = old.id and x.source in ('usa', 'china');",
    ],
  },
  parts_contact_names: {
    previous: '20261003170000_part_item_travels_with_vehicle.sql',
    previousHead: 'CREATE OR REPLACE FUNCTION "public"."parts_contact_names"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."parts_contact_names"(',
    why: 'T2: la naviera que un repuesto hereda de una unidad.',
    removed: ["where t.source = 'usa'"],
    added: ["where t.source in ('usa', 'china')"],
  },
  part_projects_vehicle_status: {
    previous: '20261003200000_flow_waits_evaluation.sql',
    previousHead:
      'CREATE OR REPLACE FUNCTION "public"."part_projects_vehicle_status"(',
    head: 'CREATE FUNCTION "public"."part_projects_vehicle_status"(',
    why: 'E2: la unidad China y la columna `flow` (DROP + CREATE: cambia las columnas de salida).',
    removed: [
      'v.id AS vehicle_id',
      'm.name AS phase_name,',
      'r.reached_on,',
      'r.ended_in,',
      "CASE WHEN c.vehicle_id IS NULL THEN 'manual' ELSE 'history' END,",
      'WHEN c.vehicle_id IS NULL THEN c.vehicle_arrived_on',
      't.eta,',
      "CASE WHEN c.status = 'ended' THEN c.ended_in END",
    ],
    added: [
      'cmark AS (',
      'SELECT cs.id, cs.name',
      'FROM public.china_unit_states cs',
      'WHERE cs.counts_as_parts_arrival',
      '),',
      'v.id AS vehicle_id,',
      'u.id AS unit_id',
      'LEFT JOIN public.china_units u',
      'ON u.id = p.china_unit_id',
      'b.unit_id,',
      'CASE WHEN b.unit_id IS NOT NULL THEN cm.name ELSE m.name END AS phase_name,',
      'CASE WHEN b.unit_id IS NOT NULL THEN cr.reached_on ELSE r.reached_on END AS reached_on,',
      'CASE WHEN b.unit_id IS NOT NULL THEN cr.ended_in ELSE r.ended_in END AS ended_in,',
      'WHEN b.unit_id IS NOT NULL THEN',
      "CASE WHEN cm.id IS NULL THEN 'unconfigured' ELSE cr.status END",
      'LEFT JOIN cmark cm ON true',
      'LEFT JOIN LATERAL public._china_unit_reached_state(b.unit_id, cm.id) cr ON true',
      "CASE WHEN c.vehicle_id IS NULL AND c.unit_id IS NULL THEN 'manual' ELSE 'history' END,",
      'WHEN c.vehicle_id IS NULL AND c.unit_id IS NULL THEN c.vehicle_arrived_on',
      'COALESCE(t.eta, ct.eta),',
      "CASE WHEN c.status = 'ended' THEN c.ended_in END,",
      "CASE WHEN c.unit_id IS NOT NULL THEN 'china' WHEN c.vehicle_id IS NOT NULL THEN 'usa' END",
      'LEFT JOIN public.china_unit_transport ct ON ct.unit_id = c.unit_id',
    ],
  },
  china_container_groups: {
    previous: '20261004120000_china_containers.sql',
    previousHead:
      'CREATE OR REPLACE FUNCTION "public"."china_container_groups"(',
    head: 'CREATE FUNCTION "public"."china_container_groups"(',
    why: 'C4: la cuenta de repuestos que viajan (DROP + CREATE: cambia las columnas de salida).',
    removed: [
      ')',
      'select g.disp, g.nums, g.n, g.fd, g.ld, g.fe, g.le, g.ed, g.lu, count(*) over ()',
      'offset greatest(coalesce(p_offset, 0), 0);',
    ],
    added: [
      'tr.unit_id as unit_id,',
      '),',
      'pg as (',
      'select g.*, count(*) over () as total',
      'offset greatest(coalesce(p_offset, 0), 0)',
      '),',
      'pc as (',
      'select t.grp, count(i.id)::integer as parts',
      'from t',
      'join pg on pg.grp = t.grp',
      'join public.part_projects pp on pp.china_unit_id = t.unit_id',
      'join public.part_items i',
      'on i.project_id = pp.id',
      'and i.surplus_at is null',
      "and i.transport_follows = 'vehicle'",
      'where t.shown',
      'group by t.grp',
      ')',
      'select pg.disp, pg.nums, pg.n, pg.fd, pg.ld, pg.fe, pg.le, pg.ed, pg.lu,',
      "case when public.has_permission('parts.project.read') then coalesce(pc.parts, 0) end,",
      'pg.total',
      'from pg',
      'left join pc on pc.grp = pg.grp',
      'order by pg.fe nulls last, pg.disp;',
    ],
  },
  _china_unit_parts_wait_facts: {
    previous: '20261003230000_china_units.sql',
    previousHead:
      'CREATE OR REPLACE FUNCTION "public"."_china_unit_parts_wait_facts"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."_china_unit_parts_wait_facts"(',
    why: 'C2: la cuenta real (C2 la dejó respondiendo siempre «no aplica»).',
    removed: ['SELECT false, 0, 0, 0, 0'],
    added: [
      'WITH s AS (',
      'SELECT r.status',
      'FROM public.part_projects p',
      'JOIN public.part_items i ON i.project_id = p.id AND i.surplus_at IS NULL',
      'CROSS JOIN LATERAL public._part_item_reached_state(i.id, p_part_state_id) r',
      'WHERE p.china_unit_id = p_unit_id',
      'AND p.closed_at IS NULL',
      ')',
      'SELECT count(*) > 0,',
      'count(*)::integer,',
      "(count(*) FILTER (WHERE s.status IN ('arrived', 'passed')))::integer,",
      "(count(*) FILTER (WHERE s.status = 'ended'))::integer,",
      "(count(*) FILTER (WHERE s.status = 'pending'))::integer",
      'FROM s',
    ],
  },
}

/** Los que se tocan sólo con inserciones. */
const INSERT_ONLY = [
  'update_china_unit_state',
  'change_part_item_state',
  'set_part_state_requirement_blocking',
  'remove_part_state_requirement',
  'delete_china_unit_state',
  'delete_china_unit',
  'part_project_waits',
]

describe.each(Object.entries(CHANGES))('%s en C6', (name, change) => {
  it('C6 es su última definición: ninguna migración posterior la vuelve a redefinir (salvo la que se dice)', () => {
    const definers = migrationFiles().filter((f) =>
      read(f).includes(change.head),
    )
    expect(definers.at(change.redefinedBy ? -2 : -1)).toBe(CURRENT)
    if (change.redefinedBy) {
      expect(definers.at(-1)).toBe(change.redefinedBy)
    }
  })

  it('el cuerpo de partida es el vigente: el de la migración anterior que la define', () => {
    expect(read(change.previous)).toContain(change.previousHead)
  })

  it('cada línea de código vigente sobrevive entera y en orden, salvo las quitadas; las agregadas son una lista literal', () => {
    const { removed, added } = diff(
      codeLines(bodyOf(change.previous, change.previousHead)),
      codeLines(bodyOf(CURRENT, change.head)),
    )
    expect(removed).toEqual(change.removed)
    expect(added).toEqual(change.added)
  })

  it('el cuerpo vigente de la base es el de C6 (o el de la migración que lo redefine después)', () => {
    expect(codeLines(sqlFunction(name).src)).toEqual(
      codeLines(bodyOf(change.redefinedBy ?? CURRENT, change.head)),
    )
  })
})

describe('C6 toca con SÓLO inserciones lo que no necesita más', () => {
  it.each(INSERT_ONLY)(
    '%s: no se quita ni se cambia NINGUNA línea del cuerpo vigente',
    (name) => {
      expect(CHANGES[name]!.removed).toEqual([])
    },
  )

  it('change_part_item_state: los tres mensajes de siempre, sus SQLSTATE y el orden de los chequeos son los de E2', () => {
    const { src } = sqlFunction('change_part_item_state')
    for (const kept of [
      "has_permission('parts.item.advance')",
      "errcode = 'PT409'",
      'for update',
      '\'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %\'',
      '\'Faltan datos obligatorios para "%": %\'',
      "'part_item_state_changed'",
    ]) {
      expect(src, kept).toContain(kept)
    }
    // La espera a China va DESPUÉS de la de USA y ANTES de los mensajes de siempre.
    const usa = src.indexOf("and w.status in ('pending', 'ended');")
    const china = src.indexOf('into v_missing_china_waits')
    const raise = src.indexOf('if v_missing_waits is not null then')
    expect(usa).toBeGreaterThan(-1)
    expect(china).toBeGreaterThan(usa)
    expect(china).toBeLessThan(raise)
  })
})

describe('part_projects_vehicle_status: la rama de USA es la de E2, línea por línea', () => {
  it('sobreviven la fase marcada de USA, la regla común contra ella, el filtro de la papelera y la estimada del vehículo', () => {
    const lines = new Set(
      codeLines(sqlFunction('part_projects_vehicle_status').src),
    )
    for (const kept of [
      'WITH mark AS (',
      'SELECT s.id, s.name',
      'FROM public.vehicle_states s',
      'WHERE s.counts_as_parts_arrival',
      'LEFT JOIN public.vehicles v',
      'ON v.id = p.vehicle_id AND v.deleted_at IS NULL',
      'LEFT JOIN mark m ON true',
      'LEFT JOIN LATERAL public._vehicle_reached_state(b.vehicle_id, m.id) r ON true',
      'LEFT JOIN public.vehicle_transport t ON t.vehicle_id = c.vehicle_id',
      "WHEN m.id IS NULL THEN 'unconfigured'",
      'ELSE r.status',
    ]) {
      expect(lines.has(kept), kept).toBe(true)
    }
  })
})
