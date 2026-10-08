// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import { containerWindowHint } from '@/lib/container-window'
import type { VehicleTransport } from '@/types/database'
import type { ActionResult } from '../types'
import { VehicleTransportCardBody } from './vehicle-transport-card'
import { VehicleTransportFormModal } from './vehicle-transport-form-modal'

/**
 * H9 (docs/auditoria-coherencia.md): en una fase con «Se puede asignar contenedor» apagada la base
 * rechaza poner, cambiar o vaciar el contenedor y la referencia (booking / BL) del vehículo. Acá se
 * fija lo que la pantalla ANTICIPA: los dos campos quedan de sólo lectura con su valor actual y el
 * aviso con el nombre de la fase, y —lo que importa— el `FormData` que se envía los lleva, porque
 * `upsertVehicleTransport` convierte lo que falta en `NULL` y vaciaría el contenedor.
 */

const toastError = vi.fn()
vi.mock('sonner', () => ({
  toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn() },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))

const OFFER: FlowTransportOptions = {
  originPorts: [{ id: 'p-hou', name: 'Port of Houston' }],
  destinationPorts: [{ id: 'p-lb', name: 'Port of Long Beach' }],
  carriers: [{ id: 'c-a', name: 'Naviera A' }],
  hasMarkedCategory: true,
}

const PORTS = [
  { id: 'p-hou', name: 'Port of Houston' },
  { id: 'p-lb', name: 'Port of Long Beach' },
]

function transport(over: Partial<VehicleTransport> = {}): VehicleTransport {
  return {
    vehicle_id: 'v1',
    carrier_company_id: 'c-a',
    origin_port_id: 'p-hou',
    destination_port_id: null,
    container_number: 'MSKU1234567',
    booking_reference: 'BKG-0042',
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

const LOCKED = { phaseName: 'En subasta', allowed: false }
const OPEN = { phaseName: 'Embarcado (naviera)', allowed: true }
const HINT = containerWindowHint('En subasta', true)

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  toastError.mockClear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
})

function input(name: string): HTMLInputElement {
  const el = document.body.querySelector<HTMLInputElement>(
    `input[name="${name}"]`,
  )
  if (!el) {
    throw new Error(`No hay <input name="${name}">`)
  }
  return el
}

function count(text: string, hint: string): number {
  return text.split(hint).length - 1
}

describe('VehicleTransportFormModal — la fase no deja asignar contenedor (H9)', () => {
  async function render(
    props: {
      transport?: VehicleTransport | null
      containerWindow?: typeof LOCKED | null
      action?: (fd: FormData) => Promise<ActionResult>
      onClose?: () => void
    } = {},
  ) {
    await act(async () => {
      root.render(
        <VehicleTransportFormModal
          open
          onClose={props.onClose ?? (() => {})}
          transport={
            props.transport !== undefined ? props.transport : transport()
          }
          ports={PORTS}
          carrier={{ id: 'c-a', name: 'Naviera A' }}
          offer={OFFER}
          {...(props.containerWindow !== undefined
            ? { containerWindow: props.containerWindow }
            : {})}
          action={props.action ?? (() => Promise.resolve({ ok: true }))}
        />,
      )
      await Promise.resolve()
    })
  }

  async function submit() {
    const form = document.body.querySelector('form')
    await act(async () => {
      form?.requestSubmit()
      await Promise.resolve()
    })
  }

  it('con la marca apagada el contenedor y la referencia quedan de sólo lectura, con su valor actual', async () => {
    await render({ containerWindow: LOCKED })
    for (const name of ['container_number', 'booking_reference']) {
      expect(input(name).readOnly).toBe(true)
      // Nunca `disabled`: un campo deshabilitado no viaja en el FormData.
      expect(input(name).disabled).toBe(false)
    }
    expect(input('container_number').value).toBe('MSKU1234567')
    expect(input('booking_reference').value).toBe('BKG-0042')
  })

  it('el aviso nombra la fase y la referencia, una sola vez, y los dos campos lo apuntan', async () => {
    await render({ containerWindow: LOCKED })
    expect(count(document.body.textContent ?? '', HINT)).toBe(1)
    expect(HINT).toContain('«En subasta»')
    expect(HINT).toContain('ni referencia (booking / BL)')
    const hint = Array.from(document.body.querySelectorAll('p')).find(
      (p) => p.textContent === HINT,
    )
    expect(hint?.id).toBeTruthy()
    expect(input('container_number').getAttribute('aria-describedby')).toBe(
      hint?.id,
    )
    expect(input('booking_reference').getAttribute('aria-describedby')).toBe(
      hint?.id,
    )
  })

  it('el submit conserva el contenedor y la referencia actuales: el FormData los lleva', async () => {
    const action = vi.fn((_fd: FormData) => Promise.resolve({ ok: true }))
    await render({ containerWindow: LOCKED, action })
    await submit()
    expect(action).toHaveBeenCalledTimes(1)
    const fd = action.mock.calls[0]?.[0]
    expect(fd?.get('container_number')).toBe('MSKU1234567')
    expect(fd?.get('booking_reference')).toBe('BKG-0042')
    // Lo que sí se puede tocar de la fila sigue viajando.
    expect(fd?.get('carrier_company_id')).toBe('c-a')
    expect(fd?.get('origin_port_id')).toBe('p-hou')
  })

  it('el resto del formulario sigue editable con la marca apagada', async () => {
    await render({ containerWindow: LOCKED })
    for (const name of [
      'carrier_company_id',
      'origin_port_id',
      'destination_port_id',
    ]) {
      const el = document.body.querySelector<HTMLSelectElement>(
        `select[name="${name}"]`,
      )
      expect(el?.disabled).toBe(false)
    }
    expect(
      document.body.querySelector<HTMLTextAreaElement>('textarea[name="notes"]')
        ?.readOnly,
    ).toBe(false)
  })

  it('sin transporte todavía y con la fase cerrada: igual se cargan naviera y puertos, con los dos campos vacíos y de sólo lectura', async () => {
    const action = vi.fn((_fd: FormData) => Promise.resolve({ ok: true }))
    await render({ transport: null, containerWindow: LOCKED, action })
    expect(input('container_number').readOnly).toBe(true)
    expect(input('container_number').value).toBe('')
    expect(input('booking_reference').readOnly).toBe(true)
    expect(input('booking_reference').value).toBe('')
    expect(document.body.textContent).toContain(HINT)

    await submit()
    const fd = action.mock.calls[0]?.[0]
    // Vacío viaja como cadena vacía: la action lo vuelve NULL y la base lo toma por «sin cambio».
    expect(fd?.get('container_number')).toBe('')
    expect(fd?.get('booking_reference')).toBe('')
  })

  it('con la marca encendida son editables como siempre y no hay aviso', async () => {
    await render({ containerWindow: OPEN })
    expect(input('container_number').readOnly).toBe(false)
    expect(input('booking_reference').readOnly).toBe(false)
    expect(input('container_number').hasAttribute('aria-describedby')).toBe(
      false,
    )
    expect(document.body.textContent).not.toContain('no se asigna contenedor')
  })

  it('sin containerWindow nada cambia', async () => {
    await render()
    expect(input('container_number').readOnly).toBe(false)
    expect(input('booking_reference').readOnly).toBe(false)
    expect(document.body.textContent).not.toContain('no se asigna contenedor')

    await render({ containerWindow: null })
    expect(input('container_number').readOnly).toBe(false)
    expect(document.body.textContent).not.toContain('no se asigna contenedor')
  })

  it('un rechazo largo de la base se muestra entero: dura lo que hace falta para leerlo y el modal sigue abierto', async () => {
    const message =
      'El vehículo «Honda» (lote 1) está en «En subasta», una fase donde no se asigna contenedor: no se puede cambiar el contenedor ni vaciar la referencia (booking / BL). Lo que ya tiene se conserva. No se guardó el cambio. Pasalo a una fase donde se pueda, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).'
    const onClose = vi.fn()
    await render({
      containerWindow: OPEN,
      onClose,
      action: () => Promise.resolve({ error: message }),
    })
    await submit()
    // `toastError`: la duración crece con el largo (tope de 15 s), el mensaje va sin recortar.
    expect(toastError).toHaveBeenCalledWith(message, { duration: 15_000 })
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('VehicleTransportCardBody — lo que anticipa la tarjeta (H9)', () => {
  async function render(
    props: {
      containerWindow?: typeof LOCKED | null
      canWrite?: boolean
      transport?: VehicleTransport | null
    } = {},
  ) {
    await act(async () => {
      root.render(
        <VehicleTransportCardBody
          transport={
            props.transport !== undefined ? props.transport : transport()
          }
          ports={PORTS}
          carrier={{ id: 'c-a', name: 'Naviera A' }}
          offer={OFFER}
          {...(props.containerWindow !== undefined
            ? { containerWindow: props.containerWindow }
            : {})}
          canWrite={props.canWrite ?? true}
          onSave={() => Promise.resolve({ ok: true })}
        />,
      )
      await Promise.resolve()
    })
  }

  it('con la marca apagada avisa, junto al contenedor y la referencia, que ahí no se asignan; los valores se siguen viendo', async () => {
    await render({ containerWindow: LOCKED })
    const text = document.body.textContent ?? ''
    expect(count(text, HINT)).toBe(1)
    expect(text).toContain('MSKU1234567')
    expect(text).toContain('BKG-0042')
  })

  it('con la marca encendida, sin containerWindow o sin permiso de editar no avisa nada', async () => {
    await render({ containerWindow: OPEN })
    expect(document.body.textContent).not.toContain('no se asigna contenedor')
    await render({})
    expect(document.body.textContent).not.toContain('no se asigna contenedor')
    await render({ containerWindow: null })
    expect(document.body.textContent).not.toContain('no se asigna contenedor')
    // Quien sólo mira no va a intentar tocarlos: el aviso es para quien edita.
    await render({ containerWindow: LOCKED, canWrite: false })
    expect(document.body.textContent).not.toContain('no se asigna contenedor')
  })

  it('el modal que abre «Editar» recibe la marca: los campos quedan de sólo lectura', async () => {
    await render({ containerWindow: LOCKED })
    const edit = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Editar'),
    )
    await act(async () => {
      edit?.click()
      await Promise.resolve()
    })
    expect(input('container_number').readOnly).toBe(true)
    expect(input('booking_reference').readOnly).toBe(true)
  })

  it('sin datos de transporte aún, «Completar transporte» abre el formulario con los dos campos de sólo lectura', async () => {
    await render({ containerWindow: LOCKED, transport: null })
    const complete = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Completar transporte'),
    )
    await act(async () => {
      complete?.click()
      await Promise.resolve()
    })
    expect(input('container_number').readOnly).toBe(true)
    expect(input('booking_reference').readOnly).toBe(true)
  })
})
