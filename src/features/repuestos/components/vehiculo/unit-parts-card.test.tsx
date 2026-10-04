// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehiclePartsCardData } from '../../queries/vehicle-parts-card'

;(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({
  usePathname: () => '/china/unidades/u1',
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))
// El alta (con selectores que buscan por server actions) se reemplaza: acá sólo importa lo que recibe.
const newProjectModal = vi.fn()
vi.mock('../pedidos/new-project-modal', () => ({
  NewProjectModal: (props: unknown) => {
    newProjectModal(props)
    return <div data-testid="new-project-modal" />
  },
}))

import { UnitPartsCard } from './unit-parts-card'

/**
 * C6 (docs/flujos-por-origen.md §3.1, §12): la tarjeta «Repuestos» de la ficha de una unidad China.
 * Gemela de la de un vehículo: sin proyecto ofrece crearlo (con la unidad ya elegida); con proyecto,
 * su estado derivado y la llegada de la unidad.
 */

const UNIT = {
  id: 'u1',
  label: 'BYD Han 2025 · Unidad 2 de 3',
  clientName: 'Ana',
}

function project(
  over: Partial<NonNullable<VehiclePartsCardData['project']>> = {},
): NonNullable<VehiclePartsCardData['project']> {
  return {
    id: 'p1',
    status: {
      total: 2,
      counts: [
        { id: 'a', name: 'Pedido', color: '#123456', count: 1 },
        { id: 'b', name: 'Instalado', color: '#654321', count: 1 },
      ],
      mostBehind: { id: 'a', name: 'Pedido' },
      complete: false,
      closed: false,
    },
    stockCount: 0,
    arrival: {
      status: 'arrived',
      basis: 'history',
      arrivedOn: '2026-03-09',
      eta: null,
      phaseName: 'Llegada a Bolivia',
      endedIn: null,
      flow: 'china',
    },
    truncated: false,
    ...over,
  } as NonNullable<VehiclePartsCardData['project']>
}

describe('UnitPartsCard', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    newProjectModal.mockClear()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  function render(data: VehiclePartsCardData) {
    act(() => {
      root.render(<UnitPartsCard data={data} unit={UNIT} />)
    })
  }

  it('sin proyecto y con permiso para escribir: dice «Sin repuestos» y ofrece crearlo con la unidad ya elegida', () => {
    render({ canCreate: true, project: null })
    expect(host.querySelector('[data-parts-card="empty"]')).not.toBeNull()
    expect(host.textContent).toContain('Sin repuestos')
    const create = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Crear proyecto de repuestos'),
    )
    expect(create).toBeDefined()
    expect(newProjectModal).toHaveBeenCalled()
    expect(newProjectModal.mock.calls.at(-1)?.[0]).toMatchObject({
      initialChinaUnit: UNIT,
    })
  })

  it('sin permiso para escribir no ofrece crear nada', () => {
    render({ canCreate: false, project: null })
    expect(host.textContent).toContain('Sin repuestos')
    expect(host.querySelector('button')).toBeNull()
    expect(newProjectModal).not.toHaveBeenCalled()
  })

  it('con proyecto: las fases con repuestos, la fase más atrasada, la llegada de la UNIDAD y el enlace al proyecto', () => {
    render({ canCreate: true, project: project() })
    expect(host.querySelector('[data-parts-card="project"]')).not.toBeNull()
    expect(host.querySelector('[data-phase-count="Pedido"]')).not.toBeNull()
    expect(host.textContent).toContain('Fase más atrasada')
    expect(host.querySelector('[data-parts-arrival]')?.textContent).toMatch(
      /^Unidad: Llegó 09\/03\/2026/,
    )
    const link = host.querySelector<HTMLAnchorElement>('a')
    expect(link?.getAttribute('href')).toMatch(/^\/repuestos\/proyectos\/p1/)
    expect(link?.textContent).toBe('Ver proyecto')
  })

  it('un proyecto cerrado se dice cerrado, y no ofrece crear otro', () => {
    render({
      canCreate: true,
      project: project({
        status: { ...project().status, closed: true },
      }),
    })
    expect(host.querySelector('[data-parts-closed]')).not.toBeNull()
    expect(host.textContent).not.toContain('Crear proyecto de repuestos')
  })
})
