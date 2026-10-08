import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  functionsMentioning,
  historyFiles,
  readMigration,
  sqlCheckConstraint,
  sqlFunction,
  umbralPorRequisitoProbe,
} from '../../../../test/sql-parity/catalog'
import type { UmbralMismoComportamiento } from '../../../../test/sql-parity/umbral-por-requisito-probe'
import { buildFlowModel } from './flow-model'
import { candidateOf } from './phase-out-of-rule'

/**
 * Paso 3a de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md §12;
 * docs/DECISIONES.md, 2026-10-08): el UMBRAL POR REQUISITO, sólo la plomería. El dueño decidió que el
 * umbral de «chapería pagada» sea por fase, así que vive en la fila del requisito
 * (`vehicle_state_requirements.threshold_pct`) y viaja al evaluador como un tercer argumento.
 *
 * Es el paso de más riesgo de la serie porque redefine `change_vehicle_state` y las funciones que
 * comparten su evaluador. Cuatro redes:
 *
 *  1. EL TEXTO. Cada función redefinida parte de su cuerpo vigente y la diferencia es una lista
 *     literal (como `ADDED_BY_S1`): las ocho del camino del evaluador cambian UNA línea, la llamada; el
 *     evaluador no cambia de cuerpo; el trigger de forma y las dos gemelas del alta sólo suman líneas.
 *  2. QUIÉN LLAMA AL EVALUADOR. La lista sale del catálogo (no de un grep del repo) y cada llamada pasa
 *     el umbral. Un llamador nuevo es rojo hasta que se decide.
 *  3. LA CONDUCTA (`test/sql-parity/umbral-por-requisito-probe.ts`). Con la columna en NULL, todo da lo
 *     mismo que antes de la migración: `umbral-por-requisito.pre.json` es la misma sonda corrida sobre
 *     la base SIN esta migración (sobre el seed de 03_flujos.sql). Y con una clave de prueba que toma
 *     umbral, el valor llega al evaluador desde cada función.
 *  4. EL CAMPO EN TS: viaja en el modelo de la pantalla y en el candidato del «cuántos quedarían», sin
 *     mostrarse (la pantalla es el paso 3b).
 *
 * Si el seed de producción cambia (otras fases o requisitos), el golden deja de describir «lo de
 * antes»: se vuelve a capturar corriendo la sonda sobre una base sin esta migración, no se edita a mano.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const FILE = '20261008130000_umbral_por_requisito.sql'
const S1 = '20261008100000_vehicle_notes.sql'
const LLEGADAS = '20261008110000_llegadas_reales.sql'
/** El paso 3b redefine dos de estas funciones (las claves de chapería): su cuerpo vigente es el de ahí. */
const CHAPERIA_REQUISITO = '20261008140000_chaperia_requisito.sql'
/** El paso 4 redefine tres (la línea del vencimiento en la cuenta de documentos). */
const VENCIDOS = '20261008150000_documentos_vencidos.sql'
const ESQUEMA = '20261007120000_esquema.sql'
const migration = readMigration(FILE)
/** Las del aplastado no están en `historyFiles()`: se leen directo. */
const esquema = readFileSync(
  path.resolve(import.meta.dirname, '../../../../supabase/migrations', ESQUEMA),
  'utf8',
)
const textOf = (file: string) =>
  file === ESQUEMA ? esquema : readMigration(file)

/** El cuerpo, entre `AS $$` y `$$;`, de la definición que empieza con `head`. */
function bodyOf(sql: string, head: string): string {
  const start = sql.indexOf(head)
  expect(start, `no está «${head}»`).toBeGreaterThanOrEqual(0)
  expect(sql.indexOf(head, start + 1), `«${head}» está dos veces`).toBe(-1)
  const bodyStart = sql.indexOf('AS $$', start) + 'AS $$'.length
  return sql.slice(bodyStart, sql.indexOf('\n$$;', start))
}

const lines = (text: string) => text.split('\n').map((l) => l.trim())

/** Subsecuencia común más larga: qué se quitó y qué se agregó (la de vehicle-notes.sql-parity). */
function diffLines(before: string[], after: string[]) {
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
  const removed: string[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      i++
      j++
    } else if (j < m && (i >= n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) {
      added.push(after[j]!)
      j++
    } else {
      removed.push(before[i]!)
      i++
    }
  }
  return { added, removed }
}

/** Una línea del camino del evaluador: la llamada gana el umbral, y nada más. */
const call = (before: string, after: string) => ({
  removed: [before],
  added: [after],
})

const SHAPE_ADDED = [
  '-- 20261008130000 (umbral por requisito): un requisito de dato lleva umbral si y sólo si su clave lo',
  '-- toma (_vehicle_state_requirement_threshold_fields()). El rango y que sólo un dato lo lleve los',
  '-- dicen los CHECK de la tabla.',
  "IF NEW.kind = 'field' THEN",
  'IF EXISTS (SELECT 1 FROM public._vehicle_state_requirement_threshold_fields() t',
  'WHERE t.field_key = NEW.field_key) THEN',
  'IF NEW.threshold_pct IS NULL THEN',
  "RAISE EXCEPTION 'El dato «%» pide un umbral: un porcentaje mayor que 0 y hasta 100.',",
  '(SELECT f.label FROM public._vehicle_state_requirement_fields() f WHERE f.field_key = NEW.field_key)',
  "USING ERRCODE = '23514';",
  'END IF;',
  'ELSIF NEW.threshold_pct IS NOT NULL THEN',
  "RAISE EXCEPTION 'El dato «%» no lleva umbral.',",
  '(SELECT f.label FROM public._vehicle_state_requirement_fields() f WHERE f.field_key = NEW.field_key)',
  "USING ERRCODE = '23514';",
  'END IF;',
  'END IF;',
  '',
]

const ADD_REMOVED = [
  'min_files, max_files, allowed_mime_types, created_by)',
  'v_min_files, v_max_files, v_mimes, auth.uid())',
  "'allowed_mime_types', v_mimes));",
]

const ADD_ADDED = [
  '-- 20261008130000: un documento no lleva umbral (también lo dice el CHECK de la tabla).',
  'if p_threshold_pct is not null then',
  "raise exception 'Un requisito de documento no lleva umbral.' using errcode = '22023';",
  'end if;',
  '',
  '-- 20261008130000: el umbral, sólo en un dato cuya clave lo toma, y mayor que 0 y hasta 100.',
  'if exists (select 1 from public._vehicle_state_requirement_threshold_fields() t',
  'where t.field_key = v_field_key) then',
  'if p_threshold_pct is null then',
  "raise exception '«%» pide un umbral: un porcentaje mayor que 0 y hasta 100.', v_doc_name",
  "using errcode = '23502';",
  'end if;',
  'if round(p_threshold_pct, 2) <= 0 or round(p_threshold_pct, 2) > 100 then',
  "raise exception 'El umbral tiene que ser mayor que 0 y como mucho 100.' using errcode = '23514';",
  'end if;',
  'elsif p_threshold_pct is not null then',
  "raise exception '«%» no lleva umbral.', v_doc_name using errcode = '22023';",
  'end if;',
  '',
  'min_files, max_files, allowed_mime_types, threshold_pct, created_by)',
  'v_min_files, v_max_files, v_mimes, round(p_threshold_pct, 2), auth.uid())',
  "'allowed_mime_types', v_mimes)",
  '-- 20261008130000: el umbral, sólo si lo hay (sin umbral, las claves de siempre).',
  '|| case when p_threshold_pct is not null',
  "then jsonb_build_object('threshold_pct', round(p_threshold_pct, 2))",
  "else '{}'::jsonb end);",
]

const TWIN_ADDED = [
  '-- 20261008130000: la firma es la de su gemela de USA (add_state_requirement), que ganó el umbral de',
  '-- un requisito de dato; en este flujo ninguna clave lo toma.',
  'if p_threshold_pct is not null then',
  "raise exception 'Un requisito de este flujo no lleva umbral.' using errcode = '22023';",
  'end if;',
  '',
]

interface Case {
  fn: string
  /** El archivo que define el cuerpo vigente de partida, y su cabecera. */
  previous: string
  previousHead: string
  /** La cabecera en esta migración. */
  head: string
  removed: string[]
  added: string[]
  /** Una migración posterior que la vuelve a definir (su cabecera ahí): lo que mide su propio test. */
  redefinedBy?: { file: string; head: string }
}

const CASES: Case[] = [
  {
    fn: 'change_vehicle_state',
    previous: S1,
    previousHead: 'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"(',
    ...call(
      'and not public._vehicle_field_is_set(p_vehicle_id, req.field_key);',
      'and not public._vehicle_field_is_set(p_vehicle_id, req.field_key, req.threshold_pct);',
    ),
    redefinedBy: {
      file: VENCIDOS,
      head: 'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"(',
    },
  },
  {
    fn: '_vehicle_field_is_set',
    previous: LLEGADAS,
    previousHead: 'CREATE OR REPLACE FUNCTION public._vehicle_field_is_set(',
    head: 'CREATE FUNCTION public._vehicle_field_is_set(',
    removed: [],
    added: [],
    redefinedBy: {
      file: CHAPERIA_REQUISITO,
      head: 'CREATE OR REPLACE FUNCTION public._vehicle_field_is_set(',
    },
  },
  {
    fn: '_vehicle_phase_kept',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public._vehicle_phase_kept(',
    head: 'CREATE OR REPLACE FUNCTION public._vehicle_phase_kept(',
    ...call(
      'and public._vehicle_field_is_set(p_vehicle_id, req.field_key)',
      'and public._vehicle_field_is_set(p_vehicle_id, req.field_key, req.threshold_pct)',
    ),
    redefinedBy: {
      file: CHAPERIA_REQUISITO,
      head: 'CREATE OR REPLACE FUNCTION public._vehicle_phase_kept(',
    },
  },
  {
    fn: '_vehicle_out_of_rule_missing',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public._vehicle_out_of_rule_missing(',
    head: 'CREATE OR REPLACE FUNCTION public._vehicle_out_of_rule_missing(',
    ...call(
      'and not public._vehicle_field_is_set(v.id, req.field_key)',
      'and not public._vehicle_field_is_set(v.id, req.field_key, req.threshold_pct)',
    ),
  },
  {
    fn: '_vehicle_requirement_unmet',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public._vehicle_requirement_unmet(',
    head: 'CREATE FUNCTION public._vehicle_requirement_unmet(',
    ...call(
      'and not public._vehicle_field_is_set(p_vehicle_id, p_field_key)',
      'and not public._vehicle_field_is_set(p_vehicle_id, p_field_key, p_threshold_pct)',
    ),
  },
  {
    fn: 'vehicle_requirement_impact',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public.vehicle_requirement_impact(',
    head: 'CREATE FUNCTION public.vehicle_requirement_impact(',
    ...call(
      'p_min_files, p_max_files, p_allowed_mime_types) is not null))::bigint',
      'p_min_files, p_max_files, p_allowed_mime_types, p_threshold_pct) is not null))::bigint',
    ),
  },
  {
    fn: 'logistics_chain_summary',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public.logistics_chain_summary(',
    head: 'CREATE OR REPLACE FUNCTION public.logistics_chain_summary(',
    ...call(
      'and not public._vehicle_field_is_set(v.vehicle_id, r.field_key))',
      'and not public._vehicle_field_is_set(v.vehicle_id, r.field_key, r.threshold_pct))',
    ),
    redefinedBy: {
      file: VENCIDOS,
      head: 'CREATE OR REPLACE FUNCTION public.logistics_chain_summary(',
    },
  },
  {
    fn: 'logistics_inbox_facts',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public.logistics_inbox_facts(',
    head: 'CREATE OR REPLACE FUNCTION public.logistics_inbox_facts(',
    ...call(
      'where not public._vehicle_field_is_set(v.vehicle_id, r.field_key)',
      'where not public._vehicle_field_is_set(v.vehicle_id, r.field_key, r.threshold_pct)',
    ),
    redefinedBy: {
      file: VENCIDOS,
      head: 'CREATE OR REPLACE FUNCTION public.logistics_inbox_facts(',
    },
  },
  {
    fn: 'enforce_vehicle_state_requirement_shape',
    previous: ESQUEMA,
    previousHead:
      'CREATE FUNCTION public.enforce_vehicle_state_requirement_shape(',
    head: 'CREATE OR REPLACE FUNCTION public.enforce_vehicle_state_requirement_shape(',
    removed: [],
    added: SHAPE_ADDED,
  },
  {
    fn: 'add_state_requirement',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public.add_state_requirement(',
    head: 'CREATE FUNCTION public.add_state_requirement(',
    removed: ADD_REMOVED,
    added: ADD_ADDED,
  },
  {
    fn: 'add_part_state_requirement',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public.add_part_state_requirement(',
    head: 'CREATE FUNCTION public.add_part_state_requirement(',
    removed: [],
    added: TWIN_ADDED,
  },
  {
    fn: 'add_china_unit_state_requirement',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public.add_china_unit_state_requirement(',
    head: 'CREATE OR REPLACE FUNCTION "public"."add_china_unit_state_requirement"(',
    removed: [],
    added: TWIN_ADDED,
  },
]

describe('la migración', () => {
  it('va después de los pasos 1 y 2 (y antes del 3b) y es un solo BEGIN … COMMIT', () => {
    const files = historyFiles()
    const at = files.indexOf(FILE)
    expect(files[at + 1]).toBe(CHAPERIA_REQUISITO)
    expect(files.slice(at - 3, at)).toEqual([
      S1,
      LLEGADAS,
      '20261008120000_chaperia.sql',
    ])
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
  })

  it('la cabecera dice de qué depende y trae las consultas de solo lectura para producción; el DO aborta sin S1', () => {
    expect(migration).toMatch(/DEPENDE de 20261008100000 \(S1\)/)
    expect(migration).toMatch(/AS requisitos_de_dato,/)
    expect(migration).toMatch(
      /to_regclass\('public\.vehicle_notes'\) IS NOT NULL\s+AS s1_aplicada/,
    )
    expect(migration).toMatch(
      /SELECT count\(\*\) AS con_umbral FROM public\.vehicle_state_requirements WHERE threshold_pct IS NOT NULL;/,
    )
    const code = migration.replace(/^--.*$/gm, '')
    expect(code).toMatch(
      /IF to_regclass\('public\.vehicle_notes'\) IS NULL THEN\s+RAISE EXCEPTION/,
    )
    expect(code).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('las firmas viejas se borran en el mismo archivo que crea las nuevas', () => {
    for (const drop of [
      'DROP FUNCTION public._vehicle_field_is_set(uuid, text);',
      'DROP FUNCTION public._vehicle_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]);',
      'DROP FUNCTION public.vehicle_requirement_impact(uuid, text, text, uuid, integer, integer, text[]);',
      'DROP FUNCTION public.add_state_requirement(uuid, text, uuid, text, boolean, text, integer, integer, text[]);',
      'DROP FUNCTION public.add_part_state_requirement(uuid, text, uuid, text, boolean, text, integer, integer, text[]);',
      'DROP FUNCTION public.add_china_unit_state_requirement(uuid, text, uuid, text, boolean, text, integer, integer, text[]);',
    ]) {
      expect(migration).toContain(drop)
    }
  })

  it('cada función que crea o reemplaza repite su REVOKE a PUBLIC y a anon, estático y con la firma completa', () => {
    const ADD =
      '(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric)'
    const signatures = [
      'public._vehicle_state_requirement_threshold_fields()',
      'public.enforce_vehicle_state_requirement_shape()',
      'public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric)',
      'public._vehicle_phase_kept(p_vehicle_id uuid)',
      'public._vehicle_out_of_rule_missing(p_vehicle_id uuid)',
      'public.logistics_chain_summary(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[])',
      'public.logistics_inbox_facts(p_scoped boolean, p_today date, p_eta_warn_days integer)',
      'public._vehicle_requirement_unmet(p_vehicle_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric)',
      'public.vehicle_requirement_impact(p_state_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric)',
      `public.add_state_requirement${ADD}`,
      `public.add_part_state_requirement${ADD}`,
      `public.add_china_unit_state_requirement${ADD}`,
    ]
    for (const sig of signatures) {
      expect(migration, sig).toContain(
        `REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`,
      )
      expect(migration, sig).toContain(
        `REVOKE ALL ON FUNCTION ${sig} FROM anon;`,
      )
    }
    const cvs = '"public"."change_vehicle_state"("uuid", "uuid", "text")'
    expect(migration).toContain(`REVOKE ALL ON FUNCTION ${cvs} FROM PUBLIC;`)
    expect(migration).toContain(`REVOKE ALL ON FUNCTION ${cvs} FROM "anon";`)
    // Trece funciones definidas, ni una más: las de CASES y la lista de claves con umbral.
    const defined = [
      ...migration.matchAll(
        /^CREATE (?:OR REPLACE )?FUNCTION "?public"?\."?([a-z_]+)"?\(/gm,
      ),
    ].map((m) => m[1])
    expect(defined.sort()).toEqual(
      [
        ...CASES.map((c) => c.fn),
        '_vehicle_state_requirement_threshold_fields',
      ].sort(),
    )
  })

  it('ninguna clave existente tomaba umbral: la lista nació vacía, y la única que la llena es la de chapería (paso 3b)', () => {
    expect(
      bodyOf(
        migration,
        'CREATE FUNCTION public._vehicle_state_requirement_threshold_fields(',
      ),
    ).not.toMatch(/'[a-z]+\.[a-z_]+'/)
    expect(umbralPorRequisitoProbe().umbral?.['realThresholdFields']).toEqual([
      'bodywork.threshold_paid',
    ])
  })
})

describe.each(CASES)(
  '$fn: el cuerpo vigente de partida, más la diferencia literal',
  (c) => {
    const before = lines(bodyOf(textOf(c.previous), c.previousHead))
    const after = lines(bodyOf(migration, c.head))
    const diff = diffLines(before, after)

    it('lo quitado (o cambiado) es exactamente la lista', () => {
      expect(diff.removed).toEqual(c.removed)
    })

    it('lo agregado es exactamente la lista', () => {
      // Como conjunto ordenado: `end if;` y las líneas en blanco están en lo agregado y en lo vigente.
      expect([...diff.added].sort()).toEqual([...c.added].sort())
    })

    it('el catálogo (la base de verdad) trae el cuerpo de esta migración (o el de la que la redefine)', () => {
      const current = c.redefinedBy
        ? bodyOf(readMigration(c.redefinedBy.file), c.redefinedBy.head)
        : bodyOf(migration, c.head)
      expect(sqlFunction(c.fn).src.trim()).toBe(current.trim())
    })
  },
)

describe('las firmas', () => {
  it('el evaluador gana p_threshold y sigue SECURITY INVOKER; change_vehicle_state no cambia de firma', () => {
    const fn = sqlFunction('_vehicle_field_is_set')
    expect(fn.args).toBe(
      'p_vehicle_id uuid, p_field_key text, p_threshold numeric',
    )
    expect(fn.securityDefiner).toBe(false)
    expect(migration).toContain(
      'CREATE FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric DEFAULT NULL::numeric) RETURNS boolean',
    )
    expect(sqlFunction('change_vehicle_state').args).toBe(
      'p_vehicle_id uuid, p_to_state_id uuid, p_note text',
    )
  })

  it('las dos de candidato y las tres altas ganan p_threshold_pct al final, con DEFAULT NULL', () => {
    for (const fn of [
      '_vehicle_requirement_unmet',
      'vehicle_requirement_impact',
      'add_state_requirement',
      'add_part_state_requirement',
      'add_china_unit_state_requirement',
    ]) {
      expect(sqlFunction(fn).args, fn).toMatch(/, p_threshold_pct numeric$/)
    }
    expect(
      migration.match(/p_threshold_pct numeric DEFAULT NULL::numeric\)/g),
    ).toHaveLength(5)
  })
})

describe('quién llama al evaluador: la lista sale del catálogo y cada uno le pasa el umbral', () => {
  const CALLERS = [
    '_vehicle_out_of_rule_missing',
    '_vehicle_phase_kept',
    '_vehicle_requirement_unmet',
    'change_vehicle_state',
    'logistics_chain_summary',
    'logistics_inbox_facts',
  ]

  it('son exactamente seis: los del diseño más la Cadena y la Bandeja (un llamador nuevo es rojo hasta que se decide)', () => {
    expect(functionsMentioning('public._vehicle_field_is_set(')).toEqual(
      CALLERS,
    )
  })

  it.each(CALLERS)(
    '%s: cada llamada pasa el umbral (de la fila o del candidato)',
    (fn) => {
      const calls = [
        ...sqlFunction(fn).src.matchAll(
          /public\._vehicle_field_is_set\(([^)]*)\)/g,
        ),
      ].map((m) => m[1]!)
      expect(calls.length).toBeGreaterThan(0)
      for (const args of calls) {
        expect(args, fn).toMatch(/,\s*(req\.|r\.|p_)threshold_pct$/)
      }
    },
  )
})

describe('la columna', () => {
  it('el umbral va entre 0 (excluido) y 100, y sólo en un requisito de dato', () => {
    expect(
      sqlCheckConstraint('vehicle_state_requirements_threshold_pct_check')
        .definition,
    ).toBe(
      'CHECK (threshold_pct IS NULL OR threshold_pct > 0::numeric AND threshold_pct <= 100::numeric)',
    )
    expect(
      sqlCheckConstraint('vehicle_state_requirements_threshold_pct_kind_check')
        .definition,
    ).toBe("CHECK (threshold_pct IS NULL OR kind = 'field'::text)")
    expect(migration).toContain('ADD COLUMN threshold_pct numeric(5,2),')
  })
})

describe('la conducta (sonda): con la columna en NULL, lo mismo que antes', () => {
  const probe = umbralPorRequisitoProbe()
  const before = JSON.parse(
    readFileSync(
      path.resolve(
        import.meta.dirname,
        '../../../../test/sql-parity/umbral-por-requisito.pre.json',
      ),
      'utf8',
    ),
  ) as UmbralMismoComportamiento

  it('las transiciones del seed, cada clave del catálogo, la vista previa, H2, H3, el «cuántos quedarían», la Bandeja y la Cadena: igual que antes de la migración', () => {
    expect(probe.mismoComportamiento).toEqual(before)
  })

  it('el golden no es un recorrido vacío: mide todas las transiciones del seed y frena donde el seed pide algo', () => {
    expect(Object.keys(before.seedTransitions)).toHaveLength(12)
    expect(
      before.seedTransitions['Grua EEUU → Puerto EEUU']?.vacio.message,
    ).toContain('Faltan datos obligatorios: Booking / BL')
    expect(before.seedTransitions['Grua EEUU → Puerto EEUU']?.completo).toEqual(
      { sqlstate: null, message: null },
    )
    expect(Object.keys(before.fieldIsSet)).toHaveLength(13)
    expect(before.permanence['vaciarContenedor']?.sqlstate).toBe('23514')
  })

  it('ningún requisito que ya existía ganó un umbral', () => {
    expect(probe.umbral?.['existingRequirementsAllNull']).toBe(true)
    expect(probe.umbral?.['realCatalogHasProbeKey']).toBe(false)
  })
})

describe('la conducta (sonda): el umbral llega al evaluador', () => {
  const u = umbralPorRequisitoProbe().umbral as Record<string, unknown>
  const OK = { sqlstate: null, message: null }
  const at = (key: string) => u[key] as Record<string, unknown>

  it('el evaluador recibe el valor; una clave que no lo usa lo ignora', () => {
    expect(u['fieldIsSet']).toEqual({
      con50: true,
      con80: false,
      sinUmbral: false,
      sinContenedorCon50: false,
      claveQueNoLoUsaIgnoraElUmbral: true,
    })
  })

  it('la RPC y la vista previa: la fila de u50 deja pasar, la de u80 (bloqueante) no', () => {
    expect(at('rpc')['aU50']).toEqual(OK)
    expect(at('rpc')['aU50SinContenedor']).toEqual({
      sqlstate: 'P0001',
      message: 'Faltan datos obligatorios para "Sonda UPR u50": Sonda umbral',
    })
    expect(u['rpcU80']).toEqual({
      sqlstate: 'P0001',
      message: 'Faltan datos obligatorios para "Sonda UPR u80": Sonda umbral',
    })
    expect(u['preview']).toEqual([
      {
        to: 'Sonda UPR u50',
        message: 'Faltan datos obligatorios para "Sonda UPR u50": Sonda umbral',
      },
      // u80 todavía sólo avisa en ese momento.
      { to: 'Sonda UPR u80', message: null },
    ])
  })

  it('H2: lo que se cumple se mide con el umbral de la fila, y vaciar lo que se cumplía se rechaza', () => {
    expect(u['kept']).toEqual({
      enU50: { state: 'Sonda UPR u50', kept: ['Sonda umbral'] },
      enU80: { state: 'Sonda UPR u80', kept: [] },
    })
    expect(
      (at('permanence')['vaciarEnU50'] as { sqlstate: string }).sqlstate,
    ).toBe('23514')
    expect(at('permanence')['vaciarEnU80']).toEqual(OK)
  })

  it('H3: fuera de regla con el umbral de la fila, la interna y el lector', () => {
    expect(u['missing']).toEqual({
      enU50: [{ missing_fields: [], missing_docs: [] }],
      enU80: [{ missing_fields: ['Sonda umbral'], missing_docs: [] }],
    })
    expect(u['outOfRule']).toEqual([
      {
        vehicle_name: 'Sonda UPR umbral en u80',
        missing_fields: ['Sonda umbral'],
      },
    ])
  })

  it('el «cuántos quedarían» y su interna reciben el umbral del candidato', () => {
    expect(u['impact']).toEqual({
      con50: { checked: 3, unmet: 1 },
      con80: { checked: 3, unmet: 3 },
      sinUmbral: { checked: 3, unmet: 3 },
    })
    expect(u['unmet']).toEqual({ con50: null, con80: 'Sonda umbral' })
  })

  it('la Bandeja y la Cadena reciben el umbral de la fila (con NULL dirían «bloqueado» a los tres)', () => {
    expect(u['inbox']).toEqual([
      {
        name: 'Sonda UPR umbral con contenedor',
        next: 'Sonda UPR u50',
        blocked: false,
        missing: [],
      },
      {
        name: 'Sonda UPR umbral en u80',
        next: 'Sonda UPR u50',
        blocked: false,
        missing: [],
      },
      {
        name: 'Sonda UPR umbral sin contenedor',
        next: 'Sonda UPR u50',
        blocked: true,
        missing: ['Sonda umbral'],
      },
    ])
    expect(u['chain']).toEqual([
      { state: 'Sonda UPR u0', vehicles: 3, blocked: 1 },
    ])
  })

  it('la forma: el CHECK rechaza 0, negativo, más de 100 y el umbral fuera de un dato; el trigger, la clave que no lo toma y la que lo exige sin él', () => {
    const shape = at('shape')
    const check = (name: string) => ({
      sqlstate: '23514',
      message: `new row for relation "vehicle_state_requirements" violates check constraint "${name}"`,
    })
    for (const k of ['cero', 'negativo', 'masDeCien']) {
      expect(shape[k], k).toEqual(
        check('vehicle_state_requirements_threshold_pct_check'),
      )
    }
    for (const k of ['enDocumento', 'enEspera']) {
      expect(shape[k], k).toEqual(
        check('vehicle_state_requirements_threshold_pct_kind_check'),
      )
    }
    expect(shape['cien']).toEqual(OK)
    expect(shape['unCentesimo']).toEqual(OK)
    expect(shape['cambiarleElUmbral']).toEqual(OK)
    expect(shape['claveQueNoLoToma']).toEqual({
      sqlstate: '23514',
      message: 'El dato «Naviera» no lleva umbral.',
    })
    const sinUmbral = {
      sqlstate: '23514',
      message:
        'El dato «Sonda umbral» pide un umbral: un porcentaje mayor que 0 y hasta 100.',
    }
    expect(shape['claveQueLoExigeSinUmbral']).toEqual(sinUmbral)
    expect(shape['quitarleElUmbral']).toEqual(sinUmbral)
  })

  it('el alta: mensajes legibles antes del CHECK crudo, y las dos gemelas rechazan un umbral', () => {
    expect(at('add')).toEqual({
      claveQueNoLoToma: {
        sqlstate: '22023',
        message: '«Naviera» no lleva umbral.',
      },
      sinUmbral: {
        sqlstate: '23502',
        message:
          '«Sonda umbral» pide un umbral: un porcentaje mayor que 0 y hasta 100.',
      },
      cero: {
        sqlstate: '23514',
        message: 'El umbral tiene que ser mayor que 0 y como mucho 100.',
      },
      cientoCincuenta: {
        sqlstate: '23514',
        message: 'El umbral tiene que ser mayor que 0 y como mucho 100.',
      },
      documento: {
        sqlstate: '22023',
        message: 'Un requisito de documento no lleva umbral.',
      },
      repuestos: {
        sqlstate: '22023',
        message: 'Un requisito de este flujo no lleva umbral.',
      },
      china: {
        sqlstate: '22023',
        message: 'Un requisito de este flujo no lleva umbral.',
      },
      conUmbral: OK,
    })
    expect(u['addSaved']).toBe(50)
    expect(u['addAudit']).toEqual({
      name: 'Sonda umbral → Sonda UPR u0',
      threshold_pct: 50,
    })
  })

  it('un alta sin umbral audita las mismas claves que antes (sin threshold_pct)', () => {
    expect(u['addAuditWithoutThreshold']).toEqual([
      'allowed_mime_types',
      'document_type_id',
      'document_type_name',
      'field_key',
      'field_label',
      'is_blocking',
      'kind',
      'max_files',
      'min_files',
      'name',
      'notes',
      'state_id',
      'state_name',
    ])
  })
})

describe('el campo en TS: viaja sin mostrarse', () => {
  const state = {
    id: 's1',
    name: 'Fase',
    color: '#6b7280',
    description: null,
    is_initial: true,
    is_final: false,
    is_active: true,
    sort_order: 0,
    allowed_roles: [],
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    allows_container_assignment: true,
    allows_customs_declaration: true,
    icon: null,
    is_client_visible: false,
    is_logistics_phase: true,
    is_public_listing: false,
    stale_after_days: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
  }
  const requirement = (id: string, threshold: number | null) => ({
    id,
    state_id: 's1',
    kind: 'field',
    document_type_id: null,
    field_key: 'transport.carrier',
    is_blocking: true,
    notes: null,
    min_files: 1,
    max_files: null,
    allowed_mime_types: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: null,
    wait_part_state_id: null,
    threshold_pct: threshold,
  })
  const model = buildFlowModel({
    states: [state],
    transitions: [],
    requirements: [requirement('con', 50), requirement('sin', null)],
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    durations: [],
    staleDefaultDays: 15,
  })
  const reqs = model.byId.get('s1')!.requirements

  it('el modelo de la pantalla lo trae sólo si lo hay (sin umbral, la forma de siempre)', () => {
    expect(reqs.find((r) => r.id === 'con')?.thresholdPct).toBe(50)
    expect(reqs.find((r) => r.id === 'sin')).not.toHaveProperty('thresholdPct')
  })

  it('el candidato del «cuántos quedarían» lo lleva a la base', () => {
    expect(candidateOf(reqs.find((r) => r.id === 'con')!)).toEqual({
      kind: 'field',
      fieldKey: 'transport.carrier',
      thresholdPct: 50,
    })
    expect(candidateOf(reqs.find((r) => r.id === 'sin')!)).toEqual({
      kind: 'field',
      fieldKey: 'transport.carrier',
    })
  })
})
