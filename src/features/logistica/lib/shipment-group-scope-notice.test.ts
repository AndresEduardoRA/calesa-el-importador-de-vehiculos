import { describe, expect, it } from 'vitest'
import { groupScopeNotice } from './shipment-groups'

/**
 * Embarques, un rol con `parts.project.read` (H11 lo dejó anotado): una fila en curso fuera de su
 * alcance de logística traba «Editar transporte» del grupo entero. La pantalla lo dice antes de que
 * la base lo rechace al guardar (`set_vehicle_shipment_transport`, 42501).
 */
const V = (n: number) => ({ id: `v${n}`, name: `Auto ${n}`, lot: `L${n}` })

describe('groupScopeNotice', () => {
  it('nombra el vehículo, dice que es de logística ajena y qué hacer', () => {
    const note = groupScopeNotice([V(1)])
    expect(note).toContain(
      'No se puede editar el transporte de este embarque entero',
    )
    expect(note).toContain(
      'hay 1 vehículo en curso fuera de tu alcance de logística',
    )
    expect(note).toContain('«Auto 1» (lote L1)')
    expect(note).toContain(
      'pedile la edición a quien tenga a su alcance todo el embarque',
    )
  })

  it('con varios, cuenta y nombra los tres primeros', () => {
    const note = groupScopeNotice([V(1), V(2), V(3), V(4), V(5)])
    expect(note).toContain('hay 5 vehículos en curso')
    expect(note).toContain('«Auto 3» (lote L3) y 2 más')
    expect(note).not.toContain('«Auto 4»')
  })

  it('sin nadie fuera de alcance (o sin el dato) no dice nada', () => {
    expect(groupScopeNotice([])).toBeNull()
    expect(groupScopeNotice(undefined)).toBeNull()
  })
})
