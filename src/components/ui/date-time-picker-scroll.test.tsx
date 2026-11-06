// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DateTimePicker } from './date-time-picker'

/**
 * El calendario no se cierra por un scroll que no le quita el campo de la vista.
 *
 * Antes se cerraba con el `scroll` de CUALQUIER elemento (listener en captura sobre `window`, sin
 * mirar su origen). Un scroll viejo del cuerpo de un cajón —el que dispara el clic de Playwright al
 * llevar el campo a la vista, o la inercia de un trackpad— llegaba un frame después de abrirlo y lo
 * cerraba (e2e/documentos-vencidos.spec.ts:99, corrida 20261106-194001). Ahora un scroll sólo lo
 * reposiciona; se cierra si el campo quedó fuera de vista.
 *
 * jsdom no tiene layout: los rectángulos se fijan a mano. Por defecto, todo ocupa el viewport
 * (1024×768), así que ningún ancestro recorta; el contenedor con scroll y el botón se pisan aparte.
 */
interface Box {
  top: number
  bottom: number
  left: number
  right: number
}

function rectOf({ top, bottom, left, right }: Box): DOMRect {
  return {
    top,
    bottom,
    left,
    right,
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
    toJSON: () => ({}),
  }
}

const FULL: Box = { top: 0, bottom: 768, left: 0, right: 1024 }
// El cuerpo del cajón: 0–300 px de alto. El botón empieza adentro y puede sacarse.
const BODY: Box = { top: 0, bottom: 300, left: 0, right: 400 }
const BUTTON_VISIBLE: Box = { top: 100, bottom: 140, left: 10, right: 200 }
const BUTTON_OUT: Box = { top: 400, bottom: 440, left: 10, right: 200 }

describe('DateTimePicker: scroll con el calendario abierto', () => {
  let container: HTMLDivElement
  let root: Root
  let body: HTMLDivElement
  let other: HTMLDivElement
  let button: HTMLButtonElement
  let buttonBox: Box

  const panel = () => document.body.querySelector('[role="dialog"]')

  beforeEach(() => {
    buttonBox = BUTTON_VISIBLE
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        if (this === body) {
          return rectOf(BODY)
        }
        if (this === button) {
          return rectOf(buttonBox)
        }
        return rectOf(FULL)
      },
    )
    container = document.createElement('div')
    document.body.appendChild(container)
    body = document.createElement('div')
    body.style.overflowY = 'auto'
    other = document.createElement('div')
    other.style.overflowY = 'auto'
    container.append(body, other)
    const host = document.createElement('div')
    body.appendChild(host)
    root = createRoot(host)

    act(() => {
      root.render(<DateTimePicker mode="date" />)
    })
    button = host.querySelector('button[aria-haspopup="dialog"]')!
    act(() => button.click())
    expect(panel()).not.toBeNull()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  it('el scroll del contenedor que no saca el campo de la vista lo deja abierto', () => {
    act(() => {
      body.dispatchEvent(new Event('scroll'))
    })
    expect(panel()).not.toBeNull()
  })

  it('el scroll de otro contenedor de la página lo deja abierto', () => {
    act(() => {
      other.dispatchEvent(new Event('scroll'))
    })
    expect(panel()).not.toBeNull()
  })

  it('el scroll que nace dentro del propio panel lo deja abierto', () => {
    act(() => {
      panel()!.dispatchEvent(new Event('scroll'))
    })
    expect(panel()).not.toBeNull()
  })

  it('si el scroll deja el campo fuera de vista, se cierra', () => {
    buttonBox = BUTTON_OUT
    act(() => {
      body.dispatchEvent(new Event('scroll'))
    })
    expect(panel()).toBeNull()
  })
})
