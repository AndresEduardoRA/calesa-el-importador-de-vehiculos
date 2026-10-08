// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { usePrompt } from './use-confirm'

/**
 * `usePrompt`: «Cancelar» y cerrar la ventana resuelven `null` (quien preguntaba no sigue);
 * enviar vacío o «sin texto» resuelve `''`. Confundirlos hizo que «Cancelar» moviera el
 * vehículo igual, sin nota.
 */

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

type Options = Parameters<ReturnType<typeof usePrompt>['promptText']>[1]

function Harness({
  options,
  onResult,
}: {
  options?: Options
  onResult: (value: string | null) => void
}) {
  const { promptText, dialog } = usePrompt()
  return (
    <>
      <button
        type="button"
        data-testid="open"
        onClick={() => void promptText('¿Nota?', options).then(onResult)}
      >
        abrir
      </button>
      {dialog}
    </>
  )
}

describe('usePrompt', () => {
  let container: HTMLDivElement
  let root: Root
  let results: Array<string | null>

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

  async function open(options?: Options) {
    act(() =>
      root.render(
        <Harness
          {...(options ? { options } : {})}
          onResult={(v) => results.push(v)}
        />,
      ),
    )
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="open"]')!
        .click()
    })
  }

  const button = (name: string) =>
    Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === name,
    )

  async function click(name: string) {
    const b = button(name)
    expect(b, `botón «${name}»`).toBeTruthy()
    await act(async () => b!.click())
  }

  it('«Cancelar» resuelve null', async () => {
    await open()
    await click('Cancelar')
    expect(results).toEqual([null])
  })

  it('confirmar sin escribir resuelve «» (no null): la nota es opcional', async () => {
    await open()
    await click('Confirmar')
    expect(results).toEqual([''])
  })

  it('«skipLabel» agrega un botón que sigue adelante sin texto', async () => {
    await open({ skipLabel: 'Mover sin nota', confirmLabel: 'Mover' })
    await click('Mover sin nota')
    expect(results).toEqual([''])
  })

  it('sin «skipLabel» no hay botón de seguir sin texto', async () => {
    await open()
    expect(button('Mover sin nota')).toBeUndefined()
  })

  it('con «skipLabel», «Cancelar» sigue resolviendo null', async () => {
    await open({ skipLabel: 'Mover sin nota' })
    await click('Cancelar')
    expect(results).toEqual([null])
  })

  describe('maxLength (tope del texto)', () => {
    const input = () => document.body.querySelector('input[type="text"]')!

    it('sin «maxLength» el campo no tiene tope ni contador (los demás usos no cambian)', async () => {
      await open()
      expect(input().hasAttribute('maxlength')).toBe(false)
      expect(document.body.textContent).not.toContain(' / ')
    })

    it('con «maxLength» el campo lo lleva y se ve el contador, enlazado al campo', async () => {
      await open({ maxLength: 2000 })
      expect(input().getAttribute('maxlength')).toBe('2000')
      expect(document.body.querySelector('#prompt-counter')?.textContent).toBe(
        '0 / 2000',
      )
      expect(input().getAttribute('aria-describedby')).toBe('prompt-counter')
    })
  })
})
