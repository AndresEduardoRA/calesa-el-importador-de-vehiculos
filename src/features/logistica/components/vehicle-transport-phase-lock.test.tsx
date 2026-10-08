// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import { phaseLockHint } from '@/lib/phase-lock'
import type { VehicleTransport } from '@/types/database'
import { VehicleTransportFormModal } from './vehicle-transport-form-modal'

/**
 * H2 (docs/auditoria-coherencia.md): lo que la fase ACTUAL del vehículo pide como bloqueante no se
 * puede vaciar. El rechazo es de la base; acá se fija el aviso previo junto al campo, que sale de
 * los requisitos de la fase (`phaseLock`) y sólo aparece donde hay algo que vaciar.
 */

const error = vi.fn()
vi.mock('sonner', () => ({
  toast: { error: (...a: unknown[]) => error(...a), success: vi.fn() },
}))

const OFFER: FlowTransportOptions = {
  originPorts: [{ id: 'p-hou', name: 'Port of Houston' }],
  destinationPorts: [{ id: 'p-lb', name: 'Port of Long Beach' }],
  carriers: [{ id: 'c-a', name: 'Naviera A' }],
  hasMarkedCategory: true,
}

const TRANSPORT: VehicleTransport = {
  vehicle_id: 'v1',
  carrier_company_id: 'c-a',
  origin_port_id: 'p-hou',
  destination_port_id: null,
  container_number: 'MSKU123',
  booking_reference: null,
  departed_at: null,
  eta: null,
  chile_arrived_at: null,
  workshop_arrived_at: null,
  notes: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  updated_by: null,
}

const LOCK = {
  phaseName: 'Embarcado (naviera)',
  fieldKeys: [
    'transport.carrier',
    'transport.destination_port',
    'transport.container_number',
  ],
}

describe('VehicleTransportFormModal — el aviso de lo que la fase pide (H2)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    error.mockClear()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  async function render(
    props: {
      phaseLock?: typeof LOCK | null
      action?: () => Promise<{ error?: string; ok?: boolean }>
    } = {},
  ) {
    await act(async () => {
      root.render(
        <VehicleTransportFormModal
          open
          onClose={() => {}}
          transport={TRANSPORT}
          ports={[
            { id: 'p-hou', name: 'Port of Houston' },
            { id: 'p-lb', name: 'Port of Long Beach' },
          ]}
          carrier={{ id: 'c-a', name: 'Naviera A' }}
          offer={OFFER}
          {...(props.phaseLock !== undefined
            ? { phaseLock: props.phaseLock }
            : {})}
          action={props.action ?? (() => Promise.resolve({ ok: true }))}
        />,
      )
      await Promise.resolve()
    })
  }

  it('avisa junto a los campos que la fase pide Y que hoy tienen valor, con el nombre de la fase', async () => {
    await render({ phaseLock: LOCK })
    const hint = phaseLockHint('Embarcado (naviera)')
    const text = document.body.textContent ?? ''
    // Naviera y contenedor tienen valor y la fase los pide: avisa dos veces.
    expect(text.split(hint).length - 1).toBe(2)
  })

  it('no avisa un campo que la fase pide pero hoy está vacío (el destino): lo ya fuera de regla se sigue editando', async () => {
    await render({
      phaseLock: { ...LOCK, fieldKeys: ['transport.destination_port'] },
    })
    expect(document.body.textContent).not.toContain('Lo pide la fase')
  })

  it('no avisa un campo que la fase no pide (el puerto de origen)', async () => {
    await render({ phaseLock: { ...LOCK, fieldKeys: ['transport.eta'] } })
    expect(document.body.textContent).not.toContain('Lo pide la fase')
  })

  it('sin phaseLock no avisa nada (el modal de siempre)', async () => {
    await render()
    expect(document.body.textContent).not.toContain('Lo pide la fase')
  })

  it('un rechazo de la base se muestra entero, con el mensaje de la regla', async () => {
    const message =
      'El vehículo «Honda» (lote 1) está en «Embarcado (naviera)», que pide el dato Naviera: no se puede dejar vacío mientras siga en esa fase. No se guardó el cambio. Cargá otro valor, o mové el vehículo de fase antes.'
    await render({ action: () => Promise.resolve({ error: message }) })
    const form = document.body.querySelector('form')
    await act(async () => {
      form?.requestSubmit()
      await Promise.resolve()
    })
    expect(error).toHaveBeenCalledWith(
      message,
      expect.objectContaining({ duration: expect.any(Number) }),
    )
  })
})
