import { describe, expect, it } from 'vitest'

import {
  readMigration,
  phaseOutOfRuleProbe,
  sqlFunction,
  sqlPolicy,
} from '../../../../test/sql-parity/catalog'

/**
 * H3 de `docs/DECISIONES.md` › «Flujos por origen» (migración `20261005100000`): quiénes están «fuera de regla».
 * Una entidad parada en una fase que no cumple lo que ésta pide de forma bloqueante (un dato o un
 * documento), evaluado con el MISMO evaluador que la RPC de cambio de fase: quien figura fuera de
 * regla en P es exactamente quien esa RPC no dejaría entrar a P por requisitos (con las cuatro
 * exclusiones de H2: esperas, stock, `project.*` y la papelera).
 *
 * Este archivo fija dos cosas, sin base levantada:
 *
 *  1. **LA CONDUCTA**, medida por la sonda `phase-out-of-rule-probe.ts` (que corre la RPC de verdad
 *     sobre cada entidad y la compara con el lector): en cada flujo, figura en la lista ⇔ la RPC
 *     rechaza, y el mensaje de la RPC es byte a byte el que arman las listas del lector. Es la
 *     comparación que pidió el dueño.
 *  2. **LA ESTRUCTURA** que impide que la conducta diverja sin que la sonda se regenere: el criterio
 *     de falta de un documento es el `WHERE` y el `CASE` de las tres RPC, textual; la cuenta por tipo
 *     es la expresión del CTE `doc_reqs` de H2, textual; los datos los decide el evaluador de la RPC
 *     (se llama, no se reescribe); el gate de cada lector es la política de lectura de las tablas que
 *     evalúa; y nada de esto sirve de oráculo (sin EXECUTE para anon ni authenticated en lo interno).
 */

const MIGRATION = '20261005100000_phase_out_of_rule.sql'
const migrationText = readMigration(MIGRATION)

/** Sin espacios ni saltos: compara el contenido, no el formato. */
const squash = (text: string) => text.replace(/\s+/g, '')

const FLOWS = [
  {
    name: 'USA',
    key: 'vehicle',
    rpc: 'change_vehicle_state',
    counts: '_vehicle_doc_requirement_counts',
    matching: '_vehicle_doc_matching_count',
    missing: '_vehicle_out_of_rule_missing',
    unmet: '_vehicle_requirement_unmet',
    reader: 'vehicle_out_of_rule',
    impact: 'vehicle_requirement_impact',
    evaluator: '_vehicle_field_is_set',
    // El umbral del requisito (20261008130000, umbral-por-requisito.sql-parity.test.ts): sólo USA lo
    // tiene, y el evaluador lo recibe de la fila (`req`) o del candidato (`p_`).
    rowThreshold: ', req.threshold_pct',
    candidateThreshold: ', p_threshold_pct',
    catalog: '_vehicle_state_requirement_fields',
    entity: 'p_vehicle_id',
    docTypes: 'document_types',
    docTable: 'vehicle_documents',
  },
  {
    name: 'China',
    key: 'china',
    rpc: 'change_china_unit_state',
    counts: '_china_unit_doc_requirement_counts',
    matching: '_china_unit_doc_matching_count',
    missing: '_china_unit_out_of_rule_missing',
    unmet: '_china_unit_requirement_unmet',
    reader: 'china_unit_out_of_rule',
    impact: 'china_unit_requirement_impact',
    evaluator: '_china_unit_field_is_set',
    rowThreshold: '',
    candidateThreshold: '',
    catalog: '_china_unit_state_requirement_fields',
    entity: 'p_unit_id',
    docTypes: 'china_document_types',
    docTable: 'china_unit_documents',
  },
  {
    name: 'Repuestos',
    key: 'part',
    rpc: 'change_part_item_state',
    counts: '_part_item_doc_requirement_counts',
    matching: '_part_item_doc_matching_count',
    missing: '_part_item_out_of_rule_missing',
    unmet: '_part_item_requirement_unmet',
    reader: 'part_item_out_of_rule',
    impact: 'part_item_requirement_impact',
    evaluator: '_part_item_field_is_set',
    rowThreshold: '',
    candidateThreshold: '',
    catalog: '_part_state_requirement_fields',
    entity: 'p_item_id',
    docTypes: 'part_document_types',
    docTable: 'part_item_documents',
  },
] as const

/**
 * El tramo de la RPC que decide si UN documento falta: el `WHERE n_matching < min_files or …` y el
 * `CASE` que redacta el detalle. En la RPC las columnas de `doc_reqs` se llaman `n_matching`,
 * `min_files`, `max_files` y `allowed_mime_types`; en `_doc_requirement_shortfall` son parámetros
 * (`p_…`).
 */
function rpcShortfall(src: string): { where: string; detail: string } {
  const norm = (text: string) =>
    squash(
      text
        .replace(/\bn_matching\b/g, 'p_n_matching')
        .replace(/\bmin_files\b/g, 'p_min_files')
        .replace(/\bmax_files\b/g, 'p_max_files')
        .replace(/\ballowed_mime_types\b/g, 'p_allowed_mime_types'),
    )
  const whereAt = src.indexOf('where n_matching < min_files')
  const whereEnd = src.indexOf(';', whereAt)
  expect(whereAt, 'la RPC no tiene el WHERE de las faltas').toBeGreaterThan(-1)
  const detailAt = src.indexOf('when max_files is not null and n_matching')
  const detailEnd = src.indexOf("else ''", detailAt)
  expect(detailAt, 'la RPC no tiene el CASE del detalle').toBeGreaterThan(-1)
  return {
    where: norm(src.slice(whereAt + 'where'.length, whereEnd)),
    detail: norm(src.slice(detailAt, detailEnd + "else ''".length)),
  }
}

/** La función de H3: lo mismo, con sus parámetros. */
function mineShortfall(src: string): { where: string; detail: string } {
  const whenAt = src.indexOf('when p_n_matching < p_min_files')
  const thenAt = src.indexOf('then p_doc_name', whenAt)
  const detailAt = src.indexOf('when p_max_files is not null', thenAt)
  const detailEnd = src.indexOf("else ''", detailAt)
  expect(whenAt, 'falta el criterio de falta').toBeGreaterThan(-1)
  return {
    where: squash(src.slice(whenAt + 'when'.length, thenAt)),
    detail: squash(src.slice(detailAt, detailEnd + "else ''".length)),
  }
}

/** La expresión `count(...) filter (...)`: del `count(` al `from public.` que le sigue. */
function countExpression(src: string): string {
  const start = src.indexOf('count(')
  const end = src.indexOf('from public.', start)
  expect(start, 'no hay count(…) en el cuerpo').toBeGreaterThanOrEqual(0)
  expect(end, 'no hay from public. tras el count').toBeGreaterThan(start)
  return squash(
    src
      .slice(start, end)
      .replace(/\)\s+as\s+n_matching/, ')')
      .replace(/\breq\.allowed_mime_types\b/g, 'p_allowed_mime_types'),
  )
}

describe('H3 — el criterio de falta de un documento es el de las tres RPC', () => {
  it.each(FLOWS)('$name: el WHERE y el CASE de $rpc, textual', (flow) => {
    const rpc = rpcShortfall(sqlFunction(flow.rpc).src)
    const mine = mineShortfall(sqlFunction('_doc_requirement_shortfall').src)
    expect(mine.where).toBe(rpc.where)
    expect(mine.detail).toBe(rpc.detail)
  })

  it('el criterio incluye el TOPE: quien pasó max_files también queda fuera de regla (la RPC no lo dejaría entrar)', () => {
    const src = squash(sqlFunction('_doc_requirement_shortfall').src)
    expect(src).toContain(
      squash('(p_max_files is not null and p_n_matching > p_max_files)'),
    )
  })

  it.each(FLOWS)(
    '$name: la cuenta por tipo es la expresión del CTE doc_reqs de H2 (y de la RPC), textual',
    (flow) => {
      const h2 = countExpression(sqlFunction(flow.counts).src)
      const mine = countExpression(sqlFunction(flow.matching).src)
      expect(mine).toBe(h2)
      // Y la de H2 ya es la de la RPC (lo fija phase-permanence.sql-parity.test.ts).
      expect(countExpression(sqlFunction(flow.rpc).src)).toBe(h2)
    },
  )
})

describe.each(FLOWS)('H3 — $name: el evaluador es el de la RPC', (flow) => {
  it('la lista de lo que falta llama al evaluador de datos y a la cuenta de H2, sobre requisitos bloqueantes, y redacta con el criterio de la RPC', () => {
    const src = sqlFunction(flow.missing).src
    expect(src).toContain(
      `public.${flow.evaluator}(${flow.entity === 'p_vehicle_id' ? 'v' : flow.entity === 'p_unit_id' ? 'u' : 'i'}.id, req.field_key${flow.rowThreshold})`,
    )
    expect(src).toContain(`public.${flow.counts}(`)
    expect(src).toContain('req.is_blocking')
    expect(src).toContain("req.kind = 'field'")
    expect(src).toContain('public._doc_requirement_shortfall(')
    // Una sola vez cada uno: no hay un segundo evaluador escrito a mano.
    expect(src.split(`public.${flow.evaluator}(`).length - 1).toBe(1)
    expect(src.split(`public.${flow.counts}(`).length - 1).toBe(1)
    // Los datos salen del mismo catálogo que usa la RPC (una clave fuera de él no bloquea).
    expect(src).toContain(`public.${flow.catalog}() cat`)
  })

  it('un requisito de espera (kind = wait) no entra: son de H10', () => {
    const src = sqlFunction(flow.missing).src
    expect(src).not.toMatch(/kind\s*=\s*'wait'/)
    expect(src).not.toMatch(/wait_/)
  })

  it('el «cuántos quedarían» evalúa con el mismo evaluador y la misma cuenta por tipo', () => {
    const src = sqlFunction(flow.unmet).src
    expect(src).toContain(
      `public.${flow.evaluator}(${flow.entity}, p_field_key${flow.candidateThreshold})`,
    )
    expect(src).toContain(
      `public.${flow.matching}(${flow.entity}, dt.id, p_allowed_mime_types)`,
    )
    expect(src).toContain('public._doc_requirement_shortfall(')
    expect(src).toContain(`public.${flow.catalog}() cat`)
    expect(src.split(`public.${flow.evaluator}(`).length - 1).toBe(1)
  })

  it('el lector y el «cuántos quedarían» son SECURITY DEFINER con search_path fijo y piden sesión y cuenta no bloqueada', () => {
    for (const fn of [flow.reader, flow.impact]) {
      const f = sqlFunction(fn)
      expect(f.securityDefiner, `${fn} no es DEFINER`).toBe(true)
      expect(f.config).toContain('search_path=public')
      expect(f.src).toContain('public.assert_authenticated()')
      expect(f.src).toContain('public.assert_not_blocked()')
    }
    // Las internas son INVOKER: la llama el lector (que corre como el dueño de la función).
    for (const fn of [flow.missing, flow.unmet, flow.matching]) {
      expect(sqlFunction(fn).securityDefiner, `${fn} es DEFINER`).toBe(false)
    }
  })

  it('el lector de la lista y el de «cuántos quedarían» aplican el MISMO gate', () => {
    const gateOf = (src: string) =>
      [
        ...src.matchAll(
          /public\.(has_permission\('[a-z.]+'\)|can_access_vehicle_logistics\([a-z.]+\))/g,
        ),
      ].map((m) => m[1])
    expect(gateOf(sqlFunction(flow.reader).src)).toEqual(
      gateOf(sqlFunction(flow.impact).src),
    )
    expect(gateOf(sqlFunction(flow.reader).src).length).toBeGreaterThan(0)
  })
})

describe('H3 — quién lo ve: el gate de cada lector es la política de lectura de lo que evalúa', () => {
  it('USA: por vehículo, can_access_vehicle_logistics — igual a la política de vehicle_transport, vehicle_documents y de lo que leen las claves de aduana', () => {
    for (const fn of ['vehicle_out_of_rule', 'vehicle_requirement_impact']) {
      expect(sqlFunction(fn).src).toContain(
        'public.can_access_vehicle_logistics(v.id)',
      )
    }
    // H8: «Tiene DUI» y «Tributos pagados» leen la composición de la declaración y los gastos
    // del vehículo; su lectura es la misma regla, así que el lector no nombra a nadie por un
    // dato que quien mira no podría leer.
    for (const policy of [
      'vehicle_transport: leer',
      'vehicle_documents: leer',
      'customs_declaration_vehicles: leer',
      'vehicle_expenses: leer',
    ]) {
      const using = sqlPolicy(policy).using ?? ''
      expect(
        using,
        `${policy} ya no es logistics.read.all o el alcance por vehículo: el lector tiene que decidir`,
      ).toContain("has_permission('logistics.read.all'::text)")
      expect(using).toContain('can_access_vehicle_logistics(vehicle_id)')
    }
  })

  it('China: china.unit.read — la de china_units, china_unit_transport y china_unit_documents', () => {
    for (const fn of [
      'china_unit_out_of_rule',
      'china_unit_requirement_impact',
    ]) {
      expect(sqlFunction(fn).src).toContain(
        "public.has_permission('china.unit.read')",
      )
    }
    for (const policy of [
      'china_units: leer',
      'china_unit_transport: leer',
      'china_unit_documents: leer',
    ]) {
      expect(sqlPolicy(policy).using ?? '').toContain(
        "has_permission('china.unit.read'::text)",
      )
    }
  })

  it('Repuestos: parts.project.read — la de part_items y part_item_documents', () => {
    for (const fn of [
      'part_item_out_of_rule',
      'part_item_requirement_impact',
    ]) {
      expect(sqlFunction(fn).src).toContain(
        "public.has_permission('parts.project.read')",
      )
    }
    for (const policy of ['part_items: leer', 'part_item_documents: leer']) {
      expect(sqlPolicy(policy).using ?? '').toContain(
        "has_permission('parts.project.read'::text)",
      )
    }
  })

  it('sin el gate no devuelven nada: el lector sale con `return` y el «cuántos quedarían» con 0 de 0', () => {
    for (const fn of ['china_unit_out_of_rule', 'part_item_out_of_rule']) {
      expect(squash(sqlFunction(fn).src)).toMatch(
        /ifnotpublic\.has_permission\([^)]*\)thenreturn;/,
      )
    }
    for (const fn of [
      'china_unit_requirement_impact',
      'part_item_requirement_impact',
    ]) {
      expect(squash(sqlFunction(fn).src)).toContain(
        squash('return query select 0::bigint, 0::bigint; return;'),
      )
    }
  })

  it('no nombran ni cuentan lo que no se evalúa: la papelera, el stock y los project.*', () => {
    expect(sqlFunction('vehicle_out_of_rule').src).toContain(
      'v.deleted_at is null',
    )
    expect(sqlFunction('vehicle_requirement_impact').src).toContain(
      'v.deleted_at is null',
    )
    expect(sqlFunction('_vehicle_out_of_rule_missing').src).toContain(
      'v.deleted_at is null',
    )
    for (const fn of [
      'part_item_out_of_rule',
      'part_item_requirement_impact',
      '_part_item_out_of_rule_missing',
    ]) {
      expect(sqlFunction(fn).src).toContain('i.surplus_at is null')
    }
    expect(sqlFunction('_part_item_out_of_rule_missing').src).toContain(
      "left(req.field_key, 5) = 'item.'",
    )
    expect(sqlFunction('_part_item_requirement_unmet').src).toContain(
      "left(cat.field_key, 5) = 'item.'",
    )
  })

  it('devuelven nombres de la entidad y etiquetas del catálogo, nunca el valor de un dato', () => {
    // Las columnas de valor que lee un evaluador: ningún lector las selecciona.
    const valueColumns = [
      'container_number',
      'booking_reference',
      'carrier_company_id',
      'origin_port_id',
      'destination_port_id',
      'departed_at',
      'eta',
      'price',
      'tracking_number',
      'current_lead_id',
    ]
    for (const fn of [
      'vehicle_out_of_rule',
      'china_unit_out_of_rule',
      'part_item_out_of_rule',
    ]) {
      const src = sqlFunction(fn).src
      for (const column of valueColumns) {
        expect(
          new RegExp(`\\b${column}\\b`).test(src),
          `${fn} selecciona ${column}`,
        ).toBe(false)
      }
    }
    // El nombre de la entidad: el que ya ve con ese gate (el VIN de una unidad, como C4).
    expect(sqlFunction('vehicle_out_of_rule').src).not.toMatch(/\bv\.vin\b/)
    expect(sqlFunction('part_item_out_of_rule').src).not.toMatch(
      /\bi\.(price|notes)\b/,
    )
  })
})

describe('H3 — la conducta contra la RPC de cambio de fase (sonda)', () => {
  const probe = phaseOutOfRuleProbe()
  const flowKeys = ['vehicle', 'china', 'part'] as const

  it.each(flowKeys)(
    '%s: en cada caso figura en la lista ⇔ la RPC rechaza, y el mensaje de la RPC es el que arman las listas',
    (key) => {
      const cases = probe.cases[key]
      expect(Object.keys(cases).length).toBeGreaterThanOrEqual(18)
      const disagree = Object.entries(cases)
        .filter(([, c]) => !c.agrees)
        .map(([name]) => name)
      expect(disagree).toEqual([])
    },
  )

  it('los tres flujos corren los mismos casos', () => {
    const names = (key: (typeof flowKeys)[number]) =>
      Object.keys(probe.cases[key]).sort()
    expect(names('china')).toEqual(names('vehicle'))
    expect(names('part')).toEqual(names('vehicle'))
  })

  it.each(flowKeys)(
    '%s: los casos de la tabla de H2 y H3 dan lo que dicen (quién figura y quién no)',
    (key) => {
      const c = probe.cases[key]
      const listed = (name: string) => c[name]!.listed
      // Fuera de regla: dato vacío, en blanco o nulo; documento ausente, sin aprobar, RECHAZADO, borrado,
      // por debajo del mínimo, por encima del tope y en un formato que no es.
      for (const name of [
        'dato-vacio',
        'dato-en-blanco',
        'dato-nulo',
        'documento-ausente',
        'documento-sin-aprobar',
        'documento-rechazado',
        'documento-borrado',
        'documento-bajo-el-minimo',
        'documento-sobre-el-tope',
        'documento-formato-que-no-es',
        'dos-documentos-en-orden',
        'dato-y-documento',
      ]) {
        expect(listed(name), `${key}/${name}`).toBe(true)
      }
      // En regla: todo cumplido, justo en el tope, en el formato, sin formato (cuenta), lo que sólo
      // avisa y una fase sin requisitos.
      for (const name of [
        'todo-cumplido',
        'documento-en-el-tope',
        'documento-formato-que-es',
        'documento-sin-formato-cuenta',
        'solo-avisa',
        'sin-requisitos',
      ]) {
        expect(listed(name), `${key}/${name}`).toBe(false)
      }
    },
  )

  it.each(flowKeys)(
    '%s: el detalle de un documento es el de la RPC (cantidad, tope y formato) y van por nombre',
    (key) => {
      const c = probe.cases[key]
      expect(c['documento-bajo-el-minimo']!.docs).toEqual([
        'Sonda H3 tipo uno (1 de 2)',
      ])
      expect(c['documento-sobre-el-tope']!.docs).toEqual([
        'Sonda H3 tipo uno (hay 3, máx. 2)',
      ])
      expect(c['documento-formato-que-no-es']!.docs).toEqual([
        'Sonda H3 tipo uno (sólo application/pdf)',
      ])
      expect(c['dos-documentos-en-orden']!.docs).toEqual([
        'Sonda H3 tipo dos',
        'Sonda H3 tipo uno',
      ])
      expect(c['dato-y-documento']!.fields).toEqual(['Naviera'])
      expect(c['dato-y-documento']!.docs).toEqual(['Sonda H3 tipo uno'])
    },
  )

  it('lo que la RPC rechaza y el lector NO muestra, a propósito: la papelera, el stock, los project.* y las esperas', () => {
    const x = probe.exclusions
    // La papelera: la RPC dice que no existe.
    expect(x['vehiculo-en-la-papelera']).toEqual({
      listed: false,
      rpc: { sqlstate: 'P0001', message: 'Vehículo no encontrado' },
    })
    // El stock: la RPC no lo mira y lo rechazaría; el lector no lo nombra.
    expect(x['repuesto-en-stock']!.listed).toBe(false)
    expect(x['repuesto-en-stock']!.rpc.sqlstate).toBe('P0001')
    // Un project.*: la RPC lo evalúa («El cliente pagó») y el lector no; el item.* de al lado sí.
    expect(x['repuesto-project-client-paid']!.listed).toBe(true)
    expect(x['repuesto-project-client-paid']!.fields).toEqual(['Naviera'])
    expect(x['repuesto-project-client-paid']!.rpc.message).toContain(
      'El cliente pagó',
    )
    // Una espera bloqueante: la RPC la frena y el lector no la nombra (H10).
    expect(x['vehiculo-con-espera']!.listed).toBe(false)
    expect(x['vehiculo-con-espera']!.rpc.message).toContain(
      'Faltan esperas obligatorias',
    )
  })

  it('el límite es por fase y `total` es la cuenta de la fase entera, antes del límite; el filtro por ids acota', () => {
    const p = probe.paging as {
      sinLimite: { name: string; total: number; fields: string[] }[]
      limite2: { name: string; total: number }[]
      porIds: string[]
      otraFase: number
    }
    expect(p.sinLimite.map((r) => r.name)).toEqual([
      'Sonda H3 V1',
      'Sonda H3 V2',
      'Sonda H3 V3',
    ])
    expect(
      p.sinLimite.every((r) => r.total === 3 && r.fields.join() === 'Naviera'),
    ).toBe(true)
    expect(p.limite2.map((r) => r.name)).toEqual(['Sonda H3 V1', 'Sonda H3 V2'])
    expect(p.limite2.every((r) => r.total === 3)).toBe(true)
    expect(p.porIds).toEqual(['Sonda H3 V2', 'Sonda H3 V3'])
    expect(p.otraFase).toBe(0)
  })

  it('«cuántos quedarían»: el candidato cuenta lo mismo que la lista una vez bloqueante, y una clave fuera del catálogo o un project.* no se evalúan', () => {
    const i = probe.impact as Record<
      'vehicle' | 'china' | 'part',
      Record<string, { checked: number; unmet: number } | number>
    >
    for (const key of ['vehicle', 'china', 'part'] as const) {
      const r = i[key]
      expect(r.candidatoDato).toEqual({ checked: 3, unmet: 2 })
      // El número del aviso es el de la lista cuando el requisito ya bloquea.
      expect(r.mismaListaDato).toBe(2)
    }
    // Un documento candidato con su forma: min 2 y sólo-PDF dejan fuera a más vehículos.
    expect(i.vehicle.candidatoDocumento).toEqual({ checked: 3, unmet: 2 })
    expect(i.vehicle.candidatoDocumentoMin2).toEqual({ checked: 3, unmet: 3 })
    expect(i.vehicle.candidatoDocumentoSoloPdf).toEqual({
      checked: 3,
      unmet: 3,
    })
    expect(i.vehicle.claveQueNoEsDelCatalogo).toEqual({ checked: 3, unmet: 0 })
    expect(i.part.candidatoProject).toEqual({ checked: 3, unmet: 0 })
  })
})

describe('H3 — aditiva, sin tocar H2 ni las RPC, y cerrada a anon', () => {
  it('es una sola transacción, sin tabla, columna, política ni trigger nuevos', () => {
    expect(migrationText).toMatch(/^BEGIN;$/m)
    expect(migrationText).toMatch(/^COMMIT;$/m)
    expect(migrationText).not.toMatch(
      /CREATE\s+TABLE|ALTER\s+TABLE|CREATE\s+POLICY|ALTER\s+POLICY|CREATE\s+TRIGGER|DROP\s/i,
    )
  })

  it.each(FLOWS)(
    '$name: la migración no redefine la RPC de cambio de fase, el evaluador ni la cuenta de documentos de H2',
    (flow) => {
      for (const fn of [flow.rpc, flow.evaluator, flow.counts]) {
        expect(
          migrationText,
          `${MIGRATION} no puede redefinir ${fn}`,
        ).not.toMatch(
          new RegExp(
            `CREATE\\s+(OR\\s+REPLACE\\s+)?FUNCTION\\s+(public\\.)?${fn}\\b`,
            'i',
          ),
        )
      }
    },
  )

  it('las diez internas no las ejecuta anon ni authenticated; los seis lectores, sólo authenticated', () => {
    const internal = [
      '_doc_requirement_shortfall(text, bigint, integer, integer, text[])',
      '_vehicle_doc_matching_count(uuid, uuid, text[])',
      '_china_unit_doc_matching_count(uuid, uuid, text[])',
      '_part_item_doc_matching_count(uuid, uuid, text[])',
      '_vehicle_out_of_rule_missing(uuid)',
      '_china_unit_out_of_rule_missing(uuid)',
      '_part_item_out_of_rule_missing(uuid)',
      '_vehicle_requirement_unmet(uuid, text, text, uuid, integer, integer, text[])',
      '_china_unit_requirement_unmet(uuid, text, text, uuid, integer, integer, text[])',
      '_part_item_requirement_unmet(uuid, text, text, uuid, integer, integer, text[])',
    ]
    for (const fn of internal) {
      for (const role of ['PUBLIC', 'anon', 'authenticated']) {
        expect(migrationText).toContain(
          `REVOKE ALL ON FUNCTION public.${fn} FROM ${role};`,
        )
      }
      expect(migrationText).not.toContain(
        `GRANT ALL ON FUNCTION public.${fn} TO authenticated;`,
      )
    }
    const readers = [
      'vehicle_out_of_rule(uuid, uuid[], integer)',
      'china_unit_out_of_rule(uuid, uuid[], integer)',
      'part_item_out_of_rule(uuid, uuid[], integer)',
      'vehicle_requirement_impact(uuid, text, text, uuid, integer, integer, text[])',
      'china_unit_requirement_impact(uuid, text, text, uuid, integer, integer, text[])',
      'part_item_requirement_impact(uuid, text, text, uuid, integer, integer, text[])',
    ]
    for (const fn of readers) {
      for (const role of ['PUBLIC', 'anon']) {
        expect(migrationText).toContain(
          `REVOKE ALL ON FUNCTION public.${fn} FROM ${role};`,
        )
      }
      expect(migrationText).toContain(
        `GRANT ALL ON FUNCTION public.${fn} TO authenticated;`,
      )
    }
  })
})
