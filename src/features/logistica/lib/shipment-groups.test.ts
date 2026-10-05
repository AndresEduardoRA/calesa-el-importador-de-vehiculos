import { describe, expect, it } from 'vitest'
import {
  SHIPMENT_GROUP_MANAGED_PARAMS,
  cleanReference,
  describeRange,
  freightNote,
  groupArrivalNote,
  groupLockNotice,
  hasShipmentGroupFilters,
  inCourseVehicles,
  isGroupFreightNote,
  lockedGroupVehicles,
  parseShipmentGroupFilters,
  shipmentGroupHref,
  shipmentGroupKey,
  shipmentGroupPattern,
  visibleGroupStateIds,
} from './shipment-groups'

const UUID = '11111111-1111-4111-8111-111111111111'

describe('la clave del grupo es la de la base (lower(btrim(booking_reference)))', () => {
  it('sin mayúsculas ni espacios en los bordes', () => {
    expect(shipmentGroupKey('  MSCU-2026-0468 ')).toBe('mscu-2026-0468')
    expect(shipmentGroupKey('mscu-2026-0468')).toBe(
      shipmentGroupKey('MSCU-2026-0468'),
    )
  })

  it('una referencia vacía o demasiado larga no sirve', () => {
    expect(cleanReference('  ')).toBeNull()
    expect(cleanReference(null)).toBeNull()
    expect(cleanReference('x'.repeat(201))).toBeNull()
    expect(cleanReference(' BK-1 ')).toBe('BK-1')
  })

  it('la página del grupo lleva la referencia como parámetro, codificada (un BL puede traer /)', () => {
    expect(shipmentGroupHref(' MSCU/12 34 ')).toBe(
      '/logistica/embarques/grupo?ref=MSCU%2F12%2034',
    )
  })
})

describe('los filtros de la hoja', () => {
  it('lee q, fase (sólo UUID) y terminados', () => {
    const f = parseShipmentGroupFilters({
      q: '  MSCU ',
      fase: `${UUID},basura`,
      terminados: '1',
    })
    expect(f).toEqual({ q: 'MSCU', fases: [UUID], incluirTerminados: true })
    expect(hasShipmentGroupFilters(f)).toBe(true)
    expect(hasShipmentGroupFilters(parseShipmentGroupFilters({}))).toBe(false)
  })

  it('escapa los comodines del buscador', () => {
    expect(
      shipmentGroupPattern(parseShipmentGroupFilters({ q: '50%_a' })),
    ).toBe('%50\\%\\_a%')
    expect(shipmentGroupPattern(parseShipmentGroupFilters({}))).toBeNull()
  })

  it('por defecto deja afuera las fases finales; con terminados o una fase puntual, no', () => {
    const states = [
      { id: 'a', isFinal: false },
      { id: 'z', isFinal: true },
    ]
    expect(visibleGroupStateIds(parseShipmentGroupFilters({}), states)).toEqual(
      ['a'],
    )
    expect(
      visibleGroupStateIds(
        parseShipmentGroupFilters({ terminados: '1' }),
        states,
      ),
    ).toEqual(['a', 'z'])
  })

  it('«quitar filtros» limpia también la página', () => {
    expect(SHIPMENT_GROUP_MANAGED_PARAMS).toEqual([
      'q',
      'fase',
      'terminados',
      'page',
    ])
  })
})

describe('las notas', () => {
  it('«Marcar llegó» deja la referencia y la fecha en el historial', () => {
    expect(groupArrivalNote(' BK-1 ', '2026-10-05')).toBe(
      'Llegó en el embarque BK-1, 05/10/2026',
    )
  })

  it('el flete prorrateado se reconoce por la referencia EXACTA, también el de antes del paso', () => {
    const note = freightNote('BK-1', 'usd', 300, 3)
    expect(note).toBe(
      'Prorrateo de flete del embarque BK-1 (total USD 300.00 entre 3 vehículo(s)).',
    )
    expect(isGroupFreightNote(note, 'BK-1')).toBe(true)
    // «BK-1» no se queda con el flete de «BK-12».
    expect(isGroupFreightNote(freightNote('BK-12', 'usd', 1, 1), 'BK-1')).toBe(
      false,
    )
    expect(isGroupFreightNote('otra cosa', 'BK-1')).toBe(false)
    expect(isGroupFreightNote(null, 'BK-1')).toBe(false)
  })

  it('un rango de fechas, o una sola si coinciden', () => {
    expect(describeRange(null, null)).toBeNull()
    expect(describeRange('2026-10-01', '2026-10-01')).toBe('01 oct 2026')
    expect(describeRange('2026-10-01', '2026-10-03')).toBe(
      '01 oct 2026 – 03 oct 2026',
    )
  })
})

describe('H9: quién traba la edición del embarque entero', () => {
  const states = new Map([
    [
      'on',
      { name: 'Embarcado', isFinal: false, allowsContainerAssignment: true },
    ],
    [
      'off',
      { name: 'En subasta', isFinal: false, allowsContainerAssignment: false },
    ],
    [
      'done',
      { name: 'Entregado', isFinal: true, allowsContainerAssignment: false },
    ],
  ])

  it('sólo los en curso en una fase con la marca apagada, en el orden de la base (por id)', () => {
    const locked = lockedGroupVehicles(
      [
        { id: 'b', name: 'Corolla', lot: '2', stateId: 'off' },
        { id: 'a', name: 'Civic', lot: '1', stateId: 'off' },
        { id: 'c', name: 'Golf', lot: '3', stateId: 'on' },
        { id: 'd', name: 'Polo', lot: '4', stateId: 'done' },
        { id: 'e', name: 'Sin fase', lot: '5', stateId: null },
      ],
      states,
    )
    expect(locked.map((v) => v.id)).toEqual(['a', 'b'])
    expect(locked[0]?.phaseName).toBe('En subasta')
  })

  it('el aviso nombra hasta tres y dice cómo salir', () => {
    const many = ['a', 'b', 'c', 'd'].map((id) => ({
      id,
      name: `V${id}`,
      lot: id,
      phaseName: 'En subasta',
    }))
    const notice = groupLockNotice(many)
    expect(notice).toContain('hay 4 vehículos')
    expect(notice).toContain('«Va» (lote a) en «En subasta»')
    expect(notice).toContain('y 1 más')
    expect(notice).toContain('encendé «Se puede asignar contenedor»')
    expect(groupLockNotice([])).toBeNull()
  })

  it('«en curso» = fase no final', () => {
    expect(
      inCourseVehicles([
        { id: 1, isFinal: false },
        { id: 2, isFinal: true },
      ]).map((v) => v.id),
    ).toEqual([1])
  })
})
