// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { partsCatalogDef } from '../../lib/parts-catalogs'
import type { PartsCatalogData, PartsCatalogEntry } from '../../types'
import { CatalogCard } from './catalog-card'

function entry(
  id: string,
  name: string,
  sortOrder: number,
  isActive = true,
  description: string | null = null,
): PartsCatalogEntry {
  return { id, name, description, sortOrder, isActive }
}

const DEF = partsCatalogDef('conditions')

describe('CatalogCard', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render({
    entries = [] as PartsCatalogEntry[],
    referenceCounts = {} as Record<string, number>,
    canWrite = true,
    error = null as string | null,
    onCreate = vi.fn(async () => true),
  } = {}) {
    const data: PartsCatalogData = {
      key: 'conditions',
      entries,
      referenceCounts,
    }
    const handlers = {
      onCreate,
      onUpdate: vi.fn(async () => true),
      onSetActive: vi.fn(),
      onMove: vi.fn(),
      onDelete: vi.fn(),
    }
    act(() => {
      root.render(
        <CatalogCard
          def={DEF}
          data={data}
          canWrite={canWrite}
          busy={false}
          error={error}
          {...handlers}
        />,
      )
    })
    return handlers
  }

  const byLabel = (label: string) =>
    container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)

  const buttonWithText = (text: string) =>
    [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(text),
    )

  function type(input: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  it('solo lectura: muestra activos y desactivados sin ningún control', () => {
    render({
      canWrite: false,
      entries: [
        entry('a', 'Nuevo original', 10, true, 'De fábrica'),
        entry('b', 'Reacondicionado', 20, false),
      ],
    })
    expect(container.textContent).toContain('Nuevo original')
    expect(container.textContent).toContain('De fábrica')
    expect(container.textContent).toContain('Desactivados')
    expect(container.textContent).toContain('Reacondicionado')
    expect(container.querySelectorAll('button')).toHaveLength(0)
    expect(container.textContent).not.toContain('Agregar')
  })

  it('catálogo vacío: lo dice distinto a quien puede cargar que a quien solo lee', () => {
    render({ canWrite: true })
    expect(container.textContent).toContain('Agregá el primero')
    act(() => root.unmount())
    root = createRoot(container)
    render({ canWrite: false })
    expect(container.textContent).toContain('quien administra los catálogos')
  })

  it('con permiso: «Eliminar» solo aparece donde nada referencia el valor', () => {
    render({
      entries: [entry('a', 'Usado', 10), entry('b', 'Nuevo', 20)],
      referenceCounts: { a: 3 },
    })
    expect(byLabel('Eliminar Usado')).toBeNull()
    expect(byLabel('Eliminar Nuevo')).not.toBeNull()
    expect(container.textContent).toContain('En uso: 3 referencias')
    // Desactivar sigue ofrecido aunque esté en uso.
    expect(byLabel('Desactivar Usado')).not.toBeNull()
  })

  it('subir/bajar solo entre activos y deshabilitado en los bordes', () => {
    const { onMove } = render({
      entries: [
        entry('a', 'Uno', 10),
        entry('b', 'Dos', 20),
        entry('z', 'Viejo', 5, false),
      ],
    })
    expect(byLabel('Subir Uno')!.disabled).toBe(true)
    expect(byLabel('Bajar Uno')!.disabled).toBe(false)
    expect(byLabel('Bajar Dos')!.disabled).toBe(true)
    // Un desactivado no se reordena.
    expect(byLabel('Subir Viejo')).toBeNull()
    expect(byLabel('Reactivar Viejo')).not.toBeNull()

    act(() => byLabel('Bajar Uno')!.click())
    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a' }),
      'b',
    )
  })

  it('alta: manda nombre y descripción; si la base rechaza, el formulario queda abierto con lo escrito', async () => {
    const onCreate = vi.fn(async () => false)
    render({
      onCreate,
      error: 'Ya existe «Usado» en Condiciones del repuesto.',
    })

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Ya existe «Usado»',
    )

    act(() => buttonWithText('Agregar condición')!.click())
    const [nameInput, descInput] = container.querySelectorAll('input')
    type(nameInput!, '  Usado ')
    type(descInput!, 'de segunda mano')
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(onCreate).toHaveBeenCalledWith('  Usado ', 'de segunda mano')
    // Rechazado: sigue abierto y conserva lo escrito.
    expect(container.querySelector('form')).not.toBeNull()
    expect(container.querySelector('input')!.value).toBe('  Usado ')
  })

  it('alta: con nombre vacío no manda nada', async () => {
    const onCreate = vi.fn(async () => true)
    render({ onCreate })
    act(() => buttonWithText('Agregar condición')!.click())
    const submit = [...container.querySelectorAll('button')].find(
      (b) => b.type === 'submit',
    )!
    expect(submit.disabled).toBe(true)
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(onCreate).not.toHaveBeenCalled()
  })
})
