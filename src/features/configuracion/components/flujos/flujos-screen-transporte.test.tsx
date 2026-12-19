// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouter } from 'next/navigation'
import type { VehicleState } from '@/types/database'
import type { FlujosData } from '@/features/configuracion/queries/flujos'
import { NO_FLOW_ROLE_GRANTS } from '@/features/configuracion/lib/flow-role-rules'
import { resolveFlowRules } from '@/features/configuracion/lib/flow-rules'
import {
  EMPTY_TRANSPORT_LISTS,
  NO_SHARES,
  type FlowShares,
  type FlowTransportLists,
  type FlowTransportOfferInput,
} from '@/features/configuracion/lib/flow-transport'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import type { FlowTransportData } from '@/features/configuracion/queries/flow-transport'
import { FlujosScreen, type FlujosActions } from './flujos-screen'

/**
 * «Ajustes del flujo» → Transporte (T1 de `docs/DECISIONES.md` › «Flujos por origen»),
 * integrado en `FlujosScreen`: las tres listas —o «Sin restricción»—, «Compartida
 * con USA» si corresponde, qué clave la edita, y el modal que reemplaza la oferta
 * entera con el `updated_at` leído. Sin `transport` no hay bloque (los tests de
 * F1 no cambian).
 */

vi.mock('next/navigation', () => ({ useRouter: vi.fn() }))

const UPDATED_AT = '2026-10-03T12:00:00Z'

function makeState(over: Partial<VehicleState> & { id: string }): VehicleState {
  return {
    name: over.id,
    color: '#1d4ed8',
    description: null,
    is_initial: false,
    is_final: false,
    is_active: true,
    sort_order: 0,
    allowed_roles: [],
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    allows_container_assignment: true,
    allows_customs_declaration: true,
    icon: null,
    is_client_visible: false,
    is_logistics_phase: false,
    is_public_listing: false,
    stale_after_days: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...over,
  }
}

function makeData(states: VehicleState[]): FlujosData {
  return {
    states,
    transitions: [],
    requirements: [],
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    documentUsageCounts: {},
    documentReferenceCounts: {},
    connections: { otherKind: 'parts', otherStates: [], incomingWaits: [] },
    roleGrants: NO_FLOW_ROLE_GRANTS,
    durations: [],
    staleDefaultDays: 15,
  }
}

const ok = () => Promise.resolve({ ok: true as const })

function makeActions(over: Partial<FlujosActions> = {}): FlujosActions {
  return {
    onCreate: ok,
    onUpdate: ok,
    onAddTransition: ok,
    onRemoveTransition: ok,
    onSetTransitionRoles: ok,
    onSetStateRoleRule: ok,
    onDelete: ok,
    onAddRequirement: ok,
    onSetRequirementBlocking: ok,
    onSetRequirementShape: ok,
    onRemoveRequirement: ok,
    onReorder: ok,
    onSetFlowRule: ok,
    ...over,
  }
}

const PORTS = [
  {
    id: 'p-hou',
    name: 'Port of Houston',
    country: 'Estados Unidos',
    is_available: true,
  },
  {
    id: 'p-sav',
    name: 'Port of Savannah',
    country: 'Estados Unidos',
    is_available: true,
  },
  {
    id: 'p-ari',
    name: 'Puerto de Arica',
    country: 'Chile',
    is_available: true,
  },
  {
    id: 'p-san',
    name: 'Puerto de San Antonio',
    country: 'Chile',
    is_available: false,
  },
]

const CARRIERS = [
  { id: 'c-a', name: 'Naviera A' },
  { id: 'c-b', name: 'Naviera B' },
]

function makeTransport(
  over: {
    lists?: Partial<Record<FlowKind, Partial<FlowTransportLists>>>
    shares?: Partial<FlowShares>
    hasMarkedCategory?: boolean
  } = {},
): FlowTransportData {
  const lists = {
    usa: { ...EMPTY_TRANSPORT_LISTS, ...over.lists?.usa },
    china: { ...EMPTY_TRANSPORT_LISTS, ...over.lists?.china },
    parts: { ...EMPTY_TRANSPORT_LISTS, ...over.lists?.parts },
  }
  return {
    shares: { ...NO_SHARES, ...over.shares },
    lists,
    ports: PORTS,
    carrierCandidates: CARRIERS,
    hasMarkedCategory: over.hasMarkedCategory ?? true,
  }
}

describe('FlujosScreen — Ajustes del flujo · Transporte', () => {
  let container: HTMLDivElement
  let root: Root
  let refresh: ReturnType<typeof vi.fn>

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    refresh = vi.fn()
    vi.mocked(useRouter).mockReturnValue({
      refresh,
      push: vi.fn(),
      replace: vi.fn(),
    } as unknown as ReturnType<typeof useRouter>)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  const STATES = [makeState({ id: 'Alfa', sort_order: 10, is_initial: true })]

  async function render({
    kind = 'usa',
    transport = makeTransport(),
    actions = makeActions({
      onSetFlowTransportOffer: ok,
    }),
    canWrite = true,
  }: {
    kind?: 'usa' | 'parts'
    transport?: FlowTransportData
    actions?: FlujosActions
    canWrite?: boolean
  } = {}) {
    await act(async () => {
      root.render(
        <FlujosScreen
          kind={kind}
          settings={{ rules: resolveFlowRules(kind), updatedAt: UPDATED_AT }}
          transport={transport}
          data={makeData(STATES)}
          audit={[]}
          canWrite={canWrite}
          canWriteCatalog={false}
          showUsa
          actions={actions}
        />,
      )
      await Promise.resolve()
    })
  }

  async function click(el: HTMLElement) {
    await act(async () => {
      el.click()
      await Promise.resolve()
    })
  }

  function button(text: string, within: ParentNode = document.body) {
    const found = Array.from(within.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(text),
    )
    if (!found) {
      throw new Error(`No hay botón «${text}»`)
    }
    return found as HTMLButtonElement
  }

  function block(): HTMLElement {
    const el = container.querySelector<HTMLElement>(
      '[aria-labelledby="flow-transport-title"]',
    )
    if (!el) {
      throw new Error('No hay bloque «Transporte»')
    }
    return el
  }

  function row(label: string): string {
    const dt = Array.from(block().querySelectorAll('dt')).find(
      (d) => d.textContent === label,
    )
    return dt?.nextElementSibling?.textContent ?? ''
  }

  function checkbox(group: string, label: string): HTMLInputElement {
    const fieldset = document.body.querySelector(`[data-testid="${group}"]`)
    const found = Array.from(fieldset?.querySelectorAll('label') ?? []).find(
      (l) => l.textContent?.startsWith(label),
    )
    const input = found?.querySelector('input')
    if (!input) {
      throw new Error(`No hay casilla «${label}» en ${group}`)
    }
    return input
  }

  it('sin oferta, las tres listas dicen «Sin restricción»: se ofrece todo, no nada', async () => {
    await render()
    expect(block().textContent).toContain('Transporte')
    for (const label of [
      'Puertos de origen',
      'Puertos de destino',
      'Navieras',
    ]) {
      expect(row(label), label).toContain('Sin restricción')
    }
  })

  it('con oferta, nombra lo elegido; un puerto no disponible se ve marcado', async () => {
    await render({
      transport: makeTransport({
        lists: {
          usa: {
            originPortIds: ['p-hou', 'p-sav'],
            destinationPortIds: ['p-san'],
            carrierIds: ['c-a'],
          },
        },
      }),
    })
    expect(row('Puertos de origen')).toBe('Port of Houston, Port of Savannah')
    expect(row('Puertos de destino')).toBe(
      'Puerto de San Antonio (no disponible)',
    )
    expect(row('Navieras')).toBe('Naviera A')
  })

  it('una naviera que dejó la categoría ya no se ofrece, así que no se lista', async () => {
    await render({
      transport: makeTransport({
        lists: { usa: { carrierIds: ['c-fuera'] } },
      }),
    })
    expect(row('Navieras')).toContain(
      'Ninguna de las elegidas se puede ofrecer hoy',
    )
  })

  it('compartida: dice con quién y muestra la oferta del otro flujo', async () => {
    await render({
      kind: 'parts',
      transport: makeTransport({
        shares: { parts: 'usa' },
        lists: {
          usa: { originPortIds: ['p-hou'] },
          parts: { originPortIds: ['p-ari'] }, // propia, guardada y sin leer
        },
      }),
    })
    expect(block().textContent).toContain('Compartida con USA')
    expect(row('Puertos de origen')).toBe('Port of Houston')
  })

  it('el flujo cuya oferta usa otro lo dice', async () => {
    await render({ transport: makeTransport({ shares: { parts: 'usa' } }) })
    expect(block().textContent).toContain('Repuestos usa esta oferta')
  })

  it('sin la clave de configurar el flujo se ve y no se toca, y dice cuál es', async () => {
    await render({ canWrite: false })
    expect(block().textContent).toContain('logistics.state_config.write')
    expect(() => button('Editar la oferta')).toThrow()
  })

  it('Repuestos nombra su propia clave', async () => {
    await render({ kind: 'parts', canWrite: false })
    expect(block().textContent).toContain('flows.parts.write')
  })

  it('sin `transport` no hay bloque: la pantalla de siempre', async () => {
    await act(async () => {
      root.render(
        <FlujosScreen
          kind="usa"
          settings={{ rules: resolveFlowRules('usa'), updatedAt: UPDATED_AT }}
          data={makeData(STATES)}
          audit={[]}
          canWrite
          canWriteCatalog={false}
          showUsa
          actions={makeActions()}
        />,
      )
      await Promise.resolve()
    })
    expect(container.textContent).not.toContain('Editar la oferta')
  })

  it('China no aparece como flujo con el que compartir: no existe todavía', async () => {
    await render({ kind: 'parts' })
    await click(button('Editar la oferta'))
    expect(document.body.textContent).toContain('Usar la oferta de USA')
    expect(document.body.textContent).not.toContain('China')
  })

  describe('el modal', () => {
    it('agrupa los puertos por país, en dos columnas, y marca los no disponibles', async () => {
      await render()
      await click(button('Editar la oferta'))
      const origin = document.body.querySelector('[data-testid="offer-origin"]')
      const destination = document.body.querySelector(
        '[data-testid="offer-destination"]',
      )
      expect(origin?.textContent).toContain('Estados Unidos')
      expect(origin?.textContent).toContain('Chile')
      expect(destination?.textContent).toContain('Port of Houston')
      expect(origin?.textContent).toContain('Puerto de San Antonio')
      expect(origin?.textContent).toContain('(no disponible)')
      expect(origin?.textContent).toContain('Sin restricción')
    })

    it('guardar no se habilita hasta que algo cambia', async () => {
      await render()
      await click(button('Editar la oferta'))
      expect(button('Guardar').disabled).toBe(true)
      await click(checkbox('offer-origin', 'Port of Houston'))
      expect(button('Guardar').disabled).toBe(false)
    })

    it('reemplaza la oferta ENTERA con el updated_at leído, y cierra sin refrescar (la action revalida)', async () => {
      const onSet = vi.fn((_o: FlowTransportOfferInput, _e: string | null) =>
        Promise.resolve({ ok: true as const }),
      )
      await render({
        transport: makeTransport({
          lists: { usa: { destinationPortIds: ['p-sav'] } },
        }),
        actions: makeActions({ onSetFlowTransportOffer: onSet }),
      })
      await click(button('Editar la oferta'))
      await click(checkbox('offer-origin', 'Port of Houston'))
      await click(checkbox('offer-carriers', 'Naviera B'))
      await click(button('Guardar'))
      expect(onSet).toHaveBeenCalledWith(
        {
          shareFrom: null,
          originPortIds: ['p-hou'],
          destinationPortIds: ['p-sav'],
          carrierIds: ['c-b'],
        },
        UPDATED_AT,
      )
      // La action revalida: la respuesta ya trae la pantalla nueva.
      expect(refresh).not.toHaveBeenCalled()
      expect(document.body.textContent).not.toContain('Oferta de transporte')
    })

    it('elegir y desmarcar todo manda listas vacías: vuelve a «sin restricción»', async () => {
      const onSet = vi.fn((_o: FlowTransportOfferInput, _e: string | null) =>
        Promise.resolve({ ok: true as const }),
      )
      await render({
        transport: makeTransport({
          lists: { usa: { originPortIds: ['p-hou'] } },
        }),
        actions: makeActions({ onSetFlowTransportOffer: onSet }),
      })
      await click(button('Editar la oferta'))
      await click(checkbox('offer-origin', 'Port of Houston'))
      await click(button('Guardar'))
      expect(onSet.mock.calls[0]?.[0]).toMatchObject({ originPortIds: [] })
    })

    it('un error de la base se ve en el modal, que no se cierra; el conflicto ofrece recargar', async () => {
      const onSet = vi.fn((_o: FlowTransportOfferInput, _e: string | null) =>
        Promise.resolve({
          error: 'La oferta cambió en otra pestaña.',
          conflict: true,
        }),
      )
      await render({ actions: makeActions({ onSetFlowTransportOffer: onSet }) })
      await click(button('Editar la oferta'))
      await click(checkbox('offer-origin', 'Port of Houston'))
      await click(button('Guardar'))
      expect(document.body.textContent).toContain(
        'La oferta cambió en otra pestaña.',
      )
      expect(document.body.textContent).toContain('Oferta de transporte')
      expect(refresh).not.toHaveBeenCalled()
      await click(button('Recargar'))
      expect(refresh).toHaveBeenCalled()
    })

    it('compartir con USA apaga las listas propias, pero las conserva y las manda', async () => {
      const onSet = vi.fn((_o: FlowTransportOfferInput, _e: string | null) =>
        Promise.resolve({ ok: true as const }),
      )
      await render({
        kind: 'parts',
        transport: makeTransport({
          lists: { parts: { originPortIds: ['p-ari'] } },
        }),
        actions: makeActions({ onSetFlowTransportOffer: onSet }),
      })
      await click(button('Editar la oferta'))
      const share = Array.from(
        document.body.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
      ).find((r) =>
        r.closest('label')?.textContent?.includes('Usar la oferta de USA'),
      )
      await click(share as HTMLInputElement)
      // Las casillas se apagan por el `<fieldset disabled>`, no una por una.
      expect(
        checkbox('offer-origin', 'Puerto de Arica').matches(':disabled'),
      ).toBe(true)
      await click(button('Guardar'))
      expect(onSet.mock.calls[0]?.[0]).toEqual({
        shareFrom: 'usa',
        originPortIds: ['p-ari'],
        destinationPortIds: [],
        carrierIds: [],
      })
    })

    it('no deja compartir con un flujo que ya comparte, y dice por qué (un solo nivel)', async () => {
      await render({
        kind: 'parts',
        transport: makeTransport({ shares: { usa: 'china' } }),
      })
      await click(button('Editar la oferta'))
      const share = Array.from(
        document.body.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
      ).find((r) =>
        r.closest('label')?.textContent?.includes('Usar la oferta de USA'),
      )
      expect(share?.disabled).toBe(true)
      expect(document.body.textContent).toContain('un solo nivel')
    })

    it('una naviera elegida que ya no es candidata no se manda (la base rechaza una privada)', async () => {
      const onSet = vi.fn((_o: FlowTransportOfferInput, _e: string | null) =>
        Promise.resolve({ ok: true as const }),
      )
      await render({
        transport: makeTransport({
          lists: { usa: { carrierIds: ['c-a', 'c-fuera'] } },
        }),
        actions: makeActions({ onSetFlowTransportOffer: onSet }),
      })
      await click(button('Editar la oferta'))
      await click(checkbox('offer-origin', 'Port of Houston'))
      await click(button('Guardar'))
      expect(onSet.mock.calls[0]?.[0]).toMatchObject({ carrierIds: ['c-a'] })
    })

    it('Cancelar cierra sin guardar', async () => {
      const onSet = vi.fn(() => Promise.resolve({ ok: true as const }))
      await render({ actions: makeActions({ onSetFlowTransportOffer: onSet }) })
      await click(button('Editar la oferta'))
      await click(checkbox('offer-origin', 'Port of Houston'))
      await click(button('Cancelar'))
      expect(onSet).not.toHaveBeenCalled()
      expect(document.body.textContent).not.toContain('Oferta de transporte')
    })
  })
})
