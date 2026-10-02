import { describe, expect, it } from 'vitest'
import { resolveVehicleDisplay } from './vehicle-display'

const photo = {
  vehicleLabel: 'Hilux 2019 · LOTE-1',
  vin: 'FOTOVIN0000000001',
}

describe('resolveVehicleDisplay', () => {
  it('un vehículo externo: la etiqueta y el VIN son el dato', () => {
    expect(resolveVehicleDisplay({ vehicleId: null, ...photo }, null)).toEqual({
      mode: 'external',
      label: 'Hilux 2019 · LOTE-1',
      lot: null,
      vin: 'FOTOVIN0000000001',
    })
  })

  it('vinculado y legible: los datos VIVOS, no la foto', () => {
    const d = resolveVehicleDisplay(
      { vehicleId: 'v1', ...photo },
      { name: 'Toyota Hilux 2019 SR', lot: 'LOTE-1', vin: 'VINVIVO000000001' },
    )
    expect(d).toEqual({
      mode: 'live',
      label: 'Toyota Hilux 2019 SR',
      lot: 'LOTE-1',
      vin: 'VINVIVO000000001',
    })
  })

  it('vinculado y legible pero sin VIN vivo: cae al de la foto', () => {
    const d = resolveVehicleDisplay(
      { vehicleId: 'v1', ...photo },
      { name: 'Toyota', lot: 'L', vin: null },
    )
    expect(d.vin).toBe('FOTOVIN0000000001')
  })

  it('vinculado pero ilegible (papelera, sin acceso): «no disponible», con la foto', () => {
    expect(resolveVehicleDisplay({ vehicleId: 'v1', ...photo }, null)).toEqual({
      mode: 'unavailable',
      label: 'Hilux 2019 · LOTE-1',
      lot: null,
      vin: 'FOTOVIN0000000001',
    })
    expect(
      resolveVehicleDisplay({ vehicleId: 'v1', ...photo }, undefined).mode,
    ).toBe('unavailable')
  })
})
