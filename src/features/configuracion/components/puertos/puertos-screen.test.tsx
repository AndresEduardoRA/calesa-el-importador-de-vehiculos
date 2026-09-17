// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Port } from '@/types/database'
import type { PoliticalMapProps } from '@/features/configuracion/components/puertos/political-map'
import { PuertosScreen } from './puertos-screen'

/**
 * Regresión de la causa raíz documentada en el prompt: `puertos-screen.tsx`
 * montaba el mapa (y todo lo demás: buscador, tabla, país activo) sólo
 * dentro de la rama `groups.length > 0`. Con 0 filas en `ports`,
 * `defaultActiveCountry` devuelve `null`, así que sin un fallback el mapa
 * nunca se monta y el botón "Nuevo puerto" arma un modo "placing" sobre un
 * mapa inexistente — el alta del primer puerto era imposible de punta a
 * punta. Este archivo prueba la integración en React; el cálculo puro de
 * país activo/fallback ya está cubierto en `ports-country.test.ts` y
 * `map-geography.test.ts`.
 *
 * El mapa real (`PoliticalMap`) y "Ampliar mapa" (`ExpandMapModal`) importan
 * `maplibre-gl`, que toca `window`/WebGL y no corre bajo jsdom — por eso
 * viven detrás de `PuertosLoader` con `ssr: false` en producción. Acá se
 * mockean por un stub que expone sus props (para verificar que SÍ se montan
 * con un país activo) y un botón que dispara `onPlacePoint`, simulando el
 * clic en el mapa sin necesitar WebGL de verdad.
 */

vi.mock('@/hooks/use-url-state', () => ({
  useUrlState: () => useState<string | null>(null),
}))

const createPort = vi.fn()
vi.mock('@/features/configuracion/actions/port-actions', () => ({
  createPort: (...args: unknown[]) => createPort(...args),
  updatePort: vi.fn(),
  deletePort: vi.fn(),
  togglePortAvailability: vi.fn(),
}))

vi.mock('@/features/configuracion/actions/settings-actions', () => ({
  updatePortsDefaultCountry: vi.fn(() => Promise.resolve({ ok: true })),
}))

vi.mock('@/features/configuracion/actions/ports-default-actions', () => ({
  setPortsDefaultCountry: vi.fn(() => Promise.resolve()),
}))

vi.mock('@/features/configuracion/components/puertos/expand-map-modal', () => ({
  ExpandMapModal: () => null,
}))

// `world.topo.json` se carga por `fetch()`, que no resuelve rutas relativas
// bajo jsdom (no hay servidor) — se mockea para no depender de red y para
// controlar determinísticamente qué país "resuelve" cada test.
vi.mock('@/features/configuracion/lib/world-features', () => ({
  listWorldCountries: () => Promise.resolve([{ cc: 'CN', label: 'China' }]),
  loadWorldCountryFeatures: () => Promise.resolve([]),
}))

let lastMapProps: PoliticalMapProps | null = null
vi.mock('@/features/configuracion/components/puertos/political-map', () => ({
  PoliticalMap: (props: PoliticalMapProps) => {
    lastMapProps = props
    return (
      <button
        type="button"
        data-testid="fake-map-click"
        onClick={() => props.onPlacePoint(-33.45, -70.67)}
      >
        fake map
      </button>
    )
  },
}))

function makePort(overrides: Partial<Port> = {}): Port {
  return {
    id: crypto.randomUUID(),
    name: 'Puerto de prueba',
    code: null,
    country: 'Chile',
    city: null,
    address: null,
    notes: null,
    latitude: -33.45,
    longitude: -70.67,
    area: null,
    color: '#3b82f6',
    is_available: true,
    created_by: 'user-1',
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('PuertosScreen — alta del primer puerto con la tabla vacía', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    lastMapProps = null
    createPort.mockReset()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.clearAllMocks()
  })

  function renderScreen(initialPorts: Port[] = []) {
    act(() => {
      root.render(
        <PuertosScreen
          userId="user-1"
          initialPorts={initialPorts}
          initialCountry={null}
          globalDefaultCountry={null}
          personalDefaultCountry={null}
          canSetGlobalDefault={true}
        />,
      )
    })
  }

  // `Modal` (`@/components/ui/modal`) se monta con `createPortal` sobre
  // `document.body`, fuera de `container` — hay que buscar ahí para
  // encontrar los campos del formulario de alta/edición.
  function findButton(text: string): HTMLButtonElement {
    const button = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.includes(text),
    )
    if (!button) {
      throw new Error(`No se encontró un botón con texto «${text}»`)
    }
    return button as HTMLButtonElement
  }

  // React instala su propio setter sobre `HTMLInputElement.prototype.value`
  // para trackear cambios; asignar `.value` directo pasa por ese setter y
  // deja su tracker "de acuerdo" con el nuevo valor, así que el evento
  // `input` nativo que se dispara después no encuentra ninguna diferencia y
  // React nunca llama a `onChange` — el campo se ve bien en el DOM pero el
  // estado controlado (`fName`, acá) se queda vacío. Hay que pasar por el
  // setter nativo (no instrumentado) para que el tracker sí note el cambio.
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )!.set!

  function typeInto(input: HTMLInputElement, value: string) {
    nativeInputValueSetter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }

  it('con 0 puertos, el mapa igual se monta con un país activo de la lista cerrada', () => {
    renderScreen([])

    // Es la causa raíz del prompt: antes de este fix, con `groups.length ===
    // 0` el mapa no se montaba en absoluto (rama `else` inalcanzable).
    expect(lastMapProps).not.toBeNull()
    expect(lastMapProps?.countryGeo).not.toBeNull()
    expect(
      container.querySelector('[data-testid="fake-map-click"]'),
    ).not.toBeNull()
  })

  it('con 0 puertos, un admin completa el alta del primer puerto de punta a punta', async () => {
    createPort.mockResolvedValue({ ok: true })
    renderScreen([])

    // "Nuevo puerto" arma el modo "placing" — el clic en el mapa recién
    // coloca el punto (mismo flujo que con puertos existentes).
    await act(async () => {
      findButton('Nuevo puerto').click()
    })
    expect(lastMapProps?.mode).toBe('placing')

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="fake-map-click"]')!
        .click()
    })

    const nameInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Ej. Puerto de Iquique"]',
    )
    expect(nameInput).not.toBeNull()

    await act(async () => {
      typeInto(nameInput!, 'Puerto de San Antonio')
    })

    await act(async () => {
      findButton('Crear puerto').click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(createPort).toHaveBeenCalledTimes(1)
    const payload = createPort.mock.calls[0]?.[0]
    expect(payload).toMatchObject({
      name: 'Puerto de San Antonio',
      latitude: -33.45,
      longitude: -70.67,
    })
    // El país se prellena con el fallback de la lista cerrada (el mismo que
    // se usó para centrar el mapa), no queda en blanco.
    expect(payload.country).toBe(lastMapProps?.countryGeo?.label)

    // La pantalla sigue funcionando igual que con puertos reales: el puerto
    // recién creado aparece en la tabla.
    expect(container.textContent).toContain('Puerto de San Antonio')
  })

  it('cancelar el alta en modo "placing" no deja el mapa inaccesible', async () => {
    renderScreen([])

    await act(async () => {
      findButton('Nuevo puerto').click()
    })
    expect(lastMapProps?.mode).toBe('placing')

    await act(async () => {
      findButton('Cancelar').click()
    })

    expect(lastMapProps?.mode).toBe('view')
    // El botón "Nuevo puerto" vuelve a estar disponible — no quedó atascado
    // en modo colocación.
    expect(() => findButton('Nuevo puerto')).not.toThrow()
  })

  it('con puertos ya cargados, sigue armando la pestaña "Sin país" sin romper', () => {
    renderScreen([makePort({ country: null })])

    expect(container.textContent).toContain('Sin país')
    expect(lastMapProps?.countryGeo).toBeNull()
  })

  it('crear un segundo puerto en otro país cambia de pestaña sin romper la primera', async () => {
    createPort.mockResolvedValue({ ok: true })
    renderScreen([makePort({ country: 'Chile', name: 'Puerto de Iquique' })])

    await act(async () => {
      findButton('Nuevo puerto').click()
    })
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="fake-map-click"]')!
        .click()
    })

    const nameInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Ej. Puerto de Iquique"]',
    )
    const countryInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Chile"]',
    )
    await act(async () => {
      typeInto(nameInput!, 'Puerto de Houston')
      typeInto(countryInput!, 'Estados Unidos')
    })

    await act(async () => {
      findButton('Crear puerto').click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(createPort).toHaveBeenCalledTimes(1)
    // Cambió a la pestaña del país recién creado…
    expect(container.textContent).toContain('Puerto de Houston')
    // …sin perder el puerto que ya existía en la otra.
    expect(container.textContent).toContain('Chile')
  })
})

/**
 * Objetivo de este prompt: el país deja de ser una lista cerrada — sale del
 * punto clicado (point-in-polygon contra `world.topo.json`, resuelto por
 * `PoliticalMap`) y hay un selector para llegar a un país sin puertos
 * todavía. `PoliticalMap` está mockeado (ver arriba): expone
 * `onPointCountryResolved` en `lastMapProps` para simular que la resolución
 * real ya volvió, sin depender de `world.topo.json`/maplibre de verdad.
 */
describe('PuertosScreen — país gobernado por el punto y navegación a un país nuevo', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    lastMapProps = null
    createPort.mockReset()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.clearAllMocks()
  })

  function renderScreen(initialPorts: Port[] = []) {
    act(() => {
      root.render(
        <PuertosScreen
          userId="user-1"
          initialPorts={initialPorts}
          initialCountry={null}
          globalDefaultCountry={null}
          personalDefaultCountry={null}
          canSetGlobalDefault={true}
        />,
      )
    })
  }

  function findButton(text: string): HTMLButtonElement {
    const button = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.includes(text),
    )
    if (!button) {
      throw new Error(`No se encontró un botón con texto «${text}»`)
    }
    return button as HTMLButtonElement
  }

  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )!.set!

  function typeInto(input: HTMLInputElement, value: string) {
    nativeInputValueSetter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const nativeSelectValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value',
  )!.set!

  function selectOption(select: HTMLSelectElement, value: string) {
    nativeSelectValueSetter.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }

  it('el país resuelto por el clic llena el campo del alta', async () => {
    renderScreen([])

    await act(async () => {
      findButton('Nuevo puerto').click()
    })
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="fake-map-click"]')!
        .click()
    })

    const countryInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Chile"]',
    )!

    await act(async () => {
      lastMapProps?.onPointCountryResolved?.({ cc: 'CN', label: 'China' })
    })

    expect(countryInput.value).toBe('China')
  })

  it('un país escrito a mano no se pisa si la resolución llega después', async () => {
    renderScreen([])

    await act(async () => {
      findButton('Nuevo puerto').click()
    })
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="fake-map-click"]')!
        .click()
    })

    const countryInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Chile"]',
    )!
    await act(async () => {
      typeInto(countryInput, 'Bolivia')
    })

    // La resolución "llega" después de que el usuario ya escribió a mano —
    // no debe pisarlo (`fCountryDirtyRef`).
    await act(async () => {
      lastMapProps?.onPointCountryResolved?.({ cc: 'CN', label: 'China' })
    })

    expect(countryInput.value).toBe('Bolivia')
  })

  it('un clic sin país resuelto (mar abierto) deja el campo en blanco, editable', async () => {
    renderScreen([])

    await act(async () => {
      findButton('Nuevo puerto').click()
    })
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="fake-map-click"]')!
        .click()
    })

    const countryInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Chile"]',
    )!
    expect(countryInput.value).toBe('Chile') // sembrado por la pestaña activa

    await act(async () => {
      lastMapProps?.onPointCountryResolved?.(null)
    })

    expect(countryInput.value).toBe('')
  })

  it('el selector de país navega a un país sin puertos y le arma su pestaña vacía', async () => {
    renderScreen([makePort({ country: 'Chile', name: 'Puerto de Iquique' })])

    // `listWorldCountries` (mockeada) resuelve async — deja que el efecto
    // que puebla el selector termine antes de buscarlo.
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    const findTab = (text: string) =>
      Array.from(container.querySelectorAll('[role="tab"]')).find((t) =>
        t.textContent?.includes(text),
      )

    expect(findTab('China')).toBeUndefined()

    const picker = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Ver otro país"]',
    )
    expect(picker).not.toBeNull()

    await act(async () => {
      selectOption(picker!, 'China')
    })

    expect(findTab('China')).not.toBeUndefined()
    expect(lastMapProps?.countryGeo?.cc).toBe('CN')
    // El puerto que ya existía en Chile sigue ahí, sin romperse.
    expect(findTab('Chile')).not.toBeUndefined()
  })
})
