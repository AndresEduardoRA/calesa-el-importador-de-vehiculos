import { describe, expect, it } from 'vitest'

import {
  columnUpdateGrants,
  partItemTransportProbe,
  sqlCheckConstraint,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'

/**
 * T2 de `docs/DECISIONES.md` › «Flujos por origen»: un repuesto viaja con su vehículo.
 * Cada caso sale de la sonda de comportamiento
 * (`test/sql-parity/part-item-transport-probe.ts`: actores reales, el evaluador y la
 * RPC que mueve de fase reales, dentro de un `BEGIN … ROLLBACK`); la forma de las
 * funciones y los CHECK se fija contra el catálogo. Los cuerpos de las tres funciones
 * que cambian los fija `part-item-transport-bodies.test.ts`.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partItemTransportProbe()
const out = probe.outcomes as Record<string, Record<string, unknown>>

interface Call {
  sqlstate: string | null
  message: string | null
  hint: string | null
  read: Record<string, unknown> | null
}
const call = (k: string) => out[k] as unknown as Call

const VEHICLE = {
  carrier: '!Sonda T2 naviera',
  origin: 'Port of Houston',
  destination: 'Port of Savannah',
  container: 'T2C-1',
  departed: '2030-01-05',
}
const ALL_SET = {
  'item.carrier': true,
  'item.origin_port': true,
  'item.destination_port': true,
  'item.container_number': true,
  'item.departed_at': true,
  'item.eta': true,
}
const NONE_SET = Object.fromEntries(Object.keys(ALL_SET).map((k) => [k, false]))
const EMPTY_RAW = {
  carrier: null,
  origin: null,
  destination: null,
  container: null,
  departed: null,
  eta: null,
}
const EMPTY_EFFECTIVE = { ...EMPTY_RAW, source: 'missing' }

describe('los repuestos que no viajan juntos no cambian', () => {
  it('own es el valor por defecto, el transporte efectivo es el propio y el evaluador lee el propio', () => {
    const d = out.defaults as Record<string, unknown>
    expect(d.follows).toBe('own')
    expect(d.raw).toMatchObject({
      follows: 'own',
      container: ' t2c-1 ',
      eta: '2030-02-01',
    })
    expect(d.effective).toMatchObject({
      source: 'own',
      container: ' t2c-1 ',
      eta: '2030-02-01',
    })
    // Tiene contenedor y llegada propios; naviera y puertos no.
    expect(d.keys).toEqual({
      'item.carrier': false,
      'item.origin_port': false,
      'item.destination_port': false,
      'item.container_number': true,
      'item.departed_at': false,
      'item.eta': true,
    })
  })

  it('la hoja de contenedores da EXACTAMENTE lo que daba antes (la misma consulta, sobre part_items) para repuestos propios', () => {
    const g = out.ownGroupsUnchanged as {
      same: boolean
      now: unknown[]
      before: unknown[]
    }
    expect(g.same).toBe(true)
    expect(g.now).toHaveLength(1)
    expect(g.now).toEqual(g.before)
  })

  it('editar otra cosa de un repuesto que viaja con su vehículo no se frena', () => {
    expect(call('editOtherColumn')).toMatchObject({
      sqlstate: null,
      read: { follows: 'vehicle', ...EMPTY_RAW },
    })
  })
})

describe('viajar juntos', () => {
  it('pasar a vehicle deja las seis columnas propias vacías, y el transporte efectivo es el del vehículo', () => {
    const read = call('switchOn').read as {
      raw: Record<string, unknown>
      effective: Record<string, unknown>
      keys: Record<string, boolean>
    }
    expect(call('switchOn').sqlstate).toBeNull()
    expect(read.raw).toEqual({ follows: 'vehicle', ...EMPTY_RAW })
    expect(read.effective).toEqual({
      source: 'usa',
      ...VEHICLE,
      eta: '2030-01-20',
    })
    // El evaluador lee lo heredado: las seis claves se cumplen sin ninguna columna propia.
    expect(read.keys).toEqual(ALL_SET)
  })

  it('pasar a vehicle un repuesto que ya tenía transporte propio lo vacía en la misma escritura', () => {
    const read = call('switchOnWithOwnData').read as {
      raw: Record<string, unknown>
    }
    expect(call('switchOnWithOwnData').sqlstate).toBeNull()
    expect(read.raw).toEqual({ follows: 'vehicle', ...EMPTY_RAW })
  })

  it('un requisito item.container_number se cumple con el contenedor heredado: la RPC que mueve de fase lo deja pasar', () => {
    expect(call('moveFollower')).toMatchObject({
      sqlstate: null,
      read: { state: 'Sonda T2 destino' },
    })
  })

  it('y se rechaza lo que no lo tiene: un repuesto que viaja con un vehículo sin transporte, y uno externo sin contenedor', () => {
    for (const k of [
      'moveFollowerWithoutTransport',
      'moveExternalWithoutContainer',
    ]) {
      expect(call(k), k).toMatchObject({
        sqlstate: 'P0001',
        message:
          'Faltan datos obligatorios para "Sonda T2 destino": Contenedor',
      })
    }
  })

  it('aparece en el contenedor del vehículo de la hoja de llegada, junto al propio que lo escribió con otra grafía', () => {
    expect(out.groupsWithFollower).toEqual([
      {
        itemCount: 2,
        numbers: [' t2c-1 ', 'T2C-1'],
        firstDeparted: '2030-01-05',
        lastDeparted: '2030-01-05',
        firstEta: '2030-01-20',
        lastEta: '2030-02-01',
      },
    ])
  })

  it('cambia de llegada estimada cuando cambia la del vehículo, sin tocar al repuesto', () => {
    expect(out.etaFollows).toMatchObject({ source: 'usa', eta: '2031-03-03' })
    expect(out.groupsAfterEtaChange).toEqual([
      expect.objectContaining({
        itemCount: 2,
        firstEta: '2030-02-01',
        lastEta: '2031-03-03',
      }),
    ])
  })

  it('su naviera heredada se nombra (para parts.project.read), y la del vehículo sin ningún repuesto que la herede, no', () => {
    expect(call('namesOfInheritedCarrier').read).toEqual(['!Sonda T2 naviera'])
    // La otra empresa de la prueba nadie la referencia: no sale (no es un volcado del directorio).
    expect(call('namesWithoutFollower').read).toEqual([])
    expect(call('namesWithoutKey').sqlstate).toBe('42501')
  })
})

describe('separarlo copia el transporte vigente, y desde ahí es propio', () => {
  it('vuelve a own con las seis columnas del vehículo como punto de partida', () => {
    const read = call('separate').read as {
      raw: Record<string, unknown>
      effective: Record<string, unknown>
    }
    expect(call('separate').sqlstate).toBeNull()
    expect(read.raw).toEqual({ follows: 'own', ...VEHICLE, eta: '2031-03-03' })
    expect(read.effective).toEqual({
      source: 'own',
      ...VEHICLE,
      eta: '2031-03-03',
    })
  })

  it('ya no sigue al vehículo: si cambia su llegada estimada, la del repuesto se queda', () => {
    expect(out.afterSeparationVehicleEtaChanges).toMatchObject({
      source: 'own',
      eta: '2031-03-03',
    })
  })

  it('separarlo mandando transporte propio no lo pisa con una copia', () => {
    expect(call('separateWithOwnData').read).toEqual({
      follows: 'own',
      ...EMPTY_RAW,
      container: 'MIO-1',
    })
  })
})

describe('lo que no se puede', () => {
  it('un proyecto externo o una venta suelta no marcan vehicle (23514), por UPDATE y por INSERT', () => {
    for (const k of [
      'externalCannotTravel',
      'looseSaleCannotTravel',
      'insertTravellingIntoExternal',
    ]) {
      expect(call(k), k).toMatchObject({
        sqlstate: '23514',
        message: 'Este proyecto no tiene vehículo con el que viajar.',
      })
    }
    expect(call('externalCannotTravel').read).toBeNull()
  })

  it('con vehicle no se escribe una columna de transporte propia: hay una sola fuente (el CHECK)', () => {
    expect(call('writeOwnColumnWhileFollowing')).toMatchObject({
      sqlstate: '23514',
      message: expect.stringContaining(
        'part_items_transport_follows_empty_chk',
      ),
    })
  })

  it('transport_follows sólo vale own o vehicle', () => {
    expect(call('unknownFollowsValue')).toMatchObject({
      sqlstate: '23514',
      message: expect.stringContaining('part_items_transport_follows_chk'),
    })
  })

  it('quien sólo lee no lo marca', () => {
    expect(call('readerCannotSwitch').read).toMatchObject({ follows: 'own' })
  })
})

describe('sin de dónde leer (missing)', () => {
  it('un vehículo en la papelera no presta su transporte —tampoco al evaluador, que corre como postgres—: queda vacío y la hoja no lo cuenta', () => {
    const t = out.trashedVehicle as {
      effective: unknown
      keys: unknown
      groups: { itemCount: number }[]
    }
    expect(t.effective).toEqual(EMPTY_EFFECTIVE)
    expect(t.keys).toEqual(NONE_SET)
    // Queda sólo el repuesto propio.
    expect(t.groups).toEqual([
      expect.objectContaining({ itemCount: 1, numbers: [' t2c-1 '] }),
    ])
  })

  it('al restaurar el vehículo, vuelve a leerse', () => {
    expect(out.restoredVehicle).toMatchObject({
      source: 'usa',
      container: 'T2C-1',
    })
  })

  it('un vehículo sin transporte cargado: nada que mostrar, y el evaluador no cumple nada', () => {
    expect(out.vehicleWithoutTransport).toEqual({
      effective: EMPTY_EFFECTIVE,
      keys: NONE_SET,
    })
  })

  it('el vínculo desaparece (la purga de un vehículo): el repuesto sigue viajando «con nada»', () => {
    expect(out.purgedLink).toEqual({
      effective: EMPTY_EFFECTIVE,
      keys: NONE_SET,
    })
  })
})

describe('cambiar de proyecto', () => {
  it.each(['movedToOtherVehicle', 'movedToLooseSale', 'movedToExternal'])(
    '%s: se separa llevándose el transporte que tenía',
    (k) => {
      const m = out[k] as {
        raw: Record<string, unknown>
        effective: Record<string, unknown>
      }
      expect(m.raw).toMatchObject({ follows: 'own', ...VEHICLE })
      expect(m.effective).toMatchObject({ source: 'own', ...VEHICLE })
    },
  )
})

describe('quién lee', () => {
  it('con parts.project.read y un proyecto que vincula el vehículo se lee el transporte (la política aditiva de B5); un vehículo sin transporte da missing', () => {
    expect(out.readerSees).toEqual({
      'T2 viaja': 'usa',
      'T2 viaja sin transporte': 'missing',
    })
  })

  it('sin la clave no se lee ningún repuesto, así que tampoco su transporte', () => {
    expect(out.noKeySees).toBe(0)
  })
})

describe('la forma en el catálogo', () => {
  it('la columna nace own y authenticated puede actualizarla (los grants de part_items son por columna)', () => {
    expect(columnUpdateGrants('part_items')).toContain('transport_follows')
  })

  it('los dos CHECK', () => {
    expect(
      sqlCheckConstraint('part_items_transport_follows_chk').definition,
    ).toMatch(/transport_follows.*own.*vehicle/)
    const empty = sqlCheckConstraint(
      'part_items_transport_follows_empty_chk',
    ).definition
    for (const column of [
      'carrier_company_id',
      'origin_port_id',
      'destination_port_id',
      'container_number',
      'departed_at',
      'eta',
    ]) {
      expect(empty, column).toContain(`${column} IS NULL`)
    }
  })

  it('el trigger es un BEFORE INSERT OR UPDATE de transport_follows y project_id que ejecuta la función DEFINER', () => {
    expect(sqlTrigger('trg_part_items_transport_follows')).toMatchObject({
      table: 'part_items',
      timing: 'BEFORE',
      events: ['INSERT', 'UPDATE'],
      execFunction: 'enforce_part_item_transport_follows',
      enabled: true,
    })
    expect(
      sqlFunction('enforce_part_item_transport_follows').securityDefiner,
    ).toBe(true)
  })

  it('la función del trigger no nombra `vehicles`: lee el transporte por la vista, que ya trae el filtro de la papelera', () => {
    expect(sqlFunction('enforce_part_item_transport_follows').src).not.toMatch(
      /\bvehicles\b/,
    )
  })

  it('el evaluador y la hoja de contenedores siguen siendo INVOKER; los nombres, DEFINER', () => {
    expect(sqlFunction('_part_item_field_is_set').securityDefiner).toBe(false)
    expect(sqlFunction('part_container_groups').securityDefiner).toBe(false)
    expect(sqlFunction('parts_contact_names').securityDefiner).toBe(true)
  })
})

describe('ACL', () => {
  it('anon no ejecuta ninguna función nueva ni lee la vista', () => {
    expect(probe.acl.anonExecute).toEqual([])
    expect(probe.acl.anonSelectView).toBe(false)
  })

  it('authenticated lee la vista y ejecuta las funciones de lectura; no el trigger ni el evaluador', () => {
    expect(probe.acl.authenticatedSelectView).toBe(true)
    expect(probe.acl.authenticatedExecute).toEqual([
      'public.part_container_groups(uuid[], text, integer, integer)',
      'public.part_item_transport(public.part_items)',
      'public.parts_contact_names(uuid[])',
    ])
  })
})
