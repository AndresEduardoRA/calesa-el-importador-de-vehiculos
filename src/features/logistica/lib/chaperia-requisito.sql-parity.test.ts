import { describe, expect, it } from 'vitest'

import {
  chaperiaRequisitoProbe,
  functionsMentioning,
  historyFiles,
  readMigration,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'
import {
  FLOW_FIELDS,
  FLOW_THRESHOLD_FIELD_KEYS,
} from '@/features/configuracion/lib/flow-fields'
import { isVehicleFieldSet } from './vehicle-field-status'

/**
 * Paso 3b de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md
 * §2.2, §12.7; docs/DECISIONES.md, 2026-10-08): la CHAPERÍA COMO REQUISITO. Tres claves de dato
 * nuevas —«Presupuesto de chapería», «Chapista» y «Chapería pagada (umbral)», la única con un umbral
 * por fase— que se cumplen leyendo la chapería (`_vehicle_bodywork_fact`, sin oráculo).
 *
 * Cuatro redes:
 *
 *  1. EL TEXTO. El catálogo, el evaluador y `_vehicle_phase_kept` parten del cuerpo del paso 3a y la
 *     diferencia es una lista literal: tres pares, tres ramas que delegan y una línea (la exclusión
 *     de permanencia). `change_vehicle_state` NO se redefine: su cuerpo es el del 3a.
 *  2. EL HECHO. `_vehicle_bodywork_fact` exige la logística del vehículo, filtra la papelera y lee
 *     «pagado» de `_vehicle_bodywork_truth` (la definición única del paso 2); quién delega en él es
 *     una lista cerrada.
 *  3. LA CONDUCTA (`test/sql-parity/chaperia-requisito-probe.ts`): el caso del pedido paso a paso
 *     (30 % frena, 50 % pasa, la devolución deja fuera de regla sin rechazarse), dos fases con dos
 *     umbrales, el presupuesto que sube y baja, el cambio del dólar paralelo, H2, el oráculo, el
 *     «cuántos quedarían» y la edición del %.
 *  4. EL ESPEJO. La lista de claves con umbral de TS es la de la base.
 *
 * «Nada cambia hasta que el dueño pida las claves» lo mide la mitad «mismo comportamiento» de
 * `umbral-por-requisito-probe.ts` contra su golden, con las claves de siempre.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const probe = chaperiaRequisitoProbe()
const FILE = '20261008140000_chaperia_requisito.sql'
const UMBRAL = '20261008130000_umbral_por_requisito.sql'
const LLEGADAS = '20261008110000_llegadas_reales.sql'
/** El paso 4 (documento vencido) va después y redefine change_vehicle_state desde el cuerpo del 3a. */
const VENCIDOS = '20261008150000_documentos_vencidos.sql'
const migration = readMigration(FILE)
const umbral = readMigration(UMBRAL)
const code = migration.replace(/^--.*$/gm, '')

const OK = { sqlstate: null, message: null }
const LABEL = 'Chapería pagada (umbral)'

/** El cuerpo, entre `AS $$` y `$$;`, de la definición que empieza con `head`. */
function bodyOf(sql: string, head: string): string {
  const start = sql.indexOf(head)
  expect(start, `no está «${head}»`).toBeGreaterThanOrEqual(0)
  expect(sql.indexOf(head, start + 1), `«${head}» está dos veces`).toBe(-1)
  const bodyStart = sql.indexOf('AS $$', start) + 'AS $$'.length
  return sql.slice(bodyStart, sql.indexOf('\n$$;', start))
}

const lines = (text: string) => text.split('\n').map((l) => l.trim())

/** Lo agregado y lo quitado entre dos cuerpos, línea a línea (las dos listas, sin orden). */
function diffLines(before: string, after: string) {
  const b = lines(before)
  const a = lines(after)
  const count = (xs: string[]) => {
    const m = new Map<string, number>()
    for (const x of xs) {
      m.set(x, (m.get(x) ?? 0) + 1)
    }
    return m
  }
  const cb = count(b)
  const ca = count(a)
  const added: string[] = []
  const removed: string[] = []
  for (const [line, n] of ca) {
    for (let i = 0; i < n - (cb.get(line) ?? 0); i++) {
      added.push(line)
    }
  }
  for (const [line, n] of cb) {
    for (let i = 0; i < n - (ca.get(line) ?? 0); i++) {
      removed.push(line)
    }
  }
  return { added: added.sort(), removed: removed.sort() }
}

describe('la migración', () => {
  it('va justo después del 3a (y antes del paso 4) y es un solo BEGIN … COMMIT', () => {
    const files = historyFiles()
    const at = files.indexOf(FILE)
    expect(files[at - 1]).toBe(UMBRAL)
    expect(files[at + 1]).toBe(VENCIDOS)
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
  })

  it('el DO aborta sin el 3a (y sin los pasos anteriores); la cabecera trae los SELECT de solo lectura', () => {
    expect(code).toMatch(
      /to_regprocedure\('public\._vehicle_state_requirement_threshold_fields\(\)'\) IS NULL THEN\s+RAISE EXCEPTION/,
    )
    expect(code).toMatch(/column_name = 'threshold_pct'/)
    expect(code).toMatch(/to_regclass\('public\.vehicle_notes'\) IS NULL/)
    expect(migration).toMatch(/AS de_chaperia,/)
    expect(migration).toMatch(/AS claves_de_chaperia/)
    expect(code).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('el umbral NO vive en flow_settings: ni columna ni RPC del flujo (decisión del dueño, umbral por fase)', () => {
    expect(code).not.toMatch(/bodywork_paid_threshold_pct/)
    expect(code).not.toMatch(/set_flow_bodywork_threshold/)
    expect(code).not.toMatch(/flow_settings/)
  })

  it('no redefine change_vehicle_state, no toca el seed y no agrega tabla, política ni clave de permiso', () => {
    expect(code).not.toMatch(/FUNCTION\s+"?public"?\."?change_vehicle_state/i)
    expect(code).not.toMatch(/CREATE\s+TABLE|CREATE\s+POLICY|ALTER\s+POLICY/i)
    expect(code).not.toMatch(
      /INSERT INTO public\.(permissions|role_permissions)/,
    )
    expect(code).not.toMatch(/INSERT INTO public\.vehicle_state_requirements/)
  })

  it('cada función que crea o reemplaza repite su REVOKE a PUBLIC y a anon, estático y con la firma completa', () => {
    const signatures = [
      'public._vehicle_state_requirement_fields()',
      'public._vehicle_state_requirement_threshold_fields()',
      'public._vehicle_bodywork_amounts_visible(p_vehicle_id uuid)',
      'public._vehicle_bodywork_fact(p_vehicle_id uuid, p_field_key text, p_threshold numeric)',
      'public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric)',
      'public._vehicle_phase_kept(p_vehicle_id uuid)',
      'public.vehicle_bodywork_status(p_vehicle_ids uuid[])',
      'public.vehicle_bodywork_facts(p_vehicle_ids uuid[])',
      'public.set_state_requirement_threshold(p_id uuid, p_threshold_pct numeric, p_expected_threshold_pct numeric)',
    ]
    for (const sig of signatures) {
      expect(migration, sig).toContain(
        `REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`,
      )
      expect(migration, sig).toContain(
        `REVOKE ALL ON FUNCTION ${sig} FROM anon;`,
      )
    }
    const defined = [
      ...migration.matchAll(
        /^CREATE (?:OR REPLACE )?FUNCTION "?public"?\."?([a-z_]+)"?\(/gm,
      ),
    ].map((m) => m[1])
    expect(defined).toHaveLength(signatures.length)
  })
})

describe('el texto: cada cuerpo vigente de partida, más la diferencia literal', () => {
  it('el catálogo suma exactamente tres pares, y el espejo de TS los tiene (16 claves)', () => {
    const before = bodyOf(
      readMigration(LLEGADAS),
      'CREATE OR REPLACE FUNCTION public._vehicle_state_requirement_fields(',
    )
    const after = bodyOf(
      migration,
      'CREATE OR REPLACE FUNCTION public._vehicle_state_requirement_fields(',
    )
    const diff = diffLines(before, after)
    // La última línea de antes perdió el `)` final al dejar de ser la última.
    expect(diff.removed).toEqual([
      "('customs.taxes_paid',          'Tributos pagados')",
    ])
    expect(diff.added).toEqual(
      [
        "('customs.taxes_paid',          'Tributos pagados'),",
        "('bodywork.budget',             'Presupuesto de chapería'),",
        "('bodywork.shop',               'Chapista'),",
        "('bodywork.threshold_paid',     'Chapería pagada (umbral)')",
      ].sort(),
    )
    expect(sqlFunction('_vehicle_state_requirement_fields').src.trim()).toBe(
      after.trim(),
    )
    expect(probe.catalogSize).toBe(16)
    expect(FLOW_FIELDS).toHaveLength(16)
    expect(probe.catalogBodywork).toEqual([
      { field_key: 'bodywork.budget', label: 'Presupuesto de chapería' },
      { field_key: 'bodywork.shop', label: 'Chapista' },
      { field_key: 'bodywork.threshold_paid', label: LABEL },
    ])
  })

  it('sólo «Chapería pagada (umbral)» toma umbral, en la base y en el espejo de TS', () => {
    expect(probe.thresholdFields).toEqual(['bodywork.threshold_paid'])
    expect([...FLOW_THRESHOLD_FIELD_KEYS]).toEqual(probe.thresholdFields)
  })

  it('el evaluador suma tres ramas que delegan en el hecho, sigue INVOKER y del alias v sólo lee id', () => {
    const before = bodyOf(
      umbral,
      'CREATE FUNCTION public._vehicle_field_is_set(',
    )
    const after = bodyOf(
      migration,
      'CREATE OR REPLACE FUNCTION public._vehicle_field_is_set(',
    )
    const diff = diffLines(before, after)
    expect(diff.removed).toEqual([])
    expect(diff.added).toEqual(
      [
        "WHEN 'bodywork.budget'             THEN public._vehicle_bodywork_fact(v.id, 'bodywork.budget')",
        "WHEN 'bodywork.shop'               THEN public._vehicle_bodywork_fact(v.id, 'bodywork.shop')",
        "WHEN 'bodywork.threshold_paid'     THEN public._vehicle_bodywork_fact(v.id, 'bodywork.threshold_paid', p_threshold)",
      ].sort(),
    )
    const fn = sqlFunction('_vehicle_field_is_set')
    expect(fn.src.trim()).toBe(after.trim())
    expect(fn.securityDefiner).toBe(false)
    expect(fn.args).toBe(
      'p_vehicle_id uuid, p_field_key text, p_threshold numeric',
    )
    // Las tres ramas nuevas sólo leen v.id: la lista UPDATE OF de vehicles no cambia.
    const bodyworkLines = lines(after).filter((l) => l.includes('bodywork.'))
    for (const l of bodyworkLines) {
      expect([...l.matchAll(/\bv\.(\w+)/g)].map((m) => m[1])).toEqual(['id'])
    }
    // Un solo ELSE false: la sonda del 3a inyecta su clave de prueba ahí.
    expect(fn.src.split('ELSE false')).toHaveLength(2)
  })

  it('_vehicle_phase_kept suma UNA línea: «Chapería pagada (umbral)» no se protege (H2)', () => {
    const before = bodyOf(
      umbral,
      'CREATE OR REPLACE FUNCTION public._vehicle_phase_kept(',
    )
    const after = bodyOf(
      migration,
      'CREATE OR REPLACE FUNCTION public._vehicle_phase_kept(',
    )
    expect(diffLines(before, after)).toEqual({
      removed: [],
      added: ["and req.field_key <> 'bodywork.threshold_paid'"],
    })
    expect(sqlFunction('_vehicle_phase_kept').src.trim()).toBe(after.trim())
  })

  it('change_vehicle_state NO cambió en el 3b: la que la redefine después del 3a es la del paso 4, con una línea (documentos-vencidos.sql-parity.test.ts)', () => {
    const head = 'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"('
    const atUmbral = bodyOf(umbral, head)
    const atVencidos = bodyOf(readMigration(VENCIDOS), head)
    expect(diffLines(atUmbral.trim(), atVencidos.trim())).toEqual({
      added: [
        "and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)",
      ],
      removed: [],
    })
    expect(sqlFunction('change_vehicle_state').src.trim()).toBe(
      atVencidos.trim(),
    )
  })

  it('vehicle_bodywork tiene los mismos triggers genéricos de H2 que vehicle_transport', () => {
    for (const [name, timing, fn] of [
      [
        'trg_vehicle_bodywork_phase_keep_b',
        'BEFORE',
        'vehicle_phase_keep_before',
      ],
      [
        'trg_vehicle_bodywork_phase_keep_a',
        'AFTER',
        'vehicle_phase_keep_after',
      ],
    ] as const) {
      const t = sqlTrigger(name)
      expect(t.table).toBe('vehicle_bodywork')
      expect(t.timing).toBe(timing)
      expect([...t.events].sort()).toEqual(['DELETE', 'UPDATE'])
      expect(t.execFunction).toBe(fn)
      expect(t.enabled).toBe(true)
    }
    expect(migration).toContain(
      "EXECUTE FUNCTION public.vehicle_phase_keep_before('vehicle_id');",
    )
  })
})

describe('el hecho _vehicle_bodywork_fact', () => {
  const fact = sqlFunction('_vehicle_bodywork_fact')

  it('es DEFINER, exige la logística del vehículo y filtra la papelera', () => {
    expect(fact.securityDefiner).toBe(true)
    expect(fact.config).toContain('search_path=public')
    expect(fact.src).toMatch(
      /select public\.can_access_vehicle_logistics\(p_vehicle_id\)/,
    )
    expect(fact.src).toMatch(/v\.deleted_at is null/)
  })

  it('«pagado» sale de la definición única del paso 2, y la comparación es entera, sin redondeo', () => {
    expect(fact.src).toContain('public._vehicle_bodywork_truth(p_vehicle_id)')
    expect(fact.src).toContain(
      't.paid_amount * 100 >= t.budget_amount * p_threshold',
    )
    expect(fact.src).not.toMatch(/round\(|floor\(|ceil\(/)
    // No recalcula qué pago cuenta: el filtro de los pagos vive en _vehicle_bodywork_truth.
    expect(fact.src).not.toMatch(/vehicle_payments/)
  })

  it('quién delega en el hecho: el evaluador, la tarjeta y el lector de TS (un lector nuevo es rojo)', () => {
    expect(functionsMentioning('_vehicle_bodywork_fact')).toEqual([
      '_vehicle_field_is_set',
      'vehicle_bodywork_facts',
      'vehicle_bodywork_status',
    ])
  })

  it('casos: presupuesto 0 cumple presupuesto y umbral; NULL o sin fila, ninguna; chapista sin teléfono cumple; sin umbral, no', () => {
    expect(probe.facts).toEqual({
      presupuestoCero: {
        budget: true,
        shop: false,
        paid50: true,
        paidNull: false,
      },
      presupuestoNull: {
        budget: false,
        shop: true,
        paid50: false,
        paidNull: false,
      },
      sinFila: { budget: false, shop: false, paid50: false, paidNull: false },
      chapistaSinTelefono: {
        budget: true,
        shop: true,
        paid50: false,
        paidNull: false,
      },
      pagado60: { budget: true, shop: true, paid50: true, paidNull: false },
    })
    // El evaluador con dos argumentos (scripts, sondas viejas): sin umbral no se cumple.
    expect(probe.evaluatorWithoutThreshold).toBe(false)
  })
})

describe('la forma: el trigger del 3a y el alta, con las claves reales', () => {
  it('un umbral en una clave que no lo toma, o sin umbral en la que sí, se rechaza', () => {
    expect(probe.shape).toEqual({
      umbralEnPresupuesto: {
        sqlstate: '23514',
        message: 'El dato «Presupuesto de chapería» no lleva umbral.',
      },
      umbralEnChapista: {
        sqlstate: '23514',
        message: 'El dato «Chapista» no lleva umbral.',
      },
      pagadaSinUmbral: {
        sqlstate: '23514',
        message: `El dato «${LABEL}» pide un umbral: un porcentaje mayor que 0 y hasta 100.`,
      },
      altaUmbralEnPresupuesto: {
        sqlstate: '22023',
        message: '«Presupuesto de chapería» no lleva umbral.',
      },
      altaPagadaSinUmbral: {
        sqlstate: '23502',
        message: `«${LABEL}» pide un umbral: un porcentaje mayor que 0 y hasta 100.`,
      },
      altaPagadaCiento10: {
        sqlstate: '23514',
        message: 'El umbral tiene que ser mayor que 0 y como mucho 100.',
      },
      altaPagada50: OK,
      altaPresupuestoSinUmbral: OK,
    })
  })
})

describe('el caso del pedido: umbral 50 % bloqueante en una fase de prueba', () => {
  const m = probe.main

  it('con 30 % frena con la etiqueta, SIN cifras; la vista previa dice lo mismo', () => {
    expect(m.at30).toEqual({
      sqlstate: 'P0001',
      message: `Faltan datos obligatorios para "Sonda CR P50": ${LABEL}`,
    })
    expect(m.at30.message).not.toMatch(/\d+ ?%|USD|600|2\.?000/)
    expect(m.previewAt30).toEqual([
      {
        to: 'Sonda CR P100',
        message: `Faltan datos obligatorios para "Sonda CR P100": ${LABEL}`,
      },
      {
        to: 'Sonda CR P50',
        message: `Faltan datos obligatorios para "Sonda CR P50": ${LABEL}`,
      },
    ])
  })

  it('la tarjeta y el lector de TS dicen lo mismo que la RPC (no cumple ninguno de los dos umbrales)', () => {
    expect(m.statusAt30).toEqual([
      {
        state_name: 'Sonda CR P50',
        is_current: false,
        is_blocking: true,
        threshold_pct: 50,
        meets: false,
      },
      {
        state_name: 'Sonda CR P100',
        is_current: false,
        is_blocking: true,
        threshold_pct: 100,
        meets: false,
      },
    ])
    expect(m.factsAt30).toEqual({
      has_budget: true,
      has_shop: true,
      threshold_met: { '50.00': false, '100.00': false },
    })
  })

  it('un pago de chapería confirmado que llega al 50 %: pasa (la reserva del vehículo nunca sumó)', () => {
    expect(m.at50).toEqual(OK)
    expect(m.stateAfter50).toBe('Sonda CR P50')
    expect(m.toP100At50.message).toBe(
      `Faltan datos obligatorios para "Sonda CR P100": ${LABEL}`,
    )
  })

  it('la devolución NO se rechaza: el vehículo sigue en la fase y queda fuera de regla', () => {
    expect(m.refund).toEqual(OK)
    expect(m.stateAfterRefund).toBe('Sonda CR P50')
    expect(m.missingAfterRefund).toEqual([
      { missing_fields: [LABEL], missing_docs: [] },
    ])
    expect(m.outOfRuleAfterRefund).toEqual([
      { vehicle_name: 'Sonda CR main', missing_fields: [LABEL] },
    ])
    expect(m.statusAfterRefund[0]).toMatchObject({
      state_name: 'Sonda CR P50',
      is_current: true,
      meets: false,
    })
  })

  it('y no entra a otra fase que también la pida', () => {
    expect(m.toP100AfterRefund.sqlstate).toBe('P0001')
    expect(m.toP100AfterRefund.message).toContain(LABEL)
  })
})

describe('dos fases, dos umbrales: cada una evalúa el suyo', () => {
  it('con 60 % pagado entra a la de 50 % y no a la de 100 %', () => {
    expect(probe.two).toEqual({
      fieldIsSet50: true,
      fieldIsSet100: false,
      toP100: {
        sqlstate: 'P0001',
        message: `Faltan datos obligatorios para "Sonda CR P100": ${LABEL}`,
      },
      toP50: OK,
    })
  })
})

describe('el presupuesto cambia estando en la fase', () => {
  const r = probe.raise

  it('sube: se guarda, queda auditado con el valor de antes y el vehículo queda fuera de regla', () => {
    expect(r.entered).toEqual(OK)
    expect(r.raiseBudget).toEqual(OK)
    expect(r.raiseAudit).toEqual({ old: 1000, new: 2000 })
    expect(r.outOfRuleAfterRaise).toEqual([LABEL])
  })

  it('baja: el % sube y nada se frena', () => {
    expect(r.lowerBudget).toEqual(OK)
    expect(r.outOfRuleAfterLower).toEqual([])
  })

  it('una fase que sólo pide el umbral no protege el presupuesto: vaciarlo pasa', () => {
    expect(r.emptyBudgetInP50).toEqual(OK)
  })
})

describe('cambia el dólar paralelo (D2: el % convierte con quote_blue_dollar)', () => {
  const r = probe.rate

  it('el pago cruzado de moneda pasa de cumplir a no cumplir y queda fuera de regla, sin que nadie pague', () => {
    expect(r.enteredCrossed).toEqual(OK)
    expect(r.crossedPctBefore).toBe(50)
    expect(r.rateUpdate).toEqual(OK)
    expect(r.crossedPctAfter).toBe(43.75)
    expect(r.crossedOutOfRule).toEqual([LABEL])
  })

  it('el de pagos en la moneda del presupuesto no se mueve', () => {
    expect(r.enteredNative).toEqual(OK)
    expect(r.nativeOutOfRule).toEqual([])
  })
})

describe('H2: presupuesto y chapista protegidos; el umbral no', () => {
  const p = probe.permanence

  it('no se pueden vaciar mientras la fase actual los pida (el mensaje de siempre)', () => {
    expect(p['vaciarPresupuesto']).toEqual({
      sqlstate: '23514',
      message:
        'El vehículo «Sonda CR bs» (lote SONDACRbsTAG) está en «Sonda CR PBS», que pide el dato Presupuesto de chapería: no se puede dejar vacío mientras siga en esa fase. No se guardó el cambio. Cargá otro valor, o mové el vehículo de fase antes.',
    })
    expect(p['vaciarChapista']?.sqlstate).toBe('23514')
    expect(p['vaciarChapista']?.message).toContain('que pide el dato Chapista')
  })

  it('cambiarlos (o poner presupuesto 0, «no lleva chapería») no es vaciar', () => {
    expect(p['cambiarPresupuesto']).toEqual(OK)
    expect(p['cambiarChapista']).toEqual(OK)
    expect(p['presupuestoACero']).toEqual(OK)
  })

  it('desmarcar un pago de chapería con el vehículo adentro pasa y lo deja fuera de regla', () => {
    expect(p['desmarcarPagoEnP50']).toEqual(OK)
    expect(probe.unmarkedOutOfRule).toEqual([LABEL])
  })
})

describe('el oráculo: quien no ve la logística del vehículo no aprende nada', () => {
  const o = probe.oracle

  it('el hecho y el evaluador dan siempre false (el vehículo tiene presupuesto, chapista y 60 %)', () => {
    expect(o.noAccessFacts).toEqual({
      budget: false,
      shop: false,
      paid50: false,
    })
    expect(o.noAccessEvaluator).toEqual({
      budget: false,
      shop: false,
      paid50: false,
    })
  })

  it('el mensaje de rechazo es el mismo con el dato cargado y sin él', () => {
    expect(o.noAccessMessageFull).toEqual(o.noAccessMessageEmpty)
    expect(o.noAccessMessageFull.message).toBe(
      'Faltan datos obligatorios para "Sonda CR PBS": Chapista, Presupuesto de chapería',
    )
    // Para el dueño el mismo vehículo cumple: el dato está.
    expect(o.ownerMessageFull).toEqual(OK)
  })

  it('el lector de TS y la tarjeta no le devuelven ninguna fila', () => {
    expect(o.noAccessReader).toBe(0)
    expect(o.noAccessStatus).toBe(0)
  })

  it('quien ve la logística pero no los pagos: el bit de los umbrales configurados, nunca un % arbitrario', () => {
    expect(o.logisticsOnlyCanReadAmounts).toBe(false)
    expect(o.logisticsOnlyConfigured).toEqual({ at50: true, at100: false })
    // 37 % no está en ningún requisito: probarlo sería un oráculo del % pagado.
    expect(o.logisticsOnlyUnconfigured37).toBe(false)
    expect(o.ownerUnconfigured37).toBe(true)
    expect(o.logisticsOnlyReader).toEqual({ '50.00': true, '100.00': false })
    // La tarjeta le da el bit por fase, sin el % que pide la fase.
    expect(o.logisticsOnlyStatus.map((t) => t.threshold_pct)).toEqual([
      null,
      null,
    ])
    expect(o.logisticsOnlyStatus.map((t) => t.meets)).toEqual([true, false])
  })
})

describe('«cuántos quedarían» con el umbral del candidato', () => {
  it('en P50 (4 adentro): con 50 % quedan fuera los 3 que hoy no llegan; con 100 %, los 4', () => {
    expect(probe.impact).toEqual({
      p50Con50: { checked: 4, unmet: 3 },
      p50Con100: { checked: 4, unmet: 4 },
      p50Presupuesto: { checked: 4, unmet: 0 },
    })
  })
})

describe('cambiar el % de un requisito (set_state_requirement_threshold)', () => {
  const s = probe.setThreshold as Record<string, unknown>

  it('42501 sin la clave; PT409 con un % esperado viejo; 22023 si no lleva umbral; 23514/23502 fuera de rango o sin %; 23503 si no existe', () => {
    expect(s['asesor']).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para configurar los requisitos de una fase.',
    })
    expect(s['esperadoViejo']).toEqual({
      sqlstate: 'PT409',
      message:
        'El umbral de este requisito cambió en otra pestaña o por otra persona mientras lo editabas. Recargá la pantalla para ver cómo quedó.',
    })
    expect(s['enPresupuesto']).toEqual({
      sqlstate: '22023',
      message: 'Este requisito no lleva umbral.',
    })
    expect(s['cero']).toEqual({
      sqlstate: '23514',
      message: 'El umbral tiene que ser mayor que 0 y como mucho 100.',
    })
    expect((s['ciento10'] as { sqlstate: string }).sqlstate).toBe('23514')
    expect((s['sinUmbral'] as { sqlstate: string }).sqlstate).toBe('23502')
    expect(s['noExiste']).toBe('23503')
  })

  it('idempotente: el mismo % no escribe ni audita', () => {
    expect(s['igual']).toEqual(OK)
    expect(s['igualNoAudita']).toBe(true)
  })

  it('cambiarlo se guarda, se audita con el % de antes y el de después, y manda desde la próxima entrada', () => {
    expect(s['antesDeCambiar']).toMatchObject({ sqlstate: 'P0001' })
    expect(s['cambiar']).toEqual(OK)
    expect(s['guardado']).toBe(60)
    expect(s['auditoria']).toEqual({
      action: 'state_requirement_updated',
      old: { name: `${LABEL} → Sonda CR P100`, threshold_pct: 100 },
      new: { name: `${LABEL} → Sonda CR P100`, threshold_pct: 60 },
    })
    expect(s['despuesDeCambiar']).toEqual(OK)
  })

  it('el conflicto es PT409, nunca 40001; DEFINER con search_path fijo', () => {
    const fn = sqlFunction('set_state_requirement_threshold')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
    expect(fn.src).toContain("errcode = 'PT409'")
    expect(fn.src).not.toMatch(/'40001'|serialization_failure/)
    expect(fn.src).toContain("has_permission('logistics.state_config.write')")
  })
})

describe('la Bandeja y la Cadena con la clave real', () => {
  it('un vehículo con 30 % y la próxima fase pidiendo 50 %: bloqueado, con la etiqueta', () => {
    expect(probe.inbox).toEqual([
      {
        name: 'Sonda CR cadena',
        next: 'Sonda CR C50',
        missing: [LABEL],
        blocked: true,
      },
    ])
    expect(probe.chain).toEqual([
      { state: 'Sonda CR C0', vehicles: 1, blocked: 1 },
    ])
  })
})

describe('vehicle_bodywork_status: la forma de los umbrales', () => {
  it('reemplaza meets_threshold por thresholds (jsonb) y saca la regla de los montos a una función', () => {
    const src = sqlFunction('vehicle_bodywork_status').src
    expect(src).not.toMatch(/meets_threshold|null::boolean/)
    expect(src).toContain(
      "'threshold_pct', case when a.ok then r.threshold_pct end",
    )
    expect(src).toContain(
      "public._vehicle_bodywork_fact(vis.id, 'bodywork.threshold_paid', r.threshold_pct)",
    )
    expect(src).toContain('public._vehicle_bodywork_amounts_visible(vis.id)')
    expect(
      sqlFunction('_vehicle_bodywork_amounts_visible').securityDefiner,
    ).toBe(false)
  })
})

describe('el espejo de TS (isVehicleFieldSet con lo que devuelve vehicle_bodywork_facts) dice lo mismo que la base', () => {
  const VEHICLE = { vin: null, current_lead_id: null }

  it('con 30 %: «falta» para las dos fases, como la RPC y la tarjeta', () => {
    const facts = probe.main.factsAt30
    for (const t of probe.main.statusAt30) {
      expect(
        isVehicleFieldSet(
          'bodywork.threshold_paid',
          null,
          VEHICLE,
          null,
          facts,
          t.threshold_pct,
        ),
        t.state_name,
      ).toBe(t.meets)
    }
    expect(
      isVehicleFieldSet('bodywork.budget', null, VEHICLE, null, facts),
    ).toBe(true)
    expect(isVehicleFieldSet('bodywork.shop', null, VEHICLE, null, facts)).toBe(
      true,
    )
  })

  it('quien ve la logística y no los pagos: el bit del lector coincide con el de la tarjeta, fase por fase', () => {
    const facts = {
      has_budget: true,
      has_shop: true,
      threshold_met: probe.oracle.logisticsOnlyReader ?? {},
    }
    expect(
      [50, 100].map((pct) =>
        isVehicleFieldSet(
          'bodywork.threshold_paid',
          null,
          VEHICLE,
          null,
          facts,
          pct,
        ),
      ),
    ).toEqual(probe.oracle.logisticsOnlyStatus.map((t) => t.meets))
  })
})
