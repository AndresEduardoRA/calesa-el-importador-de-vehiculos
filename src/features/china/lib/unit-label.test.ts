import { describe, expect, it } from 'vitest'
import { unitLabel } from './unit-label'

describe('unitLabel', () => {
  it('una venta de varias unidades rotula cada una con su lugar', () => {
    expect(unitLabel('Changan CS55 2025', { position: 2, total: 3 })).toBe(
      'Changan CS55 2025 · Unidad 2 de 3',
    )
  })

  it('una venta de una sola unidad, o una unidad sin venta, es el modelo a secas', () => {
    expect(unitLabel('Changan CS55 2025', { position: 1, total: 1 })).toBe(
      'Changan CS55 2025',
    )
    expect(unitLabel('Changan CS55 2025', null)).toBe('Changan CS55 2025')
    expect(unitLabel('Changan CS55 2025', undefined)).toBe('Changan CS55 2025')
  })
})
