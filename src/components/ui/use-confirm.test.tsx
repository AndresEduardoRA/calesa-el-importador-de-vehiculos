// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useConfirm } from './use-confirm'

/**
 * `useConfirm`: el diálogo de confirmación. `details` es aditivo: sin él (o vacío) el diálogo es el de
 * siempre; con él, una lista bajo el mensaje, una línea por ítem.
 */

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

type Options = Parameters<ReturnType<typeof useConfirm>['confirm']>[1]

function Harness({
  message,
  options,
  onResult,
}: {
  message: string
  options?: Options
  onResult: (ok: boolean) => void
}) {
  const { confirm, dialog } = useConfirm()
  return (
    <>
      <button
        type="button"
        data-testid="open"
        onClick={() => void confirm(message, options).then(onResult)}
      >
        abrir
      </button>
      {dialog}
    </>
  )
}

describe('useConfirm', () => {
  let container: HTMLDivElement
  let root: Root
  let results: boolean[]

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    results = []
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  function open(message: string, options?: Options) {
    act(() =>
      root.render(
        <Harness
          message={message}
          {...(options ? { options } : {})}
          onResult={(ok) => results.push(ok)}
        />,
      ),
    )
    act(() => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="open"]')!
        .click()
    })
  }

  const details = () =>
    document.body.querySelector<HTMLElement>('[data-testid="confirm-details"]')
  const detailItems = () =>
    Array.from(
      document.body.querySelectorAll<HTMLElement>(
        '[data-testid="confirm-detail"]',
      ),
    )
  const button = (name: string) =>
    Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === name,
    )!

  it('sin details: título, mensaje y botones de siempre, y ninguna lista', () => {
    open('¿Seguro?')
    expect(document.body.textContent).toContain('Confirmar')
    expect(document.body.textContent).toContain('¿Seguro?')
    expect(button('Cancelar')).toBeTruthy()
    expect(details()).toBeNull()
  })

  it('con details vacío tampoco pinta la lista', () => {
    open('¿Seguro?', { details: [] })
    expect(details()).toBeNull()
  })

  it('con details: una <ul> bajo el mensaje con un <li> por línea, en orden', () => {
    open('Cerrar el proyecto.', {
      title: 'Cerrar proyecto',
      confirmLabel: 'Sí, cerrar',
      details: ['Primera línea.', 'Segunda línea.'],
    })
    const ul = details()!
    expect(ul.tagName).toBe('UL')
    expect(detailItems().map((li) => li.textContent)).toEqual([
      'Primera línea.',
      'Segunda línea.',
    ])
    expect(detailItems().every((li) => li.tagName === 'LI')).toBe(true)
    // Está después del mensaje y antes de los botones.
    const message = Array.from(document.body.querySelectorAll('p')).find((p) =>
      p.textContent?.includes('Cerrar el proyecto.'),
    )!
    expect(
      message.compareDocumentPosition(ul) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      ul.compareDocumentPosition(button('Sí, cerrar')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('dos líneas iguales no rompen la lista', () => {
    open('x', { details: ['igual', 'igual'] })
    expect(detailItems()).toHaveLength(2)
  })

  it('confirmar resuelve true y cierra el diálogo con su lista', async () => {
    open('x', { details: ['una'], confirmLabel: 'Sí' })
    await act(async () => {
      button('Sí').click()
    })
    expect(results).toEqual([true])
    expect(details()).toBeNull()
  })

  it('cancelar resuelve false', async () => {
    open('x', { details: ['una'] })
    await act(async () => {
      button('Cancelar').click()
    })
    expect(results).toEqual([false])
    expect(details()).toBeNull()
  })
})
