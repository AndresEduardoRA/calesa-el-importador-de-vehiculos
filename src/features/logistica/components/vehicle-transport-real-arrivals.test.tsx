// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import { phaseLockHint } from '@/lib/phase-lock'
import type { VehicleTransport } from '@/types/database'
import type { ActionResult } from '../types'
import { VehicleTransportCardBody } from './vehicle-transport-card'
import { VehicleTransportFormModal } from './vehicle-transport-form-modal'

/**
 * Las llegadas reales («Llegada a Chile» y «Llegada al chapista»): dos filas en la tarjeta después
 * de «Llegada estimada», dos selectores de fecha en el modal con el aviso de lo que la fase pide
 * (H2), y las dos viajan en el `FormData` aunque no se toquen (la action convierte lo que falta en
 * `NULL` y vaciaría una llegada ya cargada).
 */

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))

const OFFER: FlowTransportOptions = {
  originPorts: [],
  destinationPorts: [],
  carriers: [],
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
    departed_at: '2026-10-01',
    eta: '2026-10-20',
    chile_arrived_at: null,
    workshop_arrived_at: null,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...over,
  }
}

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

function hidden(name: string): HTMLInputElement {
  const el = document.body.querySelector<HTMLInputElement>(
    `input[name="${name}"]`,
  )
  if (!el) {
    throw new Error(`No hay <input name="${name}">`)
  }
  return el
}

describe('la tarjeta «Transporte» — las llegadas reales', () => {
  async function renderCard(t: VehicleTransport | null, canWrite = false) {
    await act(async () => {
      root.render(
        <VehicleTransportCardBody
          transport={t}
          ports={[]}
          carrier={null}
          offer={canWrite ? OFFER : null}
          canWrite={canWrite}
          onSave={() => Promise.resolve({ ok: true })}
        />,
      )
      await Promise.resolve()
    })
  }

  function labels(): string[] {
    return Array.from(document.body.querySelectorAll('span.text-right'))
      .map((v) => v.previousElementSibling?.textContent ?? '')
      .filter(Boolean)
  }

  function rowValue(label: string): string | null {
    const row = Array.from(
      document.body.querySelectorAll('div.flex.items-baseline'),
    ).find((r) => r.firstElementChild?.textContent === label)
    return row?.lastElementChild?.textContent ?? null
  }

  it('las dos filas van después de «Llegada estimada», con la fecha cargada', async () => {
    await renderCard(
      transport({
        chile_arrived_at: '2026-10-05',
        workshop_arrived_at: '2026-10-07',
      }),
    )
    const l = labels()
    expect(l.indexOf('Llegada estimada')).toBeGreaterThan(-1)
    expect(l.indexOf('Llegada a Chile')).toBe(l.indexOf('Llegada estimada') + 1)
    expect(l.indexOf('Llegada al chapista')).toBe(
      l.indexOf('Llegada estimada') + 2,
    )
    expect(rowValue('Llegada a Chile')).toContain('05')
    expect(rowValue('Llegada a Chile')).toContain('2026')
    expect(rowValue('Llegada al chapista')).toContain('07')
  })

  it('sin cargar muestran «—»; la llegada estimada no cambia', async () => {
    await renderCard(transport())
    expect(rowValue('Llegada a Chile')).toBe('—')
    expect(rowValue('Llegada al chapista')).toBe('—')
    expect(rowValue('Llegada estimada')).toContain('2026')
  })

  it('un vehículo sin fila de transporte ofrece «Completar transporte» y no dibuja las filas', async () => {
    await renderCard(null, true)
    expect(document.body.textContent).toContain('Completar transporte')
    expect(document.body.textContent).not.toContain('Llegada a Chile')
  })

  it('sin permiso de escribir no hay «Editar» pero las filas se ven (la ficha comercial comparte este cuerpo)', async () => {
    await renderCard(transport({ chile_arrived_at: '2026-10-05' }), false)
    expect(document.body.textContent).not.toContain('Editar')
    expect(rowValue('Llegada a Chile')).toContain('2026')
  })
})

describe('el modal de transporte — las llegadas reales', () => {
  async function renderModal(props: {
    transport: VehicleTransport | null
    phaseLock?: { phaseName: string; fieldKeys: string[] }
    action?: (fd: FormData) => Promise<ActionResult>
  }) {
    await act(async () => {
      root.render(
        <VehicleTransportFormModal
          open
          onClose={() => {}}
          transport={props.transport}
          ports={[]}
          carrier={null}
          offer={OFFER}
          {...(props.phaseLock ? { phaseLock: props.phaseLock } : {})}
          action={props.action ?? (() => Promise.resolve({ ok: true }))}
        />,
      )
      await Promise.resolve()
    })
  }

  it('tiene los dos selectores de fecha, cada uno con su valor guardado', async () => {
    await renderModal({
      transport: transport({
        chile_arrived_at: '2026-10-05',
        workshop_arrived_at: '2026-10-07',
      }),
    })
    expect(document.body.textContent).toContain('Llegada a Chile')
    expect(document.body.textContent).toContain('Llegada al chapista')
    expect(hidden('chile_arrived_at').value).toBe('2026-10-05')
    expect(hidden('workshop_arrived_at').value).toBe('2026-10-07')
  })

  it('el aviso de la fase sale junto a la llegada que la fase pide Y que hoy tiene valor', async () => {
    const hint = phaseLockHint('Chaperio')
    await renderModal({
      transport: transport({ workshop_arrived_at: '2026-10-07' }),
      phaseLock: {
        phaseName: 'Chaperio',
        fieldKeys: [
          'transport.workshop_arrived_at',
          'transport.chile_arrived_at',
        ],
      },
    })
    // Sólo la del chapista tiene valor: la de Chile (vacía) no avisa.
    expect((document.body.textContent ?? '').split(hint).length - 1).toBe(1)
  })

  it('guardar sin tocar nada manda las dos llegadas (si no, la action las vaciaría)', async () => {
    const action = vi.fn((_fd: FormData) => Promise.resolve({ ok: true }))
    await renderModal({
      transport: transport({
        chile_arrived_at: '2026-10-05',
        workshop_arrived_at: '2026-10-07',
      }),
      action,
    })
    const form = document.body.querySelector('form')
    await act(async () => {
      form?.requestSubmit()
      await Promise.resolve()
    })
    const fd = action.mock.calls[0]![0]
    expect(fd.get('chile_arrived_at')).toBe('2026-10-05')
    expect(fd.get('workshop_arrived_at')).toBe('2026-10-07')
  })
})
