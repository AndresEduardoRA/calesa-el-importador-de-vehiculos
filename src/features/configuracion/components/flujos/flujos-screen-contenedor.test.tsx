// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouter } from 'next/navigation'
import type { VehicleState } from '@/types/database'
import type { FlujosData } from '@/features/configuracion/queries/flujos'
import { NO_FLOW_ROLE_GRANTS } from '@/features/configuracion/lib/flow-role-rules'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import { FlujosScreen, type FlujosActions } from './flujos-screen'

/**
 * H9: «Se puede asignar contenedor», la marca de fase del inspector de `/configuracion/flujos`, en
 * los tres flujos. Escribe con `onSetContainerWindow(fase, permitir, updated_at de la fase)`, sin
 * permiso es sólo lectura, y «Revisar» avisa cuando una fase pide el contenedor para entrar y
 * ninguna del camino hasta ella deja asignarlo.
 */

vi.mock('next/navigation', () => ({ useRouter: vi.fn() }))

const PHASE_UPDATED_AT = '2026-10-05T09:30:00Z'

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
    updated_at: PHASE_UPDATED_AT,
    updated_by: null,
    ...over,
  }
}

function makeData(
  states: VehicleState[],
  over: Partial<FlujosData> = {},
): FlujosData {
  return {
    states,
    transitions: [],
    requirements: [],
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    documentUsageCounts: {},
    documentReferenceCounts: {},
    connections: { otherKind: 'parts', otherStates: [], incomingWaits: [] },
    roleGrants: NO_FLOW_ROLE_GRANTS,
    durations: [],
    staleDefaultDays: 15,
    ...over,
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
    onSetRequirementBlocking: ok,
    onSetRequirementShape: ok,
    onRemoveRequirement: ok,
    onReorder: ok,
    onSetContainerWindow: ok,
    ...over,
  }
}

const STATES = [
  makeState({ id: 'Alfa', sort_order: 10, is_initial: true }),
  makeState({ id: 'Beta', sort_order: 20 }),
]

describe('FlujosScreen — «Se puede asignar contenedor» (H9)', () => {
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
    states = STATES,
    data = makeData(states),
    actions = makeActions(),
    canWrite = true,
    selected = 'Beta',
  }: {
    kind?: FlowKind
    states?: VehicleState[]
    data?: FlujosData
    actions?: FlujosActions
    canWrite?: boolean
    selected?: string
  } = {}) {
    await act(async () => {
      root.render(
        <FlujosScreen
          kind={kind}
          data={data}
          audit={[]}
          canWrite={canWrite}
          canWriteCatalog={false}
          showUsa
          initialSelectedId={selected}
          actions={actions}
        />,
      )
      await Promise.resolve()
    })
  }

  function windowCheckbox(): HTMLInputElement | undefined {
    return Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ).find((el) =>
      el.parentElement?.textContent?.includes('Se puede asignar contenedor'),
    )
  }

  const text = () => container.textContent ?? ''

  it.each([
    ['usa', 'booking / BL', 'del vehículo'],
    // China: la referencia también, desde el paso de Embarques (decisión del dueño posterior a H9).
    ['china', 'booking / BL', 'de la unidad'],
    ['parts', 'Viaja con el vehículo', 'del repuesto'],
  ] as const)(
    '%s: el inspector tiene la sección «Contenedor», encendida de entrada, con lo que gobierna',
    async (kind, extra, owner) => {
      await render({ kind })
      expect(text()).toContain('Contenedor')
      const input = windowCheckbox()
      expect(input).toBeDefined()
      expect(input?.checked).toBe(true)
      expect(text()).toContain(owner)
      if (extra) {
        expect(text()).toContain(extra)
      } else {
        // China: sólo el contenedor, no la referencia.
        expect(text()).not.toContain('booking / BL')
      }
      expect(text()).toContain('se conserva')
    },
  )

  it.each(['usa', 'china', 'parts'] as const)(
    '%s: el casillero llama a onSetContainerWindow con la fase, el valor nuevo y el updated_at DE LA FASE',
    async (kind) => {
      const onSetContainerWindow = vi.fn(ok)
      await render({ kind, actions: makeActions({ onSetContainerWindow }) })
      await act(async () => {
        windowCheckbox()?.click()
        await Promise.resolve()
      })
      expect(onSetContainerWindow).toHaveBeenCalledTimes(1)
      expect(onSetContainerWindow).toHaveBeenCalledWith(
        'Beta',
        false,
        PHASE_UPDATED_AT,
      )
    },
  )

  it('apagada, el casillero la ofrece para encender', async () => {
    const onSetContainerWindow = vi.fn(ok)
    await render({
      states: [
        makeState({ id: 'Alfa', sort_order: 10, is_initial: true }),
        makeState({
          id: 'Beta',
          sort_order: 20,
          allows_container_assignment: false,
        }),
      ],
      actions: makeActions({ onSetContainerWindow }),
    })
    expect(windowCheckbox()?.checked).toBe(false)
    await act(async () => {
      windowCheckbox()?.click()
      await Promise.resolve()
    })
    expect(onSetContainerWindow).toHaveBeenCalledWith(
      'Beta',
      true,
      PHASE_UPDATED_AT,
    )
  })

  it('un conflicto (PT409) ofrece «Recargar», como cualquier otra marca de fase', async () => {
    await render({
      actions: makeActions({
        onSetContainerWindow: () =>
          Promise.resolve({ error: 'La fase cambió', conflict: true }),
      }),
    })
    await act(async () => {
      windowCheckbox()?.click()
      await Promise.resolve()
    })
    expect(text()).toContain('La fase cambió')
    expect(text()).toContain('Recargar')
  })

  it('sin permiso de escribir es sólo lectura: sin casillero, con el estado dicho', async () => {
    await render({ canWrite: false })
    expect(windowCheckbox()).toBeUndefined()
    expect(text()).toContain('Contenedor')
    expect(text()).toContain('Se puede asignar contenedor')
  })

  it('sólo lectura y apagada: lo dice, sin color de alarma', async () => {
    await render({
      canWrite: false,
      states: [
        makeState({ id: 'Alfa', sort_order: 10, is_initial: true }),
        makeState({
          id: 'Beta',
          sort_order: 20,
          allows_container_assignment: false,
        }),
      ],
    })
    const badge = Array.from(container.querySelectorAll('.badge')).find((b) =>
      b.textContent?.includes('No se asigna contenedor'),
    )
    expect(badge).toBeDefined()
    expect(badge?.className).not.toContain('badge-rust')
  })

  it('sin la acción cableada (la pantalla no sabe escribirla) también es sólo lectura', async () => {
    const { onSetContainerWindow: _omit, ...rest } = makeActions()
    void _omit
    await render({ actions: rest })
    expect(windowCheckbox()).toBeUndefined()
    expect(text()).toContain('Se puede asignar contenedor')
  })

  it('apagada y con gente adentro, una línea lo dice y aclara que lo que tienen se conserva', async () => {
    const off = [
      makeState({ id: 'Alfa', sort_order: 10, is_initial: true }),
      makeState({
        id: 'Beta',
        sort_order: 20,
        allows_container_assignment: false,
      }),
    ]
    await render({
      states: off,
      data: makeData(off, { vehicleCounts: { Beta: 2 } }),
    })
    expect(text()).toContain('Hay 2 vehículos acá ahora')
    expect(text()).toContain('lo que ya tienen se conserva')

    await render({
      kind: 'china',
      states: off,
      data: makeData(off, { vehicleCounts: { Beta: 1 } }),
    })
    expect(text()).toContain('Hay 1 unidad acá ahora')
    expect(text()).toContain('lo que ya tiene se conserva')
  })

  it('encendida o sin nadie adentro no hay esa línea', async () => {
    await render({ data: makeData(STATES, { vehicleCounts: { Beta: 2 } }) })
    expect(text()).not.toContain('lo que ya tienen se conserva')
  })

  it('«Revisar» avisa cuando una fase pide el contenedor y ninguna del camino lo deja asignar, y calla con la marca encendida', async () => {
    const requirement = {
      id: 'r1',
      state_id: 'Beta',
      kind: 'field' as const,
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
    }
    const transitions = [
      {
        id: 't1',
        from_state_id: 'Alfa',
        to_state_id: 'Beta',
        allowed_roles: null,
        created_at: '2026-01-01T00:00:00Z',
        created_by: 'user-1',
      },
    ]
    const off = STATES.map((s) =>
      makeState({ ...s, allows_container_assignment: false }),
    )
    await render({
      states: off,
      data: makeData(off, { transitions, requirements: [requirement] }),
    })
    expect(text()).toContain('«Beta» pide «Contenedor» para entrar')

    await render({
      data: makeData(STATES, { transitions, requirements: [requirement] }),
    })
    expect(text()).not.toContain('pide «Contenedor» para entrar')
  })
})
