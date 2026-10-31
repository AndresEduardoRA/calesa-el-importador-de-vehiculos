import { describe, expect, it } from 'vitest'
import { restoreReturnLines, waitLiftSentence } from './trash'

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

describe('restoreReturnLines (P4)', () => {
  const none = {
    quotes: 0,
    quotes_elsewhere: 0,
    documents: 0,
    payments: 0,
    web: false,
  }

  it('una línea por cosa que vuelve, con singular y plural', () => {
    expect(
      restoreReturnLines({
        ...none,
        quotes: 2,
        documents: 1,
        payments: 3,
        web: true,
      }),
    ).toEqual({
      comesBack: [
        '2 cotizaciones',
        '1 documento',
        '3 pagos',
        'Vuelve a publicarse en la web.',
      ],
      staysBehind: [],
    })
  })

  it('nada que vuelva: lo dice en vez de quedar vacío', () => {
    expect(restoreReturnLines(none).comesBack).toEqual([
      'No tiene cotizaciones, documentos ni pagos.',
    ])
  })

  it('lo que queda en otro lote se dice aparte', () => {
    expect(
      restoreReturnLines({ ...none, quotes_elsewhere: 1 }).staysBehind,
    ).toEqual([
      '1 cotización suya quedó en otro lote de la papelera y no vuelve con él.',
    ])
    expect(
      restoreReturnLines({ ...none, quotes_elsewhere: 2 }).staysBehind,
    ).toEqual([
      '2 cotizaciones suyas quedaron en otro lote de la papelera y no vuelven con él.',
    ])
  })

  it('sin `returns` (China, Oficina o una base vieja) no inventa nada', () => {
    expect(restoreReturnLines(null)).toEqual({ comesBack: [], staysBehind: [] })
    expect(restoreReturnLines(undefined)).toEqual({
      comesBack: [],
      staysBehind: [],
    })
  })
})
