// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { XCell, type XCellProps } from './x-cell'

describe('XCell (núcleo)', () => {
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

  function render(props: Partial<XCellProps> = {}) {
    act(() => {
      root.render(<XCell value={23.5} onChange={() => {}} {...props} />)
    })
    return container.textContent ?? ''
  }

  it('usd sin decimals se ve como hasta ahora: sin decimales', () => {
    expect(render()).toBe('$24')
  })

  it('decimals muestra el valor con esa cantidad de decimales', () => {
    expect(render({ decimals: 2 })).toBe('$23.50')
  })

  it('decimals también rige el valor secundario en usd', () => {
    const text = render({
      decimals: 2,
      formulaValue: 4.5,
      onFormulaChange: () => {},
      formulaFormat: 'usd',
    })
    expect(text).toContain('$23.50')
    expect(text).toContain('$4.50')
  })

  it('live oculta el símbolo, con o sin decimals', () => {
    expect(render({ live: true })).toBe('24')
    expect(render({ live: true, decimals: 2 })).toBe('23.50')
  })

  it('decimals no toca pct ni raw', () => {
    expect(render({ format: 'pct', value: 0.1494, decimals: 3 })).toBe('14.94%')
    expect(render({ format: 'raw', value: 0.8, decimals: 3 })).toBe('0.8')
  })

  it('el settingsSlot se muestra sólo con la celda habilitada', () => {
    const slot = <span data-testid="slot">⚙</span>
    render({ settingsSlot: slot })
    expect(container.querySelector('[data-testid="slot"]')).not.toBeNull()

    render({ settingsSlot: slot, disabledReason: 'No aplica' })
    expect(container.querySelector('[data-testid="slot"]')).toBeNull()

    render()
    expect(container.querySelector('[data-testid="slot"]')).toBeNull()
  })
})
