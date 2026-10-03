import { describe, expect, it } from 'vitest'
import { projectKindOf, resolveVehicleDisplay } from './vehicle-display'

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

  it('una venta suelta (B8) no tiene vehículo: dice «Venta suelta», sin lote ni VIN, aunque traiga una foto', () => {
    const expected = {
      mode: 'loose_sale',
      label: 'Venta suelta',
      lot: null,
      vin: null,
    }
    expect(
      resolveVehicleDisplay(
        {
          kind: 'loose_sale',
          vehicleId: null,
          vehicleLabel: 'Venta suelta',
          vin: null,
        },
        null,
      ),
    ).toEqual(expected)
    expect(
      resolveVehicleDisplay(
        { kind: 'loose_sale', vehicleId: null, ...photo },
        null,
      ),
    ).toEqual(expected)
  })

  it('un proyecto de vehículo explícito se comporta como siempre', () => {
    expect(
      resolveVehicleDisplay(
        { kind: 'vehicle', vehicleId: null, ...photo },
        null,
      ).mode,
    ).toBe('external')
  })
})

describe('projectKindOf', () => {
  it('sólo loose_sale es una venta suelta; cualquier otra cosa es un vehículo', () => {
    expect(projectKindOf('loose_sale')).toBe('loose_sale')
    expect(projectKindOf('vehicle')).toBe('vehicle')
    expect(projectKindOf(null)).toBe('vehicle')
    expect(projectKindOf(undefined)).toBe('vehicle')
    expect(projectKindOf('otra')).toBe('vehicle')
  })
})
