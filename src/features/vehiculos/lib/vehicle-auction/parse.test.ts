import { describe, expect, it } from 'vitest'
import {
  MIN_VEHICLE_YEAR,
  isYearBelowMinimum,
  mapApibaraVehicleToScrapedData,
  validateTitleCode,
} from './parse'
import type { ApibaraVehicle } from './types'

// Fixtures recortadas de 3 respuestas REALES capturadas en sesión (vía
// `GET /vehicles/urltodetails`, el mismo endpoint que usa `fetch.ts`) — NO
// transcripción del OpenAPI spec (que resultó estar desactualizado, ver
// docs/ESTADO.md). Se conservan solo los campos que `parse.ts` lee, más
// algunos vecinos para que el shape anidado sea representativo.

/** Copart, lote 51015256 — 2014 Cadillac Escalade. Specs ricas. */
const COPART_RICH: ApibaraVehicle = {
  platform: 'copart',
  lot_number: '51015256',
  vin: '1GYS4KEF1ER114026',
  title: '2014 CADILLAC ESCALADE ESV PLATINUM',
  year: 2014,
  make: 'CADILLAC',
  model: 'ESCALADE',
  type: null,
  auction: { state: 'finished', auction_at: '2026-04-24T14:00:00+00:00' },
  pricing: { current_bid_usd: 650, buy_now_usd: null },
  location: { display: 'Windham (ME)' },
  condition: {
    run_condition: { value: 'RUNS AND DRIVES' },
    has_key: true,
    primary_damage: 'Normal wear',
    secondary_damage: null,
  },
  odometer: { mi: 269624, km: 433917 },
  vehicle_specs: {
    exterior_color: 'Black',
    engine: { raw: '6.2L 8' },
    transmission: 'Automatic',
    fuel_type: 'Flexible',
    drive_type: 'ALL WHEEL DRIVE',
    body_style: null,
  },
  sale_document: { name: 'CERTIFICATE OF TITLE' },
  media: {
    thumbs: [
      'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/ba0f2571_ful.jpg',
    ],
    items: [
      {
        type: 'image',
        thumb:
          'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/ba0f2571_ful.jpg',
        full: 'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/ba0f2571_hrs.jpg',
        large:
          'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/ba0f2571_hrs.jpg',
      },
      {
        type: 'image',
        thumb:
          'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/e3451e93_ful.jpg',
        full: 'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/e3451e93_hrs.jpg',
        large:
          'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/e3451e93_hrs.jpg',
      },
    ],
  },
}

/**
 * Copart, lote 98436375 — 2025 Utility VS2RA (un trailer). `vehicle_specs`
 * casi todo `null`, `odometer` presente pero en `{mi:0, km:0}` (sin dato
 * real, no "cero millas"), `run_condition.value: "Unknown"` (un tercer
 * valor real, distinto de "RUNS AND DRIVES").
 */
const COPART_SPARSE: ApibaraVehicle = {
  platform: 'copart',
  lot_number: '98436375',
  vin: '3UTVS2533S8449039',
  title: '2025 UTILITY VS2RA',
  year: 2025,
  make: 'UTILITY',
  model: 'VS2RA',
  type: 'TRAILERS',
  auction: { state: 'open', auction_at: '2026-09-01T14:00:00+00:00' },
  pricing: { current_bid_usd: 0, buy_now_usd: 20500 },
  location: { display: 'Columbus (OH)' },
  condition: {
    run_condition: { value: 'Unknown' },
    has_key: false,
    primary_damage: 'All over',
    secondary_damage: null,
  },
  odometer: { mi: 0, km: 0 },
  vehicle_specs: {
    exterior_color: 'White',
    engine: { raw: null },
    transmission: null,
    fuel_type: null,
    drive_type: null,
    body_style: null,
  },
  sale_document: { name: 'SALVAGE CERTIFICATE' },
  media: {
    thumbs: [
      'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/1225/8c3d6da1_ful.jpg',
    ],
  },
}

/**
 * IAAI — 2026 Toyota Corolla LE. Specs ricas y completas, incluye
 * `secondary_damage`/`body_style` presentes (a diferencia de los dos casos
 * Copart) y `media.items` con entradas de video/vr360 mezcladas con
 * imágenes (shape real observado).
 */
const IAAI_RICH: ApibaraVehicle = {
  platform: 'iaai',
  lot_number: '45364479',
  vin: '5YFB4MDE3TP425944',
  title: '2026 TOYOTA COROLLA LE',
  year: 2026,
  make: 'TOYOTA',
  model: 'COROLLA',
  type: 'AUTOMOBILE',
  auction: { state: 'open', auction_at: '2026-09-01T13:30:00+00:00' },
  pricing: { current_bid_usd: 2800, buy_now_usd: null },
  location: { display: 'Dundalk (MD)' },
  condition: {
    run_condition: { value: 'RUNS AND DRIVES' },
    has_key: true,
    primary_damage: 'Rear',
    secondary_damage: 'Left Rear',
  },
  odometer: { mi: 6458, km: 10393 },
  vehicle_specs: {
    exterior_color: 'Silver',
    engine: { raw: '2.0L I-4 DI, DOHC, VVT, 169HP' },
    transmission: 'Automatic',
    fuel_type: 'Gasoline',
    drive_type: 'Front Wheel Drive',
    body_style: 'Sedan',
  },
  sale_document: { name: 'SALVAGE - GREATER THAN 75% - REPAIRABLE' },
  media: {
    thumbs: [
      'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I1&width=400&height=300',
    ],
    items: [
      {
        type: 'image',
        thumb:
          'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I1&width=400&height=300',
        large:
          'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I1&width=845&height=633',
      },
      {
        type: 'image',
        thumb:
          'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I2&width=400&height=300',
        large:
          'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I2&width=845&height=633',
      },
      {
        type: 'video',
        url: 'https://mediaretriever.iaai.com/api/EngineVideoRetriever?partitionKey=45862440&Tenant=iaai',
      },
      {
        type: 'vr360',
        url: 'https://vis.iaai.com/Home/ThreeSixtyView?keys=SID-45862440~STP-1~INT-1&iframeview=true',
      },
    ],
  },
}

describe('mapApibaraVehicleToScrapedData', () => {
  it('Copart rico: mapea kilometraje/color/transmisión/combustible/tracción/daño/imágenes', () => {
    const result = mapApibaraVehicleToScrapedData(COPART_RICH)
    expect(result).toMatchObject({
      lot: '51015256',
      name: '2014 CADILLAC ESCALADE ESV PLATINUM',
      vin: '1GYS4KEF1ER114026',
      year: 2014,
      color: 'Black',
      transmission: 'automatic',
      mileage: 269624,
      fuel_type: 'Flexible',
      drivetrain: 'ALL WHEEL DRIVE',
      engine_type: '6.2L 8',
      primary_damage: 'Normal wear',
      has_key: true,
      run_and_drive: true,
      title_code: 'CERTIFICATE OF TITLE',
    })
    expect(result.images).toEqual([
      'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/ba0f2571_hrs.jpg',
      'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/e3451e93_hrs.jpg',
    ])
    // Campos ausentes en esta respuesta real: no inventados.
    expect(result.body_style).toBeUndefined()
    expect(result.secondary_damage).toBeUndefined()
    expect(result.vehicle_type).toBeUndefined() // type: null en la respuesta real
  })

  it('Copart pobre (trailer): vehicle_specs casi vacío no rompe el resto, ni inventa valores', () => {
    const result = mapApibaraVehicleToScrapedData(COPART_SPARSE)
    expect(result.lot).toBe('98436375')
    expect(result.name).toBe('2025 UTILITY VS2RA')
    expect(result.primary_damage).toBe('All over')
    expect(result.has_key).toBe(false)
    expect(result.title_code).toBe('SALVAGE CERTIFICATE')
    // vehicle_specs todo null: ninguno de estos se setea.
    expect(result.color).toBe('White') // el único vehicle_specs presente
    expect(result.transmission).toBeUndefined()
    expect(result.fuel_type).toBeUndefined()
    expect(result.drivetrain).toBeUndefined()
    expect(result.engine_type).toBeUndefined()
    expect(result.body_style).toBeUndefined()
    // {mi:0, km:0}: sin odómetro real, no "cero millas".
    expect(result.mileage).toBeUndefined()
    // "Unknown" no es "RUNS AND DRIVES": sin mapear, nunca false.
    expect(result.run_and_drive).toBeUndefined()
  })

  it('IAAI rico: mismo mapeo que Copart, incluye secondary_damage/body_style presentes', () => {
    const result = mapApibaraVehicleToScrapedData(IAAI_RICH)
    expect(result).toMatchObject({
      lot: '45364479',
      vin: '5YFB4MDE3TP425944',
      color: 'Silver',
      transmission: 'automatic',
      mileage: 6458,
      fuel_type: 'Gasoline',
      drivetrain: 'Front Wheel Drive',
      body_style: 'Sedan',
      primary_damage: 'Rear',
      secondary_damage: 'Left Rear',
      has_key: true,
      run_and_drive: true,
      title_code: 'SALVAGE - GREATER THAN 75% - REPAIRABLE',
      vehicle_type: 'AUTOMOBILE',
    })
  })

  it('media.items mezcla imágenes con video/vr360: filtra por type "image", ignora el resto', () => {
    const result = mapApibaraVehicleToScrapedData(IAAI_RICH)
    expect(result.images).toEqual([
      'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I1&width=845&height=633',
      'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I2&width=845&height=633',
    ])
    expect(result.images?.length).toBe(2) // no 4 — video/vr360 excluidos
  })

  it('sin media.items, cae a media.thumbs', () => {
    const result = mapApibaraVehicleToScrapedData({
      media: {
        thumbs: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
      },
    })
    expect(result.images).toEqual([
      'https://example.com/1.jpg',
      'https://example.com/2.jpg',
    ])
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

  it('pricing.buy_now_usd nulo no se mapea como 0 ni como NaN', () => {
    const result = mapApibaraVehicleToScrapedData({
      pricing: { buy_now_usd: null },
    })
    expect(result.buy_now_price).toBeUndefined()
  })

  // Campos sin evidencia real suficiente: no se adivinan.
  it('no inventa cylinders/estimated_retail_value/sale_status/sale_flags/yard_time_zone', () => {
    const result = mapApibaraVehicleToScrapedData(COPART_RICH)
    expect(result.cylinders).toBeUndefined()
    expect(result.estimated_retail_value).toBeUndefined()
    expect(result.sale_status).toBeUndefined()
    expect(result.sale_flags).toBeUndefined()
    expect(result.yard_time_zone).toBeUndefined()
  })
})

describe('validateTitleCode', () => {
  it('sin título: no rechaza (nada que validar)', () => {
    expect(validateTitleCode(undefined)).toBeNull()
  })

  it('"CERTIFICATE OF TITLE" (dato real, Copart): no rechaza', () => {
    expect(validateTitleCode('CERTIFICATE OF TITLE')).toBeNull()
  })

  it('"SALVAGE - GREATER THAN 75% - REPAIRABLE" (dato real, IAAI): salvage-pero-reparable no se rechaza', () => {
    expect(
      validateTitleCode('SALVAGE - GREATER THAN 75% - REPAIRABLE'),
    ).toBeNull()
  })

  it('"SALVAGE CERTIFICATE" (dato real, Copart): no se rechaza', () => {
    expect(validateTitleCode('SALVAGE CERTIFICATE')).toBeNull()
  })

  it('título junk/flood: rechaza con mensaje', () => {
    expect(validateTitleCode('Junk Certificate')).toMatch(/rechazado/i)
    expect(validateTitleCode('FLOOD DAMAGE')).toMatch(/rechazado/i)
  })
})

describe('MIN_VEHICLE_YEAR', () => {
  it('sigue siendo 2025 (regla de negocio, agnóstica al proveedor)', () => {
    expect(MIN_VEHICLE_YEAR).toBe(2025)
  })
})

describe('isYearBelowMinimum', () => {
  it('año undefined: false (no hay nada que advertir)', () => {
    expect(isYearBelowMinimum(undefined)).toBe(false)
  })

  it('año null: false', () => {
    expect(isYearBelowMinimum(null)).toBe(false)
  })

  it('año == MIN_VEHICLE_YEAR: false (es el mínimo permitido, no está por debajo)', () => {
    expect(isYearBelowMinimum(MIN_VEHICLE_YEAR)).toBe(false)
  })

  it('año MIN_VEHICLE_YEAR - 1: true, pero es advertencia — nunca bloquea nada río abajo', () => {
    expect(isYearBelowMinimum(MIN_VEHICLE_YEAR - 1)).toBe(true)
  })
})
