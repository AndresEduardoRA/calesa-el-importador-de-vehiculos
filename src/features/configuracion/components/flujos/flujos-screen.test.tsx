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
import { FlujosScreen, type FlujosActions } from './flujos-screen'

/**
 * Cubre los dos casos que `state-reorder.test.ts` no puede: acá el cálculo ya
 * está probado en puro, lo que falta es la integración con React — que el
 * arrastre por TECLADO llegue a `actions.onReorder` con los ids correctos, y
 * que un rechazo del servidor (40001, "cambió en otra pestaña") deje la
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
    expect(refresh).toHaveBeenCalled()
  })

  it('si el servidor rechaza por lista vieja, el orden vuelve a como estaba y aparece "Recargar"', async () => {
    const onReorder = vi.fn(() =>
      Promise.resolve({
        error:
          'La lista de fases cambió en otra pestaña. Recargá para ver la versión más reciente.',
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
    expect(reloadButton).toBeDefined()
  })
})
