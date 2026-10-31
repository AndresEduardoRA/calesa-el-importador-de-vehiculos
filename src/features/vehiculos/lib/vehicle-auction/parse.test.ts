import { describe, expect, it } from 'vitest'
import {
  MIN_VEHICLE_YEAR,
  isYearBelowMinimum,
  mapApibaraVehicleToScrapedData,
  validateTitleCode,
} from './parse'
import {
  COPART_RICH,
  COPART_SPARSE,
  IAAI_RICH,
} from './fixtures/apibara-recorded'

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
