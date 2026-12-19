// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouter } from 'next/navigation'
import type { VehicleState, VehicleStateRequirement } from '@/types/database'
import type { FlujosData } from '@/features/configuracion/queries/flujos'
import type {
  FlowConnectionsInput,
  FlowRequirementRow,
  FlowStateRef,
} from '@/features/configuracion/lib/flow-model'
import { NO_FLOW_ROLE_GRANTS } from '@/features/configuracion/lib/flow-role-rules'
import { resolveFlowRules } from '@/features/configuracion/lib/flow-rules'
import { FlujosScreen, type FlujosActions } from './flujos-screen'

/**
 * La pantalla de las esperas entre flujos (E3 de `docs/DECISIONES.md` › «Flujos por origen»):
 * «Espera a otro flujo» en «Qué pide para entrar», el bloque «Conexiones» con la fase
 * de llegada y las esperas en los dos sentidos, «la esperan N fases» en el inspector y
 * los avisos de «Revisar», integrados en `FlujosScreen`.
 */

vi.mock('next/navigation', () => ({ useRouter: vi.fn() }))

const UPDATED_AT = '2026-10-03T12:00:00Z'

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

function makeWait(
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
    threshold_pct: null,
    ...over,
  } satisfies VehicleStateRequirement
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

const USA_STATES = [
  makeState({ id: 'a', name: 'Subasta', sort_order: 10, is_initial: true }),
  makeState({ id: 'b', name: 'En patio', sort_order: 20 }),
  makeState({ id: 'c', name: 'Entregado', sort_order: 30 }),
]
const PART_REFS = [
  ref('p-pedido', 'Pedido', 10),
  ref('p-instalado', 'Instalado', 20),
  ref('p-viejo', 'Viejo', 25, { isActive: false }),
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
    staleDefaultDays: 15,
  }
}

const ok = () => Promise.resolve({ ok: true as const })

function makeActions(over: Partial<FlujosActions> = {}): FlujosActions {
  return {
    onCreate: ok,
    onUpdate: ok,
    onAddTransition: ok,
    onRemoveTransition: ok,
    onSetTransitionRoles: ok,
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

describe('FlujosScreen — esperas entre flujos (E3)', () => {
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
    kind = 'usa',
    states = USA_STATES,
    requirements = [],
    connections = {
      otherKind: 'parts',
      otherStates: PART_REFS,
      incomingWaits: [],
    },
    actions = makeActions(),
    canWrite = true,
    viewableFlows = ['usa', 'parts'],
    initialSelectedId = null,
  }: {
    kind?: 'usa' | 'parts'
    states?: VehicleState[]
    requirements?: FlowRequirementRow[]
    connections?: FlowConnectionsInput
    actions?: FlujosActions
    canWrite?: boolean
    viewableFlows?: ('usa' | 'parts')[]
    initialSelectedId?: string | null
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
          showUsa
          viewableFlows={viewableFlows}
          initialSelectedId={initialSelectedId}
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

  /** La fase se selecciona desde «El camino»: su nodo es el botón con el nombre. */
  async function selectPhase(name: string) {
    const node = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(name),
    )
    if (!node) {
      throw new Error(`No hay nodo «${name}»`)
    }
    await click(node)
  }

  /** El título del inspector: el `h2` que no es «Ajustes del flujo». */
  function inspectorTitle() {
    return Array.from(container.querySelectorAll('h2'))
      .map((h) => h.textContent)
      .find((t) => t !== 'Ajustes del flujo')
  }

  function dialogButton(text: string) {
    return buttonByText(text, document.body)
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

  describe('«Qué pide para entrar» → Espera', () => {
    it('crea una espera a una fase de Repuestos (sólo las activas, ni la que ya espera)', async () => {
      const onAddWait = vi.fn(ok)
      await render({
        actions: makeActions({ onAddWait }),
        requirements: [
          makeWait({ id: 'w0', state_id: 'c', wait_part_state_id: 'p-pedido' }),
        ],
      })
      await selectPhase('Entregado')
      await click(buttonByText('Agregar'))
      await chooseRadio('Espera')

      const picker = select('Fase de Repuestos a la que espera')
      // «Pedido» ya es una espera de esta fase y «Viejo» está jubilada: sólo «Instalado».
      expect(Array.from(picker.options).map((o) => o.textContent)).toEqual([
        'Instalado (Repuestos)',
      ])
      expect(container.textContent).toContain(
        'todos sus repuestos en curso llegaron a la fase elegida de Repuestos',
      )
      expect(container.textContent).toContain('Entra como solo avisa')

      await click(buttonByText('Agregar'))
      expect(onAddWait).toHaveBeenCalledWith('c', 'p-instalado')
    })

    it('la espera ya creada se ve con su nombre y «solo avisa»; no ofrece formatos ni renombrar', async () => {
      await render({
        requirements: [
          makeWait({
            id: 'w1',
            state_id: 'c',
            wait_part_state_id: 'p-instalado',
          }),
        ],
      })
      await selectPhase('Entregado')
      expect(container.textContent).toContain(
        'Espera a «Instalado» de Repuestos',
      )
      expect(container.textContent).toContain('solo avisa')
      expect(container.textContent).toContain(
        'Se muestra como espera pendiente, pero no frena la fase.',
      )
      expect(container.textContent).not.toContain('Editar formatos')
      expect(container.textContent).not.toContain('Renombrar')
    })

    it('hacer que bloquee pide confirmar y dice qué frena; pasar a «solo avisa» no pregunta', async () => {
      const onSetRequirementBlocking = vi.fn(ok)
      await render({
        actions: makeActions({ onSetRequirementBlocking }),
        requirements: [
          makeWait({
            id: 'w1',
            state_id: 'c',
            wait_part_state_id: 'p-instalado',
          }),
        ],
      })
      await selectPhase('Entregado')
      await click(buttonByText('Hacer que bloquee'))
      expect(document.body.textContent).toContain(
        'hasta que sus repuestos en curso lleguen a «Instalado» de Repuestos',
      )
      expect(onSetRequirementBlocking).not.toHaveBeenCalled()
      await click(dialogButton('Sí, que bloquee'))
      expect(onSetRequirementBlocking).toHaveBeenCalledWith('w1', true)
    })

    it('pasar una espera bloqueante a «solo avisa» no pide confirmar', async () => {
      const onSetRequirementBlocking = vi.fn(ok)
      await render({
        actions: makeActions({ onSetRequirementBlocking }),
        requirements: [
          makeWait({
            id: 'w1',
            state_id: 'c',
            wait_part_state_id: 'p-instalado',
            is_blocking: true,
          }),
        ],
      })
      await selectPhase('Entregado')
      expect(container.textContent).toContain(
        'Ningún vehículo entra a «Entregado» hasta que sus repuestos en curso llegaron a «Instalado» de Repuestos.',
      )
      await click(buttonByText('Pasar a solo avisa'))
      expect(onSetRequirementBlocking).toHaveBeenCalledWith('w1', false)
    })

    it('quitar una espera bloqueante pide confirmar y la llama «esa espera»', async () => {
      const onRemoveRequirement = vi.fn(ok)
      await render({
        actions: makeActions({ onRemoveRequirement }),
        requirements: [
          makeWait({
            id: 'w1',
            state_id: 'c',
            wait_part_state_id: 'p-instalado',
            is_blocking: true,
          }),
        ],
      })
      await selectPhase('Entregado')
      await click(
        container.querySelector<HTMLElement>('[aria-label^="Quitar Espera"]')!,
      )
      expect(document.body.textContent).toContain('sin esa espera')
      await click(dialogButton('Quitar'))
      expect(onRemoveRequirement).toHaveBeenCalledWith('w1')
    })

    it('en Repuestos la espera es a una fase de USA y frena «su vehículo»', async () => {
      const onAddWait = vi.fn(ok)
      await render({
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
        requirements: [
          makeWait({
            id: 'w1',
            state_id: 'p2',
            wait_vehicle_state_id: 'v-patio',
            is_blocking: true,
          }),
        ],
        connections: {
          otherKind: 'usa',
          otherStates: [
            ref('v-patio', 'En patio', 20),
            ref('v-sub', 'Subasta', 10),
          ],
          incomingWaits: [],
        },
        actions: makeActions({ onAddWait }),
      })
      await selectPhase('Listo')
      expect(container.textContent).toContain(
        'Ningún repuesto entra a «Listo» hasta que su vehículo llegó a «En patio» de USA.',
      )
      await click(buttonByText('Agregar'))
      await chooseRadio('Espera')
      expect(container.textContent).toContain(
        'El repuesto no entra a la fase hasta que su vehículo llegó',
      )
      await changeSelect(select('Fase de USA a la que espera'), 'v-sub')
      await click(buttonByText('Agregar'))
      expect(onAddWait).toHaveBeenCalledWith('p2', 'v-sub')
    })

    it('sin `onAddWait` o sin permiso de escribir no se ofrece «Espera»', async () => {
      const { onAddWait: _omit, ...withoutWait } = makeActions()
      await render({ actions: withoutWait })
      await selectPhase('Entregado')
      await click(buttonByText('Agregar'))
      expect(
        Array.from(container.querySelectorAll('[role="radio"]')).map((r) =>
          r.textContent?.trim(),
        ),
      ).not.toContain('Espera')
    })

    it('una espera a una fase jubilada se marca en su tarjeta', async () => {
      await render({
        requirements: [
          makeWait({ id: 'w1', state_id: 'c', wait_part_state_id: 'p-viejo' }),
        ],
      })
      await selectPhase('Entregado')
      expect(container.textContent).toContain('«Viejo» está jubilada')
    })
  })

  describe('bloque «Conexiones»', () => {
    const waits = [
      makeWait({
        id: 'w1',
        state_id: 'c',
        wait_part_state_id: 'p-instalado',
        is_blocking: true,
      }),
    ]
    const incoming = [
      { id: 'x1', stateId: 'p-pedido', isBlocking: true, waitStateId: 'b' },
    ]

    it('lista las esperas en los dos sentidos, con su efecto', async () => {
      await render({
        requirements: waits,
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: incoming,
        },
      })
      const block = container.querySelector(
        '[aria-labelledby="flow-connections-title"]',
      )!
      expect(block.textContent).toContain('Este flujo espera a… (1)')
      expect(block.textContent).toContain(
        '«Entregado» espera a «Instalado» de Repuestos',
      )
      expect(block.textContent).toContain('Esperan a este flujo… (1)')
      expect(block.textContent).toContain(
        '«Pedido» de Repuestos espera a «En patio»',
      )
      expect(block.textContent).toContain('bloquea')
    })

    it('lo que el otro flujo espera se ve y no se edita: sin controles, con enlace a su pestaña', async () => {
      await render({
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: incoming,
        },
      })
      const block = container.querySelector(
        '[aria-labelledby="flow-connections-title"]',
      )!
      const link = block.querySelector('a')
      expect(link?.getAttribute('href')).toBe(
        '/configuracion/flujos?flujo=repuestos&fase=p-pedido',
      )
      expect(block.textContent).toContain(
        'se editan en la pestaña de Repuestos',
      )
      expect(block.textContent).toContain('flows.parts.write')
      // Nada para escribir en esa fila: los únicos botones son el enlace a la fase propia.
      const listBlock = Array.from(block.querySelectorAll('ul')).at(-1)!
      expect(
        Array.from(listBlock.querySelectorAll('button')).map((b) =>
          b.textContent?.trim(),
        ),
      ).toEqual(['«En patio»'])
    })

    it('sin acceso a la pestaña del otro flujo la espera se ve igual, sin enlace', async () => {
      await render({
        viewableFlows: ['usa'],
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: incoming,
        },
      })
      const block = container.querySelector(
        '[aria-labelledby="flow-connections-title"]',
      )!
      expect(block.querySelector('a')).toBeNull()
      expect(block.textContent).toContain(
        '«Pedido» de Repuestos espera a «En patio»',
      )
    })

    it('sin esperas lo dice, en los dos sentidos', async () => {
      await render()
      const block = container.querySelector(
        '[aria-labelledby="flow-connections-title"]',
      )!
      expect(block.textContent).toContain(
        'Ninguna fase de este flujo espera a una fase de Repuestos.',
      )
      expect(block.textContent).toContain(
        'Ninguna fase de Repuestos espera a una fase de este flujo.',
      )
    })

    it('«Llegó el vehículo» de Repuestos aparece entre las esperas de USA, colgando de la fase de llegada', async () => {
      await render({
        states: [
          USA_STATES[0]!,
          makeState({
            id: 'b',
            name: 'En patio',
            sort_order: 20,
            counts_as_parts_arrival: true,
          }),
        ],
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: [
            {
              id: 'x2',
              stateId: 'p-instalado',
              isBlocking: false,
              waitStateId: null,
            },
          ],
        },
      })
      const block = container.querySelector(
        '[aria-labelledby="flow-connections-title"]',
      )!
      expect(block.textContent).toContain(
        '«Instalado» de Repuestos espera «Llegó el vehículo» («En patio»)',
      )
    })

    it('clic en una fase propia la selecciona en el inspector', async () => {
      await render({
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: incoming,
        },
      })
      const block = container.querySelector(
        '[aria-labelledby="flow-connections-title"]',
      )!
      await click(buttonByText('«En patio»', block))
      expect(inspectorTitle()).toBe('En patio')
    })

    it('`?fase=` abre la fase ya seleccionada', async () => {
      await render({ initialSelectedId: 'b' })
      expect(inspectorTitle()).toBe('En patio')
    })
  })

  describe('fase de llegada (sale del inspector y vive en «Conexiones»)', () => {
    it('el inspector ya no tiene la sección «Llegada para repuestos»', async () => {
      await render()
      await selectPhase('En patio')
      expect(container.textContent).not.toContain('Llegada para repuestos')
      expect(container.textContent).not.toContain(
        'Cuenta como llegada del vehículo para repuestos',
      )
    })

    it('elegir una fase la marca; «Ninguna» desmarca la que contaba', async () => {
      const onUpdate = vi.fn(
        (_id: string, _patch: object, _expected?: string) => ok(),
      )
      const states = [
        USA_STATES[0]!,
        USA_STATES[1]!,
        makeState({
          id: 'c',
          name: 'Entregado',
          sort_order: 30,
          counts_as_parts_arrival: true,
          updated_at: '2026-02-02T00:00:00Z',
        }),
      ]
      await render({ states, actions: makeActions({ onUpdate }) })
      const picker = container.querySelector<HTMLSelectElement>(
        '#flow-arrival-phase',
      )!
      expect(picker.value).toBe('c')

      await changeSelect(picker, 'b')
      expect(onUpdate).toHaveBeenLastCalledWith(
        'b',
        { counts_as_parts_arrival: true },
        '2026-01-02T00:00:00Z',
      )

      await changeSelect(picker, '')
      expect(onUpdate).toHaveBeenLastCalledWith(
        'c',
        { counts_as_parts_arrival: false },
        '2026-02-02T00:00:00Z',
      )
    })

    it('sin permiso se ve cuál cuenta, sin selector', async () => {
      await render({
        canWrite: false,
        states: [
          USA_STATES[0]!,
          makeState({
            id: 'b',
            name: 'En patio',
            sort_order: 20,
            counts_as_parts_arrival: true,
          }),
        ],
      })
      expect(container.querySelector('select#flow-arrival-phase')).toBeNull()
      expect(container.querySelector('#flow-arrival-phase')?.textContent).toBe(
        '«En patio»',
      )
    })

    it('Repuestos no tiene fase de llegada', async () => {
      await render({
        kind: 'parts',
        states: [makeState({ id: 'p1', is_initial: true, sort_order: 10 })],
        connections: { otherKind: 'usa', otherStates: [], incomingWaits: [] },
      })
      expect(container.textContent).not.toContain(
        'Fase de llegada del vehículo',
      )
    })
  })

  describe('el inspector de la fase esperada', () => {
    const incoming = [
      { id: 'x1', stateId: 'p-pedido', isBlocking: true, waitStateId: 'b' },
      { id: 'x2', stateId: 'p-instalado', isBlocking: false, waitStateId: 'b' },
    ]

    it('dice cuántas fases la esperan, con enlace a su pestaña', async () => {
      await render({
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: incoming,
        },
      })
      await selectPhase('En patio')
      expect(container.textContent).toContain('La esperan otras fases')
      expect(container.textContent).toContain(
        'La esperan 2 fases de otros flujos',
      )
      const links = Array.from(
        container.querySelectorAll<HTMLAnchorElement>('a[href*="fase=p-"]'),
      )
      expect(links.map((a) => a.textContent)).toEqual(
        expect.arrayContaining([
          '«Pedido» de Repuestos',
          '«Instalado» de Repuestos',
        ]),
      )
    })

    it('una fase esperada no se borra: el inspector cuenta las esperas y sólo ofrece jubilarla', async () => {
      const onDelete = vi.fn(ok)
      await render({
        actions: makeActions({ onDelete }),
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: incoming,
        },
      })
      await selectPhase('En patio')
      expect(container.textContent).toContain('No se puede borrar')
      expect(container.textContent).toContain(
        'La esperan 2 fases de Repuestos («Pedido», «Instalado»)',
      )
      expect(() => buttonByText('Borrar fase')).toThrow()
      // El diálogo de «Jubilar en su lugar» repite el motivo.
      await click(buttonByText('Jubilar en su lugar'))
      expect(document.body.textContent).toContain(
        'No se puede borrar «En patio»: La esperan 2 fases de Repuestos',
      )
      expect(onDelete).not.toHaveBeenCalled()
    })

    it('una fase que nadie espera no muestra la sección', async () => {
      await render({
        connections: {
          otherKind: 'parts',
          otherStates: PART_REFS,
          incomingWaits: incoming,
        },
      })
      await selectPhase('Entregado')
      expect(container.textContent).not.toContain('La esperan otras fases')
    })
  })

  describe('«Revisar»', () => {
    it('un abrazo mortal armado a propósito aparece', async () => {
      // «Entregado» espera —bloqueando— a «Instalado», y «Instalado» espera —bloqueando—
      // a que el vehículo llegue a «Entregado».
      await render({
        requirements: [
          makeWait({
            id: 'w1',
            state_id: 'c',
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
              waitStateId: 'c',
            },
          ],
        },
      })
      expect(container.textContent).toContain(
        'Esperas cruzadas: «Entregado» (USA) espera a «Instalado» (Repuestos) y ésa espera a «Entregado» (USA): se frenan entre sí',
      )
    })

    it('una espera a una fase jubilada aparece', async () => {
      await render({
        requirements: [
          makeWait({
            id: 'w1',
            state_id: 'c',
            wait_part_state_id: 'p-viejo',
            is_blocking: true,
          }),
        ],
      })
      expect(container.textContent).toContain(
        '«Entregado» espera a «Viejo» de Repuestos, que está jubilada',
      )
    })

    it('sin esperas no aparece ninguno de los dos', async () => {
      await render()
      expect(container.textContent).not.toContain('Esperas cruzadas')
      expect(container.textContent).not.toContain('que está jubilada')
    })
  })
})
