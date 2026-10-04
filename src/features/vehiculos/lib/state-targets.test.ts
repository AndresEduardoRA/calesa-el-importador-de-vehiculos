import { describe, expect, it } from 'vitest'

import type { RoleSubjects } from '@/features/auth/lib/role-subjects'
import type { UserRole, VehicleState } from '@/types/database'
import {
  NO_STATE_ROLE_GRANTS,
  indexStateRoleGrants,
  resolveStateTargets,
  type StateRoleGrants,
  type StateTargetTransition,
} from './state-targets'

/**
 * La rama aditiva de A7 (docs/repuestos-y-flujos.md §4.2) y la perspectiva.
 * La regla base (enum + exención de owner/admin) la fija
 * `state-targets.baseline.test.ts` contra la matriz de rbac-smoke; acá van los
 * casos que el seed no tiene: roles adicionales concedidos, una transición sin
 * lista propia y una persona simulando una perspectiva.
 */

function state(
  id: string,
  allowedRoles: UserRole[],
  overrides: Partial<VehicleState> = {},
): VehicleState {
  return {
    id,
    name: id,
    description: null,
    color: '#000000',
    icon: null,
    is_initial: false,
    is_final: false,
    allowed_roles: allowedRoles,
    sort_order: 0,
    created_by: 'u',
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    is_active: true,
    is_logistics_phase: false,
    stale_after_days: null,
    is_public_listing: false,
    is_client_visible: false,
    client_label: null,
    client_description: null,
    ...overrides,
  } as VehicleState
}

function transition(
  from: string,
  to: string,
  allowedRoles: UserRole[] | null,
): StateTargetTransition {
  return {
    id: `${from}->${to}`,
    from_state_id: from,
    to_state_id: to,
    allowed_roles: allowedRoles,
  }
}

const origen = state('origen', ['owner', 'admin'])
/** Fase cuya transición de entrada trae lista propia {owner,admin}. */
const conLista = state('con-lista', ['owner', 'admin', 'advisor'])
/** Fase cuya transición de entrada NO trae lista: manda la de la fase. */
const sinLista = state('sin-lista', [])
const inicial = state('inicial', [], { is_initial: true })
const ALL = [origen, conLista, sinLista, inicial]
const TRANSITIONS = [
  transition('origen', 'con-lista', ['owner', 'admin']),
  transition('origen', 'sin-lista', null),
]

function subjects(
  real: { base: string; extra?: string[]; any?: boolean },
  perspective?: string | { role: string; any?: boolean },
): RoleSubjects {
  const persp =
    typeof perspective === 'string' ? { role: perspective } : perspective
  return {
    real: {
      baseRole: real.base,
      roleKeys: [real.base, ...(real.extra ?? [])],
      ...(real.any === true ? { canTransitionAny: true } : {}),
    },
    perspective:
      persp != null
        ? {
            baseRole: persp.role,
            roleKeys: [persp.role],
            ...(persp.any === true ? { canTransitionAny: true } : {}),
          }
        : null,
  }
}

function grants(g: {
  states?: Record<string, string[]>
  transitions?: Record<string, string[]>
}): StateRoleGrants {
  return {
    byState: new Map(Object.entries(g.states ?? {})),
    byTransition: new Map(Object.entries(g.transitions ?? {})),
  }
}

function targetsFrom(
  current: VehicleState | null,
  s: RoleSubjects,
  g: StateRoleGrants = NO_STATE_ROLE_GRANTS,
): string[] {
  return resolveStateTargets({
    allStates: ALL,
    transitions: TRANSITIONS,
    currentState: current,
    grants: g,
    subjects: s,
  }).map((st) => st.id)
}

describe('resolveStateTargets — rama aditiva (A7)', () => {
  it('un rol adicional concedido en la transición la habilita; sin la concesión, no', () => {
    const asesorConRol = subjects({ base: 'advisor', extra: ['repuestos'] })
    expect(targetsFrom(origen, asesorConRol)).toEqual([])
    expect(
      targetsFrom(
        origen,
        asesorConRol,
        grants({ transitions: { 'origen->con-lista': ['repuestos'] } }),
      ),
    ).toEqual(['con-lista'])
    // La concesión es del ROL, no de la persona: sin el rol, nada.
    expect(
      targetsFrom(
        origen,
        subjects({ base: 'advisor' }),
        grants({ transitions: { 'origen->con-lista': ['repuestos'] } }),
      ),
    ).toEqual([])
  })

  it('si la transición tiene lista propia, la concesión de la fase destino no cuenta', () => {
    expect(
      targetsFrom(
        origen,
        subjects({ base: 'advisor', extra: ['repuestos'] }),
        grants({ states: { 'con-lista': ['repuestos'] } }),
      ),
    ).toEqual([])
  })

  it('la transición sin lista propia usa la de la fase: su enum y sus concesiones', () => {
    // allowed_roles '{}' de la fase = nadie salvo owner/admin (no «cualquiera»).
    expect(targetsFrom(origen, subjects({ base: 'advisor' }))).toEqual([])
    expect(
      targetsFrom(
        origen,
        subjects({ base: 'advisor', extra: ['repuestos'] }),
        grants({ states: { 'sin-lista': ['repuestos'] } }),
      ),
    ).toEqual(['sin-lista'])
    // Una fila en la transición sin lista propia no tendría efecto (la RPC la
    // rechaza; acá se comprueba que el espejo tampoco la mira).
    expect(
      targetsFrom(
        origen,
        subjects({ base: 'advisor', extra: ['repuestos'] }),
        grants({ transitions: { 'origen->sin-lista': ['repuestos'] } }),
      ),
    ).toEqual([])
  })

  it('el estado inicial usa las concesiones de la fase', () => {
    expect(targetsFrom(null, subjects({ base: 'advisor' }))).toEqual([])
    expect(
      targetsFrom(
        null,
        subjects({ base: 'advisor', extra: ['repuestos'] }),
        grants({ states: { inicial: ['repuestos'] } }),
      ),
    ).toEqual(['inicial'])
  })

  it('owner y admin están exentos aunque la lista los excluya', () => {
    expect(targetsFrom(origen, subjects({ base: 'admin' }))).toEqual([
      'con-lista',
      'sin-lista',
    ])
  })
})

describe('resolveStateTargets — la clave logistics.state.transition.any (R2)', () => {
  it('quien la tiene salta la lista de la fase y la de la transición; sin ella, no', () => {
    expect(targetsFrom(origen, subjects({ base: 'advisor' }))).toEqual([])
    expect(
      targetsFrom(origen, subjects({ base: 'advisor', any: true })),
    ).toEqual(['con-lista', 'sin-lista'])
  })

  it('no salta el grafo ni el destino inactivo: sólo se ofrecen destinos con transición desde la fase actual', () => {
    const inactiva = state('inactiva', ['owner', 'admin'], {
      is_active: false,
    })
    const sinCamino = state('sin-camino', ['owner', 'admin'])
    const ids = resolveStateTargets({
      allStates: [...ALL, inactiva, sinCamino],
      transitions: [...TRANSITIONS, transition('origen', 'inactiva', null)],
      currentState: origen,
      grants: NO_STATE_ROLE_GRANTS,
      subjects: subjects({ base: 'advisor', any: true }),
    }).map((st) => st.id)
    expect(ids).toEqual(['con-lista', 'sin-lista'])
  })

  it('con el vehículo sin fase, la clave sólo abre los estados iniciales', () => {
    expect(targetsFrom(null, subjects({ base: 'advisor', any: true }))).toEqual(
      ['inicial'],
    )
  })

  it('la perspectiva sólo restringe: la clave real no se ofrece si la perspectiva simulada no la tiene', () => {
    expect(
      targetsFrom(
        origen,
        subjects({ base: 'advisor', any: true }, { role: 'advisor' }),
      ),
    ).toEqual([])
    expect(
      targetsFrom(
        origen,
        subjects(
          { base: 'advisor', any: true },
          { role: 'advisor', any: true },
        ),
      ),
    ).toEqual(['con-lista', 'sin-lista'])
  })
})

describe('resolveStateTargets — la perspectiva cambia lo que ve la UI, no lo que decide el servidor', () => {
  it('un dueño simulando «asesor» deja de ver lo que el asesor no puede mover', () => {
    expect(targetsFrom(origen, subjects({ base: 'owner' }))).toEqual([
      'con-lista',
      'sin-lista',
    ])
    expect(targetsFrom(origen, subjects({ base: 'owner' }, 'advisor'))).toEqual(
      [],
    )
  })

  it('simular el rol adicional muestra lo que ese rol tiene concedido', () => {
    const g = grants({ transitions: { 'origen->con-lista': ['repuestos'] } })
    expect(
      targetsFrom(
        origen,
        subjects({ base: 'advisor', extra: ['repuestos'] }, 'repuestos'),
        g,
      ),
    ).toEqual(['con-lista'])
  })

  it('nunca amplía: simular un rol con concesiones que la persona real no tiene no le ofrece nada', () => {
    const g = grants({ transitions: { 'origen->con-lista': ['repuestos'] } })
    // Asesor SIN el rol «repuestos» (lo domina, así que podría simularlo).
    expect(
      targetsFrom(origen, subjects({ base: 'advisor' }, 'repuestos'), g),
    ).toEqual([])
  })
})

describe('resolveStateTargets — lo de siempre', () => {
  it('no ofrece un destino inactivo aunque el rol pase', () => {
    const jubilada = state('con-lista', ['owner', 'admin', 'advisor'], {
      is_active: false,
    })
    expect(
      resolveStateTargets({
        allStates: [origen, jubilada, sinLista],
        transitions: TRANSITIONS,
        currentState: origen,
        grants: NO_STATE_ROLE_GRANTS,
        subjects: subjects({ base: 'owner' }),
      }).map((st) => st.id),
    ).toEqual(['sin-lista'])
  })

  it('respeta el orden del catálogo, no el de las transiciones', () => {
    expect(
      resolveStateTargets({
        allStates: [origen, sinLista, conLista],
        transitions: TRANSITIONS,
        currentState: origen,
        grants: NO_STATE_ROLE_GRANTS,
        subjects: subjects({ base: 'owner' }),
      }).map((st) => st.id),
    ).toEqual(['sin-lista', 'con-lista'])
  })
})

describe('indexStateRoleGrants', () => {
  it('agrupa por fase y por transición, con el embed como objeto o como array', () => {
    const g = indexStateRoleGrants({
      states: [
        { state_id: 's1', role: { key: 'a' } },
        { state_id: 's1', role: [{ key: 'b' }] },
        { state_id: 's2', role: null },
      ],
      transitions: [{ transition_id: 't1', role: { key: 'a' } }],
    })
    expect(g.byState.get('s1')).toEqual(['a', 'b'])
    expect(g.byState.has('s2')).toBe(false)
    expect(g.byTransition.get('t1')).toEqual(['a'])
  })
})
