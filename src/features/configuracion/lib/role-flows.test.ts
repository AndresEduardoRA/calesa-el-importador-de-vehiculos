import { describe, expect, it } from 'vitest'

import {
  describeRoleInFlows,
  type RoleFlowsData,
  type RoleFlowsRole,
  type UsaPhaseVerdict,
} from './role-flows'

const NAMES = {
  'logistics.read.all': 'Ver la logística de todos los vehículos',
  'logistics.state_config.write': 'Configurar el flujo de vehículos',
  'logistics.state.transition.any': 'Mover vehículos USA en cualquier fase',
  'parts.project.read': 'Ver repuestos',
  'flows.parts.write': 'Configurar el flujo de repuestos',
  'parts.item.advance': 'Mover repuestos de fase',
}

function phase(
  id: string,
  over: Partial<RoleFlowsData['usa']['phases'][number]> = {},
) {
  return {
    id,
    name: id,
    allowed_roles: ['owner', 'admin'] as ('owner' | 'admin' | 'advisor')[],
    is_active: true,
    is_initial: false,
    sort_order: 0,
    ...over,
  }
}

/** A (inicial) → B → C, y A → C con lista propia. */
const DATA: RoleFlowsData = {
  usa: {
    phases: [
      phase('A', { is_initial: true, sort_order: 1 }),
      phase('B', { sort_order: 2 }),
      phase('C', { sort_order: 3 }),
      phase('Vieja', { is_active: false, sort_order: 4 }),
    ],
    transitions: [
      { id: 'A>B', from_state_id: 'A', to_state_id: 'B', allowed_roles: null },
      { id: 'B>C', from_state_id: 'B', to_state_id: 'C', allowed_roles: null },
      {
        id: 'A>C',
        from_state_id: 'A',
        to_state_id: 'C',
        allowed_roles: ['advisor'],
      },
    ],
    stateGrants: {},
    transitionGrants: {},
  },
  parts: {
    phases: [
      { id: 'p1', name: 'Pedido', isActive: true, sortOrder: 1 },
      { id: 'p2', name: 'En bodega', isActive: true, sortOrder: 2 },
      { id: 'p3', name: 'Entregado', isActive: true, sortOrder: 3 },
      { id: 'p4', name: 'Vieja', isActive: false, sortOrder: 4 },
    ],
    stateGrants: {},
  },
}

const additive = (over: Partial<RoleFlowsRole> = {}): RoleFlowsRole => ({
  id: 'r-extra',
  key: 'logistica',
  name: 'Encargado de logística',
  isSystem: false,
  permissionKeys: [],
  ...over,
})

function describe_(role: RoleFlowsRole, data: RoleFlowsData = DATA) {
  return describeRoleInFlows({
    role,
    data,
    roleNames: {
      'r-extra': 'Encargado de logística',
      'r-rep': 'Encargado de repuestos',
    },
    permissionNames: NAMES,
  })
}

const usa = (d: ReturnType<typeof describe_>) =>
  d.rows.find((r) => r.flow === 'usa')!
const parts = (d: ReturnType<typeof describe_>) =>
  d.rows.find((r) => r.flow === 'parts')!

describe('describeRoleInFlows · USA', () => {
  it('sólo dos flujos: China llega con C1', () => {
    expect(describe_(additive()).rows.map((r) => r.flow)).toEqual([
      'usa',
      'parts',
    ])
  })

  it('un rol aditivo sin concesiones no mueve nada: «Ninguna»', () => {
    const move = usa(describe_(additive())).move
    expect(move.label).toBe('Ninguna')
    expect(move.granted).toBe(false)
    expect(move.reached).toBe(0)
    // Las fases inactivas no cuentan.
    expect(move.total).toBe(3)
  })

  it('una concesión en una fase la muestra: sólo las entradas que siguen la regla de la fase', () => {
    const data: RoleFlowsData = {
      ...DATA,
      usa: { ...DATA.usa, stateGrants: { B: ['r-extra'], C: ['r-extra'] } },
    }
    const move = usa(describe_(additive(), data)).move
    const byId = Object.fromEntries(
      (move.phases as UsaPhaseVerdict[]).map((p) => [p.id, p]),
    )
    expect(byId.B?.reachable).toBe(true)
    expect(byId.B?.reason).toContain('Encargado de logística')
    // C: B>C sigue la regla de la fase (pasa); A>C tiene lista propia, y la
    // concesión de la fase no manda ahí.
    expect(byId.C?.entries.map((e) => [e.transitionId, e.passes])).toEqual([
      ['B>C', true],
      ['A>C', false],
    ])
    expect(byId.A?.reachable).toBe(false)
    expect(move.label).toBe('Hasta 2 de 3 fases')
    expect(move.source.kind).toBe('grants')
  })

  it('una concesión en una transición con lista propia manda ahí', () => {
    const data: RoleFlowsData = {
      ...DATA,
      usa: { ...DATA.usa, transitionGrants: { 'A>C': ['r-extra'] } },
    }
    const phases = usa(describe_(additive(), data)).move
      .phases as UsaPhaseVerdict[]
    expect(phases.find((p) => p.id === 'C')?.reachable).toBe(true)
    expect(phases.find((p) => p.id === 'B')?.reachable).toBe(false)
  })

  it('con todas las fases alcanzables dice «Todas las fases», no «Siempre»', () => {
    const data: RoleFlowsData = {
      ...DATA,
      usa: {
        ...DATA.usa,
        stateGrants: { A: ['r-extra'], B: ['r-extra'], C: ['r-extra'] },
        transitionGrants: { 'A>C': ['r-extra'] },
      },
    }
    const move = usa(describe_(additive(), data)).move
    expect(move.label).toBe('Todas las fases (3)')
  })

  it('el motivo de una fase cerrada nombra la lista que la cierra', () => {
    const phases = usa(describe_(additive())).move.phases
    expect(phases.find((p) => p.id === 'B')?.reason).toBe(
      'La lista de la fase es sólo dueño y admin',
    )
  })

  it('una fase sin ninguna transición que llegue se dice, también para el dueño', () => {
    const data: RoleFlowsData = {
      ...DATA,
      usa: {
        ...DATA.usa,
        phases: [...DATA.usa.phases, phase('Isla', { sort_order: 9 })],
      },
    }
    const owner = describe_(
      {
        id: 'owner',
        key: 'owner',
        name: 'Dueño',
        isSystem: true,
        permissionKeys: [],
      },
      data,
    )
    const isla = usa(owner).move.phases.find((p) => p.id === 'Isla')
    expect(isla?.reachable).toBe(false)
    expect(isla?.reason).toBe('Ninguna transición llega a esta fase')
    // El rol no la cambia: «Siempre» es de la regla de rol, no del grafo.
    expect(usa(owner).move.label).toBe('Siempre')
  })

  it('Ver: la fase de cada vehículo es de todos; la logística, por logistics.read.all', () => {
    const sin = usa(describe_(additive())).view
    expect(sin.label).toBe('Sólo los suyos')
    const con = usa(
      describe_(additive({ permissionKeys: ['logistics.read.all'] })),
    ).view
    expect(con.label).toBe('De todos')
    expect(con.source).toEqual({
      kind: 'key',
      key: 'logistics.read.all',
      name: NAMES['logistics.read.all'],
    })
  })

  it('Configurar: la clave logistics.state_config.write, con su nombre', () => {
    const row = usa(
      describe_(additive({ permissionKeys: ['logistics.state_config.write'] })),
    )
    expect(row.configure.granted).toBe(true)
    expect(usa(describe_(additive())).configure.granted).toBe(false)
  })

  it('la sección Logística se dice por rol: entra dueño/admin, no el asesor ni un aditivo', () => {
    const note = (r: RoleFlowsRole) => describe_(r).notes.join(' ')
    expect(
      note({
        id: 'a',
        key: 'admin',
        name: 'Admin',
        isSystem: true,
        permissionKeys: [],
      }),
    ).toContain('Este rol entra')
    expect(
      note({
        id: 'x',
        key: 'advisor',
        name: 'Asesor',
        isSystem: true,
        permissionKeys: [],
      }),
    ).toContain('Este rol no entra')
    expect(note(additive())).toContain('Este rol no entra')
  })

  it('un rol aditivo se marca como tal; uno de sistema no', () => {
    expect(describe_(additive()).additive).toBe(true)
    expect(
      describe_({
        id: 'o',
        key: 'owner',
        name: 'Dueño',
        isSystem: true,
        permissionKeys: [],
      }).additive,
    ).toBe(false)
  })
})

describe('describeRoleInFlows · Repuestos', () => {
  it('sin la clave de mover: «Falta la clave», sin detalle fase por fase', () => {
    const move = parts(describe_(additive())).move
    expect(move.label).toBe('Falta la clave')
    expect(move.granted).toBe(false)
    expect(move.phases).toEqual([])
    expect(move.source).toMatchObject({
      kind: 'key',
      key: 'parts.item.advance',
    })
  })

  it('con la clave y sin listas: todas las fases activas, sin exención por rol', () => {
    const owner = describe_({
      id: 'owner',
      key: 'owner',
      name: 'Dueño',
      isSystem: true,
      permissionKeys: ['parts.item.advance'],
    })
    expect(parts(owner).move.label).toBe('Todas las fases')
    expect(parts(owner).move.total).toBe(3)
    // Y sin la clave, el dueño tampoco mueve repuestos: no hay exención.
    const ownerSinClave = describe_({
      id: 'owner',
      key: 'owner',
      name: 'Dueño',
      isSystem: true,
      permissionKeys: [],
    })
    expect(parts(ownerSinClave).move.label).toBe('Falta la clave')
  })

  it('una fase restringida a otro rol cuenta como «restringida a otros roles» y nombra al rol', () => {
    const data: RoleFlowsData = {
      ...DATA,
      parts: { ...DATA.parts, stateGrants: { p3: ['r-rep'] } },
    }
    const move = parts(
      describe_(additive({ permissionKeys: ['parts.item.advance'] }), data),
    ).move
    expect(move.label).toBe('2 de 3 (1 restringida a otros roles)')
    expect(move.phases.find((p) => p.id === 'p3')).toMatchObject({
      reachable: false,
      reason: 'Restringida a Encargado de repuestos',
    })
  })

  it('si el rol está en la lista de la fase, llega', () => {
    const data: RoleFlowsData = {
      ...DATA,
      parts: { ...DATA.parts, stateGrants: { p3: ['r-extra'], p2: ['r-rep'] } },
    }
    const move = parts(
      describe_(additive({ permissionKeys: ['parts.item.advance'] }), data),
    ).move
    expect(move.phases.find((p) => p.id === 'p3')?.reachable).toBe(true)
    expect(move.phases.find((p) => p.id === 'p2')?.reachable).toBe(false)
  })

  it('con la clave pero ninguna fase alcanzable: «Ninguna»', () => {
    const data: RoleFlowsData = {
      ...DATA,
      parts: {
        ...DATA.parts,
        stateGrants: { p1: ['r-rep'], p2: ['r-rep'], p3: ['r-rep'] },
      },
    }
    const move = parts(
      describe_(additive({ permissionKeys: ['parts.item.advance'] }), data),
    ).move
    expect(move.label).toBe('Ninguna')
    expect(move.granted).toBe(false)
  })

  it('Ver y Configurar salen de parts.project.read y flows.parts.write', () => {
    const row = parts(
      describe_(
        additive({
          permissionKeys: ['parts.project.read', 'flows.parts.write'],
        }),
      ),
    )
    expect(row.view.granted).toBe(true)
    expect(row.configure.granted).toBe(true)
    expect(parts(describe_(additive())).view.granted).toBe(false)
  })
})

describe('describeRoleInFlows · USA · la clave de mover en cualquier fase (R2)', () => {
  const withKey = additive({
    permissionKeys: ['logistics.state.transition.any'],
  })

  it('un rol aditivo con la clave dice «Siempre (por la clave)» y nombra la clave', () => {
    const move = usa(describe_(withKey)).move
    expect(move.granted).toBe(true)
    expect(move.label).toBe('Siempre (por la clave)')
    expect(move.source).toEqual({
      kind: 'key',
      key: 'logistics.state.transition.any',
      name: 'Mover vehículos USA en cualquier fase',
    })
  })

  it('sin la clave el mismo rol sigue en «Ninguna»: la clave es lo único que cambia', () => {
    expect(usa(describe_(additive())).move.label).toBe('Ninguna')
  })

  it('con la clave llega a toda fase con camino desde otra: el motivo es la clave, aun donde la lista dice sólo dueño y admin', () => {
    const phases = usa(describe_(withKey)).move.phases as UsaPhaseVerdict[]
    const byId = Object.fromEntries(phases.map((p) => [p.id, p]))
    expect(byId.B?.reachable).toBe(true)
    expect(byId.B?.reason).toBe(
      'Por la clave «Mover vehículos USA en cualquier fase»',
    )
    expect(byId.C?.entries.map((e) => [e.transitionId, e.passes])).toEqual([
      ['B>C', true],
      ['A>C', true],
    ])
  })

  it('no salta el grafo: una fase a la que no llega ninguna transición sigue sin alcanzarse', () => {
    const data: RoleFlowsData = {
      ...DATA,
      usa: {
        ...DATA.usa,
        phases: [...DATA.usa.phases, phase('Isla', { sort_order: 9 })],
      },
    }
    const isla = usa(describe_(withKey, data)).move.phases.find(
      (p) => p.id === 'Isla',
    )
    expect(isla?.reachable).toBe(false)
    expect(isla?.reason).toBe('Ninguna transición llega a esta fase')
  })

  it('el dueño con la clave sigue diciendo «Siempre» por ser dueño: es lo que vale si se le quita la clave', () => {
    const owner = describe_({
      id: 'owner',
      key: 'owner',
      name: 'Dueño',
      isSystem: true,
      permissionKeys: ['logistics.state.transition.any'],
    })
    expect(usa(owner).move.label).toBe('Siempre')
    expect(usa(owner).move.source).toEqual({
      kind: 'role',
      text: 'Por ser dueño',
    })
  })
})
