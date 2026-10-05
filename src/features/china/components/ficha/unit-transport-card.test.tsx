// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import { containerWindowHint } from '@/lib/container-window'
import { EMPTY_TRANSPORT, type UnitTransport } from '../../types'

const upsertChinaUnitTransport = vi.fn()
const refresh = vi.fn()
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))

vi.mock('../../actions/unit-actions', () => ({
  upsertChinaUnitTransport: (...args: unknown[]) =>
    upsertChinaUnitTransport(...args),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast }))

import { UnitTransportCard } from './unit-transport-card'

/**
 * H9 (docs/auditoria-coherencia.md): con la fase actual de la unidad en «Se puede asignar contenedor»
 * apagado, la base rechaza poner, cambiar o vaciar el contenedor. La ficha lo ANTICIPA: el campo
 * queda de sólo lectura con su valor actual y el aviso con el nombre de la fase, y —lo que
 * importa— el `FormData` que se envía lo lleva, porque `upsertChinaUnitTransport` convierte lo que
 * falta en `NULL` y vaciaría el contenedor que se quería conservar. Desde el paso de Embarques la
 * referencia (booking / BL) la gobierna la misma marca, como en USA: queda de sólo lectura con el
 * mismo aviso. Naviera, puertos, fechas y notas siguen editables.
 */

const OFFER: FlowTransportOptions = {
  originPorts: [{ id: 'p-sha', name: 'Shanghái' }],
  destinationPorts: [{ id: 'p-arica', name: 'Arica' }],
  carriers: [{ id: 'c-msc', name: 'MSC' }],
  hasMarkedCategory: true,
}

const TRANSPORT: UnitTransport = {
  ...EMPTY_TRANSPORT,
  carrierId: 'c-msc',
  carrierName: 'MSC',
  originPortId: 'p-sha',
  originPortName: 'Shanghái',
  container: 'MSKU1234567',
  booking: 'BK-0042',
  eta: '2026-12-01',
}

const LOCKED = { phaseName: 'Pagado', allowed: false }
const OPEN = { phaseName: 'Embarcado', allowed: true }
// El aviso nombra el contenedor y la referencia, como en USA (paso de Embarques).
const HINT = containerWindowHint('Pagado', true)

describe('UnitTransportCard — la fase no deja asignar contenedor (H9)', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    for (const fn of [
      upsertChinaUnitTransport,
      refresh,
      toast.success,
      toast.error,
    ]) {
      fn.mockReset()
    }
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    document.body.innerHTML = ''
  })

  function render(
    props: {
      transport?: UnitTransport
      containerWindow?: typeof LOCKED | null
    } = {},
  ) {
    act(() => {
      root.render(
        <UnitTransportCard
          unitId="u-1"
          transport={props.transport ?? TRANSPORT}
          offer={OFFER}
          {...(props.containerWindow !== undefined
            ? { containerWindow: props.containerWindow }
            : {})}
          canWrite
        />,
      )
    })
    act(() => {
      Array.from(document.body.querySelectorAll('button'))
        .find((b) => /Editar|Completar transporte/.test(b.textContent ?? ''))
        ?.click()
    })
  }

  function input(name: string): HTMLInputElement {
    const el = document.body.querySelector<HTMLInputElement>(
      `input[name="${name}"]`,
    )
    if (!el) {
      throw new Error(`No hay <input name="${name}">`)
    }
    return el
  }

  async function submit() {
    const form = document.body.querySelector('form')
    await act(async () => {
      form?.requestSubmit()
      await Promise.resolve()
    })
  }

  function count(text: string, hint: string): number {
    return text.split(hint).length - 1
  }

  it('con la marca apagada el contenedor queda de sólo lectura con su valor actual', () => {
    render({ containerWindow: LOCKED })
    expect(input('container_number').readOnly).toBe(true)
    // Nunca `disabled`: un campo deshabilitado no viaja en el FormData.
    expect(input('container_number').disabled).toBe(false)
    expect(input('container_number').value).toBe('MSKU1234567')
  })

  it('el aviso nombra la fase, aparece una sola vez y el campo lo apunta', () => {
    render({ containerWindow: LOCKED })
    expect(HINT).toContain('«Pagado»')
    expect(count(document.body.textContent ?? '', HINT)).toBe(1)
    const hint = Array.from(document.body.querySelectorAll('p')).find(
      (p) => p.textContent === HINT,
    )
    expect(hint?.id).toBeTruthy()
    expect(input('container_number').getAttribute('aria-describedby')).toBe(
      hint?.id,
    )
  })

  it('el submit CONSERVA el contenedor: el FormData lo lleva (un campo disabled lo vaciaría)', async () => {
    upsertChinaUnitTransport.mockResolvedValue({ ok: true })
    render({ containerWindow: LOCKED })
    await submit()
    expect(upsertChinaUnitTransport).toHaveBeenCalledTimes(1)
    const [unitId, fd] = upsertChinaUnitTransport.mock.calls[0] as [
      string,
      FormData,
    ]
    expect(unitId).toBe('u-1')
    expect(fd.get('container_number')).toBe('MSKU1234567')
    // Lo que sí se puede tocar sigue viajando con lo que tenía.
    expect(fd.get('booking_reference')).toBe('BK-0042')
    expect(fd.get('carrier_company_id')).toBe('c-msc')
    expect(fd.get('origin_port_id')).toBe('p-sha')
    expect(toast.success).toHaveBeenCalledWith('Transporte actualizado')
  })

  it('la referencia queda de sólo lectura con el mismo aviso; naviera, puertos, fechas y notas siguen editables', () => {
    render({ containerWindow: LOCKED })
    expect(input('booking_reference').readOnly).toBe(true)
    expect(input('booking_reference').disabled).toBe(false)
    expect(input('booking_reference').getAttribute('aria-describedby')).toBe(
      input('container_number').getAttribute('aria-describedby'),
    )
    for (const name of [
      'carrier_company_id',
      'origin_port_id',
      'destination_port_id',
    ]) {
      expect(
        document.body.querySelector<HTMLSelectElement>(`select[name="${name}"]`)
          ?.disabled,
      ).toBe(false)
    }
    expect(
      document.body.querySelector<HTMLTextAreaElement>('textarea[name="notes"]')
        ?.readOnly,
    ).toBe(false)
  })

  it('sin contenedor todavía y con la fase cerrada: el campo queda vacío y de sólo lectura, y el aviso dice que no se puede poner', async () => {
    upsertChinaUnitTransport.mockResolvedValue({ ok: true })
    render({
      transport: { ...EMPTY_TRANSPORT, carrierId: 'c-msc', carrierName: 'MSC' },
      containerWindow: LOCKED,
    })
    expect(input('container_number').readOnly).toBe(true)
    expect(input('container_number').value).toBe('')
    expect(document.body.textContent).toContain(HINT)
    await submit()
    const fd = upsertChinaUnitTransport.mock.calls[0]?.[1] as FormData
    // Vacío viaja como cadena vacía: la action lo vuelve NULL y la base lo toma por «sin cambio».
    expect(fd.get('container_number')).toBe('')
  })

  it('con la marca encendida el contenedor es editable como siempre y no hay aviso', async () => {
    upsertChinaUnitTransport.mockResolvedValue({ ok: true })
    render({ containerWindow: OPEN })
    expect(input('container_number').readOnly).toBe(false)
    expect(input('container_number').hasAttribute('aria-describedby')).toBe(
      false,
    )
    expect(document.body.textContent).not.toContain('no se asigna contenedor')

    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set?.call(input('container_number'), 'MSKU7654321')
      input('container_number').dispatchEvent(
        new Event('input', { bubbles: true }),
      )
    })
    await submit()
    const fd = upsertChinaUnitTransport.mock.calls[0]?.[1] as FormData
    expect(fd.get('container_number')).toBe('MSKU7654321')
  })

  it('sin containerWindow (no se sabe) nada cambia', () => {
    render()
    expect(input('container_number').readOnly).toBe(false)
    expect(document.body.textContent).not.toContain('no se asigna contenedor')
  })

  it('un rechazo largo de la base se muestra entero, dura lo que hace falta y el modal sigue abierto', async () => {
    const message =
      'La unidad «BYD Han» (VIN LGX0001) está en «Pagado», una fase donde no se asigna contenedor: no se puede cambiar el contenedor. Lo que ya tiene se conserva. No se guardó el cambio. Pasala a una fase donde se pueda, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).'
    upsertChinaUnitTransport.mockResolvedValue({ error: message })
    render({ containerWindow: OPEN })
    await submit()
    // `toastError`: la duración crece con el largo (tope de 15 s) y el mensaje va sin recortar.
    expect(toast.error).toHaveBeenCalledWith(message, { duration: 15_000 })
    expect(refresh).not.toHaveBeenCalled()
    expect(input('container_number')).toBeTruthy()
  })
})
