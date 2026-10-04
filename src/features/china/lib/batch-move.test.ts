import { describe, expect, it } from 'vitest'
import {
  CONFLICT_REASON,
  describeSummary,
  summarizeMove,
  toMoveOutcomes,
} from './batch-move'

describe('toMoveOutcomes', () => {
  it('una unidad movida no lleva motivo', () => {
    expect(
      toMoveOutcomes([
        { unit_id: 'u1', ok: true, error_code: null, reason: null },
      ]),
    ).toEqual([
      {
        unitId: 'u1',
        ok: true,
        errorCode: null,
        reason: null,
        conflict: false,
      },
    ])
  })

  it('el motivo de la base se conserva tal cual', () => {
    const [o] = toMoveOutcomes([
      {
        unit_id: 'u1',
        ok: false,
        error_code: 'P0001',
        reason: 'Faltan datos obligatorios para "Embarcado": VIN',
      },
    ])
    expect(o).toMatchObject({
      ok: false,
      errorCode: 'P0001',
      reason: 'Faltan datos obligatorios para "Embarcado": VIN',
      conflict: false,
    })
  })

  it('el PT409 se dice con su propio texto y se marca como conflicto', () => {
    const [o] = toMoveOutcomes([
      {
        unit_id: 'u1',
        ok: false,
        error_code: 'PT409',
        reason: 'cambió en otra pestaña',
      },
    ])
    expect(o).toMatchObject({ conflict: true, reason: CONFLICT_REASON })
  })

  it('sin motivo de la base, un texto genérico', () => {
    const [o] = toMoveOutcomes([
      { unit_id: 'u1', ok: false, error_code: null, reason: null },
    ])
    expect(o?.reason).toBe('No se pudo mover esta unidad.')
  })
})

describe('summarizeMove y describeSummary', () => {
  const ok = {
    unitId: 'a',
    ok: true,
    errorCode: null,
    reason: null,
    conflict: false,
  }
  const bad = { ...ok, ok: false, reason: 'x' }
  const conflict = { ...bad, conflict: true }

  it('cuenta movidas, fallidas y conflictos', () => {
    expect(summarizeMove([ok, bad, conflict])).toEqual({
      moved: 1,
      failed: 2,
      conflicts: 1,
    })
  })

  it('las frases, en singular y plural', () => {
    expect(describeSummary({ moved: 1, failed: 0, conflicts: 0 })).toBe(
      'Se movió 1 unidad.',
    )
    expect(describeSummary({ moved: 3, failed: 0, conflicts: 0 })).toBe(
      'Se movieron 3 unidades.',
    )
    expect(describeSummary({ moved: 2, failed: 3, conflicts: 0 })).toBe(
      'Se movieron 2 de 5 unidades.',
    )
    expect(describeSummary({ moved: 1, failed: 2, conflicts: 0 })).toBe(
      'Se movió 1 de 3 unidades.',
    )
    expect(describeSummary({ moved: 0, failed: 1, conflicts: 0 })).toBe(
      'No se pudo mover la unidad.',
    )
    expect(describeSummary({ moved: 0, failed: 4, conflicts: 0 })).toBe(
      'No se movió ninguna de las 4 unidades.',
    )
  })
})
