// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ContainerGroup,
  ContainerItemRow,
  PartTransition,
  PedidoState,
} from '../../types'

const confirmContainerArrival = vi.fn()
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}))

vi.mock('../../actions/container-actions', () => ({
  confirmContainerArrival: (...args: unknown[]) =>
    confirmContainerArrival(...args),
}))
vi.mock('sonner', () => ({ toast }))

import { ContainerCard } from './container-card'

/**
 * «Marcar llegó» de `/repuestos/contenedores`: el selector «Pasan a la fase» ofrece sólo las fases
 * a las que el grafo del flujo deja ir desde las fases de los repuestos MARCADOS (la unión), sólo
 * activas, y se recalcula al marcar o desmarcar (docs/auditoria-coherencia.md, §1.b). Si ninguna es
 * alcanzable lo dice y «Confirmar llegada» queda deshabilitado.
 */

const UUID = (n: number) =>
  `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`

function state(
  id: string,
  name: string,
  over: Partial<PedidoState> = {},
): PedidoState {
  return {
    id,
    name,
    color: '#888888',
    isActive: true,
    isFinal: false,
    isInitial: false,
    allowsContainerAssignment: true,
    ...over,
  }
}

// En el orden del flujo.
const COMPRANDO = state('s-compra', 'Comprando', { isInitial: true })
const TRANSITO = state('s-transito', 'En tránsito')
const PUERTO = state('s-puerto', 'En puerto')
const TALLER = state('s-taller', 'En taller')
const JUBILADA = state('s-vieja', 'Fase vieja', { isActive: false })
const ENTREGADO = state('s-fin', 'Entregado', { isFinal: true })
const STATES = [COMPRANDO, TRANSITO, PUERTO, TALLER, JUBILADA, ENTREGADO]

function item(
  id: string,
  stateId: string,
  stateName: string,
): ContainerItemRow {
  return {
    id,
    description: `Repuesto ${id}`,
    stateId,
    stateName,
    stateColor: '#888888',
    projectId: UUID(99),
    projectKind: 'vehicle',
    projectLabel: 'Toyota Hilux · lote 1',
    clientName: 'Ana Pérez',
    eta: '2026-11-10',
    departedAt: null,
    surplus: false,
  }
}

function group(items: ContainerItemRow[]): ContainerGroup {
  return {
    container: 'MSKU100',
    firstDeparted: null,
    lastDeparted: null,
    firstEta: '2026-11-10',
    lastEta: '2026-11-10',
    items,
  }
}

// A (UUID 1) y B (UUID 2) están en «En tránsito»; C (UUID 3) está en «En puerto».
const A = item(UUID(1), 's-transito', 'En tránsito')
const B = item(UUID(2), 's-transito', 'En tránsito')
const C = item(UUID(3), 's-puerto', 'En puerto')

// «En tránsito» → En puerto; «En puerto» → En taller y la fase jubilada; «Comprando» no viene de nadie.
const GRAPH: PartTransition[] = [
  { fromStateId: 's-transito', toStateId: 's-puerto' },
  { fromStateId: 's-puerto', toStateId: 's-taller' },
  { fromStateId: 's-puerto', toStateId: 's-vieja' },
  { fromStateId: 's-taller', toStateId: 's-fin' },
]

describe('ContainerCard: destinos de «Marcar llegó»', () => {
  let host: HTMLDivElement
  let root: Root
  const onResult = vi.fn()

  beforeEach(() => {
    for (const fn of [
      confirmContainerArrival,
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

  function render(items: ContainerItemRow[], transitions = GRAPH) {
    act(() => {
      root.render(
        <ContainerCard
          group={group(items)}
          states={STATES}
          transitions={transitions}
          canAdvance
          canEdit
          onResult={onResult}
        />,
      )
    })
    act(() => button('Marcar llegó')?.click())
  }

  function button(text: string): HTMLButtonElement | undefined {
    return Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    )
  }
  const select = () =>
    host.querySelector<HTMLSelectElement>('select') as HTMLSelectElement
  const optionNames = () =>
    Array.from(select().options)
      .filter((o) => o.value !== '')
      .map((o) => o.textContent)
  const check = (id: string, arrived: boolean) => {
    const box = host.querySelector<HTMLInputElement>(
      `tr[data-container-item="${id}"] input[type="checkbox"]`,
    ) as HTMLInputElement
    if (box.checked !== arrived) {
      act(() => box.click())
    }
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
  const confirm = () => button('Confirmar llegada') as HTMLButtonElement
  const noDestinations = () => host.querySelector('[data-no-destinations]')

  it('ofrece sólo lo que el grafo deja ir desde la fase de los repuestos, no todas las activas', () => {
    render([A, B])
    expect(optionNames()).toEqual(['En puerto'])
  })

  it('con repuestos en dos fases ofrece la unión de lo que alcanzan, en el orden del flujo', () => {
    render([A, C])
    expect(optionNames()).toEqual(['En puerto', 'En taller'])
  })

  it('sólo fases activas: un destino jubilado del grafo no se ofrece', () => {
    render([C])
    expect(optionNames()).toEqual(['En taller'])
    expect(optionNames()).not.toContain('Fase vieja')
  })

  it('al desmarcar un repuesto se recalcula: sin el de «En puerto» quedan sólo los destinos de «En tránsito»', () => {
    render([A, C])
    expect(optionNames()).toEqual(['En puerto', 'En taller'])
    check(C.id, false)
    expect(optionNames()).toEqual(['En puerto'])
    check(C.id, true)
    expect(optionNames()).toEqual(['En puerto', 'En taller'])
    check(A.id, false)
    expect(optionNames()).toEqual(['En taller'])
  })

  it('la fase ya elegida que deja de ser alcanzable se descarta y no se puede confirmar con ella', () => {
    render([A, C])
    choose('s-taller')
    expect(select().value).toBe('s-taller')
    expect(confirm().disabled).toBe(false)
    check(C.id, false) // «En taller» sólo se alcanza desde «En puerto»
    expect(select().value).toBe('')
    expect(confirm().disabled).toBe(true)
  })

  it('si ninguna fase es alcanzable lo dice, deshabilita el selector y no deja confirmar', () => {
    render([item(UUID(4), 's-fin', 'Entregado')])
    expect(optionNames()).toEqual([])
    expect(noDestinations()?.textContent).toContain(
      'Desde las fases de estos repuestos el flujo no deja ir a ninguna fase',
    )
    expect(select().disabled).toBe(true)
    expect(confirm().disabled).toBe(true)
  })

  it('el caso sin destinos se destraba desmarcando los repuestos que no pueden ir', () => {
    const SIN_SALIDA = item(UUID(4), 's-fin', 'Entregado')
    render([SIN_SALIDA, A])
    // Con A marcado, el grafo sí deja ir a algún lado.
    expect(optionNames()).toEqual(['En puerto'])
    check(A.id, false)
    expect(noDestinations()).not.toBeNull()
    expect(confirm().disabled).toBe(true)
  })

  it('sin repuestos marcados no se ofrece nada ni se avisa que «el flujo no deja ir»', () => {
    render([A])
    check(A.id, false)
    expect(optionNames()).toEqual([])
    expect(noDestinations()).toBeNull()
    expect(select().disabled).toBe(true)
    expect(confirm().disabled).toBe(true)
  })

  it('sin transiciones en el grafo no hay destinos', () => {
    render([A, B], [])
    expect(optionNames()).toEqual([])
    expect(noDestinations()).not.toBeNull()
  })

  it('confirmar manda la fase elegida y los repuestos marcados, cada uno con la fase en la que se vio', async () => {
    confirmContainerArrival.mockResolvedValue({
      outcomes: [
        {
          itemId: A.id,
          ok: true,
          errorCode: null,
          reason: null,
          conflict: false,
        },
        {
          itemId: C.id,
          ok: true,
          errorCode: null,
          reason: null,
          conflict: false,
        },
      ],
      noteResults: [],
    })
    render([A, C])
    choose('s-taller')
    await act(async () => {
      confirm().click()
    })
    expect(confirmContainerArrival).toHaveBeenCalledTimes(1)
    expect(confirmContainerArrival).toHaveBeenCalledWith(
      expect.objectContaining({
        toStateId: 's-taller',
        move: [
          { itemId: A.id, expectedStateId: 's-transito' },
          { itemId: C.id, expectedStateId: 's-puerto' },
        ],
      }),
    )
  })
})
