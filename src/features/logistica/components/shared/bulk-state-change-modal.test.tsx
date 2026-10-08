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
import type {
  BulkTransitionApplyInput,
  BulkTransitionResultRow,
  EntityVehicleRow,
} from '../../types'

type ApplyFn = (
  vehicles: BulkTransitionApplyInput[],
  toStateId: string,
  note: string | null,
) => Promise<BulkTransitionResultRow[]>

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))

import { BulkStateChangeModal } from './bulk-state-change-modal'

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const vehicle: EntityVehicleRow = {
  entityVehicleId: 'v1',
  vehicleId: 'v1',
  lot: '100',
  name: 'Kia Sportage',
  currentStateId: 'a',
  currentStateName: 'En puerto',
  currentStateColor: '#1d4ed8',
}

describe('BulkStateChangeModal: la ventana de la nota', () => {
  let container: HTMLDivElement
  let root: Root
  let onApply: Mock<ApplyFn>

  beforeEach(async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    onApply = vi.fn<ApplyFn>(async () => [
      {
        vehicleId: 'v1',
        lot: '100',
        name: 'Kia Sportage',
        ok: true,
        error: null,
      },
    ])
    await act(async () => {
      root.render(
        <BulkStateChangeModal
          open
          onClose={vi.fn()}
          vehicles={[vehicle]}
          states={[{ id: 'b', name: 'En camino' } as VehicleState]}
          presetToStateId="b"
          onPreview={async () => [
            {
              vehicleId: 'v1',
              lot: '100',
              name: 'Kia Sportage',
              currentStateName: 'En puerto',
              fromStateId: 'a',
              blocked: false,
              reason: null,
            },
          ]}
          onApply={onApply}
        />,
      )
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  const button = (name: string | RegExp) =>
    Array.from(document.body.querySelectorAll('button')).find((b) => {
      const t = b.textContent?.replace(/\s+/g, ' ').trim() ?? ''
      return typeof name === 'string' ? t === name : name.test(t)
    })

  async function click(name: string | RegExp) {
    const b = button(name)
    expect(b, `botón «${String(name)}»`).toBeTruthy()
    await act(async () => b!.click())
  }

  it('«Cancelar» en la nota NO llama a onApply: no se mueve ningún vehículo', async () => {
    await click(/Avanzar con 1/)
    expect(document.body.textContent).toContain('Nota para el cambio de estado')
    // Hay dos «Cancelar»: el del pie del lote y el de la nota; el de la nota es el último.
    const cancels = Array.from(document.body.querySelectorAll('button')).filter(
      (b) => b.textContent?.trim() === 'Cancelar',
    )
    await act(async () => cancels[cancels.length - 1]!.click())
    expect(onApply).not.toHaveBeenCalled()
  })

  it('«Mover sin nota» aplica con la nota en null', async () => {
    await click(/Avanzar con 1/)
    await click('Mover sin nota')
    expect(onApply).toHaveBeenCalledTimes(1)
    expect(onApply.mock.calls[0]?.[2]).toBeNull()
  })

  it('la ventana de la nota lleva el tope de 2000 y su contador (una más larga rechazaría el cambio)', async () => {
    await click(/Avanzar con 1/)
    const input =
      document.body.querySelector<HTMLInputElement>('input[type="text"]')
    expect(input?.getAttribute('maxlength')).toBe('2000')
    expect(document.body.textContent).toContain('0 / 2000')
  })
})
