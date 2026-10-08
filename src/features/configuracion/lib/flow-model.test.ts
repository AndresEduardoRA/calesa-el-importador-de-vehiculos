import { describe, expect, it } from 'vitest'
import {
  applyOrderOverride,
  buildDocumentTypeCatalog,
  buildFlowModel,
  canDeleteDocumentType,
  flowDisplayOrder,
  formatRequirements,
  requirementName,
  stateDeletionBlockers,
  type BuildFlowModelInput,
  type FlowRequirementRow,
  type FlowStateRef,
  type IncomingWaitRow,
} from '@/features/configuracion/lib/flow-model'
import type {
  DocumentType,
  VehicleState,
  VehicleStateRequirement,
  VehicleStateTransition,
} from '@/types/database'

function makeState(
  overrides: Partial<VehicleState> & { id: string },
): VehicleState {
  return {
    name: overrides.id,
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
    ...overrides,
  }
}

function makeTransition(id: string, from: string, to: string) {
  return {
    id,
    from_state_id: from,
    to_state_id: to,
    allowed_roles: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
  } satisfies VehicleStateTransition
}

function makeDocType(
  id: string,
  name: string,
  overrides: Partial<DocumentType> = {},
): DocumentType {
  return {
    id,
    name,
    description: null,
    is_active: true,
    is_client_visible_allowed: false,
    purpose_key: null,
    expiry_mode: null,
    default_validity_days: null,
    expiry_warn_days: null,
    sort_order: 0,
    created_at: '2026-01-01T00:00:00Z',
    created_by: null,
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...overrides,
  }
}

function makeRequirement(
  id: string,
  stateId: string,
  documentTypeId: string,
  isBlocking: boolean,
): VehicleStateRequirement {
  return {
    id,
    state_id: stateId,
    document_type_id: documentTypeId,
    is_blocking: isBlocking,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: null,
    // A5a (docs/repuestos-y-flujos.md §2.1): valores que reproducen el
    // comportamiento de siempre para un requisito de documento.
    kind: 'document',
    field_key: null,
    min_files: 1,
    max_files: null,
    allowed_mime_types: null,
    wait_part_state_id: null,
    threshold_pct: null,
  }
}

function build(overrides: Partial<BuildFlowModelInput> = {}) {
  const base: BuildFlowModelInput = {
    states: [],
    transitions: [],
    requirements: [],
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    durations: [],
    staleDefaultDays: 15,
    ...overrides,
  }
  return buildFlowModel(base)
}

describe('buildFlowModel: el reparto en tres grupos sale de las banderas', () => {
  it('separa cadena, salidas y jubilados', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 10, is_initial: true }),
        makeState({ id: 'b', sort_order: 20 }),
        makeState({ id: 'fin', sort_order: 30, is_final: true }),
        makeState({ id: 'viejo', sort_order: 40, is_active: false }),
      ],
    })

    expect(model.chain.map((v) => v.state.id)).toEqual(['a', 'b'])
    expect(model.exits.map((v) => v.state.id)).toEqual(['fin'])
    expect(model.retired.map((v) => v.state.id)).toEqual(['viejo'])
  })

  it('un jubilado NO desaparece: la pantalla es el único lugar donde se lo ve', () => {
    const model = build({
      states: [makeState({ id: 'viejo', is_active: false })],
      vehicleCounts: { viejo: 3 },
    })
    expect(model.retired).toHaveLength(1)
    expect(model.retired[0]?.vehicles).toBe(3)
  })

  it('parte la cadena en filas de 5, como el prototipo', () => {
    const model = build({
      states: Array.from({ length: 12 }, (_, i) =>
        makeState({ id: `s${i}`, sort_order: i }),
      ),
    })
    expect(model.chainRows.map((r) => r.length)).toEqual([5, 5, 2])
  })
})

describe('buildFlowModel: transiciones resueltas a nombres', () => {
  it('resuelve entrantes y salientes y las ordena por sort_order', () => {
    const model = build({
      states: [
        makeState({ id: 'a', name: 'A', sort_order: 10, is_initial: true }),
        makeState({ id: 'b', name: 'B', sort_order: 20 }),
        makeState({ id: 'c', name: 'C', sort_order: 30 }),
      ],
      transitions: [
        makeTransition('t2', 'a', 'c'),
        makeTransition('t1', 'a', 'b'),
        makeTransition('t3', 'b', 'c'),
      ],
    })

    const a = model.byId.get('a')
    expect(a?.outgoing.map((o) => o.state.name)).toEqual(['B', 'C'])
    expect(model.byId.get('c')?.incoming.map((i) => i.state.name)).toEqual([
      'A',
      'B',
    ])
  })

  it('ignora una transición cuyo estado no está en la lista, sin romperse', () => {
    const model = build({
      states: [makeState({ id: 'a' })],
      transitions: [makeTransition('t1', 'a', 'fantasma')],
    })
    expect(model.byId.get('a')?.outgoing).toEqual([])
  })
})

describe('buildFlowModel: requisitos', () => {
  it('resuelve el nombre del tipo y pone los bloqueantes primero', () => {
    const model = build({
      states: [makeState({ id: 'a' })],
      documentTypes: [makeDocType('d1', 'Zeta'), makeDocType('d2', 'Alfa')],
      requirements: [
        makeRequirement('r1', 'a', 'd2', false),
        makeRequirement('r2', 'a', 'd1', true),
      ],
    })

    const a = model.byId.get('a')
    expect(a?.requirements.map((r) => r.documentTypeName)).toEqual([
      'Zeta',
      'Alfa',
    ])
    expect(a?.blockingCount).toBe(1)
  })

  it('un tipo de documento borrado del catálogo no rompe la fila', () => {
    const model = build({
      states: [makeState({ id: 'a' })],
      documentTypes: [],
      requirements: [makeRequirement('r1', 'a', 'fantasma', true)],
    })
    expect(model.byId.get('a')?.requirements[0]?.documentTypeName).toBe('—')
  })
})

describe('buildFlowModel: las esperas entre flujos (E3)', () => {
  // docs/flujos-por-origen.md §3.2 y §3.7: una espera es el tercer tipo de requisito. La
  // pantalla la muestra con el nombre de la fase esperada, la cuenta como requisito y
  // arma las conexiones en los dos sentidos.
  function makeWait(
    id: string,
    stateId: string,
    isBlocking: boolean,
    waitPartStateId = 'p-instalado',
  ): VehicleStateRequirement {
    return {
      ...makeRequirement(id, stateId, 'ignorado', isBlocking),
      kind: 'wait',
      document_type_id: null,
      wait_part_state_id: waitPartStateId,
    }
  }

  /** Una espera de Repuestos hacia una fase de USA (la columna `wait_vehicle_state_id`). */
  function makePartWait(
    id: string,
    stateId: string,
    waitVehicleStateId: string,
    isBlocking: boolean,
  ): FlowRequirementRow {
    return {
      ...makeRequirement(id, stateId, 'ignorado', isBlocking),
      kind: 'wait',
      document_type_id: null,
      wait_vehicle_state_id: waitVehicleStateId,
    }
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

  const states = [
    makeState({ id: 'a', name: 'Subasta', sort_order: 10, is_initial: true }),
    makeState({ id: 'b', name: 'En patio', sort_order: 20 }),
    makeState({ id: 'c', name: 'Entregado', sort_order: 30 }),
  ]
  const transitions = [
    makeTransition('t1', 'a', 'b'),
    makeTransition('t2', 'b', 'c'),
  ]
  const partStates = [
    ref('p-pedido', 'Pedido', 10),
    ref('p-instalado', 'Instalado', 20),
    ref('p-listo', 'Listo', 30),
  ]
  const connections = (
    incomingWaits: IncomingWaitRow[] = [],
    otherStates = partStates,
  ) => ({ otherKind: 'parts' as const, otherStates, incomingWaits })

  it('una espera es un requisito más: con el nombre de la fase esperada, y cuenta como bloqueante', () => {
    const model = build({
      states,
      transitions,
      requirements: [makeWait('w1', 'c', true)],
      connections: connections(),
    })
    const c = model.byId.get('c')
    expect(c?.requirements).toHaveLength(1)
    expect(c?.requirements[0]).toMatchObject({
      id: 'w1',
      kind: 'wait',
      isBlocking: true,
      documentTypeId: null,
      fieldKey: null,
      wait: {
        flow: 'parts',
        stateId: 'p-instalado',
        stateName: 'Instalado',
        retired: false,
      },
    })
    expect(requirementName(c!.requirements[0]!)).toBe(
      'Espera a «Instalado» de Repuestos',
    )
    expect(c?.blockingCount).toBe(1)
  })

  it('una fase que sólo tiene una espera ya no cuenta como «sin requisito»', () => {
    const sin = build({ states, transitions, connections: connections() })
    const con = build({
      states,
      transitions,
      requirements: [makeWait('w1', 'c', false)],
      connections: connections(),
    })
    expect(sin.checks.find((c) => c.key === 'sin-requisito')?.label).toContain(
      '3 de 3',
    )
    expect(con.checks.find((c) => c.key === 'sin-requisito')?.label).toContain(
      '2 de 3',
    )
  })

  it('una espera cuya fase no se puede nombrar se muestra con su id, no se esconde', () => {
    const model = build({
      states,
      transitions,
      requirements: [makeWait('w1', 'c', true, 'fantasma')],
    })
    expect(requirementName(model.byId.get('c')!.requirements[0]!)).toBe(
      'Espera a «fantasma» de Repuestos',
    )
  })

  it('el flujo de repuestos lee la otra columna: espera a una fase de USA', () => {
    const model = build({
      kind: 'parts',
      states: [
        makeState({
          id: 'p1',
          name: 'Pedido',
          sort_order: 10,
          is_initial: true,
        }),
        makeState({ id: 'p2', name: 'Listo', sort_order: 20 }),
      ],
      requirements: [makePartWait('w1', 'p2', 'v-patio', true)],
      connections: {
        otherKind: 'usa',
        otherStates: [ref('v-patio', 'En patio', 20)],
        incomingWaits: [],
      },
    })
    expect(requirementName(model.byId.get('p2')!.requirements[0]!)).toBe(
      'Espera a «En patio» de USA',
    )
    expect(model.connections.waits).toHaveLength(1)
    expect(model.connections.waits[0]).toMatchObject({
      stateFlow: 'parts',
      stateName: 'Listo',
      waitFlow: 'usa',
      waitStateName: 'En patio',
    })
  })

  it('«Llegó el vehículo» entra a las esperas del flujo de repuestos y apunta a la fase de llegada', () => {
    const arrival = {
      ...makeRequirement('f1', 'p2', 'ignorado', true),
      kind: 'field',
      document_type_id: null,
      field_key: 'project.vehicle_arrived',
    } satisfies VehicleStateRequirement
    const model = build({
      kind: 'parts',
      states: [
        makeState({ id: 'p1', sort_order: 10, is_initial: true }),
        makeState({ id: 'p2', name: 'Listo', sort_order: 20 }),
      ],
      requirements: [arrival],
      connections: {
        otherKind: 'usa',
        otherStates: [
          ref('v-patio', 'En patio', 20, { countsAsArrival: true }),
        ],
        incomingWaits: [],
      },
    })
    expect(model.connections.waits).toEqual([
      expect.objectContaining({
        viaArrival: true,
        waitStateId: 'v-patio',
        waitStateName: 'En patio',
        isBlocking: true,
      }),
    ])
    // Y sigue siendo un dato: no es una FK ni impide borrar nada.
    expect(model.byId.get('p2')?.requirements[0]?.kind).toBe('field')
  })

  it('las esperas del otro flujo hacia una fase de éste cuelgan de ella (la esperan N fases) y la protegen del borrado', () => {
    const model = build({
      states,
      transitions,
      connections: {
        otherKind: 'parts',
        otherStates: partStates,
        incomingWaits: [
          { id: 'x1', stateId: 'p-listo', isBlocking: true, waitStateId: 'b' },
          {
            id: 'x2',
            stateId: 'p-pedido',
            isBlocking: false,
            waitStateId: 'b',
          },
          { id: 'x3', stateId: 'p-listo', isBlocking: true, waitStateId: 'c' },
        ],
      },
    })
    const b = model.byId.get('b')!
    expect(b.awaitedBy.map((w) => w.stateName)).toEqual(['Pedido', 'Listo'])
    expect(model.byId.get('a')!.awaitedBy).toEqual([])
    expect(model.connections.awaitedBy).toHaveLength(3)
    expect(stateDeletionBlockers(b, 'usa').map((x) => x.key)).toContain(
      'awaited',
    )
    expect(
      stateDeletionBlockers(b, 'usa').find((x) => x.key === 'awaited')?.label,
    ).toBe(
      'La esperan 2 fases de Repuestos («Pedido», «Listo»): hay que quitar esas esperas en la pestaña de ese flujo.',
    )
    expect(
      stateDeletionBlockers(model.byId.get('c')!, 'usa').find(
        (x) => x.key === 'awaited',
      )?.label,
    ).toContain('La espera 1 fase de Repuestos («Listo»)')
  })

  it('«Llegó el vehículo» de repuestos cuelga de la fase de llegada de USA, sin impedir borrarla', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 10, is_initial: true }),
        makeState({
          id: 'b',
          name: 'En patio',
          sort_order: 20,
          counts_as_parts_arrival: true,
        }),
      ],
      connections: connections([
        { id: 'x1', stateId: 'p-listo', isBlocking: true, waitStateId: null },
      ]),
    })
    expect(model.connections.arrivalState?.state.id).toBe('b')
    expect(model.connections.awaitedBy).toEqual([
      expect.objectContaining({ viaArrival: true, waitStateId: 'b' }),
    ])
    expect(model.byId.get('b')!.awaitedBy).toEqual([])
  })

  it('sin la fase de llegada marcada, «Llegó el vehículo» no tiene a qué fase colgar', () => {
    const model = build({
      states,
      connections: connections([
        { id: 'x1', stateId: 'p-listo', isBlocking: true, waitStateId: null },
      ]),
    })
    expect(model.connections.arrivalState).toBeNull()
    expect(model.connections.awaitedBy).toEqual([])
  })

  describe('«Revisar»', () => {
    it('sin esperas la franja es la de siempre', () => {
      const sin = build({ states, transitions })
      const con = build({ states, transitions, connections: connections() })
      expect(con.checks).toEqual(sin.checks)
    })

    it('esperas cruzadas: A espera a P y P espera a que el vehículo llegue a A o más adelante', () => {
      // «Entregado» espera a «Instalado», y «Instalado» espera a «Entregado»: ninguna
      // puede ocurrir primero.
      const model = build({
        states,
        transitions,
        requirements: [makeWait('w1', 'c', true)],
        connections: connections([
          {
            id: 'x1',
            stateId: 'p-instalado',
            isBlocking: true,
            waitStateId: 'c',
          },
        ]),
      })
      const check = model.checks.find((c) => c.key === 'esperas-cruzadas')
      expect(check?.tone).toBe('rust')
      expect(check?.label).toBe(
        'Esperas cruzadas: «Entregado» (USA) espera a «Instalado» (Repuestos) y ésa espera a «Entregado» (USA): se frenan entre sí',
      )
    })

    it('el cruce con una fase de USA POSTERIOR también se frena; con una anterior, no', () => {
      const posterior = build({
        states,
        requirements: [makeWait('w1', 'b', true)],
        connections: connections([
          {
            id: 'x1',
            stateId: 'p-instalado',
            isBlocking: true,
            waitStateId: 'c',
          },
        ]),
      })
      expect(posterior.checks.some((c) => c.key === 'esperas-cruzadas')).toBe(
        true,
      )

      const anterior = build({
        states,
        requirements: [makeWait('w1', 'c', true)],
        connections: connections([
          {
            id: 'x1',
            stateId: 'p-instalado',
            isBlocking: true,
            waitStateId: 'b',
          },
        ]),
      })
      expect(anterior.checks.some((c) => c.key === 'esperas-cruzadas')).toBe(
        false,
      )
    })

    it('una espera que sólo avisa no frena: no hay cruce', () => {
      const model = build({
        states,
        requirements: [makeWait('w1', 'c', false)],
        connections: connections([
          {
            id: 'x1',
            stateId: 'p-instalado',
            isBlocking: true,
            waitStateId: 'c',
          },
        ]),
      })
      expect(model.checks.some((c) => c.key === 'esperas-cruzadas')).toBe(false)
    })

    it('se ve también desde la pestaña de Repuestos (el mismo par, mirado del otro lado)', () => {
      const model = build({
        kind: 'parts',
        states: [
          makeState({
            id: 'p-instalado',
            name: 'Instalado',
            sort_order: 20,
            is_initial: true,
          }),
        ],
        requirements: [makePartWait('w1', 'p-instalado', 'c', true)],
        connections: {
          otherKind: 'usa',
          otherStates: [ref('c', 'Entregado', 30)],
          // «Entregado» espera a «Instalado».
          incomingWaits: [
            {
              id: 'x1',
              stateId: 'c',
              isBlocking: true,
              waitStateId: 'p-instalado',
            },
          ],
        },
      })
      expect(model.checks.some((c) => c.key === 'esperas-cruzadas')).toBe(true)
    })

    it('«Llegó el vehículo» también arma un cruce con la fase de llegada de USA', () => {
      const arrival = {
        ...makeRequirement('f1', 'p-instalado', 'ignorado', true),
        kind: 'field',
        document_type_id: null,
        field_key: 'project.vehicle_arrived',
      } satisfies VehicleStateRequirement
      // «En patio» (llegada) está por detrás de «Entregado», que espera a «Instalado»:
      // el vehículo llega a «En patio» antes de entrar a «Entregado». No hay cruce.
      const sinCruce = build({
        kind: 'parts',
        states: [
          makeState({
            id: 'p-instalado',
            name: 'Instalado',
            sort_order: 20,
            is_initial: true,
          }),
        ],
        requirements: [arrival],
        connections: {
          otherKind: 'usa',
          otherStates: [
            ref('b', 'En patio', 20, { countsAsArrival: true }),
            ref('c', 'Entregado', 30),
          ],
          incomingWaits: [
            {
              id: 'x1',
              stateId: 'c',
              isBlocking: true,
              waitStateId: 'p-instalado',
            },
          ],
        },
      })
      expect(sinCruce.checks.some((c) => c.key === 'esperas-cruzadas')).toBe(
        false,
      )
      // Con la llegada marcada en «Entregado» sí: el vehículo tendría que llegar a
      // «Entregado» para que el repuesto entre a «Instalado», y no entra a «Entregado»
      // hasta que el repuesto llegue a «Instalado».
      const conCruce = build({
        kind: 'parts',
        states: [
          makeState({
            id: 'p-instalado',
            name: 'Instalado',
            sort_order: 20,
            is_initial: true,
          }),
        ],
        requirements: [arrival],
        connections: {
          otherKind: 'usa',
          otherStates: [
            ref('b', 'En patio', 20),
            ref('c', 'Entregado', 30, { countsAsArrival: true }),
          ],
          incomingWaits: [
            {
              id: 'x1',
              stateId: 'c',
              isBlocking: true,
              waitStateId: 'p-instalado',
            },
          ],
        },
      })
      expect(conCruce.checks.some((c) => c.key === 'esperas-cruzadas')).toBe(
        true,
      )
    })

    it('espera a una fase jubilada: rojo si bloquea, azul si sólo avisa', () => {
      const jubilada = [
        ref('p-instalado', 'Instalado', 20, { isActive: false }),
      ]
      const bloquea = build({
        states,
        requirements: [makeWait('w1', 'c', true)],
        connections: connections([], jubilada),
      })
      expect(bloquea.checks.find((c) => c.key === 'espera-jubilada')).toEqual({
        key: 'espera-jubilada',
        tone: 'rust',
        label:
          '«Entregado» espera a «Instalado» de Repuestos, que está jubilada',
      })
      const avisa = build({
        states,
        requirements: [makeWait('w1', 'c', false)],
        connections: connections([], jubilada),
      })
      expect(avisa.checks.find((c) => c.key === 'espera-jubilada')?.tone).toBe(
        'copper',
      )
    })

    it('varias esperas a fases jubiladas se cuentan', () => {
      const jubiladas = [
        ref('p-instalado', 'Instalado', 20, { isActive: false }),
        ref('p-listo', 'Listo', 30, { isActive: false }),
      ]
      const model = build({
        states,
        requirements: [
          makeWait('w1', 'b', true),
          makeWait('w2', 'c', true, 'p-listo'),
        ],
        connections: connections([], jubiladas),
      })
      expect(model.checks.find((c) => c.key === 'espera-jubilada')?.label).toBe(
        '2 esperas apuntan a fases jubiladas',
      )
    })
  })

  it('el catálogo de tipos de documento no cuenta una espera (no tiene document_type_id)', () => {
    const waits = [makeWait('w1', 'b', true)]
    expect(
      buildDocumentTypeCatalog([makeDocType('d1', 'Factura')], waits, {}),
    ).toEqual(buildDocumentTypeCatalog([makeDocType('d1', 'Factura')], [], {}))
  })
})

describe('buildDocumentTypeCatalog: el catálogo entero, no sólo lo que una fase pide', () => {
  it('incluye un tipo que ninguna fase pide hoy, con conteos en cero', () => {
    const catalog = buildDocumentTypeCatalog(
      [makeDocType('d1', 'Sin usar', { sort_order: 10 })],
      [],
      {},
    )
    expect(catalog).toEqual([
      expect.objectContaining({
        id: 'd1',
        name: 'Sin usar',
        phaseCount: 0,
        blockingPhaseCount: 0,
        documentCount: 0,
      }),
    ])
  })

  it('cuenta fases que lo piden y, de esas, cuántas lo piden bloqueante', () => {
    const catalog = buildDocumentTypeCatalog(
      [makeDocType('d1', 'DUI')],
      [
        makeRequirement('r1', 'a', 'd1', true),
        makeRequirement('r2', 'b', 'd1', true),
        makeRequirement('r3', 'c', 'd1', false),
      ],
      {},
    )
    expect(catalog[0]?.phaseCount).toBe(3)
    expect(catalog[0]?.blockingPhaseCount).toBe(2)
  })

  it('trae el conteo de documentos cargados desde el mapa de uso', () => {
    const catalog = buildDocumentTypeCatalog([makeDocType('d1', 'DUI')], [], {
      d1: 7,
    })
    expect(catalog[0]?.documentCount).toBe(7)
    expect(catalog[0]?.documentReferenceCount).toBe(7)
  })

  it('separa documentos vivos de referencias históricas borradas suavemente', () => {
    const catalog = buildDocumentTypeCatalog(
      [makeDocType('d1', 'DUI')],
      [],
      { d1: 2 },
      { d1: 5 },
    )
    expect(catalog[0]?.documentCount).toBe(2)
    expect(catalog[0]?.documentReferenceCount).toBe(5)
  })

  it('ordena por sort_order y desempata por nombre', () => {
    const catalog = buildDocumentTypeCatalog(
      [
        makeDocType('d2', 'Zeta', { sort_order: 10 }),
        makeDocType('d1', 'Alfa', { sort_order: 10 }),
        makeDocType('d3', 'Primero', { sort_order: 5 }),
      ],
      [],
      {},
    )
    expect(catalog.map((d) => d.id)).toEqual(['d3', 'd1', 'd2'])
  })

  it('un tipo jubilado sigue en la lista, marcado', () => {
    const catalog = buildDocumentTypeCatalog(
      [makeDocType('d1', 'Viejo', { is_active: false })],
      [],
      {},
    )
    expect(catalog[0]?.isActive).toBe(false)
  })

  it('sólo permite borrar cuando no hay fases ni documentos históricos', () => {
    const [orphan] = buildDocumentTypeCatalog(
      [makeDocType('d1', 'Huérfano')],
      [],
      {},
      {},
    )
    const [usedByPhase] = buildDocumentTypeCatalog(
      [makeDocType('d1', 'Con requisito')],
      [makeRequirement('r1', 's1', 'd1', false)],
      {},
      {},
    )
    const [usedHistorically] = buildDocumentTypeCatalog(
      [makeDocType('d1', 'Con documento borrado')],
      [],
      {},
      { d1: 1 },
    )

    expect(canDeleteDocumentType(orphan!)).toBe(true)
    expect(canDeleteDocumentType(usedByPhase!)).toBe(false)
    expect(canDeleteDocumentType(usedHistorically!)).toBe(false)
  })
})

describe('buildFlowModel: umbral heredado', () => {
  it('hereda el default cuando stale_after_days es null', () => {
    const model = build({
      states: [makeState({ id: 'a' })],
      staleDefaultDays: 15,
    })
    expect(model.byId.get('a')?.staleDays).toBe(15)
    expect(model.byId.get('a')?.staleInherited).toBe(true)
  })

  it('respeta el 0 explícito, que es opt-out y no "sin valor"', () => {
    const model = build({
      states: [makeState({ id: 'a', stale_after_days: 0 })],
      staleDefaultDays: 15,
    })
    expect(model.byId.get('a')?.staleDays).toBe(0)
    expect(model.byId.get('a')?.staleInherited).toBe(false)
  })
})

describe('buildFlowChecks: los casos que la pantalla tiene que denunciar', () => {
  it('detecta una fase sin salida y la nombra', () => {
    const model = build({
      states: [
        makeState({ id: 'a', name: 'A', sort_order: 10, is_initial: true }),
        makeState({ id: 'b', name: 'Sin salida', sort_order: 20 }),
      ],
      transitions: [makeTransition('t1', 'a', 'b')],
    })
    const check = model.checks.find((c) => c.key === 'sin-salida')
    expect(check?.tone).toBe('rust')
    expect(check?.label).toContain('Sin salida')
  })

  it('dice en verde cuando ninguna quedó sin salida', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 10, is_initial: true }),
        makeState({ id: 'b', sort_order: 20 }),
      ],
      transitions: [
        makeTransition('t1', 'a', 'b'),
        makeTransition('t2', 'b', 'a'),
      ],
    })
    const check = model.checks.find((c) => c.key === 'sin-salida')
    expect(check?.tone).toBe('pine')
  })

  it('detecta sort_order duplicado y marca las dos fases', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 30 }),
        makeState({ id: 'b', sort_order: 30 }),
        makeState({ id: 'c', sort_order: 40 }),
      ],
    })
    expect(model.byId.get('a')?.duplicateOrder).toBe(true)
    expect(model.byId.get('b')?.duplicateOrder).toBe(true)
    expect(model.byId.get('c')?.duplicateOrder).toBe(false)
    expect(model.checks.find((c) => c.key === 'orden-duplicado')?.label).toBe(
      '2 fases comparten número de orden',
    )
  })

  it('el estado inicial sin entrantes NO se reporta como inalcanzable', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 10, is_initial: true }),
        makeState({ id: 'b', sort_order: 20 }),
      ],
      transitions: [makeTransition('t1', 'a', 'b')],
    })
    expect(model.checks.some((c) => c.key === 'inalcanzable')).toBe(false)
  })

  it('una fase no inicial sin entrantes sí se reporta', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 10, is_initial: true }),
        makeState({ id: 'huerfana', name: 'Huérfana', sort_order: 20 }),
      ],
      transitions: [makeTransition('t1', 'a', 'a')],
    })
    expect(model.checks.find((c) => c.key === 'inalcanzable')?.label).toContain(
      'Huérfana',
    )
  })

  it('cuenta las fases sin requisito sobre la cadena, no sobre los 24 estados', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 10 }),
        makeState({ id: 'b', sort_order: 20 }),
        makeState({ id: 'fin', sort_order: 30, is_final: true }),
      ],
      documentTypes: [makeDocType('d1', 'DUI')],
      requirements: [makeRequirement('r1', 'a', 'd1', true)],
    })
    expect(model.checks.find((c) => c.key === 'sin-requisito')?.label).toBe(
      '1 de 2 fases no piden ningún documento',
    )
  })

  it('cuenta las fases que sólo avisan', () => {
    const model = build({
      states: [makeState({ id: 'a' }), makeState({ id: 'b', sort_order: 1 })],
      documentTypes: [makeDocType('d1', 'RUAT')],
      requirements: [makeRequirement('r1', 'a', 'd1', false)],
    })
    expect(model.checks.find((c) => c.key === 'solo-avisan')?.label).toBe(
      '1 fases piden documentos que no bloquean nada',
    )
  })
})

describe('formatRequirements', () => {
  it('marca los no bloqueantes con «(solo avisa)»', () => {
    expect(
      formatRequirements([
        {
          id: '1',
          kind: 'document',
          wait: null,
          documentTypeId: 'd1',
          documentTypeName: 'Bill of Lading',
          fieldKey: null,
          fieldLabel: null,
          isBlocking: true,
          notes: null,
          minFiles: 1,
          maxFiles: null,
          allowedMimeTypes: null,
        },
        {
          id: '2',
          kind: 'document',
          wait: null,
          documentTypeId: 'd2',
          documentTypeName: 'Póliza',
          fieldKey: null,
          fieldLabel: null,
          isBlocking: false,
          notes: null,
          minFiles: 1,
          maxFiles: null,
          allowedMimeTypes: null,
        },
      ]),
    ).toBe('Bill of Lading · Póliza (solo avisa)')
  })

  it('dice «Nada» cuando la fase no pide nada', () => {
    expect(formatRequirements([])).toBe('Nada')
  })
})

describe('flowDisplayOrder', () => {
  it('concatena cadena, salidas y jubilados, en ese orden', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 10, is_initial: true }),
        makeState({ id: 'b', sort_order: 20 }),
        makeState({ id: 'fin', sort_order: 30, is_final: true }),
        makeState({ id: 'viejo', sort_order: 40, is_active: false }),
      ],
    })
    expect(flowDisplayOrder(model).map((v) => v.state.id)).toEqual([
      'a',
      'b',
      'fin',
      'viejo',
    ])
  })
})

describe('applyOrderOverride: el repintado optimista del arrastre', () => {
  it('reordena según los ids pedidos', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 10, is_initial: true }),
        makeState({ id: 'b', sort_order: 20 }),
        makeState({ id: 'c', sort_order: 30 }),
      ],
    })
    expect(
      applyOrderOverride(model.chain, ['c', 'a', 'b']).map((v) => v.state.id),
    ).toEqual(['c', 'a', 'b'])
  })

  it('un override que no cubre el grupo entero se ignora, no se recorta', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 10, is_initial: true }),
        makeState({ id: 'b', sort_order: 20 }),
        makeState({ id: 'c', sort_order: 30 }),
      ],
    })
    expect(
      applyOrderOverride(model.chain, ['a', 'b']).map((v) => v.state.id),
    ).toEqual(['a', 'b', 'c'])
  })

  it('un id que no pertenece al grupo se ignora igual, sin perder filas', () => {
    const model = build({
      states: [
        makeState({ id: 'a', sort_order: 10, is_initial: true }),
        makeState({ id: 'b', sort_order: 20 }),
      ],
    })
    expect(
      applyOrderOverride(model.chain, ['a', 'fantasma']).map((v) => v.state.id),
    ).toEqual(['a', 'b'])
  })
})

describe('stateDeletionBlockers: vista previa de las cuatro condiciones de delete_vehicle_state', () => {
  it('sin vehículos, sin historial, sin autoasignación y no inicial: se puede borrar', () => {
    const model = build({
      states: [makeState({ id: 'a', sort_order: 10 })],
    })
    expect(stateDeletionBlockers(model.byId.get('a')!)).toEqual([])
  })

  it('la fase inicial nunca se puede borrar', () => {
    const model = build({
      states: [makeState({ id: 'a', sort_order: 10, is_initial: true })],
    })
    const blockers = stateDeletionBlockers(model.byId.get('a')!)
    expect(blockers.map((b) => b.key)).toEqual(['initial'])
  })

  it('junta las cuatro razones a la vez, cada una con su número', () => {
    const model = build({
      states: [makeState({ id: 'a', sort_order: 10, is_initial: true })],
      vehicleCounts: { a: 3 },
      historyCounts: { a: 7 },
      autoAssignCounts: { a: 2 },
    })
    const blockers = stateDeletionBlockers(model.byId.get('a')!)
    expect(blockers.map((b) => b.key)).toEqual([
      'initial',
      'vehicles',
      'history',
      'auto-assign',
    ])
    expect(blockers.map((b) => b.label)).toEqual([
      'Es la fase inicial: todo vehículo nuevo entra por acá.',
      '3 vehículos están acá ahora.',
      '7 vehículos la tienen en su historial.',
      '2 vehículos la usan para autoclasificación de subasta.',
    ])
  })

  it('singular cuando el número es uno', () => {
    const model = build({
      states: [makeState({ id: 'a', sort_order: 10 })],
      vehicleCounts: { a: 1 },
      historyCounts: { a: 1 },
      autoAssignCounts: { a: 1 },
    })
    const blockers = stateDeletionBlockers(model.byId.get('a')!)
    expect(blockers.map((b) => b.label)).toEqual([
      '1 vehículo está acá ahora.',
      '1 vehículo la tiene en su historial.',
      '1 vehículo la usa para autoclasificación de subasta.',
    ])
  })
})
