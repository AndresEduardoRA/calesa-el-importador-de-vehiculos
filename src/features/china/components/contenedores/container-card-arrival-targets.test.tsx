// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_TRANSPORT,
  type ChinaState,
  type ChinaTransition,
  type ContainerGroup,
  type ContainerUnitRow,
} from '../../types'

const confirmChinaContainerArrival = vi.fn()
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}))

vi.mock('../../actions/container-actions', () => ({
  confirmChinaContainerArrival: (...args: unknown[]) =>
    confirmChinaContainerArrival(...args),
  saveChinaContainerTransport: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/china/contenedores',
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast }))

import { ContainerCard } from './container-card'

/**
 * «Marcar llegó» (docs/auditoria-coherencia.md, §1.b): «Pasan a la fase *» ya no ofrece TODAS las
 * fases activas sino sólo a las que el grafo (`china_unit_state_transitions`) deja ir desde las fases
 * de las unidades que se están marcando como llegadas —la unión—, y se recalcula al marcar y
 * desmarcar. El filtro es del grafo: los roles y los requisitos los sigue decidiendo la RPC, unidad
 * por unidad, con su motivo. Hermano de `container-card.test.tsx`, que no se toca.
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
    allowsContainerAssignment: true,
    ...over,
  }
}

const PAGADO = state('s-pag', 'Pagado', { isInitial: true })
const EMBARCADO = state('s-emb', 'Embarcado')
const EN_PUERTO = state('s-pto', 'En puerto')
const RETIRADA = state('s-ret', 'Retirada', { isActive: false })
const ENTREGADO = state('s-ent', 'Entregado', { isFinal: true })
const STATES = [PAGADO, EMBARCADO, EN_PUERTO, RETIRADA, ENTREGADO]

const edge = (from: string, to: string): ChinaTransition => ({
  fromStateId: from,
  toStateId: to,
})
// Pagado → Embarcado · Pagado → Retirada (jubilada) · Embarcado → En puerto · En puerto → Entregado.
// Entregado no tiene salidas.
const GRAPH = [
  edge('s-pag', 's-emb'),
  edge('s-pag', 's-ret'),
  edge('s-emb', 's-pto'),
  edge('s-pto', 's-ent'),
]

function unit(id: string, stateId: string): ContainerUnitRow {
  return {
    id,
    modelLabel: 'BYD Han 2025',
    vin: null,
    clientName: `Cliente ${id}`,
    stateId,
    ordinal: null,
    transport: { ...EMPTY_TRANSPORT, container: 'MSKU100' },
  }
}

function group(units: ContainerUnitRow[]): ContainerGroup {
  return {
    container: 'MSKU100',
    firstDeparted: null,
    lastDeparted: null,
    firstEta: null,
    lastEta: null,
    editableCount: units.length,
    lastUpdatedAt: '2026-10-04T18:22:45.123456+00:00',
    lockedUnits: [],
    units,
    editableTransports: units.map((u) => u.transport),
  }
}

const UUID_A = '11111111-1111-4111-8111-111111111111'
const UUID_B = '22222222-2222-4222-8222-222222222222'
const S_PAG = '33333333-3333-4333-8333-333333333333'
const S_EMB = '44444444-4444-4444-8444-444444444444'

describe('ContainerCard — «Marcar llegó» ofrece sólo lo que el grafo deja', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    confirmChinaContainerArrival.mockReset()
    for (const fn of Object.values(toast)) {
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
    units: ContainerUnitRow[],
    over: { states?: ChinaState[]; transitions?: ChinaTransition[] } = {},
  ) {
    act(() => {
      root.render(
        <ContainerCard
          group={group(units)}
          states={over.states ?? STATES}
          transitions={over.transitions ?? GRAPH}
          canAdvance
          canEdit={false}
          offer={null}
          onResult={vi.fn()}
        />,
      )
    })
    act(() => {
      Array.from(host.querySelectorAll('button'))
        .find((b) => b.textContent?.trim() === 'Marcar llegó')
        ?.click()
    })
  }

  function select(): HTMLSelectElement {
    return host.querySelector('select') as HTMLSelectElement
  }

  /** Las fases que el selector ofrece (sin el renglón de ayuda). */
  function offered(): string[] {
    return Array.from(select().options)
      .filter((o) => o.value !== '')
      .map((o) => o.textContent ?? '')
  }

  function checks(): HTMLInputElement[] {
    return Array.from(
      host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    )
  }

  function button(text: string): HTMLButtonElement | undefined {
    return Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    )
  }

  function choose(value: string) {
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLSelectElement.prototype,
        'value',
      )?.set?.call(select(), value)
      select().dispatchEvent(new Event('change', { bubbles: true }))
    })
  }

  it('una fase de origen: sólo sus salidas, y sólo las ACTIVAS (la jubilada que el grafo alcanza no se ofrece)', () => {
    render([unit(UUID_A, 's-pag')])
    expect(offered()).toEqual(['Embarcado'])
  })

  it('no ofrece la fase en la que ya están, ni las que el grafo no alcanza, ni las finales sin entrada', () => {
    render([unit(UUID_A, 's-pag')])
    const names = offered()
    expect(names).not.toContain('Pagado')
    expect(names).not.toContain('En puerto')
    expect(names).not.toContain('Entregado')
  })

  it('unidades en dos fases: la UNIÓN de lo que cada una alcanza, en el orden de las fases', () => {
    render([unit(UUID_A, 's-pag'), unit(UUID_B, 's-emb')])
    expect(offered()).toEqual(['Embarcado', 'En puerto'])
  })

  it('se recalcula al desmarcar y al volver a marcar una unidad', () => {
    render([unit(UUID_A, 's-pag'), unit(UUID_B, 's-emb')])
    const [first, second] = checks() as [HTMLInputElement, HTMLInputElement]

    act(() => second.click()) // sólo la de Pagado
    expect(offered()).toEqual(['Embarcado'])

    act(() => first.click()) // sólo ninguna
    expect(offered()).toEqual([])

    act(() => second.click()) // sólo la de Embarcado
    expect(offered()).toEqual(['En puerto'])

    act(() => first.click()) // las dos otra vez
    expect(offered()).toEqual(['Embarcado', 'En puerto'])
  })

  it('si la fase elegida deja de ser alcanzable al desmarcar, la elección se suelta y no se puede confirmar', () => {
    render([unit(UUID_A, 's-pag'), unit(UUID_B, 's-emb')])
    choose('s-pto') // sólo la alcanza la de Embarcado
    expect(select().value).toBe('s-pto')
    expect(button('Confirmar llegada')?.disabled).toBe(false)

    act(() => (checks()[1] as HTMLInputElement).click()) // se desmarca la de Embarcado
    expect(offered()).toEqual(['Embarcado'])
    expect(select().value).toBe('')
    expect(button('Confirmar llegada')?.disabled).toBe(true)
  })

  it('sin ninguna fase alcanzable lo dice, deshabilita el selector y «Confirmar llegada»', () => {
    render([unit(UUID_A, 's-ent')]) // Entregado no tiene salidas
    expect(offered()).toEqual([])
    const message = host.querySelector('[data-no-destinations]')
    expect(message?.textContent).toBe(
      'Desde las fases de estas unidades el flujo no deja ir a ninguna fase.',
    )
    expect(select().disabled).toBe(true)
    expect(select().getAttribute('aria-describedby')).toBe(message?.id)
    expect(button('Confirmar llegada')?.disabled).toBe(true)
  })

  it('si lo único que alcanza el grafo es una fase jubilada, tampoco hay a dónde ir', () => {
    render([unit(UUID_A, 's-pag')], {
      transitions: [edge('s-pag', 's-ret')],
    })
    expect(offered()).toEqual([])
    expect(host.querySelector('[data-no-destinations]')).not.toBeNull()
    expect(button('Confirmar llegada')?.disabled).toBe(true)
  })

  it('con todas desmarcadas no dice que el flujo no deja ir a ninguna: pide marcar una unidad', () => {
    render([unit(UUID_A, 's-pag')])
    act(() => (checks()[0] as HTMLInputElement).click())
    expect(host.querySelector('[data-no-destinations]')).toBeNull()
    expect(select().options[0]?.textContent).toBe('Marcá una unidad…')
    expect(button('Confirmar llegada')?.disabled).toBe(true)
  })

  it('desmarcar la única unidad que no tiene salidas vuelve a ofrecer las de las otras', () => {
    render([unit(UUID_A, 's-ent'), unit(UUID_B, 's-emb')])
    expect(offered()).toEqual(['En puerto'])
    act(() => (checks()[1] as HTMLInputElement).click())
    expect(host.querySelector('[data-no-destinations]')).not.toBeNull()
    act(() => (checks()[1] as HTMLInputElement).click())
    expect(host.querySelector('[data-no-destinations]')).toBeNull()
    expect(offered()).toEqual(['En puerto'])
  })

  it('confirma con la fase elegida entre las ofrecidas y la fase en que se vio cada unidad', async () => {
    confirmChinaContainerArrival.mockResolvedValue({
      outcomes: [
        {
          unitId: UUID_A,
          ok: true,
          errorCode: null,
          reason: null,
          conflict: false,
        },
        {
          unitId: UUID_B,
          ok: true,
          errorCode: null,
          reason: null,
          conflict: false,
        },
      ],
    })
    const states = [
      state(S_PAG, 'Pagado', { isInitial: true }),
      state(S_EMB, 'Embarcado'),
    ]
    render([unit(UUID_A, S_PAG), unit(UUID_B, S_PAG)], {
      states,
      transitions: [edge(S_PAG, S_EMB)],
    })
    choose(S_EMB)
    await act(async () => {
      button('Confirmar llegada')?.click()
    })
    expect(confirmChinaContainerArrival).toHaveBeenCalledTimes(1)
    const arg = confirmChinaContainerArrival.mock.calls[0]?.[0]
    expect(arg.toStateId).toBe(S_EMB)
    expect(arg.move).toEqual([
      { unitId: UUID_A, expectedStateId: S_PAG },
      { unitId: UUID_B, expectedStateId: S_PAG },
    ])
  })
})
