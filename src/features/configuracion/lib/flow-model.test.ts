import { describe, expect, it } from 'vitest'
import {
  applyOrderOverride,
  buildDocumentTypeCatalog,
  buildFlowModel,
  canDeleteDocumentType,
  flowDisplayOrder,
  formatRequirements,
  stateDeletionBlockers,
  type BuildFlowModelInput,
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

describe('buildFlowModel: una espera entre flujos (E1) no cambia nada', () => {
  // docs/flujos-por-origen.md §3.2: una espera es una fila `kind = 'wait'` de la
  // tabla de requisitos. Hasta E3 la pantalla no la muestra: el modelo tiene que dar
  // exactamente lo mismo con ella que sin ella (la cuenta de requisitos, los
  // bloqueantes, los avisos de «Revisar»), en los dos flujos.
  function makeWait(
    id: string,
    stateId: string,
    isBlocking: boolean,
  ): VehicleStateRequirement {
    return {
      ...makeRequirement(id, stateId, 'ignorado', isBlocking),
      kind: 'wait',
      document_type_id: null,
      wait_part_state_id: 'fase-de-repuestos',
    }
  }

  const states = [
    makeState({ id: 'a', sort_order: 10, is_initial: true }),
    makeState({ id: 'b', sort_order: 20 }),
    makeState({ id: 'c', sort_order: 30 }),
  ]
  const transitions = [
    makeTransition('t1', 'a', 'b'),
    makeTransition('t2', 'b', 'c'),
  ]
  const documentTypes = [makeDocType('d1', 'Factura')]

  it.each(['usa', 'parts'] as const)(
    'flujo %s: con una espera bloqueante el modelo es idéntico al de sin ella',
    (kind) => {
      const base = {
        kind,
        states,
        transitions,
        documentTypes,
        requirements: [makeRequirement('r1', 'b', 'd1', true)],
      }
      const sin = build(base)
      const con = build({
        ...base,
        requirements: [
          ...base.requirements,
          makeWait('w1', 'b', true),
          makeWait('w2', 'c', true),
        ],
      })
      expect(con).toEqual(sin)
    },
  )

  it('una fase que sólo tiene una espera sigue contando como «sin requisito»', () => {
    const sin = build({ states, transitions })
    const con = build({
      states,
      transitions,
      requirements: [makeWait('w1', 'c', true)],
    })
    expect(con.byId.get('c')?.requirements).toEqual([])
    expect(con.byId.get('c')?.blockingCount).toBe(0)
    expect(con.checks).toEqual(sin.checks)
  })

  it('el catálogo de tipos de documento no cuenta una espera (no tiene document_type_id)', () => {
    const waits = [makeWait('w1', 'b', true)]
    expect(buildDocumentTypeCatalog(documentTypes, waits, {})).toEqual(
      buildDocumentTypeCatalog(documentTypes, [], {}),
    )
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
