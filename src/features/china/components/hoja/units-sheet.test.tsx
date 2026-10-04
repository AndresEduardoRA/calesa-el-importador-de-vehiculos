// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_TRANSPORT,
  type ChinaState,
  type ChinaUnitRow,
} from '../../types'

vi.mock('next/navigation', () => ({
  usePathname: () => '/china',
  useSearchParams: () => new URLSearchParams('fase=abc&page=2'),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

import { UnitsSheet } from './units-sheet'

const STATES: ChinaState[] = [
  {
    id: 's1',
    name: 'Pagado',
    color: '#336699',
    isInitial: true,
    isFinal: false,
    isActive: true,
    sortOrder: 1,
  },
]

function unit(id: string, over: Partial<ChinaUnitRow> = {}): ChinaUnitRow {
  return {
    id,
    quoteId: 'q1',
    modelLabel: 'BYD Han 2025',
    vin: null,
    clientName: 'Ana Pérez',
    stateId: 's1',
    transport: EMPTY_TRANSPORT,
    ordinal: { position: 1, total: 3 },
    ...over,
  }
}

describe('UnitsSheet', () => {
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
  })

  function render(over: {
    selectable?: boolean
    selected?: string[]
    units?: ChinaUnitRow[]
  }) {
    const onToggleUnit = vi.fn()
    const onToggleAll = vi.fn()
    act(() => {
      root.render(
        <UnitsSheet
          units={
            over.units ?? [
              unit('u1'),
              unit('u2', { ordinal: { position: 2, total: 3 } }),
            ]
          }
          states={STATES}
          selectable={over.selectable ?? true}
          selected={new Set(over.selected ?? [])}
          onToggleUnit={onToggleUnit}
          onToggleAll={onToggleAll}
        />,
      )
    })
    return { onToggleUnit, onToggleAll }
  }

  it('dibuja una fila por unidad, con «Unidad 2 de 3» para distinguir las iguales de una venta', () => {
    render({})
    const rows = container.querySelectorAll('tr[data-unit-row]')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.textContent).toContain('Unidad 1 de 3')
    expect(rows[1]?.textContent).toContain('Unidad 2 de 3')
    expect(rows[0]?.textContent).toContain('Pagado')
  })

  it('una venta de una sola unidad no lleva «Unidad 1 de 1»', () => {
    render({ units: [unit('u1', { ordinal: { position: 1, total: 1 } })] })
    expect(container.textContent).not.toContain('Unidad 1 de 1')
  })

  it('el enlace a la ficha lleva el returnTo de esta pantalla, con sus filtros', () => {
    render({})
    const href = container.querySelector('tbody a')?.getAttribute('href')
    expect(href).toBe(
      '/china/unidades/u1?returnTo=%2Fchina%3Ffase%3Dabc%26page%3D2',
    )
  })

  it('sin china.unit.advance no hay checkboxes', () => {
    render({ selectable: false })
    expect(container.querySelector('input[type="checkbox"]')).toBeNull()
  })

  it('con ella se selecciona una unidad o todas las de la página', () => {
    const { onToggleUnit, onToggleAll } = render({})
    const boxes = container.querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"]',
    )
    expect(boxes).toHaveLength(3)
    act(() => boxes[1]?.click())
    expect(onToggleUnit).toHaveBeenCalledWith('u1')
    act(() => boxes[0]?.click())
    expect(onToggleAll).toHaveBeenCalledWith(['u1', 'u2'], true)
  })

  it('las seleccionadas se marcan', () => {
    render({ selected: ['u2'] })
    const rows = container.querySelectorAll('tr[data-unit-row]')
    expect(rows[0]?.getAttribute('data-selected')).toBe('false')
    expect(rows[1]?.getAttribute('data-selected')).toBe('true')
  })
})
