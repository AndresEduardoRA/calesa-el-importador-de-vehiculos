import { describe, expect, it } from 'vitest'

import {
  chaperiaProbe,
  functionsMentioning,
  policyText,
  readMigration,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  tablePoliciesWithoutLock,
} from '../../../../test/sql-parity/catalog'

/**
 * Paso 2 de «chapería, llegadas y vencimientos» (docs/DECISIONES.md, 2026-10-08): la chapería de un
 * vehículo USA — `vehicle_bodywork`, `vehicle_payments.purpose`, la clave `logistics.bodywork.write`
 * y las cuatro funciones.
 *
 * Tres redes en una:
 *
 *  1. LA CONDUCTA (`test/sql-parity/chaperia-probe.ts`): la definición de «pagado» caso por caso
 *     (confirmado, `refund_status`, borrado, propósito, moneda, las dos columnas, presupuesto 0 y
 *     NULL), la conversión por el dólar paralelo (y su falta), la RPC (PT409, 42501, 22023,
 *     auditoría, papelera, taller borrado) y quién ve los montos — medidos contra la base dentro de
 *     un `BEGIN … ROLLBACK`.
 *  2. LA FORMA: una sola función define «pagado», una sola lee la tasa y esa tasa es FIJA (no mira
 *     el modo del cotizador); la tabla no tiene puerta de escritura fuera de la RPC; las políticas.
 *  3. LO QUE NO SE TOCA: la migración no redefine `change_vehicle_state`, `_vehicle_field_is_set`
 *     ni el catálogo de datos, y no siembra el umbral (eso es el paso 3).
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const probe = chaperiaProbe()
const FILE = '20261008120000_chaperia.sql'
const migration = readMigration(FILE)
const code = migration.replace(/--.*$/gm, '')

const OK = { sqlstate: null, message: null }
const PT409 = {
  sqlstate: 'PT409',
  message:
    'La chapería de este vehículo cambió en otra pestaña o por otra persona mientras la editabas. Recargá la pantalla para ver cómo quedó.',
}
const NO_ACCESS = {
  sqlstate: '42501',
  message:
    'No podés editar la chapería de este vehículo: no existe, está en la papelera o no ves su logística.',
}
const NOT_A_TALLER = {
  sqlstate: '22023',
  message:
    'La empresa elegida no es un taller: en Contactos tiene que tener una categoría marcada como «Talleres».',
}

describe('la tabla vehicle_bodywork', () => {
  it('tiene las columnas del diseño: presupuesto anulable, moneda USD por defecto, chapista anulable', () => {
    expect(probe.columns).toMatchObject({
      vehicle_id: { type: 'uuid', nullable: false },
      budget_amount: { type: 'numeric', nullable: true },
      budget_currency: {
        type: 'text',
        nullable: false,
        default: "'USD'::text",
      },
      shop_company_id: { type: 'uuid', nullable: true },
      notes: { type: 'text', nullable: true },
      updated_by: { type: 'uuid', nullable: true },
    })
  })

  it('moneda cerrada en mayúscula, monto >= 0 y notas <= 2000', () => {
    expect(
      sqlCheckConstraint('vehicle_bodywork_budget_currency_chk').definition,
    ).toBe("CHECK (budget_currency = ANY (ARRAY['USD'::text, 'BOB'::text]))")
    expect(
      sqlCheckConstraint('vehicle_bodywork_budget_amount_chk').definition,
    ).toBe('CHECK (budget_amount >= 0::numeric)')
    expect(sqlCheckConstraint('vehicle_bodywork_notes_chk').definition).toBe(
      'CHECK (char_length(notes) <= 2000)',
    )
  })

  it('el vehículo cascadea y el taller borrado deja el chapista en NULL', () => {
    expect(code).toMatch(
      /FOREIGN KEY \(vehicle_id\) REFERENCES public\.vehicles\(id\) ON DELETE CASCADE/,
    )
    expect(code).toMatch(
      /FOREIGN KEY \(shop_company_id\) REFERENCES public\.contact_companies\(id\) ON DELETE SET NULL/,
    )
  })

  it('sólo dos políticas: la lectura de vehicle_transport y la RESTRICTIVE de la papelera (ninguna de escritura)', () => {
    expect(tablePoliciesWithoutLock('vehicle_bodywork')).toEqual([
      {
        name: 'vehicle_bodywork: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
      {
        name: 'vehicle_bodywork: vehículo fuera de la papelera',
        command: 'SELECT',
        permissive: 'RESTRICTIVE',
      },
    ])
    expect(sqlPolicy('vehicle_bodywork: leer').roles).toEqual(['authenticated'])
    // La MISMA regla que la lectura de vehicle_transport.
    expect(policyText('vehicle_bodywork: leer')).toBe(
      policyText('vehicle_transport: leer'),
    )
  })

  it('authenticated no escribe directo (sin GRANT): ni INSERT ni UPDATE', () => {
    expect(probe.directInsert).toEqual({
      sqlstate: '42501',
      message: 'permission denied for table vehicle_bodywork',
    })
    expect(probe.directUpdate).toEqual({
      sqlstate: '42501',
      message: 'permission denied for table vehicle_bodywork',
    })
  })
})

describe('vehicle_payments.purpose', () => {
  it('es text NOT NULL DEFAULT vehicle con la lista cerrada', () => {
    expect(probe.purposeColumn).toEqual({
      type: 'text',
      nullable: false,
      default: "'vehicle'::text",
    })
    expect(sqlCheckConstraint('vehicle_payments_purpose_chk').definition).toBe(
      "CHECK (purpose = ANY (ARRAY['vehicle'::text, 'bodywork'::text]))",
    )
    expect(probe.purposeOutsideList.sqlstate).toBe('23514')
    expect(probe.insertWithoutPurpose).toBe('vehicle')
  })

  it('los pagos que ya existían quedan en vehicle por el DEFAULT, sin UPDATE (el ADD COLUMN de la migración)', () => {
    expect(probe.preexistingPaymentsPurpose).toEqual(['vehicle', 'vehicle'])
    expect(code).not.toMatch(/\bUPDATE\s+public\.vehicle_payments\b/i)
  })
})

describe('la clave logistics.bodywork.write', () => {
  it('se sembró a los roles que tienen logistics.transport.write (dueño y admin)', () => {
    expect(probe.keyRoles).toEqual(['admin', 'owner'])
    expect(code).toMatch(
      /INSERT INTO public\.role_permissions \(role_id, permission_key\)\s+SELECT rp\.role_id, 'logistics\.bodywork\.write'\s+FROM public\.role_permissions rp\s+WHERE rp\.permission_key = 'logistics\.transport\.write'/,
    )
  })

  it('el guardián del RBAC se deshabilita sólo alrededor del INSERT, y se vuelve a habilitar', () => {
    const disable = code.indexOf(
      'DISABLE TRIGGER rbac_guard_permission_admin_role_permissions',
    )
    const enable = code.indexOf(
      'ENABLE TRIGGER rbac_guard_permission_admin_role_permissions',
    )
    const insert = code.indexOf('INSERT INTO public.role_permissions')
    expect(disable).toBeGreaterThan(-1)
    expect(disable).toBeLessThan(insert)
    expect(insert).toBeLessThan(enable)
  })
})

describe('«pagado»: una sola definición (_vehicle_bodywork_truth)', () => {
  it('cada caso, de a uno: sólo cuenta lo marcado chapería, confirmado, sin devolución y vivo', () => {
    expect(probe.steps).toEqual([
      {
        step: 'confirmado, sin devolución, vivo, USD 200: cuenta',
        paid: 200,
        pct: 20,
      },
      { step: 'sin confirmar, USD 100: no cuenta', paid: 200, pct: 20 },
      {
        step: 'partial, pending, forfeited y refunded, USD 100 cada uno: no cuentan',
        paid: 200,
        pct: 20,
      },
      { step: 'borrado, USD 100: no cuenta', paid: 200, pct: 20 },
      {
        step: 'reserva y cuota del mismo vehículo (purpose vehicle): no cuentan',
        paid: 200,
        pct: 20,
      },
      {
        step: 'sólo BOB 1200 contra presupuesto USD: se convierte con la tasa',
        paid: 300,
        pct: 30,
      },
      {
        step: 'USD 50 y BOB 9999 en el mismo pago: usa sólo USD',
        paid: 350,
        pct: 35,
      },
    ])
    expect(probe.vUsdFinal).toEqual({
      budgetAmount: 1000,
      budgetCurrency: 'USD',
      paid: 350,
      pct: 35,
      rate: 12,
      convertedCount: 1,
      convertedSource: 1200,
      unconvertedCount: 0,
      unconvertedSource: 0,
    })
  })

  it('presupuesto en BOB: un pago sólo USD se multiplica por la tasa; uno en BOB va tal cual', () => {
    // 100 × 12 + 600 = 1800 de 12000.
    expect(probe.vBob).toMatchObject({
      budgetCurrency: 'BOB',
      paid: 1800,
      pct: 15,
      convertedCount: 1,
      convertedSource: 100,
    })
  })

  it('sin fila, presupuesto NULL y presupuesto 0: no hay % que medir', () => {
    expect(probe.noRow).toMatchObject({
      budgetAmount: null,
      budgetCurrency: null,
      paid: null,
      pct: null,
    })
    expect(probe.budgetNull).toMatchObject({
      budgetAmount: null,
      paid: 100,
      pct: null,
    })
    expect(probe.budgetZero).toMatchObject({
      budgetAmount: 0,
      paid: 100,
      pct: null,
    })
  })

  it('es la ÚNICA función que filtra los pagos de chapería, y la pantalla delega en ella', () => {
    expect(functionsMentioning("purpose = 'bodywork'")).toEqual([
      '_vehicle_bodywork_truth',
    ])
    // Paso 3b: el hecho del requisito y la regla de quién lee los montos también delegan en ella.
    expect(functionsMentioning('_vehicle_bodywork_truth')).toEqual([
      '_vehicle_bodywork_amounts_visible',
      '_vehicle_bodywork_fact',
      'vehicle_bodywork_status',
    ])
    const src = sqlFunction('_vehicle_bodywork_truth').src
    expect(src).toMatch(/p\.purpose = 'bodywork'/)
    expect(src).toMatch(/p\.is_confirmed/)
    expect(src).toMatch(/p\.refund_status = 'none'/)
    expect(src).toMatch(/p\.deleted_at is null/)
    // No busca la palabra en el concepto.
    expect(src).not.toMatch(/concept/)
  })

  it('es interna e INVOKER: la API no la ejecuta', () => {
    expect(sqlFunction('_vehicle_bodywork_truth').securityDefiner).toBe(false)
    expect(probe.internalsFromApi.truth).toEqual({
      sqlstate: '42501',
      message: 'permission denied for function _vehicle_bodywork_truth',
    })
  })
})

describe('el tipo de cambio: dólar paralelo de la app, fuente fija', () => {
  it('_app_bob_per_usd lee quote_blue_dollar de la fila única y da NULL con 0, negativo o NULL', () => {
    expect(probe.rateRead).toEqual({
      seed: 12,
      zero: null,
      negative: null,
      nullValue: null,
    })
    const src = sqlFunction('_app_bob_per_usd').src
    expect(src).toMatch(/quote_blue_dollar > 0/)
    expect(src).toMatch(/s\.id = 1/)
  })

  it('es la única lectora de la tasa de la chapería, y no mira el modo del cotizador ni el dólar oficial', () => {
    expect(functionsMentioning('_app_bob_per_usd')).toEqual([
      '_vehicle_bodywork_truth',
    ])
    for (const fn of [
      '_app_bob_per_usd',
      '_vehicle_bodywork_truth',
      'vehicle_bodywork_status',
    ]) {
      const src = sqlFunction(fn).src
      expect(src, fn).not.toMatch(/exchange_mode/)
      expect(src, fn).not.toMatch(/official_dollar/)
    }
    expect(probe.internalsFromApi.rate.sqlstate).toBe('42501')
  })

  it('sin tasa legible (0 o NULL): el pago cruzado no cuenta y se cuenta aparte; los nativos sí', () => {
    // vUsd: 200 + 50 nativos cuentan; el de BOB 1200 no.
    expect(probe.rateZero.vUsd).toMatchObject({
      paid: 250,
      pct: 25,
      rate: null,
      convertedCount: 0,
      unconvertedCount: 1,
      unconvertedSource: 1200,
    })
    expect(probe.rateNull.vUsd).toEqual(probe.rateZero.vUsd)
    // vBob: el de BOB 600 cuenta; el de USD 100 no.
    expect(probe.rateZero.vBob).toMatchObject({
      paid: 600,
      pct: 5,
      unconvertedCount: 1,
      unconvertedSource: 100,
    })
  })

  it('cambiar quote_blue_dollar mueve el % del pago cruzado, no el del nativo', () => {
    // vBob: (100 × 10 + 600) / 12000 = 13,33 %. vNat: 250 USD de 1000 USD, sin conversión.
    expect(probe.rateChange).toEqual({
      crossedBefore: 15,
      crossedAfter: 13.33,
      nativeBefore: 25,
      nativeAfter: 25,
    })
  })

  it('cambiar quote_exchange_mode_usa no mueve nada', () => {
    expect(probe.modeChange.modeAfter).not.toBe(probe.modeChange.modeBefore)
    expect(probe.modeChange.crossedAfter).toBe(probe.modeChange.crossedBefore)
  })
})

describe('set_vehicle_bodywork: la única puerta', () => {
  it('es DEFINER con search_path fijo', () => {
    const fn = sqlFunction('set_vehicle_bodywork')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toEqual(['search_path=public'])
  })

  it('la primera escritura crea la fila y audita vehicle_updated con el antes (vacío) y el después', () => {
    expect(probe.rpc.firstWrite).toEqual(OK)
    expect(probe.rpc.firstWriteAudit).toEqual({
      oldData: null,
      newData: {
        budget_amount: 500,
        budget_currency: 'USD',
        shop_name: 'Sonda Taller TAG',
        notes: 'nota',
      },
    })
  })

  it('PT409: un updated_at viejo, y una primera carga que esperaba una fila', () => {
    expect(probe.rpc.staleExpected).toEqual(PT409)
    expect(probe.rpc.firstWriteExpectingARow).toEqual(PT409)
  })

  it('sin cambio (notas con espacios de más) no escribe ni audita', () => {
    expect(probe.rpc.noChange).toEqual(OK)
    expect(probe.rpc.noChangeWroteNothing).toBe(true)
  })

  it('cambiar la moneda recalcula y queda auditado', () => {
    expect(probe.rpc.currencyChange).toEqual(OK)
    expect(probe.rpc.currencyChangeAudit).toEqual({
      oldCurrency: 'USD',
      newCurrency: 'BOB',
    })
    // 250 USD contra 1000 USD = 25 %; contra 1000 BOB, 250 × 12 = 3000 BOB = 300 %.
    expect(probe.rpc.currencyChangeRecalculates).toEqual({
      pctBefore: 25,
      pctAfter: 300,
    })
  })

  it('22023: no es taller, empresa inexistente, moneda que no es USD/BOB (también en minúscula), monto negativo, notas largas', () => {
    expect(probe.rpc.notATaller).toEqual(NOT_A_TALLER)
    expect(probe.rpc.unknownCompany).toEqual(NOT_A_TALLER)
    const currency = {
      sqlstate: '22023',
      message: 'La moneda del presupuesto tiene que ser USD o BOB.',
    }
    expect(probe.rpc.badCurrency).toEqual(currency)
    expect(probe.rpc.lowercaseCurrency).toEqual(currency)
    expect(probe.rpc.negativeBudget.sqlstate).toBe('22023')
    expect(probe.rpc.tooLongNotes).toEqual({
      sqlstate: '22023',
      message: 'Las notas de la chapería tienen como máximo 2000 caracteres.',
    })
    expect(probe.rpc.emptyNotesStoredNull).toBe(true)
  })

  it('42501: sin la clave, con la clave sobre un vehículo ajeno, sobre uno en la papelera, y anon', () => {
    expect(probe.rpc.noKey).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para editar la chapería del vehículo.',
    })
    expect(probe.rpc.withKeyForeignVehicle).toEqual(NO_ACCESS)
    // Control positivo: la misma persona, con la clave, sobre el vehículo que registró.
    expect(probe.rpc.withKeyOwnVehicle).toEqual(OK)
    expect(probe.rpc.trashedVehicle).toEqual(NO_ACCESS)
    expect(probe.rpc.trashedVehicleStatusRows).toBe(0)
    expect(probe.rpc.anon.sqlstate).toBe('42501')
  })

  it('un taller sin teléfono se guarda igual, y la tarjeta lo recibe sin teléfono', () => {
    expect(probe.rpc.shopWithoutPhone).toEqual(OK)
    expect(probe.rpc.shopWithoutPhoneStatus.row).toMatchObject({
      shopName: 'Sonda Taller sin teléfono TAG',
      shopPhone: null,
    })
  })

  it('borrar el taller en Contactos deja el chapista en NULL, sin error', () => {
    expect(probe.rpc.shopDeleted).toEqual(OK)
    expect(probe.rpc.shopIdAfterDelete).toBeNull()
  })

  it('levanta PT409, nunca 40001', () => {
    const src = sqlFunction('set_vehicle_bodywork').src
    expect(src).toMatch(/errcode = 'PT409'/)
    expect(src).not.toMatch(/40001|serialization_failure/)
  })
})

describe('vehicle_bodywork_status: montos sólo a quien lee los pagos', () => {
  it('dueño, admin y el asesor que ve el lead: con cifras', () => {
    for (const who of ['owner', 'admin', 'advLead'] as const) {
      expect(probe.status[who].outcome, who).toEqual(OK)
      expect(probe.status[who].row, who).toMatchObject({
        hasRow: true,
        budgetAmount: 1000,
        budgetCurrency: 'USD',
        canReadAmounts: true,
        paid: 350,
        pct: 35,
        convertedCount: 1,
        thresholds: [],
      })
    }
  })

  it('el asesor que ve el vehículo pero no su lead: el estado sin cifras', () => {
    expect(probe.status.advOwn.row).toEqual({
      hasRow: true,
      budgetAmount: 1000,
      budgetCurrency: 'USD',
      shopName: 'Sonda Taller TAG',
      shopPhone: '+591 70000001',
      canReadAmounts: false,
      paid: null,
      pct: null,
      convertedCount: null,
      unconvertedCount: null,
      thresholds: [],
    })
  })

  it('un pago de un lead que el asesor no ve le quita las cifras aunque vea el lead actual', () => {
    expect(probe.status.advLeadMixed.row).toMatchObject({
      canReadAmounts: false,
      paid: null,
      pct: null,
    })
  })

  it('sin acceso al vehículo no llega la fila; anon no ejecuta', () => {
    expect(probe.status.advNone).toEqual({ outcome: OK, row: null })
    expect(probe.status.anon.outcome.sqlstate).toBe('42501')
  })

  it('sin fila de chapería la fila llega igual (has_row = false, «sin presupuesto»)', () => {
    expect(probe.status.ownerNoRow.row).toMatchObject({
      hasRow: false,
      budgetAmount: null,
      budgetCurrency: null,
      pct: null,
    })
  })

  it('ninguna fase pide el umbral a estos vehículos: thresholds vacío (el paso 3b lo mide en chaperia-requisito.sql-parity.test.ts)', () => {
    expect(probe.status.owner.row?.thresholds).toEqual([])
  })

  it('es DEFINER y filtra la papelera explícito', () => {
    const fn = sqlFunction('vehicle_bodywork_status')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.src).toMatch(/v\.deleted_at is null/)
    expect(fn.src).toMatch(/can_access_vehicle_logistics\(v\.id\)/)
  })
})

describe('vehicle_bodywork_shop_options', () => {
  it('lista los talleres compartidos con la clave; sin ella 42501; anon tampoco', () => {
    expect(probe.shopOptions.owner).toMatchObject({
      sqlstate: null,
      names: ['Sonda Taller TAG', 'Sonda Taller sin teléfono TAG'],
    })
    expect(probe.shopOptions.advisor.sqlstate).toBe('42501')
    expect(probe.shopOptions.anon.sqlstate).toBe('42501')
  })
})

describe('lo que el paso 2 NO toca', () => {
  it('no redefine change_vehicle_state, el evaluador ni el catálogo de datos, y no hay umbral', () => {
    expect(code).not.toMatch(/FUNCTION public\.change_vehicle_state/)
    expect(code).not.toMatch(/FUNCTION public\._vehicle_field_is_set/)
    expect(code).not.toMatch(
      /FUNCTION public\._vehicle_state_requirement_fields/,
    )
    expect(code).not.toMatch(/threshold_pct|bodywork_paid_threshold/)
    expect(code).not.toMatch(/flow_settings/)
  })

  it('cada función nueva lleva REVOKE FROM PUBLIC y FROM anon con su firma', () => {
    for (const sig of [
      'public._app_bob_per_usd()',
      'public._vehicle_bodywork_truth(p_vehicle_id uuid)',
      'public.vehicle_bodywork_status(p_vehicle_ids uuid[])',
      'public.vehicle_bodywork_shop_options()',
    ]) {
      expect(migration, sig).toContain(
        `REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`,
      )
      expect(migration, sig).toContain(
        `REVOKE ALL ON FUNCTION ${sig} FROM anon;`,
      )
    }
    expect(migration).toContain(
      'REVOKE ALL ON TABLE public.vehicle_bodywork FROM anon;',
    )
  })

  it('la cabecera dice de dónde sale la tasa, que es fija y que Finanzas sigue sin convertir', () => {
    const header = migration.slice(0, migration.indexOf('BEGIN;'))
    expect(header).toMatch(/quote_blue_dollar/)
    expect(header).toMatch(/FIJA/)
    expect(header).toMatch(/quote_exchange_mode_\*/)
    expect(header).toMatch(/month-payments-card\.tsx/)
    expect(header).toMatch(/SELECT p\.id, p\.vehicle_id, p\.concept/)
  })
})
