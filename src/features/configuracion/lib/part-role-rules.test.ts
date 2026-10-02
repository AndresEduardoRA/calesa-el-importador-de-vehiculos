import { describe, expect, it } from 'vitest'
import type { FlowRoleGrants } from './flow-role-rules'
import {
  describePartRule,
  nobodyCanMoveMessage,
  nobodyCanMoveTo,
  partPhaseRoleIds,
} from './part-role-rules'

function role(id: string, name: string, isSystem = false) {
  return {
    id,
    key: id,
    name,
    isSystem,
    isDominated: true,
    missingPermissions: [],
  }
}

const grants: FlowRoleGrants = {
  roles: [
    role('r-adv', 'Asesor', true),
    role('r-enc', 'Encargado de repuestos'),
    role('r-aud', 'Auditor'),
  ],
  byState: { s1: ['r-enc'], s2: [] },
  byTransition: {},
  // Dos personas con parts.item.advance: una es Asesor + Encargado, otra sólo Asesor.
  advanceHolders: [['r-adv', 'r-enc'], ['r-adv']],
}

describe('la regla de roles de repuestos (§4.3)', () => {
  it('lee los roles concedidos en la fase; sin filas, vacío', () => {
    expect(partPhaseRoleIds('s1', grants)).toEqual(['r-enc'])
    expect(partPhaseRoleIds('s2', grants)).toEqual([])
    expect(partPhaseRoleIds('desconocida', grants)).toEqual([])
  })

  it('sin filas no hay restricción, así que nadie queda afuera', () => {
    expect(nobodyCanMoveTo([], grants)).toBe(false)
  })

  it('con filas, alcanza con que UNA persona con la clave tenga UNO de los roles', () => {
    expect(nobodyCanMoveTo(['r-enc'], grants)).toBe(false)
    expect(nobodyCanMoveTo(['r-aud', 'r-adv'], grants)).toBe(false)
  })

  it('«nadie puede mover hasta acá»: restringida a roles que ninguna persona con la clave tiene', () => {
    expect(nobodyCanMoveTo(['r-aud'], grants)).toBe(true)
    expect(
      nobodyCanMoveMessage({
        stateName: 'COMPRANDO',
        roleIds: ['r-aud'],
        grants,
      }),
    ).toBe(
      'Nadie puede mover repuestos hasta «COMPRANDO»: el rol «Auditor» no lo tiene ninguna persona que tenga el permiso de mover repuestos de fase.',
    )
    expect(
      nobodyCanMoveMessage({
        stateName: 'COMPRANDO',
        roleIds: ['r-aud', 'r-enc'],
        grants,
      }),
    ).toBeNull()
  })

  it('con dos roles muertos, el aviso va en plural', () => {
    const dead: FlowRoleGrants = {
      ...grants,
      roles: [...grants.roles, role('r-x', 'Contador')],
      advanceHolders: [['r-adv']],
    }
    expect(
      nobodyCanMoveMessage({
        stateName: 'ENTREGADO',
        roleIds: ['r-aud', 'r-x'],
        grants: dead,
      }),
    ).toBe(
      'Nadie puede mover repuestos hasta «ENTREGADO»: los roles «Auditor» y «Contador» no los tiene ninguna persona que tenga el permiso de mover repuestos de fase.',
    )
  })

  it('si no se sabe quién tiene la clave (advanceHolders ausente) no se inventa un aviso', () => {
    expect(nobodyCanMoveTo(['r-aud'], {})).toBe(false)
  })

  it('si nadie tiene la clave, cualquier restricción deja la fase sin nadie', () => {
    expect(nobodyCanMoveTo(['r-enc'], { advanceHolders: [] })).toBe(true)
  })

  it('describe la regla en una frase, sin exención por rol base', () => {
    expect(describePartRule([], grants)).toBe(
      'Cualquiera que tenga el permiso de mover repuestos de fase.',
    )
    expect(describePartRule(['r-enc'], grants)).toBe(
      'Quien tenga el permiso de mover repuestos de fase y además el rol «Encargado de repuestos».',
    )
    expect(describePartRule(['r-enc', 'r-aud'], grants)).toBe(
      'Quien tenga el permiso de mover repuestos de fase y además alguno de los roles «Auditor» y «Encargado de repuestos».',
    )
  })
})
