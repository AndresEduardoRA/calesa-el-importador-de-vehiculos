import { describe, expect, it } from 'vitest'
import {
  buildFlowChecks,
  buildFlowModel,
  FLOW_STRUCTURE,
  type BuildFlowModelInput,
  type FlowKind,
  type FlowRequirementRow,
} from '@/features/configuracion/lib/flow-model'
import type { VehicleState } from '@/types/database'

/**
 * H9: la marca de fase «Se puede asignar contenedor» (`allows_container_assignment`) y el aviso de
 * «Revisar» cuando una fase pide el contenedor para entrar y ninguna fase del camino hasta ella
 * deja asignarlo.
 */

const KEY = 'contenedor-inalcanzable'

function makeState(over: Partial<VehicleState> & { id: string }): VehicleState {
  return {
    name: over.id,
    color: '#6b7280',
    description: null,
    is_initial: false,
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
    ...over,
  }
}

function t(id: string, from: string, to: string) {
  return {
    id,
    from_state_id: from,
    to_state_id: to,
    allowed_roles: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
  }
}

/** Un requisito de dato; por defecto, el contenedor de USA, bloqueante. */
function field(
  id: string,
  stateId: string,
  over: Partial<FlowRequirementRow> = {},
): FlowRequirementRow {
  return {
    id,
    state_id: stateId,
    kind: 'field',
    document_type_id: null,
    field_key: 'transport.container_number',
    is_blocking: true,
    notes: null,
    min_files: 1,
    max_files: null,
    allowed_mime_types: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: null,
    wait_part_state_id: null,
    ...over,
  }
}

function build(over: Partial<BuildFlowModelInput> = {}) {
  return buildFlowModel({
    states: [],
    transitions: [],
    requirements: [],
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    durations: [],
    staleDefaultDays: 15,
    ...over,
  })
}

const check = (model: ReturnType<typeof build>) =>
  model.checks.find((c) => c.key === KEY)

/** a (inicial) → b → c → d, y d pide el contenedor. */
function chain4(allows: Partial<Record<'a' | 'b' | 'c' | 'd', boolean>> = {}) {
  return build({
    states: (['a', 'b', 'c', 'd'] as const).map((id, i) =>
      makeState({
        id,
        name: id.toUpperCase(),
        sort_order: (i + 1) * 10,
        is_initial: id === 'a',
        allows_container_assignment: allows[id] ?? true,
      }),
    ),
    transitions: [t('t1', 'a', 'b'), t('t2', 'b', 'c'), t('t3', 'c', 'd')],
    requirements: [field('r1', 'd')],
  })
}

describe('H9 · «Revisar»: el contenedor que ninguna fase del camino deja asignar', () => {
  it('con la marca encendida en una fase previa no avisa', () => {
    expect(check(chain4({ a: false, b: true, c: false, d: false }))).toBe(
      undefined,
    )
  })

  it('con todas las del camino apagadas avisa, con rojo, y nombra la fase y lo que pide', () => {
    const c = check(chain4({ a: false, b: false, c: false, d: false }))
    expect(c?.tone).toBe('rust')
    expect(c?.label).toContain('«D» pide «Contenedor» para entrar')
    expect(c?.label).toContain('Se puede asignar contenedor')
  })

  it('la fase que lo pide encendida pero ninguna anterior encendida avisa', () => {
    expect(
      check(chain4({ a: false, b: false, c: false, d: true })),
    ).toBeDefined()
  })

  it('la que lo pide no se cuenta a sí misma aunque esté en un ciclo que vuelve a ella', () => {
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
        }),
        makeState({ id: 'p', name: 'P', sort_order: 10 }),
      ],
      transitions: [t('t1', 'a', 'p'), t('t2', 'p', 'p')],
      requirements: [field('r1', 'p')],
    })
    expect(check(model)).toBeDefined()
  })

  it('una fase inicial encendida alcanza', () => {
    expect(
      check(chain4({ a: true, b: false, c: false, d: false })),
    ).toBeUndefined()
  })

  it('un camino alternativo por una fase encendida no avisa', () => {
    // a → b → d (todas apagadas) y a → x → d con x encendida: basta con un camino bueno.
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'b',
          allows_container_assignment: false,
          sort_order: 20,
        }),
        makeState({
          id: 'x',
          allows_container_assignment: true,
          sort_order: 30,
        }),
        makeState({
          id: 'd',
          name: 'D',
          allows_container_assignment: false,
          sort_order: 40,
        }),
      ],
      transitions: [
        t('t1', 'a', 'b'),
        t('t2', 'b', 'd'),
        t('t3', 'a', 'x'),
        t('t4', 'x', 'd'),
      ],
      requirements: [field('r1', 'd')],
    })
    expect(check(model)).toBeUndefined()
  })

  it('una fase encendida que NO lleva a la que lo pide no sirve', () => {
    // a → b → d; a → x (sin salida, encendida): x no es un camino hacia d.
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'b',
          allows_container_assignment: false,
          sort_order: 20,
        }),
        makeState({
          id: 'x',
          allows_container_assignment: true,
          sort_order: 30,
        }),
        makeState({ id: 'd', name: 'D', sort_order: 40 }),
      ],
      transitions: [t('t1', 'a', 'b'), t('t2', 'b', 'd'), t('t3', 'a', 'x')],
      requirements: [field('r1', 'd')],
    })
    expect(check(model)).toBeDefined()
  })

  it('una fase encendida que sólo se alcanza pasando por la que lo pide no sirve', () => {
    // a → p → q → p: q está encendida pero sólo se llega a ella a través de p.
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'p',
          name: 'P',
          allows_container_assignment: false,
          sort_order: 20,
        }),
        makeState({
          id: 'q',
          allows_container_assignment: true,
          sort_order: 30,
        }),
      ],
      transitions: [t('t1', 'a', 'p'), t('t2', 'p', 'q'), t('t3', 'q', 'p')],
      requirements: [field('r1', 'p')],
    })
    expect(check(model)).toBeDefined()
  })

  it('un requisito que sólo avisa (is_blocking = false) no avisa', () => {
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'b',
          allows_container_assignment: false,
          sort_order: 20,
        }),
      ],
      transitions: [t('t1', 'a', 'b')],
      requirements: [field('r1', 'b', { is_blocking: false })],
    })
    expect(check(model)).toBeUndefined()
  })

  it('un requisito de otro dato (o de un documento) no cuenta', () => {
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'b',
          allows_container_assignment: false,
          sort_order: 20,
        }),
      ],
      transitions: [t('t1', 'a', 'b')],
      requirements: [
        field('r1', 'b', { field_key: 'transport.carrier_company_id' }),
      ],
    })
    expect(check(model)).toBeUndefined()
  })

  it('una fase jubilada no cuenta: ni como camino bueno ni como la que lo pide', () => {
    // a (apagada) → viejo (encendida, jubilada) → d: el camino por la jubilada no existe.
    const conJubilada = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'viejo',
          is_active: false,
          allows_container_assignment: true,
          sort_order: 20,
        }),
        makeState({
          id: 'd',
          name: 'D',
          allows_container_assignment: false,
          sort_order: 30,
        }),
      ],
      transitions: [t('t1', 'a', 'viejo'), t('t2', 'viejo', 'd')],
      requirements: [field('r1', 'd')],
    })
    expect(check(conJubilada)).toBeDefined()

    // Y una jubilada que lo pide no avisa: nadie nuevo llega a ella.
    const jubiladaPide = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'viejo',
          is_active: false,
          allows_container_assignment: false,
          sort_order: 20,
        }),
      ],
      transitions: [t('t1', 'a', 'viejo')],
      requirements: [field('r1', 'viejo')],
    })
    expect(check(jubiladaPide)).toBeUndefined()
  })

  it('una fase inicial que lo pide no avisa: nadie «entra» a una inicial por la RPC', () => {
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
        }),
      ],
      requirements: [field('r1', 'a')],
    })
    expect(check(model)).toBeUndefined()
  })

  it('una salida (fase final activa) que lo pide también cuenta', () => {
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'fin',
          name: 'Entregado',
          is_final: true,
          sort_order: 20,
        }),
      ],
      transitions: [t('t1', 'a', 'fin')],
      requirements: [field('r1', 'fin')],
    })
    expect(check(model)?.label).toContain('«Entregado» pide')
  })

  it('una sola entrada cuenta cuántas fases cuando son varias y no nombra ninguna', () => {
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'b',
          name: 'B',
          allows_container_assignment: false,
          sort_order: 20,
        }),
        makeState({
          id: 'c',
          name: 'C',
          allows_container_assignment: false,
          sort_order: 30,
        }),
      ],
      transitions: [t('t1', 'a', 'b'), t('t2', 'b', 'c')],
      requirements: [field('r1', 'b'), field('r2', 'c')],
    })
    expect(model.checks.filter((c) => c.key === KEY)).toHaveLength(1)
    const c = check(model)
    expect(c?.label).toContain('2 fases piden «Contenedor» para entrar')
    expect(c?.label).not.toContain('«B»')
  })

  it('en USA la referencia de embarque cuenta como el contenedor, porque la misma marca la gobierna', () => {
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'b',
          name: 'B',
          allows_container_assignment: false,
          sort_order: 20,
        }),
      ],
      transitions: [t('t1', 'a', 'b')],
      requirements: [
        field('r1', 'b', { field_key: 'transport.booking_reference' }),
      ],
    })
    expect(check(model)?.label).toContain('«Booking / BL»')
  })

  // Desde el paso de Embarques la misma marca gobierna también la referencia de China (decisión del
  // dueño posterior a H9), así que un requisito de referencia es tan inalcanzable como el contenedor.
  it('en China cuentan el contenedor y la referencia de la unidad, porque la misma marca los gobierna', () => {
    const states = [
      makeState({
        id: 'a',
        is_initial: true,
        allows_container_assignment: false,
        sort_order: 10,
      }),
      makeState({
        id: 'b',
        allows_container_assignment: false,
        sort_order: 20,
      }),
    ]
    const transitions = [t('t1', 'a', 'b')]
    const base = { kind: 'china' as const, states, transitions }

    expect(
      check(
        build({
          ...base,
          requirements: [
            field('r1', 'b', { field_key: 'unit.container_number' }),
          ],
        }),
      ),
    ).toBeDefined()
    expect(
      check(
        build({
          ...base,
          requirements: [
            field('r1', 'b', { field_key: 'unit.booking_reference' }),
          ],
        }),
      ),
    ).toBeDefined()
    // La clave de USA no es una clave de China.
    expect(
      check(build({ ...base, requirements: [field('r1', 'b')] })),
    ).toBeUndefined()
  })

  it('en Repuestos cuenta item.container_number', () => {
    const model = build({
      kind: 'parts',
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'b',
          allows_container_assignment: false,
          sort_order: 20,
        }),
      ],
      transitions: [t('t1', 'a', 'b')],
      requirements: [field('r1', 'b', { field_key: 'item.container_number' })],
    })
    expect(check(model)).toBeDefined()
  })

  it('las claves que cuenta cada flujo son datos que ese flujo de verdad ofrece', () => {
    for (const kind of ['usa', 'china', 'parts'] as FlowKind[]) {
      const offered = FLOW_STRUCTURE[kind].requirementFields.map(
        (f) => f.fieldKey,
      )
      for (const key of FLOW_STRUCTURE[kind].containerAssignment.fieldKeys) {
        expect(offered).toContain(key)
      }
    }
  })
})

describe('H9 · «Revisar»: lo de siempre no cambia', () => {
  it('con la marca encendida en todas (el valor inicial) la franja es la de siempre, sin el aviso', () => {
    const model = chain4()
    expect(model.checks.map((c) => c.key)).toEqual([
      'sin-salida',
      'umbral',
      'sin-requisito',
    ])
  })

  it('el aviso no altera ni el orden ni el contenido de los demás: sólo se agrega al final', () => {
    const apagadas = chain4({ a: false, b: false, c: false, d: false })
    const encendidas = chain4()
    expect(apagadas.checks.slice(0, -1)).toEqual(encendidas.checks)
    expect(apagadas.checks.at(-1)?.key).toBe(KEY)
  })

  it('buildFlowChecks sin el quinto argumento recorre sólo la cadena que recibe', () => {
    const model = chain4({ a: false, b: false, c: false, d: false })
    // Sólo la cadena (activas no finales), como antes de H9: no hay fase final que cortar acá.
    const keys = buildFlowChecks(model.chain, 'usa').map((c) => c.key)
    expect(keys).toContain(KEY)
    // Con la inicial encendida alcanza, también por la vía corta.
    const on = chain4({ a: true, b: false, c: false, d: false })
    expect(buildFlowChecks(on.chain, 'usa').map((c) => c.key)).not.toContain(
      KEY,
    )
  })

  it('el grafo se recorre entero aunque la fase buena sea una salida activa: «allStates» manda', () => {
    // a (apagada) → fin (final, encendida) → p: sólo con TODAS las fases se ve que el camino existe.
    const model = build({
      states: [
        makeState({
          id: 'a',
          is_initial: true,
          allows_container_assignment: false,
          sort_order: 10,
        }),
        makeState({
          id: 'fin',
          is_final: true,
          allows_container_assignment: true,
          sort_order: 20,
        }),
        makeState({
          id: 'p',
          name: 'P',
          allows_container_assignment: false,
          sort_order: 30,
        }),
      ],
      transitions: [t('t1', 'a', 'fin'), t('t2', 'fin', 'p')],
      requirements: [field('r1', 'p')],
    })
    expect(check(model)).toBeUndefined()
  })
})
