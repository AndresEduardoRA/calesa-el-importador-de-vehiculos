import { describe, expect, it } from 'vitest'
import { shipmentCardHint } from './shipment-card-hint'

const TODAY = '2026-09-08'

describe('shipmentCardHint', () => {
  it('sin vehículos y no cerrado: pide armar el embarque', () => {
    const hint = shipmentCardHint(
      { status: 'planned', vehicleCount: 0, eta: null },
      TODAY,
    )
    expect(hint).toEqual({
      text: 'Sin vehículos asignados',
      tone: 'aviso',
      cta: 'Armar',
    })
  })

  it('en tránsito con ETA vencida: alerta', () => {
    const hint = shipmentCardHint(
      {
        status: 'in_transit',
        vehicleCount: 5,
        eta: '2026-09-01T12:00:00Z',
      },
      TODAY,
    )
    expect(hint).toEqual({
      text: 'ETA vencida hace 7 d, sin confirmar',
      tone: 'alerta',
      cta: 'Ver',
    })
  })

  it('en tránsito con ETA futura: aviso con los días restantes', () => {
    const hint = shipmentCardHint(
      {
        status: 'in_transit',
        vehicleCount: 5,
        eta: '2026-09-21T12:00:00Z',
      },
      TODAY,
    )
    expect(hint).toEqual({ text: 'ETA en 13 d', tone: 'aviso', cta: 'Ver' })
  })

  it('arribado: invita a revisar', () => {
    const hint = shipmentCardHint(
      { status: 'arrived', vehicleCount: 4, eta: '2026-09-01T12:00:00Z' },
      TODAY,
    )
    expect(hint.tone).toBe('accion')
  })

  it('planificado con vehículos: cuenta neutra', () => {
    const hint = shipmentCardHint(
      { status: 'planned', vehicleCount: 3, eta: null },
      TODAY,
    )
    expect(hint).toEqual({
      text: '3 vehículos asignados',
      tone: 'muted',
      cta: 'Ver',
    })
  })

  it('cerrado: sin vehículos no dispara el caso "sin asignar"', () => {
    const hint = shipmentCardHint(
      { status: 'closed', vehicleCount: 0, eta: null },
      TODAY,
    )
    expect(hint).toEqual({ text: 'Cerrado', tone: 'muted', cta: 'Ver' })
  })
})
