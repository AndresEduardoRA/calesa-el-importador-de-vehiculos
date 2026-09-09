import { describe, expect, it } from 'vitest'
import { deriveCustomsSteps } from './customs-journey'
import type { DeclarationTaxStatus } from './tax-payment'

function tax(
  overrides: Partial<DeclarationTaxStatus> = {},
): DeclarationTaxStatus {
  return {
    declarationId: 'd1',
    taxDueDate: null,
    activeVehicles: 0,
    paidVehicles: 0,
    lastPaymentDate: null,
    amountUsd: null,
    vehiclesWithReceipt: 0,
    status: 'sin-pago',
    ...overrides,
  }
}

const BASE = { createdAt: '2026-06-01T00:00:00Z', acceptedAt: null }

describe('deriveCustomsSteps', () => {
  it('sin número/aceptación: solo Armada en curso', () => {
    const steps = deriveCustomsSteps({
      ...BASE,
      tax: tax(),
      vehicleCount: 0,
      allReady: false,
    })
    expect(steps.map((s) => s.status)).toEqual([
      'en_curso',
      'pendiente',
      'pendiente',
      'pendiente',
    ])
  })

  it('aceptada, sin pago: DUI aceptada en curso', () => {
    const steps = deriveCustomsSteps({
      ...BASE,
      acceptedAt: '2026-07-12T00:00:00Z',
      tax: tax(),
      vehicleCount: 2,
      allReady: false,
    })
    expect(steps.map((s) => s.status)).toEqual([
      'completo',
      'en_curso',
      'pendiente',
      'pendiente',
    ])
    expect(steps[1]?.at).toBe('2026-07-12T00:00:00Z')
  })

  it('pagada, no todos listos: Tributos pagados en curso', () => {
    const steps = deriveCustomsSteps({
      ...BASE,
      acceptedAt: '2026-07-12T00:00:00Z',
      tax: tax({ status: 'pagado', lastPaymentDate: '2026-08-14' }),
      vehicleCount: 2,
      allReady: false,
    })
    expect(steps.map((s) => s.status)).toEqual([
      'completo',
      'completo',
      'en_curso',
      'pendiente',
    ])
    expect(steps[2]?.at).toBe('2026-08-14')
  })

  it('pagada y todos listos: Lista para cerrar en curso, nunca completo', () => {
    const steps = deriveCustomsSteps({
      ...BASE,
      acceptedAt: '2026-07-12T00:00:00Z',
      tax: tax({ status: 'pagado', lastPaymentDate: '2026-08-14' }),
      vehicleCount: 2,
      allReady: true,
    })
    expect(steps.map((s) => s.status)).toEqual([
      'completo',
      'completo',
      'completo',
      'en_curso',
    ])
  })

  it('pagada pero sin vehículos activos: no salta a "lista para cerrar"', () => {
    const steps = deriveCustomsSteps({
      ...BASE,
      acceptedAt: '2026-07-12T00:00:00Z',
      tax: tax({ status: 'pagado', lastPaymentDate: '2026-08-14' }),
      vehicleCount: 0,
      allReady: false,
    })
    expect(steps.map((s) => s.status)).toEqual([
      'completo',
      'completo',
      'en_curso',
      'pendiente',
    ])
  })
})
