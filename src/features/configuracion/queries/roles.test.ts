import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/lib/roles', () => ({
  getRoleContext: vi.fn(async () => []),
}))
vi.mock('@/features/auth/lib/permissions', () => ({
  getEffectivePermissions: vi.fn(async () => new Set<string>()),
}))

import { createClient } from '@/lib/supabase/server'
import { SupabaseReadError } from '@/lib/supabase/read-retry'
import { getRolesAdminData } from './roles'
import { getRoleFlowsData } from './role-flows'
import { getFlowRoleGrants } from './flujos-roles'

/**
 * Deuda 3c de `docs/PENDIENTES.md`: un error al leer roles, permisos o las tablas
 * puente **se ve como error**, no como «sin roles» ni «este rol no puede
 * nada». Un cliente falso devuelve filas por tabla y, para la tabla que se
 * rompe, un error de RLS (no transitorio: no se reintenta y lanza).
 */

type Rows = Record<string, unknown[]>

const ROWS: Rows = {
  roles: [
    {
      id: 'r1',
      key: 'owner',
      name: 'Dueño',
      description: null,
      color: null,
      is_system: true,
      sort_order: 3,
    },
  ],
  role_permissions: [{ role_id: 'r1', permission_key: 'rbac.role.read' }],
  user_roles: [{ role_id: 'r1' }],
  permissions: [
    {
      key: 'rbac.role.read',
      module: 'rbac',
      name: 'Ver roles',
      description: '',
      enforced_at: '',
      sort_order: 1,
    },
  ],
  vehicle_states: [
    {
      id: 's1',
      name: 'Inicial',
      allowed_roles: ['owner', 'admin'],
      is_active: true,
      is_initial: true,
      sort_order: 1,
    },
  ],
  vehicle_state_transitions: [],
  vehicle_state_allowed_roles: [{ state_id: 's1', role_id: 'r-extra' }],
  vehicle_state_transition_allowed_roles: [],
  china_unit_states: [
    { id: 'c1', name: 'En fábrica', is_active: true, sort_order: 1 },
  ],
  china_unit_state_allowed_roles: [{ state_id: 'c1', role_id: 'r-china' }],
  part_states: [{ id: 'p1', name: 'Pedido', is_active: true, sort_order: 1 }],
  part_state_allowed_roles: [{ state_id: 'p1', role_id: 'r-extra' }],
}

function fakeSupabase(broken?: string) {
  const result = (table: string) =>
    table === broken
      ? {
          data: null,
          error: { message: 'permission denied', code: '42501' },
          status: 403,
        }
      : { data: ROWS[table] ?? [], error: null, status: 200 }
  const builder = (table: string) => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'order', 'eq', 'returns']) {
      b[m] = () => b
    }
    b.then = (resolve: (v: unknown) => unknown) => resolve(result(table))
    return b
  }
  return {
    from: vi.fn((table: string) => builder(table)),
    rpc: vi.fn((fn: string) =>
      Promise.resolve(
        fn === broken
          ? {
              data: null,
              error: { message: 'boom', code: 'XX000' },
              status: 500,
            }
          : { data: 2, error: null, status: 200 },
      ),
    ),
  }
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getRolesAdminData', () => {
  it('trae el catálogo y las fases y concesiones de los flujos', async () => {
    vi.mocked(createClient).mockResolvedValue(fakeSupabase() as never)
    const data = await getRolesAdminData()
    expect(data.roles.map((r) => r.key)).toEqual(['owner'])
    expect(data.permissionAdminCount).toBe(2)
    expect(data.flows.usa.stateGrants).toEqual({ s1: ['r-extra'] })
    expect(data.flows.china.stateGrants).toEqual({ c1: ['r-china'] })
    expect(data.flows.parts.stateGrants).toEqual({ p1: ['r-extra'] })
  })

  it.each([
    'roles',
    'role_permissions',
    'user_roles',
    'permissions',
    'rbac_permission_admin_count',
    'vehicle_state_allowed_roles',
    'vehicle_state_transition_allowed_roles',
    'part_state_allowed_roles',
    'china_unit_state_allowed_roles',
    'vehicle_states',
    'part_states',
    'china_unit_states',
  ])(
    'si falla la lectura de %s, lanza en vez de mostrar «vacío»',
    async (table) => {
      vi.mocked(createClient).mockResolvedValue(fakeSupabase(table) as never)
      await expect(getRolesAdminData()).rejects.toBeInstanceOf(
        SupabaseReadError,
      )
    },
  )
})

describe('getRoleFlowsData', () => {
  it('agrupa las concesiones por fase y por transición', async () => {
    vi.mocked(createClient).mockResolvedValue(fakeSupabase() as never)
    const flows = await getRoleFlowsData()
    expect(flows.parts.phases).toEqual([
      { id: 'p1', name: 'Pedido', isActive: true, sortOrder: 1 },
    ])
    expect(flows.china.phases).toEqual([
      { id: 'c1', name: 'En fábrica', isActive: true, sortOrder: 1 },
    ])
  })

  it('un 502 se reintenta una vez; si el reintento sale bien, no hay error', async () => {
    let calls = 0
    const client = fakeSupabase()
    const from = client.from
    client.from = vi.fn((table: string) => {
      if (table === 'part_state_allowed_roles' && calls++ === 0) {
        return {
          select: () => ({
            then: (resolve: (v: unknown) => unknown) =>
              resolve({
                data: null,
                error: { message: '<html>', code: '' },
                status: 502,
              }),
          }),
        }
      }
      return from(table)
    })
    vi.mocked(createClient).mockResolvedValue(client as never)
    const flows = await getRoleFlowsData()
    expect(flows.parts.stateGrants).toEqual({ p1: ['r-extra'] })
    expect(calls).toBe(2)
  })

  it('un 502 en las concesiones de China también se reintenta una vez', async () => {
    let calls = 0
    const client = fakeSupabase()
    const from = client.from
    client.from = vi.fn((table: string) => {
      if (table === 'china_unit_state_allowed_roles' && calls++ === 0) {
        return {
          select: () => ({
            then: (resolve: (v: unknown) => unknown) =>
              resolve({
                data: null,
                error: { message: '<html>', code: '' },
                status: 502,
              }),
          }),
        }
      }
      return from(table)
    })
    vi.mocked(createClient).mockResolvedValue(client as never)
    const flows = await getRoleFlowsData()
    expect(flows.china.stateGrants).toEqual({ c1: ['r-china'] })
    expect(calls).toBe(2)
  })
})

describe('getFlowRoleGrants', () => {
  it.each([
    'roles',
    'role_permissions',
    'permissions',
    'vehicle_state_allowed_roles',
    'vehicle_state_transition_allowed_roles',
  ])(
    'si falla la lectura de %s, lanza en vez de mostrar «sin concesiones»',
    async (table) => {
      vi.mocked(createClient).mockResolvedValue(fakeSupabase(table) as never)
      await expect(getFlowRoleGrants()).rejects.toBeInstanceOf(
        SupabaseReadError,
      )
    },
  )
})
