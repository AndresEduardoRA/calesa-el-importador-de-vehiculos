import { describe, expect, it } from 'vitest'
import { validateWebFaqInput, type WebFaqInput } from './web-faqs-validation'

function input(overrides: Partial<WebFaqInput> = {}): WebFaqInput {
  return {
    question: '¿Cuánto demora la importación?',
    answer: 'Entre 45 y 70 días desde que se confirma la compra.',
    category: 'general',
    ...overrides,
  }
}

describe('validateWebFaqInput', () => {
  it('rechaza la pregunta en blanco', () => {
    const result = validateWebFaqInput(input({ question: '' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('La pregunta no puede quedar vacía')
    }
  })

  it('rechaza la pregunta con solo espacios', () => {
    const result = validateWebFaqInput(input({ question: '   ' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('La pregunta no puede quedar vacía')
    }
  })

  it('rechaza la respuesta en blanco', () => {
    const result = validateWebFaqInput(input({ answer: '' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('La respuesta no puede quedar vacía')
    }
  })

  it('rechaza la respuesta con solo espacios', () => {
    const result = validateWebFaqInput(input({ answer: '   ' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('La respuesta no puede quedar vacía')
    }
  })

  it('rechaza una categoría ajena a web_faqs_category_chk', () => {
    const result = validateWebFaqInput(input({ category: 'inventada' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain(
        'La categoría no es una de las permitidas',
      )
    }
  })

  it('acepta un caso válido y recorta espacios de más', () => {
    const result = validateWebFaqInput(
      input({
        question: '  ¿Hay garantía?  ',
        answer: '  Sí, revisá el detalle.  ',
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data).toEqual({
        question: '¿Hay garantía?',
        answer: 'Sí, revisá el detalle.',
        category: 'general',
      })
    }
  })
})
