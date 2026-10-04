import fs from 'node:fs'
import path from 'node:path'

import type {
  UserRole,
  VehicleState,
  VehicleStateTransition,
} from '@/types/database'
import type { StateRoleGrants } from '@/features/vehiculos/lib/state-targets'

/**
 * Lector de `docs/rbac/baseline.csv` para los tests que contrastan un espejo
 * de TypeScript contra lo que `change_vehicle_state()` decidió en la corrida
 * de rbac-smoke: el catálogo de fases y transiciones (sección `state_catalog`)
 * y la matriz transición × rol (sección `state_transition`). Lo comparten
 * `state-targets.baseline.test.ts` y `role-flows.baseline.test.ts`.
 *
 * Los ids son los nombres: la baseline identifica cada fase por su nombre y
 * cada transición por «origen -> destino».
 */

const BASELINE = path.resolve(import.meta.dirname, '../docs/rbac/baseline.csv')

export const SYSTEM_ACTORS = ['owner', 'admin', 'advisor'] as const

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

export type Transition = Pick<
  VehicleStateTransition,
  'id' | 'from_state_id' | 'to_state_id' | 'allowed_roles'
>

export interface MatrixCase {
  actor: string
  from: string | null
  to: string
  outcome: string
}

export function loadBaseline(): {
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

/**
 * Qué cuenta como «el gate de rol pasó»: `allowed` y los rechazos que llegan
 * DESPUÉS del gate (`allowed_missing_docs`/`allowed_missing_data`).
 */
export const GATE_PASSED: ReadonlySet<string> = new Set([
  'allowed',
  'allowed_missing_docs',
  'allowed_missing_data',
])

/** Lo que el gate de rol rechaza, o que no es una entrada (fase inactiva). */
export const NOT_OFFERED: ReadonlySet<string> = new Set([
  'role_denied',
  'unreachable:inactive_dest',
])
