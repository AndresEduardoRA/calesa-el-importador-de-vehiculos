import { describe, expect, it } from 'vitest'
import {
  computeReadingMinutes,
  countWords,
  validateWebArticleInput,
  type WebArticleInput,
} from './web-articles-validation'

const GUIA_CATEGORY_ID = '11111111-1111-1111-1111-111111111111'

function input(overrides: Partial<WebArticleInput> = {}): WebArticleInput {
  return {
    title: 'Cómo importar un vehículo desde Estados Unidos',
    bodyHtml:
      '<p>Un cuerpo de guía con suficiente contenido para pasar la validación.</p>',
    bodyText:
      'Un cuerpo de guía con suficiente contenido para pasar la validación.',
    categoryId: GUIA_CATEGORY_ID,
    excerpt: '',
    seoTitle: '',
    seoDescription: '',
    ...overrides,
  }
}

describe('validateWebArticleInput', () => {
  it('rechaza el título en blanco', () => {
    const result = validateWebArticleInput(input({ title: '' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('El título no puede quedar vacío')
    }
  })

  it('rechaza el título con solo espacios', () => {
    const result = validateWebArticleInput(input({ title: '   ' }))
    expect(result.ok).toBe(false)
  })

  it('rechaza el cuerpo cuyo texto plano quedó vacío', () => {
    const result = validateWebArticleInput(input({ bodyText: '' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('El cuerpo no puede quedar vacío')
    }
  })

  it('rechaza el cuerpo con solo espacios en el texto plano', () => {
    const result = validateWebArticleInput(input({ bodyText: '   ' }))
    expect(result.ok).toBe(false)
  })

  it('el documento vacío de Tiptap (<p></p>) no pasa: bodyHtml no está vacío pero bodyText sí', () => {
    const result = validateWebArticleInput(
      input({ bodyHtml: '<p></p>', bodyText: '' }),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('El cuerpo no puede quedar vacío')
    }
  })

  it('rechaza una categoría vacía', () => {
    const result = validateWebArticleInput(input({ categoryId: '' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('La categoría es obligatoria')
    }
  })

  it('normaliza excerpt/seo_title/seo_description vacíos a null', () => {
    const result = validateWebArticleInput(
      input({ excerpt: '   ', seoTitle: '', seoDescription: '  ' }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.excerpt).toBeNull()
      expect(result.data.seo_title).toBeNull()
      expect(result.data.seo_description).toBeNull()
    }
  })

  it('recorta título y cuerpo, y conserva excerpt/seo con contenido', () => {
    const result = validateWebArticleInput(
      input({
        title: '  Título con espacios  ',
        bodyHtml: '  <p>Cuerpo con espacios</p>  ',
        bodyText: '  Cuerpo con espacios  ',
        excerpt: '  bajada  ',
        seoTitle: '  título seo  ',
        seoDescription: '  descripción seo  ',
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.title).toBe('Título con espacios')
      expect(result.data.body_html).toBe('<p>Cuerpo con espacios</p>')
      expect(result.data.excerpt).toBe('bajada')
      expect(result.data.seo_title).toBe('título seo')
      expect(result.data.seo_description).toBe('descripción seo')
    }
  })

  it('conserva el category_id elegido', () => {
    const result = validateWebArticleInput(input())
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.category_id).toBe(GUIA_CATEGORY_ID)
    }
  })

  it('calcula reading_minutes a partir del TEXTO, sin que se tipee', () => {
    const result = validateWebArticleInput(
      input({ bodyText: Array(400).fill('palabra').join(' ') }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.reading_minutes).toBe(2)
    }
  })
})

describe('computeReadingMinutes', () => {
  it('redondea siempre hacia arriba, con un mínimo de 1 minuto', () => {
    expect(computeReadingMinutes('')).toBe(1)
    expect(computeReadingMinutes('una palabra')).toBe(1)
  })

  it('usa 200 palabras por minuto', () => {
    expect(computeReadingMinutes(Array(199).fill('x').join(' '))).toBe(1)
    expect(computeReadingMinutes(Array(200).fill('x').join(' '))).toBe(1)
    expect(computeReadingMinutes(Array(201).fill('x').join(' '))).toBe(2)
    expect(computeReadingMinutes(Array(400).fill('x').join(' '))).toBe(2)
  })
})

describe('countWords', () => {
  it('vacío o solo espacios da 0', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('   ')).toBe(0)
  })

  it('colapsa espacios repetidos', () => {
    expect(countWords('una   palabra')).toBe(2)
  })

  it('cuenta bloques separados por salto de línea doble, como devuelve editor.getText()', () => {
    expect(
      countWords('Primer párrafo.\n\nSegundo párrafo con más palabras.'),
    ).toBe(7)
  })
})
