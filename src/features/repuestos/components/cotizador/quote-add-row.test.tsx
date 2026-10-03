// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { QuoteAddRow } from './quote-add-row'

/**
 * La fila de «agregar» que cierra cada bloque: Enter o Tab crean la línea (y el foco se
 * va al costo), Esc borra lo escrito, y sin nombre no hay línea: Tab pasa de largo.
 */
describe('QuoteAddRow', () => {
  let container: HTMLDivElement
  let root: Root
  let added: string[]

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    added = []
    act(() => {
      root.render(
        <table>
          <tbody>
            <QuoteAddRow
              block="import"
              columnCount={7}
              onAdd={(d) => added.push(d)}
            />
          </tbody>
        </table>,
      )
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  const input = () => container.querySelector('input')!

  function type(text: string) {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(input(), text)
      input().dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key: name,
      bubbles: true,
      cancelable: true,
      ...init,
    })
    act(() => {
      input().dispatchEvent(event)
    })
    return event
  }

  it('Enter crea la línea con el nombre recortado y deja el campo vacío', () => {
    type('  Parachoque  ')
    const event = key('Enter')
    expect(added).toEqual(['Parachoque'])
    expect(input().value).toBe('')
    expect(event.defaultPrevented).toBe(true)
  })

  it('Tab también la crea, y se queda con el Tab (el foco lo mueve la hoja)', () => {
    type('Fender')
    const event = key('Tab')
    expect(added).toEqual(['Fender'])
    expect(event.defaultPrevented).toBe(true)
  })

  it('Shift+Tab no crea nada: es volver atrás', () => {
    type('Fender')
    const event = key('Tab', { shiftKey: true })
    expect(added).toEqual([])
    expect(event.defaultPrevented).toBe(false)
    expect(input().value).toBe('Fender')
  })

  it('sin nombre no hay línea: Tab y Enter pasan de largo', () => {
    const tab = key('Tab')
    key('Enter')
    expect(added).toEqual([])
    expect(tab.defaultPrevented).toBe(false)
  })

  it('un nombre en blanco tampoco', () => {
    type('   ')
    key('Enter')
    expect(added).toEqual([])
  })

  it('Esc borra lo escrito', () => {
    type('Fender')
    key('Escape')
    expect(input().value).toBe('')
    expect(added).toEqual([])
  })

  it('se identifica por bloque, para el teclado y para quien lo lee', () => {
    expect(input().getAttribute('aria-label')).toBe(
      'Agregar un repuesto importado',
    )
    expect(input().hasAttribute('data-add-input')).toBe(true)
  })
})
