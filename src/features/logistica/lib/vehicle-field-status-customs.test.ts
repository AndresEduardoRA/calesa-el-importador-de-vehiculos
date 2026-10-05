import { describe, expect, it } from 'vitest'
import { isVehicleFieldSet } from './vehicle-field-status'

/**
 * H8: las dos claves de aduana en el espejo TS de `_vehicle_field_is_set`. No se derivan acá: llegan
 * ya decididas por la base (`vehicle_customs_facts`, como las ve quien mira) y el espejo sólo las lee.
 * Sin hechos —no se leyeron, o quien mira no ve la logística— dan `false`, igual que la base.
 */

const vehicle = { vin: 'VIN123', current_lead_id: null }

describe('isVehicleFieldSet · claves de aduana (H8)', () => {
  it('«Tiene DUI» y «Tributos pagados» leen los hechos que manda la base', () => {
    const facts = { has_dui: true, taxes_paid: false }
    expect(isVehicleFieldSet('customs.dui', null, vehicle, facts)).toBe(true)
    expect(isVehicleFieldSet('customs.taxes_paid', null, vehicle, facts)).toBe(
      false,
    )
    expect(
      isVehicleFieldSet('customs.taxes_paid', null, vehicle, {
        has_dui: true,
        taxes_paid: true,
      }),
    ).toBe(true)
  })

  it('sin hechos (no se leyeron o no se ven) las dos dan false', () => {
    for (const key of ['customs.dui', 'customs.taxes_paid']) {
      expect(isVehicleFieldSet(key, null, vehicle)).toBe(false)
      expect(isVehicleFieldSet(key, null, vehicle, null)).toBe(false)
    }
  })

  it('las demás claves no miran los hechos de aduana', () => {
    expect(
      isVehicleFieldSet('vehicle.vin', null, vehicle, {
        has_dui: false,
        taxes_paid: false,
      }),
    ).toBe(true)
  })
})
