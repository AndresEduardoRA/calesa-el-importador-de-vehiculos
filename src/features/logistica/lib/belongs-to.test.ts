import { describe, expect, it } from 'vitest'
import {
  DECLARATION_WITHOUT_NUMBER,
  belongsToLinks,
  declarationHref,
} from './belongs-to'

describe('belongsToLinks', () => {
  it('arma el enlace al grupo con la referencia codificada: un BL puede llevar «/»', () => {
    const { shipment } = belongsToLinks({
      shipmentReference: 'MSCU/2026 0468',
      declarationId: null,
      declarationNumber: null,
    })
    expect(shipment).toEqual({
      label: 'MSCU/2026 0468',
      href: '/logistica/embarques/grupo?ref=MSCU%2F2026%200468',
    })
  })

  it('recorta la referencia, y en blanco no es un embarque', () => {
    expect(
      belongsToLinks({
        shipmentReference: '  MSCU-1 ',
        declarationId: null,
        declarationNumber: null,
      }).shipment,
    ).toEqual({
      label: 'MSCU-1',
      href: '/logistica/embarques/grupo?ref=MSCU-1',
    })
    for (const blank of ['', '   ', null, undefined]) {
      expect(
        belongsToLinks({
          shipmentReference: blank,
          declarationId: null,
          declarationNumber: null,
        }).shipment,
      ).toBeNull()
    }
  })

  it('enlaza la declaración por su id y la nombra con su número de DUI', () => {
    const { declaration } = belongsToLinks({
      shipmentReference: null,
      declarationId: 'd-1',
      declarationNumber: ' 2026-C-104588 ',
    })
    expect(declaration).toEqual({
      label: '2026-C-104588',
      href: '/logistica/declaraciones/d-1',
    })
  })

  it('una declaración sin número se nombra igual: sigue siendo una a la que ir', () => {
    for (const none of [null, undefined, '', '  ']) {
      expect(
        belongsToLinks({
          shipmentReference: null,
          declarationId: 'd-1',
          declarationNumber: none,
        }).declaration,
      ).toEqual({
        label: DECLARATION_WITHOUT_NUMBER,
        href: declarationHref('d-1'),
      })
    }
  })

  it('un número sin id de declaración no inventa un enlace', () => {
    expect(
      belongsToLinks({
        shipmentReference: null,
        declarationId: null,
        declarationNumber: '2026-C-1',
      }).declaration,
    ).toBeNull()
  })

  it('un vehículo que no pertenece a nada no tiene ningún enlace', () => {
    expect(
      belongsToLinks({
        shipmentReference: null,
        declarationId: null,
        declarationNumber: null,
      }),
    ).toEqual({ shipment: null, declaration: null })
  })
})
