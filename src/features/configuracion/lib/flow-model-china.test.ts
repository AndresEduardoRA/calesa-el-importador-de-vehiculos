import { describe, expect, it } from 'vitest'
import {
  buildFlowModel,
  distinctFlows,
  findCrossedWaits,
  flowsLabel,
  requirementName,
  stateDeletionBlockers,
  stateRefFlow,
  type BuildFlowModelInput,
  type FlowRequirementRow,
  type FlowStateRef,
  type IncomingWaitRow,
} from '@/features/configuracion/lib/flow-model'
import type { VehicleState } from '@/types/database'

/**
 * C6 (docs/flujos-por-origen.md §3.2, §3.5, §3.7): China entra a las conexiones. Las esperas
 * entre China y Repuestos en los dos sentidos, la fase de llegada de cada flujo de vehículos,
 * las esperas cruzadas con una fase de China y —lo que no se puede romper— que con **un solo**
 * «otro flujo» (USA↔Repuestos, China→Repuestos) todo sale como antes de C6.
 */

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
    is_logistics_phase: false,
    is_public_listing: false,
    stale_after_days: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...over,
  }
}

function makeRow(
  over: Partial<FlowRequirementRow> & { id: string; state_id: string },
): FlowRequirementRow {
  return {
    kind: 'wait',
    document_type_id: null,
    field_key: null,
    is_blocking: false,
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

/** Una fila `project.vehicle_arrived` («Llegó el vehículo»): un dato de Repuestos, no una FK. */
function arrivalField(id: string, stateId: string, isBlocking = true) {
  return makeRow({
    id,
    state_id: stateId,
    kind: 'field',
    field_key: 'project.vehicle_arrived',
    is_blocking: isBlocking,
  })
}

const ref = (
  id: string,
  name: string,
  sortOrder: number,
  over: Partial<FlowStateRef> = {},
): FlowStateRef => ({
  id,
  name,
  isActive: true,
  isFinal: false,
  sortOrder,
  countsAsArrival: false,
  ...over,
})

function build(over: Partial<BuildFlowModelInput>) {
  return buildFlowModel({
    states: [],
    transitions: [],
    requirements: [],
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    durations: [],
    staleDefaultDays: 0,
    ...over,
  })
}

// ── Las fases ────────────────────────────────────────────────────────────────

const CHINA = [
  makeState({
    id: 'c-pagado',
    name: 'Pagado',
    sort_order: 10,
    is_initial: true,
  }),
  makeState({ id: 'c-fabrica', name: 'En fábrica', sort_order: 20 }),
  makeState({ id: 'c-embarcada', name: 'Embarcada', sort_order: 30 }),
  makeState({ id: 'c-entregada', name: 'Entregada', sort_order: 40 }),
]
const PARTS = [
  makeState({
    id: 'p-pedido',
    name: 'Pedido',
    sort_order: 10,
    is_initial: true,
  }),
  makeState({ id: 'p-instalado', name: 'Instalado', sort_order: 20 }),
  makeState({ id: 'p-listo', name: 'Listo', sort_order: 30 }),
]

const partRefs = [
  ref('p-pedido', 'Pedido', 10),
  ref('p-instalado', 'Instalado', 20),
  ref('p-listo', 'Listo', 30),
]
const usaRefs = (arrivalId: string | null = null) => [
  ref('v-subasta', 'Subasta', 10, { flow: 'usa' }),
  ref('v-patio', 'En patio', 20, {
    flow: 'usa',
    countsAsArrival: arrivalId === 'v-patio',
  }),
]
const chinaRefs = (arrivalId: string | null = null) => [
  ref('c-pagado', 'Pagado', 10, { flow: 'china' }),
  ref('c-embarcada', 'Embarcada', 30, {
    flow: 'china',
    countsAsArrival: arrivalId === 'c-embarcada',
  }),
  ref('c-entregada', 'Entregada', 40, {
    flow: 'china',
    countsAsArrival: arrivalId === 'c-entregada',
  }),
]

describe('los flujos de una frase', () => {
  it('se listan en el orden de las pestañas y sin repetir', () => {
    expect(distinctFlows(['parts', 'china', 'usa', 'china'])).toEqual([
      'usa',
      'china',
      'parts',
    ])
    expect(flowsLabel(['china', 'usa'])).toBe('USA y China')
    expect(flowsLabel(['parts'])).toBe('Repuestos')
  })

  it('una fase sin flujo propio es del `otherKind`', () => {
    expect(stateRefFlow(ref('x', 'X', 1), 'usa')).toBe('usa')
    expect(stateRefFlow(ref('x', 'X', 1, { flow: 'china' }), 'usa')).toBe(
      'china',
    )
  })
})

describe('la fase de llegada de China', () => {
  const states = CHINA

  it('China tiene fase de llegada: se lee de la fase marcada', () => {
    const model = build({
      kind: 'china',
      states: [
        CHINA[0]!,
        CHINA[1]!,
        makeState({ ...CHINA[2]!, counts_as_parts_arrival: true }),
        CHINA[3]!,
      ],
      connections: {
        otherKind: 'parts',
        otherStates: partRefs,
        incomingWaits: [],
      },
    })
    expect(model.connections.arrivalState?.state.id).toBe('c-embarcada')
  })

  it('sin ninguna marcada no hay fase de llegada', () => {
    const model = build({
      kind: 'china',
      states,
      connections: {
        otherKind: 'parts',
        otherStates: partRefs,
        incomingWaits: [],
      },
    })
    expect(model.connections.arrivalState).toBeNull()
  })

  it('«Llegó el vehículo» de Repuestos cuelga de la fase de llegada de China, sin impedir borrarla', () => {
    const model = build({
      kind: 'china',
      states: [
        CHINA[0]!,
        CHINA[1]!,
        makeState({ ...CHINA[2]!, counts_as_parts_arrival: true }),
        CHINA[3]!,
      ],
      connections: {
        otherKind: 'parts',
        otherStates: partRefs,
        incomingWaits: [
          { id: 'x1', stateId: 'p-listo', isBlocking: true, waitStateId: null },
        ],
      },
    })
    expect(model.connections.awaitedBy).toEqual([
      expect.objectContaining({
        viaArrival: true,
        stateFlow: 'parts',
        waitFlow: 'china',
        waitStateId: 'c-embarcada',
        waitStateName: 'Embarcada',
      }),
    ])
    expect(model.byId.get('c-embarcada')?.awaitedBy).toEqual([])
    expect(
      stateDeletionBlockers(model.byId.get('c-embarcada')!, 'china').map(
        (b) => b.key,
      ),
    ).not.toContain('awaited')
  })

  it('sin la fase de llegada marcada, «Llegó el vehículo» no tiene a qué fase de China colgar', () => {
    const model = build({
      kind: 'china',
      states,
      connections: {
        otherKind: 'parts',
        otherStates: partRefs,
        incomingWaits: [
          { id: 'x1', stateId: 'p-listo', isBlocking: true, waitStateId: null },
        ],
      },
    })
    expect(model.connections.awaitedBy).toEqual([])
  })
})

describe('las esperas entre China y Repuestos, en los dos sentidos', () => {
  it('una fase de Repuestos que espera a una de China se nombra «Espera a «X» de China»', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [
        makeRow({
          id: 'w1',
          state_id: 'p-instalado',
          wait_china_state_id: 'c-embarcada',
          is_blocking: true,
        }),
      ],
      connections: {
        otherKind: 'usa',
        otherStates: [...usaRefs(), ...chinaRefs()],
        incomingWaits: [],
      },
    })
    const req = model.byId.get('p-instalado')?.requirements[0]
    expect(req?.wait).toEqual({
      flow: 'china',
      stateId: 'c-embarcada',
      stateName: 'Embarcada',
      retired: false,
    })
    expect(requirementName(req!)).toBe('Espera a «Embarcada» de China')
    expect(model.connections.waits).toEqual([
      expect.objectContaining({
        requirementId: 'w1',
        stateFlow: 'parts',
        stateName: 'Instalado',
        waitFlow: 'china',
        waitStateId: 'c-embarcada',
        waitSortOrder: 30,
        isBlocking: true,
        viaArrival: false,
      }),
    ])
  })

  it('una espera a una fase de China que no se puede nombrar se muestra con su id, no se esconde', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [
        makeRow({
          id: 'w1',
          state_id: 'p-instalado',
          wait_china_state_id: 'fantasma',
        }),
      ],
    })
    expect(
      requirementName(model.byId.get('p-instalado')!.requirements[0]!),
    ).toBe('Espera a «fantasma» de China')
  })

  it('una espera a una fase jubilada de China se marca', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [
        makeRow({
          id: 'w1',
          state_id: 'p-instalado',
          wait_china_state_id: 'c-embarcada',
          is_blocking: true,
        }),
      ],
      connections: {
        otherKind: 'usa',
        otherStates: [
          ...usaRefs(),
          ref('c-embarcada', 'Embarcada', 30, {
            flow: 'china',
            isActive: false,
          }),
        ],
        incomingWaits: [],
      },
    })
    expect(model.connections.waits[0]?.waitRetired).toBe(true)
    expect(model.checks.find((c) => c.key === 'espera-jubilada')?.label).toBe(
      '«Instalado» espera a «Embarcada» de China, que está jubilada',
    )
  })

  it('la pestaña China: las esperas de Repuestos hacia sus fases cuelgan de ellas y la protegen del borrado', () => {
    const incomingWaits: IncomingWaitRow[] = [
      {
        id: 'x1',
        stateId: 'p-pedido',
        isBlocking: true,
        waitStateId: 'c-fabrica',
      },
      {
        id: 'x2',
        stateId: 'p-listo',
        isBlocking: false,
        waitStateId: 'c-fabrica',
      },
      {
        id: 'x3',
        stateId: 'p-listo',
        isBlocking: true,
        waitStateId: 'c-entregada',
      },
    ]
    const model = build({
      kind: 'china',
      states: CHINA,
      connections: { otherKind: 'parts', otherStates: partRefs, incomingWaits },
    })
    const fabrica = model.byId.get('c-fabrica')!
    expect(fabrica.awaitedBy.map((w) => w.stateName)).toEqual([
      'Pedido',
      'Listo',
    ])
    expect(fabrica.awaitedBy.every((w) => w.stateFlow === 'parts')).toBe(true)
    expect(model.byId.get('c-pagado')!.awaitedBy).toEqual([])
    expect(model.connections.awaitedBy).toHaveLength(3)
    expect(
      stateDeletionBlockers(fabrica, 'china').find((b) => b.key === 'awaited')
        ?.label,
    ).toBe(
      'La esperan 2 fases de Repuestos («Pedido», «Listo»): hay que quitar esas esperas en la pestaña de ese flujo.',
    )
  })

  it('la pestaña China: las esperas de sus fases a Repuestos (columna wait_part_state_id) entran a «Este flujo espera a…»', () => {
    const model = build({
      kind: 'china',
      states: CHINA,
      requirements: [
        makeRow({
          id: 'w1',
          state_id: 'c-embarcada',
          wait_part_state_id: 'p-instalado',
          is_blocking: true,
        }),
      ],
      connections: {
        otherKind: 'parts',
        otherStates: partRefs,
        incomingWaits: [],
      },
    })
    expect(model.connections.waits).toEqual([
      expect.objectContaining({
        stateFlow: 'china',
        stateName: 'Embarcada',
        waitFlow: 'parts',
        waitStateName: 'Instalado',
      }),
    ])
    expect(model.connections.otherKinds).toEqual(['parts'])
  })
})

describe('Repuestos con DOS flujos de vehículos', () => {
  const connections = (incomingWaits: IncomingWaitRow[] = []) => ({
    otherKind: 'usa' as const,
    otherStates: [...usaRefs(), ...chinaRefs()],
    incomingWaits,
  })

  it('mira a USA y a China: sus esperas entrantes traen el flujo de cada una', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      connections: connections([
        {
          id: 'a',
          stateId: 'v-patio',
          isBlocking: true,
          waitStateId: 'p-listo',
          flow: 'usa',
        },
        {
          id: 'b',
          stateId: 'c-embarcada',
          isBlocking: false,
          waitStateId: 'p-listo',
          flow: 'china',
        },
      ]),
    })
    expect(model.connections.otherKinds).toEqual(['usa', 'china'])
    expect(model.connections.awaitedBy).toEqual([
      expect.objectContaining({ stateName: 'En patio', stateFlow: 'usa' }),
      expect.objectContaining({ stateName: 'Embarcada', stateFlow: 'china' }),
    ])
    const listo = model.byId.get('p-listo')!
    expect(listo.awaitedBy.map((w) => w.stateFlow)).toEqual(['usa', 'china'])
    expect(
      stateDeletionBlockers(listo, 'parts').find((b) => b.key === 'awaited')
        ?.label,
    ).toBe(
      'La esperan 2 fases de USA y China («En patio», «Embarcada»): hay que quitar esas esperas en la pestaña de ese flujo.',
    )
  })

  it('«Llegó el vehículo» es UN enlace por flujo de vehículos, cada uno con la fase de llegada del suyo', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [arrivalField('f1', 'p-instalado')],
      connections: {
        otherKind: 'usa',
        otherStates: [...usaRefs('v-patio'), ...chinaRefs('c-embarcada')],
        incomingWaits: [],
      },
    })
    const waits = model.connections.waits
    expect(waits).toHaveLength(2)
    expect(waits.map((w) => [w.requirementId, w.waitFlow])).toEqual([
      ['f1', 'usa'],
      ['f1', 'china'],
    ])
    expect(waits.find((w) => w.waitFlow === 'usa')).toMatchObject({
      viaArrival: true,
      waitStateId: 'v-patio',
      waitStateName: 'En patio',
      waitSortOrder: 20,
    })
    expect(waits.find((w) => w.waitFlow === 'china')).toMatchObject({
      viaArrival: true,
      waitStateId: 'c-embarcada',
      waitStateName: 'Embarcada',
      waitSortOrder: 30,
    })
    // La clave de la lista (`requirementId:waitFlow`) no se repite.
    expect(
      new Set(waits.map((w) => `${w.requirementId}:${w.waitFlow}`)).size,
    ).toBe(2)
    // Y sigue siendo un dato: no es una FK.
    expect(model.byId.get('p-instalado')?.requirements[0]?.kind).toBe('field')
  })

  it('si un flujo de vehículos no tiene fase de llegada marcada, su enlace lo dice (sin fase) y el otro sigue apuntando a la suya', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [arrivalField('f1', 'p-instalado')],
      connections: {
        otherKind: 'usa',
        otherStates: [...usaRefs('v-patio'), ...chinaRefs(null)],
        incomingWaits: [],
      },
    })
    expect(
      model.connections.waits.find((w) => w.waitFlow === 'usa'),
    ).toMatchObject({
      waitStateId: 'v-patio',
    })
    expect(
      model.connections.waits.find((w) => w.waitFlow === 'china'),
    ).toMatchObject({
      waitStateId: null,
      waitSortOrder: null,
      viaArrival: true,
      waitRetired: false,
    })
  })

  it('una fase de llegada jubilada se marca por flujo', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [arrivalField('f1', 'p-instalado')],
      connections: {
        otherKind: 'usa',
        otherStates: [
          ...usaRefs('v-patio'),
          ref('c-embarcada', 'Embarcada', 30, {
            flow: 'china',
            countsAsArrival: true,
            isActive: false,
          }),
        ],
        incomingWaits: [],
      },
    })
    expect(
      model.connections.waits.map((w) => [w.waitFlow, w.waitRetired]),
    ).toEqual([
      ['usa', false],
      ['china', true],
    ])
  })

  it('con las fases de un solo flujo de vehículos, «Llegó el vehículo» es un solo enlace (como antes de C6)', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [arrivalField('f1', 'p-instalado')],
      connections: {
        otherKind: 'usa',
        otherStates: [
          // Sin `flow`: son las de `otherKind`.
          ref('v-patio', 'En patio', 20, { countsAsArrival: true }),
        ],
        incomingWaits: [],
      },
    })
    expect(model.connections.otherKinds).toEqual(['usa'])
    expect(model.connections.waits).toEqual([
      expect.objectContaining({
        waitFlow: 'usa',
        waitStateId: 'v-patio',
        viaArrival: true,
      }),
    ])
  })

  it('sin fases del otro lado, «Llegó el vehículo» apunta al `otherKind` y no a las dos', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [arrivalField('f1', 'p-instalado')],
      connections: { otherKind: 'usa', otherStates: [], incomingWaits: [] },
    })
    expect(model.connections.otherKinds).toEqual(['usa'])
    expect(model.connections.waits).toEqual([
      expect.objectContaining({ waitFlow: 'usa', waitStateId: null }),
    ])
  })
})

describe('un solo «otro flujo»: todo igual que antes de C6', () => {
  it('USA mira Repuestos: otherKinds, esperas y llegada como siempre', () => {
    const model = build({
      kind: 'usa',
      states: [
        makeState({
          id: 'a',
          name: 'Subasta',
          sort_order: 10,
          is_initial: true,
        }),
        makeState({
          id: 'b',
          name: 'En patio',
          sort_order: 20,
          counts_as_parts_arrival: true,
        }),
      ],
      requirements: [
        makeRow({
          id: 'w1',
          state_id: 'b',
          wait_part_state_id: 'p-instalado',
          is_blocking: true,
        }),
      ],
      connections: {
        otherKind: 'parts',
        otherStates: partRefs,
        incomingWaits: [
          { id: 'x1', stateId: 'p-listo', isBlocking: true, waitStateId: null },
          {
            id: 'x2',
            stateId: 'p-pedido',
            isBlocking: false,
            waitStateId: 'a',
          },
        ],
      },
    })
    expect(model.connections.otherKinds).toEqual(['parts'])
    expect(model.connections.arrivalState?.state.id).toBe('b')
    expect(model.connections.waits.map((w) => w.waitFlow)).toEqual(['parts'])
    expect(
      model.connections.awaitedBy.map((w) => [w.stateFlow, w.viaArrival]),
    ).toEqual([
      ['parts', false],
      ['parts', true],
    ])
  })

  it('Repuestos con sólo las fases de USA: un solo flujo, un solo enlace de llegada', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [arrivalField('f1', 'p-instalado')],
      connections: {
        otherKind: 'usa',
        otherStates: usaRefs('v-patio'),
        incomingWaits: [
          {
            id: 'x1',
            stateId: 'v-patio',
            isBlocking: true,
            waitStateId: 'p-listo',
          },
        ],
      },
    })
    expect(model.connections.otherKinds).toEqual(['usa'])
    expect(model.connections.waits).toHaveLength(1)
    expect(model.connections.awaitedBy[0]?.stateFlow).toBe('usa')
  })
})

describe('«Revisar» con China', () => {
  const crossed = (model: ReturnType<typeof build>) =>
    model.checks.find((c) => c.key === 'esperas-cruzadas')

  // «Embarcada» (China) espera —bloqueando— a «Instalado», y «Instalado» espera —bloqueando—
  // a que la unidad llegue a «Embarcada»: ninguna puede ocurrir primero.
  const china = (over: Partial<BuildFlowModelInput> = {}) =>
    build({
      kind: 'china',
      states: CHINA,
      requirements: [
        makeRow({
          id: 'w1',
          state_id: 'c-embarcada',
          wait_part_state_id: 'p-instalado',
          is_blocking: true,
        }),
      ],
      connections: {
        otherKind: 'parts',
        otherStates: partRefs,
        incomingWaits: [
          {
            id: 'x1',
            stateId: 'p-instalado',
            isBlocking: true,
            waitStateId: 'c-embarcada',
          },
        ],
      },
      ...over,
    })

  it('un abrazo mortal armado a propósito con una fase de China aparece, nombrando los flujos', () => {
    const check = crossed(china())
    expect(check?.tone).toBe('rust')
    expect(check?.label).toBe(
      'Esperas cruzadas: «Embarcada» (China) espera a «Instalado» (Repuestos) y ésa espera a «Embarcada» (China): se frenan entre sí',
    )
  })

  it('con una fase de China POSTERIOR también se frena; con una anterior, no', () => {
    const posterior = china({
      connections: {
        otherKind: 'parts',
        otherStates: partRefs,
        incomingWaits: [
          {
            id: 'x1',
            stateId: 'p-instalado',
            isBlocking: true,
            waitStateId: 'c-entregada',
          },
        ],
      },
    })
    expect(crossed(posterior)).toBeDefined()
    const anterior = china({
      connections: {
        otherKind: 'parts',
        otherStates: partRefs,
        incomingWaits: [
          {
            id: 'x1',
            stateId: 'p-instalado',
            isBlocking: true,
            waitStateId: 'c-fabrica',
          },
        ],
      },
    })
    expect(crossed(anterior)).toBeUndefined()
  })

  it('una espera que sólo avisa no frena: no hay cruce', () => {
    const model = china({
      requirements: [
        makeRow({
          id: 'w1',
          state_id: 'c-embarcada',
          wait_part_state_id: 'p-instalado',
          is_blocking: false,
        }),
      ],
    })
    expect(crossed(model)).toBeUndefined()
  })

  it('el mismo par, mirado desde la pestaña de Repuestos', () => {
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [
        makeRow({
          id: 'w1',
          state_id: 'p-instalado',
          wait_china_state_id: 'c-embarcada',
          is_blocking: true,
        }),
      ],
      connections: {
        otherKind: 'usa',
        otherStates: [...usaRefs(), ...chinaRefs()],
        // «Embarcada» espera a «Instalado».
        incomingWaits: [
          {
            id: 'x1',
            stateId: 'c-embarcada',
            isBlocking: true,
            waitStateId: 'p-instalado',
            flow: 'china',
          },
        ],
      },
    })
    expect(crossed(model)?.label).toBe(
      'Esperas cruzadas: «Embarcada» (China) espera a «Instalado» (Repuestos) y ésa espera a «Embarcada» (China): se frenan entre sí',
    )
  })

  it('no se cruza una fase de China con una de USA aunque el orden coincida', () => {
    // «Instalado» espera a «En patio» (USA, orden 20); «Embarcada» (China, orden 30) espera a «Instalado».
    // No es un abrazo: el vehículo USA y la unidad China son entidades de flujos distintos.
    const model = build({
      kind: 'parts',
      states: PARTS,
      requirements: [
        makeRow({
          id: 'w1',
          state_id: 'p-instalado',
          wait_vehicle_state_id: 'v-patio',
          is_blocking: true,
        }),
      ],
      connections: {
        otherKind: 'usa',
        otherStates: [...usaRefs(), ...chinaRefs()],
        incomingWaits: [
          {
            id: 'x1',
            stateId: 'c-embarcada',
            isBlocking: true,
            waitStateId: 'p-instalado',
            flow: 'china',
          },
        ],
      },
    })
    expect(crossed(model)).toBeUndefined()
    expect(findCrossedWaits(model.connections)).toEqual([])
  })

  it('«Llegó el vehículo» arma un cruce con la fase de llegada de China, y sólo con la de China', () => {
    const arrival = arrivalField('f1', 'p-instalado')
    const withArrival = (chinaArrival: string) =>
      build({
        kind: 'parts',
        states: [PARTS[0]!, PARTS[1]!],
        requirements: [arrival],
        connections: {
          otherKind: 'usa',
          otherStates: [...usaRefs(), ...chinaRefs(chinaArrival)],
          // «Entregada» (China) espera a «Instalado».
          incomingWaits: [
            {
              id: 'x1',
              stateId: 'c-entregada',
              isBlocking: true,
              waitStateId: 'p-instalado',
              flow: 'china',
            },
          ],
        },
      })
    // La llegada es «Embarcada», por detrás de «Entregada»: la unidad llega antes de entrar a ella.
    expect(crossed(withArrival('c-embarcada'))).toBeUndefined()
    // Con la llegada en «Entregada» sí: para que el repuesto entre a «Instalado» la unidad tiene que
    // llegar a «Entregada», y no entra a ella hasta que el repuesto llegue a «Instalado».
    expect(crossed(withArrival('c-entregada'))?.label).toContain('(China)')
  })

  it('«Llegó el vehículo» sin fase de llegada marcada en China no cruza nada', () => {
    const model = build({
      kind: 'parts',
      states: [PARTS[0]!, PARTS[1]!],
      requirements: [arrivalField('f1', 'p-instalado')],
      connections: {
        otherKind: 'usa',
        otherStates: [...usaRefs(), ...chinaRefs(null)],
        incomingWaits: [
          {
            id: 'x1',
            stateId: 'c-entregada',
            isBlocking: true,
            waitStateId: 'p-instalado',
            flow: 'china',
          },
        ],
      },
    })
    expect(crossed(model)).toBeUndefined()
  })
})

// ── «Revisar»: una fase de China sin salida ACTIVA (D1) ──────────────────────

describe('«Revisar» en China: una salida a una fase jubilada no es una salida (D1)', () => {
  const t = (id: string, from: string, to: string) => ({
    id,
    from_state_id: from,
    to_state_id: to,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
    allowed_roles: null,
  })
  const sinSalida = (model: ReturnType<typeof build>) =>
    model.checks.find((c) => c.key === 'sin-salida')

  const jubilada = makeState({
    id: 'c-vieja',
    name: 'Vieja',
    sort_order: 50,
    is_active: false,
  })

  it('una fase no final que sólo sale a una fase jubilada se denuncia y dice por qué: con la demora encendida no avisaría a nadie', () => {
    const model = build({
      kind: 'china',
      states: [CHINA[0]!, CHINA[1]!, jubilada],
      transitions: [
        t('t1', 'c-pagado', 'c-fabrica'),
        t('t2', 'c-fabrica', 'c-vieja'),
      ],
    })
    expect(sinSalida(model)).toMatchObject({
      tone: 'rust',
      label: '«En fábrica» no tiene salida activa: sólo sale a fases jubiladas',
    })
  })

  it('una fase sin ninguna salida se denuncia como siempre', () => {
    const model = build({
      kind: 'china',
      states: [CHINA[0]!, CHINA[1]!],
      transitions: [t('t1', 'c-pagado', 'c-fabrica')],
    })
    expect(sinSalida(model)).toMatchObject({
      tone: 'rust',
      label: '«En fábrica» no tiene salida',
    })
  })

  it('con salida activa (aunque tenga además una a una jubilada) queda en verde', () => {
    const model = build({
      kind: 'china',
      states: [CHINA[0]!, CHINA[1]!, CHINA[2]!, jubilada],
      transitions: [
        t('t1', 'c-pagado', 'c-fabrica'),
        t('t2', 'c-fabrica', 'c-vieja'),
        t('t3', 'c-fabrica', 'c-embarcada'),
        t('t4', 'c-embarcada', 'c-fabrica'),
      ],
    })
    expect(sinSalida(model)).toMatchObject({
      tone: 'pine',
      label: 'Ninguna fase quedó sin salida',
    })
  })

  it('una fase final no cuenta: nadie la mueve y no avisa', () => {
    const model = build({
      kind: 'china',
      states: [
        CHINA[0]!,
        makeState({ id: 'c-fin', name: 'Fin', sort_order: 60, is_final: true }),
      ],
      transitions: [t('t1', 'c-pagado', 'c-fin')],
    })
    expect(sinSalida(model)?.tone).toBe('pine')
  })

  it('USA y Repuestos no cambian: cualquier salida cuenta, también a una fase jubilada', () => {
    for (const kind of ['usa', 'parts'] as const) {
      const model = build({
        kind,
        states: [CHINA[0]!, CHINA[1]!, jubilada],
        transitions: [
          t('t1', 'c-pagado', 'c-fabrica'),
          t('t2', 'c-fabrica', 'c-vieja'),
        ],
      })
      expect(sinSalida(model)?.tone, kind).toBe('pine')
    }
  })
})
