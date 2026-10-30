// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

  describe('rótulo: nunca pisa el contenido', () => {
    function rect(left: number, width: number): DOMRect {
      return {
        left,
        width,
        right: left + width,
        x: left,
        y: 0,
        top: 0,
        bottom: 44,
        height: 44,
        toJSON: () => ({}),
      }
    }

    /** jsdom no maqueta: la celda mide 276 px y el texto del monto empieza en 190. */
    function conMedidas(labelNatural: number) {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: Element) {
          if (this.matches('div.group')) {
            return rect(0, 276)
          }
          if (this.matches('button > span')) {
            return rect(190, 70)
          }
          return rect(0, 0)
        },
      )
      vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(
        labelNatural,
      )
    }

    afterEach(() => vi.restoreAllMocks())

    it('sin rótulo no agrega ni estilo ni title: las celdas de las hojas no cambian', () => {
      conMedidas(500)
      render({ compact: true })
      expect(container.firstElementChild?.getAttribute('style')).toBeNull()
      expect(container.querySelector('button')?.hasAttribute('title')).toBe(
        false,
      )
    })

    it('publica el espacio libre a la izquierda del monto (190 − 12 − 6)', () => {
      conMedidas(100)
      render({ label: 'Fee / tax del dealer' })
      const cell = container.firstElementChild as HTMLElement
      expect(cell.style.getPropertyValue('--xcell-label-max')).toBe('172px')
      // Cabe entero: sin title.
      expect(container.querySelector('button')?.hasAttribute('title')).toBe(
        false,
      )
    })

    it('si no cabe se recorta y el texto completo queda en el title; el aria-label no cambia', () => {
      conMedidas(300)
      render({ label: 'Fee / tax del dealer' })
      const button = container.querySelector('button')
      expect(button?.getAttribute('title')).toBe('Fee / tax del dealer')
      expect(button?.getAttribute('aria-label')).toBe('Fee / tax del dealer')
    })

    it('en edición no se mide: el rótulo flota con el foco', () => {
      conMedidas(300)
      render({ label: 'Fee / tax del dealer' })
      const cell = container.firstElementChild as HTMLElement
      const before = cell.style.getPropertyValue('--xcell-label-max')
      act(() => {
        container.querySelector('button')?.click()
      })
      expect(container.querySelector('input')).not.toBeNull()
      expect(cell.style.getPropertyValue('--xcell-label-max')).toBe(before)
    })
  })
})
