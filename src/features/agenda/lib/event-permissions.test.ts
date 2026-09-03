import { describe, expect, it } from 'vitest'
import { canManageEvent, resolveStatusActions } from './event-permissions'

describe('canManageEvent', () => {
  it('el creador (asesor) puede gestionar su propio evento', () => {
    expect(
      canManageEvent({ id: 'u1', role: 'advisor' }, { created_by: 'u1' }),
    ).toBe(true)
  })

  it('un asesor que no es el creador no puede gestionar el evento', () => {
    expect(
      canManageEvent({ id: 'u2', role: 'advisor' }, { created_by: 'u1' }),
    ).toBe(false)
  })

  it('un admin puede gestionar un evento ajeno', () => {
    expect(
      canManageEvent({ id: 'u2', role: 'admin' }, { created_by: 'u1' }),
    ).toBe(true)
  })

  it('un owner puede gestionar un evento ajeno', () => {
    expect(
      canManageEvent({ id: 'u2', role: 'owner' }, { created_by: 'u1' }),
    ).toBe(true)
  })

  it('un admin que además es el creador puede gestionar (caso trivial)', () => {
    expect(
      canManageEvent({ id: 'u1', role: 'admin' }, { created_by: 'u1' }),
    ).toBe(true)
  })

  it('el creador conserva el permiso sin importar su rol actual', () => {
    expect(
      canManageEvent({ id: 'u1', role: 'owner' }, { created_by: 'u1' }),
    ).toBe(true)
  })
})

describe('resolveStatusActions', () => {
  it('pending ofrece marcar completado (primario) y cancelar (destructivo)', () => {
    expect(resolveStatusActions('pending')).toEqual([
      { target: 'completed', label: 'Marcar completado', variant: 'primary' },
      { target: 'cancelled', label: 'Cancelar evento', variant: 'destructive' },
    ])
  })

  it('completed ofrece solo reabrir (secundario), sin re-completar ni cancelar', () => {
    const actions = resolveStatusActions('completed')
    expect(actions).toEqual([
      { target: 'pending', label: 'Reabrir', variant: 'secondary' },
    ])
  })

  it('cancelled ofrece solo reabrir (secundario), sin salto directo a completado', () => {
    const actions = resolveStatusActions('cancelled')
    expect(actions).toEqual([
      { target: 'pending', label: 'Reabrir', variant: 'secondary' },
    ])
    expect(actions.some((a) => a.target === 'completed')).toBe(false)
    expect(actions.some((a) => a.target === 'cancelled')).toBe(false)
  })
})
