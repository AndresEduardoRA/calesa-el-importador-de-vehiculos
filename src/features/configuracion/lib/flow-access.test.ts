import { describe, expect, it } from 'vitest'
import type { PermissionKey } from '@/types/database'
import { flowTabAccess, resolveFlowTab } from './flow-access'

function access(role: string, keys: PermissionKey[] = []) {
  const set = new Set<PermissionKey>(keys)
  return flowTabAccess({ role, has: (k) => set.has(k) })
}

describe('flowTabAccess (§5.3: cada pestaña según su propia clave)', () => {
  it('dueño y admin ven las dos pestañas aunque no tengan la clave; sólo editan la que la tiene', () => {
    expect(
      access('owner', ['logistics.state_config.write', 'flows.parts.write']),
    ).toEqual([
      { kind: 'usa', canView: true, canWrite: true },
      { kind: 'china', canView: true, canWrite: false },
      { kind: 'parts', canView: true, canWrite: true },
    ])
    expect(access('admin', ['logistics.state_config.write'])).toEqual([
      { kind: 'usa', canView: true, canWrite: true },
      { kind: 'china', canView: true, canWrite: false },
      { kind: 'parts', canView: true, canWrite: false },
    ])
    expect(access('admin')).toEqual([
      { kind: 'usa', canView: true, canWrite: false },
      { kind: 'china', canView: true, canWrite: false },
      { kind: 'parts', canView: true, canWrite: false },
    ])
  })

  it('un rol aditivo sobre asesor que sólo tiene flows.parts.write ve y edita sólo repuestos', () => {
    expect(access('advisor', ['flows.parts.write'])).toEqual([
      { kind: 'usa', canView: false, canWrite: false },
      { kind: 'china', canView: false, canWrite: false },
      { kind: 'parts', canView: true, canWrite: true },
    ])
  })

  it('quien sólo tiene logistics.state_config.write ve y edita sólo vehículos', () => {
    expect(access('advisor', ['logistics.state_config.write'])).toEqual([
      { kind: 'usa', canView: true, canWrite: true },
      { kind: 'china', canView: false, canWrite: false },
      { kind: 'parts', canView: false, canWrite: false },
    ])
  })

  it('un asesor sin ninguna de las dos claves no ve nada', () => {
    expect(access('advisor').every((a) => !a.canView && !a.canWrite)).toBe(true)
  })
})

describe('resolveFlowTab: nunca una pestaña que no podría ver, y sin 404 si ve alguna', () => {
  it('respeta ?flujo= cuando se puede ver', () => {
    const a = access('owner')
    expect(resolveFlowTab('parts', a)).toBe('parts')
    expect(resolveFlowTab('usa', a)).toBe('usa')
  })

  it('sin ?flujo= (o con uno desconocido) cae en vehículos si lo ve, y si no en repuestos', () => {
    expect(resolveFlowTab(null, access('owner'))).toBe('usa')
    expect(resolveFlowTab(null, access('advisor', ['flows.parts.write']))).toBe(
      'parts',
    )
  })

  it('un ?flujo=repuestos que no puede ver cae a la pestaña que sí puede', () => {
    expect(
      resolveFlowTab(
        'parts',
        access('advisor', ['logistics.state_config.write']),
      ),
    ).toBe('usa')
  })

  it('un ?flujo=vehiculos que no puede ver cae a repuestos', () => {
    expect(
      resolveFlowTab('usa', access('advisor', ['flows.parts.write'])),
    ).toBe('parts')
  })

  it('sólo da null cuando no ve ninguna (la página hace notFound)', () => {
    expect(resolveFlowTab('parts', access('advisor'))).toBeNull()
    expect(resolveFlowTab(null, access('advisor'))).toBeNull()
  })
})
