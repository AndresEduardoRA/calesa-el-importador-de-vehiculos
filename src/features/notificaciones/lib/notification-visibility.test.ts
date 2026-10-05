import { describe, expect, it } from 'vitest'
import { isNotificationVisible } from './notification-visibility'

describe('isNotificationVisible', () => {
  it('sigue ocultando lo retirado: el aviso de llegada estimada de embarque y lo que apunta a shipments (legado)', () => {
    expect(
      isNotificationVisible({
        type: 'shipment_eta_due',
        ref_table: 'shipments',
      }),
    ).toBe(false)
    expect(
      isNotificationVisible({ type: 'general', ref_table: 'shipments' }),
    ).toBe(false)
  })

  it('el aviso de plazo de tributos se ve (revocación de la política del 2026-09-23)', () => {
    expect(
      isNotificationVisible({
        type: 'customs_tax_due',
        ref_table: 'customs_declarations',
      }),
    ).toBe(true)
    expect(
      isNotificationVisible({
        type: 'general',
        ref_table: 'customs_declarations',
      }),
    ).toBe(true)
  })

  it('mantiene los demás avisos', () => {
    expect(
      isNotificationVisible({ type: 'vehicle_stalled', ref_table: 'vehicles' }),
    ).toBe(true)
    expect(isNotificationVisible({ type: 'general', ref_table: null })).toBe(
      true,
    )
  })
})
