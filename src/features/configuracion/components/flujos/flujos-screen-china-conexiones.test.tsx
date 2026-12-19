// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouter } from 'next/navigation'
import type { VehicleState } from '@/types/database'
import type { FlujosData } from '@/features/configuracion/queries/flujos'
import type {
  FlowConnectionsInput,
  FlowKind,
  FlowRequirementRow,
  FlowStateRef,
} from '@/features/configuracion/lib/flow-model'
import { NO_FLOW_ROLE_GRANTS } from '@/features/configuracion/lib/flow-role-rules'
import { resolveFlowRules } from '@/features/configuracion/lib/flow-rules'
import { FlujosScreen, type FlujosActions } from './flujos-screen'

/**
 * La pantalla de las conexiones de China (C6 de `docs/DECISIONES.md` › «Flujos por origen»):
 * la fase de llegada de la unidad, las esperas de China a Repuestos y de Repuestos a China (con
 * Repuestos mirando a USA **y** a China), «Esperan a este flujo…», «Revisar» y el borrado de una
 * fase de China esperada, integrados en `FlujosScreen`.
 */

vi.mock('next/navigation', () => ({ useRouter: vi.fn() }))

const UPDATED_AT = '2026-10-04T12:00:00Z'

function makeState(over: Partial<VehicleState> & { id: string }): VehicleState {
  return {
    name: over.id,
    color: '#1d4ed8',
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
    updated_at: '2026-01-02T00:00:00Z',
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

const CHINA_STATES = [
  makeState({
    id: 'c-pagado',
    name: 'Pagado',
    sort_order: 10,
    is_initial: true,
  }),
  makeState({
    id: 'c-embarcada',
    name: 'Embarcada',
    sort_order: 20,
    counts_as_parts_arrival: true,
    updated_at: '2026-02-02T00:00:00Z',
  }),
  makeState({ id: 'c-entregada', name: 'Entregada', sort_order: 30 }),
]
const PART_STATES = [
  makeState({
    id: 'p-pedido',
    name: 'Pedido',
    sort_order: 10,
    is_initial: true,
  }),
  makeState({ id: 'p-instalado', name: 'Instalado', sort_order: 20 }),
]
const PART_REFS = [
  ref('p-pedido', 'Pedido', 10),
  ref('p-instalado', 'Instalado', 20),
  ref('p-viejo', 'Viejo', 25, { isActive: false }),
]
const VEHICLE_REFS = [
  ref('v-subasta', 'Subasta', 10, { flow: 'usa' }),
  ref('v-patio', 'En patio', 20, { flow: 'usa', countsAsArrival: true }),
  ref('c-pagado', 'Pagado', 10, { flow: 'china' }),
  ref('c-embarcada', 'Embarcada', 20, { flow: 'china', countsAsArrival: true }),
  ref('c-entregada', 'Entregada', 30, { flow: 'china' }),
]

function makeData(
  states: VehicleState[],
  requirements: FlowRequirementRow[],
  connections: FlowConnectionsInput,
): FlujosData {
  return {
    states,
    transitions: [],
    requirements,
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    documentUsageCounts: {},
    documentReferenceCounts: {},
    connections,
    roleGrants: NO_FLOW_ROLE_GRANTS,
    durations: [],
    staleDefaultDays: 0,
  }
}

const ok = () => Promise.resolve({ ok: true as const })

function makeActions(over: Partial<FlujosActions> = {}): FlujosActions {
  return {
    onCreate: ok,
    onUpdate: ok,
    onAddTransition: ok,
    onRemoveTransition: ok,
    onSetStateRoleRule: ok,
    onDelete: ok,
    onAddRequirement: ok,
    onAddWait: ok,
    onSetRequirementBlocking: ok,
    onSetRequirementShape: ok,
    onRemoveRequirement: ok,
    onReorder: ok,
    onSetFlowRule: ok,
    ...over,
  }
}

describe('FlujosScreen — las conexiones de China (C6)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.mocked(useRouter).mockReturnValue({
      refresh: vi.fn(),
      push: vi.fn(),
      replace: vi.fn(),
    } as unknown as ReturnType<typeof useRouter>)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  async function render({
    kind = 'china',
    states = CHINA_STATES,
    requirements = [],
    connections = {
      otherKind: 'parts',
      otherStates: PART_REFS,
      incomingWaits: [],
    },
    actions = makeActions(),
    canWrite = true,
    viewableFlows = ['usa', 'china', 'parts'],
  }: {
    kind?: FlowKind
    states?: VehicleState[]
    requirements?: FlowRequirementRow[]
    connections?: FlowConnectionsInput
    actions?: FlujosActions
    canWrite?: boolean
    viewableFlows?: FlowKind[]
  } = {}) {
    await act(async () => {
      root.render(
        <FlujosScreen
          kind={kind}
          settings={{ rules: resolveFlowRules(kind), updatedAt: UPDATED_AT }}
          data={makeData(states, requirements, connections)}
          audit={[]}
          canWrite={canWrite}
          canWriteCatalog={false}
          showUsa={false}
          viewableFlows={viewableFlows}
          actions={actions}
        />,
      )
      await Promise.resolve()
    })
  }

  async function click(el: HTMLElement) {
    await act(async () => {
      el.click()
      await Promise.resolve()
    })
  }

  function buttonByText(text: string, scope: ParentNode = container) {
    const found = Array.from(scope.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    )
    if (!found) {
      throw new Error(`No hay botón «${text}»`)
    }
    return found
  }

  async function selectPhase(name: string) {
    const node = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(name),
    )
    if (!node) {
      throw new Error(`No hay nodo «${name}»`)
    }
    await click(node)
  }

  async function chooseRadio(text: string) {
    const radio = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ).find((b) => b.textContent?.trim() === text)
    if (!radio) {
      throw new Error(`No hay opción «${text}»`)
    }
    await click(radio)
  }

  function select(label: string): HTMLSelectElement {
    const found = container.querySelector<HTMLSelectElement>(
      `select[aria-label="${label}"]`,
    )
    if (!found) {
      throw new Error(`No hay selector «${label}»`)
    }
    return found
  }

  async function changeSelect(el: HTMLSelectElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLSelectElement.prototype,
      'value',
    )!.set!
    await act(async () => {
      setter.call(el, value)
      el.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
    })
  }

  const connectionsBlock = () =>
    container.querySelector('[aria-labelledby="flow-connections-title"]')!

  describe('la fase de llegada de la unidad', () => {
    it('el bloque «Conexiones» ofrece «Fase de llegada de la unidad» con la marcada', async () => {
      await render()
      const block = connectionsBlock()
      expect(block.querySelector('label')?.textContent).toBe(
        'Fase de llegada de la unidad',
      )
      expect(
        block.querySelector<HTMLSelectElement>('#flow-arrival-phase')?.value,
      ).toBe('c-embarcada')
      expect(block.textContent).toContain(
        'da por llegada la unidad cuando entra a esta fase',
      )
    })

    it('elegir otra fase la marca con el updated_at de ésa; «Ninguna» desmarca la actual con el suyo', async () => {
      const onUpdate = vi.fn(
        (_id: string, _patch: object, _expected?: string) => ok(),
      )
      await render({ actions: makeActions({ onUpdate }) })
      const picker = container.querySelector<HTMLSelectElement>(
        '#flow-arrival-phase',
      )!

      await changeSelect(picker, 'c-entregada')
      expect(onUpdate).toHaveBeenLastCalledWith(
        'c-entregada',
        { counts_as_parts_arrival: true },
        '2026-01-02T00:00:00Z',
      )

      await changeSelect(picker, '')
      expect(onUpdate).toHaveBeenLastCalledWith(
        'c-embarcada',
        { counts_as_parts_arrival: false },
        '2026-02-02T00:00:00Z',
      )
    })

    it('sin ninguna marcada, el selector arranca en «Ninguna» y sin el aviso de fecha', async () => {
      await render({
        states: CHINA_STATES.map((s) => ({
          ...s,
          counts_as_parts_arrival: false,
          allows_container_assignment: true,
        })),
      })
      const picker = container.querySelector<HTMLSelectElement>(
        '#flow-arrival-phase',
      )!
      expect(picker.value).toBe('')
      expect(connectionsBlock().textContent).not.toContain(
        'La fecha es la primera vez',
      )
    })

    it('el inspector de una fase de China no tiene casilla de llegada (vive en «Conexiones»)', async () => {
      await render()
      await selectPhase('Embarcada')
      expect(container.textContent).not.toContain('Llegada para repuestos')
    })
  })

  describe('China espera a Repuestos', () => {
    it('«Espera» se ofrece en «Qué pide para entrar», con las fases activas de Repuestos', async () => {
      const onAddWait = vi.fn((_stateId: string, _waitStateId: string) => ok())
      await render({ actions: makeActions({ onAddWait }) })
      await selectPhase('Entregada')
      await click(buttonByText('Agregar'))
      await chooseRadio('Espera')

      const picker = select('Fase de Repuestos a la que espera')
      // «Viejo» está jubilada: no se ofrece como destino nuevo.
      expect(Array.from(picker.options).map((o) => o.textContent)).toEqual([
        'Pedido (Repuestos)',
        'Instalado (Repuestos)',
      ])
      expect(container.textContent).toContain(
        'La unidad no entra a la fase hasta que todos sus repuestos en curso llegaron a la fase elegida de Repuestos',
      )
      await changeSelect(picker, 'p-instalado')
      await click(buttonByText('Agregar'))
      expect(onAddWait).toHaveBeenCalledWith('c-entregada', 'p-instalado')
    })

    it('sin `onAddWait` no se ofrece «Espera» (el comportamiento de antes de C6)', async () => {
      const { onAddWait: _omit, ...withoutWait } = makeActions()
      await render({ actions: withoutWait })
      await selectPhase('Entregada')
      await click(buttonByText('Agregar'))
      expect(
        Array.from(container.querySelectorAll('[role="radio"]')).map((r) =>
          r.textContent?.trim(),
        ),
      ).not.toContain('Espera')
    })

    it('la espera creada se ve con su nombre; hacerla bloquear dice qué frena a las unidades', async () => {
      const onSetRequirementBlocking = vi.fn(ok)
      await render({
        actions: makeActions({ onSetRequirementBlocking }),
        requirements: [
          makeRow({
            id: 'w1',
            state_id: 'c-entregada',
            wait_part_state_id: 'p-instalado',
          }),
        ],
      })
      await selectPhase('Entregada')
      expect(container.textContent).toContain(
        'Espera a «Instalado» de Repuestos',
      )
      await click(buttonByText('Hacer que bloquee'))
      expect(document.body.textContent).toContain(
        'Al marcarla como bloqueante, ninguna unidad va a poder entrar a esta fase hasta que sus repuestos en curso lleguen a «Instalado» de Repuestos',
      )
      await click(buttonByText('Sí, que bloquee', document.body))
      expect(onSetRequirementBlocking).toHaveBeenCalledWith('w1', true)
    })

    it('«Este flujo espera a…» la lista en Conexiones', async () => {
      await render({
        requirements: [
          makeRow({
            id: 'w1',
            state_id: 'c-entregada',
            wait_part_state_id: 'p-instalado',
            is_blocking: true,
          }),
        ],
      })
      expect(connectionsBlock().textContent).toContain(
        'Este flujo espera a… (1)',
      )
      expect(connectionsBlock().textContent).toContain(
        '«Entregada» espera a «Instalado» de Repuestos',
      )
    })
  })

  describe('Repuestos espera a China: «Esperan a este flujo…»', () => {
    const incoming = [
      {
        id: 'x1',
        stateId: 'p-pedido',
        isBlocking: true,
        waitStateId: 'c-pagado',
      },
      {
        id: 'x2',
        stateId: 'p-instalado',
        isBlocking: false,
        waitStateId: 'c-pagado',
      },
      // «Llegó el vehículo»: espera a la fase de llegada de China («Embarcada»).
      {
        id: 'x3',
        stateId: 'p-instalado',
        isBlocking: true,
        waitStateId: null,
      },
    ]

    it('se ven con enlace a la pestaña de Repuestos, sin controles', async () => {
      await render({
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: incoming,
        },
      })
      const block = connectionsBlock()
      expect(block.textContent).toContain('Esperan a este flujo… (3)')
      expect(block.textContent).toContain(
        '«Pedido» de Repuestos espera a «Pagado»',
      )
      expect(block.textContent).toContain(
        '«Instalado» de Repuestos espera «Llegó el vehículo» («Embarcada»)',
      )
      expect(
        Array.from(block.querySelectorAll('a')).map((a) =>
          a.getAttribute('href'),
        ),
      ).toContain('/configuracion/flujos?flujo=repuestos&fase=p-pedido')
      expect(block.textContent).toContain(
        'se editan en la pestaña de Repuestos, con flows.parts.write',
      )
    })

    it('quien no puede ver la pestaña de Repuestos las ve sin enlace', async () => {
      await render({
        viewableFlows: ['china'],
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: incoming,
        },
      })
      expect(connectionsBlock().querySelector('a')).toBeNull()
      expect(connectionsBlock().textContent).toContain(
        '«Pedido» de Repuestos espera a «Pagado»',
      )
    })

    it('el inspector de la fase esperada cuenta cuántas la esperan y no deja borrarla: sólo jubilarla', async () => {
      const onDelete = vi.fn(ok)
      // Las dos esperan a «Entregada» (la inicial «Pagado» ya no se borra por otro motivo).
      const awaiting = incoming
        .slice(0, 2)
        .map((w) => ({ ...w, waitStateId: 'c-entregada' }))
      await render({
        actions: makeActions({ onDelete }),
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: awaiting,
        },
      })
      await selectPhase('Entregada')
      expect(container.textContent).toContain('La esperan otras fases')
      expect(container.textContent).toContain(
        'La esperan 2 fases de otros flujos',
      )
      expect(container.textContent).toContain('No se puede borrar')
      expect(container.textContent).toContain(
        'La esperan 2 fases de Repuestos («Pedido», «Instalado»)',
      )
      expect(() => buttonByText('Borrar fase')).toThrow()
      const links = Array.from(
        container.querySelectorAll<HTMLAnchorElement>('a[href*="fase=p-"]'),
      ).map((a) => a.getAttribute('href'))
      expect(links).toEqual(
        expect.arrayContaining([
          '/configuracion/flujos?flujo=repuestos&fase=p-pedido',
          '/configuracion/flujos?flujo=repuestos&fase=p-instalado',
        ]),
      )
      await click(buttonByText('Jubilar en su lugar'))
      expect(document.body.textContent).toContain(
        'No se puede borrar «Entregada»: La esperan 2 fases de Repuestos',
      )
      expect(onDelete).not.toHaveBeenCalled()
    })

    it('«Llegó el vehículo» no impide borrar la fase de llegada de China', async () => {
      await render({
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [incoming[2]!],
        },
      })
      await selectPhase('Embarcada')
      expect(container.textContent).not.toContain('La esperan otras fases')
    })
  })

  describe('«Revisar»', () => {
    it('un abrazo mortal armado a propósito con una fase de China aparece', async () => {
      // «Entregada» (China) espera —bloqueando— a «Instalado», y «Instalado» espera —bloqueando—
      // a que la unidad llegue a «Entregada».
      await render({
        requirements: [
          makeRow({
            id: 'w1',
            state_id: 'c-entregada',
            wait_part_state_id: 'p-instalado',
            is_blocking: true,
          }),
        ],
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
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
      expect(container.textContent).toContain(
        'Esperas cruzadas: «Entregada» (China) espera a «Instalado» (Repuestos) y ésa espera a «Entregada» (China): se frenan entre sí',
      )
    })

    it('una espera de China a una fase jubilada de Repuestos aparece', async () => {
      await render({
        requirements: [
          makeRow({
            id: 'w1',
            state_id: 'c-entregada',
            wait_part_state_id: 'p-viejo',
            is_blocking: true,
          }),
        ],
      })
      expect(container.textContent).toContain(
        '«Entregada» espera a «Viejo» de Repuestos, que está jubilada',
      )
    })

    it('sin esperas no hay avisos de esperas', async () => {
      await render()
      expect(container.textContent).not.toContain('Esperas cruzadas')
      expect(container.textContent).not.toContain('que está jubilada')
    })
  })

  describe('la pestaña Repuestos, con USA y China', () => {
    const connections = (
      incomingWaits: FlowConnectionsInput['incomingWaits'] = [],
    ): FlowConnectionsInput => ({
      otherKind: 'usa',
      otherStates: VEHICLE_REFS,
      incomingWaits,
    })

    it('«Espera» ofrece las fases de los dos flujos, cada una con el suyo, y manda sólo el id', async () => {
      const onAddWait = vi.fn((_stateId: string, _waitStateId: string) => ok())
      await render({
        kind: 'parts',
        states: PART_STATES,
        connections: connections(),
        actions: makeActions({ onAddWait }),
      })
      await selectPhase('Instalado')
      await click(buttonByText('Agregar'))
      await chooseRadio('Espera')

      const picker = select('Fase de otro flujo a la que espera')
      expect(Array.from(picker.options).map((o) => o.textContent)).toEqual([
        'Subasta (USA)',
        'En patio (USA)',
        'Pagado (China)',
        'Embarcada (China)',
        'Entregada (China)',
      ])
      await changeSelect(picker, 'c-embarcada')
      await click(buttonByText('Agregar'))
      expect(onAddWait).toHaveBeenCalledWith('p-instalado', 'c-embarcada')
    })

    it('hacer bloquear una espera a una fase de China habla de «su unidad»', async () => {
      await render({
        kind: 'parts',
        states: PART_STATES,
        requirements: [
          makeRow({
            id: 'w1',
            state_id: 'p-instalado',
            wait_china_state_id: 'c-embarcada',
          }),
        ],
        connections: connections(),
      })
      await selectPhase('Instalado')
      expect(container.textContent).toContain('Espera a «Embarcada» de China')
      await click(buttonByText('Hacer que bloquee'))
      expect(document.body.textContent).toContain(
        'Al marcarla como bloqueante, ningún repuesto va a poder entrar a esta fase hasta que su unidad llegue a «Embarcada» de China',
      )
    })

    it('Conexiones: sin esperas nombra a USA y a China en los dos sentidos', async () => {
      await render({
        kind: 'parts',
        states: PART_STATES,
        connections: connections(),
      })
      const text = connectionsBlock().textContent
      expect(text).toContain(
        'Ninguna fase de este flujo espera a una fase de USA ni de China.',
      )
      expect(text).toContain(
        'Ninguna fase de USA ni de China espera a una fase de este flujo.',
      )
      // Repuestos no tiene fase de llegada que elegir.
      expect(container.textContent).not.toContain('Fase de llegada')
    })

    it('Conexiones: «Llegó el vehículo» apunta a la llegada de cada flujo y las esperas de cada uno se ven con su pestaña', async () => {
      await render({
        kind: 'parts',
        states: PART_STATES,
        requirements: [
          makeRow({
            id: 'f1',
            state_id: 'p-instalado',
            kind: 'field',
            field_key: 'project.vehicle_arrived',
            is_blocking: true,
          }),
        ],
        connections: connections([
          {
            id: 'a',
            stateId: 'v-subasta',
            isBlocking: true,
            waitStateId: 'p-pedido',
            flow: 'usa',
          },
          {
            id: 'b',
            stateId: 'c-pagado',
            isBlocking: false,
            waitStateId: 'p-pedido',
            flow: 'china',
          },
        ]),
      })
      const block = connectionsBlock()
      expect(block.textContent).toContain('Este flujo espera a… (2)')
      expect(block.textContent).toContain(
        '«Instalado» espera «Llegó el vehículo» (a la fase de llegada «En patio» de USA)',
      )
      expect(block.textContent).toContain(
        '«Instalado» espera «Llegó el vehículo» (a la fase de llegada «Embarcada» de China)',
      )
      expect(block.textContent).toContain('Esperan a este flujo… (2)')
      expect(
        Array.from(block.querySelectorAll('a')).map((a) =>
          a.getAttribute('href'),
        ),
      ).toEqual([
        '/configuracion/flujos?flujo=china&fase=c-pagado',
        '/configuracion/flujos?flujo=usa&fase=v-subasta',
      ])
      expect(block.textContent).toContain(
        'se editan en la pestaña de USA y China, con logistics.state_config.write y flows.china.write',
      )
    })

    it('«Revisar»: el abrazo mortal con una fase de China se ve también desde Repuestos', async () => {
      await render({
        kind: 'parts',
        states: PART_STATES,
        requirements: [
          makeRow({
            id: 'w1',
            state_id: 'p-instalado',
            wait_china_state_id: 'c-entregada',
            is_blocking: true,
          }),
        ],
        connections: connections([
          {
            id: 'x1',
            stateId: 'c-entregada',
            isBlocking: true,
            waitStateId: 'p-instalado',
            flow: 'china',
          },
        ]),
      })
      expect(container.textContent).toContain(
        'Esperas cruzadas: «Entregada» (China) espera a «Instalado» (Repuestos) y ésa espera a «Entregada» (China): se frenan entre sí',
      )
    })

    it('el inspector de una fase de Repuestos esperada por USA y por China cuenta las dos y no deja borrarla', async () => {
      await render({
        kind: 'parts',
        states: PART_STATES,
        connections: connections([
          {
            id: 'a',
            stateId: 'v-subasta',
            isBlocking: true,
            waitStateId: 'p-instalado',
            flow: 'usa',
          },
          {
            id: 'b',
            stateId: 'c-pagado',
            isBlocking: false,
            waitStateId: 'p-instalado',
            flow: 'china',
          },
        ]),
      })
      await selectPhase('Instalado')
      expect(container.textContent).toContain(
        'La esperan 2 fases de otros flujos',
      )
      expect(container.textContent).toContain(
        'La esperan 2 fases de USA y China («Pagado», «Subasta»)',
      )
      expect(() => buttonByText('Borrar fase')).toThrow()
      expect(
        Array.from(
          container.querySelectorAll<HTMLAnchorElement>(
            'a[href*="fase=v-subasta"], a[href*="fase=c-pagado"]',
          ),
        ).map((a) => a.getAttribute('href')),
      ).toEqual(
        expect.arrayContaining([
          '/configuracion/flujos?flujo=usa&fase=v-subasta',
          '/configuracion/flujos?flujo=china&fase=c-pagado',
        ]),
      )
    })
  })
})
