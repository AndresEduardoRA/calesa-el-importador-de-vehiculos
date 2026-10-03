// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { QuoteNumberCell } from './quote-number-cell'

/**
 * La celda de monto de la hoja del cotizador: muestra lo sugerido, queda «modificada»
 * cuando se pisa (con «Volver al sugerido»), pide el monto cuando no hay valor, y es parte
 * de la grilla de teclado.
 */
describe('QuoteNumberCell', () => {
  let container: HTMLDivElement
  let root: Root
  let changes: number[]
  let clears: number

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    changes = []
    clears = 0
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(props: {
    value: number | null
    suggested?: number | null
    emptyLabel?: string
  }) {
    act(() => {
      root.render(
        <QuoteNumberCell
          ariaLabel="Logística de Fender"
          nav={{ row: 2, col: 2 }}
          onChange={(n) => changes.push(n)}
          onClear={() => {
            clears += 1
          }}
          {...props}
        />,
      )
    })
  }

  it('lo sugerido se ve sin marca de modificado', () => {
    render({ value: 40, suggested: 40 })
    expect(container.textContent).toBe('40,00')
    expect(container.querySelector('[data-modified]')).toBeNull()
    expect(container.querySelector('[title="Volver al sugerido"]')).toBeNull()
  })

  it('pisado: «modificado · sugerido N» y el botón «Volver al sugerido» que vacía la celda', () => {
    render({ value: 80, suggested: 40 })
    expect(container.querySelector('[data-modified]')?.textContent).toBe(
      'modificado · sugerido 40,00',
    )
    const revert = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Volver al sugerido"]',
    )!
    act(() => revert.click())
    expect(clears).toBe(1)
    expect(changes).toEqual([])
  })

  it('un valor escrito donde no hay sugerencia no es «modificado»: no hay a qué volver', () => {
    render({ value: 650, suggested: null })
    expect(container.querySelector('[data-modified]')).toBeNull()
    expect(
      container.querySelector('button[aria-label="Volver al sugerido"]'),
    ).toBeNull()
  })

  it('sin valor dice qué falta, no un cero', () => {
    render({ value: null, emptyLabel: 'pide el monto' })
    expect(container.textContent).toBe('pide el monto')
    render({ value: null })
    expect(container.textContent).toBe('—')
  })

  it('es una celda de la grilla de teclado, con nombre accesible', () => {
    render({ value: 40, suggested: 40 })
    const cell = container.querySelector('[data-cell]')!
    expect(cell.getAttribute('data-row')).toBe('2')
    expect(cell.getAttribute('data-col')).toBe('2')
    expect(cell.getAttribute('aria-label')).toBe('Logística de Fender')
    expect(cell.querySelector('button')).not.toBeNull()
  })

  it('un monto tecleado se redondea a centavos', () => {
    render({ value: 40, suggested: 40 })
    const button = container.querySelector('button')!
    act(() => {
      button.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: '7',
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    const input = container.querySelector('input')!
    expect(input.value).toBe('7')
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(input, '12.3456')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    // XCell recorta a 3 decimales (12,346) y la celda a centavos.
    expect(changes).toEqual([12.35])
  })
})
