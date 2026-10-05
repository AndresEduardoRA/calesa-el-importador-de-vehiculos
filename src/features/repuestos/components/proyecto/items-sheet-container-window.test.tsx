// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { containerWindowHint } from '@/lib/container-window'
import { ITEM_FIELDS, type ItemFieldKey } from '../../lib/item-fields'
import type {
  ItemOptions,
  PartTransition,
  PedidoState,
  ProjectItem,
} from '../../types'
import { ItemsSheet } from './items-sheet'

/**
 * H9 en la hoja del proyecto: con la marca «Se puede asignar contenedor» apagada en la fase de un
 * repuesto (y el repuesto fuera de stock), la celda «N° contenedor» queda de sólo lectura con el
 * aviso; las demás celdas de la fila siguen editables, y las filas de otras fases no cambian.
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

function state(
  id: string,
  name: string,
  allowsContainerAssignment: boolean,
  isInitial = false,
): PedidoState {
  return {
    id,
    name,
    color: '#888',
    isActive: true,
    isFinal: false,
    isInitial,
    allowsContainerAssignment,
  }
}

const STATES = [
  state('s-abierta', 'Comprando', true, true),
  state('s-cerrada', 'En puerto', false),
]
const TRANSITIONS: PartTransition[] = []
const HINT = containerWindowHint('En puerto')

function makeItem(
  id: string,
  over: {
    stateId?: string
    surplusAt?: string | null
    follows?: 'own' | 'vehicle'
    container?: string | null
  } = {},
): ProjectItem {
  const base = Object.fromEntries(
    ITEM_FIELDS.map((f) => [f.key, f.key === 'priceCurrency' ? 'USD' : null]),
  ) as Record<ItemFieldKey, string | number | null>
  const follows = over.follows ?? 'own'
  return {
    id,
    stateId: over.stateId ?? 's-cerrada',
    surplusAt: over.surplusAt ?? null,
    surplusNote: null,
    values: {
      ...base,
      description: `Repuesto ${id}`,
      quantity: 1,
      container: over.container ?? 'MSKU1',
      tracking: 'TRK-1',
    },
    transport: {
      follows,
      source: follows === 'vehicle' ? 'usa' : 'own',
    },
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: null,
  }
}

describe('ItemsSheet y la marca de contenedor de la fase (H9)', () => {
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
  })

  function render(items: ProjectItem[], canEdit = true) {
    act(() => {
      root.render(
        <ItemsSheet
          items={items}
          states={STATES}
          transitions={TRANSITIONS}
          options={OPTIONS}
          canEdit={canEdit}
          canAdvance={false}
          movingIds={new Set()}
          documentSummaries={new Map()}
          highlightIds={[]}
          onOpenItem={vi.fn()}
          onSaveField={vi.fn()}
          onInvalid={vi.fn()}
          onMove={vi.fn()}
          onAdd={() => Promise.resolve(true)}
        />,
      )
    })
  }

  const row = (id: string) =>
    host.querySelector<HTMLElement>(`tr[data-item-id="${id}"]`) as HTMLElement
  /** La celda editable de un campo (la de sólo lectura no lleva `data-cell`). */
  const editable = (id: string, field: string) =>
    row(id).querySelector(`[data-cell][data-field="${field}"]`)
  const locked = (id: string) => row(id).querySelector('[data-locked]')

  it('en una fase con la marca apagada, «N° contenedor» es de sólo lectura con el aviso (el valor sigue a la vista)', () => {
    render([makeItem('i1')])
    expect(editable('i1', 'container')).toBeNull()
    const cell = locked('i1')
    expect(cell).not.toBeNull()
    expect(cell?.textContent).toContain('MSKU1')
    expect(cell?.getAttribute('title')).toBe(HINT)
    expect(cell?.textContent).toContain(
      'En «En puerto» no se asigna contenedor',
    )
  })

  it('los demás campos de la fila siguen editables', () => {
    render([makeItem('i1')])
    for (const field of ['description', 'tracking', 'eta', 'departedAt']) {
      expect(editable('i1', field), field).not.toBeNull()
    }
  })

  it('en una fase con la marca encendida nada cambia: el contenedor se edita', () => {
    render([makeItem('i1', { stateId: 's-abierta' })])
    expect(editable('i1', 'container')).not.toBeNull()
    expect(locked('i1')).toBeNull()
  })

  it('cada fila mira SU fase: una cerrada y una abierta conviven', () => {
    render([makeItem('i1'), makeItem('i2', { stateId: 's-abierta' })])
    expect(editable('i1', 'container')).toBeNull()
    expect(locked('i1')).not.toBeNull()
    expect(editable('i2', 'container')).not.toBeNull()
    expect(locked('i2')).toBeNull()
  })

  it('un repuesto en stock está fuera del flujo: no se bloquea', () => {
    render([makeItem('i1', { surplusAt: '2026-10-01T00:00:00Z' })])
    expect(editable('i1', 'container')).not.toBeNull()
    expect(locked('i1')).toBeNull()
  })

  it('un repuesto que viaja con el vehículo ya ve el contenedor del vehículo, de sólo lectura: sin el aviso del propio', () => {
    render([makeItem('i1', { follows: 'vehicle', container: 'VEH-1' })])
    expect(editable('i1', 'container')).toBeNull()
    expect(locked('i1')).toBeNull()
    expect(row('i1').textContent).toContain('VEH-1')
  })

  it('sin permiso de editar la hoja ya es de sólo lectura: no hay candado que explicar', () => {
    render([makeItem('i1')], false)
    expect(editable('i1', 'container')).toBeNull()
    expect(locked('i1')).toBeNull()
  })
})
