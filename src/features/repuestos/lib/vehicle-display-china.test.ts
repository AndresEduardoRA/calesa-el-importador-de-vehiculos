import { describe, expect, it } from 'vitest'
import { resolveVehicleDisplay } from './vehicle-display'

/**
 * C6 (docs/flujos-por-origen.md §3.1): un proyecto vinculado a una unidad China se muestra con
 * la foto copiada al vincular —que lleva «Unidad 2 de 3»— y el VIN de hoy. Hermano de
 * `vehicle-display.test.ts`, que no se toca: el vehículo USA, el externo y la venta suelta no
 * cambian.
 */

const photo = {
  vehicleLabel: 'Changan CS55 2025 · Unidad 2 de 3',
  vin: 'FOTOVIN0000000001',
}

describe('resolveVehicleDisplay — una unidad China', () => {
  it('con una unidad vinculada es «china»: la foto como rótulo, sin lote, y el VIN vivo', () => {
    expect(
      resolveVehicleDisplay(
        { vehicleId: null, chinaUnitId: 'u1', ...photo },
        null,
        {
          vin: 'VINVIVO000000001',
        },
      ),
    ).toEqual({
      mode: 'china',
      label: 'Changan CS55 2025 · Unidad 2 de 3',
      lot: null,
      vin: 'VINVIVO000000001',
    })
  })

  it('sin el VIN vivo cae al de la foto, y sin consulta de la unidad (las hojas) usa la foto entera', () => {
    expect(
      resolveVehicleDisplay(
        { vehicleId: null, chinaUnitId: 'u1', ...photo },
        null,
        {
          vin: null,
        },
      ).vin,
    ).toBe('FOTOVIN0000000001')
    expect(
      resolveVehicleDisplay(
        { vehicleId: null, chinaUnitId: 'u1', ...photo },
        null,
      ),
    ).toEqual({
      mode: 'china',
      label: 'Changan CS55 2025 · Unidad 2 de 3',
      lot: null,
      vin: 'FOTOVIN0000000001',
    })
  })

  it('no es «no disponible» nunca: una unidad no va a la papelera ni se purga', () => {
    expect(
      resolveVehicleDisplay(
        { vehicleId: null, chinaUnitId: 'u1', ...photo },
        undefined,
      ).mode,
    ).not.toBe('unavailable')
  })

  it('un proyecto SIN unidad (chinaUnitId null o ausente) se resuelve como siempre', () => {
    expect(
      resolveVehicleDisplay(
        { vehicleId: null, chinaUnitId: null, ...photo },
        null,
      ).mode,
    ).toBe('external')
    expect(
      resolveVehicleDisplay({ vehicleId: null, ...photo }, null).mode,
    ).toBe('external')
    expect(
      resolveVehicleDisplay(
        { vehicleId: 'v1', chinaUnitId: null, ...photo },
        null,
      ).mode,
    ).toBe('unavailable')
  })

  it('una venta suelta manda sobre todo lo demás', () => {
    expect(
      resolveVehicleDisplay(
        { kind: 'loose_sale', vehicleId: null, chinaUnitId: 'u1', ...photo },
        null,
      ).mode,
    ).toBe('loose_sale')
  })
})
