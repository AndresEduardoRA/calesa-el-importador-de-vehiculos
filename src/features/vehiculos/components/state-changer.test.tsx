// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest'
import type { VehicleState } from '@/types/database'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))

import { StateChanger } from './state-changer'

type ChangeFn = (
  toStateId: string,
  note: string | null,
) => Promise<{ ok?: boolean; error?: string }>
;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

function state(id: string, name: string): VehicleState {
  return {
    id,
    name,
    color: '#1d4ed8',
    is_final: false,
  } as VehicleState
}

describe('StateChanger: la ventana de la nota', () => {
  let container: HTMLDivElement
  let root: Root
  let onChange: Mock<ChangeFn>

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    onChange = vi.fn<ChangeFn>(async () => ({ ok: true }))
    act(() =>
      root.render(
        <StateChanger
          current={state('a', 'En puerto')}
          targets={[state('b', 'En camino')]}
          onChange={onChange}
        />,
      ),
    )
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  const button = (name: string | RegExp) =>
    Array.from(document.body.querySelectorAll('button')).find((b) => {
      const t = b.textContent?.trim() ?? ''
      return typeof name === 'string' ? t === name : name.test(t)
    })

  async function click(name: string | RegExp) {
    const b = button(name)
    expect(b, `botón «${String(name)}»`).toBeTruthy()
    await act(async () => b!.click())
  }

  async function openNoteWindow() {
    await click(/Cambiar estado/)
    await click(/En camino/)
  }

  it('«Cancelar» en la nota NO llama a la RPC: el vehículo no se mueve', async () => {
    await openNoteWindow()
    expect(document.body.textContent).toContain('Nota para el cambio a')
    await click('Cancelar')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('«Mover sin nota» mueve con la nota en null', async () => {
    await openNoteWindow()
    await click('Mover sin nota')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('b', null)
  })

  it('«Confirmar» con texto manda la nota escrita', async () => {
    await openNoteWindow()
    const input =
      document.body.querySelector<HTMLInputElement>('input[type="text"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!
      setter.call(input, '  llegó el lunes ')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click('Confirmar')
    expect(onChange).toHaveBeenCalledWith('b', 'llegó el lunes')
  })
})
