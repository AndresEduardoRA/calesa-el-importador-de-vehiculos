import { describe, expect, it } from 'vitest'
import {
  PEDIDOS_FILTER_PARAMS,
  PEDIDOS_MANAGED_PARAMS,
  buildItemConditions,
  buildItemSearchOr,
  buildStockCondition,
  buildPedidosFilterGroups,
  containsPattern,
  hasItemFilters,
  needsEffectiveTransport,
  parseDateValue,
  parsePedidosFilters,
  TRANSPORT_PREFIX,
} from './pedidos-filters'
import { allFilterParams } from '@/components/ui/filters/build-active-chips'

const UUID_A = '11111111-1111-4111-8111-111111111111'
const UUID_B = '22222222-2222-4222-8222-222222222222'

describe('parsePedidosFilters', () => {
  it('sin params no hay ningún filtro', () => {
    const f = parsePedidosFilters({})
    expect(hasItemFilters(f)).toBe(false)
    expect(buildItemConditions(f)).toEqual([])
    expect(f.cliente).toBeNull()
    expect(f.vin).toBeNull()
  })

  it('cliente y VIN son texto recortado; vacío es null', () => {
    const f = parsePedidosFilters({ cliente: '  Alfa  ', vin: '   ' })
    expect(f.cliente).toBe('Alfa')
    expect(f.vin).toBeNull()
  })

  it('los proyectos cerrados se ocultan por defecto y `?cerrados=1` los incluye', () => {
    expect(parsePedidosFilters({}).incluirCerrados).toBe(false)
    expect(parsePedidosFilters({ cerrados: '1' }).incluirCerrados).toBe(true)
    // Sólo `1` cuenta: ni `true` ni basura abren la puerta.
    expect(parsePedidosFilters({ cerrados: 'true' }).incluirCerrados).toBe(
      false,
    )
    // Es un filtro del proyecto: no hace que un proyecto sin repuestos desaparezca.
    expect(hasItemFilters(parsePedidosFilters({ cerrados: '1' }))).toBe(false)
  })

  it('el stock se oculta por defecto y `?stock=1` lo incluye (B8)', () => {
    expect(parsePedidosFilters({}).incluirStock).toBe(false)
    expect(parsePedidosFilters({ stock: '1' }).incluirStock).toBe(true)
    expect(parsePedidosFilters({ stock: 'true' }).incluirStock).toBe(false)
    // Esconder el stock NO es un filtro de ítem: un proyecto con todos sus repuestos
    // en stock, o sin repuestos todavía, sigue apareciendo.
    expect(hasItemFilters(parsePedidosFilters({}))).toBe(false)
    expect(hasItemFilters(parsePedidosFilters({ stock: '1' }))).toBe(false)
  })

  it('la condición del stock es `surplus_at is null`, y desaparece con ?stock=1', () => {
    expect(buildStockCondition(parsePedidosFilters({}))).toEqual([
      { column: 'surplus_at', operator: 'is', value: 'null' },
    ])
    expect(buildStockCondition(parsePedidosFilters({ stock: '1' }))).toEqual([])
    // No se mezcla con las condiciones que deciden si un proyecto entra.
    expect(buildItemConditions(parsePedidosFilters({}))).toEqual([])
  })

  it('acota el largo del texto', () => {
    const f = parsePedidosFilters({ cliente: 'x'.repeat(500) })
    expect(f.cliente).toHaveLength(100)
  })

  it('las listas sólo conservan uuids: nada más entra a un `in (...)`', () => {
    const f = parsePedidosFilters({
      fase: `${UUID_A},no-es-uuid,${UUID_B},);drop table x;--`,
    })
    expect(f.fases).toEqual([UUID_A, UUID_B])
  })

  it('las fechas inválidas se ignoran, también las que no existen en el calendario', () => {
    expect(parseDateValue('2026-10-02')).toBe('2026-10-02')
    expect(parseDateValue('2026-02-30')).toBeNull()
    expect(parseDateValue('02/10/2026')).toBeNull()
    expect(parseDateValue('')).toBeNull()
    expect(parseDateValue(undefined)).toBeNull()
    const f = parsePedidosFilters({
      pedido_desde: '2026-10-01',
      pedido_hasta: 'mañana',
    })
    expect(f.pedido).toEqual({ from: '2026-10-01', to: null })
  })
})

describe('buildItemConditions', () => {
  it('una condición por cada filtro de ítem, con la columna de part_items', () => {
    const f = parsePedidosFilters({
      fase: UUID_A,
      taller: UUID_B,
      proveedor: UUID_A,
      transportista: UUID_B,
      via: UUID_A,
      contenedor: 'MSKU',
      pedido_desde: '2026-01-01',
      pedido_hasta: '2026-01-31',
      salida_desde: '2026-02-01',
      llegada_hasta: '2026-03-01',
      taller_desde: '2026-04-01',
    })
    const byColumn = (column: string) =>
      buildItemConditions(f).filter((c) => c.column === column)
    expect(byColumn('current_state_id')).toEqual([
      { column: 'current_state_id', operator: 'in', value: `(${UUID_A})` },
    ])
    expect(byColumn('workshop_company_id')).toHaveLength(1)
    expect(byColumn('supplier_company_id')).toHaveLength(1)
    expect(byColumn('courier_company_id')).toHaveLength(1)
    expect(byColumn('transport_mode_id')).toHaveLength(1)
    expect(byColumn('part_item_transport.container_number')).toEqual([
      {
        column: 'part_item_transport.container_number',
        operator: 'ilike',
        value: '%MSKU%',
      },
    ])
    expect(byColumn('ordered_at').map((c) => c.operator)).toEqual([
      'gte',
      'lte',
    ])
    expect(byColumn('part_item_transport.departed_at')).toHaveLength(1)
    expect(byColumn('part_item_transport.eta')).toEqual([
      {
        column: 'part_item_transport.eta',
        operator: 'lte',
        value: '2026-03-01',
      },
    ])
    expect(byColumn('workshop_arrived_at')).toHaveLength(1)
    expect(hasItemFilters(f)).toBe(true)
  })

  it('cliente y VIN NO son condiciones de ítem: viven en el proyecto', () => {
    const f = parsePedidosFilters({ cliente: 'Alfa', vin: 'ABC' })
    expect(buildItemConditions(f)).toEqual([])
    expect(hasItemFilters(f)).toBe(false)
  })

  it('un contenedor con comodines los toma literales', () => {
    const f = parsePedidosFilters({ contenedor: '50%_off*' })
    expect(buildItemConditions(f)[0]?.value).toBe('%50\\%\\_off\\*%')
    expect(containsPattern('a_b')).toBe('%a\\_b%')
  })
})

describe('buildItemSearchOr', () => {
  it('sin búsqueda no hay .or()', () => {
    expect(buildItemSearchOr(parsePedidosFilters({}))).toBeNull()
  })

  it('busca en descripción, tracking y orden de origen, con el patrón entre comillas', () => {
    const or = buildItemSearchOr(parsePedidosFilters({ q: 'faro, izq.' }))
    expect(or).toBe(
      [
        'description.ilike."%faro, izq.%"',
        'tracking_number.ilike."%faro, izq.%"',
        'origin_order.ilike."%faro, izq.%"',
      ].join(','),
    )
  })

  it('la búsqueda cuenta como filtro de ítem (un proyecto sin repuestos que la cumplan no entra)', () => {
    expect(hasItemFilters(parsePedidosFilters({ q: 'x' }))).toBe(true)
  })
})

describe('el esquema del panel', () => {
  const groups = buildPedidosFilterGroups({
    states: [],
    workshops: [],
    suppliers: [],
    couriers: [],
    modes: [],
  })

  it('ofrece cliente y VIN como texto, y fase, taller, proveedor, vía, contenedor, transportista y fechas', () => {
    const fields = groups.flatMap((g) => g.fields)
    const text = fields.filter((f) => f.kind === 'text').map((f) => f.label)
    expect(text).toEqual(['Cliente', 'VIN', 'Contenedor'])
    for (const label of [
      'Fase',
      'Taller',
      'Proveedor',
      'Transportista',
      'Vía',
      'Pedido',
      'Salida',
      'Llegada estimada',
      'Llegada al taller',
    ]) {
      expect(fields.map((f) => f.label)).toContain(label)
    }
  })

  it('todos los params del esquema están en PEDIDOS_MANAGED_PARAMS (los que «quitar filtros» borra)', () => {
    for (const param of allFilterParams(groups)) {
      expect(PEDIDOS_MANAGED_PARAMS).toContain(param)
    }
    expect(PEDIDOS_MANAGED_PARAMS).toContain(PEDIDOS_FILTER_PARAMS.search)
    expect(PEDIDOS_MANAGED_PARAMS).toContain('page')
  })

  it('no menciona embarques ni declaraciones', () => {
    expect(JSON.stringify(groups)).not.toMatch(/embarque|declaraci/i)
  })
})

describe('el transporte efectivo en los filtros (T2)', () => {
  it('el contenedor, la salida y la llegada estimada se filtran sobre el transporte EFECTIVO; las demás, sobre part_items', () => {
    const f = parsePedidosFilters({
      contenedor: 'msku',
      salida_desde: '2026-02-01',
      llegada_hasta: '2026-03-01',
      pedido_desde: '2026-01-01',
      taller_desde: '2026-04-01',
    })
    const columns = buildItemConditions(f).map((c) => c.column)
    expect(columns).toEqual(
      expect.arrayContaining([
        `${TRANSPORT_PREFIX}container_number`,
        `${TRANSPORT_PREFIX}departed_at`,
        `${TRANSPORT_PREFIX}eta`,
        'ordered_at',
        'workshop_arrived_at',
      ]),
    )
    // Las que no son de transporte NO llevan el prefijo.
    expect(
      columns.filter((c) => c.startsWith(TRANSPORT_PREFIX)).sort(),
    ).toEqual([
      `${TRANSPORT_PREFIX}container_number`,
      `${TRANSPORT_PREFIX}departed_at`,
      `${TRANSPORT_PREFIX}eta`,
    ])
  })

  it('needsEffectiveTransport avisa cuando hace falta embeber el transporte, y sólo entonces', () => {
    expect(
      needsEffectiveTransport(buildItemConditions(parsePedidosFilters({}))),
    ).toBe(false)
    expect(
      needsEffectiveTransport(
        buildItemConditions(parsePedidosFilters({ fases: UUID_A })),
      ),
    ).toBe(false)
    expect(
      needsEffectiveTransport(
        buildItemConditions(parsePedidosFilters({ contenedor: 'MSKU' })),
      ),
    ).toBe(true)
    expect(
      needsEffectiveTransport(
        buildItemConditions(
          parsePedidosFilters({ llegada_desde: '2026-01-01' }),
        ),
      ),
    ).toBe(true)
  })

  it('la búsqueda de texto sigue siendo sobre part_items (descripción, tracking, orden de origen)', () => {
    const or = buildItemSearchOr(parsePedidosFilters({ q: 'faro' }))
    expect(or).not.toContain('container')
    expect(or).toContain('description.ilike')
  })
})
