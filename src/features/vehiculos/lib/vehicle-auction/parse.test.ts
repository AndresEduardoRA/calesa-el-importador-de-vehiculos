import { describe, expect, it } from 'vitest'
import {
  MIN_VEHICLE_YEAR,
  mapApibaraVehicleToScrapedData,
  validateTitleCode,
} from './parse'
import type { ApibaraVehicle } from './types'

// Fixtures con SOLO los campos que documenta el OpenAPI spec de apibara.tech
// (transcripción directa del spec, no invención — ver `types.ts`).
const COPART_VEHICLE: ApibaraVehicle = {
  platform: 'copart',
  lot_number: '45416833',
  vin: '2HKRM4H7XEH623608',
  title: '2014 HONDA CR-V EX-L',
  year: 2014,
  make: 'HONDA',
  model: 'CR-V',
  type: 'AUTOMOBILE',
  color: 'Black',
  fuel_type: 'Gasoline',
  transmission: 'Automatic',
  drive_type: 'AWD',
  odometer: 120000,
  damage: 'Mechanical',
  auction: {
    state: 'open',
    auction_at: '2026-06-22T13:30:00+00:00',
    lot_status: 'Timed',
    lot_sub_status: 'Open',
  },
  pricing: {
    current_bid_usd: 25,
    buy_now_usd: 5200,
    sale_price_usd: null,
  },
  location: {
    display: 'Englishtown (NJ)',
    state: 'NJ',
    facility_id: '136',
  },
  media: {
    thumbs_count: 17,
    has_360: true,
    photos: ['https://example.com/1.webp', 'https://example.com/2.webp'],
  },
}

const IAAI_VEHICLE: ApibaraVehicle = {
  ...COPART_VEHICLE,
  platform: 'iaai',
  lot_number: '78691915',
  vin: 'WBAVL1C58FVY28848',
}

describe('mapApibaraVehicleToScrapedData', () => {
  it('mapea todos los campos documentados de un vehículo de Copart', () => {
    const result = mapApibaraVehicleToScrapedData(COPART_VEHICLE)
    expect(result).toEqual({
      lot: '45416833',
      name: '2014 HONDA CR-V EX-L',
      vin: '2HKRM4H7XEH623608',
      year: 2014,
      color: 'Black',
      transmission: 'automatic',
      mileage: 120000,
      location: 'Englishtown (NJ)',
      images: ['https://example.com/1.webp', 'https://example.com/2.webp'],
      auction_date: '2026-06-22',
      auction_end_at: '2026-06-22T13:30:00.000Z',
      drivetrain: 'AWD',
      fuel_type: 'Gasoline',
      buy_now_price: 5200,
      primary_damage: 'Mechanical',
      vehicle_type: 'AUTOMOBILE',
    })
  })

  it('mapea un vehículo de IAAI igual que uno de Copart (mismo contrato)', () => {
    const result = mapApibaraVehicleToScrapedData(IAAI_VEHICLE)
    expect(result.lot).toBe('78691915')
    expect(result.vin).toBe('WBAVL1C58FVY28848')
    expect(result.name).toBe('2014 HONDA CR-V EX-L')
  })

  it('campo faltante = viene vacío, no se cae la extracción entera', () => {
    const result = mapApibaraVehicleToScrapedData({
      lot_number: '11112222',
      title: 'Vehículo sin la mayoría de los campos',
    })
    expect(result).toEqual({
      lot: '11112222',
      name: 'Vehículo sin la mayoría de los campos',
    })
  })

  it('vehicle vacío no explota', () => {
    expect(mapApibaraVehicleToScrapedData({})).toEqual({})
  })

  it('odómetro se pasa tal cual, sin conversión de unidades (unidad real sin confirmar)', () => {
    const result = mapApibaraVehicleToScrapedData({ odometer: 83726.4 })
    expect(result.mileage).toBe(83726)
  })

  it('pricing.buy_now_usd nulo no se mapea como 0 ni como NaN', () => {
    const result = mapApibaraVehicleToScrapedData({
      pricing: { buy_now_usd: null },
    })
    expect(result.buy_now_price).toBeUndefined()
  })

  // Campos que el parser de Copart/Decodo daba por sentados y que el spec de
  // apibara NO documenta: no se adivina su nombre, quedan sin mapear hasta
  // confirmarlos con una llamada real a la API (ver docs/ESTADO.md).
  it('no inventa engine_type/title_code/run_and_drive/estimated_retail_value/secondary_damage/cylinders/has_key/body_style/yard_time_zone/sale_status/sale_flags', () => {
    const result = mapApibaraVehicleToScrapedData(COPART_VEHICLE)
    expect(result.engine_type).toBeUndefined()
    expect(result.title_code).toBeUndefined()
    expect(result.run_and_drive).toBeUndefined()
    expect(result.estimated_retail_value).toBeUndefined()
    expect(result.secondary_damage).toBeUndefined()
    expect(result.cylinders).toBeUndefined()
    expect(result.has_key).toBeUndefined()
    expect(result.body_style).toBeUndefined()
    expect(result.yard_time_zone).toBeUndefined()
    expect(result.sale_status).toBeUndefined()
    expect(result.sale_flags).toBeUndefined()
  })
})

describe('validateTitleCode', () => {
  it('sin título: no rechaza (nada que validar)', () => {
    expect(validateTitleCode(undefined)).toBeNull()
  })

  it('título limpio: no rechaza', () => {
    expect(validateTitleCode('Clean Title')).toBeNull()
  })

  it('título salvage/junk: rechaza con mensaje', () => {
    expect(validateTitleCode('Junk Certificate')).toMatch(/rechazado/i)
  })

  it('detección case-insensitive', () => {
    expect(validateTitleCode('FLOOD DAMAGE')).toMatch(/rechazado/i)
  })
})

describe('MIN_VEHICLE_YEAR', () => {
  it('sigue siendo 2025 (regla de negocio, agnóstica al proveedor)', () => {
    expect(MIN_VEHICLE_YEAR).toBe(2025)
  })
})
