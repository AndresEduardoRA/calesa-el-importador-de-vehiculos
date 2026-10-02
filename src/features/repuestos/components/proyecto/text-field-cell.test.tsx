// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { itemField, type ItemFieldValue } from '../../lib/item-fields'
import { TextFieldCell } from './text-field-cell'

/**
 * El contrato de una celda de texto o de fecha de la hoja: se guarda **una sola
 * vez** al salir (Enter y el blur que le sigue no duplican), Esc descarta, lo que
 * no cambió no se guarda y lo inválido avisa en vez de guardar.
 */
describe('TextFieldCell', () => {
  let container: HTMLDivElement
  let root: Root
  let saved: ItemFieldValue[]
  let invalid: string[]

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    saved = []
    invalid = []
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(key: string, value: ItemFieldValue) {
    act(() => {
      root.render(
        <TextFieldCell
          def={itemField(key)!}
          value={value}
          options={[]}
          variant="cell"
          onSave={(v) => saved.push(v)}
          onInvalid={(m) => invalid.push(m)}
        />,
      )
    })
  }

  function click(el: Element) {
    act(() => {
      ;(el as HTMLElement).click()
    })
  }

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

  function key(el: Element, name: string, init: KeyboardEventInit = {}) {
    act(() => {
      el.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: name,
          bubbles: true,
          cancelable: true,
          ...init,
        }),
      )
    })
  }

  const input = () => container.querySelector('input')
  const button = () => container.querySelector('button')

  it('en vista es un botón con el valor, o un guion si está vacío', () => {
    render('tracking', 'TRK-1')
    expect(button()?.textContent).toBe('TRK-1')
    render('tracking', null)
    expect(button()?.textContent).toBe('—')
  })

  it('un clic abre el editor con el valor actual', () => {
    render('tracking', 'TRK-1')
    click(button()!)
    expect(input()?.value).toBe('TRK-1')
  })

  it('teclear un carácter con la celda enfocada la abre con ese carácter', () => {
    render('tracking', 'TRK-1')
    key(button()!, 'x')
    expect(input()?.value).toBe('x')
  })

  it('F2 la abre con el valor actual; Ctrl+tecla no abre nada', () => {
    render('tracking', 'TRK-1')
    key(button()!, 'a', { ctrlKey: true })
    expect(input()).toBeNull()
    key(button()!, 'F2')
    expect(input()?.value).toBe('TRK-1')
  })

  it('Enter guarda una sola vez: el blur que le sigue no duplica el guardado', () => {
    render('tracking', 'TRK-1')
    click(button()!)
    type(input()!, 'TRK-2')
    const el = input()!
    // Las dos cosas en el mismo lote de React, antes de que el editor se
    // desmonte: es lo que pasa cuando el navegador dispara el blur del Enter.
    act(() => {
      el.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      )
      el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(saved).toEqual(['TRK-2'])
  })

  it('salir de la celda (blur) guarda', () => {
    render('tracking', 'TRK-1')
    click(button()!)
    const el = input()!
    type(el, 'TRK-3')
    act(() => el.blur())
    expect(saved).toEqual(['TRK-3'])
  })

  it('Esc descarta lo tecleado y no guarda, ni siquiera con el blur posterior', () => {
    render('tracking', 'TRK-1')
    click(button()!)
    const el = input()!
    type(el, 'NO-SE-GUARDA')
    act(() => {
      el.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      )
      el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(saved).toEqual([])
    expect(input()).toBeNull()
    expect(button()?.textContent).toBe('TRK-1')
  })

  it('un valor que no cambió no se guarda', () => {
    render('tracking', 'TRK-1')
    click(button()!)
    key(input()!, 'Enter')
    expect(saved).toEqual([])
  })

  it('vaciar una celda opcional guarda null; vaciar la descripción avisa y no guarda', () => {
    render('tracking', 'TRK-1')
    click(button()!)
    type(input()!, '')
    key(input()!, 'Enter')
    expect(saved).toEqual([null])

    render('description', 'Faro')
    click(button()!)
    type(input()!, '   ')
    key(input()!, 'Enter')
    expect(saved).toEqual([null])
    expect(invalid).toHaveLength(1)
    expect(invalid[0]).toMatch(/no puede quedar vacío/)
  })

  it('una fecha se teclea dd/mm/aaaa y se guarda como ISO', () => {
    render('eta', null)
    click(button()!)
    expect(input()?.placeholder).toBe('dd/mm/aaaa')
    type(input()!, '05/10/2026')
    key(input()!, 'Enter')
    expect(saved).toEqual(['2026-10-05'])
  })

  it('una fecha que no existe avisa y no guarda', () => {
    render('eta', null)
    click(button()!)
    type(input()!, '31/02/2026')
    key(input()!, 'Enter')
    expect(saved).toEqual([])
    expect(invalid[0]).toMatch(/dd\/mm\/aaaa/)
  })

  it('la fecha actual se muestra en el editor como dd/mm/aaaa', () => {
    render('eta', '2026-10-05')
    click(button()!)
    expect(input()?.value).toBe('05/10/2026')
  })
})
