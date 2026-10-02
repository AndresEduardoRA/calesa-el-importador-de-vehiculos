import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import type {
  UserRole,
  VehicleState,
  VehicleStateTransition,
} from '@/types/database'
import { resolveStateTargets, type StateRoleGrants } from './state-targets'

/**
 * El espejo contra la matriz: `resolveStateTargets` tiene que ofrecer
 * EXACTAMENTE los destinos que `change_vehicle_state()` deja pasar por su
 * gate de rol, caso por caso, para los tres roles de sistema (A7 de
 * docs/repuestos-y-flujos.md §4.2, §12; paso 4 de la Fase 6 de
 * docs/rbac/00-diseno-rbac.md).
 *
 * LA FUENTE ES LA BASELINE DE rbac-smoke, no un catálogo armado a mano:
 * `docs/rbac/baseline.csv` trae la configuración (sección `state_catalog`) y
 * lo que la base decidió con ella (sección `state_transition`, ASSERT 4), las
 * dos medidas en la misma corrida contra el seed. Si alguien cambia el seed o
 * la regla del RPC y regenera la baseline, este test se entera solo.
 *
 * Qué cuenta como «el gate de rol pasó»: `allowed` y los rechazos que llegan
 * DESPUÉS del gate (`allowed_missing_docs`/`allowed_missing_data`: el destino
 * se ofrece y la UI lo atenúa con el motivo). `role_denied` y
 * `unreachable:inactive_dest` no se ofrecen. `advisor_blocked` queda afuera:
 * `requireProfile()` lo manda a `/bloqueado` antes de que ninguna página
 * llame al espejo.
 */

const BASELINE = path.resolve(
  import.meta.dirname,
  '../../../../docs/rbac/baseline.csv',
)

const SYSTEM_ACTORS = ['owner', 'admin', 'advisor'] as const

/** `{owner;admin}` → `['owner','admin']`, `{}` → `[]`, `null` → `null`. */
function parseRoles(raw: string): UserRole[] | null {
  if (raw === 'null') {
    return null
  }
  const inner = raw.replace(/^\{/, '').replace(/\}$/, '')
  return inner === '' ? [] : (inner.split(';') as UserRole[])
}

function note(fields: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of (fields[8] ?? '').split(' ')) {
    const [k, v] = part.split('=')
    if (k && v != null) {
      out[k] = v
    }
  }
  return out
}

function state(name: string, overrides: Partial<VehicleState>): VehicleState {
  return {
    id: name,
    name,
    description: null,
    color: '#000000',
    icon: null,
    is_initial: false,
    is_final: false,
    allowed_roles: [],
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

type Transition = Pick<
  VehicleStateTransition,
  'id' | 'from_state_id' | 'to_state_id' | 'allowed_roles'
>

interface MatrixCase {
  actor: string
  from: string | null
  to: string
  outcome: string
}

function loadBaseline(): {
  states: VehicleState[]
  transitions: Transition[]
  grants: StateRoleGrants
  grantCounts: Record<string, number>
  matrix: MatrixCase[]
} {
  const lines = fs.readFileSync(BASELINE, 'utf8').split('\n')
  const states: VehicleState[] = []
  const transitions: Transition[] = []
  const byState = new Map<string, string[]>()
  const byTransition = new Map<string, string[]>()
  const grantCounts: Record<string, number> = {}
  const matrix: MatrixCase[] = []

  for (const line of lines) {
    const fields = line.split(',')
    const [section, actor, object, op, outcome] = fields
    if (section === 'state_catalog' && op === 'vehicle_state') {
      const n = note(fields)
      states.push(
        state(object as string, {
          allowed_roles: parseRoles(n.allowed_roles as string) ?? [],
          is_active: n.is_active === 'true',
          is_initial: n.is_initial === 'true',
        }),
      )
    } else if (
      section === 'state_catalog' &&
      op === 'vehicle_state_transition'
    ) {
      const [from, to] = (object as string).split(' -> ')
      transitions.push({
        id: object as string,
        from_state_id: from as string,
        to_state_id: to as string,
        allowed_roles: parseRoles(note(fields).allowed_roles as string),
      })
    } else if (section === 'state_catalog' && op === 'count') {
      grantCounts[object as string] = Number(fields[5])
    } else if (
      section === 'state_catalog' &&
      op === 'vehicle_state_allowed_role'
    ) {
      const id = object as string
      byState.set(id, [...(byState.get(id) ?? []), fields[5] as string])
    } else if (
      section === 'state_catalog' &&
      op === 'vehicle_state_transition_allowed_role'
    ) {
      const id = object as string
      byTransition.set(id, [
        ...(byTransition.get(id) ?? []),
        fields[5] as string,
      ])
    } else if (section === 'state_transition') {
      const [from, to] = (object as string).split(' -> ')
      matrix.push({
        actor: actor as string,
        from: from === '(inicial)' ? null : (from as string),
        to: to as string,
        outcome: outcome as string,
      })
    }
  }
  return {
    states,
    transitions,
    grants: { byState, byTransition },
    grantCounts,
    matrix,
  }
}

const GATE_PASSED = new Set([
  'allowed',
  'allowed_missing_docs',
  'allowed_missing_data',
])
const NOT_OFFERED = new Set(['role_denied', 'unreachable:inactive_dest'])

function offered(
  baseline: ReturnType<typeof loadBaseline>,
  actor: string,
  from: string | null,
): Set<string> {
  const currentState =
    from == null ? null : (baseline.states.find((s) => s.id === from) ?? null)
  return new Set(
    resolveStateTargets({
      allStates: baseline.states,
      transitions: baseline.transitions,
      currentState,
      grants: baseline.grants,
      // Los actores de ASSERT 4 son el primer perfil de cada rol del seed:
      // sólo tienen su rol de sistema, y nadie simula una perspectiva.
      subjects: {
        real: { baseRole: actor, roleKeys: [actor] },
        perspective: null,
      },
    }).map((s) => s.id),
  )
}

describe('resolveStateTargets reproduce la matriz transición × rol de la baseline', () => {
  const baseline = loadBaseline()

  it('la baseline trae catálogo y matriz (si no, el test no estaría verificando nada)', () => {
    expect(baseline.states.length).toBeGreaterThan(10)
    expect(baseline.transitions.length).toBeGreaterThan(10)
    // Las dos tablas puente se cuentan aunque estén vacías: sin la línea, el
    // test no sabría si leyó «cero concesiones» o una baseline vieja.
    expect(Object.keys(baseline.grantCounts).sort()).toEqual([
      'vehicle_state_allowed_roles',
      'vehicle_state_transition_allowed_roles',
    ])
    for (const actor of SYSTEM_ACTORS) {
      expect(baseline.matrix.filter((c) => c.actor === actor)).toHaveLength(
        baseline.transitions.length +
          baseline.states.filter((s) => s.is_initial && s.is_active).length,
      )
    }
  })

  it.each(SYSTEM_ACTORS)(
    '%s: cada destino se ofrece si y sólo si el RPC lo deja pasar por el gate de rol',
    (actor) => {
      const mismatches: string[] = []
      for (const c of baseline.matrix.filter((m) => m.actor === actor)) {
        if (!GATE_PASSED.has(c.outcome) && !NOT_OFFERED.has(c.outcome)) {
          mismatches.push(
            `${c.from ?? '(inicial)'} -> ${c.to}: outcome inesperado ${c.outcome}`,
          )
          continue
        }
        const expected = GATE_PASSED.has(c.outcome)
        const got = offered(baseline, actor, c.from).has(c.to)
        if (got !== expected) {
          mismatches.push(
            `${c.from ?? '(inicial)'} -> ${c.to}: RPC=${c.outcome}, espejo=${got ? 'lo ofrece' : 'no lo ofrece'}`,
          )
        }
      }
      expect(mismatches).toEqual([])
    },
  )
})
