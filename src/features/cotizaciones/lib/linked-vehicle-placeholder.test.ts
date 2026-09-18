import { describe, expect, it } from 'vitest'

import {
  linkedVehicleName,
  unavailableLinkedVehicleLabel,
} from '@/features/cotizaciones/lib/linked-vehicle-placeholder'

describe('linkedVehicleName', () => {
  it('con el vehículo presente, su nombre', () => {
    expect(linkedVehicleName('v1', 'BYD Song Plus', true)).toBe('BYD Song Plus')
    expect(linkedVehicleName('v1', 'BYD Song Plus', false)).toBe(
      'BYD Song Plus',
    )
  })

  it('vínculo puesto y vehículo ausente: placeholder según quién mira', () => {
    // El caso de §1.4 punto 4: la FK sigue ahí y el embed volvió null porque
    // la RLS esconde la fila de la papelera.
    expect(linkedVehicleName('v1', null, true)).toBe('Vehículo en la papelera')
    expect(linkedVehicleName('v1', undefined, false)).toBe(
      'Vehículo no disponible',
    )
  })

  it('sin vínculo no inventa nada', () => {
    expect(linkedVehicleName(null, null, true)).toBeNull()
  })
})

describe('unavailableLinkedVehicleLabel', () => {
  it('sólo admin/owner lee «papelera»', () => {
    expect(unavailableLinkedVehicleLabel(true)).toBe('Vehículo en la papelera')
    expect(unavailableLinkedVehicleLabel(false)).toBe('Vehículo no disponible')
  })
})
