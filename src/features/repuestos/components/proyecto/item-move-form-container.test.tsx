// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PedidoState } from '../../types'
import { ItemMoveForm } from './item-move-form'

/**
 * H9 en el drawer de un repuesto: el aviso lo arma el drawer (`containerNoticeFor`) y el formulario
 * lo muestra al elegir la fase, sólo a quien puede mover.
 */

const state = (id: string, name: string): PedidoState => ({
  id,
  name,
  color: '#888888',
  isActive: true,
  isFinal: false,
  isInitial: false,
  allowsContainerAssignment: true,
})
const PEDIDO = state('p', 'Pedido')
const EN_TRANSITO = state('t', 'En tránsito')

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

function render(over: { canAdvance?: boolean; notice: string | null }) {
  act(() =>
    root.render(
      <ItemMoveForm
        current={PEDIDO}
        reachable={[EN_TRANSITO]}
        canAdvance={over.canAdvance ?? true}
        containerNoticeFor={(to) => (to === 't' ? over.notice : null)}
        onMove={vi.fn()}
      />,
    ),
  )
}

function choose(value: string) {
  const el = container.querySelector('select') as HTMLSelectElement
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      'value',
    )?.set?.call(el, value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const notice = () =>
  container.querySelector('[data-testid="container-advance-notice"]')

describe('ItemMoveForm · el contenedor que la fase actual no deja cargar', () => {
  it('muestra el aviso al elegir la fase que lo pide, y no antes', () => {
    render({ notice: 'La fase pide el contenedor' })
    expect(notice()).toBeNull()
    choose('t')
    expect(notice()?.textContent).toBe('La fase pide el contenedor')
  })

  it('sin nada que decir no hay aviso, y quien no puede mover no lo ve', () => {
    render({ notice: null })
    choose('t')
    expect(notice()).toBeNull()
    act(() => root.unmount())
    root = createRoot(container)
    render({ canAdvance: false, notice: 'La fase pide el contenedor' })
    expect(notice()).toBeNull()
  })
})
