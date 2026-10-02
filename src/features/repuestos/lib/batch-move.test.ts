import { describe, expect, it } from 'vitest'
import {
  CONFLICT_REASON,
  describeSummary,
  summarizeMove,
  toMoveOutcomes,
} from './batch-move'

const row = (item_id: string, ok: boolean, error_code = '', reason = '') => ({
  item_id,
  ok,
  error_code,
  reason,
})

describe('toMoveOutcomes', () => {
  it('conserva el orden y el motivo de cada ítem', () => {
    const out = toMoveOutcomes([
      row('a', true),
      row('b', false, 'P0001', 'Transición no permitida entre esos estados'),
      row('c', false, '42501', 'Tu rol no tiene permiso'),
    ])
    expect(out.map((o) => o.itemId)).toEqual(['a', 'b', 'c'])
    expect(out[0]).toEqual({
      itemId: 'a',
      ok: true,
      errorCode: null,
      reason: null,
      conflict: false,
    })
    expect(out[1]).toMatchObject({
      ok: false,
      errorCode: 'P0001',
      reason: 'Transición no permitida entre esos estados',
      conflict: false,
    })
    expect(out[2]?.errorCode).toBe('42501')
  })

  it('PT409 es «alguien lo movió»: texto propio y marcado como conflicto', () => {
    const [o] = toMoveOutcomes([
      row('a', false, 'PT409', 'El repuesto cambió en otra pestaña…'),
    ])
    expect(o).toMatchObject({
      ok: false,
      conflict: true,
      errorCode: 'PT409',
      reason: CONFLICT_REASON,
    })
    expect(CONFLICT_REASON).toMatch(/Alguien lo movió/)
  })

  it('un fallo sin motivo no queda en blanco', () => {
    const [o] = toMoveOutcomes([row('a', false, 'XX000', '')])
    expect(o?.reason).toBe('No se pudo mover este repuesto.')
  })
})

describe('summarizeMove y describeSummary', () => {
  const outcomes = toMoveOutcomes([
    row('a', true),
    row('b', false, 'PT409'),
    row('c', false, 'P0001', 'x'),
  ])

  it('cuenta movidos, fallidos y conflictos', () => {
    expect(summarizeMove(outcomes)).toEqual({
      moved: 1,
      failed: 2,
      conflicts: 1,
    })
  })

  it('las cuatro redacciones', () => {
    expect(describeSummary({ moved: 1, failed: 0, conflicts: 0 })).toBe(
      'Se movió 1 repuesto.',
    )
    expect(describeSummary({ moved: 3, failed: 0, conflicts: 0 })).toBe(
      'Se movieron 3 repuestos.',
    )
    expect(describeSummary({ moved: 0, failed: 2, conflicts: 0 })).toBe(
      'No se movió ninguno de los 2 repuestos.',
    )
    expect(describeSummary({ moved: 0, failed: 1, conflicts: 0 })).toBe(
      'No se pudo mover el repuesto.',
    )
    expect(describeSummary({ moved: 1, failed: 2, conflicts: 0 })).toBe(
      'Se movió 1 de 3 repuestos.',
    )
    expect(describeSummary({ moved: 2, failed: 2, conflicts: 0 })).toBe(
      'Se movieron 2 de 4 repuestos.',
    )
  })
})
