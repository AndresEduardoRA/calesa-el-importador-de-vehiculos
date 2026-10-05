// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  TrashPreview,
  TrashPreviewRoot,
  TrashRootRef,
} from '@/features/vehiculos/lib/trash'

const previewTrash = vi.fn()
const sendToTrash = vi.fn()
vi.mock('@/features/vehiculos/actions/trash-actions', () => ({
  previewTrash: (roots: unknown) => previewTrash(roots),
  sendToTrash: (...args: unknown[]) => sendToTrash(...args),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { useTrashConfirm } from './use-trash-confirm'

/**
 * El diálogo «Mandar a la papelera». H10: si la vista previa trae `waitLifts` para un root,
 * muestra qué esperas de Repuestos se apagan; sin ellos queda como siempre. Es un aviso: no
 * bloquea ni pide otra casilla.
 */

const REF: TrashRootRef = { origin: 'usa', id: 'v1' }

function previewRoot(over: Partial<TrashPreviewRoot> = {}): TrashPreviewRoot {
  return {
    origin: 'usa',
    id: 'v1',
    exists: true,
    allowed: true,
    blockers: [],
    warnings: [],
    quotes: [],
    links: [],
    ...over,
  }
}

const WARNING = {
  code: 'repuestos_en_curso',
  message: 'Tiene 2 repuestos en curso.',
}

function previewOf(...roots: TrashPreviewRoot[]): TrashPreview {
  return { roots, fingerprint: 'fp-1' }
}

function Harness() {
  const { requestTrash, dialog } = useTrashConfirm()
  return (
    <>
      <button
        type="button"
        data-testid="open"
        onClick={() => void requestTrash([REF])}
      />
      {dialog}
    </>
  )
}

describe('useTrashConfirm — el aviso de las esperas de Repuestos (H10)', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.clearAllMocks()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  async function open(preview: TrashPreview) {
    previewTrash.mockResolvedValue({ ok: true, data: preview })
    act(() => {
      root.render(<Harness />)
    })
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="open"]')!.click()
    })
  }

  const notice = () =>
    document.body.querySelector<HTMLElement>('[data-testid="trash-wait-lift"]')
  const confirmButton = () =>
    Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent === 'Mandar a la papelera',
    ) as HTMLButtonElement | undefined

  it('con waitLifts muestra el bloque con una frase por espera, debajo de las advertencias', async () => {
    await open(
      previewOf(
        previewRoot({
          warnings: [WARNING],
          waitLifts: [
            { stateName: 'Instalación', waitStateName: 'Entregado', items: 2 },
            { stateName: 'Pedido', waitStateName: 'En patio', items: 1 },
          ],
        }),
      ),
    )

    const block = notice()
    expect(block).not.toBeNull()
    expect(block!.textContent).toContain(
      'Sus repuestos dejan de esperar a este vehículo',
    )
    const items = Array.from(block!.querySelectorAll('li')).map(
      (li) => li.textContent,
    )
    expect(items).toEqual([
      '2 repuestos de «Instalación» dejan de esperar que el vehículo llegue a «Entregado» mientras esté en la papelera.',
      '1 repuesto de «Pedido» deja de esperar que el vehículo llegue a «En patio» mientras esté en la papelera.',
    ])
    // Va después de la advertencia, en el mismo root.
    const text = document.body.textContent ?? ''
    expect(text.indexOf(WARNING.message)).toBeLessThan(
      text.indexOf('Sus repuestos dejan de esperar'),
    )
  })

  it('no bloquea ni agrega otra casilla: la de reconocer advertencias ya cubre el caso', async () => {
    await open(
      previewOf(
        previewRoot({
          warnings: [WARNING],
          waitLifts: [
            { stateName: 'Instalación', waitStateName: 'Entregado', items: 2 },
          ],
        }),
      ),
    )

    expect(
      document.body.querySelectorAll('input[type="checkbox"]'),
    ).toHaveLength(1)
    expect(confirmButton()!.disabled).toBe(true)
    const checkbox = document.body.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    )!
    await act(async () => {
      checkbox.click()
    })
    expect(confirmButton()!.disabled).toBe(false)
  })

  it('sin waitLifts el diálogo queda como siempre (advertencia, casilla, sin bloque)', async () => {
    await open(previewOf(previewRoot({ warnings: [WARNING] })))

    expect(notice()).toBeNull()
    expect(document.body.textContent).not.toContain('dejan de esperar')
    expect(document.body.textContent).toContain(WARNING.message)
    expect(
      document.body.querySelectorAll('input[type="checkbox"]'),
    ).toHaveLength(1)
  })

  it('con waitLifts vacío tampoco pinta el bloque', async () => {
    await open(previewOf(previewRoot({ waitLifts: [] })))

    expect(notice()).toBeNull()
    expect(document.body.textContent).toContain(
      'Se puede restaurar en cualquier momento durante 30 días.',
    )
  })
})
