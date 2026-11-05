import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  sqlFunction,
  sqlTrigger,
  stateTransitionMatrixProbe,
  tablePoliciesWithoutLock,
  vehicleTransitionRolesProbe,
} from '../../../../test/sql-parity/catalog'
import type { StateTransitionOutcome } from '../../../../test/sql-parity/state-transition-matrix-probe'

/**
 * A7 de `docs/repuestos-y-flujos.md` (§4.2, §12): roles adicionales en el
 * flujo de vehículos, la parte de base. Dos redes en una:
 *
 * - LO QUE NO CAMBIA. Con las tablas puente vacías —producción, sin
 *   backfill— la matriz (transición × actor) de `change_vehicle_state()` es
 *   la de antes de A7 caso por caso, con el MENSAJE COMPLETO y el SQLSTATE.
 *   La referencia es una foto congelada antes de aplicar la migración
 *   (`state-transition-matrix.pre-a7.json`), no algo que se regenere: si esto
 *   falla, cambió lo que la base decide para alguien que ya usa el sistema.
 * - LO NUEVO, por comportamiento (`vehicle-transition-roles-probe.ts`, con
 *   las RPC reales): conceder mueve, sin concesión no; la transición sin
 *   lista propia usa la fase; dominancia; roles de sistema; borrar un rol
 *   concedido.
 *
 * Lee el catálogo congelado en `test/sql-parity/schema-snapshot.json`: no
 * necesita la base levantada.
 */

const FROZEN = path.resolve(
  import.meta.dirname,
  '../../../../test/sql-parity/state-transition-matrix.pre-a7.json',
)

const DENIED = {
  sqlstate: 'P0001',
  message: 'Tu rol no tiene permiso para esta transición',
}
const OK = { sqlstate: null, message: null }

describe('A7: con las tablas puente vacías, change_vehicle_state decide lo mismo que antes', () => {
  const frozen = JSON.parse(fs.readFileSync(FROZEN, 'utf8')) as {
    matrix: Record<string, StateTransitionOutcome>
  }
  const probe = stateTransitionMatrixProbe()

  it('la base sondeada tiene las dos tablas puente y están vacías (como nacen en producción)', () => {
    expect(probe.bridgeRows).toEqual({ states: 0, transitions: 0 })
  })

  it('la foto congelada no está vacía (si no, el test no compararía nada)', () => {
    expect(Object.keys(frozen.matrix).length).toBeGreaterThan(100)
  })

  it('cada (actor, transición): mismo SQLSTATE y mismo mensaje, byte a byte', () => {
    expect(probe.matrix).toEqual(frozen.matrix)
  })
})

describe('A7: roles adicionales, por comportamiento', () => {
  const p = vehicleTransitionRolesProbe()

  it('sin concesión, el asesor con el rol adicional recibe el rechazo de siempre', () => {
    expect(p.noGrant).toEqual(DENIED)
  })

  it('un rol adicional concedido en la transición mueve el vehículo; otro asesor sin ese rol, no', () => {
    expect(p.grantedTransition).toEqual(OK)
    expect(p.otherAdvisorWithoutRole).toEqual(DENIED)
  })

  it('si la transición tiene lista propia, la concesión de la fase destino no cuenta', () => {
    expect(p.phaseGrantIgnoredWithOwnList).toEqual(DENIED)
  })

  it('la transición sin lista propia usa la de la fase: su enum y sus concesiones', () => {
    // Fase '{}': nadie salvo owner/admin — no «cualquiera».
    expect(p.inheritsDenied).toEqual(DENIED)
    expect(p.inheritsGranted).toEqual(OK)
    // Volver a «usar la regla de la fase» deja NULL y sin filas, y el enum de
    // la fase («con lista» incluye advisor) pasa a mandar.
    expect(p.resetToPhaseRule).toEqual({
      allowedRolesNull: true,
      bridgeRows: 0,
    })
    expect(p.afterResetInheritsPhase).toEqual(OK)
  })

  it('filas puente en una transición sin lista propia se rechazan (no tendrían efecto)', () => {
    expect(p.rowsWithoutOwnList).toEqual({
      sqlstate: '22023',
      message:
        'La transición «Sonda A7 origen → Sonda A7 sin lista» usa la regla de la fase: para darle roles adicionales propios, primero tiene que tener su propia lista de roles permitidos.',
    })
  })

  it('conceder un rol que no dominás falla con 42501 y un mensaje que nombra el rol y la clave', () => {
    expect(p.nonDominatedGrant).toEqual({
      sqlstate: '42501',
      message:
        'No podés darle a «Sonda A7 no dominado» poder de avance en «Sonda A7 origen → Sonda A7 con lista»: ese rol tiene permisos que vos no tenés (rbac.role.read).',
    })
    expect(p.nonDominatedGrantWroteNothing).toBe(true)
  })

  it('quitarle la concesión a un rol que no dominás también falla', () => {
    expect(p.nonDominatedRemoval).toEqual({
      sqlstate: '42501',
      message:
        'No podés quitarle a «Sonda A7 no dominado» el poder de avance en «Sonda A7 sin lista»: ese rol tiene permisos que vos no tenés (rbac.role.read).',
    })
  })

  it('conceder un rol de sistema falla por el trigger, con la RPC y con un INSERT directo', () => {
    const msg = (name: string) =>
      `El rol de sistema «${name}» no se concede como rol adicional: dueño, administrador y asesor se configuran con los roles permitidos de la fase o de la transición.`
    // El nombre es el que tiene el rol en la base (en producción «Asesor» y «Admin»).
    expect(p.systemRoleViaRpc).toEqual({
      sqlstate: '23514',
      message: msg(p.systemRoleNames.advisor),
    })
    expect(p.systemRoleDirectInsert).toEqual({
      sqlstate: '23514',
      message: msg(p.systemRoleNames.admin),
    })
  })

  it('borrar un rol con concesiones da un mensaje claro, no el 23503 de la FK', () => {
    // Sin la precuenta saldría esto:
    expect(p.deleteRoleRawFk.sqlstate).toBe('23503')
    expect(p.deleteRoleWithGrants).toEqual({
      sqlstate: 'P0001',
      message:
        'El rol "Sonda A7 borrable" puede mover vehículos en el flujo (Sonda A7 origen → Sonda A7 con lista): quitale esas concesiones antes de borrarlo.',
    })
    expect(p.deleteRoleAfterRemovingGrants).toEqual(OK)
  })

  it('sin logistics.state_config.write no se concede nada, y nadie escribe las tablas por fuera de la RPC', () => {
    expect(p.advisorCannotGrant).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para configurar el flujo de vehículos.',
    })
    expect(p.directWriteDenied).toEqual({
      sqlstate: '42501',
      message: 'permission denied for table vehicle_state_allowed_roles',
    })
  })

  it('cada cambio queda auditado con nombres, y repetir la misma regla no audita', () => {
    expect(p.auditTransition).toEqual({
      oldAllowedRoles: ['owner', 'admin'],
      newAllowedRoles: ['owner', 'admin'],
      oldExtraRoles: [],
      newExtraRoles: ['Sonda A7 concedido'],
    })
    expect(p.auditState).toEqual({
      oldExtraRoles: [],
      newExtraRoles: ['Sonda A7 concedido'],
    })
    expect(p.idempotentNoAudit).toBe(true)
  })
})

describe('A7: lo que la red de texto puede fijar', () => {
  it('change_vehicle_state conserva la firma y decide con los roles REALES: la perspectiva no llega a la base', () => {
    const fn = sqlFunction('change_vehicle_state')
    expect(fn.args).toBe('p_vehicle_id uuid, p_to_state_id uuid, p_note text')
    expect(fn.src).toMatch(/ur\.user_id = auth\.uid\(\)/)
    expect(fn.src).toMatch(/vehicle_state_transition_allowed_roles/)
    expect(fn.src).toMatch(/vehicle_state_allowed_roles/)
    expect(fn.src).not.toMatch(/perspective|my_effective_permissions/)
    // El rechazo de siempre, byte a byte, es el ÚNICO de la rama de rol.
    expect(
      fn.src.match(/Tu rol no tiene permiso para esta transición/g),
    ).toHaveLength(1)
  })

  it('las dos RPC de concesión: DEFINER, gate de la clave y dominancia', () => {
    for (const name of [
      'set_vehicle_state_allowed_roles',
      'set_vehicle_transition_roles',
    ]) {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner).toBe(true)
      expect(fn.config).toContain('search_path=public')
      expect(fn.src).toMatch(
        /has_permission\('logistics\.state_config\.write'\)/,
      )
      expect(fn.src).toMatch(/rbac_role_is_dominated_by_me\(v_role\.id\)/)
    }
    expect(sqlFunction('set_vehicle_transition_roles').args).toBe(
      'p_id uuid, p_allowed_roles user_role[], p_role_ids uuid[]',
    )
  })

  it('el trigger de roles de sistema cubre las dos tablas puente', () => {
    for (const [trigger, table] of [
      [
        'trg_vehicle_state_allowed_roles_not_system',
        'vehicle_state_allowed_roles',
      ],
      [
        'trg_vehicle_state_transition_allowed_roles_not_system',
        'vehicle_state_transition_allowed_roles',
      ],
    ] as const) {
      expect(sqlTrigger(trigger)).toEqual({
        table,
        timing: 'BEFORE',
        events: ['INSERT', 'UPDATE'],
        execFunction: 'enforce_vehicle_state_role_grant_not_system',
        enabled: true,
      })
    }
  })

  it('las tablas puente sólo tienen una política, de lectura: no hay puerta de escritura que saltee la dominancia', () => {
    for (const table of [
      'vehicle_state_allowed_roles',
      'vehicle_state_transition_allowed_roles',
    ]) {
      expect(tablePoliciesWithoutLock(table)).toEqual([
        { name: `${table}: leer`, command: 'SELECT', permissive: 'PERMISSIVE' },
      ])
    }
  })

  it('rbac_delete_role cuenta las concesiones de las dos tablas antes de borrar', () => {
    const { src } = sqlFunction('rbac_delete_role')
    expect(src).toMatch(/vehicle_state_allowed_roles/)
    expect(src).toMatch(/vehicle_state_transition_allowed_roles/)
    expect(src).toMatch(/quitale esas concesiones antes de borrarlo/)
  })
})
