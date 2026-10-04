// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TravelsWithVehicle } from './travels-with-vehicle'

/**
 * C6 (docs/flujos-por-origen.md §5.4): «Viaja con el vehículo» también con una unidad China.
 * Hermano de `travels-with-vehicle.test.tsx`, que no se toca.
 */

describe('TravelsWithVehicle — una unidad China', () => {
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

  function render(over: {
    follows: 'own' | 'vehicle'
    source: 'own' | 'usa' | 'china' | 'missing'
    vehicleLinked: boolean
    canEdit?: boolean
  }) {
    const onChange = vi.fn()
    act(() => {
      root.render(
        <TravelsWithVehicle
          transport={{ follows: over.follows, source: over.source }}
          vehicleLinked={over.vehicleLinked}
          canEdit={over.canEdit ?? true}
          onChange={onChange}
        />,
      )
    })
    return onChange
  }

  it('un proyecto de una unidad se puede marcar (la unidad cuenta como vínculo) y no dice «no tiene vehículo»', () => {
    render({ follows: 'own', source: 'own', vehicleLinked: true })
    const sw = host.querySelector<HTMLInputElement | HTMLButtonElement>(
      '[role="switch"], input[type="checkbox"]',
    )
    expect(sw).not.toBeNull()
    expect((sw as HTMLButtonElement | HTMLInputElement).disabled).toBe(false)
    expect(host.textContent).not.toContain('no tiene vehículo')
  })

  it('encendido, dice que el transporte lo carga la ficha de la unidad China', () => {
    render({ follows: 'vehicle', source: 'china', vehicleLinked: true })
    expect(host.textContent).toContain('Lo carga la ficha de la unidad China')
    expect(host.textContent).not.toContain('Lo carga la ficha del vehículo')
    expect(
      host.querySelector('[data-travels-with-vehicle="on"]'),
    ).not.toBeNull()
  })

  it('el de un vehículo USA sigue diciendo «la ficha del vehículo»', () => {
    render({ follows: 'vehicle', source: 'usa', vehicleLinked: true })
    expect(host.textContent).toContain('Lo carga la ficha del vehículo')
  })
})
