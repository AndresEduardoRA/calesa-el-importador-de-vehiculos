// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArrivalStatus, VehicleArrival } from '../../lib/vehicle-arrival'
import { VehicleArrivalCard } from './vehicle-arrival-card'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('../../actions/project-detail-actions', () => ({
  setPartProjectArrivalDate: vi.fn(),
}))

/**
 * C6 (docs/flujos-por-origen.md §3.5): el proyecto de una unidad China ve su llegada con la fase de
 * llegada de China, y la tarjeta lo dice con «unidad». Hermano de `vehicle-arrival-card.test.tsx`,
 * que no se toca: el vehículo USA y el externo dicen lo de siempre.
 */

function arrival(
  status: ArrivalStatus,
  over: Partial<VehicleArrival> = {},
): VehicleArrival {
  return {
    status,
    basis: 'history',
    arrivedOn: status === 'arrived' ? '2026-03-09' : null,
    eta: null,
    phaseName: 'Llegada a Bolivia',
    endedIn: status === 'ended' ? 'Cancelada' : null,
    flow: 'china',
    ...over,
  }
}

describe('VehicleArrivalCard — una unidad China', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  function render(a: VehicleArrival) {
    act(() => {
      root.render(
        <VehicleArrivalCard
          projectId="p1"
          arrival={a}
          vehicleMode="china"
          canEdit
        />,
      )
    })
    return host.textContent ?? ''
  }

  it('el título dice «Llegada de la unidad» y el de un vehículo sigue diciendo «Llegada del vehículo»', () => {
    render(arrival('arrived'))
    expect(
      host.querySelector('[aria-label="Llegada de la unidad"]'),
    ).not.toBeNull()
    render(arrival('arrived', { flow: 'usa' }))
    expect(
      host.querySelector('[aria-label="Llegada del vehículo"]'),
    ).not.toBeNull()
    // Un externo (fecha manual) no trae `flow`.
    const { flow: _flow, ...external } = arrival('arrived', { basis: 'manual' })
    render(external)
    expect(
      host.querySelector('[aria-label="Llegada del vehículo"]'),
    ).not.toBeNull()
  })

  it.each([
    [
      'arrived',
      /primera vez que la unidad entró a «Llegada a Bolivia» en el flujo China/,
    ],
    ['passed', /La unidad ya está en «Llegada a Bolivia» o más adelante/],
    [
      'ended',
      /La unidad terminó en una fase final sin haber pasado nunca por «Llegada a Bolivia»/,
    ],
    [
      'pending',
      /cuando la unidad entra a «Llegada a Bolivia» en el flujo China/,
    ],
    ['unconfigured', /Configuración → Flujos, pestaña China/],
  ] as const)(
    '%s: explica de dónde sale la fecha con la unidad',
    (status, rx) => {
      expect(render(arrival(status))).toMatch(rx)
    },
  )

  it('la fecha de una unidad nunca se edita a mano: no hay formulario aunque el estado sea pendiente', () => {
    render(arrival('pending'))
    expect(host.querySelector('form')).toBeNull()
  })
})
