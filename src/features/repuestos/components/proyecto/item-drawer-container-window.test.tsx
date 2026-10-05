// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { containerWindowHint } from '@/lib/container-window'
import { ITEM_FIELDS } from '../../lib/item-fields'
import type { ItemOptions, PedidoState, ProjectItem } from '../../types'
import { ItemDrawer } from './item-drawer'

vi.mock('next/navigation', () => ({
  usePathname: () => '/repuestos/proyectos/p1',
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/components/ui/use-confirm', () => ({
  useConfirm: () => ({ confirm: async () => true, dialog: null }),
}))

/**
 * H9: el drawer saca la ventana de contenedor de la fase ACTUAL del repuesto (la fila de la fase en
 * `states`) y se la pasa al panel de campos junto con el contenedor del vehículo del proyecto.
 */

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

const state = (
  id: string,
  name: string,
  allowsContainerAssignment: boolean,
): PedidoState => ({
  id,
  name,
  color: '#888',
  isActive: true,
  isFinal: false,
  isInitial: id === 's-abierta',
  allowsContainerAssignment,
})
const STATES = [
  state('s-abierta', 'Comprando', true),
  state('s-cerrada', 'En puerto', false),
]

function makeItem(
  stateId: string,
  over: { surplusAt?: string | null; container?: string | null } = {},
): ProjectItem {
  const base = Object.fromEntries(
    ITEM_FIELDS.map((f) => [f.key, f.key === 'priceCurrency' ? 'USD' : null]),
  ) as ProjectItem['values']
  return {
    id: 'i1',
    stateId,
    surplusAt: over.surplusAt ?? null,
    surplusNote: over.surplusAt ? 'sobró' : null,
    values: {
      ...base,
      description: 'Faro',
      quantity: 1,
      container: 'container' in over ? (over.container ?? null) : 'AAA1',
    },
    transport: { follows: 'own', source: 'own' },
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: null,
  }
}

describe('ItemDrawer y la marca de contenedor de la fase (H9)', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    document.body.innerHTML = ''
  })

  function renderDrawer(item: ProjectItem, vehicleContainer: string | null) {
    act(() => {
      root.render(
        <ItemDrawer
          projectId="p1"
          item={item}
          open
          onClose={() => {}}
          returnHref={null}
          options={OPTIONS}
          states={STATES}
          transitions={[]}
          canEdit
          canAdvance={false}
          vehicleLinked
          documents={[]}
          documentRequirements={[]}
          vehicleContainer={vehicleContainer}
          waits={[]}
          documentTypes={[]}
          canWriteDocuments={false}
          onDocumentsChanged={() => {}}
          timeline={null}
          onSaveField={() => {}}
          onSetTravelsWithVehicle={() => {}}
          onInvalid={() => {}}
          onMove={async () => ({ ok: true })}
          onDelete={async () => ({ ok: true })}
          onMarkSurplus={async () => ({ ok: true })}
          onAddNote={async () => true}
          onDeleteNote={async () => {}}
        />,
      )
    })
  }

  const group = (label: string) =>
    Array.from(document.body.querySelectorAll('[role="group"]')).find((g) =>
      g.textContent?.startsWith(label),
    ) as HTMLElement
  const toggle = () =>
    document.body.querySelector<HTMLButtonElement>('[role="switch"]')

  it('en una fase con la marca apagada el contenedor es de sólo lectura con el aviso, y el interruptor explica por qué no', () => {
    renderDrawer(makeItem('s-cerrada'), 'BBB2')
    const field = group('N° contenedor')
    expect(field.querySelector('button')).toBeNull()
    expect(field.textContent).toContain(containerWindowHint('En puerto'))
    expect(group('Naviera').querySelector('button')).not.toBeNull()
    expect(toggle()?.disabled).toBe(true)
    expect(document.body.textContent).toContain(
      'cambiaría su contenedor «AAA1» por el «BBB2»',
    )
  })

  it('en una fase con la marca encendida se edita y el interruptor se puede encender', () => {
    renderDrawer(makeItem('s-abierta'), 'BBB2')
    expect(group('N° contenedor').querySelector('button')).not.toBeNull()
    expect(toggle()?.disabled).toBe(false)
  })

  it('un repuesto en stock no se bloquea aunque su última fase tenga la marca apagada', () => {
    renderDrawer(
      makeItem('s-cerrada', { surplusAt: '2026-10-01T00:00:00Z' }),
      'BBB2',
    )
    expect(group('N° contenedor').querySelector('button')).not.toBeNull()
    expect(toggle()?.disabled).toBe(false)
  })
})
