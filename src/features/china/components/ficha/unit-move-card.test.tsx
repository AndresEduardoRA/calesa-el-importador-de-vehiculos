// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_TRANSPORT,
  type ChinaRequirement,
  type ChinaState,
  type ChinaTransition,
} from '../../types'

const moveChinaUnit = vi.fn()
const refresh = vi.fn()

vi.mock('../../actions/unit-actions', () => ({
  moveChinaUnit: (...args: unknown[]) => moveChinaUnit(...args),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { UnitMoveCard } from './unit-move-card'

/**
 * La ficha de una unidad (docs/flujos-por-origen.md §2.7, C3): «Avanzar» muestra lo que pide la
 * próxima fase —lo cargado (✓) y lo que falta (✗)—, no deja mover mientras falte algo que bloquea y
 * muestra el motivo de la base tal cual si la rechaza. Cargar el dato levanta el requisito.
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
const VIEJA = state('s-vieja', 'Vieja', { isActive: false })
const STATES = [PAGADO, EMBARCADO, ENTREGADO, VIEJA]

const TRANSITIONS: ChinaTransition[] = [
  { fromStateId: 's-pagado', toStateId: 's-emb' },
  { fromStateId: 's-pagado', toStateId: 's-ent' },
  { fromStateId: 's-pagado', toStateId: 's-vieja' },
]

/** Las columnas de documento (C5) en su valor neutro: un dato o una espera no las usa. */
const NO_DOCUMENT = {
  documentTypeId: null,
  documentTypeName: null,
  minFiles: 1,
  maxFiles: null,
  allowedMimeTypes: null,
} as const

const REQUIREMENTS: ChinaRequirement[] = [
  {
    id: 'r1',
    stateId: 's-emb',
    kind: 'field',
    fieldKey: 'unit.vin',
    waitPartStateId: null,
    ...NO_DOCUMENT,
    isBlocking: true,
  },
  {
    id: 'r2',
    stateId: 's-emb',
    kind: 'field',
    fieldKey: 'unit.container_number',
    waitPartStateId: null,
    ...NO_DOCUMENT,
    isBlocking: true,
  },
  {
    id: 'r3',
    stateId: 's-emb',
    kind: 'field',
    fieldKey: 'unit.eta',
    waitPartStateId: null,
    ...NO_DOCUMENT,
    isBlocking: false,
  },
]

describe('UnitMoveCard', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    moveChinaUnit.mockReset()
    refresh.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(over: {
    vin?: string | null
    container?: string | null
    canAdvance?: boolean
    current?: ChinaState
  }) {
    act(() => {
      root.render(
        <UnitMoveCard
          unitId="u1"
          current={over.current ?? PAGADO}
          states={STATES}
          transitions={TRANSITIONS}
          requirements={REQUIREMENTS}
          waits={[]}
          facts={{
            vin: over.vin ?? null,
            transport: {
              ...EMPTY_TRANSPORT,
              container: over.container ?? null,
            },
          }}
          canAdvance={over.canAdvance ?? true}
        />,
      )
    })
  }

  function select(): HTMLSelectElement {
    return container.querySelector('select') as HTMLSelectElement
  }

  function choose(value: string) {
    const el = select()
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLSelectElement.prototype,
        'value',
      )?.set
      setter?.call(el, value)
      el.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }

  function moveButton(): HTMLButtonElement {
    return Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Mover',
    ) as HTMLButtonElement
  }

  it('ofrece sólo las fases activas alcanzables desde la actual', () => {
    render({})
    const options = Array.from(select().options).map((o) => o.textContent)
    expect(options).toEqual(['Elegí la fase…', 'Embarcado', 'Entregado'])
  })

  it('al elegir una fase muestra lo que pide: lo que falta marcado y «Mover» deshabilitado', () => {
    render({})
    choose('s-emb')
    const rows = Array.from(
      container.querySelectorAll('[data-testid="requirements"] li'),
    )
    expect(
      rows.map((r) => [r.textContent, r.getAttribute('data-met')]),
    ).toEqual([
      ['Contenedor: falta, cargalo más abajo', 'false'],
      ['VIN: falta, cargalo más abajo', 'false'],
      ['Llegada estimada: falta (sólo avisa)', 'false'],
    ])
    expect(moveButton().disabled).toBe(true)
  })

  it('con lo bloqueante cargado se puede mover aunque falte lo que sólo avisa', () => {
    render({ vin: 'LSV1', container: 'MSKU1' })
    choose('s-emb')
    expect(
      container.querySelectorAll(
        '[data-testid="requirements"] li[data-met="true"]',
      ),
    ).toHaveLength(2)
    expect(moveButton().disabled).toBe(false)
  })

  it('una fase que no pide nada lo dice y deja mover', () => {
    render({})
    choose('s-ent')
    expect(container.textContent).toContain('No pide nada')
    expect(moveButton().disabled).toBe(false)
  })

  it('mover manda la fase en la que se vio la unidad, y no refresca al salir bien (la action revalida)', async () => {
    moveChinaUnit.mockResolvedValue({ ok: true })
    render({})
    choose('s-ent')
    await act(async () => {
      moveButton().click()
    })
    expect(moveChinaUnit).toHaveBeenCalledWith({
      unitId: 'u1',
      toStateId: 's-ent',
      expectedStateId: 's-pagado',
      note: null,
    })
    // La action revalida: la respuesta ya trae la pantalla nueva.
    expect(refresh).not.toHaveBeenCalled()
  })

  it('si la base rechaza, su motivo se muestra tal cual', async () => {
    moveChinaUnit.mockResolvedValue({
      error: 'Faltan datos obligatorios para "Entregado": Contenedor',
    })
    render({})
    choose('s-ent')
    await act(async () => {
      moveButton().click()
    })
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Faltan datos obligatorios para "Entregado": Contenedor',
    )
    expect(refresh).not.toHaveBeenCalled()
  })

  it('un conflicto (PT409) ofrece recargar', async () => {
    moveChinaUnit.mockResolvedValue({
      error: 'cambió en otra pestaña',
      conflict: true,
    })
    render({})
    choose('s-ent')
    await act(async () => {
      moveButton().click()
    })
    const reload = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Recargar',
    )
    expect(reload).toBeTruthy()
    act(() => reload?.click())
    expect(refresh).toHaveBeenCalled()
  })

  it('sin china.unit.advance se ve la fase y nada más', () => {
    render({ canAdvance: false })
    expect(container.querySelector('select')).toBeNull()
    expect(container.textContent).toContain('No tenés permiso para mover')
  })

  it('una fase sin salidas lo dice', () => {
    render({ current: ENTREGADO })
    expect(container.querySelector('select')).toBeNull()
    expect(container.textContent).toContain('No hay movimientos posibles')
  })
})
