// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { StateCell } from './state-cell'

const CURRENT = { id: 'a', name: 'COMPRANDO', color: '#111' }
const NEXT = { id: 'b', name: 'RUTA AEREA', color: '#222' }

describe('StateCell', () => {
  let container: HTMLDivElement
  let root: Root
  let moves: string[]

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    moves = []
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(props: { canMove?: boolean; reachable?: (typeof NEXT)[] }) {
    act(() => {
      root.render(
        <StateCell
          current={CURRENT}
          reachable={props.reachable ?? [NEXT]}
          canMove={props.canMove ?? true}
          pending={false}
          onMove={(to) => moves.push(to)}
        />,
      )
    })
  }

  function key(el: Element, name: string) {
    act(() => {
      el.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: name,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
  }

  function pick(select: HTMLSelectElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(select, value)
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }

  const button = () => container.querySelector('button')
  const select = () => container.querySelector('select')

  it('sin parts.item.advance, o sin destinos posibles, es sólo texto: no se enfoca', () => {
    render({ canMove: false })
    expect(button()).toBeNull()
    expect(container.textContent).toContain('COMPRANDO')
    render({ reachable: [] })
    expect(button()).toBeNull()
    expect(container.textContent).toContain('COMPRANDO')
  })

  it('ofrece la fase actual y las alcanzables, y no mueve hasta confirmar', () => {
    render({})
    act(() => button()!.click())
    expect([...select()!.options].map((o) => o.textContent)).toEqual([
      'COMPRANDO (actual)',
      'RUTA AEREA',
    ])
    pick(select()!, 'b')
    expect(moves).toEqual([])
    key(select()!, 'Enter')
    expect(moves).toEqual(['b'])
  })

  it('confirmar sin cambiar de fase no mueve nada', () => {
    render({})
    act(() => button()!.click())
    key(select()!, 'Enter')
    expect(moves).toEqual([])
  })

  it('Esc cancela: no mueve, ni siquiera con el blur posterior', () => {
    render({})
    act(() => button()!.click())
    const el = select()!
    pick(el, 'b')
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
    expect(moves).toEqual([])
    expect(select()).toBeNull()
  })

  it('salir de la celda con otra fase elegida mueve', () => {
    render({})
    act(() => button()!.click())
    const el = select()!
    pick(el, 'b')
    act(() => el.blur())
    expect(moves).toEqual(['b'])
  })
})
