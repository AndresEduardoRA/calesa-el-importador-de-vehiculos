import { describe, expect, it } from 'vitest'
import { waitLiftSentence } from './trash'

describe('waitLiftSentence (H10)', () => {
  it('plural: «dejan» y «repuestos»', () => {
    expect(
      waitLiftSentence({
        stateName: 'Esperando instalación',
        waitStateName: 'Instalado',
        items: 3,
      }),
    ).toBe(
      '3 repuestos de «Esperando instalación» dejan de esperar que el vehículo llegue a «Instalado» mientras esté en la papelera.',
    )
  })

  it('singular: «1 repuesto … deja»', () => {
    expect(
      waitLiftSentence({
        stateName: 'Pedido',
        waitStateName: 'En patio',
        items: 1,
      }),
    ).toBe(
      '1 repuesto de «Pedido» deja de esperar que el vehículo llegue a «En patio» mientras esté en la papelera.',
    )
  })

  it('dos es plural (no sólo «más de uno» por casualidad)', () => {
    expect(
      waitLiftSentence({ stateName: 'A', waitStateName: 'B', items: 2 }),
    ).toContain('2 repuestos de «A» dejan de esperar')
  })
})
