// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehicleArrival } from '../../lib/vehicle-arrival'
import type { VehicleDisplayMode } from '../../lib/vehicle-display'
import { VehicleArrivalCard } from './vehicle-arrival-card'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}))
const toastError = vi.fn()
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: (m: string) => toastError(m) },
}))
const setDate = vi.fn(
  async (_input: unknown) => ({ ok: true }) as { ok?: boolean; error?: string },
)
vi.mock('../../actions/project-detail-actions', () => ({
  setPartProjectArrivalDate: (input: unknown) => setDate(input),
}))

const HISTORY: VehicleArrival = {
  status: 'arrived',
  basis: 'history',
  arrivedOn: '2026-03-09',
  eta: null,
  phaseName: 'En patio',
  endedIn: null,
}
const MANUAL: VehicleArrival = {
  status: 'pending',
  basis: 'manual',
  arrivedOn: null,
  eta: null,
  phaseName: 'En patio',
  endedIn: null,
}

describe('VehicleArrivalCard', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.clearAllMocks()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(
    arrival: VehicleArrival,
    mode: VehicleDisplayMode,
    canEdit = true,
  ) {
    act(() => {
      root.render(
        <VehicleArrivalCard
          projectId="p1"
          arrival={arrival}
          vehicleMode={mode}
          canEdit={canEdit}
        />,
      )
    })
  }

  const input = () =>
    container.querySelector<HTMLInputElement>(
      '[aria-label="Fecha de llegada del vehículo"]',
    )

  function type(el: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  it('un vehículo del inventario muestra la fecha del historial y NO se edita a mano', () => {
    render(HISTORY, 'live')
    expect(container.textContent).toContain('Llegó 09/03/2026')
    expect(container.textContent).toContain('primera vez')
    expect(container.textContent).toContain('«En patio»')
    expect(input()).toBeNull()
  })

  it('un externo ofrece la fecha manual a quien puede escribir, y no a quien sólo lee', () => {
    render(MANUAL, 'external')
    expect(input()).not.toBeNull()
    expect(container.textContent).toContain('Sin fecha de llegada')
    expect(container.textContent).toContain('Fuera del inventario')

    render(MANUAL, 'external', false)
    expect(input()).toBeNull()
  })

  it('un vehículo que no se puede leer (papelera) explica por qué la fecha es manual', () => {
    render(MANUAL, 'unavailable')
    expect(container.textContent).toContain('no se puede leer')
    expect(input()).not.toBeNull()
  })

  it('guarda la fecha como ISO a partir de dd/mm/aaaa', async () => {
    render(MANUAL, 'external')
    type(input()!, '05/10/2026')
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(setDate).toHaveBeenCalledWith({
      projectId: 'p1',
      arrivedOn: '2026-10-05',
    })
    // La action revalida: la respuesta ya trae la pantalla nueva.
    expect(refresh).not.toHaveBeenCalled()
  })

  it('una fecha mal escrita no llega a la acción', async () => {
    render(MANUAL, 'external')
    type(input()!, '31/02/2026')
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(setDate).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledWith('Escribí la fecha como dd/mm/aaaa.')
  })

  it('«Quitar» borra la fecha manual (null) y sólo aparece si hay una', async () => {
    render(MANUAL, 'external')
    expect(
      Array.from(container.querySelectorAll('button')).some(
        (b) => b.textContent === 'Quitar',
      ),
    ).toBe(false)

    render(
      { ...MANUAL, status: 'arrived', arrivedOn: '2026-02-01' },
      'external',
    )
    const quitar = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Quitar',
    )!
    await act(async () => {
      quitar.click()
    })
    expect(setDate).toHaveBeenCalledWith({ projectId: 'p1', arrivedOn: null })
  })

  it('sin fase de llegada marcada lo dice y dónde se arregla', () => {
    render(
      {
        status: 'unconfigured',
        basis: 'history',
        arrivedOn: null,
        eta: null,
        phaseName: null,
        endedIn: null,
      },
      'live',
    )
    expect(container.textContent).toContain('Sin fase de llegada marcada')
    expect(container.textContent).toContain('Configuración → Flujos')
  })

  it('un vehículo que terminó en una final sin llegar dice «No llegó (terminó en X)» y no tiene formulario', () => {
    render(
      {
        status: 'ended',
        basis: 'history',
        arrivedOn: null,
        eta: null,
        phaseName: 'En patio',
        endedIn: 'Cancelado',
      },
      'live',
    )
    expect(container.textContent).toContain('No llegó (terminó en Cancelado)')
    expect(container.textContent).toContain('no cumple el requisito')
    expect(container.querySelector('[data-arrival="ended"]')).not.toBeNull()
    expect(container.querySelector('form')).toBeNull()
  })
})
