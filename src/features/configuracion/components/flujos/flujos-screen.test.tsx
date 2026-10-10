// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest'
import { useRouter } from 'next/navigation'
import type { VehicleState } from '@/types/database'
import type { FlujosData } from '@/features/configuracion/queries/flujos'
import { NO_FLOW_ROLE_GRANTS } from '@/features/configuracion/lib/flow-role-rules'
import { FlujosScreen, type FlujosActions } from './flujos-screen'

/**
 * Cubre los dos casos que `state-reorder.test.ts` no puede: acá el cálculo ya
 * está probado en puro, lo que falta es la integración con React — que el
 * arrastre por TECLADO llegue a `actions.onReorder` con los ids correctos, y
 * que un rechazo del servidor (conflicto PT409, "cambió en otra pestaña") deje la
 * lista donde estaba en vez de mostrando un orden que no se guardó.
 */

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(),
}))

function makeState(
  overrides: Partial<VehicleState> & { id: string },
): VehicleState {
  return {
    name: overrides.id,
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

function makeData(): FlujosData {
  return {
    states: [
      makeState({
        id: 'a',
        name: 'Alfa',
        sort_order: 10,
        is_initial: true,
        updated_at: '2026-09-01T10:00:00Z',
      }),
      makeState({
        id: 'b',
        name: 'Beta',
        sort_order: 20,
        updated_at: '2026-09-02T10:00:00Z',
      }),
      makeState({
        id: 'c',
        name: 'Gamma',
        sort_order: 30,
        updated_at: '2026-09-03T10:00:00Z',
      }),
    ],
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
  }
}

function noop() {
  return Promise.resolve({ ok: true as const })
}

function makeActions(overrides: Partial<FlujosActions> = {}): FlujosActions {
  return {
    onCreate: noop,
    onUpdate: noop,
    onAddTransition: noop,
    onRemoveTransition: noop,
    onSetTransitionRoles: noop,
    onSetStateRoleRule: noop,
    onDelete: noop,
    onAddRequirement: noop,
    onSetRequirementBlocking: noop,
    onSetRequirementShape: noop,
    onRemoveRequirement: noop,
    onRenameDocumentType: noop,
    onReorder: noop,
    onCreateDocumentType: noop,
    onSetDocumentTypeActive: noop,
    onSwapDocumentTypeOrder: noop,
    onDeleteDocumentType: noop,
    ...overrides,
  }
}

describe('FlujosScreen — arrastre de fases', () => {
  let container: HTMLDivElement
  let root: Root
  let refresh: Mock

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    refresh = vi.fn()
    vi.mocked(useRouter).mockReturnValue({
      refresh,
      push: vi.fn(),
      replace: vi.fn(),
    } as unknown as ReturnType<typeof useRouter>)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.clearAllMocks()
  })

  function dragHandle(name: string): HTMLButtonElement {
    const handle = Array.from(
      container.querySelectorAll('[aria-roledescription="fase reordenable"]'),
    ).find((el) => el.getAttribute('aria-label')?.includes(`«${name}»`))
    if (!handle) {
      throw new Error(`No se encontró el handle de arrastre de «${name}»`)
    }
    return handle as HTMLButtonElement
  }

  async function openListView() {
    const radios = Array.from(
      container.querySelectorAll('[role="radio"]'),
    ) as HTMLButtonElement[]
    const listaButton = radios.find((b) => b.textContent === 'Lista')
    if (!listaButton) {
      throw new Error('No se encontró el botón "Lista"')
    }
    await act(async () => {
      listaButton.click()
      await Promise.resolve()
    })
  }

  it('flecha abajo en el handle de teclado manda el nuevo orden del grupo a onReorder', async () => {
    const onReorder = vi.fn((_ids: string[], _expected?: string) =>
      Promise.resolve({ ok: true as const }),
    )

    await act(async () => {
      root.render(
        <FlujosScreen
          data={makeData()}
          audit={[]}
          canWrite
          canWriteCatalog
          showUsa
          actions={makeActions({ onReorder })}
        />,
      )
      await Promise.resolve()
    })

    await openListView()

    const handle = dragHandle('Beta')

    await act(async () => {
      handle.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      )
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(onReorder).toHaveBeenCalledTimes(1)
    expect(onReorder.mock.calls[0]?.[0]).toEqual(['a', 'c', 'b'])
    // La action revalida: la respuesta ya trae la pantalla nueva.
    expect(refresh).not.toHaveBeenCalled()
  })

  it.each([
    { caso: 'con la marca de conflicto (PT409)', conflict: true },
    {
      caso: 'sin la marca: un error común no ofrece "Recargar" aunque diga «otra pestaña»',
      conflict: false,
    },
  ])(
    'si el servidor rechaza por lista vieja, el orden vuelve a como estaba · $caso',
    async ({ conflict }) => {
      const onReorder = vi.fn(() =>
        Promise.resolve({
          error:
            'La lista de fases cambió en otra pestaña. Recargá para ver la versión más reciente.',
          ...(conflict ? { conflict: true } : {}),
        }),
      )

      await act(async () => {
        root.render(
          <FlujosScreen
            data={makeData()}
            audit={[]}
            canWrite
            canWriteCatalog
            showUsa
            actions={makeActions({ onReorder })}
          />,
        )
        await Promise.resolve()
      })

      await openListView()

      function fasesEnOrden(): string[] {
        return Array.from(container.querySelectorAll('button.grid')).map(
          (el) => el.querySelector('.truncate')?.textContent ?? '',
        )
      }

      expect(fasesEnOrden()).toEqual(['Alfa', 'Beta', 'Gamma'])

      const handle = dragHandle('Beta')

      await act(async () => {
        handle.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
        )
        await Promise.resolve()
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(onReorder).toHaveBeenCalledTimes(1)
      // El orden visual volvió exactamente a como estaba: nunca se queda
      // mostrando el arrastre que el servidor no confirmó.
      expect(fasesEnOrden()).toEqual(['Alfa', 'Beta', 'Gamma'])

      const buttons = Array.from(container.querySelectorAll('button'))
      const reloadButton = buttons.find((b) =>
        b.textContent?.includes('Recargar'),
      )
      // «Recargar» lo decide la marca del servidor (PT409), no la redacción.
      expect(reloadButton !== undefined).toBe(conflict)
      // El mensaje se muestra igual en los dos casos.
      expect(container.textContent).toContain('cambió en otra pestaña')
    },
  )
})

describe('FlujosScreen — regla de roles por transición (A7)', () => {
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

  function ruleData(): FlujosData {
    const data = makeData()
    return {
      ...data,
      // Alfa → Beta con lista propia {owner,admin,advisor} y un rol adicional;
      // la fase Beta (allowed_roles = {}) no deja pasar a ningún asesor.
      transitions: [
        {
          id: 't-ab',
          from_state_id: 'a',
          to_state_id: 'b',
          allowed_roles: ['owner', 'admin', 'advisor'],
          created_at: '2026-01-01T00:00:00Z',
          created_by: 'user-1',
        },
      ],
      roleGrants: {
        roles: [
          {
            id: 'r-ok',
            key: 'encargado',
            name: 'Encargado de repuestos',
            isSystem: false,
            isDominated: true,
            missingPermissions: [],
          },
        ],
        byState: {},
        byTransition: { 't-ab': ['r-ok'] },
      },
    }
  }

  async function renderAndSelectBeta(actions: FlujosActions) {
    await act(async () => {
      root.render(
        <FlujosScreen
          data={ruleData()}
          audit={[]}
          canWrite
          canWriteCatalog
          showUsa
          actions={actions}
        />,
      )
      await Promise.resolve()
    })
    const betaNode = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Beta'),
    )
    await act(async () => {
      betaNode!.click()
      await Promise.resolve()
    })
  }

  function byText(text: string): HTMLButtonElement {
    const found = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    )
    if (!found) {
      throw new Error(`No hay botón «${text}»`)
    }
    return found
  }

  it('volver a la regla de la fase cuenta qué cambia para el asesor ANTES de escribir', async () => {
    const onSetTransitionRoles = vi.fn(() =>
      Promise.resolve({ ok: true as const }),
    )
    await renderAndSelectBeta(makeActions({ onSetTransitionRoles }))

    await act(async () => {
      byText('Usar la regla de la fase').click()
      await Promise.resolve()
    })

    const dialog = document.body.textContent ?? ''
    expect(dialog).toContain(
      'Los asesores dejan de poder mover un vehículo de «Alfa» → «Beta»',
    )
    expect(dialog).toContain('«Encargado de repuestos» deja de poder moverlo')
    expect(onSetTransitionRoles).not.toHaveBeenCalled()

    // Cancelar no escribe.
    await act(async () => {
      byText('Cancelar').click()
      await Promise.resolve()
    })
    expect(onSetTransitionRoles).not.toHaveBeenCalled()

    // Confirmar: lista propia a NULL y sin roles adicionales.
    await act(async () => {
      byText('Usar la regla de la fase').click()
      await Promise.resolve()
    })
    await act(async () => {
      const confirm = Array.from(
        document.body.querySelectorAll('button'),
      ).filter((b) => b.textContent?.trim() === 'Usar la regla de la fase')
      confirm[confirm.length - 1]!.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onSetTransitionRoles).toHaveBeenCalledWith('t-ab', null, [])
  })

  it('cerrar una transición pide confirmar con el aviso de «sólo dueño y admin»; confirmar guarda la lista sin asesor', async () => {
    const onSetTransitionRoles = vi.fn(() =>
      Promise.resolve({ ok: true as const }),
    )
    await renderAndSelectBeta(makeActions({ onSetTransitionRoles }))

    await act(async () => {
      document.body
        .querySelector<HTMLButtonElement>(
          '[aria-label="Editar la regla de la transición desde Alfa"]',
        )!
        .click()
      await Promise.resolve()
    })
    const advisor = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ).find((el) => el.closest('label')?.textContent === 'Los asesores pueden')!
    const role = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ).find((el) =>
      el.closest('label')?.textContent?.includes('Encargado de repuestos'),
    )!
    // Sin asesor ni rol adicional: sólo dueño y admin.
    await act(async () => {
      advisor.click()
      role.click()
      await Promise.resolve()
    })
    await act(async () => {
      byText('Guardar regla de la transición').click()
      await Promise.resolve()
    })
    expect(document.body.textContent).toContain(
      'sólo dueño y admin van a poder',
    )
    expect(onSetTransitionRoles).not.toHaveBeenCalled()

    await act(async () => {
      byText('Guardar igual').click()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onSetTransitionRoles).toHaveBeenCalledWith(
      't-ab',
      ['owner', 'admin'],
      [],
    )
  })
})
