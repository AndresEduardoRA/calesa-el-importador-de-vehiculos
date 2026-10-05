import { describe, expect, it } from 'vitest'
import {
  buildFlowModel,
  type BuildFlowModelInput,
  type FlowRequirementRow,
} from '@/features/configuracion/lib/flow-model'
import type { FlowRoleGrants } from '@/features/configuracion/lib/flow-role-rules'
import type { UserRole, VehicleState } from '@/types/database'

/**
 * H8: «Revisar» avisa cuando una fase de USA pide «Tiene DUI» o «Tributos pagados» y entre los roles
 * que pueden mover hacia ella hay alguno sin `logistics.read.all`: para quien no ve la logística del
 * vehículo esas claves nunca se cumplen (sin oráculo), así que queda frenado siempre.
 */

const KEY = 'aduana-sin-acceso'

function makeState(over: Partial<VehicleState> & { id: string }): VehicleState {
  return {
    name: over.id,
    color: '#6b7280',
    description: null,
    is_initial: false,
    is_final: false,
    is_active: true,
    sort_order: 0,
    allowed_roles: [],
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    allows_container_assignment: true,
    allows_customs_declaration: true,
    icon: null,
    is_client_visible: false,
    is_logistics_phase: true,
    is_public_listing: false,
    stale_after_days: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...over,
  }
}

function transition(
  id: string,
  from: string,
  to: string,
  allowedRoles: UserRole[] | null = null,
) {
  return {
    id,
    from_state_id: from,
    to_state_id: to,
    allowed_roles: allowedRoles,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
  }
}

function field(
  id: string,
  stateId: string,
  over: Partial<FlowRequirementRow> = {},
): FlowRequirementRow {
  return {
    id,
    state_id: stateId,
    kind: 'field',
    document_type_id: null,
    field_key: 'customs.taxes_paid',
    is_blocking: true,
    notes: null,
    min_files: 1,
    max_files: null,
    allowed_mime_types: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: null,
    wait_part_state_id: null,
    ...over,
  }
}

/** Dueño y admin ven toda la logística; el asesor no (como el seed). */
function grants(over: Partial<FlowRoleGrants> = {}): FlowRoleGrants {
  return {
    roles: [
      {
        id: 'r-aduana',
        key: 'aduana',
        name: 'Aduana',
        isSystem: false,
        isDominated: true,
        missingPermissions: [],
      },
      {
        id: 'r-ve',
        key: 've',
        name: 'Ve todo',
        isSystem: false,
        isDominated: true,
        missingPermissions: [],
      },
    ],
    byState: {},
    byTransition: {},
    logisticsAccess: {
      readAll: { system: ['owner', 'admin'], roleIds: ['r-ve'] },
      transitionAny: { system: ['owner', 'admin'], roleIds: [] },
    },
    ...over,
  }
}

function build(over: Partial<BuildFlowModelInput> = {}) {
  return buildFlowModel({
    states: [],
    transitions: [],
    requirements: [],
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    durations: [],
    staleDefaultDays: 15,
    ...over,
  })
}

/** a (inicial) → n («Nacionalización», pide la clave). */
function flow(
  nRoles: UserRole[],
  g: FlowRoleGrants | undefined,
  req: Partial<FlowRequirementRow> = {},
  transitionRoles: UserRole[] | null = null,
) {
  return build({
    states: [
      makeState({ id: 'a', name: 'A', sort_order: 10, is_initial: true }),
      makeState({
        id: 'n',
        name: 'Nacionalización',
        sort_order: 20,
        allowed_roles: nRoles,
      }),
    ],
    transitions: [transition('t1', 'a', 'n', transitionRoles)],
    requirements: [field('r1', 'n', req)],
    ...(g ? { roleGrants: g } : {}),
  })
}

const check = (model: ReturnType<typeof build>) =>
  model.checks.find((c) => c.key === KEY)

describe('H8 · «Revisar»: quien mueve hacia una fase que pide datos de aduana sin ver la logística', () => {
  it('sólo dueño y admin (ven toda la logística): no avisa', () => {
    expect(check(flow(['owner', 'admin'], grants()))).toBeUndefined()
  })

  it('el asesor puede mover hacia ahí y no ve toda la logística: avisa nombrando fase, clave y rol', () => {
    const c = check(flow(['owner', 'admin', 'advisor'], grants()))
    expect(c?.tone).toBe('rust')
    expect(c?.label).toContain('«Nacionalización» pide «Tributos pagados»')
    expect(c?.label).toContain('Asesor puede mover hacia ahí')
    expect(c?.label).toContain('queda frenado siempre')
  })

  it('«Tiene DUI» también cuenta', () => {
    const c = check(flow(['advisor'], grants(), { field_key: 'customs.dui' }))
    expect(c?.label).toContain('pide «Tiene DUI»')
  })

  it('un rol adicional concedido en la fase sin logistics.read.all avisa; uno que sí la tiene, no', () => {
    expect(
      check(flow([], grants({ byState: { n: ['r-aduana'] } })))?.label,
    ).toContain('Aduana puede mover')
    expect(
      check(flow([], grants({ byState: { n: ['r-ve'] } }))),
    ).toBeUndefined()
  })

  it('la transición con lista propia manda: si no nombra al asesor, la fase sí lo nombra pero no avisa', () => {
    expect(
      check(flow(['advisor'], grants(), {}, ['owner', 'admin'])),
    ).toBeUndefined()
  })

  it('quien mueve a cualquier fase (logistics.state.transition.any) sin ver toda la logística, avisa', () => {
    const g = grants({
      logisticsAccess: {
        readAll: { system: ['owner', 'admin'], roleIds: [] },
        transitionAny: { system: ['owner', 'admin'], roleIds: ['r-aduana'] },
      },
    })
    expect(check(flow(['owner'], g))?.label).toContain('Aduana')
  })

  it('un requisito que sólo avisa no frena a nadie: no avisa', () => {
    expect(
      check(flow(['advisor'], grants(), { is_blocking: false })),
    ).toBeUndefined()
  })

  it('una clave que no es de aduana no cuenta', () => {
    expect(
      check(flow(['advisor'], grants(), { field_key: 'vehicle.vin' })),
    ).toBeUndefined()
  })

  it('sin los permisos de los roles (logisticsAccess) no dice nada', () => {
    expect(
      check(flow(['advisor'], { roles: [], byState: {}, byTransition: {} })),
    ).toBeUndefined()
    expect(check(flow(['advisor'], undefined))).toBeUndefined()
  })

  it('varias fases: una sola entrada que las cuenta', () => {
    const model = build({
      states: [
        makeState({ id: 'a', name: 'A', sort_order: 10, is_initial: true }),
        makeState({
          id: 'n',
          name: 'N',
          sort_order: 20,
          allowed_roles: ['advisor'],
        }),
        makeState({
          id: 'r',
          name: 'R',
          sort_order: 30,
          allowed_roles: ['advisor'],
        }),
      ],
      transitions: [transition('t1', 'a', 'n'), transition('t2', 'n', 'r')],
      requirements: [
        field('r1', 'n', { field_key: 'customs.dui' }),
        field('r2', 'r'),
      ],
      roleGrants: grants(),
    })
    const all = model.checks.filter((c) => c.key === KEY)
    expect(all).toHaveLength(1)
    expect(all[0]?.label).toContain('2 fases piden datos de la declaración')
  })
})
