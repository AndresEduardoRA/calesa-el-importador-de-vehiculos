// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const createPartProject = vi.fn(
  async (_input: unknown) =>
    ({ ok: true, id: 'proj-1' }) as {
      ok?: boolean
      id?: string
      error?: string
    },
)
const refresh = vi.fn()

vi.mock('../../actions/project-actions', () => ({
  createPartProject: (input: unknown) => createPartProject(input),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
// Los selectores buscan por server actions: se reemplazan por botones que "eligen".
vi.mock('@/features/china/components/pick', () => ({
  ChinaUnitCombobox: ({
    value,
    onChange,
  }: {
    value: { id: string; label: string; clientName: string } | null
    onChange: (
      v: { id: string; label: string; clientName: string } | null,
    ) => void
  }) => (
    <button
      type="button"
      data-testid="unit-combobox"
      onClick={() =>
        onChange({
          id: 'unit-9',
          label: 'Changan CS55 2025 · Unidad 2 de 3',
          clientName: 'Ana Pérez',
        })
      }
    >
      {value ? value.label : 'Elegir unidad…'}
    </button>
  ),
}))
vi.mock('@/features/vehiculos/components/subs/vehicle-combobox', () => ({
  VehicleCombobox: () => <div data-testid="vehicle-combobox" />,
}))
vi.mock('@/features/leads/components/lead-combobox', () => ({
  LeadCombobox: () => <div data-testid="lead-combobox" />,
}))

import { NewProjectModal } from './new-project-modal'

/**
 * C6 (docs/flujos-por-origen.md §3.1): el alta de un proyecto ofrece «Unidad China» sólo si quien lo
 * crea también ve las unidades, y manda `chinaUnitId` en vez de `vehicleId`. Sin esa opción es el
 * alta de siempre (vehículo del inventario o externo).
 */

describe('NewProjectModal — Unidad China', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    createPartProject.mockClear()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    document.body.innerHTML = ''
  })

  function render(props: {
    canLinkChinaUnit?: boolean
    initialChinaUnit?: { id: string; label: string; clientName: string } | null
  }) {
    act(() => {
      root.render(
        <NewProjectModal
          open
          onClose={vi.fn()}
          {...(props.canLinkChinaUnit != null
            ? { canLinkChinaUnit: props.canLinkChinaUnit }
            : {})}
          {...(props.initialChinaUnit !== undefined
            ? { initialChinaUnit: props.initialChinaUnit }
            : {})}
        />,
      )
    })
  }

  const radio = (name: string) =>
    Array.from(
      document.body.querySelectorAll<HTMLElement>('[role="radio"]'),
    ).find((r) => r.textContent?.trim() === name)

  function type(el: HTMLInputElement, value: string) {
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set?.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  it('sin permiso para vincular unidades NO ofrece «Unidad China» (el alta de siempre: inventario y externo)', () => {
    render({})
    expect(radio('Del inventario')).toBeDefined()
    expect(radio('Vehículo externo')).toBeDefined()
    expect(radio('Unidad China')).toBeUndefined()
  })

  it('con permiso la ofrece, en el medio, y al elegirla cambia el selector del vehículo por el de la unidad', () => {
    render({ canLinkChinaUnit: true })
    const options = Array.from(
      document.body.querySelectorAll('[role="radio"]'),
    ).map((r) => r.textContent?.trim())
    expect(options).toEqual([
      'Del inventario',
      'Unidad China',
      'Vehículo externo',
    ])
    expect(
      document.body.querySelector('[data-testid="vehicle-combobox"]'),
    ).not.toBeNull()
    act(() => radio('Unidad China')?.click())
    expect(
      document.body.querySelector('[data-testid="unit-combobox"]'),
    ).not.toBeNull()
    expect(
      document.body.querySelector('[data-testid="vehicle-combobox"]'),
    ).toBeNull()
  })

  it('elegir una unidad rellena el nombre del cliente si estaba vacío, y no pisa lo ya escrito', () => {
    render({ canLinkChinaUnit: true })
    act(() => radio('Unidad China')?.click())
    const name = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Nombre del cliente"]',
    )!
    act(() =>
      document.body
        .querySelector<HTMLButtonElement>('[data-testid="unit-combobox"]')
        ?.click(),
    )
    expect(name.value).toBe('Ana Pérez')

    // Con un nombre ya escrito, no se pisa.
    act(() => root.unmount())
    root = createRoot(host)
    render({ canLinkChinaUnit: true })
    act(() => radio('Unidad China')?.click())
    const name2 = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Nombre del cliente"]',
    )!
    type(name2, 'Otra persona')
    act(() =>
      document.body
        .querySelector<HTMLButtonElement>('[data-testid="unit-combobox"]')
        ?.click(),
    )
    expect(name2.value).toBe('Otra persona')
  })

  it('crea el proyecto con chinaUnitId y sin vehículo ni etiqueta externa', async () => {
    render({ canLinkChinaUnit: true })
    act(() => radio('Unidad China')?.click())
    act(() =>
      document.body
        .querySelector<HTMLButtonElement>('[data-testid="unit-combobox"]')
        ?.click(),
    )
    const submit = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Crear proyecto'),
    )!
    expect(submit.disabled).toBe(false)
    await act(async () => {
      submit.click()
    })
    expect(createPartProject).toHaveBeenCalledTimes(1)
    expect(createPartProject.mock.calls[0]?.[0]).toMatchObject({
      vehicleId: null,
      chinaUnitId: 'unit-9',
      externalLabel: '',
      externalVin: '',
      clientName: 'Ana Pérez',
    })
  })

  it('sin unidad elegida no se puede crear', () => {
    render({ canLinkChinaUnit: true })
    act(() => radio('Unidad China')?.click())
    type(
      document.body.querySelector<HTMLInputElement>(
        'input[aria-label="Nombre del cliente"]',
      )!,
      'Ana',
    )
    const submit = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Crear proyecto'),
    )!
    expect(submit.disabled).toBe(true)
  })

  it('con una unidad ya elegida (la tarjeta de su ficha) arranca en «Unidad China», con el cliente puesto, y la ofrece aunque no se pida', () => {
    render({
      initialChinaUnit: {
        id: 'unit-1',
        label: 'BYD Han 2025',
        clientName: 'Luis',
      },
    })
    expect(radio('Unidad China')?.getAttribute('aria-checked')).toBe('true')
    expect(
      document.body.querySelector<HTMLInputElement>(
        'input[aria-label="Nombre del cliente"]',
      )?.value,
    ).toBe('Luis')
    expect(document.body.textContent).toContain('BYD Han 2025')
  })

  it('el alta de un vehículo externo no manda chinaUnitId', async () => {
    render({ canLinkChinaUnit: true })
    act(() => radio('Vehículo externo')?.click())
    type(
      document.body.querySelector<HTMLInputElement>(
        'input[aria-label="Etiqueta del vehículo"]',
      )!,
      'Hilux 2019',
    )
    type(
      document.body.querySelector<HTMLInputElement>(
        'input[aria-label="Nombre del cliente"]',
      )!,
      'Ana',
    )
    const submit = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Crear proyecto'),
    )!
    await act(async () => {
      submit.click()
    })
    expect(createPartProject.mock.calls[0]?.[0]).toMatchObject({
      vehicleId: null,
      chinaUnitId: null,
      externalLabel: 'Hilux 2019',
    })
  })
})
