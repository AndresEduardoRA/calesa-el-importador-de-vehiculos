import { describe, expect, it } from 'vitest'
import type {
  UserRole,
  VehicleState,
  VehicleStateTransition,
} from '@/types/database'
import { buildFlowModel, type FlowStateVM } from './flow-model'
import {
  baseRoleListText,
  describeRuleAudit,
  isOwnerAdminOnly,
  ownerAdminOnlyWarnings,
  phaseEntries,
  phaseGovernance,
  phaseRule,
  revertImpact,
  transitionRule,
  withAdvisor,
  type FlowRoleGrants,
  type FlowRoleOption,
} from './flow-role-rules'

function state(
  id: string,
  allowed: UserRole[],
  extra: Partial<VehicleState> = {},
): VehicleState {
  return {
    id,
    name: id.toUpperCase(),
    color: '#1d4ed8',
    description: null,
    is_initial: false,
    is_final: false,
    is_active: true,
    sort_order: 10,
    allowed_roles: allowed,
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
    created_by: 'u',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...extra,
  }
}

function transition(
  id: string,
  from: string,
  to: string,
  allowed: UserRole[] | null,
): VehicleStateTransition {
  return {
    id,
    from_state_id: from,
    to_state_id: to,
    allowed_roles: allowed,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'u',
  }
}

const ROLE_OK: FlowRoleOption = {
  id: 'r-ok',
  key: 'encargado',
  name: 'Encargado de repuestos',
  isSystem: false,
  isDominated: true,
  missingPermissions: [],
}
const ROLE_LOCKED: FlowRoleOption = {
  id: 'r-locked',
  key: 'gerente',
  name: 'Gerente',
  isSystem: false,
  isDominated: false,
  missingPermissions: ['Ver finanzas'],
}

function grants(partial: Partial<FlowRoleGrants> = {}): FlowRoleGrants {
  return {
    roles: [ROLE_OK, ROLE_LOCKED],
    byState: {},
    byTransition: {},
    ...partial,
  }
}

function modelOf(
  states: VehicleState[],
  transitions: VehicleStateTransition[],
): Map<string, FlowStateVM> {
  return buildFlowModel({
    states,
    transitions,
    requirements: [],
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    durations: [],
    staleDefaultDays: 15,
  }).byId
}

describe('transitionRule / phaseRule — la precedencia de la base', () => {
  const vms = modelOf(
    [
      state('a', ['owner', 'admin', 'advisor'], { is_initial: true }),
      state('b', ['owner', 'admin', 'advisor']),
      state('c', ['owner']),
    ],
    [
      transition('t-ab', 'a', 'b', ['owner']),
      transition('t-ac', 'a', 'c', null),
    ],
  )

  it('con lista propia manda ella, aunque la fase incluya al asesor', () => {
    const b = vms.get('b')!
    const rule = transitionRule(b.state, b.incoming[0]!, grants())
    expect(rule.source).toBe('own')
    expect(rule.advisor).toBe(false)
    // `{owner}` no es «sin admin»: la regla nunca lo expresa, el admin siempre pasa.
    expect(isOwnerAdminOnly(rule)).toBe(true)
  })

  it('sin lista propia manda la fase, y los roles son los de la fase', () => {
    const c = vms.get('c')!
    const g = grants({
      byState: { c: ['r-ok'] },
      byTransition: { 't-ac': ['r-locked'] },
    })
    const rule = transitionRule(c.state, c.incoming[0]!, g)
    expect(rule.source).toBe('phase')
    expect(rule.roleIds).toEqual(['r-ok'])
  })

  it('con lista propia los roles son los de la transición, no los de la fase', () => {
    const b = vms.get('b')!
    const g = grants({
      byState: { b: ['r-ok'] },
      byTransition: { 't-ab': ['r-locked'] },
    })
    expect(transitionRule(b.state, b.incoming[0]!, g).roleIds).toEqual([
      'r-locked',
    ])
    expect(phaseRule(b.state, g).roleIds).toEqual(['r-ok'])
  })

  it('`{}` en la fase no es «cualquiera»: es sólo dueño y admin', () => {
    const only = modelOf(
      [state('x', []), state('y', [])],
      [transition('t', 'y', 'x', null)],
    ).get('x')!
    const rule = transitionRule(only.state, only.incoming[0]!, grants())
    expect(rule.advisor).toBe(false)
    expect(isOwnerAdminOnly(rule)).toBe(true)
  })

  it('la fase inicial suma la entrada inicial, regida por la fase', () => {
    const a = vms.get('a')!
    const entries = phaseEntries(a, grants())
    expect(entries.map((e) => e.key)).toEqual(['initial'])
    expect(entries[0]?.transitionId).toBeNull()
    expect(phaseGovernance(entries).followers).toHaveLength(1)
  })

  it('separa las entradas que siguen la fase de las de lista propia', () => {
    const c = vms.get('c')!
    const { followers, own } = phaseGovernance(phaseEntries(c, grants()))
    expect(followers.map((e) => e.label)).toEqual(['A'])
    expect(own).toHaveLength(0)
  })
})

describe('withAdvisor', () => {
  it('agrega o quita sólo al asesor y conserva el resto', () => {
    expect(withAdvisor(['owner'], true)).toEqual(['owner', 'advisor'])
    expect(withAdvisor(['owner', 'admin', 'advisor'], false)).toEqual([
      'owner',
      'admin',
    ])
    expect(withAdvisor([], false)).toEqual([])
  })
})

describe('ownerAdminOnlyWarnings — antes de guardar', () => {
  const vms = modelOf(
    [
      state('x', ['owner', 'admin', 'advisor']),
      state('y', ['owner', 'admin', 'advisor']),
      state('d', ['owner', 'admin', 'advisor']),
      state('e', ['owner', 'admin']),
    ],
    [
      transition('t-xd', 'x', 'd', ['owner', 'admin', 'advisor']),
      transition('t-yd', 'y', 'd', null),
      transition('t-xe', 'x', 'e', ['owner', 'admin', 'advisor']),
    ],
  )

  it('avisa al cerrar una transición, nombrando origen y destino', () => {
    const d = vms.get('d')!
    const w = ownerAdminOnlyWarnings({
      vm: d,
      grants: grants(),
      scope: { kind: 'transition', transitionId: 't-xd' },
      draft: { advisor: false, roleIds: [] },
    })
    expect(w).toHaveLength(1)
    expect(w[0]).toContain('«X»')
    expect(w[0]).toContain('«D»')
    expect(w[0]).toContain('sólo dueño y admin')
  })

  it('no avisa si queda un rol adicional o el asesor', () => {
    const d = vms.get('d')!
    const base = { vm: d, grants: grants() }
    const scope = { kind: 'transition', transitionId: 't-xd' } as const
    expect(
      ownerAdminOnlyWarnings({
        ...base,
        scope,
        draft: { advisor: false, roleIds: ['r-ok'] },
      }),
    ).toEqual([])
    expect(
      ownerAdminOnlyWarnings({
        ...base,
        scope,
        draft: { advisor: true, roleIds: [] },
      }),
    ).toEqual([])
  })

  it('avisa al cerrar la fase para las entradas que la siguen, y no por las de lista propia', () => {
    const d = vms.get('d')!
    const w = ownerAdminOnlyWarnings({
      vm: d,
      grants: grants(),
      scope: { kind: 'phase' },
      draft: { advisor: false, roleIds: [] },
    })
    expect(w).toHaveLength(1)
    expect(w[0]).toContain('«Y»')
    expect(w[0]).not.toContain('«X»')
    // t-xd (lista propia, asesor sí) sigue abierta: la fase no queda cerrada.
    expect(w.join(' ')).not.toContain('queda cerrada')
  })

  it('avisa que la fase queda cerrada cuando ninguna entrada deja pasar a otro', () => {
    const e = vms.get('e')!
    // `e` ya era sólo dueño/admin por la fase y su única entrada tiene lista
    // propia con asesor: cerrarla deja la fase sin entrada abierta.
    const w = ownerAdminOnlyWarnings({
      vm: e,
      grants: grants(),
      scope: { kind: 'transition', transitionId: 't-xe' },
      draft: { advisor: false, roleIds: [] },
    })
    expect(w).toHaveLength(2)
    expect(w[1]).toContain('«E» queda cerrada')
  })

  it('no repite un aviso por algo que ya era sólo dueño y admin', () => {
    const e = vms.get('e')!
    const w = ownerAdminOnlyWarnings({
      vm: e,
      grants: grants(),
      scope: { kind: 'phase' },
      draft: { advisor: false, roleIds: [] },
    })
    expect(w).toEqual([])
  })
})

describe('revertImpact — qué cambia para el asesor al volver a la regla de la fase', () => {
  const vms = modelOf(
    [state('a', ['owner', 'admin']), state('b', ['owner', 'admin'])],
    [transition('t', 'a', 'b', ['owner', 'admin', 'advisor'])],
  )
  const b = vms.get('b')!

  it('dice que el asesor deja de poder, y qué roles dejan de poder', () => {
    const { lines, advisorBefore, advisorAfter } = revertImpact({
      vm: b,
      incoming: b.incoming[0]!,
      grants: grants({ byTransition: { t: ['r-ok'] } }),
    })
    expect(advisorBefore).toBe(true)
    expect(advisorAfter).toBe(false)
    expect(lines.join(' ')).toContain('Los asesores dejan de poder mover')
    expect(lines.join(' ')).toContain('«Encargado de repuestos» deja de poder')
    expect(lines.join(' ')).toContain('sólo van a poder dueño y admin')
  })

  it('dice que el asesor pasa a poder cuando la fase lo incluye y que los roles de la fase empiezan a valer', () => {
    const open = modelOf(
      [state('a', ['owner']), state('b', ['owner', 'advisor'])],
      [transition('t', 'a', 'b', ['owner'])],
    ).get('b')!
    const { lines } = revertImpact({
      vm: open,
      incoming: open.incoming[0]!,
      grants: grants({ byState: { b: ['r-ok'] } }),
    })
    expect(lines.join(' ')).toContain('Los asesores pasan a poder mover')
    expect(lines.join(' ')).toContain('«Encargado de repuestos» pasa a poder')
  })

  it('dice que nada cambia para el asesor si las dos reglas coinciden', () => {
    const same = modelOf(
      [state('a', ['owner']), state('b', ['owner'])],
      [transition('t', 'a', 'b', ['owner'])],
    ).get('b')!
    const { lines } = revertImpact({
      vm: same,
      incoming: same.incoming[0]!,
      grants: grants(),
    })
    expect(lines[0]).toContain('siguen sin poder')
  })
})

describe('describeRuleAudit — el historial en frases', () => {
  it('transition_updated: roles que se dan y se quitan, por nombre y con la transición por nombre', () => {
    const sentences = describeRuleAudit({
      action: 'transition_updated',
      old_data: {
        name: 'Grúa → Patio',
        allowed_roles: ['owner', 'admin'],
        extra_roles: ['Viejo'],
      },
      new_data: {
        name: 'Grúa → Patio',
        allowed_roles: ['owner', 'admin', 'advisor'],
        extra_roles: ['Encargado de repuestos'],
      },
    })
    expect(sentences).toEqual([
      'Los asesores ahora pueden mover un vehículo de «Grúa → Patio».',
      '«Encargado de repuestos» ahora puede mover un vehículo de «Grúa → Patio».',
      '«Viejo» ya no puede mover un vehículo de «Grúa → Patio».',
    ])
  })

  it('transition_updated: lista propia ↔ regla de la fase', () => {
    expect(
      describeRuleAudit({
        action: 'transition_updated',
        old_data: { name: 'A → B', allowed_roles: ['owner'], extra_roles: [] },
        new_data: { name: 'A → B', allowed_roles: null, extra_roles: [] },
      }),
    ).toEqual(['«A → B» vuelve a usar la regla de la fase.'])
    expect(
      describeRuleAudit({
        action: 'transition_updated',
        old_data: { name: 'A → B', allowed_roles: null, extra_roles: [] },
        new_data: {
          name: 'A → B',
          allowed_roles: ['owner'],
          extra_roles: ['R1', 'R2'],
        },
      }),
    ).toEqual([
      '«A → B» deja de usar la regla de la fase y pasa a tener su propia lista: los asesores no pueden.',
      '«R1» y «R2» ahora pueden mover un vehículo de «A → B».',
    ])
  })

  it('state_updated con extra_roles: la regla de la fase', () => {
    expect(
      describeRuleAudit({
        action: 'state_updated',
        old_data: { name: 'Patio', extra_roles: [] },
        new_data: { name: 'Patio', extra_roles: ['R1'] },
      }),
    ).toEqual([
      '«R1» ahora puede mover un vehículo hasta «Patio» (por la regla de la fase).',
    ])
  })

  it('no toca otras filas: state_updated sin extra_roles, otras acciones', () => {
    expect(
      describeRuleAudit({
        action: 'state_updated',
        old_data: { name: 'Patio', color: '#000' },
        new_data: { name: 'Patio', color: '#fff' },
      }),
    ).toEqual([])
    expect(
      describeRuleAudit({
        action: 'transition_created',
        old_data: null,
        new_data: { name: 'A → B' },
      }),
    ).toEqual([])
  })

  it('baseRoleListText traduce las claves del enum', () => {
    expect(baseRoleListText(['owner', 'admin', 'advisor'])).toBe(
      'Dueño, Admin, Asesor',
    )
  })
})
