import { describe, expect, it } from 'vitest'
import {
  buildLogisticsFilterGroups,
  EMBARQUE_NONE,
  isLegacyShipmentId,
  parseLogisticsFilters,
  resolveShipmentRef,
  shipmentRefPattern,
} from './logistics-filters'

const LEGACY_ID = '3f2b8c1e-9a4d-4e6f-8b1a-2c7d5e9f0a11'

describe('parseLogisticsFilters: ?embarque=', () => {
  it('deja la referencia tal cual, sin tocar mayúsculas', () => {
    expect(
      parseLogisticsFilters({ embarque: 'MSCU-2026-0468' }).shipmentRef,
    ).toBe('MSCU-2026-0468')
    expect(parseLogisticsFilters({ embarque: 'bl/22-ab' }).shipmentRef).toBe(
      'bl/22-ab',
    )
  })

  it('recorta los espacios de los bordes', () => {
    expect(parseLogisticsFilters({ embarque: '  MSCU-1  ' }).shipmentRef).toBe(
      'MSCU-1',
    )
  })

  it('vacío, en blanco o ausente es null', () => {
    expect(parseLogisticsFilters({}).shipmentRef).toBeNull()
    expect(parseLogisticsFilters({ embarque: '' }).shipmentRef).toBeNull()
    expect(parseLogisticsFilters({ embarque: '   ' }).shipmentRef).toBeNull()
  })

  it('una referencia absurdamente larga se descarta, no viaja a la consulta', () => {
    expect(
      parseLogisticsFilters({ embarque: 'x'.repeat(201) }).shipmentRef,
    ).toBeNull()
  })

  it('un uuid pasa tal cual: es un candidato a traducir, no algo que este parseo decida', () => {
    const { shipmentRef } = parseLogisticsFilters({ embarque: LEGACY_ID })
    expect(shipmentRef).toBe(LEGACY_ID)
    expect(isLegacyShipmentId(shipmentRef)).toBe(true)
  })

  it('el centinela «sin embarque» pasa tal cual', () => {
    expect(parseLogisticsFilters({ embarque: EMBARQUE_NONE }).shipmentRef).toBe(
      EMBARQUE_NONE,
    )
  })

  it('no altera el resto de los filtros', () => {
    expect(
      parseLogisticsFilters({
        embarque: 'MSCU-1',
        declaracion: 'd-1',
        aforo: 'red,none',
        dias: '15',
        docs: 'true',
      }),
    ).toEqual({
      fases: [],
      minDays: 15,
      shipmentRef: 'MSCU-1',
      declarationId: 'd-1',
      aforo: ['red', 'none'],
      pendingDocsOnly: true,
    })
  })
})

describe('isLegacyShipmentId', () => {
  it('reconoce un uuid, en minúsculas o mayúsculas, y con espacios alrededor', () => {
    expect(isLegacyShipmentId(LEGACY_ID)).toBe(true)
    expect(isLegacyShipmentId(LEGACY_ID.toUpperCase())).toBe(true)
    expect(isLegacyShipmentId(` ${LEGACY_ID} `)).toBe(true)
  })

  it('una referencia, el centinela y lo vacío no lo son', () => {
    expect(isLegacyShipmentId('MSCU-2026-0468')).toBe(false)
    expect(isLegacyShipmentId('none')).toBe(false)
    expect(isLegacyShipmentId('')).toBe(false)
    expect(isLegacyShipmentId(null)).toBe(false)
    expect(isLegacyShipmentId(undefined)).toBe(false)
    // Casi un uuid, pero no: falta un dígito.
    expect(isLegacyShipmentId(LEGACY_ID.slice(0, -1))).toBe(false)
  })
})

describe('resolveShipmentRef: traducir o ignorar', () => {
  it('una referencia no se traduce, aunque la tabla vieja diga otra cosa', () => {
    expect(resolveShipmentRef('MSCU-1', 'OTRA')).toBe('MSCU-1')
    expect(resolveShipmentRef('MSCU-1', null)).toBe('MSCU-1')
    expect(resolveShipmentRef(EMBARQUE_NONE, null)).toBe(EMBARQUE_NONE)
  })

  it('un id viejo con referencia se traduce a ella', () => {
    expect(resolveShipmentRef(LEGACY_ID, 'MSCU-2026-0468')).toBe(
      'MSCU-2026-0468',
    )
  })

  it('un id viejo sin referencia (no existe, sin referencia o no se ve) se ignora', () => {
    expect(resolveShipmentRef(LEGACY_ID, null)).toBeNull()
  })

  it('sin valor no hay nada que resolver', () => {
    expect(resolveShipmentRef(null, null)).toBeNull()
    expect(resolveShipmentRef(null, 'MSCU-1')).toBeNull()
  })
})

describe('shipmentRefPattern', () => {
  it('una referencia común queda igual: ILIKE sin comodines es una igualdad', () => {
    expect(shipmentRefPattern('MSCU-2026-0468')).toBe('MSCU-2026-0468')
  })

  it('recorta los bordes, como la clave del grupo', () => {
    expect(shipmentRefPattern('  MSCU-1 ')).toBe('MSCU-1')
  })

  it('escapa los comodines: «%», «_», «*» y «\\» se buscan literales', () => {
    expect(shipmentRefPattern('A%B_C*D\\E')).toBe('A\\%B\\_C\\*D\\\\E')
  })
})

describe('buildLogisticsFilterGroups({ groupings: false }): Medición no ofrece embarque ni declaración «por ahora»', () => {
  it('omite embarque y nacionalización aunque haya opciones, y deja fase, antigüedad y documentos', () => {
    const groups = buildLogisticsFilterGroups({
      phases: [],
      shipments: [{ reference: 'BL-1' }],
      declarations: [{ id: 'd-1', duiNumber: '2026-C-1' }],
      groupings: false,
    })
    expect(groups.map((g) => g.id)).toEqual([
      'fase',
      'antiguedad',
      'documentos',
    ])
  })
})
