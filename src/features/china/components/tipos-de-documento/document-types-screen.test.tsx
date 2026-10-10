// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocumentTypeCatalog } from '../../types'
import { DocumentTypesScreen } from './document-types-screen'

;(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const createDocumentType = vi.fn()
const updateDocumentType = vi.fn()
const setDocumentTypeActive = vi.fn()
const swapDocumentTypeOrder = vi.fn()
const deleteDocumentType = vi.fn()
vi.mock('../../actions/document-type-actions', () => ({
  createDocumentType: (...a: unknown[]) => createDocumentType(...a),
  updateDocumentType: (...a: unknown[]) => updateDocumentType(...a),
  setDocumentTypeActive: (...a: unknown[]) => setDocumentTypeActive(...a),
  swapDocumentTypeOrder: (...a: unknown[]) => swapDocumentTypeOrder(...a),
  deleteDocumentType: (...a: unknown[]) => deleteDocumentType(...a),
}))
const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => refresh() }),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
// La confirmación de borrar: aceptada sin abrir el modal.
vi.mock('@/components/ui/use-confirm', () => ({
  useConfirm: () => ({ confirm: async () => true, dialog: null }),
}))

function entry(
  id: string,
  name: string,
  over: Partial<DocumentTypeCatalog['entries'][number]> = {},
) {
  return {
    id,
    name,
    description: null,
    sortOrder: 10,
    isActive: true,
    ...over,
  }
}

const CATALOG: DocumentTypeCatalog = {
  entries: [
    entry('bl', 'BL', { sortOrder: 10, description: 'Conocimiento' }),
    entry('dui', 'DUI', { sortOrder: 20 }),
    entry('vieja', 'Vieja', { sortOrder: 30, isActive: false }),
  ],
  // El BL lo usan dos filas; el DUI, ninguna.
  referenceCounts: { bl: 2 },
}

describe('DocumentTypesScreen', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.clearAllMocks()
    for (const m of [
      createDocumentType,
      updateDocumentType,
      setDocumentTypeActive,
      swapDocumentTypeOrder,
      deleteDocumentType,
    ]) {
      m.mockResolvedValue({ ok: true })
    }
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(catalog = CATALOG, canWrite = true) {
    act(() => {
      root.render(<DocumentTypesScreen catalog={catalog} canWrite={canWrite} />)
    })
  }

  const text = () => container.textContent ?? ''
  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find(
      (b) =>
        b.textContent?.trim() === label ||
        b.getAttribute('aria-label') === label,
    ) as HTMLButtonElement | undefined

  async function click(el: Element | undefined) {
    expect(el).toBeDefined()
    await act(async () => {
      ;(el as HTMLElement).click()
    })
  }

  it('lista los tipos activos en orden y, aparte, los desactivados', () => {
    render()
    expect(text()).toContain('Tipos de documento de China')
    expect(text()).toContain('Conocimiento')
    expect(text()).toContain('Desactivados')
    expect(text()).toContain('Vieja')
    const items = Array.from(container.querySelectorAll('li')).map(
      (li) => li.textContent ?? '',
    )
    expect(items.findIndex((t) => t.includes('BL'))).toBeLessThan(
      items.findIndex((t) => t.includes('DUI')),
    )
  })

  it('un tipo en uso dice cuántas filas lo usan y no ofrece «Eliminar»; uno libre sí', () => {
    render()
    expect(text()).toContain('En uso: 2 referencias')
    expect(button('Eliminar BL')).toBeUndefined()
    expect(button('Eliminar DUI')).toBeDefined()
  })

  it('sin china.catalog.write es de sólo lectura: nada de crear, editar ni ordenar', () => {
    render(CATALOG, false)
    expect(text()).toContain('BL')
    expect(button('Agregar tipo de documento')).toBeUndefined()
    expect(button('Editar BL')).toBeUndefined()
    expect(button('Bajar BL')).toBeUndefined()
    expect(button('Eliminar DUI')).toBeUndefined()
    expect(text()).not.toContain('En uso')
  })

  it('un catálogo vacío invita a cargar el primero, o explica quién lo carga', () => {
    render({ entries: [], referenceCounts: {} })
    expect(text()).toContain('Todavía no hay ningún tipo cargado')
    expect(text()).toContain('Agregá el primero')
    act(() => root.unmount())
    root = createRoot(container)
    render({ entries: [], referenceCounts: {} }, false)
    expect(text()).toContain('Los carga quien administra')
  })

  it('el orden sólo se mueve entre activos: el primero no sube y el último no baja', () => {
    render()
    expect(button('Subir BL')?.disabled).toBe(true)
    expect(button('Bajar BL')?.disabled).toBe(false)
    expect(button('Bajar DUI')?.disabled).toBe(true)
    // El desactivado no se reordena.
    expect(button('Subir Vieja')).toBeUndefined()
  })

  it('bajar un tipo intercambia su lugar con el vecino activo (la action revalida, sin refresh)', async () => {
    render()
    await click(button('Bajar BL'))
    expect(swapDocumentTypeOrder).toHaveBeenCalledWith('bl', 'dui')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('desactivar y reactivar llaman a la base (la action revalida, sin refresh)', async () => {
    render()
    await click(button('Desactivar DUI'))
    expect(setDocumentTypeActive).toHaveBeenCalledWith('dui', false)
    await click(button('Reactivar Vieja'))
    expect(setDocumentTypeActive).toHaveBeenCalledWith('vieja', true)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('eliminar confirma y llama a la base (la action revalida, sin refresh)', async () => {
    render()
    await click(button('Eliminar DUI'))
    expect(deleteDocumentType).toHaveBeenCalledWith('dui')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('un rechazo de la base (nombre repetido) se muestra junto al formulario, que queda abierto con lo escrito, y la pantalla igual relee', async () => {
    createDocumentType.mockResolvedValue({
      error: 'Ya existe «BL» en los tipos de documento de China.',
    })
    render()
    await click(button('Agregar tipo de documento'))
    const name = container.querySelector(
      'input[aria-label="Nombre"]',
    ) as HTMLInputElement
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set
      set?.call(name, 'bl')
      name.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(button('Crear'))
    expect(createDocumentType).toHaveBeenCalledWith('bl', '')
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Ya existe «BL»',
    )
    expect(container.querySelector('form')).not.toBeNull()
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
