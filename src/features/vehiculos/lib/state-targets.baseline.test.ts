import { describe, expect, it } from 'vitest'

import {
  GATE_PASSED,
  loadBaseline,
  NOT_OFFERED,
  SYSTEM_ACTORS,
} from '../../../../test/rbac-baseline'
import { resolveStateTargets } from './state-targets'

/**
 * El espejo contra la matriz: `resolveStateTargets` tiene que ofrecer
 * EXACTAMENTE los destinos que `change_vehicle_state()` deja pasar por su
 * gate de rol, caso por caso, para los tres roles de sistema (A7 de
 * `docs/DECISIONES.md` › «Repuestos»; paso 4 de la Fase 6 de
 * `docs/DECISIONES.md` › «Base, RLS y permisos»).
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
