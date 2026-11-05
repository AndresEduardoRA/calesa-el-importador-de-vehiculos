import { describe, expect, it } from 'vitest'

import {
  chinaUnitsProbe,
  columnUpdateGrants,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePoliciesWithoutLock,
  trashForeignKeys,
  trashReaders,
} from '../../../../test/sql-parity/catalog'
import { CHINA_FLOW_FIELDS } from '@/features/configuracion/lib/flow-fields'

/**
 * C2 de `docs/flujos-por-origen.md` (§2.1–§2.5, §3.4, §6.3, §12): las unidades China. Fija contra
 * el catálogo congelado y contra la sonda `china-units-probe.ts` (que ejercita las RPC reales con
 * los actores reales) cada punto del criterio de «terminado» de C2:
 *
 *  - lectura (sin `china.unit.read` no se lee ninguna fila) y escritura (por columna, sin
 *    `INSERT`/`DELETE`, sin `current_state_id`);
 *  - mover (`china.unit.advance`, los roles de la fase sin exención, `PT409`);
 *  - qué cotizaciones crean unidades y cuáles no;
 *  - la cantidad de una venta (`china_quote_units`): sin fila vale 1, N de una vez, «dos y luego
 *    dos», el piso, la cota con `service_role`, quién la escribe y su auditoría;
 *  - el celular, la papelera y la purga;
 *  - el catálogo `unit.*` con su evaluador, las esperas con números y los lectores.
 *
 * Lo que **no** puede medir una sonda de una sola transacción —dos sesiones simultáneas que
 * sumarían más de N— lo mide `e2e/china-unidades.spec.ts`. No necesita la base levantada: lee
 * `test/sql-parity/schema-snapshot.json`.
 */

const probe = chinaUnitsProbe()
const facts = probe.facts as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

function call(name: string) {
  const outcome = probe.cases[name]
  if (outcome == null) {
    throw new Error(`La sonda C2 no midió el caso «${name}».`)
  }
  return outcome
}

const OK = { sqlstate: null, message: null }

const KEY_READ = 'china.unit.read'
const KEY_WRITE = 'china.unit.write'
const KEY_ADVANCE = 'china.unit.advance'

describe('la sonda midió lo que dice medir', () => {
  it('no es un recorrido vacío', () => {
    expect(Object.keys(probe.cases).length).toBeGreaterThan(100)
    expect(facts['fixtureF']).toBe(16)
  })
})

// ── Lectura y escritura ──────────────────────────────────────────────────────

describe('sin china.unit.read no se lee ninguna fila', () => {
  const { reads } = facts

  it('el dueño, el admin y quien tiene sólo la clave de leer ven lo mismo, y es algo', () => {
    expect(reads.owner.units).toBeGreaterThan(0)
    expect(reads.owner.transport).toBeGreaterThan(0)
    expect(reads.owner.history).toBeGreaterThan(0)
    expect(reads.admin).toEqual(reads.owner)
    expect(reads.readOnly).toEqual(reads.owner)
  })

  it('quien sólo escribe y quien sólo mueve no lee ninguna unidad, ni su transporte ni su historial', () => {
    for (const who of ['writeOnly', 'advanceOnly']) {
      expect(reads[who].units, who).toBe(0)
      expect(reads[who].transport, who).toBe(0)
      expect(reads[who].history, who).toBe(0)
    }
  })

  it('la cantidad de una venta la lee también quien lee la cotización: es una cantidad, no un precio', () => {
    expect(reads.writeOnly.quoteUnits).toBe(reads.owner.quoteUnits)
    expect(facts['quoteReaderSeesCountNotUnits']).toEqual({
      quoteUnitsRows: 1,
      unitsRows: 0,
    })
  })

  it('las cuatro políticas de lectura piden la clave (la de la cantidad, o leer la cotización)', () => {
    for (const name of [
      'china_units: leer',
      'china_unit_transport: leer',
      'china_unit_state_history: leer',
    ]) {
      const policy = sqlPolicy(name)
      expect(policy.command).toBe('SELECT')
      expect(policy.roles).toEqual(['authenticated'])
      expect(policy.permissive).toBe('PERMISSIVE')
      expect(policy.using).toContain(`has_permission('${KEY_READ}'`)
    }
    const quoteUnits = sqlPolicy('china_quote_units: leer')
    expect(quoteUnits.roles).toEqual(['authenticated'])
    expect(quoteUnits.using).toContain(`has_permission('${KEY_READ}'`)
    expect(quoteUnits.using).toMatch(/EXISTS/)
    expect(quoteUnits.using).toMatch(/quotes/)
  })
})

describe('qué se escribe y cómo', () => {
  it('las unidades: sólo la política de leer y la de editar; ni INSERT ni DELETE', () => {
    expect(tablePoliciesWithoutLock('china_units')).toEqual([
      {
        name: 'china_units: editar',
        command: 'UPDATE',
        permissive: 'PERMISSIVE',
      },
      {
        name: 'china_units: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
      // C6 (§3.6): la aditiva de lectura para quien tiene parts.project.read y un proyecto que la vincula.
      {
        name: 'china_units: leer desde repuestos',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
    ])
    const edit = sqlPolicy('china_units: editar')
    expect(edit.roles).toEqual(['authenticated'])
    expect(`${edit.using} ${edit.withCheck}`).toContain(
      `has_permission('${KEY_WRITE}'`,
    )
  })

  it('el transporte: leer, insertar y editar; sin DELETE (se va con la unidad)', () => {
    expect(
      tablePoliciesWithoutLock('china_unit_transport').map((p) => p.name),
    ).toEqual([
      'china_unit_transport: editar',
      'china_unit_transport: insertar',
      'china_unit_transport: leer',
      // C6 (§3.6): la aditiva de lectura desde repuestos.
      'china_unit_transport: leer desde repuestos',
    ])
    for (const name of [
      'china_unit_transport: insertar',
      'china_unit_transport: editar',
    ]) {
      const policy = sqlPolicy(name)
      expect(policy.roles).toEqual(['authenticated'])
      expect(`${policy.using} ${policy.withCheck}`).toContain(
        `has_permission('${KEY_WRITE}'`,
      )
    }
  })

  it('el historial y la cantidad de una venta no tienen NINGUNA política de escritura', () => {
    expect(tablePoliciesWithoutLock('china_unit_state_history')).toEqual([
      {
        name: 'china_unit_state_history: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
      // C6 (§3.6): la aditiva de lectura desde repuestos. Sigue sin haber ninguna de escritura.
      {
        name: 'china_unit_state_history: leer desde repuestos',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
    ])
    expect(tablePoliciesWithoutLock('china_quote_units')).toEqual([
      {
        name: 'china_quote_units: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
    ])
  })

  it('el UPDATE por columna: los datos propios sí; la fase, la venta, el modelo y su foto no', () => {
    expect(columnUpdateGrants('china_units')).toEqual([
      'client_name',
      'client_phone',
      'lead_id',
      'notes',
      'updated_by',
      'vin',
    ])
    expect(columnUpdateGrants('china_unit_transport')).toEqual([
      'booking_reference',
      'carrier_company_id',
      'container_number',
      'departed_at',
      'destination_port_id',
      'eta',
      'notes',
      'origin_port_id',
      'updated_by',
    ])
  })

  it('por comportamiento: escribir `current_state_id`, `quote_id`, el modelo o su foto directo da 42501', () => {
    for (const name of [
      'directUpdateCurrentState',
      'directUpdateQuoteId',
      'directUpdateCatalogVehicle',
      'directUpdateModelLabel',
    ]) {
      expect(call(name).sqlstate, name).toBe('42501')
    }
  })

  it('por comportamiento: alta y baja sólo por RPC, historial y cantidad de la venta sin escritura directa (42501)', () => {
    for (const name of [
      'directInsertUnit',
      'directDeleteUnit',
      'directInsertHistory',
      'directInsertQuoteUnits',
      'directUpdateQuoteUnits',
      'directDeleteQuoteUnits',
      'transportDeleteOwner',
      'transportMoveToOtherUnit',
    ]) {
      expect(call(name).sqlstate, name).toBe('42501')
    }
  })

  it('editar los datos propios: el dueño sí; quien lee y no escribe, ninguna fila; quien escribe y no lee, tampoco (la RLS le pide ver la fila)', () => {
    expect(call('ownerEditsOwnData')).toEqual(OK)
    expect(facts['editRows']).toEqual({
      owner: 1,
      readOnly: 0,
      writeOnlyCannotSeeIt: 0,
    })
  })

  it('el transporte lo escribe quien tiene china.unit.write; quien sólo lee, no', () => {
    expect(call('transportInsertWriter')).toEqual(OK)
    expect(call('transportInsertReadOnly').sqlstate).toBe('42501')
  })

  it('un lead que quien escribe no ve (o que no existe: el mismo mensaje) no se vincula; quitarlo siempre se puede', () => {
    expect(call('linkInvisibleLead')).toEqual({
      sqlstate: '42501',
      message: 'No podés vincular ese lead: no existe o no tenés acceso a él.',
    })
    expect(call('unlinkLead')).toEqual(OK)
    const trigger = sqlTrigger('trg_china_units_lead_visible')
    expect(trigger.events).toEqual(['INSERT', 'UPDATE'])
    expect(sqlFunction('enforce_china_unit_lead_visible').securityDefiner).toBe(
      false,
    )
  })
})

// ── Mover ────────────────────────────────────────────────────────────────────

describe('mover una unidad', () => {
  it('sin china.unit.advance da 42501, solo y por lote, también quien lee y quien escribe', () => {
    const message = 'No tenés permiso para mover unidades China de fase.'
    for (const name of [
      'moveNoKeyReadOnly',
      'moveNoKeyWriteOnly',
      'batchNoKeyWriteOnly',
    ]) {
      expect(call(name), name).toEqual({ sqlstate: '42501', message })
    }
    expect(facts['batch'].keyless).toEqual({ sqlstate: '42501', message })
    expect(call('moveAnon').sqlstate).toBe('42501')
  })

  it('con sólo china.unit.advance (sin leer) se mueve, y los efectos son los de siempre', () => {
    expect(call('moveAdvanceOnly')).toEqual(OK)
    expect(facts['effects']).toEqual({
      stateAfter: 'Sonda C2 destino',
      history: [
        [null, 'Sonda C2 inicial', null],
        ['Sonda C2 inicial', 'Sonda C2 destino', 'mueve a3'],
      ],
      changedByActor: true,
      audit: [
        'china_unit_state_changed',
        'china_units',
        'Sonda C2 inicial',
        'Sonda C2 destino',
        'mueve a3',
        true,
      ],
    })
  })

  it('un movimiento que falla no deja ni historial, ni auditoría, ni cambio', () => {
    expect(call('moveNoTransition')).toEqual({
      sqlstate: 'P0001',
      message: 'Transición no permitida entre esos estados',
    })
    expect(facts['failureLeavesNothing']).toEqual({
      stateAfter: 'Sonda C2 inicial',
      historyRows: 1,
      auditRows: 0,
    })
  })

  it('el destino, la unidad y la transición dicen lo mismo que dicen USA y Repuestos', () => {
    expect(call('moveDestinationMissing')).toEqual({
      sqlstate: 'P0001',
      message: 'Estado destino no encontrado',
    })
    expect(call('moveDestinationInactive')).toEqual({
      sqlstate: 'P0001',
      message:
        'El estado "Sonda C2 inactiva" está inactivo y ya no puede usarse como destino',
    })
    expect(call('moveUnitMissing')).toEqual({
      sqlstate: 'P0001',
      message: 'Unidad no encontrada',
    })
  })

  it('una nota en blanco no se guarda como nota', () => {
    expect(facts['blankNote']).toEqual([
      [null, 'Sonda C2 inicial', null],
      ['Sonda C2 inicial', 'Sonda C2 destino', null],
    ])
  })

  it('los roles de la fase NO tienen exención por dueño ni admin: ni ellos ni quien sólo tiene la clave pasan; quien tiene el rol, sí', () => {
    const message =
      'Tu rol no tiene permiso para mover unidades hasta "Sonda C2 restringida"'
    for (const name of [
      'restrictedOwner',
      'restrictedAdmin',
      'restrictedKeyWithoutRole',
    ]) {
      expect(call(name), name).toEqual({ sqlstate: '42501', message })
    }
    expect(call('restrictedKeyWithRole')).toEqual(OK)
  })

  it('una fase sin lista la mueve cualquiera con la clave', () => {
    for (const name of [
      'unrestrictedOwner',
      'unrestrictedAdmin',
      'unrestrictedKeyOnly',
    ]) {
      expect(call(name), name).toEqual(OK)
    }
  })

  it('el rol se mira ANTES que los requisitos', () => {
    expect(call('roleBeforeRequirementsWithoutRole').sqlstate).toBe('42501')
    expect(call('roleBeforeRequirementsWithRole')).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan datos obligatorios para "Sonda C2 restringida": Llegada estimada',
    })
  })
})

describe('dos movimientos con el mismo p_expected_state_id: el segundo da PT409', () => {
  const stale = {
    sqlstate: 'PT409',
    message:
      'La unidad cambió en otra pestaña o por otra persona mientras la movías: ya no está en la fase que veías. Recargá para ver su fase actual.',
  }

  it('una fase esperada vieja da PT409 (nunca 40001) y no escribe nada', () => {
    expect(call('optimisticStale')).toEqual(stale)
    expect(facts['staleLeavesNothing']).toEqual({
      stateAfter: 'Sonda C2 inicial',
      historyRows: 1,
      auditRows: 0,
    })
  })

  it('el primero con la fase vigente mueve; el segundo, con la MISMA fase esperada, recibe PT409 y queda un solo historial', () => {
    expect(call('optimisticMatching')).toEqual(OK)
    expect(call('optimisticSecondWithSameExpected')).toEqual(stale)
    expect(facts['afterTwoMoves']).toEqual({
      stateAfter: 'Sonda C2 destino',
      historyRows: 2,
    })
  })

  it('el PT409 gana a un destino inexistente; una unidad que no existe sigue siendo «no encontrada»', () => {
    expect(call('optimisticStaleBeforeDestination')).toEqual(stale)
    expect(call('optimisticUnitMissing').message).toBe('Unidad no encontrada')
  })

  it('ninguna función de public levanta 40001 (la lista de manifest.ts lo vigila para todas); éstas dicen PT409', () => {
    for (const name of [
      'change_china_unit_state',
      'change_china_units_state',
    ]) {
      const { src } = sqlFunction(name)
      expect(src).not.toMatch(/'40001'|serialization_failure/)
    }
    expect(sqlFunction('change_china_unit_state').src).toMatch(
      /errcode = 'PT409'/,
    )
  })
})

describe('los datos que pide la fase destino (unit.*)', () => {
  it('uno que falta frena con su etiqueta; uno que sólo avisa no; uno cargado deja pasar', () => {
    expect(call('fieldMissing')).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan datos obligatorios para "Sonda C2 pide naviera": Naviera',
    })
    expect(call('fieldSoftOnly')).toEqual(OK)
    expect(call('fieldSet')).toEqual(OK)
  })

  it('un texto en blanco no cuenta como dato cargado', () => {
    expect(call('fieldBlankText').message).toBe(
      'Faltan datos obligatorios para "Sonda C2 pide contenedor": Contenedor',
    )
    expect(call('fieldBlankTextFilled')).toEqual(OK)
  })

  it('el trigger de forma acepta las claves unit.* y rechaza las de USA y Repuestos', () => {
    expect(call('shapeAcceptsUnitKey')).toEqual(OK)
    expect(call('shapeRejectsItemKey').sqlstate).toBe('23514')
    expect(call('shapeRejectsTransportKey').sqlstate).toBe('23514')
  })
})

describe('el lote', () => {
  const batch = facts['batch']

  it('evalúa cada unidad por separado y devuelve una fila por unidad, en el orden de entrada', () => {
    expect(batch.mixed).toEqual([
      { unit: 'f11', ok: true, errorCode: null, reason: null },
      { unit: 'f12', ok: true, errorCode: null, reason: null },
      {
        unit: 'f13',
        ok: false,
        errorCode: 'P0001',
        reason:
          'Faltan datos obligatorios para "Sonda C2 pide naviera": Naviera',
      },
      {
        unit: 'f14',
        ok: false,
        errorCode: 'P0001',
        reason: 'Transición no permitida entre esos estados',
      },
      {
        unit: '(no existe)',
        ok: false,
        errorCode: 'P0001',
        reason: 'Unidad no encontrada',
      },
    ])
  })

  it('los que fallan no frenan a los demás y no dejan historial ni auditoría; los que pasan, una de cada', () => {
    expect(batch.statesAfter).toEqual({
      f11: 'Sonda C2 pide naviera',
      f12: 'Sonda C2 pide naviera',
      f13: 'Sonda C2 inicial',
      f14: 'Sonda C2 destino',
    })
    expect(batch.historyByUnit).toEqual({ f11: 2, f13: 1 })
    expect(batch.auditRows).toBe(2)
  })

  it('la fase esperada es PARALELA a la lista: una vieja da PT409 sólo en su fila', () => {
    expect(batch.expectedPerUnit).toEqual([
      { unit: 'f15', ok: true, errorCode: null, reason: null },
      {
        unit: 'f16',
        ok: false,
        errorCode: 'PT409',
        reason:
          'La unidad cambió en otra pestaña o por otra persona mientras la movías: ya no está en la fase que veías. Recargá para ver su fase actual.',
      },
    ])
    expect(batch.expectedStatesAfter).toEqual({
      f15: 'Sonda C2 destino',
      f16: 'Sonda C2 inicial',
    })
  })

  it('otra longitud de la lista de esperadas da 22023 para todo el lote; una lista vacía, cero filas', () => {
    expect(batch.wrongExpectedLength).toEqual({
      sqlstate: '22023',
      message:
        'La lista de fases esperadas tiene que tener un elemento por cada unidad, en el mismo orden (o ir vacía).',
    })
    expect(batch.emptyList).toBe(0)
  })

  it('un destino inexistente se informa en cada unidad, y un id repetido se evalúa dos veces: la segunda ve la fase nueva', () => {
    expect(batch.destinationMissing).toEqual([
      {
        unit: 'f16',
        ok: false,
        errorCode: 'P0001',
        reason: 'Estado destino no encontrado',
      },
    ])
    expect(batch.duplicateId).toEqual([
      { unit: 'f16', ok: true, errorCode: null, reason: null },
      {
        unit: 'f16',
        ok: false,
        errorCode: 'P0001',
        reason: 'Transición no permitida entre esos estados',
      },
    ])
  })

  it('el lote llama a la RPC de una unidad: una sola implementación de la secuencia', () => {
    expect(sqlFunction('change_china_units_state').src).toMatch(
      /public\.change_china_unit_state\(/,
    )
  })
})

// ── Crear: qué cotización sí y cuál no ───────────────────────────────────────

describe('una cotización que no es una venta China final, activa y sin unidad de Oficina no crea unidades', () => {
  it.each([
    [
      'createUsa',
      'No se pueden crear unidades China: la cotización no es una venta China (sólo esas crean unidades China).',
    ],
    [
      'createPreliminary',
      'No se pueden crear unidades China: la cotización todavía es preliminar: las unidades se crean cuando la venta es final.',
    ],
    [
      'createInvalid',
      'No se pueden crear unidades China: la cotización está invalidada.',
    ],
    [
      'createReported',
      'No se pueden crear unidades China: la cotización está reportada.',
    ],
    [
      'createWithOffice',
      'No se pueden crear unidades China: la cotización es de una unidad de Oficina (ya tiene un vehículo físico y no viaja desde China).',
    ],
    [
      'createTrashedQuote',
      'La cotización está en la papelera: restaurala antes de crear unidades.',
    ],
    [
      'createTrashedModel',
      'El modelo de esta venta está en la papelera: restauralo antes de crear unidades.',
    ],
  ])('%s → 23514', (name, message) => {
    expect(call(name)).toEqual({ sqlstate: '23514', message })
  })

  it('una venta sin lead no crea unidades: client_name es obligatorio y no se inventa', () => {
    expect(call('createNoLead')).toEqual({
      sqlstate: '23514',
      message:
        'La cotización no tiene un cliente (lead) vinculado: vinculalo antes de crear unidades, porque cada unidad lleva el nombre de su cliente.',
    })
  })

  it('una cotización que no existe da 23503', () => {
    expect(call('createQuoteMissing').sqlstate).toBe('23503')
  })

  it('ninguno de los rechazos creó nada', () => {
    expect(facts['afterRejections']).toBe(0)
  })

  it('set_china_quote_units rechaza N > 1 sobre cada una de ésas con el mismo motivo; N = 1 siempre se puede', () => {
    for (const [name, reason] of [
      [
        'setUsaMoreThanOne',
        'no es una venta China (sólo esas crean unidades China)',
      ],
      [
        'setPreliminaryMoreThanOne',
        'todavía es preliminar: las unidades se crean cuando la venta es final',
      ],
      ['setInvalidMoreThanOne', 'está invalidada'],
      ['setReportedMoreThanOne', 'está reportada'],
      [
        'setWithOfficeMoreThanOne',
        'es de una unidad de Oficina (ya tiene un vehículo físico y no viaja desde China)',
      ],
    ] as const) {
      expect(call(name), name).toEqual({
        sqlstate: '23514',
        message: `No se puede cubrir más de una unidad: la cotización ${reason}.`,
      })
    }
    for (const name of ['setTrashedMoreThanOne', 'setTrashedOne']) {
      expect(call(name), name).toEqual({
        sqlstate: '23514',
        message:
          'La cotización está en la papelera: restaurala antes de tocar sus unidades.',
      })
    }
    expect(call('setUsaOne')).toEqual(OK)
    expect(facts['setOneLeavesNoRow']).toBe(0)
  })

  it('la condición es UNA función pura que comparten las dos RPC', () => {
    const blocker = sqlFunction('_china_quote_units_blocker')
    expect(blocker.securityDefiner).toBe(false)
    for (const name of [
      'set_china_quote_units',
      'create_china_units_from_quote',
    ]) {
      expect(sqlFunction(name).src, name).toMatch(
        /public\._china_quote_units_blocker\(/,
      )
    }
  })
})

describe('los argumentos de crear', () => {
  it('p_count entre 1 y lo que falta: cero o nulo dan 23514', () => {
    for (const name of ['createCountZero', 'createCountNull']) {
      expect(call(name), name).toEqual({
        sqlstate: '23514',
        message: 'La cantidad de unidades a crear tiene que ser al menos 1.',
      })
    }
  })

  it('la fase es inicial y activa; con más de una inicial, p_state_id es obligatorio; sin ninguna, se dice', () => {
    expect(call('createNoInitialPhase').message).toBe(
      'El flujo China no tiene una fase inicial activa: configurala en Configuración → Flujos antes de crear unidades.',
    )
    expect(call('createTwoInitialsNoState')).toEqual({
      sqlstate: '23502',
      message:
        'Hay más de una fase inicial activa: elegí en cuál entran las unidades.',
    })
    expect(call('createTwoInitialsWithState')).toEqual(OK)
    expect(call('createStateMissing').sqlstate).toBe('23503')
    for (const name of [
      'createStateNotInitial',
      'createStateInactiveInitial',
    ]) {
      expect(call(name).sqlstate, name).toBe('23514')
    }
  })
})

// ── La cantidad de una venta ─────────────────────────────────────────────────

describe('sin fila en china_quote_units, N = 1', () => {
  it('una llamada con p_count = 1 crea la unidad y la siguiente da 23514', () => {
    const n1 = facts['n1']
    expect(n1.created).toBe(1)
    expect(n1.rowsInQuoteUnits).toBe(0)
    expect(call('createN1SecondCall')).toEqual({
      sqlstate: '23514',
      message: 'Esta venta ya tiene su unidad',
    })
  })

  it('la unidad nace en la fase inicial, con el modelo y el cliente de la venta y su entrada del historial', () => {
    const n1 = facts['n1']
    expect(n1.state).toBe('Sonda C2 inicial')
    expect(n1.history).toEqual([[null, 'Sonda C2 inicial', null]])
    expect(n1.modelLabel).toBe('Sonda C2 Modelo 2025')
    expect(n1.clientName).toBe('Sonda C2 Cliente')
    expect(n1.leadLinked).toBe(true)
    expect(n1.quoteLinked).toBe(true)
    expect(n1.modelLinked).toBe(true)
  })

  it('audita china_unit_created, una fila por unidad', () => {
    const n1 = facts['n1']
    expect(n1.auditCreated).toBe(1)
    expect(n1.auditNew).toEqual({
      name: 'Sonda C2 Modelo 2025',
      state_name: 'Sonda C2 inicial',
      ordinal: 1,
      units_count: 1,
    })
  })
})

describe('con N = 3', () => {
  it('una llamada con p_count = 3 crea las tres, con su historial y su auditoría, iguales entre sí; y la siguiente da 23514', () => {
    expect(facts['threeAtOnce']).toEqual({
      created: 3,
      historyRows: 3,
      historyFirstEntries: 3,
      auditCreated: 3,
      ordinals: [1, 2, 3],
      unitsCounts: [3],
      allShareModelClientAndState: true,
    })
    expect(call('createAfterThree')).toEqual({
      sqlstate: '23514',
      message: 'Esta venta ya tiene sus 3 unidades',
    })
  })

  it('p_count = 2 y luego p_count = 2 crea dos y rechaza la segunda ENTERA, con los tres números, sin crear ninguna', () => {
    expect(facts['twoThenTwo']).toEqual({ firstCall: 2, unitsAfterSecond: 2 })
    expect(call('createTwoThenTwo')).toEqual({
      sqlstate: '23514',
      message: 'Esta venta cubre 3 unidades y ya tiene 2: se puede crear 1 más',
    })
  })

  it('pedir más de lo que falta rechaza sin crear ninguna, y la última que falta se puede crear', () => {
    expect(call('createMoreThanLeft').message).toBe(
      'Esta venta cubre 3 unidades y ya tiene 2: se puede crear 1 más',
    )
    expect(facts['afterMoreThanLeft']).toBe(2)
    expect(call('createWhenComplete').message).toBe(
      'Esta venta ya tiene sus 3 unidades',
    )
  })
})

describe('la cota sobrevive a la RPC (un INSERT directo con service_role)', () => {
  it('no pasa de N', () => {
    expect(call('serviceRoleInsertOverN')).toEqual({
      sqlstate: '23514',
      message: 'Esta venta cubre 3 unidades y ya tiene 3',
    })
  })

  it('dentro de N sí pasa; sin cotización no hay cota; sobre una cotización en la papelera no', () => {
    expect(call('serviceRoleInsertWithinN')).toEqual(OK)
    expect(call('serviceRoleInsertWithoutQuote')).toEqual(OK)
    expect(call('serviceRoleInsertOnTrashedQuote')).toEqual({
      sqlstate: '23514',
      message:
        'La cotización de esta venta está en la papelera: restaurala antes de crear unidades.',
    })
  })

  it('el trigger toma la cotización con FOR UPDATE: es lo que serializa a dos altas simultáneas (la prueba con dos sesiones, en e2e/china-unidades.spec.ts)', () => {
    const cap = sqlFunction('enforce_china_unit_quote_cap')
    expect(cap.securityDefiner).toBe(true)
    expect(cap.src).toMatch(
      /from public\.quotes q\s+where q\.id = new\.quote_id\s+for update/,
    )
    expect(cap.src).toMatch(/errcode = '23514'/)
    expect(sqlTrigger('trg_china_units_quote_cap')).toMatchObject({
      table: 'china_units',
      timing: 'BEFORE',
      events: ['INSERT'],
      execFunction: 'enforce_china_unit_quote_cap',
    })
  })

  it('create_china_units_from_quote y set_china_quote_units toman el MISMO candado sobre la cotización', () => {
    for (const name of [
      'create_china_units_from_quote',
      'set_china_quote_units',
    ]) {
      expect(sqlFunction(name).src, name).toMatch(
        /where q\.id = p_quote_id\s+for update/,
      )
    }
  })
})

describe('el piso: N no baja de las unidades creadas', () => {
  it('bajar N por debajo de las que hay se rechaza, también con service_role y también borrando la fila', () => {
    const message =
      'Ya hay 3 unidades de esta venta; borrá las que sobren antes de bajar la cantidad'
    for (const name of [
      'floorSetTwo',
      'floorSetOne',
      'floorServiceRoleDeleteRow',
      'floorServiceRoleLower',
    ]) {
      expect(call(name), name).toEqual({ sqlstate: '23514', message })
    }
    expect(facts['floorUnchanged']).toBe(3)
  })

  it('subirlo, o dejarlo igual, no se mira', () => {
    for (const name of [
      'floorSetSame',
      'floorSetUp',
      'floorServiceRoleRaise',
    ]) {
      expect(call(name), name).toEqual(OK)
    }
  })

  it('borrar una unidad devuelve su lugar a la venta; y tras borrar otra se puede bajar N a lo creado', () => {
    expect(facts['slotReturned']).toEqual({ createdAgain: 1, unitsOfQuote: 3 })
    expect(call('lowerToCreatedAfterDelete')).toEqual(OK)
    expect(call('createAfterLowering').message).toBe(
      'Esta venta ya tiene sus 2 unidades',
    )
  })

  it('el trigger es SECURITY DEFINER y se aparta sólo cuando la cotización ya no existe (la purga)', () => {
    const floor = sqlFunction('enforce_quote_units_floor')
    expect(floor.securityDefiner).toBe(true)
    expect(floor.src).toMatch(/if not found then/)
    expect(sqlTrigger('trg_china_quote_units_floor')).toMatchObject({
      table: 'china_quote_units',
      timing: 'BEFORE',
      events: ['DELETE', 'UPDATE'],
    })
    expect(
      sqlCheckConstraint('china_quote_units_units_count_check').definition,
    ).toMatch(/units_count >= 1/)
  })
})

describe('quién escribe N, y su auditoría', () => {
  it('sin china.unit.write da 42501: quien sólo lee y quien sólo mueve', () => {
    for (const name of ['setNoKeyReadOnly', 'setNoKeyAdvanceOnly']) {
      expect(call(name), name).toEqual({
        sqlstate: '42501',
        message:
          'No tenés permiso para anotar cuántas unidades cubre una venta China.',
      })
    }
  })

  it('quien tiene china.unit.write la escribe también en una cotización FINAL, sin ser admin ni dueño, y queda su auditoría con el valor anterior y el nuevo', () => {
    expect(call('setWriteKeyOnFinalQuote')).toEqual(OK)
    expect(facts['setByWriter']).toEqual({
      storedN: 3,
      audit: [1, 3, true],
    })
  })

  it('cada cambio deja una fila de auditoría; el mismo valor no escribe ni audita', () => {
    expect(call('setEligibleTwo')).toEqual(OK)
    expect(call('setSameValue')).toEqual(OK)
    expect(call('setEligibleThree')).toEqual(OK)
    expect(facts['setAudit']).toEqual({
      rows: 2,
      oldNew: [
        [1, 2],
        [2, 3],
      ],
      storedN: 3,
    })
  })

  it('cantidad inválida, nula o de una cotización inexistente se rechaza', () => {
    expect(call('setZero').sqlstate).toBe('23514')
    expect(call('setNull').sqlstate).toBe('23514')
    expect(call('setMissingQuote').sqlstate).toBe('23503')
  })

  it('una fila que dejó de cumplir queda INERTE: no crea, no sube, y se puede dejar en 1', () => {
    expect(call('inertCreate')).toEqual({
      sqlstate: '23514',
      message:
        'No se pueden crear unidades China: la cotización está invalidada.',
    })
    expect(call('inertRaise').sqlstate).toBe('23514')
    expect(call('inertLowerToOne')).toEqual(OK)
    expect(facts['inert']).toEqual({ unitsCreated: 0, storedAfterLowering: 1 })
  })
})

describe('el celular del cliente', () => {
  it('se copia sólo si quien crea la unidad puede verlo: el dueño no tiene acceso al lead (nada), quien sí lo tiene lo copia entero', () => {
    expect(facts['phone']).toEqual({
      createdByOwner: null,
      createdByWriterWithLeadAccess: '+59170000777',
      createdByWriterError: null,
    })
  })

  it('create_china_units_from_quote lo pide a get_lead_phone y lo descarta si vino enmascarado', () => {
    const { src } = sqlFunction('create_china_units_from_quote')
    expect(src).toMatch(/public\.get_lead_phone\(v_quote\.lead_id\)/)
    expect(src).toMatch(/is distinct from v_lead\.primary_phone/)
  })
})

// ── Borrar ───────────────────────────────────────────────────────────────────

describe('borrar una unidad', () => {
  it('sin china.unit.write da 42501; una que no existe, 23503', () => {
    expect(call('deleteNoKeyReadOnly').sqlstate).toBe('42501')
    expect(call('deleteNoKeyAdvanceOnly').sqlstate).toBe('42501')
    expect(call('deleteMissing').sqlstate).toBe('23503')
  })

  it('una unidad que ya se movió no se borra, y dice cuántos movimientos tiene', () => {
    expect(call('deleteMovedOnce')).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar la unidad «Sonda C2 Modelo 2025»: ya se movió de fase (1 movimiento). Seguí su flujo hasta una fase final.',
    })
  })

  it('una que no se movió se borra con su transporte e historial, y deja su auditoría', () => {
    expect(call('deleteOk')).toEqual(OK)
    expect(facts['deleted']).toEqual({
      unitGone: true,
      historyGone: 0,
      transportGone: 0,
      audit: 1,
      auditName: 'Sonda C2 Modelo 2025',
    })
  })
})

describe('borrar una fase con unidades (delete_china_unit_state)', () => {
  it('cuenta las unidades paradas en ella, antes que la regla de la inicial', () => {
    expect(call('deleteStateWithUnits')).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda C2 destino»: 6 unidad(es) están en esta fase ahora mismo.',
    })
    expect(call('deleteStateInitialWithUnits').message).toMatch(
      /^No se puede borrar «Sonda C2 inicial»: \d+ unidad\(es\) están en esta fase ahora mismo\.$/,
    )
  })

  it('cuenta las unidades que la tienen en su historial', () => {
    expect(call('deleteStateWithHistoryOnly')).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda C2 de paso»: 1 unidad(es) la tienen en su historial.',
    })
  })

  it('una fase sin unidades se borra', () => {
    expect(call('deleteStateLoose')).toEqual(OK)
  })
})

// ── El catálogo y las esperas ────────────────────────────────────────────────

describe('el catálogo unit.* y su evaluador', () => {
  it('el catálogo de la base es CHINA_FLOW_FIELDS', () => {
    expect(facts['catalog']).toEqual(
      CHINA_FLOW_FIELDS.map((f) => [f.fieldKey, f.label]),
    )
  })

  it('cada clave tiene su rama en el evaluador: cargada en una unidad completa, no cargada en una pelada', () => {
    expect(facts['fieldBranches']).toEqual(
      CHINA_FLOW_FIELDS.map((f) => ({
        key: f.fieldKey,
        setOnFull: true,
        setOnBare: false,
      })),
    )
    const { src } = sqlFunction('_china_unit_field_is_set')
    for (const f of CHINA_FLOW_FIELDS) {
      expect(src, f.fieldKey).toContain(`WHEN '${f.fieldKey}'`)
    }
  })

  it('una clave desconocida, de otro flujo o de una unidad que no existe da false; una empresa borrada deja el dato sin cargar', () => {
    expect(facts['fieldEdge']).toEqual({
      unknownKey: false,
      foreignPrefix: false,
      missingUnit: false,
      beforeCompanyDeleted: true,
      afterCompanyDeleted: false,
    })
  })

  it('el evaluador y la cuenta de esperas son INVOKER / DEFINER sin EXECUTE para authenticated: no son un oráculo', () => {
    expect(sqlFunction('_china_unit_field_is_set').securityDefiner).toBe(false)
    expect(sqlFunction('_china_unit_parts_wait_facts').securityDefiner).toBe(
      true,
    )
    const { helperExecute } = facts
    for (const name of ['evaluator', 'catalog', 'facts', 'blocker']) {
      expect(helperExecute[name].sqlstate, name).toBe('42501')
    }
    expect(helperExecute.wait.sqlstate).toBe('42501')
  })
})

describe('las esperas', () => {
  it('HOY ninguna aplica: no hay proyecto que vincule una unidad (C6), así que se cumplen sin mirar nada y el lector no devuelve fila', () => {
    expect(call('waitDoesNotApplyToday')).toEqual(OK)
    expect(facts['waitsToday']).toEqual({
      rowsForOwner: 0,
      factsToday: [false, 0, 0, 0, 0],
    })
  })

  it('con la cuenta de C6 (reemplazada dentro de la sonda): una pendiente frena con SÓLO números; ninguna pendiente, o que no aplica, deja pasar', () => {
    const waiting =
      'Repuestos en «Sonda C2 Instalado» (llegaron 1 de 3; 1 terminó sin llegar)'
    expect(call('waitBlocks')).toEqual({
      sqlstate: 'P0001',
      message: `Faltan esperas obligatorias para "Sonda C2 espera repuestos": ${waiting}`,
    })
    expect(call('waitMetWithEnded')).toEqual(OK)
    expect(call('waitMetAllArrived')).toEqual(OK)
    expect(call('waitNotApplicable')).toEqual(OK)
    expect(call('waitOneOfOneSingular').message).toBe(
      'Faltan esperas obligatorias para "Sonda C2 espera repuestos": Repuestos en «Sonda C2 Instalado» (llegaron 0 de 1)',
    )
  })

  it('una espera que sólo avisa no frena', () => {
    expect(call('waitOnlyWarns')).toEqual(OK)
  })

  it('junto a un dato, el mensaje es el de E2: datos y después esperas; con el dato cargado, sólo la espera', () => {
    const waiting =
      'Repuestos en «Sonda C2 Instalado» (llegaron 1 de 3; 1 terminó sin llegar)'
    expect(call('waitAndFieldBlock').message).toBe(
      `Faltan datos obligatorios para "Sonda C2 pide naviera y espera": Naviera. Faltan esperas obligatorias: ${waiting}`,
    )
    expect(call('waitBlocksWithFieldSet').message).toBe(
      `Faltan esperas obligatorias para "Sonda C2 pide naviera y espera": ${waiting}`,
    )
  })

  it('el lote la evalúa igual', () => {
    expect(facts['waitBatch']).toEqual([
      {
        unit: 'ubare',
        ok: false,
        errorCode: 'P0001',
        reason:
          'Faltan esperas obligatorias para "Sonda C2 espera repuestos": Repuestos en «Sonda C2 Instalado» (llegaron 0 de 1)',
      },
    ])
  })

  it('china_unit_waits: tres esperas con sus números para quien tiene china.unit.read; nada sin la clave ni con una lista nula; acotada a los ids', () => {
    const row = (blocking: boolean) => [
      'Sonda C2 Instalado',
      blocking,
      3,
      1,
      1,
      1,
      'Repuestos en «Sonda C2 Instalado» (llegaron 1 de 3; 1 terminó sin llegar)',
    ]
    expect(facts['waitReaders']).toEqual({
      owner: [row(true), row(true), row(false)],
      ownerRows: 3,
      withoutKeyRows: 0,
      twoUnitsRows: 6,
      nullListRows: 0,
    })
    const waits = sqlFunction('china_unit_waits')
    expect(waits.securityDefiner).toBe(true)
    expect(waits.src).toMatch(/ANY \(COALESCE\(p_unit_ids/)
    expect(waits.src).toMatch(new RegExp(`has_permission\\('${KEY_READ}'\\)`))
  })

  it('lo que decide si una espera aplica es UNA función, la que C6 reemplaza', () => {
    for (const name of ['change_china_unit_state', 'china_unit_waits']) {
      expect(sqlFunction(name).src, name).toMatch(
        /public\._china_unit_parts_wait_facts\(/,
      )
    }
  })
})

// ── La papelera ──────────────────────────────────────────────────────────────

describe('la papelera no esconde las unidades', () => {
  it('mandar el modelo (con su cotización) a la papelera: las unidades siguen a la vista, con su venta, y la cantidad también', () => {
    expect(facts['trashModel']).toEqual({
      modelTrashed: true,
      quoteTrashedWithIt: true,
      unitsVisibleToOwner: 2,
      unitsKeepQuote: 2,
      quoteUnitsRowVisibleToOwner: 1,
    })
    expect(facts['trashQuote']).toEqual({
      quoteTrashed: true,
      unitsVisibleToOwner: 2,
      quoteUnitsRowBeforePurge: 1,
    })
  })

  it('purgar la cotización borra su fila de china_quote_units y deja las unidades con su foto y su cliente', () => {
    expect(facts['purgeQuote']).toEqual({
      quoteGone: true,
      modelGone: true,
      quoteUnitsRowAfterPurge: 0,
      unitsLeft: 2,
      unitsWithoutQuote: 2,
      unitsWithoutModel: 2,
      unitsKeepPhoto: 2,
      unitsVisibleToOwner: 2,
    })
  })

  it('las tres FK hacia una raíz están clasificadas «queda»', () => {
    const fks = trashForeignKeys()
    for (const key of [
      'china_units.quote_id',
      'china_units.catalog_vehicle_id',
      'china_quote_units.quote_id',
    ]) {
      expect(fks[key], key).toBeDefined()
    }
    expect(fks['china_units.quote_id']?.onDelete).toBe('SET NULL')
    expect(fks['china_units.catalog_vehicle_id']?.onDelete).toBe('SET NULL')
    expect(fks['china_quote_units.quote_id']?.onDelete).toBe('CASCADE')
  })

  it('las cuatro funciones DEFINER que leen la papelera están clasificadas: tres la filtran y el piso la tiene que ver', () => {
    const readers = trashReaders()
    for (const name of [
      'set_china_quote_units',
      'create_china_units_from_quote',
      'enforce_china_unit_quote_cap',
    ]) {
      expect(readers[`public.${name}`]?.mentionsDeletedAt, name).toBe(true)
    }
    expect(readers['public.enforce_quote_units_floor']).toBeDefined()
  })
})

// ── Las claves ───────────────────────────────────────────────────────────────

describe('las tres claves', () => {
  it('nacen en el módulo china, con su punto de enforcement escrito', () => {
    const keys = facts['keys'] as {
      key: string
      module: string
      enforcedAt: string
    }[]
    expect(keys.map((k) => [k.key, k.module])).toEqual([
      [KEY_ADVANCE, 'china'],
      [KEY_READ, 'china'],
      [KEY_WRITE, 'china'],
    ])
    const by = Object.fromEntries(keys.map((k) => [k.key, k.enforcedAt]))
    expect(by[KEY_READ]).toContain('rls:china_units(select)')
    expect(by[KEY_READ]).toContain('fn:china_unit_waits')
    expect(by[KEY_WRITE]).toContain('fn:create_china_units_from_quote')
    expect(by[KEY_WRITE]).toContain('fn:set_china_quote_units')
    expect(by[KEY_WRITE]).toContain('fn:delete_china_unit')
    expect(by[KEY_WRITE]).toContain('fn:flow_transport_options')
    expect(by[KEY_ADVANCE]).toContain('fn:change_china_unit_state')
    expect(by[KEY_ADVANCE]).toContain('fn:change_china_units_state')
    for (const k of keys) {
      expect(k.enforcedAt).not.toMatch(/pendiente/)
    }
  })

  it('las tienen el dueño y el admin y ningún otro rol de sistema (decisión #5 de §14)', () => {
    expect(facts['holders']).toEqual({
      [KEY_ADVANCE]: ['admin', 'owner'],
      [KEY_READ]: ['admin', 'owner'],
      [KEY_WRITE]: ['admin', 'owner'],
    })
  })

  it('flow_transport_options(china) se abre con china.unit.write: quien sólo lee no, quien escribe sí', () => {
    const { transportOptions } = facts
    expect(transportOptions.owner).toEqual({
      keys: [
        'carriers',
        'destinationPorts',
        'hasMarkedCategory',
        'originPorts',
      ],
    })
    expect(transportOptions.readOnly).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para editar el transporte del flujo de China.',
    })
    expect(transportOptions.writeOnly).toEqual(OK)
  })
})

// ── Cada RPC: candados, clave y forma ────────────────────────────────────────

const RPC_KEYS: [string, string][] = [
  ['set_china_quote_units', KEY_WRITE],
  ['create_china_units_from_quote', KEY_WRITE],
  ['delete_china_unit', KEY_WRITE],
  ['change_china_unit_state', KEY_ADVANCE],
  ['change_china_units_state', KEY_ADVANCE],
]

describe.each(RPC_KEYS)('SQL: %s', (name, key) => {
  const fn = sqlFunction(name)

  it('pide los candados de sesión y después SU clave, con 42501, y ninguna otra de China', () => {
    const permission = fn.src.indexOf('has_permission')
    expect(fn.src.indexOf('assert_authenticated')).toBeGreaterThanOrEqual(0)
    expect(fn.src.indexOf('assert_authenticated')).toBeLessThan(permission)
    expect(fn.src.indexOf('assert_not_blocked')).toBeLessThan(permission)
    expect(fn.src).toContain(`has_permission('${key}')`)
    expect(fn.src).toMatch(/errcode = '42501'/)
    for (const other of [
      KEY_READ,
      KEY_WRITE,
      KEY_ADVANCE,
      'flows.china.write',
    ].filter((k) => k !== key)) {
      expect(fn.src, other).not.toContain(other)
    }
  })

  it('es SECURITY DEFINER con search_path fijo', () => {
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
  })
})

describe('delete_china_unit_state sigue en pie: gate, FOR UPDATE y las dos cuentas nuevas', () => {
  const { src, securityDefiner } = sqlFunction('delete_china_unit_state')

  it('conserva su clave y su candado, y suma unidades en la fase e historial antes de la regla de la inicial', () => {
    expect(securityDefiner).toBe(true)
    expect(src).toContain("has_permission('flows.china.write')")
    expect(src).toMatch(
      /from public\.china_unit_states where id = p_id for update/,
    )
    const units = src.indexOf('from public.china_units where current_state_id')
    const history = src.indexOf('from public.china_unit_state_history')
    const initial = src.indexOf('if v_old.is_initial')
    expect(units).toBeGreaterThan(0)
    expect(units).toBeLessThan(history)
    expect(history).toBeLessThan(initial)
  })
})
