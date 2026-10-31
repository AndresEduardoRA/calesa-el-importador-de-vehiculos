import { describe, expect, it } from 'vitest'
import type { VehicleUpdateFailure } from '@/features/vehiculos/types'
import {
  resolveUpdateFailureActions,
  resolveVehicleModalMode,
  resolveVehicleSaveMode,
  shouldMergeScrape,
  type VehicleModalMode,
} from './vehicle-save-mode'

describe('resolveVehicleSaveMode', () => {
  it('sin vehicleId (undefined) decide crear uno nuevo', () => {
    expect(resolveVehicleSaveMode(undefined)).toBe('create')
  })

  it('con vehicleId null decide crear uno nuevo', () => {
    expect(resolveVehicleSaveMode(null)).toBe('create')
  })

  it('con vehicleId vacío decide crear: un id vacío no cuenta como "existe"', () => {
    expect(resolveVehicleSaveMode('')).toBe('create')
  })

  it('con un vehicleId concreto decide actualizar ese vehículo', () => {
    expect(resolveVehicleSaveMode('abc-123')).toBe('update')
  })
})

describe('resolveVehicleModalMode', () => {
  it('datos importados sin vehículo previo: es una importación nueva', () => {
    expect(
      resolveVehicleModalMode({ hasScrapedData: true, vehicleId: undefined }),
    ).toBe('import-create')
  })

  it('datos importados sobre un vehículo que ya existía: es una actualización, no una edición a mano', () => {
    expect(
      resolveVehicleModalMode({ hasScrapedData: true, vehicleId: 'abc-123' }),
    ).toBe('import-update')
  })

  it('sin datos importados y sin vehículo: es un alta manual', () => {
    expect(
      resolveVehicleModalMode({ hasScrapedData: false, vehicleId: null }),
    ).toBe('manual-create')
  })

  it('sin datos importados y con vehículo: es una edición manual', () => {
    expect(
      resolveVehicleModalMode({ hasScrapedData: false, vehicleId: 'abc-123' }),
    ).toBe('manual-edit')
  })

  it('un vehicleId vacío no convierte una importación en actualización', () => {
    expect(
      resolveVehicleModalMode({ hasScrapedData: true, vehicleId: '' }),
    ).toBe('import-create')
  })
})

describe('resolveUpdateFailureActions', () => {
  it('H2 al actualizar con datos importados: editar a mano o dejarlo como está', () => {
    expect(resolveUpdateFailureActions('phase_keep', 'import-update')).toEqual([
      'edit-manual',
      'leave-as-is',
    ])
  })

  it('H2 en una edición manual: solo el mensaje (ya está editando a mano ese campo)', () => {
    expect(resolveUpdateFailureActions('phase_keep', 'manual-edit')).toEqual([])
  })

  it('H2 en un alta: no hay vehículo guardado al que volver', () => {
    expect(resolveUpdateFailureActions('phase_keep', 'import-create')).toEqual(
      [],
    )
    expect(resolveUpdateFailureActions('phase_keep', 'manual-create')).toEqual(
      [],
    )
  })

  it('ningún otro motivo ofrece salidas: no se arreglan desde el formulario', () => {
    const modes: VehicleModalMode[] = [
      'import-create',
      'import-update',
      'manual-create',
      'manual-edit',
    ]
    const others: (VehicleUpdateFailure | undefined)[] = [
      'trashed',
      'not_owner',
      'blocked',
      'duplicate_lot',
      'unknown',
      undefined,
    ]
    for (const reason of others) {
      for (const mode of modes) {
        expect(resolveUpdateFailureActions(reason, mode)).toEqual([])
      }
    }
  })
})

describe('shouldMergeScrape', () => {
  it('mezcla sólo con datos del scrape, un vehículo existente y su fila guardada', () => {
    expect(
      shouldMergeScrape({
        hasScrapedData: true,
        vehicleId: 'v1',
        hasStored: true,
      }),
    ).toBe(true)
  })

  it('un alta (sin vehículo) no mezcla: no hay nada guardado', () => {
    expect(
      shouldMergeScrape({
        hasScrapedData: true,
        vehicleId: undefined,
        hasStored: false,
      }),
    ).toBe(false)
  })

  it('una edición a mano no mezcla: no hay scrape', () => {
    expect(
      shouldMergeScrape({
        hasScrapedData: false,
        vehicleId: 'v1',
        hasStored: true,
      }),
    ).toBe(false)
  })

  it('sin la fila guardada no mezcla (y el modal no guarda)', () => {
    expect(
      shouldMergeScrape({
        hasScrapedData: true,
        vehicleId: 'v1',
        hasStored: false,
      }),
    ).toBe(false)
  })
})
