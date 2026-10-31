import { describe, expect, it } from 'vitest'
import {
  resolveTaxVehicleType,
  resolveTransportRate,
} from '@/features/configuracion/lib/tax-transport-resolver'
import type {
  CatalogBodyStyle,
  CatalogFuelType,
  TaxVehicleType,
  TransportRate,
} from '@/types/database'

function makeTaxRow(overrides: Partial<TaxVehicleType> = {}): TaxVehicleType {
  return {
    id: 'tax-1',
    label: 'Fila de prueba',
    ga: 0.1,
    iva: 0.1494,
    ice: null,
    sort_order: 0,
    is_active: true,
    created_by: null,
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    body_styles: [],
    fuel_types: [],
    ...overrides,
  }
}

function makeRate(overrides: Partial<TransportRate> = {}): TransportRate {
  return {
    id: 'rate-1',
    route_id: 'route-1',
    category: 'Categoría de prueba',
    office_price: null,
    client_price: null,
    price_20: null,
    price_40: null,
    sort_order: 0,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    body_styles: [],
    ...overrides,
  }
}

const ELECTRIC: CatalogFuelType = 'electric'
const CAMIONETA: CatalogBodyStyle = 'camioneta'

describe('resolveTaxVehicleType', () => {
  it('resuelve por carrocería cuando hay un único match activo', () => {
    const auto = makeTaxRow({ id: 'auto', body_styles: ['auto'] })
    const camioneta = makeTaxRow({
      id: 'camioneta',
      body_styles: ['camioneta'],
    })
    const result = resolveTaxVehicleType(
      { bodyStyle: 'auto', fuelType: 'gasoline' },
      [auto, camioneta],
    )
    expect(result).toBe(auto)
  })

  it('el combustible le gana a la carrocería: SUV eléctrica resuelve a "eléctrico", no a "camioneta/SUV"', () => {
    const suv = makeTaxRow({ id: 'suv', body_styles: [CAMIONETA] })
    const electrico = makeTaxRow({ id: 'electrico', fuel_types: [ELECTRIC] })
    const result = resolveTaxVehicleType(
      { bodyStyle: CAMIONETA, fuelType: ELECTRIC },
      [suv, electrico],
    )
    expect(result).toBe(electrico)
  })

  it('carrocería sin cobertura en ningún candidato activo: null sin excepción', () => {
    const auto = makeTaxRow({ id: 'auto', body_styles: ['auto'] })
    expect(
      resolveTaxVehicleType({ bodyStyle: 'tracto_camion', fuelType: null }, [
        auto,
      ]),
    ).toBeNull()
    expect(
      resolveTaxVehicleType({ bodyStyle: 'atv', fuelType: null }, [auto]),
    ).toBeNull()
  })

  it('vehículo con carrocería NULL y sin combustible que matchee: null limpio', () => {
    const auto = makeTaxRow({ id: 'auto', body_styles: ['auto'] })
    const result = resolveTaxVehicleType(
      { bodyStyle: null, fuelType: 'gasoline' },
      [auto],
    )
    expect(result).toBeNull()
  })

  it('una fila desactivada que sería el único match no gana: null, no la fila muerta', () => {
    const derogada = makeTaxRow({
      id: 'derogada',
      is_active: false,
      body_styles: ['utv'],
    })
    const result = resolveTaxVehicleType({ bodyStyle: 'utv', fuelType: null }, [
      derogada,
    ])
    expect(result).toBeNull()
  })

  it('más de un match activo igual de bueno por carrocería: null, nunca se adivina', () => {
    const a = makeTaxRow({ id: 'a', body_styles: ['auto'] })
    const b = makeTaxRow({ id: 'b', body_styles: ['auto'] })
    const result = resolveTaxVehicleType(
      { bodyStyle: 'auto', fuelType: null },
      [a, b],
    )
    expect(result).toBeNull()
  })

  it('más de un match activo igual de bueno por combustible: null, no cae a carrocería', () => {
    const a = makeTaxRow({ id: 'a', fuel_types: [ELECTRIC] })
    const b = makeTaxRow({ id: 'b', fuel_types: [ELECTRIC], body_styles: [] })
    const result = resolveTaxVehicleType(
      { bodyStyle: null, fuelType: ELECTRIC },
      [a, b],
    )
    expect(result).toBeNull()
  })
})

describe('resolveTransportRate', () => {
  it('resuelve por carrocería cuando hay un único match activo en la ruta', () => {
    const sedan = makeRate({ id: 'sedan', body_styles: ['auto'] })
    const result = resolveTransportRate({ bodyStyle: 'auto' }, [sedan])
    expect(result).toBe(sedan)
  })

  it('ruta que no cubre esa carrocería: null, no se trae la de otra ruta', () => {
    const otraRutaCubreUtv = makeRate({
      id: 'china-triciclo',
      route_id: 'china',
      body_styles: ['utv', 'atv'],
    })
    const rutaSinCobertura = [
      makeRate({
        id: 'usa-sedan',
        route_id: 'usa_chile',
        body_styles: ['auto'],
      }),
    ]
    // Solo se le pasan las tarifas de la ruta sin cobertura para 'utv': el
    // resolver no debe encontrar el match de la otra ruta porque nunca lo ve.
    void otraRutaCubreUtv
    const result = resolveTransportRate({ bodyStyle: 'utv' }, rutaSinCobertura)
    expect(result).toBeNull()
  })

  it('una tarifa desactivada que sería el único match no gana: null', () => {
    const descontinuada = makeRate({
      id: 'furgon',
      is_active: false,
      body_styles: ['camion'],
    })
    const result = resolveTransportRate({ bodyStyle: 'camion' }, [
      descontinuada,
    ])
    expect(result).toBeNull()
  })

  it('carrocería NULL: null limpio', () => {
    const sedan = makeRate({ id: 'sedan', body_styles: ['auto'] })
    expect(resolveTransportRate({ bodyStyle: null }, [sedan])).toBeNull()
  })

  it('más de una tarifa activa igual de buena: null, nunca se adivina', () => {
    const a = makeRate({ id: 'a', body_styles: ['auto'] })
    const b = makeRate({ id: 'b', body_styles: ['auto'] })
    expect(resolveTransportRate({ bodyStyle: 'auto' }, [a, b])).toBeNull()
  })
})
