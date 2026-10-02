import { describe, expect, it } from 'vitest'

import { CONFLICT_SQLSTATE, conflictFlag, isConflictError } from './db-conflict'

describe('db-conflict', () => {
  it('el conflicto es PT409, no 40001 (PostgREST reintenta toda transacción que termina en 40001)', () => {
    expect(CONFLICT_SQLSTATE).toBe('PT409')
    expect(isConflictError({ code: 'PT409' })).toBe(true)
    expect(isConflictError({ code: '40001' })).toBe(false)
  })

  it('cualquier otro error, o ninguno, no es un conflicto', () => {
    for (const e of [
      { code: 'P0001' },
      { code: '42501' },
      { code: '23505' },
      { code: null },
      {},
      null,
      undefined,
    ]) {
      expect(isConflictError(e)).toBe(false)
      expect(conflictFlag(e)).toEqual({})
    }
  })

  it('conflictFlag marca el resultado de la action sólo si es el conflicto', () => {
    const error = { code: 'PT409', message: 'cambió en otra pestaña' }
    expect({ error: error.message, ...conflictFlag(error) }).toEqual({
      error: 'cambió en otra pestaña',
      conflict: true,
    })
    expect({ error: 'x', ...conflictFlag({ code: 'P0001' }) }).toEqual({
      error: 'x',
    })
  })
})
