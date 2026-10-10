// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_TRANSPORT,
  type ChinaState,
  type ContainerGroup,
  type ContainerUnitRow,
} from '../../types'

const confirmChinaContainerArrival = vi.fn()
const saveChinaContainerTransport = vi.fn()
const refresh = vi.fn()
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}))

vi.mock('../../actions/container-actions', () => ({
  confirmChinaContainerArrival: (...args: unknown[]) =>
    confirmChinaContainerArrival(...args),
  saveChinaContainerTransport: (...args: unknown[]) =>
    saveChinaContainerTransport(...args),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/china/contenedores',
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ refresh, push: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast }))

import { ContainerCard } from './container-card'

/**
 * Una tarjeta de la hoja de contenedores (docs/flujos-por-origen.md §2.3, C4): «Marcar llegó» mueve
 * las que se dejan marcadas y dice por qué no las otras; «Editar transporte» manda sólo lo tocado y,
 * si alguien cambió el contenedor mientras tanto, vuelve a leer en vez de pisarlo.
 */

function state(
  id: string,
  name: string,
  over: Partial<ChinaState> = {},
): ChinaState {
  return {
    id,
    name,
    color: '#888888',
    isInitial: false,
    isFinal: false,
    isActive: true,
    sortOrder: 0,
    ...over,
  }
}

const PAGADO = state('s-pagado', 'Pagado', { isInitial: true })
const EMBARCADO = state('s-emb', 'Embarcado')
const ENTREGADO = state('s-ent', 'Entregado', { isFinal: true })
const STATES = [PAGADO, EMBARCADO, ENTREGADO]
// El grafo de fases (H9): «Marcar llegó» ofrece sólo los destinos que deja.
const TRANSITIONS = [
  { fromStateId: 's-pagado', toStateId: 's-emb' },
  { fromStateId: 's-emb', toStateId: 's-ent' },
]

const UUID_1 = '11111111-1111-4111-8111-111111111111'
const UUID_2 = '22222222-2222-4222-8222-222222222222'
const TOKEN = '2026-10-04T18:22:45.123456+00:00'

function unit(
  id: string,
  over: Partial<ContainerUnitRow> = {},
): ContainerUnitRow {
  return {
    id,
    modelLabel: 'BYD Han 2025',
    vin: null,
    clientName: 'Ana Pérez',
    stateId: 's-pagado',
    ordinal: { position: 1, total: 2 },
    transport: { ...EMPTY_TRANSPORT, container: 'MSKU100', eta: '2026-11-10' },
    ...over,
  }
}

function group(over: Partial<ContainerGroup> = {}): ContainerGroup {
  return {
    container: 'MSKU100',
    firstDeparted: null,
    lastDeparted: null,
    firstEta: '2026-11-10',
    lastEta: '2026-11-10',
    editableCount: 2,
    lastUpdatedAt: TOKEN,
    lockedUnits: [],
    units: [
      unit(UUID_1),
      unit(UUID_2, { ordinal: { position: 2, total: 2 }, clientName: 'Luis' }),
    ],
    editableTransports: [
      { ...EMPTY_TRANSPORT, container: 'MSKU100', booking: 'BK-1' },
      { ...EMPTY_TRANSPORT, container: 'MSKU100', booking: 'BK-1' },
    ],
    ...over,
  }
}

describe('ContainerCard', () => {
  let host: HTMLDivElement
  let root: Root
  const onResult = vi.fn()

  beforeEach(() => {
    for (const fn of [
      confirmChinaContainerArrival,
      saveChinaContainerTransport,
      refresh,
      onResult,
      toast.success,
      toast.error,
      toast.warning,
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
    over: {
      canAdvance?: boolean
      canEdit?: boolean
      group?: ContainerGroup
    } = {},
  ) {
    act(() => {
      root.render(
        <ContainerCard
          group={over.group ?? group()}
          states={STATES}
          transitions={TRANSITIONS}
          canAdvance={over.canAdvance ?? true}
          canEdit={over.canEdit ?? true}
          offer={{
            originPorts: [],
            destinationPorts: [],
            carriers: [{ id: 'co-1', name: 'MSC' }],
            hasMarkedCategory: true,
          }}
          onResult={onResult}
        />,
      )
    })
  }

  function button(text: string): HTMLButtonElement | undefined {
    return Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    )
  }

  function setValue(
    el: HTMLInputElement | HTMLSelectElement,
    value: string,
    event: 'input' | 'change',
  ) {
    act(() => {
      const proto =
        el instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
      el.dispatchEvent(new Event(event, { bubbles: true }))
    })
  }

  it('sin las claves no hay botones: se ve el contenedor y sus unidades', () => {
    render({ canAdvance: false, canEdit: false })
    expect(button('Marcar llegó')).toBeUndefined()
    expect(button('Editar transporte')).toBeUndefined()
    expect(host.textContent).toContain('MSKU100')
    expect(host.textContent).toContain('2 unidades')
    expect(host.querySelectorAll('[data-container-unit]')).toHaveLength(2)
  })

  describe('«Marcar llegó»', () => {
    function open() {
      act(() => button('Marcar llegó')?.click())
    }

    it('abre el panel con todas las unidades marcadas y la nota propuesta', () => {
      render()
      open()
      const checks = host.querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"]',
      )
      expect(Array.from(checks).map((c) => c.checked)).toEqual([true, true])
      expect(host.querySelector('[data-plan]')?.textContent).toContain(
        'Se van a mover 2 unidades.',
      )
      const note = host.querySelector<HTMLInputElement>('input[type="text"]')
      expect(note?.value).toMatch(
        /^Llegó en contenedor MSKU100, \d\d\/\d\d\/\d{4}$/,
      )
    })

    it('no deja confirmar sin fase destino, ni con todas desmarcadas', () => {
      render()
      open()
      expect(button('Confirmar llegada')?.disabled).toBe(true)
      setValue(
        host.querySelector('select') as HTMLSelectElement,
        's-emb',
        'change',
      )
      expect(button('Confirmar llegada')?.disabled).toBe(false)
      for (const c of host.querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"]',
      )) {
        act(() => c.click())
      }
      expect(button('Confirmar llegada')?.disabled).toBe(true)
    })

    it('mueve sólo las marcadas, con la fase en que se las vio, y avisa cuántas quedan', async () => {
      confirmChinaContainerArrival.mockResolvedValue({
        outcomes: [
          {
            unitId: UUID_1,
            ok: true,
            errorCode: null,
            reason: null,
            conflict: false,
          },
        ],
      })
      render()
      open()
      setValue(
        host.querySelector('select') as HTMLSelectElement,
        's-emb',
        'change',
      )
      const second = host.querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"]',
      )[1] as HTMLInputElement
      act(() => second.click())
      expect(host.querySelector('[data-plan]')?.textContent).toContain(
        'Se va a mover 1 unidad; 1 queda donde está.',
      )
      await act(async () => {
        button('Confirmar llegada')?.click()
      })
      expect(confirmChinaContainerArrival).toHaveBeenCalledTimes(1)
      const arg = confirmChinaContainerArrival.mock.calls[0]?.[0]
      expect(arg.toStateId).toBe('s-emb')
      expect(arg.move).toEqual([
        { unitId: UUID_1, expectedStateId: 's-pagado' },
      ])
      expect(arg.note).toMatch(/^Llegó en contenedor MSKU100/)
      expect(onResult).toHaveBeenCalledTimes(1)
      expect(toast.success).toHaveBeenCalled()
    })

    it('si alguna no se movió, entrega el motivo de la base de cada una y deja el panel abierto', async () => {
      confirmChinaContainerArrival.mockResolvedValue({
        outcomes: [
          {
            unitId: UUID_1,
            ok: true,
            errorCode: null,
            reason: null,
            conflict: false,
          },
          {
            unitId: UUID_2,
            ok: false,
            errorCode: 'P0001',
            reason: 'Faltan datos obligatorios para "Embarcado": VIN',
            conflict: false,
          },
        ],
      })
      render()
      open()
      setValue(
        host.querySelector('select') as HTMLSelectElement,
        's-emb',
        'change',
      )
      await act(async () => {
        button('Confirmar llegada')?.click()
      })
      const view = onResult.mock.calls[0]?.[0]
      expect(view.toStateName).toBe('Embarcado')
      expect(
        view.rows.map(
          (r: {
            outcome: { ok: boolean; reason: string | null }
            label: string
          }) => [r.label, r.outcome.ok, r.outcome.reason],
        ),
      ).toEqual([
        ['BYD Han 2025 · Unidad 1 de 2', true, null],
        [
          'BYD Han 2025 · Unidad 2 de 2',
          false,
          'Faltan datos obligatorios para "Embarcado": VIN',
        ],
      ])
      expect(toast.warning).toHaveBeenCalled()
      expect(button('Confirmar llegada')).toBeTruthy()
    })

    it('un error de la llamada entera se muestra y no se informa como resultado', async () => {
      confirmChinaContainerArrival.mockResolvedValue({
        error: 'No tenés permiso para mover unidades China de fase.',
      })
      render()
      open()
      setValue(
        host.querySelector('select') as HTMLSelectElement,
        's-emb',
        'change',
      )
      await act(async () => {
        button('Confirmar llegada')?.click()
      })
      expect(toast.error).toHaveBeenCalledWith(
        'No tenés permiso para mover unidades China de fase.',
      )
      expect(onResult).not.toHaveBeenCalled()
    })
  })

  describe('«Editar transporte»', () => {
    function openModal() {
      act(() => button('Editar transporte')?.click())
    }
    function bookingInput(): HTMLInputElement {
      return document.body.querySelector(
        'input[name="booking_reference"]',
      ) as HTMLInputElement
    }

    it('no se ofrece sin unidades en curso, ni sin permiso', () => {
      render({ group: group({ editableCount: 0, lastUpdatedAt: null }) })
      expect(button('Editar transporte')).toBeUndefined()
    })

    it('abre con el valor común y «Guardar» deshabilitado hasta tocar algo', () => {
      render()
      openModal()
      expect(bookingInput().value).toBe('BK-1')
      expect(button('Guardar')?.disabled).toBe(true)
    })

    it('manda SÓLO lo tocado y la clave que se leyó, tal cual', async () => {
      saveChinaContainerTransport.mockResolvedValue({ ok: true, written: 2 })
      render()
      openModal()
      setValue(bookingInput(), ' BK-2 ', 'input')
      await act(async () => {
        button('Guardar')?.click()
      })
      expect(saveChinaContainerTransport).toHaveBeenCalledWith({
        container: 'MSKU100',
        patch: { booking_reference: 'BK-2' },
        expectedUpdatedAt: TOKEN,
      })
      expect(toast.success).toHaveBeenCalledWith(
        'Se actualizó el transporte de 2 unidades.',
      )
      // La action revalida: la respuesta ya trae la pantalla nueva.
      expect(refresh).not.toHaveBeenCalled()
    })

    it('donde las unidades difieren dice «Varía» y no viaja si no se toca', async () => {
      saveChinaContainerTransport.mockResolvedValue({ ok: true, written: 2 })
      render({
        group: group({
          editableTransports: [
            { ...EMPTY_TRANSPORT, container: 'MSKU100', booking: 'BK-1' },
            { ...EMPTY_TRANSPORT, container: 'MSKU100', booking: 'BK-9' },
          ],
        }),
      })
      openModal()
      expect(bookingInput().value).toBe('')
      expect(bookingInput().placeholder).toBe('Varía')
      expect(button('Guardar')?.disabled).toBe(true)
    })

    it('un campo tocado y vaciado LIMPIA (null) en todas', async () => {
      saveChinaContainerTransport.mockResolvedValue({ ok: true, written: 2 })
      render()
      openModal()
      setValue(bookingInput(), '', 'input')
      await act(async () => {
        button('Guardar')?.click()
      })
      expect(saveChinaContainerTransport.mock.calls[0]?.[0].patch).toEqual({
        booking_reference: null,
      })
    })

    it('un conflicto (PT409) avisa, cierra y vuelve a leer en vez de pisar', async () => {
      saveChinaContainerTransport.mockResolvedValue({
        error: 'El contenedor "MSKU100" cambió en otra pestaña…',
        conflict: true,
      })
      render()
      openModal()
      setValue(bookingInput(), 'BK-2', 'input')
      await act(async () => {
        button('Guardar')?.click()
      })
      expect(toast.error).toHaveBeenCalledWith(
        'El contenedor "MSKU100" cambió en otra pestaña…',
      )
      expect(refresh).toHaveBeenCalled()
      expect(
        document.body.querySelector('input[name="booking_reference"]'),
      ).toBeNull()
    })

    it('otro rechazo de la base se muestra tal cual y deja el modal abierto con lo escrito', async () => {
      saveChinaContainerTransport.mockResolvedValue({
        error:
          'La llegada estimada no puede ser anterior a la salida: pasaría en «BYD».',
      })
      render()
      openModal()
      setValue(bookingInput(), 'BK-2', 'input')
      await act(async () => {
        button('Guardar')?.click()
      })
      expect(toast.error).toHaveBeenCalled()
      expect(refresh).not.toHaveBeenCalled()
      expect(bookingInput().value).toBe('BK-2')
    })
  })

  it('avisa cuando el filtro de fase esconde unidades que la edición sí escribe', () => {
    render({
      group: group({
        editableCount: 3,
        units: [unit(UUID_1)],
      }),
    })
    const hint = host.querySelector('[data-hidden-editable]')
    expect(hint?.getAttribute('data-hidden-editable')).toBe('2')
    expect(hint?.textContent).toContain('3 unidades en curso')
  })

  it('no avisa nada cuando se ven todas las que se escriben', () => {
    render()
    expect(host.querySelector('[data-hidden-editable]')).toBeNull()
  })
})
