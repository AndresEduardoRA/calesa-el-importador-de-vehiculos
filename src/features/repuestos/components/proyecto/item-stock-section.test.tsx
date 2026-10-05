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
import { ITEM_FIELDS } from '../../lib/item-fields'
import type { WaitLiftLine } from '../../lib/wait-lift'
import type { ItemActionResult, ProjectItem } from '../../types'

const mocks = vi.hoisted(() => ({
  previewPartWaitLift: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('../../actions/wait-lift-actions', () => ({
  previewPartWaitLift: (...args: unknown[]) =>
    mocks.previewPartWaitLift(...args),
}))

import { ItemStockSection } from './item-stock-section'

/**
 * H10: al ENVIAR «Pasar a stock» (con la nota ya válida) se pregunta si ese repuesto era el que faltaba
 * para una espera. Con líneas se pide confirmar listándolas y recién entonces se pasa a stock; sin líneas
 * el flujo es el de siempre, sin diálogo extra.
 */

const LINE: WaitLiftLine = {
  entityKind: 'vehicle',
  entityId: 'v1',
  entityLabel: 'Hilux · 12345',
  stateName: 'Embarcado',
  waitStateName: 'Instalado',
  total: 2,
  arrived: 0,
  pending: 2,
  label: 'x',
}

function makeItem(surplusAt: string | null = null): ProjectItem {
  const base = Object.fromEntries(
    ITEM_FIELDS.map((f) => [f.key, f.key === 'priceCurrency' ? 'USD' : null]),
  ) as ProjectItem['values']
  return {
    id: 'i1',
    stateId: 's1',
    surplusAt,
    surplusNote: surplusAt ? 'sobró' : null,
    values: { ...base, description: 'Faro', quantity: 1 },
    transport: { follows: 'own', source: 'own' },
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: null,
  }
}

describe('ItemStockSection: pasar a stock pregunta a quién destraba (H10)', () => {
  let host: HTMLDivElement
  let root: Root
  let onMark: Mock<(itemId: string, note: string) => Promise<ItemActionResult>>

  beforeEach(() => {
    ;(
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    mocks.previewPartWaitLift.mockReset()
    mocks.toast.error.mockReset()
    onMark = vi.fn().mockResolvedValue({ ok: true }) as typeof onMark
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    document.body.innerHTML = ''
  })

  function render(item: ProjectItem = makeItem(), canEdit = true) {
    act(() => {
      root.render(
        <ItemStockSection
          projectId="p1"
          item={item}
          canEdit={canEdit}
          onMark={onMark}
        />,
      )
    })
  }

  const buttons = (name: string) =>
    Array.from(document.body.querySelectorAll('button')).filter(
      (b) => b.textContent?.trim() === name,
    )

  async function click(el: HTMLElement | undefined) {
    if (!el) {
      throw new Error('No hay botón')
    }
    await act(async () => {
      el.click()
    })
  }

  async function openFormAndWrite(note: string) {
    await click(buttons('Pasar a stock')[0])
    const textarea = host.querySelector<HTMLTextAreaElement>('textarea')!
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(textarea, note)
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  const submit = () => buttons('Pasar a stock')[0]
  const details = () =>
    Array.from(
      document.body.querySelectorAll('[data-testid="confirm-detail"]'),
    ).map((li) => li.textContent)

  it('sin líneas: pregunta con el proyecto y el repuesto, y pasa a stock sin diálogo extra', async () => {
    mocks.previewPartWaitLift.mockResolvedValue({ lines: [] })
    render()
    await openFormAndWrite('sobró')
    await click(submit())

    expect(mocks.previewPartWaitLift).toHaveBeenCalledWith({
      projectId: 'p1',
      itemId: 'i1',
    })
    expect(
      document.body.querySelector('[data-testid="confirm-details"]'),
    ).toBeNull()
    expect(buttons('Sí, pasar a stock')).toHaveLength(0)
    expect(onMark).toHaveBeenCalledWith('i1', 'sobró')
  })

  it('con líneas: pide confirmar listándolas y recién al confirmar pasa a stock', async () => {
    mocks.previewPartWaitLift.mockResolvedValue({ lines: [LINE] })
    render()
    await openFormAndWrite('  sobró  ')
    await click(submit())

    expect(details()).toEqual([
      'Destraba al vehículo Hilux · 12345, que espera «Instalado» para pasar a «Embarcado»: llegaron 0 de 2.',
    ])
    const dialog = Array.from(document.body.children).find((c) => c !== host)!
    expect(dialog.textContent).toContain('Pasar a stock')
    expect(dialog.textContent).toContain(
      'Este repuesto es el que faltaba: pasarlo a stock destraba a los que están en la lista.',
    )
    expect(onMark).not.toHaveBeenCalled()

    await click(buttons('Sí, pasar a stock')[0])
    // La nota viaja ya recortada, como siempre.
    expect(onMark).toHaveBeenCalledWith('i1', 'sobró')
  })

  it('con líneas, cancelar no pasa a stock y deja el formulario usable', async () => {
    mocks.previewPartWaitLift.mockResolvedValue({ lines: [LINE] })
    render()
    await openFormAndWrite('sobró')
    await click(submit())
    await click(buttons('Cancelar').at(-1))

    expect(onMark).not.toHaveBeenCalled()
    expect(details()).toEqual([])
    expect(host.querySelector('textarea')?.value).toBe('sobró')
    expect(submit()?.disabled).toBe(false)
  })

  it('si la consulta da error: avisa y NO pasa a stock', async () => {
    mocks.previewPartWaitLift.mockResolvedValue({
      error: 'Ese repuesto no es de ese proyecto.',
    })
    render()
    await openFormAndWrite('sobró')
    await click(submit())

    expect(mocks.toast.error).toHaveBeenCalledWith(
      'Ese repuesto no es de ese proyecto.',
    )
    expect(buttons('Sí, pasar a stock')).toHaveLength(0)
    expect(onMark).not.toHaveBeenCalled()
    expect(submit()?.disabled).toBe(false)
  })

  it('si la consulta se cae (red): avisa, no pasa a stock y el botón se libera', async () => {
    mocks.previewPartWaitLift.mockRejectedValue(new Error('fetch failed'))
    render()
    await openFormAndWrite('sobró')
    await click(submit())

    expect(mocks.toast.error).toHaveBeenCalledTimes(1)
    expect(onMark).not.toHaveBeenCalled()
    expect(submit()?.disabled).toBe(false)
  })

  it('sin nota no se consulta nada: el botón está deshabilitado', async () => {
    render()
    await openFormAndWrite('   ')
    expect(submit()?.disabled).toBe(true)
    await click(submit())
    expect(mocks.previewPartWaitLift).not.toHaveBeenCalled()
    expect(onMark).not.toHaveBeenCalled()
  })

  it('un repuesto que ya está en stock no ofrece pasar a stock ni consulta', () => {
    render(makeItem('2026-10-01T00:00:00Z'))
    expect(host.textContent).toContain('En stock desde')
    expect(buttons('Pasar a stock')).toHaveLength(0)
    expect(mocks.previewPartWaitLift).not.toHaveBeenCalled()
  })
})
