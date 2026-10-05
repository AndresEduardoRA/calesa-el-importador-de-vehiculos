// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehicleArrival } from '../../lib/vehicle-arrival'
import type { VehicleDisplayMode } from '../../lib/vehicle-display'
import { VehicleArrivalCard } from './vehicle-arrival-card'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('../../actions/project-detail-actions', () => ({
  setPartProjectArrivalDate: vi.fn(),
}))

/**
 * H10 (docs/flujos-por-origen.md §3.3): con el vehículo en la papelera (o purgado) las esperas de
 * los repuestos a una fase del vehículo no aplican, y la tarjeta lo dice. Hermano de
 * `vehicle-arrival-card.test.tsx`, que no se toca.
 */

const MANUAL: VehicleArrival = {
  status: 'pending',
  basis: 'manual',
  arrivedOn: null,
  eta: null,
  phaseName: 'En patio',
  endedIn: null,
}
const HISTORY: VehicleArrival = {
  status: 'arrived',
  basis: 'history',
  arrivedOn: '2026-03-09',
  eta: null,
  phaseName: 'En patio',
  endedIn: null,
}

describe('VehicleArrivalCard — las esperas de los repuestos con el vehículo ilegible (H10)', () => {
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

  function render(arrival: VehicleArrival, mode: VehicleDisplayMode) {
    act(() => {
      root.render(
        <VehicleArrivalCard
          projectId="p1"
          arrival={arrival}
          vehicleMode={mode}
          canEdit
        />,
      )
    })
  }

  const note = () =>
    host.querySelector<HTMLElement>('[data-testid="arrival-wait-note"]')

  it('un vehículo vinculado que no se puede leer explica que las esperas no aplican', () => {
    render(MANUAL, 'unavailable')
    expect(note()).not.toBeNull()
    expect(note()!.textContent).toContain('papelera')
    expect(note()!.textContent).toContain(
      'las esperas de los repuestos a una fase del vehículo no aplican',
    )
    // La explicación de la fecha manual de siempre sigue ahí.
    expect(host.textContent).toContain('no se puede leer')
  })

  it.each<VehicleDisplayMode>(['live', 'external', 'loose_sale'])(
    'en modo %s no dice nada de esperas',
    (mode) => {
      render(mode === 'live' ? HISTORY : MANUAL, mode)
      expect(note()).toBeNull()
      expect(host.textContent).not.toContain('no aplican')
    },
  )

  it('una unidad China tampoco (no va a la papelera)', () => {
    render({ ...HISTORY, flow: 'china' }, 'china')
    expect(note()).toBeNull()
  })
})
