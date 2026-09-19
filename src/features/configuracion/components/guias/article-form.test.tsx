// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WebArticle } from '@/types/database'
import { ArticleForm } from './article-form'

/**
 * `ArticleBodyEditor` es ProseMirror real (Tiptap): no corre en jsdom. Lo
 * stubeamos para poder montar `ArticleForm` completo y probar el problema
 * real, que no es específico de Tiptap — es que TODO el estado del
 * formulario (`title`, `bodyHtml`, etc.) se siembra una sola vez desde
 * `article` vía `useState(article?.x ?? …)`. El `<input>` de título alcanza
 * para probarlo sin pelear con las APIs de Selection/Range que ProseMirror
 * necesita y jsdom no implementa.
 */
vi.mock('./article-body-editor', () => ({
  ArticleBodyEditor: ({ value }: { value: string }) => (
    <div data-testid="body-editor">{value}</div>
  ),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))

/**
 * El campo Título hoy es un `<input>`, pero el rediseño del editor lo va a
 * convertir en un `<textarea>` que crece solo. `container.querySelector('input')`
 * se rompería ese día (y antes: el primer `<input>` del DOM pasaría a ser el
 * de tipo `file` de la portada). Se ubica por su rol de campo de texto
 * (`input` o `textarea`, los dos exponen el rol implícito `textbox`) y su
 * nombre accesible — el texto del `<label>` que `Field` renderiza junto a
 * él —, no por posición en el árbol.
 */
function titleControl(
  container: HTMLElement,
): HTMLInputElement | HTMLTextAreaElement {
  const label = Array.from(container.querySelectorAll('label')).find(
    (el) => el.textContent?.trim() === 'Título',
  )
  const control = label?.nextElementSibling
  if (
    !(control instanceof HTMLInputElement) &&
    !(control instanceof HTMLTextAreaElement)
  ) {
    throw new Error('No se encontró el campo "Título" (input o textarea)')
  }
  return control
}

function article(overrides: Partial<WebArticle> = {}): WebArticle {
  return {
    id: 'a',
    slug: 'guia-a',
    title: 'Guía A',
    body_html: '<p>Cuerpo de A</p>',
    category_id: 'cat-1',
    cover_url: null,
    excerpt: null,
    is_published: false,
    published_at: null,
    reading_minutes: null,
    seo_description: null,
    seo_title: null,
    sort_order: 0,
    author_id: null,
    created_by: null,
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

const baseProps = {
  authorOptions: [],
  authorsById: {},
  categoryOptions: [{ id: 'cat-1', slug: 'guia', label: 'Guía' }],
  categoriesById: { 'cat-1': { id: 'cat-1', slug: 'guia', label: 'Guía' } },
  returnTo: null,
}

describe('ArticleForm — cambiar de guía no debe arrastrar el estado de la anterior', () => {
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

  it('al re-renderizar con una guía distinta, el título y el cuerpo se resetean a los de la guía nueva', async () => {
    const guiaA = article({
      id: 'a',
      title: 'Guía A',
      body_html: '<p>Cuerpo de A</p>',
    })
    const guiaB = article({
      id: 'b',
      title: 'Guía B',
      body_html: '<p>Cuerpo de B</p>',
    })

    await act(async () => {
      root.render(<ArticleForm article={guiaA} {...baseProps} />)
      // `ArticleBodyEditor` llega vía `next/dynamic` (import asíncrono):
      // deja que su promesa resuelva antes de leer el DOM.
      await Promise.resolve()
    })
    expect(titleControl(container).value).toBe('Guía A')
    expect(
      container.querySelector('[data-testid="body-editor"]')?.textContent,
    ).toBe('<p>Cuerpo de A</p>')

    // Misma posición en el árbol, sin desmontar explícitamente — exactamente
    // lo que pasaría si algo (una versión distinta de Next, una ruta
    // intermedia distinta) reutilizara la instancia en vez de desmontarla.
    await act(async () => {
      root.render(<ArticleForm article={guiaB} {...baseProps} />)
      await Promise.resolve()
    })

    expect(titleControl(container).value).toBe('Guía B')
    expect(
      container.querySelector('[data-testid="body-editor"]')?.textContent,
    ).toBe('<p>Cuerpo de B</p>')
  })

  it('pasar de alta (article=null) a edición no arrastra un título tipeado en el alta', async () => {
    await act(async () => {
      root.render(<ArticleForm article={null} {...baseProps} />)
      await Promise.resolve()
    })
    const titleInput = titleControl(container)
    act(() => {
      titleInput.value = 'Borrador sin guardar'
      titleInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(titleControl(container).value).toBe('Borrador sin guardar')

    const guiaB = article({
      id: 'b',
      title: 'Guía B',
      body_html: '<p>Cuerpo de B</p>',
    })
    await act(async () => {
      root.render(<ArticleForm article={guiaB} {...baseProps} />)
      await Promise.resolve()
    })

    expect(titleControl(container).value).toBe('Guía B')
  })
})
