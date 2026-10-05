// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ITEM_FIELDS, type ItemFieldKey } from '../../lib/item-fields'
import type { ItemOptions, PedidoState, ProjectItem } from '../../types'

const updatePartItemField = vi.fn()
const setPartItemTransportFollows = vi.fn()
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}))
const openItemId = vi.hoisted(() => ({ current: null as string | null }))

vi.mock('../../actions/item-edit-actions', () => ({
  createPartItem: vi.fn(),
  deletePartItem: vi.fn(),
  updatePartItemField: (...args: unknown[]) => updatePartItemField(...args),
  setPartItemTransportFollows: (...args: unknown[]) =>
    setPartItemTransportFollows(...args),
}))
vi.mock('../../actions/item-actions', () => ({ movePartItem: vi.fn() }))
vi.mock('../../actions/note-actions', () => ({
  addPartItemNote: vi.fn(),
  deletePartItemNote: vi.fn(),
}))
vi.mock('../../actions/stock-actions', () => ({ markPartItemSurplus: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/repuestos/proyectos/p1',
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('nuqs', () => ({
  parseAsString: { withOptions: () => ({}) },
  useQueryState: () => [openItemId.current, vi.fn()],
}))
vi.mock('@/components/ui/use-confirm', () => ({
  useConfirm: () => ({ confirm: async () => true, dialog: null }),
}))
vi.mock('sonner', () => ({ toast }))

import { ProjectWorkspace } from './project-workspace'

/**
 * El rechazo de la base por H9 se lee ENTERO. Si la pantalla se desactualizó (alguien apagó la
 * marca de la fase después de cargarla) la celda todavía se deja editar, la base rechaza con un
 * mensaje de varias líneas y el aviso tiene que durar lo que lleva leerlo (`toastError`), tanto
 * desde la hoja como desde el drawer. Y el valor vuelve al que tenía.
 */

const LONG =
  'El repuesto «Faro» (Hilux · lote 1) está en «En puerto», una fase donde no se asigna contenedor: no se puede cambiar el contenedor. Lo que ya tiene se conserva. No se guardó el cambio. Pasalo a una fase donde se pueda, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).'

const OPTIONS = {
  types: [],
  conditions: [],
  modes: [],
  countries: [],
  originPorts: [],
  destinationPorts: [],
  supplier: [],
  usWarehouse: [],
  courier: [],
  carrier: [],
  workshop: [],
} satisfies ItemOptions

const STATE: PedidoState = {
  id: 's1',
  name: 'Comprando',
  color: '#888',
  isActive: true,
  isFinal: false,
  isInitial: true,
  allowsContainerAssignment: true,
}

function makeItem(): ProjectItem {
  const base = Object.fromEntries(
    ITEM_FIELDS.map((f) => [f.key, f.key === 'priceCurrency' ? 'USD' : null]),
  ) as Record<ItemFieldKey, string | number | null>
  return {
    id: 'i1',
    stateId: 's1',
    surplusAt: null,
    surplusNote: null,
    values: { ...base, description: 'Faro', quantity: 1, container: 'AAA1' },
    transport: { follows: 'own', source: 'own' },
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: null,
  }
}

describe('ProjectWorkspace: el rechazo de la marca de contenedor se lee entero', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    updatePartItemField.mockReset()
    setPartItemTransportFollows.mockReset()
    toast.error.mockReset()
    openItemId.current = null
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    document.body.innerHTML = ''
  })

  function render() {
    act(() => {
      root.render(
        <ProjectWorkspace
          projectId="p1"
          items={[makeItem()]}
          states={[STATE]}
          transitions={[]}
          options={OPTIONS}
          documents={[]}
          documentRequirements={[]}
          blockingFieldKeysByState={{}}
          vehicleContainer="AAA1"
          waits={[]}
          documentTypes={[]}
          canEdit
          canAdvance={false}
          vehicleLinked
          canWriteDocuments={false}
          timeline={null}
          returnHref={null}
          highlightIds={[]}
        />,
      )
    })
  }

  /** Lo que `toastError` le pasa a sonner: el mensaje y, si es largo, una duración mayor a la de siempre. */
  function expectReadable(message: string) {
    expect(toast.error).toHaveBeenCalledTimes(1)
    const [text, opts] = toast.error.mock.calls[0] as [
      string,
      { duration: number } | undefined,
    ]
    expect(text).toBe(message)
    expect(opts?.duration).toBeGreaterThan(4_000)
  }

  it('desde la hoja: editar el contenedor y que la base rechace muestra el mensaje entero, con tiempo para leerlo', async () => {
    updatePartItemField.mockResolvedValue({ error: LONG })
    render()

    const cell = host.querySelector(
      'tr[data-item-id="i1"] [data-cell][data-field="container"] button',
    ) as HTMLButtonElement
    act(() => cell.click())
    const input = host.querySelector(
      'tr[data-item-id="i1"] [data-field="container"] input',
    ) as HTMLInputElement
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set?.call(input, 'BBB2')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      )
    })

    expect(updatePartItemField).toHaveBeenCalledWith({
      itemId: 'i1',
      field: 'container',
      value: 'BBB2',
    })
    expectReadable(LONG)
    // El valor vuelve al que tenía (el cambio optimista se deshace).
    expect(
      host.querySelector(
        'tr[data-item-id="i1"] [data-field="container"] button',
      )?.textContent,
    ).toBe('AAA1')
  })

  it('desde el drawer: pasar a «Viaja con el vehículo» y que la base rechace muestra el mensaje entero, con tiempo para leerlo', async () => {
    setPartItemTransportFollows.mockResolvedValue({ error: LONG })
    openItemId.current = 'i1'
    render()

    const toggle = document.body.querySelector(
      '[role="switch"]',
    ) as HTMLButtonElement
    expect(toggle.disabled).toBe(false)
    await act(async () => {
      toggle.click()
    })

    expect(setPartItemTransportFollows).toHaveBeenCalledWith({
      itemId: 'i1',
      follows: 'vehicle',
    })
    expectReadable(LONG)
  })
})
