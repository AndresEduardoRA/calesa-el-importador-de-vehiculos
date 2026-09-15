import { describe, expect, it } from 'vitest'
import {
  findDuplicateCategoryLabel,
  validateCategoryLabel,
  validateCategorySlugFormat,
} from './web-article-categories-validation'

describe('validateCategorySlugFormat', () => {
  it('rechaza el slug vacío', () => {
    expect(validateCategorySlugFormat('').ok).toBe(false)
  })

  it('rechaza mayúsculas', () => {
    expect(validateCategorySlugFormat('Proceso').ok).toBe(false)
  })

  it('rechaza guion al inicio o al final', () => {
    expect(validateCategorySlugFormat('-proceso').ok).toBe(false)
    expect(validateCategorySlugFormat('proceso-').ok).toBe(false)
  })

  it('no reserva ningún slug (a diferencia de las guías)', () => {
    expect(validateCategorySlugFormat('sin-guias-publicadas').ok).toBe(true)
  })

  it('acepta un slug bien formado', () => {
    expect(validateCategorySlugFormat('post-venta').ok).toBe(true)
  })
})

describe('validateCategoryLabel', () => {
  it('rechaza vacío o solo espacios', () => {
    expect(validateCategoryLabel('')).not.toBeNull()
    expect(validateCategoryLabel('   ')).not.toBeNull()
  })

  it('acepta una etiqueta con contenido', () => {
    expect(validateCategoryLabel('Costos')).toBeNull()
  })
})

describe('findDuplicateCategoryLabel', () => {
  const existing = [
    { id: 'a', label: 'Guía' },
    { id: 'b', label: 'Costos' },
  ]

  it('encuentra una coincidencia sin distinguir mayúsculas ni espacios', () => {
    expect(findDuplicateCategoryLabel(existing, '  costos  ', null)).toEqual(
      existing[1],
    )
  })

  it('no cuenta a la propia fila como duplicado al editar', () => {
    expect(findDuplicateCategoryLabel(existing, 'Costos', 'b')).toBeNull()
  })

  it('no encuentra nada si la etiqueta es nueva', () => {
    expect(findDuplicateCategoryLabel(existing, 'Legal', null)).toBeNull()
  })
})
