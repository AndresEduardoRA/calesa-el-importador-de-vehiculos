import { describe, expect, it } from 'vitest'
import {
  computeReadingMinutes,
  validateWebArticleInput,
  type WebArticleInput,
} from './web-articles-validation'

function input(overrides: Partial<WebArticleInput> = {}): WebArticleInput {
  return {
    title: 'Cómo importar un vehículo desde Estados Unidos',
    bodyMd:
      'Un cuerpo de guía con suficiente contenido para pasar la validación.',
    category: 'guia',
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

  it('rechaza el cuerpo en blanco', () => {
    const result = validateWebArticleInput(input({ bodyMd: '' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('El cuerpo no puede quedar vacío')
    }
  })

  it('rechaza el cuerpo con solo espacios', () => {
    const result = validateWebArticleInput(input({ bodyMd: '   ' }))
    expect(result.ok).toBe(false)
  })

  it('rechaza una categoría ajena a web_articles_category_chk', () => {
    const result = validateWebArticleInput(input({ category: 'inventada' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain(
        'La categoría no es una de las permitidas',
      )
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
        bodyMd: '  Cuerpo con espacios  ',
        excerpt: '  bajada  ',
        seoTitle: '  título seo  ',
        seoDescription: '  descripción seo  ',
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.title).toBe('Título con espacios')
      expect(result.data.body_md).toBe('Cuerpo con espacios')
      expect(result.data.excerpt).toBe('bajada')
      expect(result.data.seo_title).toBe('título seo')
      expect(result.data.seo_description).toBe('descripción seo')
    }
  })

  it('calcula reading_minutes a partir del cuerpo, sin que se tipee', () => {
    const result = validateWebArticleInput(
      input({ bodyMd: Array(400).fill('palabra').join(' ') }),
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
