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
import { FlowConnectionsBlock } from './flow-connections-block'

/**
 * El bloque «Conexiones» (E3, C6): sus textos nombran lo que recorre el flujo («el vehículo»,
 * «la unidad») y a los flujos de la otra punta (uno solo, salvo Repuestos, que mira a USA y a
 * China). Con un solo flujo, los textos son los de siempre.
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

function row(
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

const USA_STATES = [
  makeState({ id: 'v1', name: 'Subasta', sort_order: 10, is_initial: true }),
  makeState({ id: 'v2', name: 'En patio', sort_order: 20 }),
]
const CHINA_STATES = [
  makeState({ id: 'c1', name: 'Pagado', sort_order: 10, is_initial: true }),
  makeState({ id: 'c2', name: 'Embarcada', sort_order: 20 }),
]
const PARTS_STATES = [
  makeState({ id: 'p1', name: 'Pedido', sort_order: 10, is_initial: true }),
  makeState({ id: 'p2', name: 'Instalado', sort_order: 20 }),
]
const PART_REFS = [ref('p1', 'Pedido', 10), ref('p2', 'Instalado', 20)]
const OTHER_VEHICLES: FlowStateRef[] = [
  ref('v1', 'Subasta', 10, { flow: 'usa' }),
  ref('v2', 'En patio', 20, { flow: 'usa', countsAsArrival: true }),
  ref('c1', 'Pagado', 10, { flow: 'china' }),
  ref('c2', 'Embarcada', 20, { flow: 'china' }),
]

describe('FlowConnectionsBlock', () => {
  let container: HTMLDivElement
  let root: Root
  let errors: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    errors.mockRestore()
  })

  async function render({
    kind,
    states,
    requirements = [],
    connections,
    canWrite = true,
    viewableFlows = ['usa', 'china', 'parts'],
    onSetArrival = vi.fn(),
  }: {
    kind: FlowKind
    states: VehicleState[]
    requirements?: FlowRequirementRow[]
    connections: FlowConnectionsInput
    canWrite?: boolean
    viewableFlows?: FlowKind[]
    onSetArrival?: (stateId: string | null) => void
  }) {
    const model = buildFlowModel({
      kind,
      states,
      transitions: [],
      requirements,
      documentTypes: [],
      vehicleCounts: {},
      historyCounts: {},
      autoAssignCounts: {},
      durations: [],
      staleDefaultDays: 0,
      connections,
    })
    await act(async () => {
      root.render(
        <FlowConnectionsBlock
          kind={kind}
          connections={model.connections}
          states={states}
          canWrite={canWrite}
          busy={false}
          viewableFlows={viewableFlows}
          onSelectState={() => {}}
          onSetArrival={onSetArrival}
        />,
      )
      await Promise.resolve()
    })
    return onSetArrival
  }

  const text = () => container.textContent ?? ''
  const duplicatedKeys = () =>
    errors.mock.calls.filter((c: unknown[]) =>
      String(c[0]).includes('same key'),
    )

  describe('USA: los textos de siempre', () => {
    it('la fase de llegada habla del vehículo', async () => {
      await render({
        kind: 'usa',
        states: [
          USA_STATES[0]!,
          { ...USA_STATES[1]!, counts_as_parts_arrival: true },
        ],
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [],
        },
      })
      expect(container.querySelector('label')?.textContent).toBe(
        'Fase de llegada del vehículo',
      )
      expect(text()).toContain(
        'El módulo de repuestos da por llegado el vehículo cuando entra a esta fase: de ahí sale la fecha que ve cada proyecto. Sólo una fase puede contar.',
      )
      expect(text()).toContain(
        'La fecha es la primera vez que un vehículo entra a esta fase: reordenar las fases no la cambia. Un vehículo que ya la pasó sin pisarla se muestra como «pasó, sin fecha registrada».',
      )
    })

    it('una fase de llegada jubilada avisa con «ningún vehículo»', async () => {
      await render({
        kind: 'usa',
        states: [
          USA_STATES[0]!,
          {
            ...USA_STATES[1]!,
            counts_as_parts_arrival: true,
            is_active: false,
          },
        ],
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [],
        },
      })
      expect(text()).toContain(
        'Esta fase está jubilada: ningún vehículo puede entrar a ella, así que los proyectos nuevos nunca tendrán fecha de llegada.',
      )
    })

    it('sin esperas dice «Repuestos» en los dos sentidos', async () => {
      await render({
        kind: 'usa',
        states: USA_STATES,
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [],
        },
      })
      expect(text()).toContain(
        'Ninguna fase de este flujo espera a una fase de Repuestos.',
      )
      expect(text()).toContain(
        'Ninguna fase de Repuestos espera a una fase de este flujo.',
      )
    })

    it('el pie nombra la pestaña de Repuestos y su clave', async () => {
      await render({
        kind: 'usa',
        states: USA_STATES,
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [
            { id: 'x1', stateId: 'p1', isBlocking: true, waitStateId: 'v2' },
          ],
        },
      })
      expect(text()).toContain(
        'Se ven acá y se editan en la pestaña de Repuestos, con flows.parts.write.',
      )
    })
  })

  describe('China: habla de la unidad', () => {
    const china = (marked: string | null = null) =>
      CHINA_STATES.map((s) =>
        s.id === marked ? { ...s, counts_as_parts_arrival: true } : s,
      )

    it('ofrece la fase de llegada, con los textos de una unidad', async () => {
      await render({
        kind: 'china',
        states: china('c2'),
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [],
        },
      })
      expect(container.querySelector('label')?.textContent).toBe(
        'Fase de llegada de la unidad',
      )
      expect(text()).toContain(
        'El módulo de repuestos da por llegada la unidad cuando entra a esta fase: de ahí sale la fecha que ve cada proyecto. Sólo una fase puede contar.',
      )
      expect(text()).toContain(
        'La fecha es la primera vez que una unidad entra a esta fase: reordenar las fases no la cambia. Una unidad que ya la pasó sin pisarla se muestra como «pasó, sin fecha registrada».',
      )
      expect(
        container.querySelector<HTMLSelectElement>('#flow-arrival-phase')
          ?.value,
      ).toBe('c2')
    })

    it('elegir una fase la marca y «Ninguna» desmarca', async () => {
      const onSetArrival = vi.fn()
      await render({
        kind: 'china',
        states: china('c2'),
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [],
        },
        onSetArrival,
      })
      const picker = container.querySelector<HTMLSelectElement>(
        '#flow-arrival-phase',
      )!
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype,
        'value',
      )!.set!
      await act(async () => {
        setter.call(picker, 'c1')
        picker.dispatchEvent(new Event('change', { bubbles: true }))
        await Promise.resolve()
      })
      expect(onSetArrival).toHaveBeenLastCalledWith('c1')
      await act(async () => {
        setter.call(picker, '')
        picker.dispatchEvent(new Event('change', { bubbles: true }))
        await Promise.resolve()
      })
      expect(onSetArrival).toHaveBeenLastCalledWith(null)
    })

    it('una fase de llegada jubilada avisa con «ninguna unidad»', async () => {
      await render({
        kind: 'china',
        states: [
          CHINA_STATES[0]!,
          {
            ...CHINA_STATES[1]!,
            counts_as_parts_arrival: true,
            is_active: false,
          },
        ],
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [],
        },
      })
      expect(text()).toContain(
        'Esta fase está jubilada: ninguna unidad puede entrar a ella, así que los proyectos nuevos nunca tendrán fecha de llegada.',
      )
    })

    it('sin permiso se ve cuál cuenta, sin selector', async () => {
      await render({
        kind: 'china',
        states: china('c2'),
        canWrite: false,
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [],
        },
      })
      expect(container.querySelector('select')).toBeNull()
      expect(container.querySelector('#flow-arrival-phase')?.textContent).toBe(
        '«Embarcada»',
      )
    })

    it('«Llegó el vehículo» de Repuestos cuelga de la fase de llegada de China, y lo esperan con enlace a la pestaña de Repuestos', async () => {
      await render({
        kind: 'china',
        states: china('c2'),
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [
            { id: 'x1', stateId: 'p2', isBlocking: true, waitStateId: null },
            { id: 'x2', stateId: 'p1', isBlocking: false, waitStateId: 'c1' },
          ],
        },
      })
      expect(text()).toContain('Esperan a este flujo… (2)')
      expect(text()).toContain(
        '«Instalado» de Repuestos espera «Llegó el vehículo» («Embarcada»)',
      )
      expect(text()).toContain('«Pedido» de Repuestos espera a «Pagado»')
      const hrefs = Array.from(container.querySelectorAll('a')).map((a) =>
        a.getAttribute('href'),
      )
      expect(hrefs).toEqual([
        '/configuracion/flujos?flujo=repuestos&fase=p1',
        '/configuracion/flujos?flujo=repuestos&fase=p2',
      ])
      expect(text()).toContain(
        'Se ven acá y se editan en la pestaña de Repuestos, con flows.parts.write.',
      )
    })

    it('sin acceso a la pestaña de Repuestos las ve igual, sin enlace', async () => {
      await render({
        kind: 'china',
        states: china('c2'),
        viewableFlows: ['china'],
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [
            { id: 'x2', stateId: 'p1', isBlocking: false, waitStateId: 'c1' },
          ],
        },
      })
      expect(container.querySelector('a')).toBeNull()
      expect(text()).toContain('«Pedido» de Repuestos espera a «Pagado»')
    })

    it('«Este flujo espera a…» lista las esperas de China a Repuestos', async () => {
      await render({
        kind: 'china',
        states: china(null),
        requirements: [
          row({
            id: 'w1',
            state_id: 'c2',
            wait_part_state_id: 'p2',
            is_blocking: true,
          }),
        ],
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [],
        },
      })
      expect(text()).toContain('Este flujo espera a… (1)')
      expect(text()).toContain('«Embarcada» espera a «Instalado» de Repuestos')
      expect(text()).toContain('bloquea')
    })
  })

  describe('Repuestos: dos flujos de vehículos al otro lado', () => {
    const connections = (
      incomingWaits: FlowConnectionsInput['incomingWaits'] = [],
      otherStates = OTHER_VEHICLES,
    ): FlowConnectionsInput => ({
      otherKind: 'usa',
      otherStates,
      incomingWaits,
    })

    it('sin esperas nombra a los dos flujos, en los dos sentidos', async () => {
      await render({
        kind: 'parts',
        states: PARTS_STATES,
        connections: connections(),
      })
      expect(text()).toContain(
        'Ninguna fase de este flujo espera a una fase de USA ni de China.',
      )
      expect(text()).toContain(
        'Ninguna fase de USA ni de China espera a una fase de este flujo.',
      )
      // Repuestos no tiene fase de llegada que elegir.
      expect(container.querySelector('#flow-arrival-phase')).toBeNull()
    })

    it('el pie lista los flujos que esperan, cada uno con su clave', async () => {
      await render({
        kind: 'parts',
        states: PARTS_STATES,
        connections: connections([
          {
            id: 'a',
            stateId: 'v1',
            isBlocking: true,
            waitStateId: 'p2',
            flow: 'usa',
          },
          {
            id: 'b',
            stateId: 'c2',
            isBlocking: false,
            waitStateId: 'p2',
            flow: 'china',
          },
        ]),
      })
      expect(text()).toContain('Esperan a este flujo… (2)')
      expect(text()).toContain('«Subasta» de USA espera a «Instalado»')
      expect(text()).toContain('«Embarcada» de China espera a «Instalado»')
      expect(text()).toContain(
        'Se ven acá y se editan en la pestaña de USA y China, con logistics.state_config.write y flows.china.write.',
      )
    })

    it('si sólo espera uno de los dos flujos, el pie nombra a ése', async () => {
      await render({
        kind: 'parts',
        states: PARTS_STATES,
        connections: connections([
          {
            id: 'b',
            stateId: 'c2',
            isBlocking: false,
            waitStateId: 'p2',
            flow: 'china',
          },
        ]),
      })
      expect(text()).toContain(
        'Se ven acá y se editan en la pestaña de China, con flows.china.write.',
      )
    })

    it('«Llegó el vehículo» es un enlace por flujo, con la llegada marcada de cada uno o el aviso de que no la tiene, sin claves repetidas', async () => {
      await render({
        kind: 'parts',
        states: PARTS_STATES,
        requirements: [
          row({
            id: 'f1',
            state_id: 'p2',
            kind: 'field',
            field_key: 'project.vehicle_arrived',
            is_blocking: true,
          }),
        ],
        connections: connections(),
      })
      expect(text()).toContain('Este flujo espera a… (2)')
      expect(text()).toContain(
        '«Instalado» espera «Llegó el vehículo» (a la fase de llegada «En patio» de USA)',
      )
      expect(text()).toContain(
        '«Instalado» espera «Llegó el vehículo» (China no tiene fase de llegada marcada)',
      )
      expect(duplicatedKeys()).toEqual([])
    })

    it('enlaza cada fase que espera a la pestaña de su flujo', async () => {
      await render({
        kind: 'parts',
        states: PARTS_STATES,
        connections: connections([
          {
            id: 'a',
            stateId: 'v1',
            isBlocking: true,
            waitStateId: 'p2',
            flow: 'usa',
          },
          {
            id: 'b',
            stateId: 'c2',
            isBlocking: false,
            waitStateId: 'p2',
            flow: 'china',
          },
        ]),
      })
      expect(
        Array.from(container.querySelectorAll('a')).map((a) =>
          a.getAttribute('href'),
        ),
      ).toEqual([
        '/configuracion/flujos?flujo=usa&fase=v1',
        '/configuracion/flujos?flujo=china&fase=c2',
      ])
    })

    it('con las fases de un solo flujo los textos son los de siempre', async () => {
      await render({
        kind: 'parts',
        states: PARTS_STATES,
        connections: {
          otherKind: 'usa',
          otherStates: [ref('v1', 'Subasta', 10), ref('v2', 'En patio', 20)],
          incomingWaits: [
            { id: 'a', stateId: 'v1', isBlocking: true, waitStateId: 'p2' },
          ],
        },
      })
      expect(text()).toContain(
        'Se ven acá y se editan en la pestaña de USA, con logistics.state_config.write.',
      )
    })
  })
})
