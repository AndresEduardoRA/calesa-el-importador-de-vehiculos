import { describe, expect, it } from 'vitest'
import { shouldClearStaleDetailId } from '@/features/catalogo/lib/china-detail-reconcile'

describe('shouldClearStaleDetailId', () => {
  it('no limpia mientras el primer fetch todavía no llegó (id válido en la URL al primer paint)', () => {
    expect(
      shouldClearStaleDetailId({
        detailId: 'v1',
        found: false,
        loaded: false,
        error: false,
      }),
    ).toBe(false)
  })

  it('limpia una vez cargado si el id no existe', () => {
    expect(
      shouldClearStaleDetailId({
        detailId: 'v1',
        found: false,
        loaded: true,
        error: false,
      }),
    ).toBe(true)
  })

  it('limpia una vez cargado si el id es válido pero el filtro activo lo deja fuera del conjunto — indistinguible de "no existe" a propósito', () => {
    expect(
      shouldClearStaleDetailId({
        detailId: 'v1',
        found: false,
        loaded: true,
        error: false,
      }),
    ).toBe(true)
  })

  it('no limpia si el fetch falló — no se sabe si existe, no se trata como inválido', () => {
    expect(
      shouldClearStaleDetailId({
        detailId: 'v1',
        found: false,
        loaded: true,
        error: true,
      }),
    ).toBe(false)
  })

  it('no hace nada sin un detailId en la URL', () => {
    expect(
      shouldClearStaleDetailId({
        detailId: null,
        found: false,
        loaded: true,
        error: false,
      }),
    ).toBe(false)
  })
})
