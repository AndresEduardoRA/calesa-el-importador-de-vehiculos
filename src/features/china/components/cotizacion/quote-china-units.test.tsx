// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QuoteChinaUnitsState } from '../../hooks/use-quote-china-units'
import type { ChinaState, QuoteChinaAccess } from '../../types'

const createChinaUnits = vi.fn()
const setChinaQuoteUnits = vi.fn()

vi.mock('../../actions/quote-units-actions', () => ({
  createChinaUnits: (...a: unknown[]) => createChinaUnits(...a),
  setChinaQuoteUnits: (...a: unknown[]) => setChinaQuoteUnits(...a),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { QuoteChinaUnits } from './quote-china-units'

/**
 * El bloque «Unidades China» del detalle de una cotización (docs/flujos-por-origen.md §2.2, §2.7):
 * «2 de 3» con enlaces para quien lee, «× 3» sin más para quien no, y con `china.unit.write` el
 * panel «Esta venta cubre [N] unidades» y «Crear unidades China» — que **sin lead pide el nombre
 * del cliente** (decisión de C3).
 */

const INIT_A: ChinaState = {
  id: 'init-a',
  name: 'Pagado',
  color: '#111',
  isInitial: true,
  isFinal: false,
  isActive: true,
  sortOrder: 1,
}
const INIT_B: ChinaState = {
  ...INIT_A,
  id: 'init-b',
  name: 'Reservado',
  sortOrder: 2,
}

function stateOf(over: {
  declared?: number
  created?: number
  initialStates?: ChinaState[]
}): QuoteChinaUnitsState {
  const declared = over.declared ?? 3
  const created = over.created ?? 2
  return {
    loading: false,
    error: null,
    reload: vi.fn(),
    data: {
      declared,
      units: Array.from({ length: created }, (_, i) => ({
        id: `u${i + 1}`,
        stateId: 'init-a',
        ordinal: { position: i + 1, total: declared },
      })),
      initialStates: over.initialStates ?? [INIT_A],
      stateNames: { 'init-a': 'Pagado' },
    },
  }
}

describe('QuoteChinaUnits', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    createChinaUnits.mockReset()
    setChinaQuoteUnits.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(props: {
    state: QuoteChinaUnitsState
    access: QuoteChinaAccess
    hasLead?: boolean
    canCreate?: boolean
  }) {
    act(() => {
      root.render(
        <QuoteChinaUnits
          quoteId="q1"
          hasLead={props.hasLead ?? true}
          canCreate={props.canCreate ?? true}
          access={props.access}
          state={props.state}
          returnTo="/cotizaciones?quote=q1"
        />,
      )
    })
  }

  function type(el: HTMLInputElement | HTMLSelectElement, value: string) {
    act(() => {
      const proto =
        el instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
      el.dispatchEvent(
        new Event(el instanceof HTMLSelectElement ? 'change' : 'input', {
          bubbles: true,
        }),
      )
    })
  }

  const byLabel = (text: string) =>
    Array.from(container.querySelectorAll('label')).find((l) =>
      l.textContent?.includes(text),
    )
  const field = (text: string) =>
    container.querySelector(`#${byLabel(text)?.htmlFor}`) as HTMLInputElement
  const button = (text: string) =>
    Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(text),
    ) as HTMLButtonElement | undefined

  it('quien lee unidades ve «2 de 3» y un enlace a cada una que vuelve a la cotización', () => {
    render({ state: stateOf({}), access: { canRead: true, canWrite: false } })
    expect(
      container.querySelector('[data-testid="china-units-progress"]')
        ?.textContent,
    ).toBe('Unidades China: 2 de 3')
    const links = Array.from(container.querySelectorAll('a'))
    expect(links.map((a) => a.textContent)).toEqual([
      'Unidad 1 de 3',
      'Unidad 2 de 3',
    ])
    expect(links[0]?.getAttribute('href')).toBe(
      '/china/unidades/u1?returnTo=%2Fcotizaciones%3Fquote%3Dq1',
    )
  })

  it('sin la clave de escribir no hay panel', () => {
    render({ state: stateOf({}), access: { canRead: true, canWrite: false } })
    expect(container.querySelector('form')).toBeNull()
    expect(button('Crear unidades')).toBeUndefined()
  })

  it('quien no lee unidades (el asesor) ve sólo lo que cubre la venta, sin el «2 de 3»', () => {
    render({
      state: stateOf({ created: 0 }),
      access: { canRead: false, canWrite: false },
    })
    expect(
      container.querySelector('[data-testid="china-units-coverage"]')
        ?.textContent,
    ).toBe('Esta venta cubre 3 unidades.')
    expect(container.textContent).not.toContain('2 de 3')
    expect(container.querySelector('a')).toBeNull()
  })

  it('con la clave de escribir: la cantidad ya viene puesta en lo que falta', () => {
    render({ state: stateOf({}), access: { canRead: true, canWrite: true } })
    expect(field('Cantidad a crear').value).toBe('1')
    expect(byLabel('Cantidad a crear')?.textContent).toContain('faltan 1')
  })

  it('anota cuántas cubre la venta', async () => {
    setChinaQuoteUnits.mockResolvedValue({ ok: true })
    render({
      state: stateOf({ declared: 1, created: 0 }),
      access: { canRead: true, canWrite: true },
    })
    const n = container.querySelector(
      'input[aria-label="Cantidad de unidades que cubre la venta"]',
    ) as HTMLInputElement
    expect(n.value).toBe('1')
    type(n, '3')
    await act(async () => {
      button('Guardar')?.click()
    })
    expect(setChinaQuoteUnits).toHaveBeenCalledWith('q1', 3)
  })

  it('«Guardar» no se ofrece si la cantidad no cambió', () => {
    render({ state: stateOf({}), access: { canRead: true, canWrite: true } })
    expect(button('Guardar')?.disabled).toBe(true)
  })

  it('con lead no pide el nombre del cliente y crea sin él', async () => {
    createChinaUnits.mockResolvedValue({ ok: true })
    render({
      state: stateOf({ created: 0 }),
      access: { canRead: true, canWrite: true },
      hasLead: true,
    })
    expect(byLabel('Nombre del cliente')).toBeUndefined()
    type(field('Cantidad a crear'), '2')
    await act(async () => {
      button('Crear unidades China')?.click()
    })
    expect(createChinaUnits).toHaveBeenCalledWith({
      quoteId: 'q1',
      count: 2,
      stateId: null,
      clientName: null,
    })
  })

  it('SIN lead pide el nombre del cliente: no deja crear hasta teclearlo y lo manda', async () => {
    createChinaUnits.mockResolvedValue({ ok: true })
    render({
      state: stateOf({ created: 0 }),
      access: { canRead: true, canWrite: true },
      hasLead: false,
    })
    expect(button('Crear unidades China')?.disabled).toBe(true)
    type(field('Nombre del cliente'), '  Ana Pérez  ')
    expect(button('Crear unidades China')?.disabled).toBe(false)
    await act(async () => {
      button('Crear unidades China')?.click()
    })
    expect(createChinaUnits).toHaveBeenCalledWith({
      quoteId: 'q1',
      count: 3,
      stateId: null,
      clientName: 'Ana Pérez',
    })
  })

  it('un nombre en blanco no alcanza', () => {
    render({
      state: stateOf({ created: 0 }),
      access: { canRead: true, canWrite: true },
      hasLead: false,
    })
    type(field('Nombre del cliente'), '    ')
    expect(button('Crear unidades China')?.disabled).toBe(true)
  })

  it('la cantidad no pasa de lo que falta', () => {
    render({ state: stateOf({}), access: { canRead: true, canWrite: true } })
    type(field('Cantidad a crear'), '2')
    expect(button('Crear unidades China')?.disabled).toBe(true)
    type(field('Cantidad a crear'), '1')
    expect(button('Crear unidades China')?.disabled).toBe(false)
  })

  it('con más de una fase inicial activa hay que elegir en cuál entran', async () => {
    createChinaUnits.mockResolvedValue({ ok: true })
    render({
      state: stateOf({ created: 2, initialStates: [INIT_A, INIT_B] }),
      access: { canRead: true, canWrite: true },
    })
    expect(button('Crear unidades China')?.disabled).toBe(true)
    type(field('Fase inicial'), 'init-b')
    await act(async () => {
      button('Crear unidades China')?.click()
    })
    expect(createChinaUnits).toHaveBeenCalledWith({
      quoteId: 'q1',
      count: 1,
      stateId: 'init-b',
      clientName: null,
    })
  })

  it('una venta completa no ofrece crear más', () => {
    render({
      state: stateOf({ created: 3 }),
      access: { canRead: true, canWrite: true },
    })
    expect(button('Crear unidades China')).toBeUndefined()
    // pero sí corregir la cantidad
    expect(
      container.querySelector(
        'input[aria-label="Cantidad de unidades que cubre la venta"]',
      ),
    ).not.toBeNull()
  })

  it('una venta que no puede crear unidades (invalidada, con unidad de Oficina) no ofrece panel', () => {
    render({
      state: stateOf({}),
      access: { canRead: true, canWrite: true },
      canCreate: false,
    })
    expect(container.querySelector('form')).toBeNull()
    expect(container.textContent).toContain('Unidades China: 2 de 3')
  })

  it('un error de lectura se muestra, no se disfraza de «sin unidades»', () => {
    render({
      state: {
        data: null,
        loading: false,
        error: 'No se pudo leer',
        reload: vi.fn(),
      },
      access: { canRead: true, canWrite: true },
    })
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'No se pudo leer',
    )
    expect(container.textContent).not.toContain('Unidades China: 0 de')
  })
})
