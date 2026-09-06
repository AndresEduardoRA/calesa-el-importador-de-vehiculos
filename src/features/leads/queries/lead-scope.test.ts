import { describe, expect, it } from 'vitest'
import { resolveAdvisorScopeId } from '@/features/leads/queries/lead-scope'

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
})
