// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehicleState } from '@/types/database'
import {
  buildFlowModel,
  type FlowConnectionsInput,
  type FlowKind,
  type FlowRequirementRow,
  type FlowStateRef,
} from '@/features/configuracion/lib/flow-model'
import { StateRequirementsSection } from './state-requirements-section'

/**
 * «Qué pide para entrar» → «Espera» (E3, C6): con las fases de UN flujo el formulario es el de
 * siempre («Fase de USA a la que espera»); Repuestos, que puede esperar a USA **y** a China,
 * rotula cada opción con su flujo y el selector dice «Fase de otro flujo a la que espera».
 * `onAddWait` recibe sólo el id de la fase: la RPC resuelve a qué flujo pertenece.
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

function waitRow(
  over: Partial<FlowRequirementRow> & { id: string },
): FlowRequirementRow {
  return {
    state_id: 'p2',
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

const USA = [
  ref('v1', 'Subasta', 10, { flow: 'usa' }),
  ref('v2', 'En patio', 20, { flow: 'usa' }),
]
const CHINA = [
  ref('c1', 'Pagado', 10, { flow: 'china' }),
  ref('c2', 'Embarcada', 20, { flow: 'china' }),
]

describe('StateRequirementsSection — la espera a otro flujo', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.clearAllMocks()
  })

  function render({
    kind,
    offer,
    requirements = [],
    connections,
    onAddWait = vi.fn(),
  }: {
    kind: FlowKind
    offer: { flow: FlowKind; states: FlowStateRef[] } | null
    requirements?: FlowRequirementRow[]
    connections?: FlowConnectionsInput
    onAddWait?: (waitStateId: string) => void
  }) {
    const model = buildFlowModel({
      kind,
      states: [makeState({ id: 'p2', name: 'Listo', is_initial: true })],
      transitions: [],
      requirements,
      documentTypes: [],
      vehicleCounts: {},
      historyCounts: {},
      autoAssignCounts: {},
      durations: [],
      staleDefaultDays: 0,
      ...(connections ? { connections } : {}),
    })
    act(() => {
      root.render(
        <StateRequirementsSection
          kind={kind}
          vm={model.byId.get('p2')!}
          documentTypes={[]}
          canWrite
          busy={false}
          onAdd={() => {}}
          onSetBlocking={() => {}}
          onEditShape={() => {}}
          onRemove={() => {}}
          onRenameDocumentType={() => {}}
          waitOffer={offer}
          onAddWait={onAddWait}
        />,
      )
    })
    return onAddWait
  }

  function clickButton(text: string) {
    const button = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    )
    if (!button) {
      throw new Error(`No hay botón «${text}»`)
    }
    act(() => button.click())
  }

  function openWaitForm() {
    clickButton('Agregar')
    const radio = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ).find((b) => b.textContent?.trim() === 'Espera')!
    act(() => radio.click())
  }

  function picker(label: string) {
    const found = container.querySelector<HTMLSelectElement>(
      `select[aria-label="${label}"]`,
    )
    if (!found) {
      throw new Error(`No hay selector «${label}»`)
    }
    return found
  }

  const options = (select: HTMLSelectElement) =>
    Array.from(select.options).map((o) => [o.value, o.textContent])

  function choose(select: HTMLSelectElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLSelectElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(select, value)
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }

  describe('Repuestos, con USA y China', () => {
    const offer = { flow: 'usa' as const, states: [...USA, ...CHINA] }

    it('el selector dice «de otro flujo» y cada opción lleva su flujo', () => {
      render({ kind: 'parts', offer })
      openWaitForm()
      const select = picker('Fase de otro flujo a la que espera')
      expect(options(select)).toEqual([
        ['v1', 'Subasta (USA)'],
        ['v2', 'En patio (USA)'],
        ['c1', 'Pagado (China)'],
        ['c2', 'Embarcada (China)'],
      ])
    })

    it('explica que el repuesto espera a su vehículo de USA o a su unidad de China', () => {
      render({ kind: 'parts', offer })
      openWaitForm()
      expect(container.textContent).toContain(
        'El repuesto no entra a la fase hasta que su vehículo de USA o su unidad de China (según a cuál esté vinculado su proyecto) llegó a la fase elegida.',
      )
    })

    it('agregar una espera a una fase de China manda sólo el id (la RPC resuelve el flujo)', () => {
      const onAddWait = render({ kind: 'parts', offer })
      openWaitForm()
      choose(picker('Fase de otro flujo a la que espera'), 'c2')
      clickButton('Agregar')
      expect(onAddWait).toHaveBeenCalledTimes(1)
      expect(onAddWait).toHaveBeenCalledWith('c2')
    })

    it('agregar una espera a una fase de USA tampoco manda el flujo', () => {
      const onAddWait = render({ kind: 'parts', offer })
      openWaitForm()
      clickButton('Agregar')
      expect(onAddWait).toHaveBeenCalledWith('v1')
    })

    it('no ofrece las fases que la fase ya espera, sea del flujo que sea, y el texto no cambia', () => {
      render({
        kind: 'parts',
        offer,
        requirements: [
          waitRow({ id: 'w1', wait_china_state_id: 'c1' }),
          waitRow({ id: 'w2', wait_vehicle_state_id: 'v2' }),
        ],
        connections: {
          otherKind: 'usa',
          otherStates: [...USA, ...CHINA],
          incomingWaits: [],
        },
      })
      openWaitForm()
      const select = picker('Fase de otro flujo a la que espera')
      expect(options(select)).toEqual([
        ['v1', 'Subasta (USA)'],
        ['c2', 'Embarcada (China)'],
      ])
    })

    it('si ya espera a todas las de un flujo, el rótulo sigue siendo el de varios flujos', () => {
      render({
        kind: 'parts',
        offer,
        requirements: [
          waitRow({ id: 'w1', wait_vehicle_state_id: 'v1' }),
          waitRow({ id: 'w2', wait_vehicle_state_id: 'v2' }),
        ],
        connections: {
          otherKind: 'usa',
          otherStates: [...USA, ...CHINA],
          incomingWaits: [],
        },
      })
      openWaitForm()
      expect(options(picker('Fase de otro flujo a la que espera'))).toEqual([
        ['c1', 'Pagado (China)'],
        ['c2', 'Embarcada (China)'],
      ])
    })

    it('una espera ya creada a una fase de China dice «su unidad», no «su vehículo»', () => {
      render({
        kind: 'parts',
        offer,
        requirements: [
          waitRow({
            id: 'w1',
            wait_china_state_id: 'c2',
            is_blocking: true,
          }),
        ],
        connections: {
          otherKind: 'usa',
          otherStates: [...USA, ...CHINA],
          incomingWaits: [],
        },
      })
      expect(container.textContent).toContain('Espera a «Embarcada» de China')
      expect(container.textContent).toContain(
        'Ningún repuesto entra a «Listo» hasta que su unidad llegó a «Embarcada» de China.',
      )
    })

    it('una espera ya creada a una fase de USA sigue diciendo «su vehículo»', () => {
      render({
        kind: 'parts',
        offer,
        requirements: [
          waitRow({
            id: 'w1',
            wait_vehicle_state_id: 'v2',
            is_blocking: true,
          }),
        ],
        connections: {
          otherKind: 'usa',
          otherStates: [...USA, ...CHINA],
          incomingWaits: [],
        },
      })
      expect(container.textContent).toContain(
        'Ningún repuesto entra a «Listo» hasta que su vehículo llegó a «En patio» de USA.',
      )
    })
  })

  describe('con las fases de un solo flujo: lo de siempre', () => {
    it('Repuestos con sólo USA: «Fase de USA a la que espera», opciones «(USA)» y el texto del vehículo', () => {
      render({
        kind: 'parts',
        // Las fases de USA sin `flow`: son las del `otherKind`, como antes de C6.
        offer: {
          flow: 'usa',
          states: [ref('v1', 'Subasta', 10), ref('v2', 'En patio', 20)],
        },
      })
      openWaitForm()
      expect(options(picker('Fase de USA a la que espera'))).toEqual([
        ['v1', 'Subasta (USA)'],
        ['v2', 'En patio (USA)'],
      ])
      expect(container.textContent).toContain(
        'El repuesto no entra a la fase hasta que su vehículo llegó a la fase elegida de USA.',
      )
    })

    it('Repuestos con sólo China: «Fase de China a la que espera» y habla de la unidad', () => {
      render({ kind: 'parts', offer: { flow: 'china', states: CHINA } })
      openWaitForm()
      expect(options(picker('Fase de China a la que espera'))).toEqual([
        ['c1', 'Pagado (China)'],
        ['c2', 'Embarcada (China)'],
      ])
      expect(container.textContent).toContain(
        'El repuesto no entra a la fase hasta que su unidad llegó a la fase elegida de China.',
      )
    })

    it('China espera a Repuestos: «Fase de Repuestos a la que espera» y habla de los repuestos en curso', () => {
      const onAddWait = render({
        kind: 'china',
        offer: {
          flow: 'parts',
          states: [ref('p1', 'Pedido', 10), ref('p9', 'Instalado', 20)],
        },
      })
      openWaitForm()
      choose(picker('Fase de Repuestos a la que espera'), 'p9')
      expect(container.textContent).toContain(
        'La unidad no entra a la fase hasta que todos sus repuestos en curso llegaron a la fase elegida de Repuestos: no cuentan los de stock ni los que terminaron sin llegar.',
      )
      clickButton('Agregar')
      expect(onAddWait).toHaveBeenCalledWith('p9')
    })

    it('USA espera a Repuestos: el texto es el del vehículo', () => {
      render({
        kind: 'usa',
        offer: { flow: 'parts', states: [ref('p1', 'Pedido', 10)] },
      })
      openWaitForm()
      expect(container.textContent).toContain(
        'El vehículo no entra a la fase hasta que todos sus repuestos en curso llegaron a la fase elegida de Repuestos: no cuentan los de stock ni los que terminaron sin llegar.',
      )
    })
  })
})
