import { describe, expect, it } from 'vitest'

import {
  GATE_PASSED,
  loadBaseline,
  NOT_OFFERED,
  SYSTEM_ACTORS,
} from '../../../../test/rbac-baseline'
import {
  describeRoleInFlows,
  type RoleFlowsData,
  type UsaPhaseVerdict,
} from './role-flows'

/**
 * R1 de `docs/DECISIONES.md` › «Flujos por origen»: el detalle de «Mover» de USA
 * que muestra `/configuracion/roles` tiene que coincidir, caso por caso, con lo
 * que `change_vehicle_state()` decidió en la matriz de `state_transition` de
 * rbac-smoke, para los tres roles de sistema.
 *
 * Como en `state-targets.baseline.test.ts`, la FUENTE ES LA BASELINE
 * (`docs/rbac/baseline.csv`): el catálogo y la matriz salieron de la misma
 * corrida contra el seed. Si alguien cambia el seed o la regla del RPC y
 * regenera la baseline, este test se entera solo.
 *
 * Los ids de la baseline son los nombres, y el id de cada rol de sistema es su
 * `key`: las concesiones (que en el seed no hay ninguna) se indexan igual.
 */

const baseline = loadBaseline()

const data: RoleFlowsData = {
  usa: {
    phases: baseline.states.map((s, i) => ({
      id: s.id,
      name: s.name,
      allowed_roles: s.allowed_roles,
      is_active: s.is_active,
      is_initial: s.is_initial,
      sort_order: i,
    })),
    transitions: baseline.transitions,
    stateGrants: Object.fromEntries(baseline.grants.byState),
    transitionGrants: Object.fromEntries(baseline.grants.byTransition),
  },
  china: { phases: [], stateGrants: {} },
  parts: { phases: [], stateGrants: {} },
}

function describeSystemRole(key: string) {
  return describeRoleInFlows({
    role: { id: key, key, name: key, isSystem: true, permissionKeys: [] },
    data,
    roleNames: {},
    permissionNames: {},
  })
}

function usaPhases(key: string): UsaPhaseVerdict[] {
  const row = describeSystemRole(key).rows.find((r) => r.flow === 'usa')
  return (row?.move.phases ?? []) as UsaPhaseVerdict[]
}

describe('el detalle de «Mover» de USA reproduce la matriz de state_transition', () => {
  it('la baseline trae catálogo y matriz (si no, el test no estaría verificando nada)', () => {
    expect(baseline.states.length).toBeGreaterThan(10)
    for (const actor of SYSTEM_ACTORS) {
      expect(baseline.matrix.filter((c) => c.actor === actor)).toHaveLength(
        baseline.transitions.length +
          baseline.states.filter((s) => s.is_initial && s.is_active).length,
      )
    }
  })

  it.each(SYSTEM_ACTORS)(
    '%s: cada entrada a cada fase pasa si y sólo si el RPC la deja pasar por el gate de rol',
    (actor) => {
      const phases = usaPhases(actor)
      const mismatches: string[] = []
      for (const c of baseline.matrix.filter((m) => m.actor === actor)) {
        if (!GATE_PASSED.has(c.outcome) && !NOT_OFFERED.has(c.outcome)) {
          mismatches.push(
            `${c.from} -> ${c.to}: outcome inesperado ${c.outcome}`,
          )
          continue
        }
        // Una fase inactiva no se lista (el RPC la rechaza como destino).
        if (c.outcome === 'unreachable:inactive_dest') {
          expect(phases.some((p) => p.id === c.to)).toBe(false)
          continue
        }
        const entry = phases
          .find((p) => p.id === c.to)
          ?.entries.find((e) =>
            c.from == null
              ? e.transitionId === null
              : e.transitionId === `${c.from} -> ${c.to}`,
          )
        if (entry == null) {
          mismatches.push(`${c.from ?? '(inicial)'} -> ${c.to}: sin entrada`)
        } else if (entry.passes !== GATE_PASSED.has(c.outcome)) {
          mismatches.push(
            `${c.from ?? '(inicial)'} -> ${c.to}: RPC=${c.outcome}, bloque=${entry.passes ? 'pasa' : 'no pasa'}`,
          )
        }
      }
      expect(mismatches).toEqual([])
    },
  )

  it.each(SYSTEM_ACTORS)(
    '%s: las fases a las que dice llegar son exactamente aquellas con alguna entrada que el RPC deja pasar',
    (actor) => {
      const expected = new Set(
        baseline.matrix
          .filter((c) => c.actor === actor && GATE_PASSED.has(c.outcome))
          .map((c) => c.to),
      )
      const reached = new Set(
        usaPhases(actor)
          .filter((p) => p.reachable)
          .map((p) => p.id),
      )
      expect(reached).toEqual(expected)
    },
  )

  it('dueño y admin dicen «Siempre» por ser dueño o admin; el asesor, el conteo de fases', () => {
    for (const actor of ['owner', 'admin']) {
      const move = describeSystemRole(actor).rows[0]?.move
      expect(move?.label).toBe('Siempre')
      expect(move?.source).toEqual({
        kind: 'role',
        text: `Por ser ${actor === 'owner' ? 'dueño' : 'admin'}`,
      })
    }
    const advisor = describeSystemRole('advisor').rows[0]?.move
    expect(advisor?.label).toMatch(/^Hasta \d+ de \d+ fases$|^Ninguna$/)
    expect(advisor?.reached).toBe(
      usaPhases('advisor').filter((p) => p.reachable).length,
    )
    expect(advisor?.total).toBe(
      baseline.states.filter((s) => s.is_active).length,
    )
  })
})
