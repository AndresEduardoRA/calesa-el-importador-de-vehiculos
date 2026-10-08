// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import type { VehicleTransport } from '@/types/database'
import { VehicleTransportFormModal } from './vehicle-transport-form-modal'

/**
 * Los selectores de la tarjeta «Transporte» salen de la OFERTA del flujo USA
 * (docs/flujos-por-origen.md §5.2): origen y destino con su lista, sin puertos no
 * disponibles, y lo ya guardado se re-agrega si salió de la oferta — si no, guardar
 * sin tocar el campo lo pisaría a `null`.
 */

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const PORTS = [
  { id: 'p-hou', name: 'Port of Houston' },
  { id: 'p-lb', name: 'Port of Long Beach' },
  { id: 'p-sav', name: 'Port of Savannah' },
  { id: 'p-sa', name: 'Puerto de San Antonio' },
]

const OFFER: FlowTransportOptions = {
  originPorts: [{ id: 'p-hou', name: 'Port of Houston' }],
  destinationPorts: [
    { id: 'p-lb', name: 'Port of Long Beach' },
    { id: 'p-sav', name: 'Port of Savannah' },
  ],
  carriers: [{ id: 'c-a', name: 'Naviera A' }],
  hasMarkedCategory: true,
}

function transport(over: Partial<VehicleTransport> = {}): VehicleTransport {
  return {
    vehicle_id: 'v1',
    carrier_company_id: null,
    origin_port_id: null,
    destination_port_id: null,
    container_number: null,
    booking_reference: null,
    departed_at: null,
    eta: null,
    chile_arrived_at: null,
    workshop_arrived_at: null,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...over,
  }
}

describe('VehicleTransportFormModal — la oferta del flujo', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  async function render(props: {
    transport?: VehicleTransport | null
    carrier?: { id: string; name: string } | null
    offer?: FlowTransportOptions
  }) {
    await act(async () => {
      root.render(
        <VehicleTransportFormModal
          open
          onClose={() => {}}
          transport={props.transport ?? null}
          ports={PORTS}
          carrier={props.carrier ?? null}
          offer={props.offer ?? OFFER}
          action={() => Promise.resolve({ ok: true })}
        />,
      )
      await Promise.resolve()
    })
  }

  function options(name: string): string[] {
    const select = document.body.querySelector<HTMLSelectElement>(
      `select[name="${name}"]`,
    )
    if (!select) {
      throw new Error(`No hay <select name="${name}">`)
    }
    return Array.from(select.options)
      .filter((o) => o.value !== '')
      .map((o) => o.textContent ?? '')
  }

  it('origen y destino ofrecen cada uno su lista, y ningún puerto fuera de ella', async () => {
    await render({})
    expect(options('origin_port_id')).toEqual(['Port of Houston'])
    expect(options('destination_port_id')).toEqual([
      'Port of Long Beach',
      'Port of Savannah',
    ])
    // El puerto no disponible no está en ninguna de las dos, aunque `ports` lo traiga.
    expect(options('origin_port_id')).not.toContain('Puerto de San Antonio')
    expect(options('destination_port_id')).not.toContain(
      'Puerto de San Antonio',
    )
  })

  it('las navieras son las de la oferta', async () => {
    await render({})
    expect(options('carrier_company_id')).toEqual(['Naviera A'])
  })

  it('un puerto guardado que salió de la oferta se sigue viendo y queda seleccionado (guardar no lo pisa)', async () => {
    await render({
      transport: transport({
        origin_port_id: 'p-sav',
        destination_port_id: 'p-hou',
      }),
    })
    expect(options('origin_port_id')).toEqual([
      'Port of Houston',
      'Port of Savannah',
    ])
    expect(
      document.body.querySelector<HTMLSelectElement>(
        'select[name="origin_port_id"]',
      )?.value,
    ).toBe('p-sav')
    expect(options('destination_port_id')).toContain('Port of Houston')
    expect(
      document.body.querySelector<HTMLSelectElement>(
        'select[name="destination_port_id"]',
      )?.value,
    ).toBe('p-hou')
  })

  it('un puerto guardado que no está disponible también se ve: se nombra con la lista completa', async () => {
    await render({ transport: transport({ origin_port_id: 'p-sa' }) })
    expect(options('origin_port_id')).toContain('Puerto de San Antonio')
  })

  it('una naviera guardada que salió de la oferta se re-agrega y queda seleccionada', async () => {
    await render({
      transport: transport({ carrier_company_id: 'c-old' }),
      carrier: { id: 'c-old', name: 'Naviera vieja' },
    })
    expect(options('carrier_company_id')).toEqual([
      'Naviera A',
      'Naviera vieja',
    ])
    expect(
      document.body.querySelector<HTMLSelectElement>(
        'select[name="carrier_company_id"]',
      )?.value,
    ).toBe('c-old')
  })

  it('un valor guardado que sigue en la oferta no se duplica', async () => {
    await render({
      transport: transport({ origin_port_id: 'p-hou' }),
    })
    expect(options('origin_port_id')).toEqual(['Port of Houston'])
  })

  it('sin categoría «Naviera» marcada avisa dónde marcarla', async () => {
    await render({ offer: { ...OFFER, hasMarkedCategory: false } })
    expect(document.body.textContent).toContain(
      'Marcá qué categoría son las navieras en Contactos.',
    )
  })
})
