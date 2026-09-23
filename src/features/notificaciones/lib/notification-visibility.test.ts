import { describe, expect, it } from 'vitest'
import { isNotificationVisible } from './notification-visibility'

describe('isNotificationVisible', () => {
  it('oculta avisos y referencias de agrupaciones logísticas', () => {
    expect(
      isNotificationVisible({
        type: 'shipment_eta_due',
        ref_table: 'shipments',
      }),
    ).toBe(false)
    expect(
      isNotificationVisible({
        type: 'customs_tax_due',
        ref_table: 'customs_declarations',
      }),
    ).toBe(false)
    expect(
      isNotificationVisible({ type: 'general', ref_table: 'shipments' }),
    ).toBe(false)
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
