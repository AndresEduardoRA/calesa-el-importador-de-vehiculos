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

  describe('para una hoja (compact, empty, onClear, formatDisplay)', () => {
    function type(input: HTMLInputElement, text: string) {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!
      act(() => {
        setter.call(input, text)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }

    function openEditor(): HTMLInputElement {
      const button = container.querySelector('button')!
      act(() => button.click())
      return container.querySelector('input')!
    }

    it('formatDisplay sustituye el texto de la vista', () => {
      expect(render({ formatDisplay: (n) => `Bs ${n.toFixed(1)}` })).toBe(
        'Bs 23.5',
      )
    })

    it('empty dibuja un guion en vez del valor', () => {
      expect(render({ value: 0, empty: true })).toBe('—')
    })

    it('empty abre el editor con el borrador vacío', () => {
      render({ value: 0, empty: true })
      expect(openEditor().value).toBe('')
    })

    it('con onClear, confirmar un borrador vacío limpia en vez de guardar 0', () => {
      const changes: number[] = []
      let cleared = 0
      render({
        value: 12,
        onChange: (v) => changes.push(v),
        onClear: () => {
          cleared += 1
        },
      })
      const input = openEditor()
      type(input, '')
      act(() => {
        input.blur()
      })
      expect(cleared).toBe(1)
      expect(changes).toEqual([])
    })

    it('sin onClear, un borrador vacío sigue guardando 0 (como siempre)', () => {
      const changes: number[] = []
      render({ value: 12, onChange: (v) => changes.push(v) })
      const input = openEditor()
      type(input, '')
      act(() => {
        input.blur()
      })
      expect(changes).toEqual([0])
    })

    it('un valor tecleado se confirma con onChange, también con onClear presente', () => {
      const changes: number[] = []
      render({
        value: 12,
        onChange: (v) => changes.push(v),
        onClear: () => {},
      })
      const input = openEditor()
      type(input, '7.5')
      act(() => {
        input.blur()
      })
      expect(changes).toEqual([7.5])
    })

    it('typeToEdit: una cifra tecleada con la celda enfocada abre el editor con ella', () => {
      render({ typeToEdit: true })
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
      expect(container.querySelector('input')?.value).toBe('7')
    })

    it('sin typeToEdit, una cifra no abre el editor', () => {
      render()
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
      expect(container.querySelector('input')).toBeNull()
    })

    it('emptyLabel dice qué falta en vez del guion', () => {
      expect(
        render({ value: 0, empty: true, emptyLabel: 'pide el monto' }),
      ).toBe('pide el monto')
    })

    it('revertTitle nombra el botón de revertir (por defecto, el de siempre)', () => {
      render({ value: 5, defaultValue: 3, formatDisplay: (n) => String(n) })
      expect(
        container.querySelector('button[title]')?.getAttribute('title'),
      ).toBe('Revertir a los valores por defecto')
      render({
        value: 5,
        defaultValue: 3,
        revertTitle: 'Volver al sugerido',
        formatDisplay: (n) => String(n),
      })
      const revert = container.querySelector(
        'button[aria-label="Volver al sugerido"]',
      )
      expect(revert?.getAttribute('title')).toBe('Volver al sugerido')
    })

    it('compact baja la altura de la celda', () => {
      render({ compact: true })
      expect(container.firstElementChild?.className).toContain('h-8')
      expect(container.firstElementChild?.className).not.toContain('h-11')
      render()
      expect(container.firstElementChild?.className).toContain('h-11')
    })
  })
})
