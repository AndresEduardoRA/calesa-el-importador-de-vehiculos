import { describe, expect, it } from 'vitest'
import {
  ownedLeadsOrFilter,
  resolveAdvisorScopeId,
} from '@/features/leads/queries/lead-scope'

describe('resolveAdvisorScopeId', () => {
  it('no-admin: mineOnly=false devuelve siempre el propio id', () => {
    expect(resolveAdvisorScopeId('advisor-1', false, false)).toBe('advisor-1')
  })

  it('no-admin: mineOnly=true no cambia nada — el param nunca amplía el ámbito', () => {
    expect(resolveAdvisorScopeId('advisor-1', false, true)).toBe('advisor-1')
  })

  it('admin/owner sin el toggle ve todos (null), el default', () => {
    expect(resolveAdvisorScopeId('admin-1', true, false)).toBeNull()
  })

  it('admin/owner con «solo los míos» se acota a su propio id', () => {
    expect(resolveAdvisorScopeId('admin-1', true, true)).toBe('admin-1')
  })

  it('nunca devuelve el id de otra persona — `ownedLeadsOrFilter` depende de eso', () => {
    // `phone_visible` se evalúa contra auth.uid(): el predicado sólo es
    // correcto si el ámbito es el del propio llamante.
    for (const isAdmin of [true, false]) {
      for (const mineOnly of [true, false]) {
        const scope = resolveAdvisorScopeId('yo', isAdmin, mineOnly)
        expect(scope === null || scope === 'yo').toBe(true)
      }
    }
  })
})

describe('ownedLeadsOrFilter', () => {
  const id = '6a6212f9-beff-44bd-8812-b69406c0d0d5'

  it('arma el predicado de tamaño fijo (lead_advisors vigente ∪ creador)', () => {
    expect(ownedLeadsOrFilter(id)).toBe(
      `phone_visible.is.true,created_by.eq.${id}`,
    )
  })

  it('no crece con la cantidad de leads (regresión: URL de ~24 KB → 400)', () => {
    expect(ownedLeadsOrFilter(id).length).toBeLessThan(100)
  })

  it('rechaza lo que no es un uuid, porque se interpola en el filtro', () => {
    expect(() => ownedLeadsOrFilter('x),created_by.neq.(y')).toThrow()
    expect(() => ownedLeadsOrFilter('')).toThrow()
  })
})
