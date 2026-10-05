import { describe, expect, it } from 'vitest'
import { describeLiftedWaits, liftCauseLabel } from './flow-wait-lift'

describe('liftCauseLabel', () => {
  it('traduce las tres causas que escribe la base', () => {
    expect(liftCauseLabel('project_closed')).toBe(
      'Se cerró el proyecto de repuestos',
    )
    expect(liftCauseLabel('parts_to_stock')).toBe(
      'Un repuesto que faltaba pasó a stock',
    )
    expect(liftCauseLabel('vehicle_trashed')).toBe(
      'El vehículo se mandó a la papelera',
    )
  })

  it('muestra cruda una causa que no conoce, y un guion si no es texto', () => {
    expect(liftCauseLabel('otra')).toBe('otra')
    expect(liftCauseLabel(undefined)).toBe('—')
  })
})

describe('describeLiftedWaits', () => {
  it('dice la fase que llevaba la espera, la esperada y cuántos habían llegado', () => {
    expect(
      describeLiftedWaits([
        {
          state: 'Chapería finalizada',
          waits_for: 'Instalado',
          total: 2,
          arrived: 0,
          pending: 2,
        },
      ]),
    ).toEqual([
      'Para entrar a «Chapería finalizada» esperaba repuestos en «Instalado»: llegaron 0 de 2',
    ])
  })

  it('cuenta los repuestos que esperaban a un vehículo mandado a la papelera', () => {
    expect(
      describeLiftedWaits([
        { state: 'En taller', waits_for: 'En chapería (Chile)', items: 1 },
        { state: 'Listo', waits_for: 'En patio', items: 3 },
      ]),
    ).toEqual([
      '1 repuesto de «En taller» esperaba al vehículo en «En chapería (Chile)»',
      '3 repuestos de «Listo» esperaban al vehículo en «En patio»',
    ])
  })

  it('sin números dice sólo qué esperaba, y lo que no es una lista da null', () => {
    expect(describeLiftedWaits([{ state: 'A', waits_for: 'B' }])).toEqual([
      'Para entrar a «A» esperaba repuestos en «B»',
    ])
    expect(describeLiftedWaits('x')).toBeNull()
    expect(describeLiftedWaits(null)).toBeNull()
  })
})
