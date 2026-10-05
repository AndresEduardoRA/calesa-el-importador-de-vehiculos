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
  'china.unit.read': 'Ver unidades China',
  'flows.china.write': 'Configurar el flujo China',
  'china.unit.advance': 'Mover unidades China de fase',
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
  china: {
    phases: [
      { id: 'c1', name: 'En fábrica', isActive: true, sortOrder: 1 },
      { id: 'c2', name: 'En puerto China', isActive: true, sortOrder: 2 },
      { id: 'c3', name: 'Entregada', isActive: true, sortOrder: 3 },
      { id: 'c4', name: 'Vieja', isActive: false, sortOrder: 4 },
    ],
    stateGrants: {},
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
      'r-china': 'Encargado de China',
    },
    permissionNames: NAMES,
  })
}

const usa = (d: ReturnType<typeof describe_>) =>
  d.rows.find((r) => r.flow === 'usa')!
const china = (d: ReturnType<typeof describe_>) =>
  d.rows.find((r) => r.flow === 'china')!
const parts = (d: ReturnType<typeof describe_>) =>
  d.rows.find((r) => r.flow === 'parts')!

describe('describeRoleInFlows · USA', () => {
  it('los tres flujos, en el orden de las pestañas: USA · China · Repuestos', () => {
    expect(describe_(additive()).rows.map((r) => r.flow)).toEqual([
      'usa',
      'china',
      'parts',
    ])
    expect(describe_(additive()).rows.map((r) => r.label)).toEqual([
      'USA',
      'China',
      'Repuestos',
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

  it('la sección Logística se dice por clave: entra quien tiene «Entrar a la sección Logística», sea de sistema o aditivo', () => {
    const note = (r: RoleFlowsRole) => describe_(r).notes.join(' ')
    expect(
      note({
        id: 'a',
        key: 'admin',
        name: 'Admin',
        isSystem: true,
        permissionKeys: ['logistics.section.read'],
      }),
    ).toContain('Este rol entra')
    // Ser admin no alcanza: la sección va por la clave, no por el rol.
    expect(
      note({
        id: 'a',
        key: 'admin',
        name: 'Admin',
        isSystem: true,
        permissionKeys: [],
      }),
    ).toContain('Este rol no entra')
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
    expect(
      note(additive({ permissionKeys: ['logistics.section.read'] })),
    ).toContain('Este rol entra')
  })

  it('la tabla «Logística»: sección, alcance, transporte, embarques y declaraciones por clave', () => {
    const rows = (keys: string[]) =>
      Object.fromEntries(
        describe_(additive({ permissionKeys: keys })).logistics.map((r) => [
          r.key,
          r,
        ]),
      )

    const none = rows([])
    expect(Object.keys(none)).toEqual([
      'section',
      'transport',
      'shipments',
      'customs',
    ])
    expect(none.section?.view.label).toBe('No entra')
    expect(none.customs?.view.granted).toBe(false)
    expect(none.customs?.write.label).toBe('No')

    // Sólo la sección: ve las seis pantallas, de sus vehículos, y no edita nada.
    const reader = rows(['logistics.section.read'])
    expect(reader.section?.view.label).toBe(
      'Entra: Bandeja del día, La cadena, ¿Dónde está?, Embarques, Declaraciones y Archivos',
    )
    expect(reader.section?.write.label).toBe('Sólo sus vehículos')
    expect(reader.shipments?.view.label).toBe(
      'Ve los embarques, de sus vehículos',
    )
    expect(reader.shipments?.write.granted).toBe(false)
    expect(reader.customs?.write.granted).toBe(false)

    // Con «todos»: Medición se suma y el alcance cambia.
    const all = rows(['logistics.section.read', 'logistics.read.all'])
    expect(all.section?.view.label).toContain('Archivos y Medición')
    expect(all.transport?.view.label).toBe(
      'Ve el transporte, de todos los vehículos',
    )

    // La clave de escribir sin la sección: sólo la ficha (transporte) o nada.
    const writerOnly = rows([
      'logistics.transport.write',
      'logistics.customs.write',
    ])
    expect(writerOnly.transport?.write.label).toBe(
      'Edita el transporte de sus vehículos, sólo desde la ficha del vehículo',
    )
    expect(writerOnly.shipments?.write.label).toContain(
      'sin la clave de la sección',
    )
    expect(writerOnly.customs?.write.label).toContain(
      'sin la clave de la sección',
    )

    const manager = rows([
      'logistics.section.read',
      'logistics.transport.write',
      'logistics.customs.write',
    ])
    expect(manager.shipments?.write.granted).toBe(true)
    expect(manager.customs?.write.label).toContain(
      'recibe el aviso de tributos',
    )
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

describe('describeRoleInFlows · China', () => {
  const owner = (permissionKeys: string[]): RoleFlowsRole => ({
    id: 'owner',
    key: 'owner',
    name: 'Dueño',
    isSystem: true,
    permissionKeys,
  })
  const advisor = (permissionKeys: string[] = []): RoleFlowsRole => ({
    id: 'advisor',
    key: 'advisor',
    name: 'Asesor',
    isSystem: true,
    permissionKeys,
  })
  /** El dueño tras C2: la migración le siembra las claves de China. */
  const OWNER_KEYS = [
    'china.unit.read',
    'flows.china.write',
    'china.unit.advance',
  ]

  it('el dueño y el admin de sistema, con las claves sembradas, ven, configuran y mueven todas las fases', () => {
    for (const key of ['owner', 'admin']) {
      const row = china(
        describe_({
          id: key,
          key,
          name: key,
          isSystem: true,
          permissionKeys: OWNER_KEYS,
        }),
      )
      expect(row.label).toBe('China')
      expect(row.view).toMatchObject({ granted: true, label: 'Sí' })
      expect(row.configure).toMatchObject({ granted: true, label: 'Sí' })
      expect(row.move).toMatchObject({
        granted: true,
        label: 'Todas las fases',
        reached: 3,
        total: 3,
      })
    }
  })

  it('el asesor, sin concesiones, no ve ni configura ni mueve: «Falta la clave», sin detalle fase por fase', () => {
    const row = china(describe_(advisor()))
    expect(row.view).toMatchObject({ granted: false, label: 'No' })
    expect(row.configure).toMatchObject({ granted: false, label: 'No' })
    expect(row.move.label).toBe('Falta la clave')
    expect(row.move.granted).toBe(false)
    expect(row.move.phases).toEqual([])
    expect(row.move.source).toEqual({
      kind: 'key',
      key: 'china.unit.advance',
      name: NAMES['china.unit.advance'],
    })
  })

  it('un rol aditivo con sólo china.unit.advance mueve, pero no ve ni configura', () => {
    const row = china(
      describe_(additive({ permissionKeys: ['china.unit.advance'] })),
    )
    expect(row.view.granted).toBe(false)
    expect(row.configure.granted).toBe(false)
    expect(row.move).toMatchObject({
      granted: true,
      label: 'Todas las fases',
      reached: 3,
      total: 3,
    })
    // Y las fases jubiladas no cuentan ni se listan.
    expect(row.move.phases.map((p) => p.id)).toEqual(['c1', 'c2', 'c3'])
  })

  it('Ver y Configurar salen de china.unit.read y flows.china.write, con su nombre', () => {
    const row = china(
      describe_(
        additive({ permissionKeys: ['china.unit.read', 'flows.china.write'] }),
      ),
    )
    expect(row.view.granted).toBe(true)
    expect(row.view.source).toEqual({
      kind: 'key',
      key: 'china.unit.read',
      name: NAMES['china.unit.read'],
    })
    expect(row.configure.granted).toBe(true)
    expect(row.configure.source).toEqual({
      kind: 'key',
      key: 'flows.china.write',
      name: NAMES['flows.china.write'],
    })
    expect(china(describe_(additive())).view.granted).toBe(false)
    expect(china(describe_(additive())).configure.granted).toBe(false)
  })

  it('una fase restringida a otro rol cuenta como «restringida a otros roles» y nombra al rol', () => {
    const data: RoleFlowsData = {
      ...DATA,
      china: { ...DATA.china, stateGrants: { c3: ['r-china'] } },
    }
    const move = china(
      describe_(additive({ permissionKeys: ['china.unit.advance'] }), data),
    ).move
    expect(move.label).toBe('2 de 3 (1 restringida a otros roles)')
    expect(move.granted).toBe(true)
    expect(move.reached).toBe(2)
    expect(move.total).toBe(3)
    expect(move.phases.find((p) => p.id === 'c3')).toMatchObject({
      reachable: false,
      reason: 'Restringida a Encargado de China',
    })
    expect(move.phases.find((p) => p.id === 'c1')).toMatchObject({
      reachable: true,
      reason: 'Sin lista: la mueve cualquiera que tenga la clave',
    })
  })

  it('con varias restringidas, el rótulo va en plural y la lista nombra a todos los roles, en orden', () => {
    const data: RoleFlowsData = {
      ...DATA,
      china: {
        ...DATA.china,
        stateGrants: { c2: ['r-rep', 'r-china'], c3: ['r-china'] },
      },
    }
    const move = china(
      describe_(additive({ permissionKeys: ['china.unit.advance'] }), data),
    ).move
    expect(move.label).toBe('1 de 3 (2 restringidas a otros roles)')
    expect(move.phases.find((p) => p.id === 'c2')?.reason).toMatch(
      /^Restringida a .*Encargado de China.*Encargado de repuestos/,
    )
  })

  it('si el rol está en la lista de la fase, llega, y la otra fase restringida no', () => {
    const data: RoleFlowsData = {
      ...DATA,
      china: {
        ...DATA.china,
        stateGrants: { c3: ['r-extra'], c2: ['r-china'] },
      },
    }
    const move = china(
      describe_(additive({ permissionKeys: ['china.unit.advance'] }), data),
    ).move
    expect(move.phases.find((p) => p.id === 'c3')).toMatchObject({
      reachable: true,
      reason: '«Encargado de logística» está en la lista de la fase',
    })
    expect(move.phases.find((p) => p.id === 'c2')?.reachable).toBe(false)
    expect(move.label).toBe('2 de 3 (1 restringida a otros roles)')
  })

  it('una fase restringida jubilada no cuenta: ni en el total ni como restricción', () => {
    const data: RoleFlowsData = {
      ...DATA,
      china: { ...DATA.china, stateGrants: { c4: ['r-china'] } },
    }
    const move = china(
      describe_(additive({ permissionKeys: ['china.unit.advance'] }), data),
    ).move
    expect(move.label).toBe('Todas las fases')
    expect(move.total).toBe(3)
    expect(move.phases.some((p) => p.id === 'c4')).toBe(false)
  })

  it('con la clave pero ninguna fase alcanzable: «Ninguna»', () => {
    const data: RoleFlowsData = {
      ...DATA,
      china: {
        ...DATA.china,
        stateGrants: { c1: ['r-china'], c2: ['r-china'], c3: ['r-china'] },
      },
    }
    const move = china(
      describe_(additive({ permissionKeys: ['china.unit.advance'] }), data),
    ).move
    expect(move.label).toBe('Ninguna')
    expect(move.granted).toBe(false)
    expect(move.reached).toBe(0)
    expect(move.total).toBe(3)
  })

  it('sin fases activas, con la clave: «Ninguna» y nada que detallar', () => {
    const data: RoleFlowsData = {
      ...DATA,
      china: { phases: [], stateGrants: {} },
    }
    const move = china(
      describe_(additive({ permissionKeys: ['china.unit.advance'] }), data),
    ).move
    expect(move.label).toBe('Ninguna')
    expect(move.granted).toBe(false)
    expect(move.phases).toEqual([])
  })

  it('dueño y admin NO están exentos de la lista de una fase restringida (a diferencia de USA)', () => {
    const data: RoleFlowsData = {
      ...DATA,
      china: { ...DATA.china, stateGrants: { c3: ['r-china'] } },
    }
    for (const key of ['owner', 'admin']) {
      const move = china(
        describe_(
          {
            id: key,
            key,
            name: key,
            isSystem: true,
            permissionKeys: OWNER_KEYS,
          },
          data,
        ),
      ).move
      expect(move.label).toBe('2 de 3 (1 restringida a otros roles)')
      expect(move.phases.find((p) => p.id === 'c3')).toMatchObject({
        reachable: false,
        reason: 'Restringida a Encargado de China',
      })
    }
  })

  it('el dueño sin la clave tampoco mueve unidades China: no hay exención por rol', () => {
    const row = china(describe_(owner([])))
    expect(row.move.label).toBe('Falta la clave')
    expect(row.move.granted).toBe(false)
  })

  it('las listas de China no tocan a Repuestos: el mismo rol, con las dos claves, ve lo suyo en cada flujo', () => {
    const data: RoleFlowsData = {
      ...DATA,
      china: { ...DATA.china, stateGrants: { c3: ['r-china'] } },
      parts: { ...DATA.parts, stateGrants: { p2: ['r-rep'], p3: ['r-rep'] } },
    }
    const d = describe_(
      additive({
        permissionKeys: ['china.unit.advance', 'parts.item.advance'],
      }),
      data,
    )
    expect(china(d).move.label).toBe('2 de 3 (1 restringida a otros roles)')
    expect(parts(d).move.label).toBe('1 de 3 (2 restringidas a otros roles)')
  })

  it('no cambia lo que dicen USA ni Repuestos para el mismo rol', () => {
    const role = additive({
      permissionKeys: ['china.unit.advance', 'flows.china.write'],
    })
    const d = describe_(role)
    expect(usa(d).move.label).toBe('Ninguna')
    expect(parts(d).move.label).toBe('Falta la clave')
    expect(parts(d).configure.granted).toBe(false)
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
