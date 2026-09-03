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
  it('pending ofrece marcar completado como primaria y cancelar en el menú', () => {
    expect(resolveStatusActions('pending')).toEqual({
      primary: { target: 'completed', label: 'Marcar completado' },
      menu: [{ target: 'cancelled', label: 'Cancelar evento' }],
    })
  })

  it('completed ofrece reabrir como primaria, sin acciones en el menú', () => {
    expect(resolveStatusActions('completed')).toEqual({
      primary: { target: 'pending', label: 'Reabrir evento' },
      menu: [],
    })
  })

  it('cancelled ofrece reabrir como primaria, sin salto directo a completado', () => {
    const actions = resolveStatusActions('cancelled')
    expect(actions).toEqual({
      primary: { target: 'pending', label: 'Reabrir evento' },
      menu: [],
    })
    expect(actions.menu.some((a) => a.target === 'completed')).toBe(false)
  })
})
